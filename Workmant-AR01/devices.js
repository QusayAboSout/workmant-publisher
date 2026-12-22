'use strict';

function showDeleted(){
  const list=$('deletedList');
  list.replaceChildren();
  for(const g of destinations.filter(group=>groupRemoved(group.code))){
    const row=el('div','','line deletedEntry'),description=el('div');
    const name=el('strong',g.name),restore=el('button','Restore','link');
    name.dir='auto';
    description.append(name,el('small',[g.code,g.market,g.lang].join(' · ')));
    restore.setAttribute('aria-label','Restore '+g.code);
    restore.onclick=()=>changeGroups([g.code],false);
    row.append(description,restore);
    list.append(row);
  }
  if(!list.children.length)$('deletedDialog').close();
  else if(!$('deletedDialog').open)$('deletedDialog').showModal();
}
function readPreferences(){
  if(locked())return;
  const {preferences}=readEdits();
  if(preferences.limit)$('interval').value=String(preferences.limit.value);
  if(preferences.continueUnconfirmed)$('continueUnconfirmed').checked=preferences.continueUnconfirmed.value;
}

// Never replace draft text, photos or selections with data from another device.
async function reconcileDirectory(){
  const hadQueue=locked(),wasSetup=hadQueue&&plan.check;
  plan=readPlan();
  skipRemovedGroups(plan);
  for(const code of chosen)if(groupRemoved(code))chosen.delete(code);
  if(hadQueue&&!locked()){
    if(wasSetup)await payloadStore('delete',undefined,checkSlot);
    else {chosen.clear();await payloadStore('delete')}
  }
  if($('market').value&&!availableGroups(destinations).some(g=>g.market===$('market').value))
    $('market').value='';
  readPreferences();
  if(plan&&(!showing||showing.id===plan.id||hadQueue)){
    renderPlan(plan);
    if(!busy&&!stale&&(activeView==='queue'||statusView==='queue'))report(plan);
  }
  if($('deletedDialog').open)showDeleted();
  if($('selectedDialog').open){
    if(chosen.size)showSelection();
    else $('selectedDialog').close();
  }
  renderDirectory();
  displayLog();
  refresh();
}

function changeGroups(codes,deleted){
  if(!codes.length||stale||busy||syncing)return;
  const label=codes.length===1?codes[0]+' · '+destination(codes[0]).name:codes.length+' selected groups';
  const remainingCount=remaining(plan).filter(t=>codes.includes(t.code)).length;
  const queued=remainingCount?' This also skips '+remainingCount+' remaining in the saved queue.':'';
  const connected=connection?' This change syncs to your linked devices.':'';
  if(deleted&&!confirm('Delete '+label+' from Publisher?'+queued+connected+
    ' You can restore groups under Deleted. Facebook membership and previous posts are unaffected.'))return;
  return deviceAction(async()=>{
    editDirectory(codes,deleted);
    await reconcileDirectory();
    if(locked())report(plan);
    else showStatus(deleted?'Removed from Publisher':'Group restored',deleted?'Use Deleted to restore a group.':'Choose it in the directory for a new post.');
    if(connection)await syncWhileLocked();
  });
}
function savePreference(key,value){
  return deviceAction(async()=>{
    editPreference(key,value);
    if(locked()&&!plan.check){
      plan=samePlan(plan);
      plan[key]=value;
      savePlan(plan);
    }
    if(connection)await syncWhileLocked();
  });
}
function deviceMessage(message,failed=false){
  $('syncMessage').textContent=message;
  $('syncMessage').className=failed?'fail':'';
}
function warnSync(message){
  $('syncWarning').textContent=message;
  $('syncWarning').hidden=!message;
}
function refreshDeviceControls(){
  const blocked=!installed||busy||stale||syncing;
  $('linked').hidden=!connection;
  $('devices').title=connection?'Sync devices · Folder linked':'Sync devices';
  $('devices').disabled=!installed;
  for(const id of ['connectFolder','disconnectFolder','syncNow','exportSync','importSync','syncFile']){
    $(id).disabled=blocked;
  }
  $('connectFolder').hidden=!!connection?.folder||!window.showDirectoryPicker;
  $('disconnectFolder').hidden=!connection;
  $('syncNow').hidden=!connection?.folder;
  $('folderLabel').textContent=connection?.folder?'Folder · '+connection.folder.name:
    connection?'Choose your folder again or disconnect.':
    window.showDirectoryPicker?'Use a private folder dedicated to Workmant.':'Use file transfer in this browser.';
  $('directory').inert=syncing;
  $('deletedList').inert=syncing;
}
async function deviceAction(action){
  if(!installed||busy||stale||syncing)return;
  syncing=true;
  refresh();
  try{
    await exclusive(action);
  }catch(error){
    if(error.name!=='AbortError'){
      deviceMessage(error.message,true);
      if(!$('devicesDialog').open&&$('syncWarning').hidden)showError(error);
    }
  }finally{
    syncing=false;
    refresh();
  }
}
async function syncBetweenGroups(){
  try{
    if(!connection?.folder)throw Error('Reconnect the shared folder or choose Disconnect.');
    const {changed,peers}=await exchangeFolder(connection);
    warnSync('');
    const copies=peers?peers+' other device '+(peers===1?'file':'files')+' found.':'Waiting for a file from another device.';
    deviceMessage('Folder checked at '+new Date().toLocaleTimeString()+'. '+copies);
    if(changed&&runner){
      for(const code of chosen)if(groupRemoved(code))chosen.delete(code);
      renderDirectory();
      refresh();
    }
    return changed;
  }catch(error){
    const msg='Folder sync paused. '+error.message+' Open Sync devices to retry or disconnect.';
    warnSync(msg);
    deviceMessage(msg,true);
    throw Error(msg);
  }
}
async function syncWhileLocked(){
  if(await syncBetweenGroups())await reconcileDirectory();
}
async function loadConnection(){
  const device=localStorage.getItem(connectionKey);
  if(!device)return;
  connection={device,folder:null};
  try{
    connection.folder=await payloadStore('get',undefined,folderSlot);
    await syncBetweenGroups();
  }catch(error){
    if(!connection.folder)warnSync('Open Sync devices and reconnect your folder or disconnect.');
  }
}
async function chooseFolder(){
  if(busy||stale||syncing)return;
  try{
    const folder=await window.showDirectoryPicker({id:'workmant-sync',mode:'readwrite'});
    return deviceAction(async()=>{
      const device=connection?.device||crypto.randomUUID();
      await payloadStore('put',folder,folderSlot);
      localStorage.setItem(connectionKey,device);
      connection={device,folder};
      await syncWhileLocked();
    });
  }catch(error){
    if(error.name!=='AbortError')deviceMessage(error.message,true);
  }
}
function disconnectFolder(){
  return deviceAction(async()=>{
    await payloadStore('delete',undefined,folderSlot);
    localStorage.setItem(connectionKey,'');
    connection=null;
    warnSync('');
    deviceMessage('Disconnected. You can keep using your local groups and log.');
  });
}
async function syncNow(){
  if(!connection?.folder||busy||stale||syncing)return;
  try{
    const access=await connection.folder.requestPermission({mode:'readwrite'});
    if(access!=='granted')throw Error('Allow read and write access to sync this folder.');
    return deviceAction(syncWhileLocked);
  }catch(error){deviceMessage(error.message,true)}
}
async function importSyncFile(file){
  if(!file||busy||stale||syncing)return;
  return deviceAction(async()=>{
    const other=await readSyncFile(file);
    const local=localSnapshot();
    const next=mergeSnapshots(local,[other]);
    const changes=destinations.filter(g=>!!next.edits.groups[g.code]?.value!==!!local.edits.groups[g.code]?.value);
    const removed=changes.filter(g=>next.edits.groups[g.code].value);
    const skipped=remaining(plan).filter(t=>removed.some(g=>g.code===t.code));
    const newRows=next.history.length-local.history.length;
    const message='Merge this file into Publisher?\n\n'+removed.length+' groups deleted · '+
      (changes.length-removed.length)+' restored · '+newRows+' new log entries\n'+
      (skipped.length?skipped.length+' removed from the saved queue.\n':'')+
      'Newer result edits and pause settings will also merge.';
    if(!confirm(message))return;
    const changed=applySnapshot(local,next);
    if(changed)await reconcileDirectory();
    deviceMessage(changed?'File merged. Review the groups and posting log.':'Already up to date.');
    if(connection)await syncWhileLocked();
  });
}
function bindDevices(){
  $('devices').onclick=()=>$('devicesDialog').showModal();
  $('closeDevices').onclick=()=>$('devicesDialog').close();
  $('connectFolder').onclick=chooseFolder;
  $('disconnectFolder').onclick=disconnectFolder;
  $('syncNow').onclick=syncNow;
  $('exportSync').onclick=()=>deviceAction(async()=>{
    const contents=JSON.stringify(checkSnapshot(localSnapshot()));
    downloadBlob(new Blob([contents],{type:'application/json'}),'Workmant-sync-'+new Date().toISOString().slice(0,10)+'.json');
    deviceMessage('Import the downloaded JSON file on the other device.');
  });
  $('importSync').onclick=()=>$('syncFile').click();
  $('syncFile').onchange=event=>{
    const file=event.target.files[0];
    $('syncFile').value='';
    return importSyncFile(file);
  };
  if(installed&&window.setInterval)window.setInterval(()=>{
    if(connection?.folder&&!$('resolve').open&&!reading&&!proposed&&$('syncWarning').hidden)deviceAction(syncWhileLocked);
  },30000);
}
