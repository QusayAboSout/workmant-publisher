'use strict';
// The progress record contains group IDs and outcomes only. Draft files live in a
// separate IndexedDB slot and are never passed to SingleGroupRun during setup.
function setupDrafts(source){
  return Object.fromEntries(Object.entries(source).map(([key,v])=>[key,{
    raw:v.raw,file:v.file||null,marketKey:v.marketKey,folder:v.folder,captionFile:v.captionFile,manual:!!v.manual
  }]));
}
async function startSetup(p){
  if(!p.check||remaining(readPlan()).length)throw Error('Another queue is waiting. Reload before checking groups.');
  const cache={id:p.id,drafts:setupDrafts(drafts),countries:countryPack?setupDrafts(countryPack.versions):null,activeMarket,lang};
  await payloadStore('put',cache,checkSlot);
  p.checkpoint=true;
  try{savePlan(p)}catch(error){await payloadStore('delete',undefined,checkSlot);throw error}
}
async function restoreSetup(p){
  const cache=await payloadStore('get',undefined,checkSlot);
  selectFromPlan(p);
  if(!p.check||cache?.id!==p.id||!cache.drafts){
    showPack(null);
    showStatus('Setup progress restored','The draft files are missing. You can continue checking. Load the post again before publishing.','warn','queue');
    return;
  }
  setDrafts(cache.drafts);
  if(cache.countries)loadPack(p,cache.countries,cache.activeMarket);
  else {showPack(null);displayVersion(cache.lang==='Hebrew'?'Hebrew':'Arabic')}
}
function selectFromPlan(p){
  chosen.clear();
  for(const t of p.tasks){
    if(!groupRemoved(t.code)&&!(p.check&&t.done&&t.state==='skip'))chosen.add(t.code);
  }
}
async function finishSetup(p){
  selectFromPlan(p);
  if(!remaining(p).length){
    await payloadStore('delete',undefined,checkSlot);
    readPreferences();
  }
}
function recoveryControls(){
  const pending=locked(),setup=pending&&plan.check;
  const next=remaining(plan)[0],left=remaining(plan).length;
  const blocked=busy||stale||syncing||reading;
  $('resetPost').hidden=!installed||activeView==='log'||!!runner||!!checking;
  $('resetPost').disabled=blocked||!!proposed||Object.values(countryPack?.versions||drafts).some(v=>v.loading);
  $('restoreCheck').disabled=!installed||pending||$('resetPost').disabled;
  $('resume').hidden=$('end').hidden=$('ignore').hidden=!pending||busy||stale;
  $('resume').disabled=$('end').disabled=$('ignore').disabled=blocked;
  $('resume').textContent=setup?'Continue check · '+next.code:'Continue · '+left;
  $('ignore').textContent='Skip '+(next?.code||'next')+(setup&&left>1?' & continue':'');
  $('end').textContent=setup?'End check':'End run';
  $('setupHelp').hidden=!setup||busy||stale;
  if(setup&&!busy&&!stale){
    const g=destination(next.code);
    $('setupTitle').textContent='Continue from '+g.code+' · '+g.name;
    $('setupExplain').textContent='Continue checks this group again. Skip removes it from this post.'+
      (left>1?' The next check starts at '+remaining(plan)[1].code+'.':'')+' Neither action publishes.';
    $('setupGroup').replaceChildren(link(g.url,'Open group'));
  }
}
async function resetPost(){
  if(!installed||busy||stale||reading||syncing||runner||proposed||$('resetPost').disabled)return;
  const previous=plan;
  const message=locked()?(plan.check?'End this setup check? ':'Cancel the remaining '+remaining(plan).length+' queued groups? '):'';
  if(!confirm(message+'Clear the queue screen, captions, photos and group selections? Published posts, history, duplicate protection and your group directory stay intact.'))return;
  busy=true;refresh();
  try{
    await exclusive(async()=>{
      const latest=readPlan();
      if((previous?.id!==latest?.id||!!previous?.check!==!!latest?.check)&&remaining(latest).length)
        throw Error('The queue changed in another tab. Reload before resetting.');
      if(remaining(latest).length&&!latest.check){
        for(const t of remaining(latest))skipTask(latest,t,'Reset by you before submission.');
      }
      writeVerified(checkKey,null);
      writeVerified(queueKey,null);
      plan=null;showing=null;activeCode='';queueFilter='all';
      chosen.clear();showPack(null);setDrafts({});
      filter='';$('search').value='';$('market').value='';
      $('directory').scrollTop=0;$('previewDetails').open=false;
      $('large').removeAttribute('src');
      activeView='compose';readPreferences();displayVersion('Arabic');
      await payloadStore('delete',undefined,checkSlot);
      await payloadStore('delete');
      if(connection&&previous&&!previous.check)await syncWhileLocked().catch(e=>warnSync(e.message));
      showStatus('Post reset','Your history and group directory are preserved. No new post was sent.','','compose');
    });
  }catch(err){showError(err)}
  finally{
    busy=false;renderPlan(showing);displayLog();renderDirectory();refresh();
    $('heading').scrollIntoView({block:'nearest'});
  }
}

// v3.0 kept setup progress only in memory. Accept only the fully quoted
// Results CSV written by Workmant. Never restore a publishing run from CSV.
function setupRows(text){
  const fail=()=>{throw Error('Choose the original Results CSV from a stopped setup check with at least one passed group.')};
  const csv=text.replace(/^\uFEFF/,'').replace(/(?:\r?\n)+$/,'');
  const header=rowCSV([]).slice(1);
  if(!csv.startsWith(header))fail();
  const pattern=/"((?:""|[^"])*)"(,|\r?\n|$)/y;
  const rows=[],seen=new Set();
  let offset=header.length,batch='';
  if(csv[offset]==='\r')offset++;
  if(csv[offset++]!=='\n')fail();
  while(offset<csv.length){
    const cells=[];
    let field;
    do{
      pattern.lastIndex=offset;
      field=pattern.exec(csv);
      if(!field||cells.length>=15)fail();
      cells.push(field[1].replaceAll('""','"'));
      offset=pattern.lastIndex;
    }while(field[2]===',');
    const [,id,page,code,language,market,,url,result,postURL,,excerpt,photo,hash,share]=cells;
    const g=destinations.find(g=>g.code===code);
    if(cells.length!==15||!g?.allowed||seen.has(code)||!id||id.length>80||(batch&&batch!==id)||
       page!==g.page||url!==g.url||language!==g.lang||market!==g.market||
       !!(postURL||excerpt||photo||hash||share)||![states.tested,states.waiting,states.skip].includes(result))fail();
    seen.add(code);batch=id;rows.push({g,result});
  }
  if(!rows.some(t=>t.result===states.tested))fail();
  return rows;
}
async function restoreCheckFile(file){
  if(!installed||frozen()||syncing||proposed||$('restoreCheck').disabled)return;
  busy=true;refresh();
  try{
    await exclusive(async()=>{
      if(!file.size||file.size>512*1024)throw Error('Choose a non-empty setup CSV under 512 KB.');
      const rows=setupRows(await file.text());
      const usable=rows.filter(({g})=>!groupRemoved(g.code)&&selectable(g)&&(!chosen.size||chosen.has(g.code)));
      if(!usable.length)throw Error('No matches. Check the selected groups and imported countries.');
      const p=newPlan(usable.map(t=>t.g.code),0,true);p.byCountry=!!countryPack;
      // Only restore the completed prefix. Recheck every uncertain group.
      let passed=0;
      for(const t of p.tasks){
        const row=usable[passed];
        if(row?.g.code!==t.code||row.result!==states.tested)break;
        Object.assign(t,{done:true,state:'tested',note:'Passed in your earlier setup check. No submission.'});
        passed++;
      }
      const next=remaining(p)[0];
      if(!next)throw Error('All matching groups already passed. There is no check to resume.');
      const omitted=rows.length-usable.length;
      if(!confirm('Restore '+passed+' passed checks and continue from '+next.code+'? The post will use '+usable.length+' matching groups.'+
        (omitted?' '+omitted+' rows were excluded by your selection or directory.':'')+
        ' This replaces the current group selection. It will stay paused. No post will be sent.'))return;
      next.note='Restored from Results CSV. Continue checks this group again. No posts have been sent.';
      await startSetup(p);
      plan=p;selectFromPlan(p);activeView='queue';queueFilter='all';activeCode='';
      renderPlan(p);report(p);$('heading').scrollIntoView({block:'nearest'});
    });
  }catch(e){showError(e)}
  finally{busy=false;renderDirectory();refresh()}
}
