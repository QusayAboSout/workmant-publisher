#!/usr/bin/env node
'use strict';
/*
 * Workmant Publisher v3.1.0  |  Offline scenario audit
 * Run with Node 24, using a trusted, original, extracted v3.1.0 folder.
 * node Workmant-Publisher-v3.1.0-Audit.cjs ./Workmant-AR01
 * Optional --dom outputs a local, network-free HTML test to stdout.
 * Optional --gate returns code 2 for reproduced defects. Code 1 means
 * an unexpected result or a broken test setup. Default output is JSON.
 *
 * Runs original product JS using the release's Node test fixtures. No
 * network calls, browser profile or live Facebook sessions are needed.
 * File blobs, clocks, messages, DOM, IndexedDB and folder sync are models.
 * Each test creates a fresh isolated profile unless it tests a reload.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const args = process.argv.slice(2);
const root = path.resolve(args.find(a=>!a.startsWith('--')) || path.join(__dirname, '..', 'Workmant-AR01'));
const manifest = JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8'));
assert.equal(manifest.version, '3.1.0', 'Use the original unmodified v3.1.0 build.');
const {instance,lib} = require(path.join(root,'tests/check.cjs'));
const {openDesk,disk,choose,content} = require(path.join(root,'tests/desk.cjs'));
const ar='يا مقاول هل تعلم أن إدارة عمالك أصبحت أسهل مع هذا البرنامج الخاص بتسجيل ساعات العمل وتقارير المصاريف والدفعات المالية';
const he='ניהול פרויקטים ותשלומים באתר הבנייה';
const results=[];
const historyKey='workmant.ar01.history.1';
function report(id,scenario,observed,kind) {
  assert(!results.some(r=>r.id===id));
  results.push({id,scenario,observed,kind});
}
function check(id,scenario,observed,expected,kind='GUARD HELD'){
  assert.deepEqual(JSON.parse(JSON.stringify(observed)),expected,id+' | '+scenario+' | got '+JSON.stringify(observed));
  report(id,scenario,observed,kind);
}
const problem=(...p)=>check(...p,'REPRODUCED');
const limit=(...p)=>check(...p,'LIMITATION');
const pair=(country,body=ar,stem=country)=>['txt','png'].map(ext=>{
  const name=stem+'.'+ext;
  return {path:'Posts/'+country+'/'+name,file:new File([ext==='txt'?body:'mock image '+stem],name)};
});
const twoMarkets=()=>[...pair('04-Qatar',ar+' قطر'),...pair('02-UAE',ar+' الإمارات')];
async function profile(options={},overrides={}){
  const fb=instance(options), db=disk(), d=await openDesk(fb,db,overrides);
  return {options,fb,db,d,ui:d.ui};
}
async function prepared(options={},codes=['AR24'],body=ar,overrides={}){
  const p=await profile(options,overrides);
  for(const code of codes)choose(p.d,code);
  await content(p.d,body,'test.png');
  return p;
}
async function importPack(d){
  await d.run('importCountries(pack)');
  assert.equal(d.ui.countryDialog.open,true,d.ui.note.textContent);
  assert(!d.ui.useCountries.disabled);
  d.ui.useCountries.click();
}
async function post(d){
  assert.equal(d.ui.publish.disabled,false,d.ui.ready.textContent);
  await d.ui.publish.click();
}
async function resume(d){
  assert(!d.ui.resume.hidden && !d.ui.resume.disabled,'Continue must be available');
  await d.ui.resume.click();
}
const rows=fb=>fb.history().filter(r=>r.batch);
const states=fb=>rows(fb).map(r=>r.code+' '+r.state).reverse();
const imported=d=>Array.from(d.run('Object.keys(countryPack.versions).filter(k=>!countryPack.versions[k].manual).sort()'));
const selected=d=>Array.from(d.run('[...chosen].sort()'));
const captures=d=>d.run('downloadBlob=(blob,name)=>{capture.blob=blob;capture.name=name}');
const restoreCSV=(d,c)=>d.ui.checkFile.onchange({target:{files:[new File([c.blob],c.name)]}});
const recheck=d=>d.run("recheckButton(readLog()[0]).click()");
async function signals(){
  for(const [id,name,options,expected,kind] of [
    ['N1','Unrelated publication alert with open draft',{notice:'A coworker commented on a post published yesterday.',draftStays:true},[2,'AR24 live','AR25 live'],'REPRODUCED'],
    ['N2','Negative approval count with open draft',{notice:'No posts awaiting approval',draftStays:true},[2,'AR24 pending','AR25 pending'],'REPRODUCED'],
    ['N3','Open draft without alert',{draftStays:true},[1,'AR24 inspect'],'GUARD HELD'],
    ['N4','Explicit account restriction',{notice:'You have reached the limit for today'},[1,'AR24 inspect'],'GUARD HELD'],
    ['N5','Explicit submission error',{notice:'Something went wrong. Try again.'},[1,'AR24 inspect'],'GUARD HELD'],
    ['N6','No receipt with continuation disabled',{},[1,'AR24 inspect'],'GUARD HELD'],
  ]){
    const {fb,d}=await prepared(options,['AR24','AR25']);
    d.ui.continueUnconfirmed.checked=false;
    await post(d);
    check(id,name,[fb.stats().clicks,...states(fb)],expected,kind);
  }
  for(const [id,title,body,prior,extra,after,kind] of [
    ['M1','Recheck finds a different, older campaign with a shared opening',ar+' اشتراك جديد',ar+' إعلان قديم انتهت صلاحيته',{},'live','REPRODUCED'],
    ['M2','Exact short caption on one visible same-Page card','إدارة العمال','إدارة العمال',{},'inspect','LIMITATION'],
    ['M3','Two plausible cards with distinct links',ar,ar,{copies:2},'inspect','GUARD HELD'],
    ['M4','Exact text with a different author',ar,ar,{otherAuthor:true},'inspect','GUARD HELD'],
    ['M5','Unique long card from the correct Page',ar,ar,{},'live','GUARD HELD']
  ]){
    const {fb,d,options}=await prepared({},['AR24'],body);
    await post(d);
    assert.equal(rows(fb)[0].state,'inspect');
    Object.assign(options,extra,{feedText:prior});
    await recheck(d);
    check(id,title,[rows(fb)[0].state,!!rows(fb)[0].link,fb.stats().clicks],[after,after==='live',1],kind);
  }
  {
    const {fb,d,options}=await prepared({},['AR24'],ar+' اشتراك جديد');
    const original=fb.chrome.tabs.sendMessage;
    fb.chrome.tabs.sendMessage=async(t,msg)=>{
      const reply=await original(t,msg);
      if(msg.cmd==='submit')options.feedText=ar+' إعلان قديم انتهت صلاحيته';
      return reply;
    };
    await post(d);
    problem('M6','Different campaign appears only on automatic feed reload',
      [rows(fb)[0].state,!!rows(fb)[0].link,fb.stats().clicks],['live',true,1]);
  }
}
async function recovery(){
  {
    const capture={}, {fb,db,d,options}=await prepared({unverifiedOn:'AR24'},['AR23','AR24','AR25','AR26'],ar,{capture});
    captures(d);
    await d.ui.check.click();
    assert.equal(d.ui.resume.textContent,'Continue check · AR24');
    options.unverifiedOn='AR26';
    await d.ui.ignore.click();
    assert.equal(d.ui.resume.textContent,'Continue check · AR26');
    assert(!selected(d).includes('AR24'));
    d.ui.exportRun.click();
    assert(capture.name.startsWith('Workmant-check-'));
    const reload=await openDesk(fb,db);
    check('R1','Normal local restore after Skip AR24 and another stop',
      [reload.ui.resume.textContent,selected(reload),fb.stats().clicks],['Continue check · AR26',['AR23','AR25','AR26'],0]);
    const dest=await profile();
    await restoreCSV(dest.d,capture);
    const next=dest.ui.resume.textContent;
    await resume(dest.d);
    problem('R2','Original setup CSV restores a deliberately skipped destination',
      [next,selected(dest.d),dest.fb.stats().clicks],['Continue check · AR24',['AR23','AR24','AR25','AR26'],0]);
    await content(dest.d,ar,'check.png');
    await post(dest.d);
    assert(rows(dest.fb).some(r=>r.code==='AR24'&&r.state==='inspect'));
    results.at(-1).observed.push('Separate Publish included AR24');
  }
  {
    const {fb,db,d,options}=await profile({unverifiedOn:'AR24'},{pack:twoMarkets()});
    await importPack(d);await d.ui.check.click();
    assert.equal(d.ui.resume.textContent,'Continue check · AR24');
    db.cache.delete('setup-drafts');
    const e=await openDesk(fb,db);
    assert(e.ui.note.textContent.includes('missing'));
    options.unverifiedOn='';await resume(e);
    assert(e.ui.publish.disabled);
    await content(e,ar+' قطر','Qatar.png');
    assert(!e.ui.publish.disabled);
    options.result='live';await post(e);
    const groups=rows(fb).map(r=>lib.destination(r.code).market);
    limit('R3','Lost setup draft cache switches a restored two-country audience to one manual post',
      [e.run('!!countryPack'),[...new Set(groups)].sort(),fb.stats().clicks,[...new Set(fb.stats().media)]],
      [false,['Qatar','UAE'],12,['Qatar.png']]);
  }
  {
    const {fb,db,d}=await profile({result:'live'},{pack:twoMarkets()});
    await importPack(d);
    d.ui.clear.click();choose(d,'AR22');choose(d,'AR23');
    const before=imported(d);
    d.ui.interval.value='1';
    await post(d);
    assert.equal(fb.stats().clicks,1);
    await resume(d);
    problem('R4','Continue in the same tab removes unselected country drafts',
      [before,imported(d),fb.stats().media],[['Qatar|Arabic','UAE|Arabic'],['Qatar|Arabic'],['04-Qatar.png','04-Qatar.png']]);
    assert(!db.cache.has('current'));
  }
  {
    const {d}=await profile({},{pack:twoMarkets()});await importPack(d);
    d.ui.filters.children[2].click();d.ui.select.click();
    await content(d,he,'Hebrew.png');
    assert.equal(d.ui.caption.value,he);
    assert(selected(d).includes('HE01'));
    d.ui.editMatches.click();d.ui.useCountries.click();d.ui.filters.children[2].click();
    check('R5','Edit matches retains manual Hebrew text and image',
      [d.ui.caption.value===he,d.run('currentDraft().file.name'),selected(d).filter(c=>c.startsWith('HE')).length],[true,'Hebrew.png',5]);
    await importPack(d);d.ui.filters.children[2].click();
    problem('R6','Replace Arabic folder drops the manual Hebrew draft and its selection',
      [d.ui.caption.value,!!d.run('currentDraft().file'),selected(d).filter(c=>c.startsWith('HE')).length,d.ui.directory.children.length],
      ['',false,0,5]);
  }
}
// A minimal private directory with one file per browser profile.
function folder(){
  const files=new Map();
  return {
    files,allowed:true,
    async queryPermission(){return this.allowed?'granted':'prompt'},
    async requestPermission(){return this.allowed?'granted':'denied'},
    async *entries(){for(const name of [...files.keys()])yield [name,await this.getFileHandle(name)]},
    async getFileHandle(name){
      return {kind:'file',async getFile(){return new File([files.get(name)],name)},
        async createWritable(){
          let copy;
          return {async write(text){copy=text},async close(){files.set(name,copy)}};
        }};
    }
  };
}
async function connected(dir){
  const p=await prepared({result:'live'},['AR13'],ar,{window:{addEventListener(){},showDirectoryPicker:async()=>dir}});
  await p.ui.connectFolder.click();
  assert(p.d.run('!!connection?.folder'),p.ui.syncMessage.textContent);
  return p;
}
async function devices(){
  {
    const f=folder(),a=await connected(f),b=await connected(f);
    assert.equal(f.files.size,2);
    await post(a.d);await post(b.d);
    check('S1','Sequential devices with a fully transferred log',
      [a.fb.stats().clicks,b.fb.stats().clicks,!!rows(b.fb)[0].locked],[1,0,true]);
  }
  {
    const f=folder(),a=await connected(f),b=await connected(f);
    let release,arrivals=0;
    const gate=new Promise(resolve=>release=resolve);
    // Both devices reach the same stage before either sends Post.
    const timer=setTimeout(()=>release(),3000);
    for(const p of [a,b]){
      const send=p.fb.chrome.tabs.sendMessage;
      p.fb.chrome.tabs.sendMessage=async(t,m)=>{
        if(m.cmd==='prepare'){if(++arrivals===2)release();await gate}
        return send(t,m);
      };
    }
    try{await Promise.all([post(a.d),post(b.d)])}finally{clearTimeout(timer)}
    assert.equal(arrivals,2);
    const first=rows(a.fb)[0];
    assert(first.key&&rows(b.fb).some(r=>r.key===first.key));
    limit('S2','Two synchronized devices start the same campaign concurrently',
      [a.fb.stats().clicks,b.fb.stats().clicks],[1,1]);
  }
  for(const [id,replica,expected,kind] of [['S3','',[1,1,false],'REPRODUCED'],['S4','{incomplete',[1,0,true],'GUARD HELD']]){
    const f=folder(),a=await connected(f),b=await connected(f);
    await post(a.d);
    const file=[...f.files].find(([,s])=>JSON.parse(s).history.some(r=>r.code==='AR13'&&r.state==='live'));
    assert(file);
    // Profile B has not yet read A's result. Replace A's visible replica
    // with a simulated incomplete transfer at B before B starts.
    f.files.set(file[0],replica);
    await post(b.d);
    check(id,(replica?'Malformed nonempty':'Zero-byte')+' peer JSON at the receiving profile',
      [a.fb.stats().clicks,b.fb.stats().clicks,!!b.ui.syncWarning.textContent],expected,kind);
  }
  {
    const f=folder(),p=await connected(f);choose(p.d,'AR14');
    const send=p.fb.chrome.tabs.sendMessage;
    p.fb.chrome.tabs.sendMessage=async(t,m)=>{
      const reply=await send(t,m);if(m.cmd==='submit')f.allowed=false;return reply;
    };
    await post(p.d);
    const count=p.fb.stats().clicks;
    assert(!p.ui.resume.hidden);
    f.allowed=true;await resume(p.d);
    check('S5','Folder access lost between groups, then restored',
      [count,p.fb.stats().clicks,states(p.fb)],[1,2,['AR13 live','AR14 live']]);
  }
}
async function resilience(){
  {
    const p=await prepared({result:'live'},['AR24','AR25']);
    const send=p.fb.chrome.tabs.sendMessage;
    let once=true;
    p.fb.chrome.tabs.sendMessage=async(t,m)=>{
      const reply=await send(t,m);
      if(m.cmd==='submit'&&once){once=false;throw Error('Lost after click')}
      return reply;
    };
    await post(p.d);const count=p.fb.stats().clicks;
    assert(p.fb.stats().lockAtClick);
    const next=await openDesk(p.fb,p.db);
    await resume(next);
    check('D1','Response lost after first simulated click, reload and continue',
      [count,p.fb.stats().clicks,states(p.fb)],[1,2,['AR24 inspect','AR25 live']]);
  }
  {
    const p=await prepared({result:'live'},['AR24','AR25']);
    const send=p.fb.chrome.tabs.sendMessage;
    p.fb.chrome.tabs.sendMessage=async(t,m)=>{
      const reply=await send(t,m);if(m.cmd==='prepare')p.ui.pause.click();
      return reply;
    };
    await post(p.d);
    check('D2','Pause while the photo and text are prepared',
      [p.fb.stats().clicks,p.fb.stats().uploads,p.fb.api.readPlan().tasks[0].done],[0,1,false]);
  }
  {
    const p=await prepared({result:'live'},['AR24','AR25']);
    const send=p.fb.chrome.tabs.sendMessage;
    p.fb.chrome.tabs.sendMessage=async(t,m)=>{
      const reply=await send(t,m);if(m.cmd==='submit')p.ui.pause.click();
      return reply;
    };
    await post(p.d);
    check('D3','Pause after the click and before the result reaches the queue',
      [p.fb.stats().clicks,states(p.fb),p.fb.api.readPlan().tasks[1].done],[1,['AR24 live'],false]);
  }
  {
    const p=await prepared({result:'live'},['AR24','AR25']);p.ui.interval.value='1';
    await post(p.d);p.db.cache.delete('current');
    const next=await openDesk(p.fb,p.db);
    const warned=next.ui.note.textContent.includes('unavailable');
    await resume(next);await next.ui.resetPost.click();
    check('D4','Missing publishing payload on reload, then Continue and Reset',
      [warned,p.fb.stats().clicks,p.fb.api.readPlan(),states(p.fb)],[true,1,null,['AR24 live','AR25 skip']]);
  }
  {
    const p=await prepared({result:'live'},['AR24','AR25']);p.ui.interval.value='1';
    await post(p.d);
    const original=p.fb.localStorage.setItem;
    p.fb.localStorage.setItem=(k,v)=>{
      if(k===historyKey&&v.length>p.fb.localStorage.getItem(k).length)throw Error('QuotaExceededError');
      return original(k,v);
    };
    const locked=[];
    for(const key of ['resetPost','ignore','end','resume']){
      assert(!p.ui[key].disabled&&!p.ui[key].hidden,key+' must be available');
      await p.ui[key].click();
      locked.push(p.d.run('locked()'));
    }
    problem('D5','Log cannot grow. Reset, Skip, End and Continue all leave the run locked',
      [locked,p.fb.stats().clicks,p.fb.stats().uploads],[[true,true,true,true],1,2]);
  }
  {
    const p=await prepared({result:'live'});
    const original=p.fb.localStorage.setItem;
    p.fb.localStorage.setItem=(k,v)=>{
      if(k===historyKey&&JSON.parse(v).some(r=>r.state==='inspect'))throw Error('Simulated write failure');
      return original(k,v);
    };
    await post(p.d);
    check('D6','Pre-submit log write fails',
      [p.fb.stats().scheduled,p.fb.stats().clicks,p.fb.api.readPlan().tasks[0].done],[0,0,false]);
  }
  {
    const p=await prepared({result:'live'},['AR24','AR25']);
    const original=p.fb.localStorage.setItem;
    p.fb.localStorage.setItem=(k,v)=>{
      if(k===historyKey&&p.fb.stats().clicks)throw Error('Simulated write failure after Post');
      return original(k,v);
    };
    await post(p.d);
    const saved=states(p.fb);
    p.fb.localStorage.setItem=original;
    const next=await openDesk(p.fb,p.db);await resume(next);
    check('D7','Final log write fails after Post, storage recovers, reopen and continue',
      [saved,p.fb.stats().clicks,states(p.fb)],[['AR24 inspect'],2,['AR24 inspect','AR25 live']]);
  }
  {
    const p=await profile();
    p.fb.data.set('workmant.setup.31','{broken');
    const e=await openDesk(p.fb,p.db);
    problem('D8','Malformed setup progress makes the dashboard stale',
      [e.run('stale'),e.ui.resetPost.disabled,e.ui.exportSync.disabled,e.ui.publish.disabled],[true,true,true,true]);
  }
}
async function guards(){
  for(const [id,scenario,opts,expected,kind] of [
    ['G1','One existing identical feed card, byline in strong',{feedText:ar},0,'GUARD HELD'],
    ['G2','Two existing identical feed cards, bylines in strong',{feedText:ar,copies:2},1,'REPRODUCED'],
    ['G3','Matching pending item with visible Manage posts',{duplicate:true},0,'GUARD HELD'],
    ['G4','Same pending fixture with no visible Manage posts link',{duplicate:true,noManage:true},1,'LIMITATION'],
    ['G5','Visible standard promotion ban',{about:'About this group. No promotions or spam.'},0,'GUARD HELD'],
    ['G6','English promotion restriction phrased differently',{about:'About this group. All commercial content is strictly forbidden.'},1,'LIMITATION'],
    ['G7','Arabic rule prohibits advertising',{about:'About this group. لا يُسمح بنشر أي إعلان'},1,'LIMITATION'],
    ['G8','Hebrew rule prohibits commercial advertising',{about:'About this group. חל איסור על פרסום מסחרי'},1,'LIMITATION'],
    ['G9','Unverified Page by the composer',{unverifiedOn:'AR24'},0,'GUARD HELD'],
    ['G10','Page changes inside composer',{wrongDialog:true},0,'GUARD HELD'],
    ['G11','Facebook changes pasted text',{alter:true},0,'GUARD HELD'],
    ['G12','Photo preview never appears',{failedPhoto:true},0,'GUARD HELD'],
  ]){
    const hebrew=id==='G8';
    const p=await prepared({...opts,result:'live'},[hebrew?'HE01':'AR24'],hebrew?he:opts.duplicate?'هذا منشور للتجربة فقط':ar);
    await post(p.d);
    check(id,scenario,{clicks:p.fb.stats().clicks},{clicks:expected},kind);
  }
  for(const [id,notice] of [['N7','Your post could not be published.'],['N8','Your account has been suspended.']]){
    const p=await prepared({notice},['AR24','AR25']);
    assert(p.ui.continueUnconfirmed.checked);
    await post(p.d);
    problem(id,'Default continuation after alert “'+notice+'”',
      [p.fb.stats().clicks,...states(p.fb)],[2,'AR24 inspect','AR25 inspect']);
  }
  {
    const p=await prepared({notice:'Your post could not be published.'},['AR24','AR25']);
    p.ui.continueUnconfirmed.checked=false;
    await post(p.d);
    check('N9','Continuation disabled for the unrecognized failure alert',
      [p.fb.stats().clicks,...states(p.fb)],[1,'AR24 inspect']);
  }
}
// Exercise alternate wording in the *fixture only*. Both label occurrences
// in tests/check.cjs represent the mock audience, before and after paste.
// The Facebook content script and all other product code remain unmodified.
function audienceFixture(label){
  const file=path.join(root,'tests/check.cjs');
  const Module=require('node:module'),vm=require('node:vm');
  const source=fs.readFileSync(file,'utf8');
  assert.equal(source.split('Add groups').length-1,2);
  const mod={exports:{}};
  const fn=vm.runInThisContext(Module.wrap(source.replaceAll('Add groups',label)),{filename:file});
  fn(mod.exports,Module.createRequire(file),mod,file,path.dirname(file));
  return mod.exports.instance({result:'live'});
}
async function audiences(){
  for(const [id,label,clicks,kind] of [
    ['A1','Post to 2 groups',0,'GUARD HELD'],
    ['A2','Post to this group and 1 other group',1,'REPRODUCED'],
    ['A3','Post to 2 other groups',1,'REPRODUCED']
  ]){
    const fb=audienceFixture(label),d=await openDesk(fb,disk());
    choose(d,'AR24');await content(d,ar,'post.png');await post(d);
    check(id,'Mock audience label “'+label+'”',{clicks:fb.stats().clicks},{clicks},kind);
  }
  {
    const p=await profile({result:'live'},{pack:pair('04-Qatar',ar+' دبي الإمارات','Workmant-UAE')});
    await importPack(p.d);p.ui.clear.click();choose(p.d,'AR22');
    await post(p.d);
    limit('A4','UAE text and image placed inside 04-Qatar',
      [states(p.fb),p.fb.stats().media,p.fb.stats().recordedInputs[0].includes('دبي الإمارات')],
      [['AR22 live'],['Workmant-UAE.png'],true]);
  }
  {
    const p=await prepared({result:'live'},['HE01'],ar);
    assert(p.ui.publish.disabled);
    await content(p.d,ar+' א','arabic.png');
    await post(p.d);
    limit('A5','A single Hebrew letter in an Arabic caption satisfies the Hebrew script test',
      [p.fb.stats().clicks,states(p.fb)],[1,['HE01 live']]);
  }
  {
    const p=await profile({result:'live'},{pack:[...pair('11-Israel-Arabic',ar),...pair('13-Israel-Hebrew',he),...pair('12-Regional-MSA',ar)]});
    await importPack(p.d);await post(p.d);
    check('A6','Distinct Israel drafts, AR42 blocked',
      [rows(p.fb).map(r=>r.code).sort(),p.fb.stats().media],
      [['AR41','HE01','HE02','HE03','HE04','HE05'],['11-Israel-Arabic.png',...Array(5).fill('13-Israel-Hebrew.png')]]);
  }
  {
    const p=await profile();
    const groups=p.d.run('destinations.map(g=>({code:g.code,id:g.id,allowed:g.allowed,url:g.url,lang:g.lang}))');
    const routes=new Set(manifest.content_scripts.flatMap(s=>s.matches));
    const expected=new Set(groups.filter(g=>g.allowed).flatMap(g=>[g.url+'*',g.url.slice(0,-1)]));
    assert.deepEqual([...routes].sort(),[...expected].sort());
    check('A7','Unique directory, exact content-script coverage and exclusions',
      [groups.length,new Set(groups.map(g=>g.id)).size,groups.filter(g=>g.lang==='Hebrew').length,groups.filter(g=>!g.allowed).map(g=>g.code),routes.size],
      [47,47,5,['AR42'],92]);
  }
  {
    const p=await profile({result:'live'},{pack:[...pair('02-UAE'),...pair('04-Qatar')]});await importPack(p.d);
    const n=selected(p.d).length;
    p.ui.filters.children[2].click();
    const countWhenFiltered=selected(p.d).length;
    p.ui.select.click();
    check('A8','Hebrew filter preserves earlier Arabic selections and blocks missing Hebrew content',
      [n,countWhenFiltered,selected(p.d).length,p.ui.publish.disabled],[12,12,17,true]);
  }
}
async function correction(){
  const save=d=>d.ui.resolveForm.onsubmit({preventDefault(){}});
  {
    const p=await prepared({},['AR16']);await post(p.d);
    p.d.run('editResultButton(readLog()[0]).click()');
    p.ui.outcome.value='live';p.ui.url.value=lib.destination('AR13').url+'posts/999/';
    await save(p.d);
    check('U1','Direct Facebook link for a different group',
      [p.ui.resolve.open,rows(p.fb)[0].state,!!p.ui.invalid.textContent],[true,'inspect',true]);
    p.ui.url.value='https://www.facebook.com/share/p/ABC12345/?ref=test';p.ui.reason.value='';
    await save(p.d);
    const row=rows(p.fb)[0];
    check('U2','Shared post URL with an empty note saved as a manual reference',
      [p.ui.resolve.open,row.state,!!row.verified,!!row.link,row.share,p.fb.stats().clicks],
      [false,'live',true,false,'https://www.facebook.com/share/p/ABC12345/',1]);
  }
  {
    const p=await prepared({notice:'A coworker commented on a post published yesterday.',draftStays:true});
    await post(p.d);
    p.d.run('editResultButton(readLog()[0]).click()');
    // Emulate even a forced selection of the disabled option to test its handler.
    p.ui.outcome.value='skip';p.ui.url.value='';await save(p.d);
    limit('U3','False Live outcome cannot be changed back to Not submitted',
      [rows(p.fb)[0].state,p.ui.invalid.textContent],['live','Already submitted. Repeat submission stays blocked.']);
  }
  {
    const p=await prepared({result:'live'},['AR24','AR25']);
    const native=p.fb.chrome.tabs.sendMessage;
    p.fb.chrome.tabs.sendMessage=async(t,m)=>{
      if(m.cmd==='submit'){throw Error('Channel gone before the content script receives Post')}
      return native(t,m);
    };
    await post(p.d);
    const first=rows(p.fb)[0];
    assert.equal(p.fb.stats().clicks,0);
    assert.equal(first.state,'inspect');
    p.fb.chrome.tabs.sendMessage=native;
    await resume(p.d);
    check('U4','No receipt when a message fails before delivery. Continue only touches AR25',
      [p.fb.stats().clicks,states(p.fb)],[1,['AR24 inspect','AR25 live']]);
  }
}
async function extendedRuns(){
  const markets=['01-Saudi-Arabia','02-UAE','03-Jordan','04-Qatar','05-Kuwait','06-Oman','07-Palestine','08-Morocco','09-Bahrain','10-Algeria','11-Israel-Arabic','12-Regional-MSA','13-Israel-Hebrew'];
  const pack=markets.flatMap((m,i)=>pair(m,(i===12?he:ar)+' '+m));
  // Independent expected directory order. Do not derive the mapping from the code under test.
  const media=[9,7,5,5,4,4,2,2,1,1,1,0,5].flatMap((n,i)=>Array(n).fill(markets[i]+'.png'));
  const codes=Array.from({length:46},(_,i)=>(i>=41?'HE':'AR')+String(i>=41?i-40:i+1).padStart(2,'0'));
  for(const [i,n] of [0,1,3,5,10].entries()){
    const p=await profile({result:'live'},{pack});
    let d=p.d,opens=0;
    await importPack(d);
    assert.deepEqual(selected(d),codes);
    d.ui.interval.value=String(n);
    await post(d);
    while(p.fb.api.readPlan()?.tasks.some(t=>!t.done)){
      assert(++opens<=45,'Infinite loop while resuming');
      const previous=p.fb.stats().clicks;
      assert.equal(previous,opens*n);
      d=await openDesk(p.fb,p.db);
      assert.equal(previous,p.fb.stats().clicks);
      assert.equal(d.ui.interval.value,String(n));
      await resume(d);
    }
    const stats=p.fb.stats();
    assert.deepEqual(stats.media,media);
    assert.deepEqual(stats.recordedInputs,media.map((f,j)=>lib.makeCaption((j>=41?he:ar)+' '+f.slice(0,-4))));
    assert.deepEqual(rows(p.fb).map(r=>r.code).reverse(),codes);
    assert(rows(p.fb).every(r=>r.state==='live'));
    check('B'+(i+1),'46 destinations, '+(n?'pause every '+n+' and reopen':'no preset pause'),
      {clicks:stats.clicks,reopens:opens,correctPairs:stats.media.length},
      {clicks:46,reopens:n?Math.floor(45/n):0,correctPairs:46});
  }
  {
    // Simulate actual lock denial rather than the bundled always-granted lock.
    let held=false;
    const navigator={locks:{async request(name,options,run){
      if(held)return run(null);
      held=true;
      try{return await run({name})}finally{held=false}
    }}};
    const p=await prepared({result:'live'},['AR13'],ar,{navigator});
    const other=await openDesk(p.fb,p.db,{navigator});
    choose(other,'AR13');await content(other,ar,'test.png');
    await Promise.all([post(p.d),post(other)]);
    check('B6','Two tabs with shared storage and an exclusive same-profile lock',
      [p.fb.stats().clicks,rows(p.fb).length],[1,1]);
  }
  {
    // Delay the permission reply deterministically. No real files are opened.
    const dir=folder(),p=await connected(dir);
    let arrive,release;
    const entered=new Promise(done=>arrive=done);
    const gate=new Promise(done=>release=done);
    dir.queryPermission=async()=>{arrive();await gate;return 'granted'};
    const running=post(p.d);
    await entered;
    const before={busy:p.d.run('busy'),pauseHidden:p.ui.pause.hidden,
      resetOffered:!p.ui.resetPost.disabled && !p.ui.resetPost.hidden,fieldEditable:!p.ui.caption.disabled};
    if(before.resetOffered)await p.ui.resetPost.click();
    if(before.fieldEditable){
      p.ui.caption.value='تم تعديل النص الآن';p.ui.caption.oninput();
    }
    release();await running;
    problem('B7','Delayed folder permission. Reset and late caption edit ignored, original post continues',
      [before,p.fb.stats().clicks,p.fb.stats().recordedInputs[0]===lib.makeCaption(ar)],
      [{busy:true,pauseHidden:true,resetOffered:true,fieldEditable:true},1,true]);
  }
}
// Optional second fixture. Use --dom > offline.html to produce a local
// HTML exercise. It runs the original content script against real DOM
// nodes, a synthetic Facebook layout and a local command channel. It
// never invokes a browser extension or requests a remote resource.
function renderDOM(){
  const read=n=>fs.readFileSync(path.join(root,n+'.js'),'utf8');
  const picture=fs.readFileSync(path.join(root,'logo128.png')).toString('base64');
  const script=String.raw`
'use strict';
if(!Object.hasOwn)Object.hasOwn=(a,k)=>Object.prototype.hasOwnProperty.call(a,k);
if(!Array.prototype.at)Array.prototype.at=function(n){return n<0?this[this.length+n]:this[n]};
if(!String.prototype.replaceAll)String.prototype.replaceAll=function(a,b){return this.split(a).join(b)};
let fresh=0;
if(!crypto.randomUUID)crypto.randomUUID=()=>'test-'+(++fresh);
const picture='PICTURE_DATA';
const target=document.getElementById('fixture'), output=document.getElementById('output');
function element(tag,parent,value='',attrs={}){
  const el=document.createElement(tag);
  for(const [name,v] of Object.entries(attrs))el.setAttribute(name,v);
  el.textContent=value;parent.appendChild(el);return el;
}
function exercise(location,chrome,Date,setTimeout){
  GROUP_CODE
  SHARED_CODE
  FACEBOOK_CODE
}
async function attempt(options){
  const g=lib.destination('AR24');
  const pageURL=g.url+'user/'+g.pageId+'/';
  const body='يا مقاول هل تعلم أن إدارة عمالك أصبحت أسهل مع هذا البرنامج الخاص بتسجيل ساعات العمل وتقارير المصاريف والدفعات المالية';
  const text=lib.makeCaption(body);
  const bytes=Uint8Array.from(atob(picture),c=>c.charCodeAt(0));
  const fingerprint=await lib.fingerprint(text,bytes.buffer,g);
  let receiver,clicks=0,n=0;
  const url='chrome-extension://offline/index.html';
  const fake={runtime:{id:'offline',getURL:()=>url,onMessage:{addListener:fn=>receiver=fn}}};
  class Clock extends Date {static now(){return n}}
  const timer=(cb,ms)=>{n+=ms;window.setTimeout(cb,0)};
  exercise({href:g.url},fake,Clock,timer);
  const send=m=>new Promise(ok=>receiver(m,{id:'offline',url},ok));
  const ping=await send({cmd:'ping'});
  const call=(cmd,data={})=>send({cmd,code:g.code,key:ping.key,run:'offline',...data});
  target.textContent='';
  element('h1',target,g.name);
  const row=element('div',element('div',target));
  element('a',row,g.page,{href:pageURL});
  const write=element('button',row,'Write something...');
  for(let i=0;i<(options.copies||0);i++){
    const card=element('article',target);
    element('a',element('strong',card),g.page,{href:pageURL});
    element('div',card,text,{'data-ad-preview':'message'});
    element('a',card,'View post',{href:g.url+'posts/'+(123+i)+'/'});
  }
  write.onclick=()=>{
    const box=element('div',target,'',{role:'dialog'});
    element('h2',box,'Create post');
    element('a',box,g.page,{href:pageURL});
    element('div',box,'Public group');
    element('div',box,options.label||'Add groups');
    const editor=element('div',box,'',{contenteditable:'true',role:'textbox'});
    const file=element('input',box,'',{type:'file',accept:'image/*'});
    const post=element('button',box,'Post');post.disabled=true;
    file.onchange=()=>element('img',box,'',{width:'128',height:'128',src:'data:image/png;base64,'+picture});
    editor.onpaste=e=>{e.preventDefault();editor.innerText=e.clipboardData.getData('text/plain');post.disabled=false;};
    post.onclick=()=>{
      clicks++;
      if(!options.open)box.remove();
      if(options.alert)element('div',target,options.alert,{role:'alert'});
    };
  };
  const scan=await call('scan');
  if(!scan.ok)throw Error(scan.error);
  const ready=await call('prepare',{check:false,previous:scan.value.pending,text,fingerprint,
    image:{name:'mock.png',data:'data:image/png;base64,'+picture}});
  if(!ready.ok)return [clicks,ready.error,false];
  const reply=await call('submit');
  return [clicks,reply.ok?reply.value.state:reply.error,!!(reply.value&&reply.value.closedWithoutReceipt)];
}
async function go(){
  const cases=[
    ['G1',{copies:1},[0,'A matching post by the Page is already visible. Check Facebook.',false]],
    ['G2',{copies:2,alert:'Your post was published'},[1,'live',false]],
    ['A1',{label:'Post to 2 groups'},[0,'Multiple destinations detected.',false]],
    ['A2',{label:'Post to this group and 1 other group',alert:'Your post was published'},[1,'live',false]],
    ['A3',{label:'Post to 2 other groups',alert:'Your post was published'},[1,'live',false]],
    ['N1',{open:true,alert:'A coworker commented on a post published yesterday.'},[1,'live',false]],
    ['N2',{open:true,alert:'No posts awaiting approval'},[1,'pending',false]],
    ['N3',{open:true},[1,'inspect',false]],
    ['N7',{alert:'Your post could not be published.'},[1,'inspect',true]],
    ['N8',{alert:'Your account has been suspended.'},[1,'inspect',true]]
  ];
  let matched=0;
  for(const [id,options,expected] of cases){
    const result=await attempt(options);
    if(JSON.stringify(result)===JSON.stringify(expected))matched++;
    const line=id+'  '+JSON.stringify(result);
    output.textContent+=line+'\n';console.info('DOM '+line);
  }
  const final=matched+' / '+cases.length+' results agree with the audit baseline.';
  target.textContent='';output.textContent+=final;console.info('DOM '+final);
}
go().catch(e=>{output.textContent+=String(e);console.error('DOM ERROR '+String(e)+' '+e.stack)});
`;
  // Keep the exported browser exercise independent of the installed directory.
  // Only the test destination and a placeholder for the historical pilot are needed.
  const sampleGroups=['AR01','AR24'].map(id=>({
    id, url:'https://www.facebook.com/groups/workmant-sample-'+id+'/',
    market:'Example',lang:'Arabic',name:'Test group '+id,note:'',allowed:true
  }));
  const directory='const GROUPS = '+JSON.stringify(sampleGroups)+';';
  const helpers=read('shared')
    .replace(/^const PAGE=.*$/m,"const PAGE=Object.freeze({pageId:'00000',page:'Test Page'});")
    .replace(/^const pilotLink=.*$/m,"const pilotLink=destination('AR01').url+'pending_posts/00000/';")
    .replace(/^const pilotText=.*$/m,"const pilotText='Test pilot';");
  const shared=directory+'\n'+helpers;
  const js='const lib=(()=>{\n'+shared+'\nreturn {destination,makeCaption,fingerprint};})();\n'+script
    .replace('PICTURE_DATA',()=>picture).replace('GROUP_CODE',()=>directory)
    .replace('SHARED_CODE',()=>helpers).replace('FACEBOOK_CODE',()=>read('facebook'));
  assert(!/facebook[.]com[/]groups[/](?!workmant-sample-)/i.test(js),'Unexpected configured group in browser sample');
  assert(!/<\/script/i.test(js));
  process.stdout.write('<!doctype html><html lang="en"><meta charset="utf-8">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; form-action \'none\'; base-uri \'none\'">'+
    '<title>Workmant · Offline DOM check</title><style>body{font:16px system-ui;margin:2em}#fixture{pointer-events:none}pre{white-space:pre-wrap;line-height:1.6}</style>'+
    '<h2>Workmant · Offline DOM check</h2><p>Simulated controls only. Matching the v3.1.0 baseline includes known defects.</p>'+
    '<p>Each row shows the click count, result and permission to advance without confirmation when applicable.</p>'+
    '<pre id="output"></pre><section id="fixture"></section><script>'+js+'</script></html>');
}
async function main(){
  if(args.includes('--dom')){renderDOM();return}
  await signals();await recovery();await devices();await resilience();
  await guards();await audiences();await correction();await extendedRuns();
  const counts=Object.fromEntries(['GUARD HELD','REPRODUCED','LIMITATION'].map(k=>[k,results.filter(r=>r.kind===k).length]));
  console.log(JSON.stringify({version:manifest.version,node:process.version,total:results.length,counts,results},null,2));
  if(args.includes('--gate') && counts.REPRODUCED)process.exitCode=2;
}
main().catch(e=>{console.error('Completed cases',results.length);console.error(e);process.exitCode=1});
