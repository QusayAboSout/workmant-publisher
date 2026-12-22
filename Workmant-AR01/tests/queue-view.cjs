'use strict';
// Recreate the v2.1.0 interruption in the screenshots using the existing
// test dashboard, browser, queue storage and a simulated Facebook tab.
const assert=require('node:assert/strict');
const {instance,lib}=require('./check.cjs');
const {openDesk,disk}=require('./desk.cjs');
const codes=['AR02','AR03','AR04','AR05','AR06','AR07','AR08','AR09'];
const at='2026-12-17T07:27:47.000Z';
const oldNote='Could not check all earlier pending posts. Review the pending queue before retrying.';
async function oldQueue(options){
  const fb=instance({result:'live',...options}),db=disk();
  const p=fb.api.newPlan(codes);
  p.created=at;
  p.message='AR03 · '+oldNote;
  const rows=[
    {id:'previous-check',batch:p.id,code:'AR03',at,state:'skip',retry:true,note:oldNote},
    {id:'earlier-click',batch:p.id,code:'AR02',at,state:'inspect',note:'One click. Check pending and published posts.'}
  ];
  fb.data.set('workmant.ar01.history.1',JSON.stringify(rows));
  fb.api.savePlan(p);
  const raw='مشاريعك في مكان واحد';
  db.cache.set('current',{id:p.id,versions:{Arabic:{raw,text:lib.makeCaption(raw),file:new File(['image'],'saved.png',{type:'image/png'})}}});
  const d=await openDesk(fb,db);
  assert.equal(d.ui.queuePage.hidden,false);
  assert.equal(d.ui.composePage.hidden,true);
  assert.equal(d.ui.phase.textContent,'Paused');
  assert.match(d.ui.state.textContent,/AR03/);assert.doesNotMatch(d.ui.state.textContent,/AR02/);
  assert.equal(d.ui.total.textContent,'1 of 8 processed');
  assert.equal(d.ui.navCount.textContent,'7');
  assert.equal(d.ui.ignore.textContent,'Skip AR03');
  assert.equal(fb.stats().clicks+fb.stats().uploads,0);
  return {d,db,fb};
}
(async()=>{
  for(const [settings,reason] of [[{plainReview:'AR03'},'groupReview'],[{partialOn:'AR03'},'pendingList']]){
    const {d,db,fb}=await oldQueue(settings),ui=d.ui;
    ui.goCompose.click();assert.equal(ui.caption.disabled,true);
    assert.equal(ui.caption.value,'مشاريعك في مكان واحد');
    ui.returnQueue.click();
    ui.byReview.click();assert.equal(ui.finished.children.length,1);
    assert.equal(ui.remaining.children.length,0);
    ui.byWait.click();assert.equal(ui.remaining.children.length,7);assert.equal(ui.finished.children.length,0);
    ui.byAll.click();assert.equal(fb.stats().clicks,0);
    await ui.resume.click();
    assert.equal(fb.stats().clicks,6);assert.equal(fb.stats().uploads,6);
    assert.equal(fb.stats().routes.includes('AR02'),false);
    const tasks=fb.api.readPlan().tasks;
    assert.equal(tasks[0].state,'inspect');assert.equal(tasks[1].hold,reason);
    assert.equal(tasks[1].state,'skip');assert.ok(tasks.every(t=>t.done));
    assert.deepEqual(Array.from(tasks.slice(2),t=>t.state),Array(6).fill('live'));
    assert.equal(ui.phase.textContent,'Finished');assert.equal(ui.total.textContent,'8 of 8 processed');
    assert.equal(db.cache.has('current'),false);
    ui.bySkip.click();assert.equal(ui.finished.children.length,1);
    ui.bySent.click();assert.equal(ui.finished.children.length,6);
    ui.byReview.click();assert.equal(ui.finished.children.length,1);
    ui.finished.children[0].children[2].children[1].click();
    assert.match(ui.editGroup.textContent,/AR02/);
    ui.outcome.value='pending';ui.reason.value='Verified pending on Facebook';
    ui.url.value=lib.destination('AR02').url+'pending_posts/981/';
    await ui.resolveForm.onsubmit({preventDefault(){}});
    assert.equal(ui.queueEmptyFilter.hidden,false);
    assert.equal(fb.api.readPlan().tasks[0].state,'pending');
    ui.goLog.click();ui.logSearch.value='AR03';ui.logSearch.oninput();
    assert.equal(ui.list.children.length,2); // previous interruption and current hold
    ui.logFilter.value='pending';ui.logFilter.onchange();assert.equal(ui.emptyLog.hidden,false);
    ui.logSearch.value='AR02';ui.logSearch.oninput();assert.equal(ui.list.children.length,1);
    const reloaded=await openDesk(fb,db);
    reloaded.ui.goQueue.click();reloaded.ui.bySkip.click();
    assert.equal(reloaded.ui.finished.children.length,1);
    assert.equal(reloaded.ui.resume.hidden,true);
    assert.equal(fb.stats().clicks,6);
    console.log('OK · v2.1 queue, '+reason+', six later groups, filters, review and reload');
  }
  const {d,fb}=await oldQueue({});
  await d.ui.ignore.click();
  assert.equal(fb.stats().clicks,0);
  assert.equal(d.ui.ignore.textContent,'Skip AR04');
  await d.ui.resume.click();
  assert.equal(fb.stats().routes.includes('AR03'),false);assert.equal(fb.stats().clicks,6);
  console.log('OK · manual Skip then Continue and no repeat AR02 click');
  console.log('PASS');
})().catch(error=>{console.error(error);process.exitCode=1});
