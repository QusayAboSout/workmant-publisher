'use strict';
// Each key includes the language. The two Israel campaigns must never mix.
const marketAliases=[
  ['Saudi Arabia','saudiarabia','saudi','ksa','sa','السعودية','السعوديه','المملكةالعربيةالسعودية'],
  ['UAE','uae','ae','unitedarabemirates','emirates','الإمارات','الامارات','الإماراتالعربيةالمتحدة'],
  ['Jordan','jordan','jo','الأردن','الاردن'],['Qatar','qatar','qa','قطر'],
  ['Kuwait','kuwait','kw','الكويت'],['Oman','oman','om','عمان','سلطنةعمان'],
  ['Palestine','palestine','ps','فلسطين'],['Morocco','morocco','ma','المغرب'],
  ['Bahrain','bahrain','bh','البحرين'],['Algeria','algeria','dz','الجزائر'],
  ['Israel','israelarabic','arabicisrael','israelar','ilarabic','إسرائيلعربي','الداخل','اسرائيلعربي'],
  ['Regional','regionalmsa','regional','msa','الفصحى'],
  ['Israel','israelhebrew','hebrewisrael','israelhe','ilhebrew','hebrew','ישראל','עברית']
];
const normalizeFolder=name=>name.normalize('NFKC').toLowerCase().replace(/^[\s\p{N}._-]+/u,'').replace(/[^\p{L}\p{N}]/gu,'');
function folderKey(name){
  const slug=normalizeFolder(name);
  const entry=marketAliases.find(([, ...names])=>names.includes(slug));
  if(!entry)return '';
  return entry[0]+'|'+(entry.includes('israelhebrew')?'Hebrew':'Arabic');
}
const countryTitle=key=>key.startsWith('Israel|')?key.replace('|',' · '):key.split('|')[0];
const choicesFor=key=>availableGroups(destinations.filter(g=>g.allowed&&marketKey(g)===key));
const mediaTypes={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'};
function folderFiles(files){
  return [...files].map(file=>({file,path:file.webkitRelativePath||file.name}));
}
async function droppedFolders(items){
  const roots=Array.from(items,item=>item.webkitGetAsEntry?.()).filter(Boolean);
  if(!roots.some(item=>item.isDirectory))throw Error('Drop the extracted parent folder, or use Choose folder.');
  const out=[];
  async function visit(entry,base,depth){
    if(depth>8||out.length>600)throw Error('Choose only the folder containing your country posts.');
    if(entry.name.startsWith('.')||entry.name==='__MACOSX')return;
    const path=base+entry.name;
    if(entry.isFile){
      const file=await new Promise((ok,no)=>entry.file(ok,no));
      out.push({file,path});return;
    }
    const reader=entry.createReader();
    for(;;){
      const entries=await new Promise((ok,no)=>reader.readEntries(ok,no));
      if(!entries.length)break;
      for(const next of entries)await visit(next,path+'/',depth+1);
    }
  }
  for(const root of roots)await visit(root,'',0);
  return out;
}
async function parseCountries(files){
  if(files.length>600)throw Error('Choose a smaller folder with just your country posts.');
  const folders=new Map(),issues=[],versions={},counts=new Map();
  for(const {file,path} of files){
    const parts=path.split('/');
    if(parts.some(s=>s.startsWith('.')||s==='__MACOSX'))continue;
    const filename=parts.pop(),ext=filename.split('.').pop().toLowerCase();
    if(ext!=='txt'&&!Object.hasOwn(mediaTypes,ext))continue;
    const directory=parts.join('/'),name=parts.at(-1)||'Top level';
    if(!folders.has(directory)){
      const key=folderKey(name);
      folders.set(directory,{name,key,texts:[],photos:[]});
      if(key)counts.set(key,(counts.get(key)||0)+1);
    }
    const item=folders.get(directory);
    if(ext==='txt')item.texts.push(file);
    else item.photos.push({file,type:mediaTypes[ext]});
  }
  if(!folders.size)throw Error('No country posts found. Choose the extracted folder containing the country subfolders.');
  let bytes=0;
  for(const {name,key,texts,photos} of [...folders.values()].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}))){
    const issue=note=>issues.push({name,note});
    if(!key){issue('Unrecognized country. For Israel, specify Israel-Arabic or Israel-Hebrew.');continue}
    if(counts.get(key)>1){issue('More than one folder matches '+countryTitle(key)+'. Keep just one.');continue}
    if(!choicesFor(key).length){issue(key==='Regional|Arabic'?'AR42 prohibits promotion. Regional copy is never used as a fallback.':'No eligible groups in this directory.');continue}
    if(texts.length!==1||photos.length!==1){issue('Expected one TXT and one PNG, JPEG or WebP. Found '+texts.length+' text and '+photos.length+' image files.');continue}
    let url;
    try{
      if(!texts[0].size||texts[0].size>128*1024)throw Error('Choose a non-empty UTF-8 caption under 128 KB.');
      const raw=(await texts[0].text()).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
      if(raw.includes('\uFFFD')||raw.includes('\0'))throw Error('Save the caption as UTF-8 text.');
      const locale=key.split('|')[1];
      checkCaption(makeCaption(raw),locale);
      const {file:source,type}=photos[0];
      if(!source.size||source.size>12*1024*1024)throw Error('Choose a photo of up to 12 MB.');
      if((bytes+=source.size)>160*1024*1024)throw Error('Choose a smaller collection of photos.');
      const file=new File([await source.arrayBuffer()],source.name,{type});
      const image=new Image();url=URL.createObjectURL(file);image.src=url;
      await image.decode();
      if(!image.naturalWidth||!image.naturalHeight)throw Error('Unable to decode this image.');
      versions[key]={raw,file,url,folder:name,captionFile:texts[0].name,marketKey:key,loading:false};
    }catch(err){
      if(url)URL.revokeObjectURL(url);
      issue(err.message||'Could not read the country files.');
    }
  }
  return {versions,issues};
}
let countryPack=null,activeMarket='',proposed=null,reading=false;
const currentDraft=()=>countryPack?countryPack.versions[activeMarket]:drafts[lang];
const eligibleForDraft=g=>!countryPack||!!countryPack.versions[marketKey(g)];
const releasePack=pack=>Object.values(pack?.versions||{}).forEach(v=>{if(v.url)URL.revokeObjectURL(v.url)});
function packPayload(){
  return Object.fromEntries([...new Set(groupsChosen().map(marketKey))].map(key=>{
    const {raw,file,folder,captionFile,manual}=countryPack.versions[key];
    return [key,{raw,file,text:makeCaption(raw),marketKey:key,folder,captionFile,manual:!!manual}];
  }));
}
function showCountry(key,focusGroups=false){
  activeMarket=key;
  $('countryChoice').value=key;
  const [market,language]=key.split('|');
  if(focusGroups){
    $('market').value=market;filter=language;$('search').value='';
    $('directory').scrollTop=0;renderDirectory();
  }
  displayVersion(language);
}
function showPack(pack,key){
  if(pack!==countryPack)releasePack(countryPack);
  countryPack=pack;
  if(!pack){activeMarket='';return}
  addHebrewEditor(pack.versions);
  const keys=Object.keys(pack.versions);
  $('countryChoice').replaceChildren(...keys.map(k=>{
    const o=el('option',countryTitle(k)+(pack.versions[k].manual?' · Manual':''));o.value=k;return o;
  }));
  showCountry(keys.includes(key)?key:keys[0]);
}
function loadPack(p,versions,key){
  const entries=Object.entries(versions).map(([k,v])=>[k,{...v,loading:false,url:v.file?URL.createObjectURL(v.file):''}]);
  showPack({versions:Object.fromEntries(entries),issues:[]},key||marketKey(destination(remaining(p)[0]?.code||p.tasks[0].code)));
}
function refreshCountries(){
  const mode=!!countryPack,block=frozen()||syncing;
  $('importStrip').hidden=locked()||!!runner;
  $('openFolder').disabled=block;
  $('returnManual').hidden=!mode;
  $('returnManual').disabled=block;
  $('editMatches').hidden=!mode;
  $('editMatches').disabled=block;
  const imported=mode?Object.values(countryPack.versions).filter(v=>!v.manual).length:0;
  $('folderIntro').textContent=reading?'Reading country folders…':mode?imported+' country '+(imported===1?'post':'posts')+' loaded':'Import country folders';
  $('folderSubtitle').textContent=mode?'Each group uses its matching country and language. Select a country to edit its post.':'Drop the parent folder here. Each country needs one TXT caption and one image.';
  $('openFolderText').textContent=mode?'Replace folder':'Choose folder';
  $('countryBar').hidden=!mode;
  $('versions').hidden=mode;
  $('contentTitle').textContent=mode?'Country posts':'Post content';
  if(mode){
    const codes=choicesFor(activeMarket).map(g=>g.code);
    $('countryInfo').textContent=codes.filter(c=>chosen.has(c)).length+' of '+codes.length+' selected · '+currentDraft().folder;
    $('countryInfo').title=codes.join(', ');
    if(currentDraft().manual&&!languageValid('Hebrew',currentDraft()))
      $('countryInfo').textContent+=' · Add Hebrew text and a separate image.';
    $('matchGroups').disabled=!codes.length;
  }
}
function discardProposal(){
  if(proposed&&!proposed.editing)releasePack(proposed);
  proposed=null;
  $('countryTable').replaceChildren();
  refresh();
}
const hebrewKey='Israel|Hebrew';
function addHebrewEditor(versions){
  if(versions[hebrewKey]||!choicesFor(hebrewKey).length)return;
  const {raw,file}=drafts.Hebrew;
  versions[hebrewKey]={raw,file,url:file?URL.createObjectURL(file):'',loading:false,
    folder:'Hebrew editor',captionFile:'Hebrew caption',marketKey:hebrewKey,manual:true};
}
function matchedCodes(versions){
  return Object.keys(versions).filter(k=>!versions[k].manual).flatMap(k=>choicesFor(k).map(g=>g.code));
}
// Update checkboxes in place so the open country, focus and scroll position stay put.
function refreshProposal(){
  const {rows,issues,selected}=proposed;
  for(const {tick,groupInputs,count} of rows){
    let used=0;
    for(const [code,cb] of groupInputs){
      cb.checked=selected.has(code);
      if(cb.checked)used++;
    }
    tick.indeterminate=used>0&&used<groupInputs.size;
    tick.checked=used===groupInputs.size&&!!used;
    count.textContent=used+' / '+groupInputs.size;
  }
  const total=rows.filter(r=>!r.manual&&languageValid(r.key.split('|')[1],proposed.versions[r.key])).length;
  $('folderCount').textContent=total+' ready · '+issues.length+' excluded · '+selected.size+' groups selected';
  $('useCountries').disabled=!selected.size;
  $('useCountries').textContent='Use '+selected.size+(selected.size===1?' group':' groups');
  $('allCountries').disabled=!total;
}
function countryReviewRow(key,v,index){
  const groups=choicesFor(key),title=countryTitle(key),selected=proposed.selected;
  const block=el('div','','marketBlock'+(v.manual?' manualMarket':''));
  const row=el('div','','countryRow'),tick=el('input'),details=el('label','','countryName');
  const panel=el('div','','marketGroups'),groupInputs=new Map();
  tick.id='marketTick'+index;tick.type='checkbox';tick.disabled=!groups.length;
  tick.setAttribute('aria-label','Select all '+title+' groups');
  details.htmlFor=tick.id;
  tick.onchange=()=>{
    for(const g of groups)if(tick.checked)selected.add(g.code);else selected.delete(g.code);
    refreshProposal();
  };
  const pic=v.url?el('img'):el('span',v.manual?'אב':'+','hebrewIcon');
  if(v.url){pic.src=v.url;pic.alt=title+' poster'}
  details.append(el('strong',title));
  if(v.manual&&!languageValid('Hebrew',v)){
    details.append(el('small','No Hebrew folder · Optional'),
      el('span','Choose groups here, then add a Hebrew caption and image.','sample'));
  }else{
    const text=el('span',v.raw.slice(0,90),'sample');text.dir='auto';
    details.append(el('small',v.captionFile+'  +  '+(v.file?.name||'Image needed')),text);
  }
  const toggle=el('button','','countryToggle'),count=el('b'),action=el('span','Edit groups');
  toggle.type='button';toggle.append(action,count);
  panel.id='countryGroups'+index;panel.hidden=true;
  panel.setAttribute('role','group');panel.setAttribute('aria-label',title+' groups');
  toggle.setAttribute('aria-controls',panel.id);
  toggle.setAttribute('aria-expanded','false');
  toggle.setAttribute('aria-label','Edit groups for '+title);
  toggle.onclick=()=>{
    panel.hidden=!panel.hidden;
    toggle.setAttribute('aria-expanded',String(!panel.hidden));
    action.textContent=panel.hidden?'Edit groups':'Close list';
    if(!panel.hidden)row.scrollIntoView({block:'nearest'});
  };
  for(const g of groups){
    const entry=el('div','','marketGroup'),label=el('label'),cb=el('input'),name=el('b',g.name);
    const info=el('span');name.dir='auto';
    cb.type='checkbox';cb.dataset.code=g.code;
    cb.onchange=()=>{
      if(cb.checked)selected.add(g.code);else selected.delete(g.code);
      refreshProposal();
    };
    groupInputs.set(g.code,cb);
    info.append(name,el('small',g.code+' · '+g.lang));
    label.append(cb,info);entry.append(label,link(g.url,'Group'));panel.append(entry);
    if(g.note)entry.title=g.note;
  }
  row.append(tick,pic,details,toggle);
  block.append(row,panel);
  return {block,tick,groupInputs,count,toggle,panel,key,manual:!!v.manual};
}
function renderProposal(){
  const {versions,issues}=proposed;
  const items=Object.entries(versions).sort((a,b)=>Number(!!b[1].manual)-Number(!!a[1].manual));
  proposed.rows=items.map(([key,v],i)=>countryReviewRow(key,v,i));
  $('countryTable').replaceChildren(...proposed.rows.map(r=>r.block));
  $('folderIssues').replaceChildren(...issues.map(i=>el('p',i.name+' · '+i.note)));
  $('folderIssues').hidden=!issues.length;
  $('matchScroll').scrollTop=0;
  refreshProposal();
}
async function importCountries(files){
  if(frozen()||syncing||proposed)return;
  reading=true;refresh();
  try{
    const pack=await parseCountries(await files);
    if(stale||busy||locked()){releasePack(pack);throw Error('The queue changed. Review the publisher and choose the folder again.')}
    const codes=matchedCodes(pack.versions);
    addHebrewEditor(pack.versions);
    const selected=new Set(codes.filter(code=>!chosen.size||chosen.has(code)));
    proposed={...pack,selected};
    $('matchNote').textContent=chosen.size?'Only previous matches are checked. Use Edit groups to change individual destinations.':'Use Edit groups to choose individual groups. The checkbox beside a country selects or clears that country.';
    renderProposal();$('countryDialog').showModal();
  }catch(e){discardProposal();showError(e)}
  finally{reading=false;renderDirectory();refresh()}
}
function useCountries(){
  if(!proposed||frozen()||syncing)return;
  const codes=availableGroups(destinations).filter(g=>g.allowed&&proposed.selected.has(g.code)&&proposed.versions[marketKey(g)]).map(g=>g.code);
  if(!codes.length)return;
  const pack=proposed.editing?countryPack:{versions:proposed.versions,issues:proposed.issues};proposed=null;
  $('countryDialog').close();$('countryTable').replaceChildren();
  chosen.clear();codes.forEach(c=>chosen.add(c));
  filter='';$('search').value='';$('market').value='';
  const manual=pack.versions[hebrewKey]?.manual&&codes.some(c=>destination(c).lang==='Hebrew');
  showPack(pack,manual?hebrewKey:marketKey(destination(codes[0])));
  chooseAudience();
}
function bindCountries(){
  $('editMatches').onclick=()=>{
    if(!countryPack||proposed||frozen()||syncing)return;
    proposed={...countryPack,selected:new Set(chosen),editing:true};
    $('matchNote').textContent='Choose Edit groups to change destinations. Your captions and images will stay in place.';
    renderProposal();$('countryDialog').showModal();
  };
  $('openFolder').onclick=()=>$('countryInput').click();
  $('countryInput').onchange=e=>{
    const files=folderFiles(e.target.files);e.target.value='';
    if(files.length)return importCountries(files);
  };
  const strip=$('importStrip');
  strip.ondragover=e=>{e.preventDefault();if(!frozen())strip.classList.add('over')};
  strip.ondragleave=()=>strip.classList.remove('over');
  strip.ondrop=e=>{
    e.preventDefault();strip.classList.remove('over');
    if(!frozen()&&!syncing&&!proposed)return importCountries(droppedFolders(e.dataTransfer.items));
  };
  $('cancelCountries').onclick=()=>{discardProposal();$('countryDialog').close()};
  $('countryDialog').oncancel=discardProposal;
  $('allCountries').onclick=()=>{
    for(const code of matchedCodes(proposed.versions))proposed.selected.add(code);
    refreshProposal();
  };
  $('noCountries').onclick=()=>{proposed.selected.clear();refreshProposal()};
  $('useCountries').onclick=useCountries;
  $('countryChoice').onchange=e=>showCountry(e.target.value,true);
  $('matchGroups').onclick=()=>showCountry(activeMarket,true);
  $('returnManual').onclick=()=>{
    if(frozen()||syncing||!confirm('Remove imported drafts and selections? Your manual drafts will be restored.'))return;
    showPack(null);chosen.clear();filter='';$('search').value='';$('market').value='';
    displayVersion('Arabic');chooseAudience();
  };
}
