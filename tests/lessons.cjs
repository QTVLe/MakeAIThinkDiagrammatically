'use strict';
const {startBrowser,delay}=require('./browser.cjs'),assert=require('node:assert/strict');
(async()=>{
  const b=await startBrowser(),{click,world,drag,evaluate:ev,waitFor,screenshot,key}=b;
  try{
    await click('#learnShortcut');await click('[data-act=startLesson][data-id=naturality]');
    await waitFor('lessonStage()?.step===1');await delay(220);await screenshot('learn-first');
    const p=await b.at('[data-key=wa] .hit');await drag(p,{x:p.x-48,y:p.y});
    await waitFor('lessonStage()?.step===2');
    await drag(world(-201,-184),world(198,-55));await waitFor('lessonStage()?.step===3');
    await screenshot('learn-pair');
    const {x,y}=await ev("s.doc.geometry.nodes.beta");
    const a=await b.at('[data-key=F]'),g=await b.at('[data-key=G]'),cross=await world(x,y);
    await drag(a,{x:cross.x+(a.x-g.x)/2,y:cross.y});
    await waitFor('lessonStage()?.done&&!Motion.active');await screenshot('learn-solved');
    assert.equal(await ev('s.events.at(-1).kind'),'verified');
    await click('[data-act=lessonReplay]');await waitFor('playing?.running');
    await waitFor('playing?.index===1 && !playing?.running');
    await key('Escape');await click('#learnShortcut');await click('[data-act=startLesson][data-id=double]');
    await waitFor('lessonStage()?.step===1');await delay(220);
    assert.equal(await ev('Rules.find(s.doc).length'),0);
    await click('[data-key=beta]');await click('[data-key=beta]');await waitFor('lessonStage()?.step===2');
    assert.equal(await ev('s.events.at(-1).kind'),'construction');
    await drag('[data-key=top]','[data-key=beta]');await waitFor('lessonStage()?.done&&!Motion.active');
    assert.equal(await ev('s.events.at(-1).kind'),'verified');
    assert.equal(await ev("s.doc.math.nodes.some(n=>n.kind==='braid')"),false);
    await click('[data-act=finishLesson]');await waitFor('!drawer');
    await click('#learnShortcut');await click('[data-act=startLesson][data-id=workshop]');
    await waitFor('drawer==="theory"&&isWorkshop(s.doc)');
    assert.deepEqual(b.errors,[]);
    console.log('PASS Hands-on naturality lesson by real mouse gestures, single-step replay, positive-pair flip vs checked cancellation, and guided equation entry');
  }catch(e){
    console.error(e.message,e.stack?.split('\n').slice(-3),b.errors,await ev("({step:lessonStage(),selected,rev:s.revision,drawer,issue:report.issues,msg:$('#message').textContent})"));
    await screenshot('lesson-failure');process.exitCode=1;
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
