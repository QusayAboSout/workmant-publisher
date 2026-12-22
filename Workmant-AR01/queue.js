'use strict';
const queueKey='workmant.queue.2';
const checkKey='workmant.setup.31',checkSlot='setup-drafts';
function dataURL(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(Error('Could not read the image.'));
    reader.readAsDataURL(file);
  });
}
// The saved queue and the optional folder handle use separate keys.
function payloadStore(op,data,key='current'){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('WorkmantPublisher',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('queue');
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(Error('Close the other publisher tabs and try again.'));
    req.onsuccess=()=>{
      const db=req.result;
      try{
        const tx=db.transaction('queue',op==='get'?'readonly':'readwrite');
        const store=tx.objectStore('queue');
        const q=op==='put'?store.put(data,key):op==='get'?store.get(key):store.delete(key);
        tx.oncomplete=()=>{db.close();resolve(q.result)};
        tx.onabort=()=>{db.close();reject(tx.error||Error('Could not save the queued photos.'))};
      }catch(e){db.close();reject(e)}
    };
  });
}
// Setup has its own progress and file storage. It cannot replace a publishing run.
function savePlan(p){
  if(!p.check)writeVerified(queueKey,p);
  else if(p.checkpoint)writeVerified(checkKey,remaining(p).length?p:null);
}
function remaining(p){return p?p.tasks.filter(t=>!t.done):[]}
function readPlan(){
  const live=readPublishingPlan();
  if(remaining(live).length)return live;
  const setup=JSON.parse(localStorage.getItem(checkKey)||'null');
  if(!setup)return live;
  if(setup.check!==true||!setup.checkpoint||!setup.id||!Array.isArray(setup.tasks)||
     uniqueSelection(setup.tasks.map(t=>t.code)).length!==setup.tasks.length)
    throw Error('The saved setup check could not be read. Reload Publisher.');
  return remaining(setup).length?setup:live;
}
function readPublishingPlan(){
  const p=JSON.parse(localStorage.getItem(queueKey)||'null');
  if(!p)return null;
  if(!p.id||p.check||!Array.isArray(p.tasks)||uniqueSelection(p.tasks.map(t=>t.code)).length!==p.tasks.length)
    throw Error('The local queue is unreadable. Check the posting log.');
  // A click may have been saved just before a tab or browser closed.
  const rows=readLog();
  for(const t of p.tasks){
    const attempts=rows.filter(r=>r.batch===p.id&&r.code===t.code);
    const row=attempts.find(r=>!r.retry||r.state!=='skip')||attempts[0];
    if(row){
      Object.assign(t,{state:row.state,note:row.note,link:row.link,share:row.share||'',hold:row.hold||'',done:!row.retry||row.state!=='skip'});
    }
  }
  return p;
}
function newPlan(codes,limit=0,check=false,continueUnconfirmed=true){
  const groups=uniqueSelection(codes);
  if(groups.some(g=>groupRemoved(g.code)))throw Error('A selected group was deleted. Review the group list.');
  if(!Number.isInteger(limit)||limit<0||limit>destinations.length)throw Error('Invalid pause interval.');
  return {id:crypto.randomUUID(),created:new Date().toISOString(),limit,check,continueUnconfirmed:!check&&continueUnconfirmed===true,
    tasks:groups.map(g=>({code:g.code,state:'waiting',done:false,note:''})),message:''};
}
const marketKey=g=>g.market+'|'+g.lang;
const versionKey=(plan,g)=>plan.byCountry?marketKey(g):g.lang;
function verifyVersions(plan,versions){
  const checked=new Set();
  for(const t of plan.tasks){
    const g=destination(t.code),key=versionKey(plan,g);
    if(checked.has(key))continue;
    const v=versions[key];
    if(!v||!fileOK(v.file))throw Error('Add the '+key+' image. Use PNG, JPEG or WebP up to 12 MB.');
    if(plan.byCountry&&v.marketKey!==key)throw Error('Country mismatch for '+g.code+'. Check the imported folders.');
    checkCaption(v.text,g.lang);
    if(makeCaption(v.raw)!==v.text)throw Error('The saved '+key+' post changed. Check the queue.');
    checked.add(key);
  }
}
async function startQueue(plan,versions){
  if(remaining(readPlan()).length)throw Error('A saved queue already exists. Continue it or cancel its remaining groups.');
  verifyVersions(plan,versions);
  await payloadStore('put',{id:plan.id,versions});
  try{savePlan(plan)}catch(e){await payloadStore('delete');throw e}
}
async function savedVersions(plan){
  const payload=await payloadStore('get');
  if(!payload||payload.id!==plan.id)throw Error('The original images are unavailable. Cancel the remaining queue and check your log.');
  if(!plan.byCountry)for(const v of Object.values(payload.versions)){
    if(v.text===v2Caption(v.raw))v.text=makeCaption(v.raw);
  }
  verifyVersions(plan,payload.versions);return payload.versions;
}
async function makeInput(v,g){
  checkCaption(v.text,g.lang);
  const bytes=await v.file.arrayBuffer();
  const current=await fingerprint(v.text,bytes,g);
  const normalText=appendLinks(bodyOnly(v.text));
  const normal=normalText===v.text?current:await fingerprint(normalText,bytes,g);
  const oldText=appendLinks(oldBody(v.raw));
  const legacy=oldText===v.text?current:oldText===normalText?normal:await fingerprint(oldText,bytes,g);
  const previous=[];
  for(const text of new Set([v2Caption(v.raw),appendLinks(oldCleanBody(v.raw)),appendLinks(bodyOnly(v.text)+'\n\nhttps://apps.apple.com/app/id6743938777')])){
    if(![v.text,normalText,oldText].includes(text))previous.push(await fingerprint(text,bytes,g));
  }
  return {text:v.text,fingerprint:current,normal,legacy,previous,image:{name:v.file.name,data:await dataURL(v.file)}};
}
function skipTask(plan,t,note){
  if(!t||t.done)throw Error('There is no remaining group to remove.');
  const record={id:crypto.randomUUID(),batch:plan.id,code:t.code,at:new Date().toISOString(),state:'skip',note,link:''};
  if(!plan.check)keepRow(record);
  Object.assign(t,{state:'skip',done:true,note});savePlan(plan);
}
function skipRemovedGroups(plan){
  for(const task of remaining(plan)){
    if(groupRemoved(task.code))skipTask(plan,task,'Deleted from the publisher directory.');
  }
}
class GroupQueue{
  constructor(progress,change,beforeNext=null){
    this.beforeNext=beforeNext;
    this.progress=progress;this.change=change;this.paused=false;this.job=null;this.tabId=null;this.workKey='';
  }
  pause(){this.paused=true;this.job?.stop()}
  async run(plan,versions){
    if(!plan.check)verifyVersions(plan,versions);
    let finished=0;
    plan.message='';
    for(const task of remaining(plan)){
      if(this.paused){plan.message='Paused by you.';break}
      if(!plan.check&&plan.limit&&finished>=plan.limit){
        plan.message='Reached your pause interval of '+plan.limit+(plan.limit===1?' group.':' groups.');break;
      }
      if(task.done)continue;
      if(this.beforeNext&&finished>0&&await this.beforeNext()&&!plan.check){
        skipRemovedGroups(plan);
        this.change(plan);
        if(task.done)continue;
      }
      if(this.paused){plan.message='Paused by you.';break}
      const g=destination(task.code);
      if(groupRemoved(g.code)){
        const note='Deleted from the publisher directory.';
        if(plan.check){Object.assign(task,{state:'skip',note,done:true});savePlan(plan)}
        else skipTask(plan,task,note);
        this.change(plan);
        continue;
      }
      if(!g.allowed)throw Error('Self-promotion is prohibited in '+g.code+'.');
      this.progress(g,'Starting group',g.lang+' · '+g.market);
      const input=plan.check?null:await makeInput(versions[versionKey(plan,g)],g);
      if(this.paused){plan.message='Paused before starting '+g.code+'.';break}
      const job=new SingleGroupRun(g,(title,note)=>this.progress(g,title,note),this.tabId,plan.id,this.workKey);
      this.job=job;
      const result=await job.execute(input);
      this.tabId=job.tabId;this.workKey=job.key;this.job=null;
      Object.assign(task,{state:result.state,note:result.note,link:result.link||'',hold:result.hold||'',done:!result.retry});
      // A missing acknowledgement is the only unconfirmed outcome that may
      // advance. Never infer permission from a status label or a saved error.
      const proceed=plan.continueUnconfirmed===true&&result.closedWithoutReceipt===true;
      if(this.paused)plan.message='Paused by you. '+(result.retry?result.note:'');
      else if(result.halt||result.retry||(result.state==='inspect'&&!proceed))plan.message=g.code+' · '+result.note;
      savePlan(plan);this.change(plan);finished++;
      if(plan.message)break;
    }
    if(!remaining(plan).length&&!plan.message)plan.message='Finished.';
    savePlan(plan);this.change(plan);
    return plan;
  }
}
