'use strict';
let activeView='compose',statusView='',queueFilter='all',activeCode='';
const pages={compose:'goCompose',queue:'goQueue',log:'goLog'};

function refreshPage(){
  const saved=locked(),running=!!runner,queue=activeView==='queue',compose=activeView==='compose';
  for(const [key,id] of Object.entries(pages)){
    $(key+'Page').hidden=activeView!==key;
    if(key===activeView)$(id).setAttribute('aria-current','page');
    else $(id).removeAttribute('aria-current');
  }
  const count=remaining(running?showing:plan).length;
  $('navCount').hidden=!count;
  $('navCount').textContent=String(count);
  $('composeLabel').textContent=saved||running?'Current post':'New post';
  $('heading').textContent=queue?(showing?.check?'Setup check':'Publishing queue'):compose?$('composeLabel').textContent:'Posting log';
  $('subheading').textContent=queue?
    (showing?.check?'Checking access only · No posts sent':showing?'Run started '+localTime(showing.created):'View the latest run and its results.'):
    compose?(saved||running?'The post stays locked until the run ends.':'Prepare one post per language or import a different post for each country.'):
    'Find earlier posts, recheck missing confirmations and update results.';
  $('check').hidden=!compose||saved||running;
  $('returnQueue').hidden=!compose||!(saved||running);
  $('exportRun').hidden=!queue||!showing;
  $('export').hidden=activeView!=='log';
  $('phase').hidden=!queue||!showing;
  const paused=remaining(showing).length>0;
  $('phase').textContent=running?(runner.paused?'Pausing':'Running'):paused?'Paused':'Finished';
  $('phase').className='chip '+(running?'running':paused?'paused':'complete');
  $('emptyQueue').hidden=!!showing;
  $('savedSettings').hidden=!saved||!!plan?.check;
  $('backToPost').hidden=busy||saved||stale;
  $('status').hidden=!$('state').textContent||!!statusView&&statusView!==activeView;
  const interval=Number($('interval').value);
  const preset=interval?'Pause after '+interval+(interval===1?' group':' groups'):'No preset pause';
  const options=preset+' · '+($('continueUnconfirmed').checked?'Continue after an unconfirmed click':'Pause on an unconfirmed click');
  $('settingNote').textContent=$('savedSettingNote').textContent=options;
}
function goTo(view){
  activeView=view;
  if(view==='log')displayLog();
  if(view==='queue'&&showing&&!runner&&!stale&&statusView!=='queue'&&$('status').className!=='notice fail')report(showing);
  refresh();
  $('heading').scrollIntoView({block:'nearest'});
}
function bindWorkspace(){
  $('recheckAll').onclick=()=>recheckResults(reviewableIds(showing),$('recheckAll'));
  $('stopChecking').onclick=()=>{
    if(!checking)return;
    checking.stop=true;
    $('stopChecking').disabled=true;
    $('stopChecking').textContent='Stopping after this group…';
  };
  function setTheme(dark){
    if(document.documentElement)document.documentElement.dataset.mode=dark?'dark':'light';
    $('theme').setAttribute('aria-pressed',String(dark));
    $('theme').title=dark?'Use light mode':'Use dark mode';
  }
  let dark=localStorage.getItem('workmant.theme')==='dark';
  setTheme(dark);
  $('theme').onclick=()=>{dark=!dark;setTheme(dark);localStorage.setItem('workmant.theme',dark?'dark':'light')};
  for(const [key,id] of Object.entries(pages))$(id).onclick=()=>goTo(key);
  $('returnQueue').onclick=()=>goTo('queue');
  $('backToPost').onclick=$('startPost').onclick=()=>goTo('compose');
  for(const [filter,id] of Object.entries(queueTabs))$(id).onclick=()=>{
    queueFilter=filter;
    if(showing)renderPlan(showing);
  };
  $('logSearch').oninput=$('logFilter').onchange=()=>{historyLimit=15;displayLog()};
}

const queueTabs={all:'byAll',wait:'byWait',sent:'bySent',review:'byReview',skip:'bySkip'};
function category(task){
  if(!task.done)return 'wait';
  if(task.state==='inspect')return 'review';
  if(task.state==='skip')return 'skip';
  return 'sent';
}
function groupInfo(g){
  const info=el('div','','groupInfo'),name=el('strong',g.name);
  name.dir='auto';
  info.append(name,el('small',g.code+' · '+g.market+' · '+g.lang));
  return info;
}
function outcomeLabel(t){
  if(t.hold==='groupReview')return 'Participant review';
  if(t.hold==='pendingList')return 'Pending list incomplete';
  if(t.state==='inspect')return 'Needs review';
  if(t.state==='pending')return 'Awaiting approval';
  if(t.state==='waiting')return 'Waiting';
  return states[t.state];
}
function editResultButton(r){
  const edit=el('button','Update result','link');
  edit.disabled=busy||stale||!!r.locked;
  edit.onclick=()=>{
    if(busy||stale||syncing||r.locked)return;
    const g=destination(r.code),url=postLink(r.link,g)||shareLink(r.share);
    editing=r.id;$('url').value=url;$('reason').value='';$('invalid').textContent='';
    $('editGroup').textContent=g.code+' · '+g.name;
    $('outcome').value=r.state==='inspect'?'':r.state;
    resetLinkError();
    $('outcome').querySelector('[value="skip"]').disabled=['live','pending'].includes(r.state);
    $('resolve').showModal();
  };
  return edit;
}
function reviewableIds(p){
  if(!p||p.check)return [];
  const codes=new Set(p.tasks.filter(t=>t.state==='inspect').map(t=>t.code));
  return readLog().filter(r=>r.batch===p.id&&codes.has(r.code)&&r.state==='inspect'&&
    !r.locked&&r.snippet&&!groupRemoved(r.code)).map(r=>r.id);
}
function recheckButton(record){
  const btn=el('button','Recheck','link verifyButton');
  btn.disabled=busy||stale||!record.snippet||groupRemoved(record.code);
  btn.title='Look for the post on Facebook without posting again';
  btn.onclick=()=>recheckResults([record.id],btn);
  return btn;
}
function legacyPending(task){
  return !task?.done&&task?.state==='skip'&&/Could not (?:check all earlier pending posts|verify existing pending posts under Workment)/i.test(task.note);
}
function resultEntry(t,record){
  const g=destination(t.code),now=!!runner&&!t.done&&activeCode===t.code;
  const row=el('div','','entry '+category(t)+(now?' current':!t.done&&t.state==='skip'?' stopped':''));
  const details=el('div','','resultInfo'),actions=el('div','','rowActions');
  const label=now?'In progress':!t.done&&t.state==='skip'?(showing?.check?'Check paused':'Paused before posting'):outcomeLabel(t);
  details.append(el('span',label,'badge '+(now?'working':t.hold?'held':t.state)));
  const note=now?'':legacyPending(t)?'The previous check could not read all pending posts.':
    t.state==='inspect'?(t.note?.startsWith('One click. Facebook closed')?'Facebook closed the composer without confirming. No retry.':t.note):t.note;
  if(note)details.append(el('p',note));
  const url=postLink(t.link,g);
  if(url)actions.append(link(url,t.state==='skip'?'Earlier post':'View post'));
  else if(shareLink(t.share))actions.append(link(shareLink(t.share),'Shared link'));
  else if(showing?.check||['waiting','tested'].includes(t.state)||(!t.done&&t.state==='skip'))actions.append(link(g.url,'Group'));
  else actions.append(link(linksFor(g).pending,'Manage posts'));
  if(t.state==='inspect'&&record&&!record.locked)actions.append(editResultButton(record),recheckButton(record));
  row.append(groupInfo(g),details,actions);
  return row;
}
function renderPlan(p){
  showing=p;$('run').hidden=!p;
  refreshPage();
  if(!p)return;
  const rest=remaining(p),done=p.tasks.filter(t=>t.done);
  $('bar').max=p.tasks.length;$('bar').value=done.length;
  const percent=Math.round(done.length*100/p.tasks.length);
  $('percent').textContent=percent+'%';
  $('meter').setAttribute('stroke-dasharray',percent+' 100');
  $('total').textContent=done.length+' of '+p.tasks.length+' processed';
  const next=rest[0],held=done.filter(t=>t.hold).length;
  $('runName').textContent=next?(runner?'Current group · ':'Up next · ')+next.code+' · '+destination(next.code).name:
    p.check?'Setup check complete':held?held+' set aside for a manual check. No automatic retries.':'No groups remaining';
  const marks=p.tasks.map(t=>{
    const item=el('i','','mark '+category(t)+(t.code===activeCode&&!t.done?' current':''));
    item.title=t.code+' · '+outcomeLabel(t);
    return item;
  });
  $('segments').replaceChildren(...marks);
  const labels={all:'All groups',wait:'Remaining',sent:p.check?'Passed':'Submitted',review:'Needs review',skip:'Set aside'};
  const include=t=>queueFilter==='all'||category(t)===queueFilter;
  for(const [key,id] of Object.entries(queueTabs)){
    const count=key==='all'?p.tasks.length:p.tasks.filter(t=>category(t)===key).length;
    $(id).setAttribute('aria-pressed',String(key===queueFilter));
    $(id).replaceChildren(el('span',labels[key]),el('b',String(count)));
  }
  const records=p.check?[]:readLog().filter(r=>r.batch===p.id);
  const readyForCheck=reviewableIds(p).length;
  $('recheckAll').hidden=busy||stale||readyForCheck<2;
  $('recheckAll').disabled=busy||stale||syncing;
  $('recheckAll').textContent='Recheck '+readyForCheck+' posts';
  const show=t=>resultEntry(t,records.find(r=>r.code===t.code&&t.state===r.state));
  const waiting=rest.filter(include),finished=done.filter(include);
  $('remaining').replaceChildren(...waiting.map(show));
  $('finished').replaceChildren(...finished.map(show));
  $('remainingDetail').hidden=!waiting.length;
  $('finishedDetail').hidden=!finished.length;
  $('queueEmptyFilter').hidden=!!(waiting.length+finished.length);
  const totals=['tested','live','pending','skip','inspect'].map(s=>{
    const count=done.filter(t=>t.state===s).length;
    if(count&&p.check&&s==='skip')return count+' set aside';
    if(count&&s==='inspect')return count+(count===1?' needs review':' need review');
    return count?count+' '+states[s].toLowerCase():'';
  }).filter(Boolean);
  if(rest.length)totals.push(rest.length+' remaining');
  $('summary').textContent=totals.join(' · ');
  refresh();
}
function displayLog(){
  const rows=readLog(),query=clean($('logSearch').value).toLowerCase(),status=$('logFilter').value;
  const filtered=rows.filter(r=>{
    if(status&&status!==r.state)return false;
    const g=destination(r.code);
    return !query||clean([g.code,g.name,g.market,g.lang,r.file,r.note,r.snippet].join(' ')).toLowerCase().includes(query);
  });
  $('list').replaceChildren();$('export').disabled=!rows.length;
  $('more').hidden=filtered.length<=historyLimit;
  $('logCount').textContent=filtered.length+(filtered.length===1?' entry':' entries');
  $('emptyLog').hidden=!!filtered.length;
  for(const r of filtered.slice(0,historyLimit)){
    const g=destination(r.code),row=el('div','','log'),title=groupInfo(g);
    title.append(el('small',localTime(r.at)));
    const info=el('div','','resultInfo');
    info.append(el('span',outcomeLabel(r),'badge '+(r.hold?'held':r.state)));
    if(r.snippet){
      const snippet=el('div',r.snippet,'snippet');snippet.dir='auto';info.append(snippet);
    }
    info.append(el('p',r.note),el('small',r.file||''));
    const actions=el('div','','rowActions'),url=postLink(r.link,g);
    if(url)actions.append(link(url,r.state==='skip'?'Earlier post':'View post'));
    else if(shareLink(r.share))actions.append(link(shareLink(r.share),'Shared link'));
    actions.append(link(linksFor(g).pending,'Manage posts'));
    if(r.state==='inspect'&&!r.locked)actions.append(recheckButton(r));
    if(!r.locked)actions.append(editResultButton(r));
    row.append(title,info,actions);
    $('list').append(row);
  }
}

