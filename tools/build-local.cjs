#!/usr/bin/env node
'use strict';
// Offline only. Read from a trusted, unpacked v3.1.0 extension. No network,
// browser profile, log or device synchronization data is accessed.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const repositorySource = path.join(root, 'Workmant-AR01');
const local = path.join(root, '.local-build');
const target = path.join(local, 'Workmant-AR01');
const expected = {
  "groups.js": "f6e678f33bac14eac73fcf652f01e03c50566a80ff376ac372057ce12990af52",
  "manifest.json": "53519832e978ffe262aca56ca3cd19c8b401fe9ac4c7e940a232e320c179b185",
  "shared.js": "426c308cb8a77ea09fcd7dc89e71569fb471fb6adec2b4e921645065e14f8a85",
  "run.js": "8bb6f5ffa4f6b391ace3bf49512d5ea121ddc0fc8bff793ca9ed0078cc38ceea",
  "START-HERE.txt": "9ac1ec0de18d8e0c2f1cac771e0cd45b61d25e7d7aa7e61b46a353a0861b589f"
};
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function build(){
  if (process.argv.length !== 3) throw Error('Run node tools/build-local.cjs /path/to/original/Workmant-AR01');
  const original = fs.realpathSync(process.argv[2]);
  if (original === fs.realpathSync(repositorySource)) throw Error('Use your original unpacked release as the input.');
  if (fs.existsSync(target)) throw Error('Output exists. Move the old .local-build/Workmant-AR01 aside and try again.');
  if (fs.existsSync(local) && fs.lstatSync(local).isSymbolicLink()) throw Error('The output directory must be local.');
  const inputs = {};
  for (const [name,digest] of Object.entries(expected)) {
    const file = path.join(original, name);
    if (!fs.lstatSync(file).isFile()) throw Error('Expected a regular file for '+name);
    const data = fs.readFileSync(file);
    if (hash(data) !== digest) throw Error('Unexpected '+name+'. Use the original v3.1.0 ZIP, extracted without editing.');
    inputs[name] = data;
  }
  fs.mkdirSync(local,{recursive:true,mode:0o700});
  const temp = fs.mkdtempSync(path.join(local,'build-'));
  try {
    fs.cpSync(repositorySource,temp,{recursive:true});
    for (const [name,bytes] of Object.entries(inputs)) {
      const to = path.join(temp,name);
      if (!fs.lstatSync(to).isFile()) throw Error('Invalid template for '+name);
      fs.writeFileSync(to,bytes);
    }
    fs.renameSync(temp,target);
  } catch(err) {
    fs.rmSync(temp,{recursive:true,force:true});
    throw err;
  }
  console.log('Configured extension written to '+target);
  console.log('Keep this directory private. Back up your existing history before any browser update.');
}
try { build() } catch (e) { console.error(e.message); process.exitCode=1; }
