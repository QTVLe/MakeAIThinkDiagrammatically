'use strict';
const assert=require('node:assert/strict');
const {startBrowser,delay}=require('./browser.cjs'),K=require('../kernel.js');
(async()=>{
  const b=await startBrowser(process.argv[2],1194,834);
  const {send,evaluate:ev,at,world,waitFor,screenshot}=b;
  const touch=(type,p)=>send('Input.dispatchTouchEvent',{type,touchPoints:p?[{...p,id:1}]:[]});
  const pos=target=>typeof target==='string'?at(target):target;
  async function tap(target){
    await touch('touchStart',await pos(target));await delay(55);
    await touch('touchEnd');await delay(130);
  }
  const sel=id=>'#drawing [data-key="'+id+'"] rect.box';
  const undoButton='#tools [data-act=undo]',redoButton='#tools [data-act=redo]';
  const settled=revision=>waitFor('s.revision==='+revision+'&&!Motion.active');
  const history=async(button=undoButton)=>{
    const initial=await ev('s.revision');
    await tap(button);await settled(initial+1);
  };
  const drag=async(id,to,idx,abort=false)=>{
    const p=await at(sel(id)),q=await world(...to),initial=await ev('s.revision');
    await touch('touchStart',p);
    let mid=false;
    for(let i=1;i<=24;i++){
      await touch('touchMove',{x:p.x+(q.x-p.x)*i/24,y:p.y+(q.y-p.y)*i/24});
      const t=await ev('gesture?.flow?.t');
      if(t>.1&&t<.9)mid=true;
    }
    assert.ok(mid);assert.equal(await ev('gesture?.rewrite?.id'),'slide:down:beta:'+idx);
    assert.equal(await ev('s.revision'),initial);
    await touch(abort?'touchCancel':'touchEnd');await delay(120);
    await waitFor('!Motion.active');
    if(abort)return assert.equal(await ev('s.revision'),initial);
    const e=await ev('s.events.at(-1)');
    assert.ok(K.check(e.proof).valid);assert.equal(e.kind,'verified');assert.equal(e.rewrite,'slide:down:beta:'+idx);
    assert.equal(await ev('s.revision'),initial+1);
    assert.deepEqual(await ev('report.issues'),[]);
  };
  async function device(width,height){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
    await delay(180);
  }
  try{
    await device(1194,834);
    await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});await delay(180);
    const orig=await ev('s.doc');
    await drag('F',[124,165],0,true);assert.deepEqual(await ev('s.doc'),orig);
    await drag('F',[124,166],0);const first=await ev('s.doc');
    await drag('G',[-124,166],1);const both=await ev('s.doc.math');
    // A fast tap after the downward swipe must work even without a synthesized click.
    await history();assert.deepEqual(await ev('s.doc'),first);
    await history();assert.deepEqual(await ev('s.doc'),orig);
    console.log('PASS Landscape touch cancellation, f then g with two certificates, two toolbar Undo taps.');
    await history(redoButton);await history(redoButton);
    const u=await at(undoButton),r=await ev('s.revision');
    await touch('touchStart',u);await touch('touchCancel');
    await touch('touchStart',u);await touch('touchMove',{x:u.x+56,y:u.y});await touch('touchMove',u);await touch('touchEnd');
    await touch('touchStart',u);
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...u,id:1},{x:u.x-45,y:u.y,id:2}]});
    await touch('touchEnd');await delay(340);
    assert.equal(await ev('s.revision'),r);
    assert.deepEqual(await ev('s.doc.math'),both);
    // A new edit while touching the button must not be consumed by a late release.
    await touch('touchStart',u);await b.key('z',2);await touch('touchEnd');
    await settled(r+1);assert.deepEqual(await ev('s.doc'),first);
    await history();assert.deepEqual(await ev('s.doc'),orig);
    console.log('PASS Two Redos. Cancel, drag away and back, two fingers and a stale release cannot undo another step.');
    await device(834,1194);await delay(250);
    await tap(await world(-215,-30));await tap(sel('F'));await tap('[data-act=additive]');await tap(sel('G'));
    assert.deepEqual((await ev('selected')).sort(),['F','G']);
    await tap('[data-act=additive]');await drag('G',[-124,127],'01');
    assert.deepEqual(await ev('s.doc.math'),both);await history();assert.deepEqual(await ev('s.doc'),orig);
    assert.deepEqual(b.errors,[]);
    console.log('PASS Portrait additive selection and finger pull on g. Identical ordered graph, one certificate and one Undo.');
  }catch(e){
    console.error(e.message.slice(0,285),e.stack?.split('\n').slice(-3),
      await ev('({selected,tool,holding:gesture?.kind,flow:gesture?.flow?.t,ready:gesture?.rewrite?.id,message:$("#message").textContent,rev:s.revision})'));
    await screenshot('touch-slide-error');process.exitCode=1;
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1;});
