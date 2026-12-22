'use strict';
const editsKey='workmant.publisher.edits.1';
function readEdits(){
  const raw=localStorage.getItem(editsKey);
  if(raw===null)return {groups:{},preferences:{}};
  const edits=JSON.parse(raw);
  if(!edits?.groups||!edits.preferences)throw Error('Publisher settings are unreadable. Check your sync backup.');
  return edits;
}
function groupRemoved(code){
  return readEdits().groups[code]?.value===true;
}
function nextRevision(prior=0){
  return Math.max(Date.now(),prior+1);
}
// Version 1 stored its posting log in this same extension origin.
function readLog(){
  const rows=JSON.parse(localStorage.getItem(historyKey)||'[]');
  if(!Array.isArray(rows)||rows.some(r=>!r||!r.id||!['pending','live','skip','inspect'].includes(r.state)))
    throw Error('The posting log is unreadable. Check your backup before publishing.');
  for(const row of rows){
    if(!row.code)row.code='AR01';
    destination(row.code);
  }
  return rows;
}
function writeVerified(key,value){
  const copy=JSON.stringify(value);
  localStorage.setItem(key,copy);
  if(localStorage.getItem(key)!==copy)throw Error('Could not save the local posting log or queue. Check available browser storage.');
}
function storeLog(rows){writeVerified(historyKey,rows)}
function keepRow(record){
  const rows=readLog();
  const i=rows.findIndex(r=>r.id===record.id);
  record.revised=nextRevision(rows[i]?.revised);
  if(i===-1)rows.unshift(record);else rows[i]=record;
  storeLog(rows);
}
// The verified pilot carries over even on a fresh install. Never reclassify an unrelated attempt.
function importPilot(){
  const rows=readLog();
  if(rows.some(r=>r.id==='20261212-AR01-01'||r.pilot||r.link===pilotLink))return;
  const at='2026-12-12T17:15:43.000Z';
  let row=rows.find(r=>r.code==='AR01'&&isPilot(r.snippet)&&Math.abs(Date.parse(r.at)-Date.parse(at))<120000&&r.state!=='skip');
  if(!row){
    row={code:'AR01',id:'20261212-AR01-01',at,snippet:pilotText,file:'sample.png',key:''};
    rows.push(row);
  }
  row.pilot=true;
  if(!row.state||row.state==='inspect'){
    row.state='pending';row.note='Example record for the offline tests.';
  }
  if(!row.link&&row.state==='pending')row.link=pilotLink;
  storeLog(rows);
}
function timeout(promise,ms){
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(Error('Facebook did not respond in time.')),ms);
  })]).finally(()=>clearTimeout(timer));
}
async function sameWorkDocument(tabId,key){
  if(tabId==null||!key)return false;
  try{
    const page=await timeout(chrome.tabs.sendMessage(tabId,{cmd:'ping'}),3500);
    return page?.key===key&&!!page.route;
  }catch{return false}
}
class SingleGroupRun{
  constructor(g,onProgress,tabId,batch,previousKey=''){
    if(!g?.allowed)throw Error('This destination is blocked.');
    this.g=g;this.show=onProgress;this.id=crypto.randomUUID();this.batch=batch;
    this.cancelled=false;this.committed=false;this.tabId=tabId??null;this.key=previousKey;
  }
  checkStop(){
    if(!this.committed&&groupRemoved(this.g.code))throw Error('This group was deleted from Publisher.');
    if(this.cancelled)throw Error('Paused before submission. Check for an unfinished Facebook draft.');
    if(Date.now()-this.began>5*60*1000)throw Error('The group check took too long. Check the Facebook tab.');
  }
  stop(){if(!this.committed)this.cancelled=true}
  async load(target){
    this.checkStop();
    const url=linksFor(this.g)[target], previous=this.key;
    if(this.tabId===null){
      // Keep the work tab in the publisher window. Do not switch back to it
      // on every page change when the user has selected a different tab.
      const desk=await chrome.tabs.getCurrent();
      if(!desk)throw Error('Cannot find the publisher window. Reopen Workmant and continue.');
      const tab=await chrome.tabs.create({url,windowId:desk.windowId,active:this.readOnly?false:desk.active});
      this.tabId=tab.id;
    }else{
      // A user may have navigated this exact tab to another website. Do not
      // replace their page when reusing the tab for the next group.
      if(!await sameWorkDocument(this.tabId,previous))
        throw Error('The Facebook work tab was closed, changed or reloaded. Check the last result before continuing.');
      this.checkStop();
      await chrome.tabs.update(this.tabId,{url});
    }
    const until=Date.now()+42000;
    while(Date.now()<until){
      this.checkStop();
      let answer;
      try{answer=await timeout(chrome.tabs.sendMessage(this.tabId,{cmd:'ping'}),3500)}catch{}
      if(answer?.route===target&&answer.code===this.g.code&&answer.key&&answer.key!==previous){
        this.key=answer.key;return;
      }
      await sleepFor(280);
    }
    throw Error('Could not reach '+this.g.code+'. Check Facebook login, group access, and site permissions.');
  }
  async call(cmd,body={}){
    this.checkStop();
    let reply;
    try{reply=await timeout(chrome.tabs.sendMessage(this.tabId,{cmd,run:this.id,key:this.key,code:this.g.code,...body}),cmd==='prepare'?175000:54000)}
    catch{throw Error('Contact with the Facebook tab was lost. Review its last activity.')}
    if(!reply?.ok){
      if(cmd==='submit'&&reply?.clicked===false)this.committed=false;
      throw Object.assign(Error(reply?.error||'No Facebook result.'),{kind:reply?.kind});
    }
    return reply.value;
  }
  // Read-only lookup for existing attempts. This code never prepares a draft.
  async recheck(snippet){
    this.began=Date.now();this.readOnly=true;
    if(!snippet)throw Error('No caption excerpt was saved. Check the group manually.');
    await this.load('group');
    const live=await this.call('findPost',{text:snippet,where:'group'});
    if(live?.link)return postLink(live.link,this.g);
    if(live?.manage){
      await this.load('pending');
      const pending=await this.call('findPost',{text:snippet,where:'pending'});
      return postLink(pending?.link,this.g);
    }
    return '';
  }
  async execute(input){
    // Disable actual browser jobs when the sample source is loaded as an extension.
    if(globalThis.location?.protocol==='chrome-extension:' && globalThis.chrome?.runtime?.id)
      throw Error('Offline sample. See the repository README to build a configured local copy.');
    this.began=Date.now();
    const check=!input,g=this.g;
    if(groupRemoved(g.code))throw Error(g.code+' was deleted from Publisher.');
    let record;
    if(!check){
      checkCaption(input.text,g.lang);
      if(!input.fingerprint||!input.image?.data)throw Error('Choose a photo and caption first.');
      record={id:this.id,batch:this.batch,code:g.code,key:input.fingerprint,normal:input.normal,
        at:new Date().toISOString(),snippet:bodyOnly(input.text).slice(0,110),file:input.image.name,link:'',state:'skip',note:''};
      const prior=duplicate(readLog(),g,input);
      if(prior){
        record.note='Skipped an earlier '+states[prior.state].toLowerCase()+' entry for this group. No new click.';
        record.link=postLink(prior.link,g);record.locked=true;
        keepRow(record);
        return record;
      }
      storeLog(readLog());
    }
    try{
      this.show('Checking group rules','Reviewing the group’s About page.');
      await this.load('rules');
      const rules=await this.call('rules');
      if(!rules?.checked)throw Error('Group rules could not be checked.');
      this.show('Verifying the Page','Checking the selected group and the Workment Page ID.');
      await this.load('group');
      const scan=await this.call('scan');
      if(!check&&scan.pending!==null&&scan.pending!==0){
        this.show('Checking pending posts','Looking for the same opening under this Page.');
        await this.load('pending');
        await this.call('pending',{text:input.text,expected:scan.pending});
        await this.load('group');
      }
      this.show(check?'Checking the empty composer':'Preparing the post',check?'No upload or Post click.':'Verifying the caption, photo and Post button.');
      const ready=await this.call('prepare',check?{check:true}:{check:false,previous:scan.pending,text:input.text,image:input.image,fingerprint:input.fingerprint});
      this.checkStop();
      if(check){
        if(!ready.tested)throw Error('The composer check was inconclusive.');
        return {state:'tested',note:'Group, Page, empty composer, photo input and Post button verified. No submission.'};
      }
      if(!ready.prepared)throw Error('Draft preparation was incomplete.');
      if(duplicate(readLog(),g,input))throw Error('An earlier attempt is in your log. Check Facebook.');
      this.show('Submitting once','Waiting for confirmation. Keep both tabs open.');
      this.checkStop();
      // This durable lock precedes the one and only submit message, even on lost responses.
      record.state='inspect';record.at=new Date().toISOString();
      record.note='Submission started. Verify Facebook before any retry.';
      keepRow(record);this.committed=true;
      const result=await this.call('submit');
      if(!['pending','live','inspect'].includes(result?.state))throw Error('No confirmed result.');
      record={...record,state:result.state,note:result.note,link:postLink(result.link,g),halt:!!result.halt};
      keepRow(record);
      // Only a normal timeout on a verified, closed composer may advance.
      // Lost messages, exceptions, open drafts and warnings never set this flag.
      const quiet=record.state==='inspect'&&result.closedWithoutReceipt===true;
      if(!record.halt&&!record.link&&(record.state==='pending'||(quiet&&result.canLookUp))){
        this.show('Checking Manage posts',quiet?'Looking for this exact post under the Workment Page. No second click.':'Looking for the direct link to the pending post.');
        try{
          await this.load('pending');
          const found=await this.call('lookup',{text:input.text,verify:quiet});
          const link=postLink(found?.link,g);
          if(link.includes('/pending_posts/')){
            record.link=link;
            if(quiet){
              record.state='pending';
              record.note='Found this Page’s matching submission and pending link in Manage posts.';
            }
            keepRow(record);
          }
        }catch(err){
          record.note+=' Could not finish the link check. '+err.message;
          record.halt=true;keepRow(record);
        }
      }
      if(quiet&&!record.halt&&record.state==='inspect'){
        this.show('Checking the group feed','Looking for a matching Workment post. No second click.');
        try{
          await this.load('group');
          const found=await this.call('findPost',{text:input.text,where:'group',exclude:result.previousLinks});
          const link=postLink(found?.link,g);
          if(link&&!link.includes('/pending_posts/')){
            record.link=link;record.state='live';
            record.note='Matched the Page, caption and new group post link after reopening the feed.';
            keepRow(record);
          }
        }catch(err){
          record.note+=' The feed check stopped. '+err.message;
          record.halt=true;keepRow(record);
        }
      }
      return {...record,closedWithoutReceipt:quiet&&record.state==='inspect'&&!record.halt};
    }catch(e){
      const state=this.committed?'inspect':'skip';
      const note=String(e.message||'The run stopped.')+(this.committed?' Check Facebook before any retry.':'');
      // Only these two pre-composer checks set a group aside. All other
      // failures, account warnings and unknown click results retain their stops.
      const hold=!this.committed&&['groupReview','pendingList'].includes(e.kind)?e.kind:'';
      const result={...record,state,note,retry:!this.committed&&!hold&&e.kind!=='excluded'};
      if(hold){result.hold=hold;result.locked=true}
      if(record)keepRow(result);
      return result;
    }
  }
}
