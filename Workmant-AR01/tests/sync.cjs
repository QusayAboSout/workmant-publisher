'use strict';
// No network, browser, real posting or access to device files.
const assert=require('node:assert/strict');
const {instance,lib}=require('./check.cjs');
const {openDesk,choose,content,disk}=require('./desk.cjs');

function sharedFolder(){
  const files=new Map([['unrelated.json','not a Workmant file']]);
  return {
    name:'Publisher',files,writes:0,allowed:true,
    async queryPermission(){return this.allowed?'granted':'prompt'},
    async requestPermission(){return this.allowed?'granted':'denied'},
    async *entries(){
      for(const name of [...files.keys()])yield [name,await this.getFileHandle(name)];
    },
    async getFileHandle(name){
      const folder=this;
      return {kind:'file',async getFile(){return new File([files.get(name)],name)},
        async createWritable(){
          let temp;
          return {async write(text){temp=text},async close(){files.set(name,temp);folder.writes++}};
        }};
    }
  };
}
function env(folder){
  return {window:{addEventListener(){},showDirectoryPicker:async()=>folder,
    setInterval(fn,ms){assert.equal(ms,30000);this.poll=fn}}};
}
function del(d,code){
  d.ui.search.value=code;d.ui.search.oninput();
  const button=d.ui.directory.children[0].children[1].children[1];
  assert.equal(button.attrs['aria-label'],'Delete '+code+' from Publisher');
  return button.click();
}
function restore(d,code){
  d.ui.showDeleted.click();
  return d.ui.deletedList.children.find(e=>e.children[1].attrs['aria-label']==='Restore '+code).children[1].click();
}
function snapshot(d){return JSON.parse(d.run('JSON.stringify(localSnapshot())'))}
function send(d,copy){
  const file=new File([JSON.stringify(copy)],'Workmant-sync.json',{type:'application/json'});
  return d.ui.syncFile.onchange({target:{files:[file]}});
}
async function directory(){
  const fb=instance(),db=disk();
  let d=await openDesk(fb,db,{confirm:()=>false});
  await del(d,'AR01');assert.equal(d.ui.showDeleted.textContent,'Deleted (0)');
  d=await openDesk(fb,db);
  choose(d,'AR01');choose(d,'HE03');
  d.ui.showSelected.click();await d.ui.deleteSelected.click();
  assert.equal(d.ui.selectedDialog.open,false);assert.equal(d.ui.quantity.textContent,'0 selected');
  assert.deepEqual(d.ui.filters.children.map(c=>c.textContent),['All 45','Arabic 41','Hebrew 4']);
  assert.equal(d.ui.showDeleted.textContent,'Deleted (2)');
  assert.equal(fb.history()[0].pilot,true);
  d=await openDesk(fb,db);
  assert.equal(d.ui.directory.children.length,45);
  assert.throws(()=>d.run("newPlan(['AR01'])"),/deleted/);
  await restore(d,'AR01');
  assert.equal(d.ui.quantity.textContent,'0 selected');
  assert.equal(d.ui.showDeleted.textContent,'Deleted (1)');
  d.ui.closeDeleted.click();
  await del(d,'AR42');await restore(d,'AR42');
  assert.throws(()=>d.run("newPlan(['AR42'])"),/prohibits/);
  assert.equal(fb.stats().clicks,0);
  console.log('OK · cancel, bulk delete, counts, reload, restore, posting history and group rules');
}
async function manual(){
  const a=instance(),b=instance(),left=await openDesk(a,disk()),right=await openDesk(b,disk());
  await del(left,'AR03');await del(right,'HE02');
  assert.equal(right.ui.connectFolder.hidden,true);
  left.run('downloadBlob=(blob,name)=>{window.copy={blob,name}}');
  await left.ui.exportSync.click();
  const {blob,name}=left.run('window.copy');
  assert.match(name,/^Workmant-sync-.*\.json$/);
  const before=JSON.parse(await blob.text());
  await send(right,before);
  assert.equal(right.ui.showDeleted.textContent,'Deleted (2)');
  await restore(right,'AR03');await send(left,snapshot(right));await send(left,before);
  assert.equal(left.run("groupRemoved('AR03')"),false);
  assert.equal(left.run("groupRemoved('HE02')"),true);
  const good=snapshot(left);
  for(const change of [s=>s.pageId='0',s=>s.edits.groups.AR03.id='0',s=>s.history[0].link='https://example.org/',
    s=>s.history[0].code='XX99',s=>s.edits.preferences.limit={value:999,revised:1}]){
    const bad=structuredClone(before);change(bad);await send(left,bad);
    assert.equal(left.ui.syncMessage.className,'fail');assert.deepEqual(snapshot(left),good);
  }
  const old=instance();
  old.data.set('workmant.ar01.history.1',JSON.stringify([{id:'old-post',state:'inspect',key:'v1',at:'2026-12-12T17:15:43Z',snippet:lib.pilotText}]));
  const legacy=await openDesk(old,disk());await send(legacy,good);await send(left,snapshot(legacy));
  assert.equal(old.history().length,1);assert.equal(old.history()[0].key,'v1');assert.equal(a.history().length,1);
  assert.equal(a.stats().clicks+b.stats().clicks,0);
  console.log('OK · JSON export, merge both ways, stale edits, untrusted files and legacy launch post');
}
async function safeImport(){
  const a=instance({result:'live'}),b=instance(),right=await openDesk(b,disk());
  const left=await openDesk(a,disk());choose(left,'AR02');await content(left,'أجور العمال','job.png');
  await left.ui.publish.click();await del(left,'HE02');
  const saved=snapshot(left),before=snapshot(right);
  const cancel=await openDesk(b,disk(),{confirm:()=>false});
  await send(cancel,saved);assert.deepEqual(snapshot(cancel),before);
  const write=b.localStorage.setItem;
  b.localStorage.setItem=(k,v)=>{
    if(k==='workmant.publisher.edits.1')throw Error('Storage quota exceeded');
    write(k,v);
  };
  await send(right,saved);assert.match(right.ui.syncMessage.textContent,/quota/);
  assert.deepEqual(snapshot(right),before);
  b.localStorage.setItem=write;await send(right,saved);
  const conflict=structuredClone(saved);
  const row=conflict.history.find(r=>r.code==='AR02');
  row.state='skip';row.verified=true;row.revised+=1000;
  await send(right,conflict);
  assert.equal(b.history().find(r=>r.code==='AR02').state,'live');
  assert.equal(b.stats().clicks,0);
  console.log('OK · cancelled import, storage failure rollback and conflicting result protection');
}
async function folderSync(){
  const dir=sharedFolder(),a=instance({result:'live'}),b=instance({result:'live'}),db=disk();
  const left=await openDesk(a,disk(),env(dir));
  let right=await openDesk(b,db,env(dir));
  await left.ui.connectFolder.click();await right.ui.connectFolder.click();
  assert.equal(dir.files.size,3);assert.equal(dir.writes,2);
  assert.match(right.ui.syncMessage.textContent,/1 other device file/);
  choose(right,'AR03');await content(right,'مسودة خاصة','private.png');
  await del(left,'AR03');
  left.ui.interval.value='3';await left.ui.interval.onchange();
  left.ui.continueUnconfirmed.checked=false;await left.ui.continueUnconfirmed.onchange();
  right.run('window.poll()');
  await new Promise(setImmediate);
  assert.equal(right.ui.showDeleted.textContent,'Deleted (1)');
  assert.equal(right.ui.quantity.textContent,'0 selected');assert.equal(right.ui.interval.value,'3');
  assert.equal(right.ui.continueUnconfirmed.checked,false);
  assert.equal(right.ui.caption.value,'مسودة خاصة');
  await restore(right,'AR03');await left.ui.syncNow.click();
  assert.equal(left.ui.showDeleted.textContent,'Deleted (0)');
  assert.doesNotMatch([...dir.files.values()].join(' '),/private.png|مسودة خاصة|data:image/);
  const count=dir.writes;await right.ui.syncNow.click();await left.ui.syncNow.click();
  assert.equal(dir.writes,count);
  choose(left,'AR02');await content(left,'إدارة المشروع','job.png');await left.ui.publish.click();
  assert.equal(a.stats().clicks,1);
  right=await openDesk(b,db,env(dir));
  assert.equal(right.ui.interval.value,'3');assert.equal(right.ui.quantity.textContent,'0 selected');
  assert.equal(b.history().find(r=>r.code==='AR02').state,'live');
  assert.equal(right.run('plan'),null);assert.equal(right.ui.caption.value,'');
  const original=snapshot(left);
  right.ui.list.children[b.history().findIndex(r=>r.code==='AR02')].children.at(-1).children.at(-1).click();
  right.ui.reason.value='Checked in group';right.ui.outcome.value='live';
  right.ui.url.value=lib.destination('AR02').url+'posts/400/';
  await right.ui.resolveForm.onsubmit({preventDefault(){}});
  await left.ui.syncNow.click();await send(left,original);
  assert.match(a.history().find(r=>r.code==='AR02').note,/Checked in group/);
  choose(right,'AR02');await content(right,'إدارة المشروع','job.png');await right.ui.publish.click();
  assert.equal(b.stats().clicks,0);assert.ok(b.history().some(r=>r.locked));
  dir.allowed=false;
  choose(right,'AR04');await right.ui.publish.click();
  assert.equal(b.stats().clicks,0);assert.equal(right.ui.syncWarning.hidden,false);
  dir.allowed=true;await right.ui.syncNow.click();assert.equal(right.ui.syncWarning.hidden,true);
  await right.ui.disconnectFolder.click();
  assert.equal(db.cache.has('syncDirectory'),false);
  assert.equal(dir.files.get('unrelated.json'),'not a Workmant file');
  assert.equal(right.run('connection'),null);
  console.log('OK · two linked profiles, polling, folder permissions, log edits, duplicate protection and local-only drafts');
}
async function queueSafety(){
  const dir=sharedFolder(),a=instance({result:'live'}),b=instance(),db=disk();
  const left=await openDesk(a,db,env(dir)),right=await openDesk(b,disk(),env(dir));
  await left.ui.connectFolder.click();await right.ui.connectFolder.click();
  for(const code of ['AR02','AR03','AR04'])choose(left,code);
  await content(left,'تتبع حسابات المشروع','saved.png');left.ui.interval.value='1';
  await left.ui.publish.click();assert.equal(a.stats().clicks,1);assert.ok(db.cache.has('current'));
  await del(right,'AR03');await left.ui.resume.click();
  assert.equal(a.stats().clicks,1);
  assert.match(left.ui.note.textContent,/Review/);
  assert.equal(left.ui.remaining.children.length,1);
  assert.equal(a.history().find(r=>r.code==='AR03').state,'skip');
  await restore(right,'AR03');await left.ui.syncNow.click();await left.ui.resume.click();
  assert.equal(a.stats().clicks,2);assert.equal(a.history().find(r=>r.code==='AR04').state,'live');
  assert.equal(db.cache.has('current'),false);assert.ok(db.cache.has('syncDirectory'));
  for(const code of ['AR05','AR06','AR07'])choose(left,code);
  left.ui.interval.value='0';
  const entries=dir.entries;
  let reads=0;
  dir.entries=async function*(){
    if(++reads===2)await del(right,'AR07');
    yield* entries.call(this);
  };
  await left.ui.publish.click();
  assert.equal(a.stats().clicks,4);
  assert.equal(a.history().find(r=>r.code==='AR07').state,'skip');
  assert.equal(left.ui.remaining.children.length,0);
  assert.equal(b.stats().clicks,0);
  console.log('OK · remote deletion before Continue and during a run, no revived queue tasks');
}
(async()=>{
  await directory();await manual();await safeImport();await folderSync();await queueSafety();console.log('PASS');
})().catch(e=>{console.error(e);process.exitCode=1});

