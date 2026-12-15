'use strict';
const {startBrowser,delay}=require('./browser.cjs'),assert=require('node:assert/strict');
(async()=>{
  const b=await startBrowser(undefined,1366,780);
  const {waitFor,click,key,screenshot,at,evaluate:ev}=b;
  const tap=async sel=>{
    await waitFor(`!!document.querySelector(${JSON.stringify(sel)})`);
    await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:'nearest'})`);
    await click(sel);
  };
  const finger=async sel=>{
    await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:'nearest'})`);
    const p=await at(sel);
    await b.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,...p}]});
    await b.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await delay(120);
  };
  const dir='[data-pick=idempotent][data-dir=forward]',pin='.matchPin[data-index="1"]';
  try{
    await click('#document');await tap('dialog [data-act=examples]');await tap('[data-act=theoryExample][data-id=projectors]');
    await waitFor('s.doc.title==="Projectors"');await delay(200);
    const d=await ev('s.doc'),p=d.math.nodes.filter(n=>n.generator==='P').map(n=>n.id),item=id=>`#drawing [data-key="${id}"]`;
    await click(item(p[1]));await click(item(p[2]),8);await key('e');await waitFor('dialog.open');await delay(190);
    const counts=()=>ev(`$$('dialog [data-pick] strong').map(e=>+e.textContent)`);
    assert.deepEqual(await counts(),[1,2]);await screenshot('selection-equations');
    await click('#equationScope');assert.deepEqual(await counts(),[2,3]);
    await click('#equationText');await b.send('Input.insertText',{text:'nomatch'});assert.deepEqual(await counts(),[]);
    await key('a',2);await b.send('Input.insertText',{text:'Idemp'});assert.deepEqual(await counts(),[2,3]);
    await click(dir);await waitFor(`$$('.matchPin').length===2`);
    await b.mouse('mouseMoved',await at(pin));await delay(160);
    assert.equal(await ev(`$$('#drawing .box.marked').length`),2);
    await screenshot('equations-pins');const key2=await ev('theoremUI.browser.list[1].key');
    await click(pin);await waitFor('dialog.open');assert.equal(await ev('s.revision'),1);
    await tap('dialog [type=submit]');await waitFor('s.revision===2 && !Motion.active');
    assert.equal(await ev('s.events.at(-1).axiom.match'),key2);
    assert.equal(await ev(`$('#matchPins').hidden`),true);
    await key('z',2);await waitFor('!Motion.active');assert.deepEqual(await ev('s.doc'),d);
    console.log('PASS Found selection-scoped equations by keyboard, changed scope, filtered by name and previewed the second numbered occurrence before applying');
    await key('Escape');await b.resize(390,844);await key('f');await delay(140);
    await b.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:3});
    await finger('#theory');await delay(210);await finger('#drawer .findEquations');await waitFor('dialog.open');await delay(180);
    await finger(dir);await waitFor(`$$('.matchPin').length===2`);await screenshot('mobile-pins');
    await finger(pin);await waitFor('dialog.open && !!dialog.querySelector(".compareRule")');
    await finger('dialog [type=submit]');await waitFor('s.revision===4 && !Motion.active');
    assert.equal(await ev('s.events.at(-1).axiom.match'),key2);
    assert.equal(await ev('document.documentElement.scrollWidth<=innerWidth'),true);
    await finger('#message .undoApplied');
    await waitFor('s.revision===5 && !Motion.active');
    assert.deepEqual(await ev('s.doc'),d);
    assert.equal(await ev("$('#message').hidden"),true);
    assert.deepEqual(b.errors,[]);
    console.log('PASS Emulated 390 px touchscreen used equation finder and on-canvas occurrence button, preserving the intended selection');
  }catch(e){
    console.error(e.message.slice(0,470),e.stack?.split('\n').slice(-4),b.errors,await ev(`({rev:s.revision,pins:$$('.matchPin').length,drawer,selected,dialog:dialog.open&&dialog.innerText.slice(-270),error:theoremUI.error,msg:$('#message').textContent})`));
    await screenshot('equations-failure');process.exitCode=1;
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
