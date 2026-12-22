'use strict';
const $=id=>document.getElementById(id);
const installed=location.protocol==='chrome-extension:'&&!!globalThis.chrome?.tabs;
const languages=['Arabic','Hebrew'];
const chosen=new Set();
const slot=()=>({raw:'',file:null,url:'',loading:false});
let drafts={Arabic:slot(),Hebrew:slot()},lang='Arabic',filter='',plan=null,showing=null,runner=null;
let busy=true,stale=false,editing='',historyLimit=15;
let connection=null,syncing=false,checking=null;
const locked=()=>!!remaining(plan).length;
const frozen=()=>busy||locked()||stale||reading;
function availableGroups(groups){
  const changes=readEdits().groups;
  return groups.filter(g=>!changes[g.code]?.value);
}
const groupsChosen=()=>availableGroups(destinations.filter(g=>chosen.has(g.code)));
const countFor=l=>groupsChosen().filter(g=>g.lang===l).length;
const visible=()=>availableGroups(visibleGroups(filter,$('market').value,$('search').value));
const selectable=g=>g.allowed&&eligibleForDraft(g);
const el=(tag,text='',cls='')=>{
  const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;
};
function link(url,text){
  const a=el('a',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';
  if($('externalIcon').content)a.append($('externalIcon').content.cloneNode(true));
  return a;
}
function showStatus(title,msg='',style='',scope=style==='fail'?'':activeView){
  statusView=scope;
  $('status').hidden=!title||!!scope&&scope!==activeView;$('status').className='notice '+style;
  $('state').textContent=title;$('note').textContent=msg;
}
function showError(e){
  showStatus('Check the publisher',e.message||String(e),'fail');
  $('status').scrollIntoView({block:'nearest'});
}
async function exclusive(fn){
  return navigator.locks.request('Workmant-AR01-run',{ifAvailable:true},lock=>{
    if(!lock)throw Error('Another publisher tab is running. Use that tab to see progress.');
    return fn();
  });
}
function languageValid(l,v=drafts[l]){
  if(!v||v.loading||!fileOK(v.file))return false;
  try{checkCaption(makeCaption(v.raw),l);return true}catch{return false}
}
function refresh(){
  refreshDeviceControls();
  const n=chosen.size,ar=countFor('Arabic'),he=countFor('Hebrew'),freeze=frozen();
  const needed=countryPack?[...new Set(groupsChosen().filter(g=>!languageValid(g.lang,countryPack.versions[marketKey(g)])).map(g=>countryTitle(marketKey(g))))]:languages.filter(l=>countFor(l)&&!languageValid(l));
  const isLoading=Object.values(countryPack?.versions||drafts).some(v=>v.loading);
  const same=!countryPack&&ar&&he&&drafts.Arabic.file&&drafts.Hebrew.file&&drafts.Arabic.file.name===drafts.Hebrew.file.name;
  refreshPage();
  refreshCountries();
  $('quantity').textContent=n+' selected';
  $('selectionCount').textContent=ar+' Arabic · '+he+' Hebrew';
  $('arBadge').textContent=ar+(languageValid('Arabic')?' ✓':'');
  $('heBadge').textContent=he+(languageValid('Hebrew')?' ✓':'');
  $('versionStatus').textContent=languageValid(lang,currentDraft())?'Ready':countFor(lang)?'Required':'Optional';
  $('versionStatus').className=languageValid(lang,currentDraft())?'readyTag':'muted';
  $('planTitle').textContent=n?n+' group'+(n===1?'':'s')+' selected · '+ar+' Arabic · '+he+' Hebrew':'Ready to publish?';
  $('ready').textContent=!n?'Select your groups, then prepare each language you need.':needed.length?
    'Add the caption and image for '+needed.join(' and ')+'.':same?'Both images have the same filename. Check each preview before publishing.':
    countryPack?'One matching post per selected group. Review the selection before publishing.':'One click submits once per selected group, in directory order.';
  $('publish').textContent=n?'Publish once to '+n+(n===1?' group':' groups'):'Publish once';
  $('publish').disabled=!installed||freeze||syncing||!n||!!needed.length||isLoading;
  $('recheckAll').disabled=busy||stale||syncing||reading;
  $('check').disabled=!installed||freeze||syncing||!n||isLoading;
  const options=$('queueOptions'),target=locked()&&!plan.check?$('savedOptions'):$('newOptions');
  if(options.parentElement!==target)target.append(options);
  $('interval').disabled=$('continueUnconfirmed').disabled=busy||stale||syncing;
  $('policyHint').textContent=$('continueUnconfirmed').checked?
    'Only after the composer closes. Check unconfirmed clicks under Needs review. No automatic retries.':
    'Pause for review when the result is unclear. Continue skips that group.';
  $('caption').disabled=$('file').disabled=$('remove').disabled=freeze;
  $('clear').disabled=freeze||!n;
  $('select').disabled=freeze||!visible().some(g=>selectable(g)&&!chosen.has(g.code));
  $('showSelected').disabled=!n;
  $('deleteSelected').disabled=!n||busy||stale||syncing;
  $('actions').hidden=locked()||!!runner;
  $('pause').hidden=!runner;
  $('pause').disabled=!!runner?.paused;
  $('pause').textContent=runner?.paused?'Pausing…':'Pause';
  recoveryControls();
  const d=currentDraft(),has=!!d.file;
  $('count').textContent=Array.from(d.raw).length+' characters';
  $('preview').textContent=makeCaption(d.raw)||appendLinks('…');
  $('picker').hidden=has;
  $('photo').hidden=$('remove').hidden=!has;
  $('filename').textContent=d.loading?'Reading photo…':has?d.file.name+' · Click to enlarge':'';
  $('drop').disabled=!!d.loading||(!has&&freeze);
  $('drop').setAttribute('aria-label',has?'Enlarge '+lang+' artwork':'Choose '+lang+' artwork');
}
function displayVersion(l){
  lang=l;
  for(const b of $('versions').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.version===l));
  $('captionLabel').textContent=l+' caption';
  $('imageLabel').textContent=l+' artwork';
  $('caption').lang=l==='Hebrew'?'he':'ar';
  $('caption').placeholder=l==='Hebrew'?'כתבו כאן את תוכן הפוסט…':'اكتب نص المنشور هنا…';
  $('languageHint').textContent=l==='Hebrew'?'Use Hebrew artwork and natural Hebrew copy. Use ₪ for examples.':'Use Arabic artwork and copy that suits the selected markets.';
  $('caption').value=currentDraft().raw;$('file').value='';
  if(currentDraft().url)$('photo').src=currentDraft().url;
  else $('photo').removeAttribute('src');
  refresh();
}
function chooseAudience(){
  if(!countryPack&&chosen.size&&!countFor(lang))displayVersion(countFor('Hebrew')?'Hebrew':'Arabic');
  if(countryPack&&chosen.size&&!groupsChosen().some(g=>marketKey(g)===activeMarket)){
    const keys=new Set(groupsChosen().map(marketKey));
    if(keys.size===1)showCountry([...keys][0]);
  }
  if(!busy&&!locked()&&!stale)showStatus('');
  renderDirectory();refresh();
}
function renderDirectory(){
  const root=$('directory'),oldScroll=root.scrollTop;
  root.replaceChildren();
  const active=availableGroups(destinations);
  for(const b of $('filters').querySelectorAll('button')){
    const language=b.dataset.lang;
    b.setAttribute('aria-pressed',String(language===filter));
    b.textContent=(language||'All')+' '+active.filter(g=>!language||g.lang===language).length;
  }
  const deletedCount=destinations.length-active.length;
  $('showDeleted').textContent='Deleted ('+deletedCount+')';
  $('showDeleted').disabled=!deletedCount||busy||stale;
  $('groupHint').textContent=countryPack?'Filters keep other selections. Hebrew groups use a separate Hebrew post.':[
    active.some(g=>g.code==='AR41')?'AR41 uses Arabic in Israel.':'',
    active.some(g=>g.code==='AR42')?'AR42 prohibits promotion.':''
  ].filter(Boolean).join(' ');
  for(const option of $('market').querySelectorAll('option')){
    option.disabled=!!option.value&&!active.some(g=>g.market===option.value);
  }
  const entries=visible();
  const available=entries.filter(g=>selectable(g)&&!chosen.has(g.code));
  $('select').textContent=available.length?'Select visible ('+available.length+')':'Select visible';
  if(!entries.length)root.append(el('p',active.length?'No groups match. Try a different filter.':'Open Deleted to restore groups.','emptyRow'));
  for(const g of entries){
    const row=el('div','','group'+(chosen.has(g.code)?' on':'')+(g.allowed?'':' blocked'));
    const label=el('label'),cb=el('input'),words=el('span'),name=el('b',g.name);
    cb.type='checkbox';cb.checked=chosen.has(g.code);cb.disabled=frozen()||!selectable(g);
    cb.dataset.code=g.code;
    cb.onchange=()=>{
      if(frozen()||!selectable(g))return;
      if(cb.checked)chosen.add(g.code);else chosen.delete(g.code);
      if(countryPack&&cb.checked&&activeMarket!==marketKey(g))showCountry(marketKey(g));
      chooseAudience();
      $('directory').querySelector('[data-code="'+g.code+'"]')?.focus({preventScroll:true});
    };
    name.dir='auto';
    words.append(name,el('small',[g.code,g.market,g.lang].join(' · ')));
    if(!g.allowed)words.append(el('small',g.note,'rule'));
    else if(!eligibleForDraft(g))words.append(el('small','No matching country folder','unmatched'));
    else if(countryPack?.versions[marketKey(g)]?.manual)words.append(el('small','Separate Hebrew post','manualTag'));
    if(g.note)row.title=g.note;
    label.append(cb,words);
    const tools=el('div','','tools'),remove=el('button','Delete','danger deleteRow');
    if($('binIcon').content)remove.replaceChildren($('binIcon').content.cloneNode(true));
    remove.title='Delete '+g.code+' from Publisher';
    remove.disabled=busy||stale;
    remove.setAttribute('aria-label','Delete '+g.code+' from Publisher');
    remove.onclick=()=>changeGroups([g.code],true);
    tools.append(link(linksFor(g).rules,'Rules'),remove);
    row.append(label,tools);root.append(row);
  }
  root.scrollTop=oldScroll;
}
function showSelection(){
  $('selectedList').replaceChildren();
  for(const g of groupsChosen()){
    const r=el('div','','entry'),title=el('div'),name=el('strong',g.name);
    name.dir='auto';
    title.append(name,el('small',g.code+' · '+g.market+' · '+g.lang));
    const urls=el('div','','tools');
    urls.append(link(linksFor(g).group,'Group'),link(linksFor(g).rules,'Rules'),link(linksFor(g).pending,'Manage posts'));
    const info=el('div');
    if(countryPack){
      const v=countryPack.versions[marketKey(g)];
      info.append(el('strong',v.folder),el('small',v.captionFile+' + '+(v.file?.name||'Photo missing')));
    }
    info.append(el('p',g.note||'Check current posting instructions.'));
    r.append(title,info,urls);
    $('selectedList').append(r);
  }
  if(!$('selectedDialog').open)$('selectedDialog').showModal();
}
async function chooseImage(file){
  if(frozen()||!file)return;
  const d=currentDraft();
  if(!fileOK(file)){showError(Error('Choose one PNG, JPEG or WebP image up to 12 MB.'));return}
  if(d.loading)return;
  const src=URL.createObjectURL(file),test=new Image();
  d.loading=true;refresh();
  try{
    test.src=src;await test.decode();
    if(!test.naturalWidth||!test.naturalHeight)throw Error();
    if(d.url)URL.revokeObjectURL(d.url);
    d.url=src;d.file=file;
    showStatus('');
  }catch{
    URL.revokeObjectURL(src);showError(Error('Could not read that photo. Choose another image.'));
  }finally{
    d.loading=false;displayVersion(lang);
  }
}
function setDrafts(versions){
  for(const l of languages){
    if(drafts[l].url)URL.revokeObjectURL(drafts[l].url);
    const v=versions[l];
    drafts[l]=v?{...slot(),raw:v.raw,file:v.file,url:v.file?URL.createObjectURL(v.file):''}:slot();
  }
}
function versionsForRun(){
  if(countryPack)return packPayload();
  const versions={};
  for(const l of languages){
    if(!countFor(l))continue;
    const {raw,file}=drafts[l];
    versions[l]={raw,file,text:makeCaption(raw)};
  }
  return versions;
}
function downloadBlob(blob,name){
  const a=el('a');a.href=URL.createObjectURL(blob);
  a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
function download(rows,name){
  downloadBlob(new Blob([rowCSV(rows)],{type:'text/csv;charset=utf-8'}),name);
}
function report(p){
  const rest=remaining(p),next=rest[0],inspect=p.tasks.filter(t=>t.state==='inspect').map(t=>t.code);
  const info=(title,message,style)=>showStatus(title,message,style,'queue');
  if(p.check&&next){
    info('Setup paused at '+next.code,next.note||p.message||'Continue from this group when you are ready. No posts were sent.','warn');
  }else if(legacyPending(next)){
    info(next.code+' paused before posting','Continue will recheck this group. If review is pending or the list is incomplete, Publisher will set it aside and move on.','warn');
  }else if(next&&!p.check&&next.state==='skip'){
    info('Paused before posting to '+next.code,next.note||'Check this group before continuing.','warn');
  }else if(rest.length){
    const reason=inspect.find(code=>p.message?.startsWith(code+' · '));
    const heading=reason?'Queue paused · Check Facebook for '+reason:p.check?'Setup stopped':'Queue paused';
    info(heading,p.message||'Review the remaining groups before continuing.','warn');
  }else if(p.check){
    const skipped=p.tasks.filter(t=>t.state==='skip').length;
    info('Setup finished',(skipped?skipped+' set aside and removed from this selection. ':'')+'No captions or photos transferred. No Post clicks.');
  }else if(inspect.length){
    info('Run finished · Check Facebook for '+inspect.join(', '),'Facebook did not confirm these clicks. Use Recheck or record what you saw with Update result. No automatic retries.','warn');
  }else if(p.tasks.some(t=>t.hold)){
    info('Run finished with groups set aside','Open Set aside to see which groups were left unsent. Check their status before starting a new run.','warn');
  }else info('Run finished','Review each result below.');
}
function showProgress(g,title,msg){
  if(activeCode!==g.code){
    activeCode=g.code;
    if(showing)renderPlan(showing);
  }
  showStatus(g.code+' · '+title,msg,'working','queue');
}
function samePlan(expected){
  const current=readPlan();
  if(!current||current.id!==expected?.id||!!current.check!==!!expected.check||!remaining(current).length)
    throw Error('This queue changed in another tab. Reload the publisher.');
  return current;
}
function fillFromPlan(p,v){
  selectFromPlan(p);
  if(p.byCountry)loadPack(p,v);
  else {showPack(null);setDrafts(v)}
  $('interval').value=String(p.limit);
  // Older queues had no checkbox. Nothing runs until the user presses Continue.
  $('continueUnconfirmed').checked=p.continueUnconfirmed!==false;
  if(!p.byCountry)displayVersion(destination(remaining(p)[0]?.code||p.tasks[0].code).lang);
}
async function begin(mode){
  const resuming=mode==='resume'||mode==='skipCheck';
  if(!installed||busy||stale||syncing||reading||proposed||locked()!==resuming)return;
  if(mode==='skipCheck'&&!plan?.check)return;
  const check=mode==='check'||(resuming&&plan.check===true);
  if(mode==='publish'&&$('publish').disabled||mode==='check'&&$('check').disabled)return;
  busy=true;
  let current;
  try{
    await exclusive(async()=>{
      if(connection){
        const before=[...chosen].join(',');
        const priorSettings=[$('interval').value,$('continueUnconfirmed').checked].join();
        await syncWhileLocked();
        if(before!==[...chosen].join(',')||priorSettings!==[$('interval').value,$('continueUnconfirmed').checked].join())
          throw Error('Sync changed the selection or pause settings. Review them before starting.');
      }
      let versions={};
      if(resuming){
        const expected=remaining(plan)[0].code;
        current=samePlan(plan);plan=current;
        if(check){
          if(mode==='skipCheck'){
            const t=remaining(plan)[0];
            if(t.code!==expected)throw Error('The next group changed. Review the queue.');
            skipTask(plan,t,'Skipped during setup. Removed from this post.');
            chosen.delete(t.code);
          }
        }else{
          versions=await savedVersions(plan);
          const interval=Number($('interval').value);
          if(![0,1,3,5,10].includes(interval))throw Error('Choose a pause interval.');
          current.limit=interval;
          current.continueUnconfirmed=$('continueUnconfirmed').checked===true;
          savePlan(current);
          fillFromPlan(plan,versions);
        }
      }else{
        current=newPlan([...chosen],Number($('interval').value),check,$('continueUnconfirmed').checked);
        current.byCountry=!!countryPack;
        if(check){
          await startSetup(current);plan=current;
        }else{
          versions=versionsForRun();
          await startQueue(current,versions);plan=current;
        }
      }
      activeView='queue';queueFilter='all';activeCode='';
      runner=new GroupQueue(showProgress,p=>{renderPlan(p);displayLog()},connection?syncBetweenGroups:null);
      renderPlan(current);renderDirectory();displayLog();refresh();
      $('heading').scrollIntoView({block:'nearest'});
      await runner.run(current,versions);
      if(check){
        plan=current;
        await finishSetup(current);
      }else{
        plan=readPlan();skipRemovedGroups(plan);current=plan;
        if(!remaining(plan).length){
          chosen.clear();
          await payloadStore('delete');
          readPreferences();
        }
      }
      if(connection)await syncWhileLocked();
      if(!check)current=plan;
      report(current);
    });
  }catch(e){
    try{
      const latest=readPlan();
      if(latest&&(!check||remaining(latest).length)){plan=latest;current=latest}
    }catch{stale=true}
    showError(e);
  }finally{
    const last=runner;runner=null;busy=false;activeCode='';
    try{renderPlan(current||plan);renderDirectory();displayLog();refresh()}catch(e){stale=true;showError(e);refresh()}
    if(last?.tabId!=null){
      try{
        if(await sameWorkDocument(last.tabId,last.workKey)){
          const tab=await chrome.tabs.getCurrent(),work=await chrome.tabs.get(last.tabId);
          if(tab&&work.active&&work.windowId===tab.windowId)await chrome.tabs.update(tab.id,{active:true});
        }
      }catch{}
    }
    $('status').scrollIntoView({block:'nearest'});
  }
}
async function removeRemaining(all){
  if(!locked()||busy||stale||syncing)return;
  const next=remaining(plan)[0];
  if(plan.check){
    if(!all)return begin('skipCheck');
    if(!confirm('Stop checking and return to your post? You will keep your drafts and selected groups. No posts will be sent.'))return;
    busy=true;
    try{
      await exclusive(async()=>{
        samePlan(plan);
        writeVerified(checkKey,null);
        plan=readPlan();
        activeView='compose';queueFilter='all';
        await payloadStore('delete',undefined,checkSlot);
        readPreferences();
        showStatus('Setup ended','The draft is ready to edit. Your selection includes unchecked groups. No posts were sent.','','compose');
      });
    }catch(e){showError(e)}
    finally{busy=false;renderPlan(plan);displayLog();renderDirectory();refresh()}
    return;
  }
  if(!confirm(all?'End this run and mark all remaining groups as not submitted? Earlier submissions stay in your log.':
    'Remove '+next.code+' from this queue without publishing?'))return;
  busy=true;
  try{
    await exclusive(async()=>{
      plan=samePlan(plan);
      if(!all&&next.code!==remaining(plan)[0].code)throw Error('The next group changed. Check the remaining list.');
      for(const task of remaining(plan).slice(0,all?undefined:1))
        skipTask(plan,task,all?'Run ended by you before submission.':'Removed from this run before submission.');
      plan.message='Review the remaining groups, then choose Continue.';savePlan(plan);
      if(!remaining(plan).length){chosen.clear();await payloadStore('delete');readPreferences()}
      report(plan);
      if(connection)await syncWhileLocked();
    });
  }catch(e){showError(e)}
  finally{busy=false;renderPlan(plan);displayLog();renderDirectory();refresh()}
}
function resetLinkError(){
  $('invalid').textContent='';
  $('url').removeAttribute('aria-invalid');
  const share=shareLink($('url').value.trim());
  $('urlHelp').textContent=share?'This share link hides the group name. Check the post belongs to the group above before saving.':
    'Paste a Facebook share link or a direct link to this group’s post. You can leave this blank.';
}
function linkError(message){
  $('url').setAttribute('aria-invalid','true');$('url').focus();
  throw Error(message);
}
async function updateResult(event){
  event.preventDefault();
  const state=$('outcome').value,raw=$('url').value.trim(),reason=$('reason').value.trim();
  try{
    await exclusive(async()=>{
      if(busy||stale||syncing)throw Error('Wait for the run to finish and reload the publisher.');
      const rows=readLog(),row=rows.find(r=>r.id===editing);
      if(!row||row.locked)throw Error('This entry cannot be edited.');
      resetLinkError();
      if(!['skip','pending','live'].includes(state)){ $('outcome').focus();throw Error('Choose the status you saw on Facebook.') }
      if(['live','pending'].includes(row.state)&&state==='skip')throw Error('Already submitted. Repeat submission stays blocked.');
      const url=postLink(raw,destination(row.code)),share=shareLink(raw);
      if(raw&&!url&&!share)linkError('Use a post from '+row.code+', a Facebook /share/p/ link, or clear this field.');
      if(url&&state==='live'&&url.includes('/pending_posts/'))linkError('Replace the pending URL with the published link or leave it blank.');
      if(state==='skip'&&raw)linkError('Clear the link if Facebook did not receive the post.');
      if(state==='skip'&&row.state==='inspect'&&!confirm('You verified this post is absent from pending and published posts. Release the duplicate block for a future new run?'))return;
      row.state=state;row.link=url;row.share=share;
      row.note='Manually verified · '+(reason||{live:'Visible in this group.',pending:'Waiting for admin approval.',skip:'Not submitted.'}[state]);
      row.revised=nextRevision(row.revised);row.verified=true;
      if(state!=='skip')row.retry=false;
      storeLog(rows);plan=readPlan();if(plan)savePlan(plan);
      if(plan&&!remaining(plan).length)await payloadStore('delete');
      if(plan&&showing?.id===plan.id){renderPlan(plan);report(plan)}
      renderDirectory();refresh();displayLog();$('resolve').close();
      if(connection)await syncWhileLocked().catch(e=>warnSync(e.message));
    });
  }catch(e){$('invalid').textContent=e.message}
}
async function recheckResults(ids,button){
  if(!ids.length||busy||stale||syncing||reading)return;
  busy=true;checking={stop:false};button.disabled=true;button.textContent='Checking…';
  $('recheckAll').hidden=true;
  $('stopChecking').hidden=ids.length<2;
  $('stopChecking').textContent='Stop checking';
  $('stopChecking').disabled=false;
  refresh();
  let probe,found=0,processed=0;
  try{
    await exclusive(async()=>{
      for(const id of ids){
        if(checking.stop)break;
        const row=readLog().find(r=>r.id===id);
        if(!row||row.state!=='inspect'||row.locked)throw Error('The result changed. Reload the log.');
        const g=destination(row.code);
        const count=ids.length>1?' · '+(processed+1)+' of '+ids.length:'';
        showStatus('Checking '+g.code+count,'Looking for the Workment Page and matching caption. No post will be sent.','working','');
        probe=new SingleGroupRun(g,()=>{},probe?.tabId??null,row.batch,probe?.key||'');
        const url=await probe.recheck(row.snippet);
        processed++;
        if(url){
          row.link=url;row.state=url.includes('/pending_posts/')?'pending':'live';
          row.retry=false;row.halt=false;row.note='Rechecked the Page, caption excerpt and post link in this group.';
          keepRow(row);plan=readPlan();if(plan)savePlan(plan);
          found++;
          if(plan&&showing?.id===plan.id)renderPlan(plan);
          displayLog();
        }
      }
      if(connection&&found)await syncWhileLocked();
      const one=ids.length===1?readLog().find(r=>r.id===ids[0]):null;
      const title=one?one.code+(found?' · '+states[one.state]:' still needs review'):
        'Checked '+processed+' of '+ids.length+' · '+found+' confirmed';
      const incomplete=found<ids.length;
      showStatus(title,incomplete?'Use Update result for any posts you verified yourself. No post was sent.':
        'Matching post links saved in the log. No new post was sent.',incomplete?'warn':'','');
    });
  }catch(e){showStatus('Could not finish the check',e.message+' No post was sent.','warn','')}
  finally{
    if(probe&&await sameWorkDocument(probe.tabId,probe.key)){
      try{const t=await chrome.tabs.get(probe.tabId);if(!t.active)await chrome.tabs.remove(t.id)}catch{}
    }
    checking=null;busy=false;$('stopChecking').hidden=true;
    if(plan&&showing?.id===plan.id)renderPlan(plan);
    renderDirectory();displayLog();refresh();
    $('status').scrollIntoView({block:'nearest'});
  }
}
function bind(){
  bindWorkspace();
  bindCountries();
  bindDevices();
  for(const market of new Set(destinations.map(g=>g.market))){
    const option=el('option',market);option.value=market;$('market').append(option);
  }
  const applyFilters=()=>{
    $('directory').scrollTop=0;
    if(countryPack){
      const matches=new Set(visible().filter(eligibleForDraft).map(marketKey));
      if(matches.size===1&&!matches.has(activeMarket))showCountry([...matches][0]);
    }
    renderDirectory();refresh();
  };
  for(const b of $('filters').querySelectorAll('button'))b.onclick=()=>{
    filter=b.dataset.lang;
    $('market').value='';$('search').value='';
    if(filter&&!countryPack)displayVersion(filter);
    if(filter&&countryPack&&filter!==lang){
      const key=Object.keys(countryPack.versions).find(k=>k.endsWith('|'+filter));
      if(key)showCountry(key);
    }
    applyFilters();
  };
  for(const b of $('versions').querySelectorAll('button'))b.onclick=()=>displayVersion(b.dataset.version);
  $('market').onchange=$('search').oninput=applyFilters;
  $('select').onclick=()=>{if(!frozen()){for(const g of visible())if(selectable(g))chosen.add(g.code);chooseAudience()}};
  $('clear').onclick=()=>{if(!frozen()){chosen.clear();chooseAudience()}};
  $('showSelected').onclick=showSelection;
  $('showDeleted').onclick=showDeleted;
  $('closeDeleted').onclick=()=>$('deletedDialog').close();
  $('deleteSelected').onclick=()=>changeGroups([...chosen],true);
  $('closeSelected').onclick=()=>$('selectedDialog').close();
  $('caption').oninput=()=>{if(!frozen()){currentDraft().raw=$('caption').value;refresh()}};
  $('file').onchange=e=>{chooseImage(e.target.files[0]);$('file').value=''};
  $('drop').onclick=()=>{
    if(currentDraft().url){$('large').src=currentDraft().url;$('art').showModal()}
    else if(!frozen())$('file').click();
  };
  $('closeArt').onclick=()=>$('art').close();
  $('remove').onclick=()=>{
    if(frozen())return;
    const d=currentDraft();if(d.url)URL.revokeObjectURL(d.url);d.url='';d.file=null;
    displayVersion(lang);
  };
  $('drop').ondragover=e=>{e.preventDefault();if(!frozen())$('drop').classList.add('over')};
  $('drop').ondragleave=()=>$('drop').classList.remove('over');
  $('drop').ondrop=e=>{
    e.preventDefault();$('drop').classList.remove('over');
    if(frozen())return;
    if(e.dataTransfer.files.length!==1){showError(Error('Drop one photo per language.'));return}
    chooseImage(e.dataTransfer.files[0]);
  };
  $('resetPost').onclick=resetPost;
  $('restoreCheck').onclick=()=>$('checkFile').click();
  $('checkFile').onchange=e=>{
    const file=e.target.files[0];e.target.value='';
    if(file)return restoreCheckFile(file);
  };
  $('check').onclick=()=>begin('check');
  $('continueUnconfirmed').onchange=()=>savePreference('continueUnconfirmed',$('continueUnconfirmed').checked);
  $('interval').onchange=()=>savePreference('limit',Number($('interval').value));
  $('publish').onclick=()=>begin('publish');
  $('resume').onclick=()=>begin('resume');
  $('pause').onclick=()=>{
    if(runner){
      const sent=runner.job?.committed;runner.pause();
      showStatus('Pausing',sent?'Waiting for the current submission result.':'Finishing the current check. Inspect any draft left on Facebook.','warn');refresh();
    }
  };
  $('ignore').onclick=()=>removeRemaining(false);
  $('end').onclick=()=>removeRemaining(true);
  $('more').onclick=()=>{historyLimit+=25;displayLog()};
  $('cancel').onclick=()=>$('resolve').close();
  $('url').oninput=resetLinkError;
  $('outcome').onchange=()=>{
    if($('outcome').value==='live'&&$('url').value.includes('/pending_posts/'))$('url').value='';
    resetLinkError();
  };
  $('resolveForm').onsubmit=updateResult;
  $('export').onclick=()=>download(readLog(),'Workmant-posting-log.csv');
  $('exportRun').onclick=()=>{
    if(!showing)return;
    const log=readLog(),p=showing;
    const rows=p.tasks.map(t=>log.find(r=>r.batch===p.id&&r.code===t.code)||
      {...t,at:p.created,batch:p.id,note:t.note||'Still in the queue. No submission recorded.'});
    download(rows,'Workmant-'+(p.check?'check-':'run-')+p.id.slice(0,8)+'.csv');
  };
  window.addEventListener('storage',e=>{
    if(!busy&&[historyKey,queueKey,checkKey,editsKey,connectionKey,null].includes(e.key)){
      stale=true;showStatus('Another tab updated the log','Use that tab or reload this page before posting.','warn');
      renderDirectory();displayLog();refresh();
    }
  });
  window.addEventListener('beforeunload',e=>{if(runner){e.preventDefault();e.returnValue=true}});
}
async function boot(){
  bind();
  if(!installed){
    stale=true;busy=false;displayVersion(lang);renderDirectory();
    showStatus('Open the installed extension','Load the folder containing manifest.json on the Extensions page. Then click the green W in your browser.','warn');return;
  }
  try{
    await exclusive(async()=>{
      importPilot();
      await loadConnection();
      plan=readPlan();
      skipRemovedGroups(plan);
      readPreferences();
      if(locked()){
        activeView='queue';
        if(plan.check){report(plan);await restoreSetup(plan)}
        else {
          const v=await savedVersions(plan);
          fillFromPlan(plan,v);
          report(plan);
        }
      }else {
        if(plan)await payloadStore('delete');
        await payloadStore('delete',undefined,checkSlot);
      }
    });
  }catch(e){
    if(!locked())stale=true;
    showError(e);
  }finally{
    busy=false;
    try{displayVersion(lang);renderDirectory();renderPlan(plan);displayLog();refresh()}
    catch(e){stale=true;showError(e);refresh()}
  }
}
boot();

