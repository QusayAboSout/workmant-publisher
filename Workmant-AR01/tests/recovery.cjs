'use strict';
// No network. Recreate the stalled 7/24 setup and interrupted real runs
// using the fake tabs, clock, IndexedDB and Facebook DOM from the other tests.
const assert=require('node:assert/strict');
const {instance,lib}=require('./check.cjs');
const {openDesk,disk,content,choose}=require('./desk.cjs');
const txt='إدارة حسابات المشاريع والمقاولين';
const folders=['03-Jordan','04-Qatar','05-Kuwait','06-Oman','07-Palestine','08-Morocco','09-Bahrain','10-Algeria'];
const pack=folders.flatMap(name=>['txt','png'].map(ext=>({
   path:'Posts/'+name+'/post.'+ext,file:new File([txt+name],name+'.'+ext)
})));
async function load(fb,db,options={}){
 const d=await openDesk(fb,db,{pack,...options});
 await d.run('importCountries(pack)');assert.equal(d.ui.countryDialog.open,true,d.ui.note.textContent);
 return d;
}
const noPost=f=>{
 for(const key of ['clicks','uploads','scheduled','fills'])assert.equal(f.stats()[key],0,key);
};
const restore=(d,csv)=>d.ui.checkFile.onchange({target:{files:[new File([csv],'Workmant-check-test.csv')]}});
const countRoutes=(fb,code)=>fb.stats().routes.filter(c=>c===code).length;

(async()=>{
 let oldCSV;
 for(const skip of [true,false]){
  const options={unverifiedOn:'AR24'},fb=instance(options),db=disk(),d=await load(fb,db);
  d.ui.useCountries.click();assert.equal(d.ui.quantity.textContent,'24 selected');
  await d.ui.check.click();noPost(fb);
  assert.equal(d.ui.total.textContent,'7 of 24 processed');
  assert.equal(d.ui.resetPost.hidden,false);assert.equal(d.ui.resume.hidden,false);
  assert.match(d.ui.note.textContent,/Workment Page/);
  const log=fb.history(),a=countRoutes(fb,'AR17'),b=countRoutes(fb,'AR24');
  const resumed=await openDesk(fb,db);noPost(fb);
  assert.equal(resumed.ui.queuePage.hidden,false);
  assert.equal(resumed.ui.countryChoice.value,'Jordan|Arabic');
  assert.equal(resumed.ui.caption.value,txt+'03-Jordan');
  assert.equal(resumed.ui.resume.textContent,'Continue check · AR24');
  assert.equal(resumed.ui.ignore.textContent,'Skip AR24 & continue');
  assert.equal(resumed.ui.publish.disabled,true);
  oldCSV=resumed.run('rowCSV(plan.tasks.map(t=>({...t,at:plan.created,batch:plan.id})))');
  if(skip)await resumed.ui.ignore.click();
  else{options.unverifiedOn='';await resumed.ui.resume.click()}
  assert.equal(resumed.ui.total.textContent,'24 of 24 processed',resumed.ui.note.textContent);
  assert.equal(countRoutes(fb,'AR17'),a);assert.equal(countRoutes(fb,'AR24'),skip?b:b+2);
  assert.equal(countRoutes(fb,'AR25'),2);
  assert.equal(resumed.ui.quantity.textContent,(skip?'23':'24')+' selected');
  assert.equal(resumed.run("chosen.has('AR24')"),!skip);
  assert.equal(resumed.ui.resume.hidden,true);
  assert.equal(db.cache.size,0);assert.equal(fb.api.readPlan(),null);
  assert.deepEqual(fb.history(),log);noPost(fb);
  console.log('OK · 7/24, reload drafts, '+(skip?'skip AR24 and continue at AR25':'continue from AR24')+', no setup submissions');
 }
 {
  const fb=instance({}),db=disk(),d=await load(fb,db);d.ui.useCountries.click();
  for(const bad of [oldCSV.replace('Setup passed','Live'),oldCSV.replace('AR18','AR17'),oldCSV.replaceAll('Setup passed','Remaining'),oldCSV.replace('www.facebook.com','invalid.test'),'a,b,c']){
    await restore(d,bad);assert.equal(fb.api.readPlan(),null);assert.ok(d.ui.publish.disabled===false);
  }
  await restore(d,oldCSV);
  assert.equal(d.ui.total.textContent,'7 of 24 processed',d.ui.note.textContent);
  assert.equal(d.ui.resume.textContent,'Continue check · AR24');
  assert.equal(fb.stats().routes.length,0);
  const reload=await openDesk(fb,db);
  await reload.ui.resume.click();assert.equal(fb.stats().routes[0],'AR24');
  assert.equal(reload.ui.summary.textContent,'24 setup passed');
  noPost(fb);
  console.log('OK · restore setup-only CSV and reject changed groups, malformed rows and publishing logs');
 }
 {
  const fb=instance({result:'live'}),db=disk(),d=await load(fb,db);
  const row=k=>d.run('proposed.rows.find(r=>r.key==='+JSON.stringify(k)+')');
  const q=row('Qatar|Arabic'),he=row('Israel|Hebrew');
  assert.equal(he.groupInputs.size,5);assert.equal(he.tick.checked,false);
  q.toggle.click();assert.equal(q.panel.hidden,false);assert.equal(q.groupInputs.size,5);
  const ar=q.groupInputs.get('AR24');ar.checked=false;ar.onchange();
  assert.equal(q.count.textContent,'4 / 5');assert.ok(q.tick.indeterminate);
  he.toggle.click();const ht=he.groupInputs.get('HE03');ht.checked=true;ht.onchange();
  assert.equal(d.ui.useCountries.textContent,'Use 24 groups');
  assert.equal(q.panel.hidden,false);
  d.ui.noCountries.click();q.tick.checked=true;q.tick.onchange();
  ar.checked=false;ar.onchange();ht.checked=true;ht.onchange();
  d.ui.useCountries.click();assert.equal(d.ui.quantity.textContent,'5 selected');
  assert.equal(d.ui.publish.disabled,true);
  assert.equal(d.ui.countryChoice.value,'Israel|Hebrew');assert.equal(d.ui.caption.value,'');
  assert.equal(d.ui.filters.children[2].textContent,'Hebrew 5');
  d.ui.market.value='Qatar';d.ui.market.onchange();assert.equal(d.ui.countryChoice.value,'Qatar|Arabic');
  d.ui.filters.children[2].click();assert.equal(d.ui.directory.children.length,5);
  assert.equal(d.ui.countryChoice.value,'Israel|Hebrew');
  await content(d,txt,'bad.png');assert.equal(d.ui.publish.disabled,true);
  await content(d,'פרויקטים ותשלומים באתר הבנייה','heb.png');
  assert.equal(d.ui.publish.disabled,false);
  d.ui.editMatches.click();d.ui.noCountries.click();d.ui.cancelCountries.click();
  assert.equal(d.ui.quantity.textContent,'5 selected');assert.equal(d.ui.resetPost.disabled,false);
  d.ui.editMatches.click();assert.equal(row('Qatar|Arabic').count.textContent,'4 / 5');
  d.ui.useCountries.click();assert.equal(d.ui.caption.value,'פרויקטים ותשלומים באתר הבנייה');
  d.ui.interval.value='1';await d.ui.publish.click();
  const again=await openDesk(fb,db);again.ui.interval.value='0';await again.ui.resume.click();
  assert.deepEqual(fb.stats().media,['04-Qatar.png','04-Qatar.png','04-Qatar.png','04-Qatar.png','heb.png']);
  assert.equal(countRoutes(fb,'AR24'),0);assert.ok(fb.stats().recordedInputs.at(-1).startsWith('פרויקטים'));
  assert.deepEqual(fb.history().filter(r=>r.batch).map(r=>r.code).sort(),['AR22','AR23','AR25','AR26','HE03']);
  console.log('OK · edit individual groups inside import, mixed Hebrew/Arabic, no Arabic fallback and exact resume');
 }
 {
  let ok=false;const fb=instance({unverifiedOn:'AR24'}),db=disk(),d=await load(fb,db,{confirm:()=>ok});
  d.ui.useCountries.click();await d.ui.check.click();
  await d.ui.resetPost.click();assert.equal(d.ui.total.textContent,'7 of 24 processed');
  ok=true;await d.ui.end.click();
  assert.equal(d.ui.composePage.hidden,false);assert.equal(d.ui.caption.value,txt+'03-Jordan');
  assert.equal(fb.api.readPlan(),null);assert.equal(d.ui.quantity.textContent,'24 selected');
  await d.ui.check.click();await d.ui.resetPost.click();
  assert.equal(db.cache.size,0);assert.equal(d.ui.quantity.textContent,'0 selected');
  assert.equal(d.ui.caption.value,'');assert.ok(d.ui.photo.hidden);assert.equal(d.ui.directory.children.length,47);
  assert.equal(fb.history().length,1);assert.equal(fb.api.readPlan(),null);noPost(fb);
  console.log('OK · reset confirmation, End check preserves the drafts, reset clears only the working state');
 }
 {
  const fb=instance({result:'live'}),db=disk(),d=await openDesk(fb,db);
  d.run("editDirectory(['AR03'],true)");
  choose(d,'AR21');choose(d,'AR22');await content(d,txt,'post.png');
  d.ui.interval.value='1';await d.ui.publish.click();
  assert.equal(fb.history()[0].state,'live');const earlier=fb.history()[0];
  await d.ui.resetPost.click();assert.equal(fb.api.readPlan(),null);assert.equal(db.cache.size,0);
  assert.deepEqual(fb.history().find(r=>r.id===earlier.id),earlier);
  assert.equal(fb.history()[0].code,'AR22');assert.equal(fb.history()[0].state,'skip');
  const next=await openDesk(fb,db);assert.equal(next.run("groupRemoved('AR03')"),true);
  choose(next,'AR21');await content(next,txt,'post.png');await next.ui.publish.click();
  assert.equal(fb.stats().clicks,1);assert.equal(fb.history()[0].locked,true);
  console.log('OK · reset a real paused queue, keep directory changes, history and duplicate protection');
 }
 for(const options of [{nestedWriter:true},{nestedWriter:true,wrongPage:true},{noWriter:'AR24'}]){
  const fb=instance(options),db=disk(),d=await openDesk(fb,db);
  choose(d,'AR24');await d.ui.check.click();noPost(fb);
  if(options.wrongPage||options.noWriter){
   assert.equal(d.ui.resume.hidden,false);
   assert.match(d.ui.note.textContent,options.wrongPage?/Workment Page/:/posting box/);
  }else assert.equal(d.ui.summary.textContent,'1 setup passed');
 }
 console.log('OK · alternate composer layout verified, missing control and wrong Page remain blocked');
})().catch(error=>{console.error(error);process.exitCode=1});
