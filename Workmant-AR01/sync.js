'use strict';
// Sync is opt-in. Only publisher data travels, never queues, group definitions or credentials.
const syncSchema='workmant-publisher-1';
const connectionKey='workmant.publisher.connection.1';
const folderSlot='syncDirectory';
const filePrefix='Workmant-Publisher-';
const syncName=/^Workmant-Publisher-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$/i;
const validPreferences={
  limit:value=>[0,1,3,5,10].includes(value),
  continueUnconfirmed:value=>typeof value==='boolean'
};

function editDirectory(codes,deleted){
  const edits=readEdits();
  for(const code of codes){
    const g=destination(code);
    const previous=edits.groups[code];
    edits.groups[code]={id:g.id,value:deleted,revised:nextRevision(previous?.revised)};
  }
  writeVerified(editsKey,edits);
}
function editPreference(key,value){
  if(!Object.hasOwn(validPreferences,key)||!validPreferences[key](value))throw Error('Invalid publishing option.');
  const edits=readEdits();
  const previous=edits.preferences[key];
  edits.preferences[key]={value,revised:nextRevision(previous?.revised)};
  writeVerified(editsKey,edits);
}
function localSnapshot(){
  return {format:syncSchema,pageId:PAGE.pageId,edits:readEdits(),history:readLog()};
}
function objectRecord(value){
  return value!==null&&typeof value==='object'&&!Array.isArray(value);
}
function validRevision(n){
  return Number.isSafeInteger(n)&&n>=0&&n<8640000000000000;
}
const logText=['batch','note','snippet','file','link','share','key','normal','hold'];
const logFlags=['locked','retry','pilot','verified','halt'];
function fields(source,keys){
  return Object.fromEntries(keys.filter(k=>Object.hasOwn(source,k)).map(k=>[k,source[k]]));
}
function checkSnapshot(data){
  if(data?.format!==syncSchema||data.pageId!==PAGE.pageId||!objectRecord(data.edits?.groups)||
    !objectRecord(data.edits.preferences)||!Array.isArray(data.history)){
    throw Error('Choose a Workmant sync file for this Page.');
  }
  const edits={groups:{},preferences:{}},history=[];
  for(const [code,entry] of Object.entries(data.edits.groups)){
    if(entry?.id!==destination(code).id||typeof entry.value!=='boolean'||!validRevision(entry.revised))
      throw Error('Unrecognized group edit in the sync file.');
    edits.groups[code]=fields(entry,['id','value','revised']);
  }
  for(const [key,entry] of Object.entries(data.edits.preferences)){
    if(!Object.hasOwn(validPreferences,key)||!validPreferences[key](entry?.value)||!validRevision(entry.revised))
      throw Error('Invalid pause setting in the sync file.');
    edits.preferences[key]=fields(entry,['value','revised']);
  }
  const ids=new Set();
  for(const row of data.history){
    if(!objectRecord(row)||typeof row.id!=='string'||!row.id||ids.has(row.id)||
      !['skip','inspect','pending','live'].includes(row.state)||typeof row.at!=='string'||
      !Number.isFinite(Date.parse(row.at))||!validRevision(row.revised??0))
      throw Error('Invalid posting log in the sync file.');
    const group=destination(row.code);
    for(const field of logText){
      if(row[field]!=null&&typeof row[field]!=='string')throw Error('Invalid log text in the sync file.');
    }
    for(const field of logFlags){
      if(row[field]!=null&&typeof row[field]!=='boolean')throw Error('Invalid log flags in the sync file.');
    }
    if(row.link&&!postLink(row.link,group))throw Error('A post link does not match its group.');
    if(row.share&&!shareLink(row.share))throw Error('Invalid Facebook share link in the posting log.');
    if(row.pilot&&row.code!=='AR01')throw Error('Invalid launch post in the sync file.');
    if(row.hold&&(!['groupReview','pendingList'].includes(row.hold)||row.state!=='skip'||row.retry))
      throw Error('Invalid held group in the sync file.');
    ids.add(row.id);
    const record=fields(row,['id','code','at','state','revised',...logText,...logFlags]);
    if(record.link)record.link=postLink(record.link,group);
    if(record.share)record.share=shareLink(record.share);
    history.push(record);
  }
  return {format:syncSchema,pageId:PAGE.pageId,edits,history};
}

async function readSyncFile(file){
  if(!file.size||file.size>16*1024*1024)throw Error('The sync file is empty or too large.');
  let data;
  try{data=JSON.parse(await file.text())}
  catch{throw Error('Could not read the sync file. Wait for the file to finish downloading.')}
  return checkSnapshot(data);
}

// Restores are explicit edits. An older copy can never undo a newer deletion or restore.
function mergeEdits(local,other){
  for(const [key,change] of Object.entries(other)){
    const previous=local[key];
    if(!previous||change.revised>previous.revised||
      (change.revised===previous.revised&&change.value>previous.value)){
      local[key]=change;
    }
  }
}
function resultRank(row){
  if(row.state==='live'||row.state==='pending')return 3;
  if(row.state==='inspect'||row.verified)return 2;
  return 1;
}
function mergeResult(current,other){
  if(!current)return other;
  if(current.pilot&&other.pilot){
    // Version 1 used a local ID for the same launch post. Keep its original fingerprint.
    other={...current,state:other.state,note:other.note,link:other.link,share:other.share,
      revised:other.revised,verified:other.verified,retry:other.retry};
  }else if(current.code!==other.code||current.batch!==other.batch||current.key!==other.key||
     current.normal!==other.normal||current.at!==other.at)
    throw Error('Conflicting posting IDs. Check the sync file.');
  // Never let a stale retry or a "not submitted" edit release a confirmed submission.
  const rank=resultRank(other)-resultRank(current);
  if(rank)return rank>0?other:current;
  const time=(other.revised||0)-(current.revised||0);
  if(time)return time>0?other:current;
  if(current.state!==other.state){
    const order=['skip','inspect','pending','live'];
    return order.indexOf(other.state)>order.indexOf(current.state)?other:current;
  }
  const key=row=>JSON.stringify(fields(row,['state','verified','locked','link','share','note','retry','halt']));
  return key(other)>key(current)?other:current;
}
function mergeSnapshots(local,copies){
  const edits={groups:{...local.edits.groups},preferences:{...local.edits.preferences}};
  const rows=new Map(local.history.map(row=>[row.id,row]));
  let changed=false;
  let pilotId=local.history.find(row=>row.pilot)?.id;
  for(const raw of copies){
    const copy=checkSnapshot(raw);
    mergeEdits(edits.groups,copy.edits.groups);
    mergeEdits(edits.preferences,copy.edits.preferences);
    for(const other of copy.history){
      if(other.pilot&&!pilotId)pilotId=other.id;
      const id=other.pilot?pilotId:other.id;
      const previous=rows.get(id);
      const winner=mergeResult(previous,other);
      if(winner!==previous){
        rows.set(id,winner);
        changed=true;
      }
    }
  }
  const history=changed?[...rows.values()].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)):local.history;
  return {format:syncSchema,pageId:PAGE.pageId,edits,history};
}

function applySnapshot(local,next){
  const logChanged=next.history!==local.history;
  const editsChanged=JSON.stringify(local.edits)!==JSON.stringify(next.edits);
  if(!logChanged&&!editsChanged)return false;
  // The same Web Lock as publishing protects these writes. Roll back on quota failure.
  const oldLog=localStorage.getItem(historyKey);
  const oldEdits=localStorage.getItem(editsKey);
  try{
    if(logChanged)storeLog(next.history);
    if(editsChanged)writeVerified(editsKey,next.edits);
  }catch(error){
    for(const [key,value] of [[historyKey,oldLog],[editsKey,oldEdits]]){
      if(localStorage.getItem(key)===value)continue;
      if(value===null)localStorage.removeItem(key);
      else localStorage.setItem(key,value);
    }
    throw error;
  }
  return true;
}

async function loadFolderCopies(folder,filename){
  const others=[];
  let own='';
  for await(const [name,handle] of folder.entries()){
    if(handle.kind!=='file'||!syncName.test(name))continue;
    const file=await handle.getFile();
    // getFileHandle creates a zero-length placeholder before the first atomic close.
    if(!file.size)continue;
    const data=await readSyncFile(file);
    if(name===filename)own=JSON.stringify(data);
    others.push(data);
  }
  return {others,own};
}
async function writeFolderCopy(folder,filename,contents){
  const handle=await folder.getFileHandle(filename,{create:true});
  const stream=await handle.createWritable();
  try{
    await stream.write(contents);
    await stream.close();
  }catch(error){
    try{await stream.abort()}catch{}
    throw error;
  }
}
async function exchangeFolder(connection){
  const {folder,device}=connection;
  const filename=filePrefix+device+'.json';
  if(!syncName.test(filename))throw Error('Reconnect your sync folder.');
  if(await folder.queryPermission({mode:'readwrite'})!=='granted')
    throw Error('Use Sync devices → Sync now to allow access to the shared folder.');
  const {others,own}=await loadFolderCopies(folder,filename);
  const local=localSnapshot();
  const next=mergeSnapshots(local,others);
  const contents=JSON.stringify(checkSnapshot(next));
  // One writer per file, so two computers never replace each other's changes.
  if(own!==contents)await writeFolderCopy(folder,filename,contents);
  return {changed:applySnapshot(local,next),peers:others.length-(own?1:0)};
}
