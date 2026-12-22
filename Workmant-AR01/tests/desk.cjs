'use strict';
// Local dashboard smoke test. No network, browser profile or real Facebook actions.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {instance,shared,code,lib}=require('./check.cjs');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const sources=Array.from(html.matchAll(/<script defer src="([^"]+)\.js"/g),m=>code(m[1])).join('\n');
class Element{
 constructor(tag){
   this.tag=tag;this.children=[];this.dataset={};this.attrs={};this.hidden=false;
   this.value='';this.textContent='';this.disabled=false;this.classList={add(){},remove(){}};
 }
 append(...items){
   for(const item of items){
     if(item.parentElement)item.parentElement.children=item.parentElement.children.filter(e=>e!==item);
     item.parentElement=this;this.children.push(item);
   }
 }
 replaceChildren(...items){this.children=items}
 setAttribute(k,v){this.attrs[k]=v}
 removeAttribute(k){delete this.attrs[k]}
 querySelectorAll(selector){return this.children.filter(c=>c.tag===selector)}
 querySelector(){return new Element('input')}
 focus(){}
 scrollIntoView(){}
 showModal(){this.open=true}
 close(){this.open=false}
 click(){return this.onclick?.()}
 remove(){}
}
function disk(){
 const cache=new Map();
 return {cache,open:()=>{
   const request={result:{close(){},transaction(){
     const tx={objectStore(){const respond=result=>{queueMicrotask(()=>tx.oncomplete());return {result}};
       return {get:k=>respond(cache.get(k)),put:(v,k)=>{cache.set(k,v);return respond(k)},delete:k=>{cache.delete(k);return respond()}}}};
     return tx;
   }}};
   queueMicrotask(()=>request.onsuccess());return request;
 }};
}
async function openDesk(fb,db,overrides={}){
 const ui={};
 for(const m of html.matchAll(/<([a-z0-9]+)[^>]* id="([^"]+)"[^>]*>/g)){
   assert.ok(!ui[m[2]]);ui[m[2]]=new Element(m[1]);ui[m[2]].hidden=m[0].includes(' hidden');
   ui[m[2]].disabled=m[0].includes(' disabled');
   if(m[1]==='input')ui[m[2]].checked=m[0].includes(' checked');
 }
 for(const [id,attr,list] of [['versions','version',['Arabic','Hebrew']],['filters','lang',['','Arabic','Hebrew']]]){
   for(const l of list){const b=new Element('button');b.dataset[attr]=l;ui[id].append(b)}
 }
 ui.interval.value='0';
 const document={getElementById:id=>{assert.ok(ui[id],id+' missing');return ui[id]},createElement:t=>new Element(t),body:new Element('body')};
 const env={...shared,document,navigator:{locks:{request:(key,opts,fn)=>fn({})}},window:{addEventListener(){}},location:{protocol:'chrome-extension:'},
   chrome:fb.chrome,localStorage:fb.localStorage,indexedDB:db,Blob,confirm:()=>true,Image:class{async decode(){this.naturalHeight=this.naturalWidth=30}},...overrides};
 const ctx=vm.createContext(env);
 const run=s=>vm.runInContext(s,ctx);
 await run(sources);
 return {ui,run};
}
async function content(desk,txt,name){
 desk.ui.caption.value=txt;desk.ui.caption.oninput();
 await desk.run("chooseImage(new File([new Uint8Array([33,77,89])],"+JSON.stringify(name)+",{type:'image/png'}))");
}
function choose(desk,code){
 desk.ui.search.value=code;desk.ui.search.oninput();
 assert.equal(desk.ui.directory.children.length,1);
 desk.ui.select.click();
}
module.exports={openDesk,choose,content,disk};
if(require.main===module)(async()=>{
 const options={result:'banner'},fb=instance(options),db=disk();
 let d=await openDesk(fb,db);
 assert.equal(d.ui.quantity.textContent,'0 selected');assert.ok(d.ui.publish.disabled);
 assert.equal(d.ui.directory.children.length,47);
 d.ui.filters.children[1].click();d.ui.select.click();
 assert.equal(d.ui.quantity.textContent,'41 selected');
 d.ui.clear.click();d.ui.filters.children[0].click();
 choose(d,'AR42');assert.equal(d.ui.quantity.textContent,'0 selected');
 choose(d,'AR02');choose(d,'HE03');
 assert.equal(d.ui.quantity.textContent,'2 selected');
 assert.equal(d.ui.check.disabled,false);
 await d.ui.check.click();
 assert.equal(fb.stats().clicks+fb.stats().uploads,0);
 assert.equal(d.ui.summary.textContent,'2 setup passed');
 d.ui.versions.children[0].click();await content(d,'مشاريعك','a.png');
 assert.ok(d.ui.publish.disabled);
 d.ui.versions.children[1].click();await content(d,'הפרויקטים שלך','h.png');
 assert.equal(d.ui.publish.disabled,false);
 assert.ok(d.ui.preview.textContent.includes(lib.STORES[1]));
 d.ui.interval.value='1';
 await d.ui.publish.click();
 assert.equal(fb.stats().clicks,1);assert.ok(d.ui.caption.disabled);assert.equal(d.ui.resume.hidden,false);
 assert.equal(db.cache.size,1);assert.equal(d.ui.remaining.children.length,1);
 const reopened=await openDesk(fb,db);
 assert.equal(fb.stats().clicks,1);
 assert.equal(reopened.ui.caption.value,'הפרויקטים שלך');
 assert.equal(reopened.ui.caption.disabled,true);
 await reopened.ui.resume.click();
 assert.equal(fb.stats().clicks,2);assert.equal(db.cache.size,0);
 assert.equal(reopened.ui.remaining.children.length,0);
 assert.equal(reopened.ui.quantity.textContent,'0 selected');
 assert.deepEqual(fb.stats().media,['a.png','h.png']);
 console.log('OK · dashboard selection, Check setup, photo validation, pause, reload and resume');
 options.result='throw';
 const lost=await openDesk(fb,db);
 choose(lost,'AR03');choose(lost,'AR04');choose(lost,'AR05');
 await content(lost,'تجربة حفظ قائمة المجموعات','a2.png');
 await lost.ui.publish.click();
 assert.equal(fb.stats().clicks,3);assert.ok(lost.ui.state.textContent.includes('AR03'));
 const locked=await openDesk(fb,db);
 assert.equal(locked.ui.remaining.children.length,2);
 await locked.ui.ignore.click();
 assert.equal(locked.ui.remaining.children.length,1);
 options.result='live';await locked.ui.resume.click();
 assert.equal(fb.stats().clicks,4);
 assert.equal(fb.history()[0].code,'AR05');
 assert.equal(fb.history().filter(r=>r.code==='AR03').length,1);
 assert.equal(fb.history().find(r=>r.code==='AR04').state,'skip');
 const ending=await openDesk(fb,db);choose(ending,'AR06');choose(ending,'AR07');choose(ending,'AR08');
 await content(ending,'اجعل عملك أبسط','a3.png');
 ending.ui.interval.value='1';await ending.ui.publish.click();await ending.ui.end.click();
 assert.equal(fb.stats().clicks,5);assert.equal(db.cache.size,0);assert.equal(ending.ui.resume.hidden,true);
 assert.equal(ending.ui.finished.children.length,3);
 assert.equal(fb.history().filter(r=>['AR07','AR08'].includes(r.code)&&r.state==='skip').length,2);
 console.log('OK · interrupted click, group removal, continuation and end-run cleanup');
 const oldLog=fb.history();
 const first=oldLog.find(r=>r.code==='AR03');
 const index=oldLog.findIndex(r=>r.id===first.id);
 const update=ending.ui.list.children[index].children.at(-1).children.at(-1);
 update.click();ending.ui.reason.value='Confirmed pending in Manage posts';ending.ui.outcome.value='pending';
 ending.ui.url.value=lib.destination('AR04').url+'pending_posts/100/';
 await ending.ui.resolveForm.onsubmit({preventDefault(){}});
 assert.equal(fb.history()[index].state,'inspect');
 ending.ui.url.value=lib.destination('AR03').url+'pending_posts/100/';
 await ending.ui.resolveForm.onsubmit({preventDefault(){}});
 assert.equal(fb.history()[index].state,'pending');
 const second=await openDesk(fb,db);choose(second,'AR03');await content(second,'تجربة حفظ قائمة المجموعات','a2.png');
 await second.ui.publish.click();
 assert.equal(fb.stats().clicks,5);
 assert.ok(fb.history()[0].locked);
 console.log('OK · verified result, cross-group URL rejection and pending protection');
 const other=instance({otherTab:true}),storage=disk(),he=await openDesk(other,storage);
 he.ui.filters.children[2].click();he.ui.select.click();
 assert.equal(he.ui.quantity.textContent,'5 selected');
 await content(he,'בדיקת תור של חמש קבוצות','heb.png');
 assert.equal(he.ui.continueUnconfirmed.checked,true);
 he.ui.interval.value='1';
 await he.ui.publish.click();
 assert.equal(other.stats().clicks,1);
 assert.equal(he.ui.resume.hidden,false);
 assert.equal(he.ui.interval.disabled,false);
 assert.equal(he.ui.queueOptions.parentElement,he.ui.savedOptions);
 // Reopen an actual v2.0-style saved queue with older click records and
 // no saved checkbox field. Do not start anything until Continue.
 const v2Plan=JSON.parse(other.data.get('workmant.queue.2'));
 delete v2Plan.continueUnconfirmed;
 other.data.set('workmant.queue.2',JSON.stringify(v2Plan));
 const restored=await openDesk(other,storage);
 assert.equal(other.stats().clicks,1);
 assert.equal(restored.ui.interval.value,'1');
 assert.equal(restored.ui.continueUnconfirmed.checked,true);
 assert.equal(restored.ui.interval.disabled,false);
 restored.ui.interval.value='0';
 await restored.ui.resume.click();
 assert.equal(other.stats().clicks,5);
 assert.equal(other.stats().tabActions.filter(a=>a.active).length,0);
 assert.equal(restored.ui.resume.hidden,true);
 assert.match(restored.ui.state.textContent,/Run finished.*HE01, HE02, HE03, HE04, HE05/);
 assert.equal(restored.ui.summary.textContent,'5 need review');
 assert.equal(restored.ui.queueOptions.parentElement,restored.ui.newOptions);
 assert.equal(storage.cache.size,0);
 assert.equal(other.history().filter(r=>r.code==='HE01').length,1);
 const manual=instance(),review=await openDesk(manual,disk());
 review.ui.filters.children[2].click();review.ui.select.click();
 await content(review,'אפשרות לעצור לבדיקת התוצאות','review.png');
 review.ui.continueUnconfirmed.checked=false;
 await review.ui.publish.click();
 assert.equal(manual.stats().clicks,1);
 assert.equal(manual.api.readPlan().continueUnconfirmed,false);
 assert.equal(review.ui.resume.hidden,false);
 review.ui.continueUnconfirmed.checked=true;
 await review.ui.resume.click();
 assert.equal(manual.stats().clicks,5);
 assert.equal(manual.stats().tabActions.filter(a=>a.id===9000&&a.active).length,2);
 console.log('OK · v2.0 saved queue, changed interval, toggle, no automatic restart or tab switches away from other work');
 console.log('PASS');
})().catch(e=>{console.error(e);process.exitCode=1});
