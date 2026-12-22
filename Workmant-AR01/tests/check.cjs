'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'), vm=require('node:vm'),path=require('node:path');
const folder=path.resolve(__dirname,'..');
const code=f=>fs.readFileSync(path.join(folder,f+'.js'),'utf8');
const time={now:0};
class FakeDate extends Date{static now(){return time.now}}
function timer(callback,ms){if(ms>=3000)return 1;time.now+=ms;queueMicrotask(callback)}
class FileReader{async readAsDataURL(f){this.result='data:'+f.type+';base64,'+Buffer.from(await f.arrayBuffer()).toString('base64');this.onload()}}
const shared={clearTimeout,FileReader,File,Event,Uint8Array,TextEncoder,URL,crypto,atob,console,setTimeout:timer,Date:FakeDate};
const lib=vm.runInNewContext(code('groups')+'\n'+code('shared')+'\n;({destination,atDestination,STORES,makeCaption,checkCaption,fingerprint,route,postLink,rowCSV,visibleGroups,uniqueSelection,bodyOnly,pilotLink,pilotText,duplicate})',shared);
const cfg=lib.destination('AR01');
class El{
 constructor(tag='',s='',props={}){this.tag=tag;this.innerText=s;this.isConnected=true;this.attrs={};this.queries={};this.parents={};Object.assign(this,props)}
 getAttribute(k){return this.attrs[k]??null}
 getClientRects(){return [{}]}
 getBoundingClientRect(){return {width:230,height:155}}
 querySelectorAll(q){return this.queries[q]||[]}
 querySelector(q){return this.querySelectorAll(q)[0]||null}
 click(){if(this.onClick)this.onClick()}
 closest(q){return this.parents[q]||null}
 contains(){return false}
 matches(){return false}
 scrollIntoView(){}
 dispatchEvent(e){this.handler?.(e);return true}
 focus(){this.focusFn?.()}
}
const makeBtn=(s,cb)=>new El('button',s,{onClick:cb});
const buttons='[role="button"],button', heads='h2,[role="heading"]', anchors='a[href]',editors='[role="dialog"] [role="textbox"][contenteditable="true"]',alerts='[role="alert"],[role="status"],[role="alertdialog"]';
const fakeUrl='chrome-extension://workmant/index.html';
function instance(settings={}){
  let cur,clicks=0,fills=0,uploads=0,writeCount=0,scheduled=0,lockAtClick=false,recordedInputs=[],data=new Map(),id=0;
  let pending=2, cfg, profileLink,media=[],routes=[],tabActions=[],observer,watchers=0,postedGroup;
  const localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  const history=()=>JSON.parse(data.get('workmant.ar01.history.1')||'[]');
  function documentFor(where){
    const document=new El('document');const q=document.queries;
    document.body=new El('body',(settings.ban||settings.banOn===cfg.code)?'Rule 1 · no self promotion':'About this group\nPublic\nHistory');
    if(settings.pin)q['[role="article"],article']=[new El('article','Pinned by admin · '+settings.pin)];
    if(settings.about)document.body.innerText=settings.about;
    const pendingMessage='Your post is pending\nYour post is awaiting admin approval. If the admin team approves it, it’ll become visible in the group.';
    if(settings.stale)document.body.innerText+='\n'+pendingMessage;
    q['h1,[role="heading"][aria-level="1"]']=[new El('h1',settings.group||cfg.name)];
    q[heads]=[new El('h2','About this group')];
    const owner=new El('a',cfg.page,{href:settings.wrongPage||settings.unverifiedOn===cfg.code?cfg.url+'user/99/':profileLink,attrs:{'aria-label':cfg.page+"'s profile"}});
    const parent=new El('row');parent.parentElement=new El('composer');parent.queries[anchors]=[owner];
    const write=makeBtn('Write something...',()=>{
      writeCount++;
      const box=new El('dialog');
      const ed=new El('editor',settings.existing?'Do not replace':'');ed.parents['[role="dialog"]']=box;
      const title=new El('h2','Create post');
      const timeline=new El('a','',{href:'https://www.facebook.com/profile.php?id='+(settings.wrongDialog?'42':cfg.pageId),attrs:{'aria-label':cfg.page+"'s Timeline"}});
      const file=new El('input');file.files=[];const add=()=>{if(!settings.failedPhoto)box.queries.img=[new El('img','',{complete:true,naturalWidth:700,naturalHeight:800,src:'blob:pic'})]};
      file.handler=ev=>{if(ev.type==='change'){media.push(file.files[0].name);uploads++;assert.equal(file.files.length,1);add()}};
      ed.focusFn=()=>document.activeElement=ed;
      ed.handler=ev=>{if(ev.type==='paste'){fills++;ed.innerText=settings.alter?'corrupted':ev.clipboardData.text;recordedInputs.push(ed.innerText);box.innerText=cfg.page+'\nPublic group\nAdd groups\n'+ed.innerText;post.attrs['aria-disabled']='false'}};
      const close=()=>{q[editors]=[];q['[role="dialog"]']=[];box.isConnected=false};
      const post=makeBtn('Post',()=>{
        clicks++;postedGroup=cfg.code;lockAtClick=history()[0]?.state==='inspect';
        if(!settings.draftStays)close();
        if(settings.wrongAfter)owner.href=cfg.url+'user/99/';
        if(settings.otherDialog)q['[role="dialog"],[role="alertdialog"],dialog[open]']=[new El('div','New dialog')];
        if(settings.notice)q[alerts]=[new El('alert',settings.notice)];
        if(settings.flash){
          q[alerts]=[new El('alert',settings.flash)];
          observer?.([{target:{nodeType:1,closest:()=>true},addedNodes:[]}]);
          q[alerts]=[];
        }
        if(settings.result==='count'){pending++;pm.innerText='Pending admin approval '+pending+' posts'}
        if(settings.result==='banner')document.body.innerText+='\n'+pendingMessage;
        if(settings.result==='short')q[alerts]=[new El('alert','Your post is pending')];
        if(settings.result==='headingOnly')document.body.innerText+='\nYour post is pending';
        if(settings.result==='pendingLink'){
          const a=new El('alert','View pending submission');
          a.queries[anchors]=[new El('a','View post',{href:cfg.url+'pending_posts/987/?ref=queue'})];q[alerts]=[a];
        }
        if(settings.result==='pending')q[alerts]=[new El('alert','Your post was submitted for admin approval')];
        if(settings.result==='live'){
          const el=new El('alert','Your post was published');el.queries[anchors]=[new El('a','View post',{href:cfg.url+'posts/981/?ref=test'})];q[alerts]=[el]
        }
        if(settings.afterLimit===cfg.code)q[alerts]=[new El('alert','You have reached your posting limit')];
        if(settings.result==='throw')throw Error('lost response');
      });
      post.attrs['aria-disabled']='true';
      box.innerText='Create post\n'+cfg.page+'\nPublic group\nAdd groups\nPost';
      box.queries[buttons]=[makeBtn('Close composer dialog',close),post];
      box.queries['input[type="file"]']=[file];box.queries[anchors]=[timeline];box.queries[heads]=[title];
      q[editors]=[ed];q['[role="dialog"]']=[box];
    });write.parentElement=parent;
    if(settings.nestedWriter){
      write.innerText='Write a post…';
      for(let i=0;i<4;i++)write.parentElement=new El('div','',{parentElement:write.parentElement});
      owner.attrs['aria-label']='';
      owner.attrs.title=cfg.page;
      owner.innerText='';
    }
    const pm=new El('div','Pending admin approval '+pending+' posts');
    const manage=new El('a','Manage posts',{href:cfg.url+'my_pending_content/',parentElement:pm});
    q[anchors]=settings.noManage?[]:[manage];q[buttons]=[write];q[alerts]=(settings.limited||settings.limitOn===cfg.code)?[new El('alert','You are temporarily blocked')]:[];
    if(settings.noWriter===cfg.code)q[buttons]=[];
    if(where==='pending'){
      if(clicks&&settings.lookupWarning)q[alerts]=[new El('alert','You are temporarily blocked')];
      if(postedGroup===cfg.code&&settings.lookup){
        const card=new El('article',settings.lookup==='match'?recordedInputs.at(-1):recordedInputs.at(-1).slice(0,45));
        const author=new El('a',cfg.page,{href:profileLink,parentElement:card});
        author.parents['h2,h3,h4,[role="heading"]']={};
        card.queries[anchors]=[author,new El('a','Pending',{href:cfg.url+'pending_posts/1885/'})];
        q[anchors].push(...card.queries[anchors]);
      }
      const main=new El('main',settings.duplicate?'هذا منشور للتجربة فقط':'أقدم من هذا اليوم');
      const pendingHeads='h1,h2,h3,h4,[role="heading"]';
      const review=new El('h2','Your review is still pending');
      if(settings.plainReview===cfg.code)document.body.innerText='Your content\nYour review is still pending\nTo help keep this group safe, admins review new participants before their content is published in the group.\nCancel review\nPending · 2';
      q[pendingHeads]=[new El('h2','Pending · '+pending)];
      if(settings.reviewOn===cfg.code)q[pendingHeads+',strong']=[review];
      if(settings.reviewLimit===cfg.code)q[alerts]=[new El('alert','You are temporarily blocked')];
      if(settings.reviewButton===cfg.code){
        const banner=new El('div','Your review is still pending. Admins review new participants. Cancel review');
        const cancel=makeBtn('Cancel review',()=>{throw Error('Unexpected review action')});
        cancel.parentElement=banner;q[buttons]=[cancel];
      }
      const count=settings.partialOn===cfg.code?1:pending;
      const items=Array.from({length:count},(_,i)=>{
        const a=new El('a',cfg.page,{href:settings.altPage?'https://www.facebook.com/profile.php?id='+cfg.pageId:profileLink});
        const article=new El('article',settings.shortenedOn===cfg.code?'اختبار إدارة… See more':main.innerText);
        a.parents['h2,h3,h4,[role="heading"]']={};a.parents['[role="main"],main']=main;
        a.parents['[role="article"],article']=article;
        if(settings.lazyOn===cfg.code&&i>0)a.isConnected=false;
        return a;
      });
      if(settings.lazyOn===cfg.code)items[0].scrollIntoView=()=>{items.at(-1).isConnected=true};
      if(settings.doubleAuthor)items.push(items[0]);
      if(!settings.noPendingScreen)q[anchors].push(...items);
      else q[pendingHeads]=[];
    }
    if(where==='group'&&(settings.feedText||(postedGroup===cfg.code&&settings.onReload))){
      for(let i=0;i<(settings.copies||1);i++){
        const card=new El('article',settings.feedText||recordedInputs.at(-1));
        const author=new El('a',cfg.page,{href:settings.otherAuthor?cfg.url+'user/99/':profileLink,parentElement:card});
        author.parents['h2,h3,h4,[role="heading"],strong']={};
        author.parents['[role="article"],article,[data-pagelet^="FeedUnit_"]']=card;
        const href=settings.feedURL||cfg.url+'posts/'+(833200+i)+'/';
        card.queries[anchors]=[author,new El('a','View',{href})];
        q[anchors].push(...card.queries[anchors]);
      }
    }
    return document;
  }
  function nav(url){
    cfg=lib.atDestination(url);assert.ok(cfg);
    profileLink=cfg.url+'user/'+cfg.pageId+'/';
    routes.push(cfg.code);
    const next=lib.route(url,cfg);assert.ok(next);
    const document=documentFor(next);
    const win={};win.top=win;
    const env={...shared,window:win,location:{href:url},document,
      MutationObserver:class {
        constructor(cb){this.cb=cb}
        observe(){observer=this.cb;watchers++}
        disconnect(){observer=null;watchers--}
      },
      getComputedStyle:()=>({visibility:'visible'}),
      DataTransfer:class{constructor(){this.files=[];this.items={add:f=>this.files.push(f)}}setData(type,t){this.text=t}},
      ClipboardEvent:class{constructor(type,o){this.type=type;Object.assign(this,o)}},
      chrome:{runtime:{id:'workmant',getURL:()=>fakeUrl,onMessage:{addListener:f=>cur=f}}}};
    vm.runInNewContext(code('groups')+'\n'+code('shared')+'\n'+code('facebook'),env);
  }
  const chrome={tabs:{
    async getCurrent(){return {id:9000,windowId:41,active:!settings.otherTab&&!id}},
    async get(t){return {id:t,windowId:41,active:!settings.otherTab}},
    async create(opts){id++;tabActions.push({op:'create',...opts});nav(opts.url);return {id}},
    async update(t,opts){tabActions.push({op:'update',id:t,...opts});if(opts.url)nav(opts.url)},
    async sendMessage(t,m){
      if(settings.tabReplaced&&clicks&&m.cmd==='ping')throw Error('Another website');
      if(m.cmd==='submit')scheduled++;return new Promise(resolve=>{
      cur(m,{id:'workmant',url:fakeUrl},resolve)
    })}
  }};
  const api=vm.runInNewContext(code('groups')+'\n'+code('shared')+'\n'+code('run')+'\n'+code('queue')+'\n;({SingleGroupRun,GroupQueue,newPlan,readPlan,savePlan,importPilot,readLog,skipTask,makeInput})',{...shared,localStorage,chrome});
  async function run(input,stopAt){
    const job=new api.SingleGroupRun(lib.destination('AR01'),title=>{if(title===stopAt)job.stop()});
    return job.execute(input)
  }
  return {chrome,localStorage,run,history,data,api,stats:()=>({id,media,routes,clicks,fills,uploads,writeCount,scheduled,lockAtClick,recordedInputs,tabActions,watchers})};
}
module.exports={instance,code,shared,lib};
if(require.main===module)(async()=>{
 const text=lib.makeCaption('هذا منشور للتجربة فقط');
 const imgBytes=Uint8Array.from([44,21,12,100]);
 const input={text,fingerprint:await lib.fingerprint(text,imgBytes.buffer,cfg),image:{name:'example.jpg',data:'data:image/jpeg;base64,'+Buffer.from(imgBytes).toString('base64')}};
 assert.equal(lib.makeCaption(text+'\n'+lib.STORES[0]),text);
 assert.equal(lib.route(cfg.url+'posts/881',cfg),"");
 assert.equal(lib.route(cfg.url.replace(cfg.id,'111'),cfg),"");
 assert.equal(lib.route(cfg.url.replace('www.facebook.com','www.facebook.com.example.com'),cfg),"");
 assert.equal(lib.postLink(cfg.url+'posts/156/?q=4',cfg),cfg.url+'posts/156/');
 const noop=instance();const c=await noop.run(null);assert.equal(c.state,'tested',JSON.stringify(c));
 assert.equal(noop.stats().clicks+noop.stats().uploads+noop.stats().fills,0);assert.equal(noop.history().length,0);
 console.log('OK · setup check, links, URL boundaries and no external actions');
 for(const [desc,options,expected,stopAt] of [
  ['published with link',{result:'live'},'live'],
  ['admin approval',{result:'pending'},'pending'],
  ['inline pending notice under the photo',{result:'banner'},'pending'],
  ['old pending notice only',{stale:true},'inspect'],
  ['new notice alongside an older one',{stale:true,result:'banner'},'pending'],
  ['isolated phrase in the feed',{result:'headingOnly'},'inspect'],
  ['short pending alert',{result:'short'},'pending'],
  ['pending permalink',{result:'pendingLink'},'pending'],
  ['count from 2 to 3',{result:'count'},'pending'],
  ['old two pending only',{},'inspect'],
  ['connection lost after click',{result:'throw'},'inspect'],
  ['no upload',{failedPhoto:true},'skip'],
  ['wrong account',{wrongPage:true},'skip'],
  ['author changed',{wrongDialog:true},'skip'],
  ['wrong group',{group:'Not this group'},'skip'],
  ['existing draft',{existing:true},'skip'],
  ['new group rule',{ban:true},'skip'],
  ['pinned restriction',{pin:'No ads'},'skip'],
  ['Arabic self-promotion ban',{about:'ممنوع الترويج للمنتجات'},'skip'],
  ['Hebrew link restriction',{about:'אסור לפרסם קישורים'},'skip'],
  ['frequency rule',{about:'One post per week'},'skip'],
  ['generic admin heading',{about:'Group rules from the admin. Respect member privacy.',result:'live'},'live'],
  ['rate limit',{limited:true},'skip'],
  ['same pending caption',{duplicate:true},'skip'],
  ['modified text',{alter:true},'skip'],
  ['cancel before submit',{},'skip','Submitting once']
 ]){
    const t=instance(options);
    const r=await t.run(input,stopAt);
    assert.equal(r.state,expected,desc+' '+JSON.stringify(r));
    assert.equal(t.stats().clicks,expected==='skip'?0:1,desc);
    if(options.result==='pendingLink')assert.equal(r.link,cfg.url+'pending_posts/987/');
    if(expected==='live')assert.equal(r.link,cfg.url+'posts/981/');
    if(expected!=='skip'){
      assert.equal(t.stats().uploads,1);assert.equal(t.stats().fills,1);assert.equal(t.stats().recordedInputs[0],text);
      assert.ok(t.stats().lockAtClick);
      const again=await t.run(input);assert.equal(again.state,'skip');assert.equal(t.stats().clicks,1);
    }
    assert.equal(t.history().at(-1).state,expected);
    console.log('OK ·',desc,'→',r.state)
 }
 const ar='اختبار إدارة المشاريع',he='ניהול פרויקטים לעסק שלך';
 const version=(raw,name)=>({raw,text:lib.makeCaption(raw),file:new File([imgBytes],name,{type:'image/png'})});
 const v={Arabic:version(ar,'arabic.png'),Hebrew:version(he,'hebrew.png')};
 const runQueue=async(t,p,versions=v)=>new t.api.GroupQueue(()=>{},()=>{}).run(p,versions);
 for(const [settings,hold] of [
   [{reviewOn:'AR03'},'groupReview'],
   [{reviewButton:'AR03'},'groupReview'],
   [{plainReview:'AR03'},'groupReview'],
   [{shortenedOn:'AR03'},'pendingList'],
   [{partialOn:'AR03',doubleAuthor:true},'pendingList']
 ]){
   const f=instance({...settings,result:'live'}),p=f.api.newPlan(['AR03','AR04']);
   await runQueue(f,p);
   assert.equal(f.stats().clicks,1);assert.equal(f.stats().uploads,1);
   assert.equal(f.history().find(r=>r.code==='AR03').hold,hold);
   assert.equal(f.history().find(r=>r.code==='AR04').state,'live');
   assert.equal(f.api.readPlan().tasks[0].done,true);
   await runQueue(f,f.api.readPlan());assert.equal(f.stats().clicks,1);
 }
 const lazy=instance({lazyOn:'AR03',altPage:true,result:'live'});
 await runQueue(lazy,lazy.api.newPlan(['AR03']));
 assert.equal(lazy.stats().clicks,1);
 for(const risk of [{reviewOn:'AR03',reviewLimit:'AR03'},{noPendingScreen:true}]){
   const f=instance(risk);
   await runQueue(f,f.api.newPlan(['AR03','AR04']));
   assert.equal(f.stats().clicks,0);assert.equal(f.stats().uploads,0);
   assert.equal(f.api.readPlan().tasks.filter(t=>!t.done).length,2);
   assert.ok(!f.stats().routes.includes('AR04'));
 }
 console.log('OK · group review, partial list, repeated byline, delayed posts, restriction and unknown access');
 const five=['HE01','HE02','HE03','HE04','HE05'];
 for(const otherTab of [false,true]){
   const f=instance({otherTab}),queue=f.api.newPlan(five);
   await runQueue(f,queue);
   assert.equal(f.stats().clicks,5);
   assert.equal(f.stats().scheduled,5);
   assert.equal(f.stats().watchers,0);
   assert.equal(f.stats().id,1);
   assert.equal(f.stats().tabActions[0].windowId,41);
   assert.equal(f.stats().tabActions[0].active,!otherTab);
   assert.ok(f.stats().tabActions.slice(1).every(a=>!('active' in a)));
   assert.ok(f.api.readPlan().tasks.every(t=>t.state==='inspect'&&t.done));
   assert.deepEqual(f.history().map(r=>r.code).sort(),five);
   await runQueue(f,f.api.newPlan(five));
   assert.equal(f.stats().clicks,5);
   assert.ok(f.api.readPlan().tasks.every(t=>t.state==='skip'));
 }
 console.log('OK · five silent completions in one run, no repeat clicks or forced tab activation');
 for(const [name,opts,expected,first] of [
   ['no Manage posts link',{noManage:true},5,'inspect'],
   ['confirmed by pending card',{lookup:'match'},5,'pending'],
   ['caption fragment is insufficient',{lookup:'partial'},5,'inspect'],
   ['warning while reading Manage posts',{lookupWarning:true},1,'inspect'],
   ['work tab reused by user',{tabReplaced:true},1,'inspect'],
   ['composer still visible',{draftStays:true},1,'inspect'],
   ['another dialog is open',{otherDialog:true},1,'inspect'],
   ['Page changed after click',{wrongAfter:true},1,'inspect'],
   ['explicit error notice',{notice:'Something went wrong. Try again.'},1,'inspect'],
   ['transient restriction',{flash:'You have reached your posting limit'},1,'inspect'],
   ['brief English receipt',{flash:'Your post has been published.'},5,'live'],
   ['brief Hebrew receipt',{flash:'הפוסט שלך נשלח לבדיקה'},5,'pending'],
   ['brief Arabic receipt',{flash:'تم إرسال منشورك للمراجعة'},5,'pending'],
   ['lost response',{result:'throw'},1,'inspect']
 ]){
   const f=instance(opts),queue=f.api.newPlan(five);
   await runQueue(f,queue);
   assert.equal(f.stats().clicks,expected,name);
   assert.equal(f.stats().watchers,0,name);
   assert.equal(f.api.readPlan().tasks.filter(t=>!t.done).length,5-expected,name);
   assert.equal(f.history().at(-1).state,first,name);
   if(opts.tabReplaced)assert.equal(f.stats().routes.length,4);
   if(opts.lookup==='match')assert.ok(f.history().every(r=>r.link===lib.destination(r.code).url+'pending_posts/1885/'));
   console.log('OK ·',name,'→',expected,'clicks, first outcome',first);
 }
 const strict=instance(),review=strict.api.newPlan(five,0,false,false);
 await runQueue(strict,review);
 assert.equal(strict.stats().clicks,1);assert.equal(strict.api.readPlan().tasks.filter(t=>!t.done).length,4);
 const limitedQuiet=instance(),interval=limitedQuiet.api.newPlan(five,3);
 await runQueue(limitedQuiet,interval);
 assert.equal(limitedQuiet.stats().clicks,3);assert.match(limitedQuiet.api.readPlan().message,/3 groups/);
 await runQueue(limitedQuiet,limitedQuiet.api.readPlan());
 assert.equal(limitedQuiet.stats().clicks,5);
 const stopped=instance(),stopPlan=stopped.api.newPlan(five);
 const control=new stopped.api.GroupQueue((g,title)=>{if(title==='Checking Manage posts')control.pause()},()=>{});
 await control.run(stopPlan,v);
 assert.equal(stopped.stats().clicks,1);assert.match(stopped.api.readPlan().message,/Paused by you/);
 console.log('OK · optional review, manual pause and interval still stop the queue');
 const count=(lang,market='')=>lib.visibleGroups(lang,market,'').filter(g=>g.allowed).length;
 assert.equal(count('Arabic'),41);assert.equal(count('Hebrew'),5);assert.equal(count('','Israel'),6);
 assert.equal(lib.visibleGroups('','','AR41')[0].lang,'Arabic');
 assert.equal(lib.atDestination(lib.destination('AR42').url),undefined);
 assert.throws(()=>lib.uniqueSelection(['AR42']));
 assert.equal(lib.uniqueSelection(['AR01','AR01']).length,1);
 assert.equal(lib.postLink(cfg.url+'posts/123/',lib.destination('AR02')),'');
 assert.equal(lib.postLink(cfg.url+'pending_posts/123/',cfg),cfg.url+'pending_posts/123/');
 assert.equal(lib.makeCaption(v.Hebrew.text),v.Hebrew.text);
 const pasted=ar+'\n🟢 Google Play – أندرويد\n'+lib.STORES[0]+'\n🍎 App Store – آيفون\n'+lib.STORES[1]+'\n#Workmant';
 assert.equal(lib.makeCaption(pasted),pasted);
 assert.equal(lib.bodyOnly(pasted),ar+'\n\n#Workmant');
 assert.equal(lib.makeCaption(pasted+'\n'+lib.STORES[0]),lib.makeCaption(ar+'\n\n#Workmant'));
 assert.throws(()=>lib.checkCaption(v.Hebrew.text,'Arabic'));
 const t=instance({result:'pending'}),p=t.api.newPlan(['HE01','AR02','AR41','AR02'],2);
 await runQueue(t,p);
 assert.equal(t.stats().clicks,2);assert.equal(t.stats().id,1);
 assert.equal(t.api.readPlan().tasks.filter(r=>!r.done)[0].code,'HE01');
 const p2=t.api.readPlan();
 await runQueue(t,p2);
 assert.equal(t.stats().clicks,3);assert.deepEqual(t.stats().media,['arabic.png','arabic.png','hebrew.png']);
 assert.deepEqual(t.stats().recordedInputs,[v.Arabic.text,v.Arabic.text,v.Hebrew.text]);
 assert.equal(t.history().length,3);
 await runQueue(t,t.api.readPlan());assert.equal(t.stats().clicks,3);
 const repeated=t.api.newPlan(['AR02','HE01']);
 await runQueue(t,repeated);assert.equal(t.stats().clicks,3);
 assert.equal(repeated.tasks.every(r=>r.state==='skip'),true);
 const all=lib.visibleGroups('','','').filter(g=>g.allowed).map(g=>g.code);
 const smoke=instance({result:'live'});const allPlan=smoke.api.newPlan(all);
 await runQueue(smoke,allPlan);
 assert.equal(smoke.stats().clicks,46);assert.equal(smoke.stats().id,1);
 assert.equal(smoke.history().filter(r=>r.file==='hebrew.png').length,5);
 assert.equal(smoke.history().every(r=>r.link.startsWith(lib.destination(r.code).url)),true);
 const testOnly=instance();await runQueue(testOnly,testOnly.api.newPlan(all,0,true),{});
 assert.equal(testOnly.stats().writeCount,46);assert.equal(testOnly.stats().clicks+testOnly.stats().uploads,0);
 assert.equal(testOnly.history().length,0);
 console.log('OK · 46 simulated destinations, bilingual routing, one tab, setup, pause and continuation');
 const manifest=JSON.parse(fs.readFileSync(path.join(folder,'manifest.json'),'utf8'));
 const matched=manifest.content_scripts[0].matches;
 assert.equal(matched.length,92);
 for(const code of all){
   const u=lib.destination(code).url;
   assert.ok(matched.includes(u+'*')&&matched.includes(u.slice(0,-1)));
 }
 assert.ok(!matched.some(m=>m.includes('khhadeed')));
 assert.equal(lib.atDestination(lib.destination('AR01').url+'about/').code,'AR01');
 assert.ok(!lib.atDestination(lib.destination('AR01').url+'posts/442/'));
 const opts={limitOn:'AR02',result:'live'},limited=instance(opts);
 await runQueue(limited,limited.api.newPlan(['AR01','AR02','HE02']));
 assert.equal(limited.stats().clicks,1);
 assert.equal(limited.api.readPlan().tasks.filter(r=>!r.done).length,2);
 opts.limitOn='';await runQueue(limited,limited.api.readPlan());
 assert.equal(limited.stats().clicks,3);
 const late=instance({afterLimit:'AR02',result:'live'});
 await runQueue(late,late.api.newPlan(['AR02','HE02']));
 assert.equal(late.stats().clicks,1);assert.equal(late.history()[0].state,'inspect');
 const recovery=late.api.readPlan();
 assert.equal(recovery.tasks.filter(r=>!r.done).length,1);
 await runQueue(late,recovery);assert.equal(late.stats().clicks,2);
 const suspended=instance({result:'throw'});const plan=suspended.api.newPlan(['AR02','AR03']);
 suspended.api.savePlan(plan);const before=suspended.data.get('workmant.queue.2');
 await runQueue(suspended,plan);
 suspended.data.set('workmant.queue.2',before);
 assert.equal(suspended.api.readPlan().tasks[0].done,true);
 assert.equal(suspended.api.readPlan().tasks[1].done,false);
 await runQueue(suspended,suspended.api.readPlan());assert.equal(suspended.stats().clicks,2);
 const banned=instance({banOn:'AR02',result:'live'});
 await runQueue(banned,banned.api.newPlan(['AR02','HE02']));
 assert.equal(banned.stats().clicks,1);assert.equal(banned.history().at(-1).state,'skip');
 const old=instance({result:'live'});
 old.data.set('workmant.ar01.history.1',JSON.stringify([{id:'pilot',state:'inspect',key:'old',at:'2026-12-12T17:15:43Z',snippet:'👷 '+lib.pilotText}]));
 old.api.importPilot();old.api.importPilot();assert.equal(old.history().length,1);
 assert.equal(old.history()[0].state,'pending');assert.equal(old.history()[0].key,'old');assert.equal(old.history()[0].link,lib.pilotLink);
 await runQueue(old,old.api.newPlan(['AR01','AR02']),{Arabic:version('👷 '+lib.pilotText+' اتبع الخطوات','poster.png')});
 assert.equal(old.stats().clicks,1);assert.equal(old.history()[0].code,'AR02');
 console.log('OK · policy skip, platform warnings, crash recovery, pilot carryover and duplicate blocking');
 console.log('PASS');
})().catch(e=>{console.error(e);process.exitCode=1});
