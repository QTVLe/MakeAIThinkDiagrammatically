'use strict';
const {startBrowser,delay}=require('./browser.cjs'),assert=require('node:assert/strict');
async function run(){
  const b=await startBrowser();
  const {click,at,drag,key,mouse,evaluate:ev,world,waitFor,screenshot,resize}=b;
  const text=t=>b.send('Input.insertText',{text:t});
  const state=()=>ev('s.doc');
  const tap=async selector=>{
    await ev(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({block:'nearest'})`);
    await click(selector);
  };
  const fresh=async()=>{await click('#document');await tap('[data-act=new]');await delay(90);};
  const pin=(id,side)=>`#drawing [data-port="${side}:${id}:0"]`;
  const item=k=>`#drawing [data-key="${k}"]`;
  const placeAt=async (x,y)=>{
    await click('#palette [data-place=box][data-id=P]');await click(world(x,y));
    return (await state()).math.nodes.at(-1).id;
  };
  const commit=async()=>{await tap('dialog button[type=submit]');await waitFor('!dialog.open');};
  try{
    await key('t');await delay(220);await tap('[data-act=workshop]');await key('t');await delay(160);await fresh();
    assert.equal(await ev('s.doc.math.nodes.length'),0);
    assert.equal(await ev('document.querySelector("#canvas").textContent.includes("Choose a piece")'),false);
    assert.equal(await ev('document.querySelector("#palette [data-place]").getClientRects().length>0'),true);
    await key('/');await waitFor('!!document.querySelector("#quickFind")');await text('identity on x');await screenshot('finder');
    await key('Enter');await waitFor('placing?.id==="X"');await key('Enter');
    await waitFor('s.doc.math.wires.length===1');
    const identity=await state(),w=identity.math.wires[0];
    const center=await world(0,0);
    await drag(center,{x:center.x-38,y:center.y});
    const bent=await state();assert.deepEqual(bent.math,identity.math);assert.equal(bent.geometry.wires[w.id].bends.length,47);
    const anchor=await ev('G.points(s.doc,s.doc.math.wires[0])[24]'),target=await world(anchor.x,anchor.y);
    const palette='#palette [data-place=box][data-id=P]',source=await at(palette);
    await mouse('mousePressed',source,1);await mouse('mouseMoved',target,1);
    await waitFor('document.querySelector("#overlay").textContent.includes("Insert on wire")');
    await screenshot('insert-wire');await mouse('mouseReleased',target);
    assert.equal(await ev('report.status'),'Well typed');
    assert.equal((await state()).math.wires.length,2);assert.equal(await ev('s.events.at(-1).label'),'Insert morphism on a wire');
    await key('z',2);assert.deepEqual(await state(),bent);
    await drag(palette,target,1);assert.equal((await state()).math.wires.length,3);
    assert.equal(await ev('report.open.length'),0);await key('z',2);
    await click(target);await click('[data-act=insertPicker]');await click('[data-act=splice]');await commit();
    assert.equal(await ev('report.status'),'Well typed');
    console.log('PASS Keyboard finder and placement, free bend, drag insertion, Alt bypass, exact undo and explicit insertion preview');
    await fresh();
    const a=await placeAt(-24,-86),z=await placeAt(19,86);
    await click(pin(a,'from'));await waitFor('connector?.side==="from"');
    await click(pin(z,'to'));await waitFor('s.doc.math.wires.length===3');
    assert.deepEqual((await state()).math.wires.find(w=>w.to[0]===z).from,[a,0]);
    await click('#status');await delay(210);await screenshot('port-check');
    assert.equal(await ev('report.open.length'),0);await screenshot('complete-ports');
    assert.equal(await ev('report.status'),'Well typed');assert.equal((await state()).math.inputs.length,1);
    const untidy=await state();await tap('[data-act=tidy]');await commit();const tidy=await state();
    assert.deepEqual(tidy.math,untidy.math);assert.equal(tidy.geometry.nodes[a].x,tidy.geometry.nodes[z].x);
    await key('z',2);assert.deepEqual(await state(),untidy);
    await click('[data-act=closeDrawer]');await delay(140);await click(item(a));await click('[data-act=additive]');await click(item(z));
    assert.equal(await ev('selected.length'),2);await click('[data-act=additive]');await key('Enter');
    await waitFor('dialog.open');await tap('[data-mode=alignX]');await commit();
    assert.equal(await ev('s.doc.geometry.nodes[selected[0]].x===s.doc.geometry.nodes[selected[1]].x'),true);
    await key(']');assert.equal(await ev('selected.length'),1);
    await key('[');assert.deepEqual(await ev('selected'),[z]);
    console.log('PASS Two-click port connection, typed boundary completion, graph-preserving layout, multiselect and keyboard navigation');
    await fresh();
    await resize(390,844);await delay(90);
    if(!await ev("$('#palette').hidden"))await click('[data-act=palette]');
    await key('f');
    await b.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
    const touch=async target=>{
      const p=typeof target==='string'?await at(target):await target;
      await b.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,...p}]});
      await b.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await delay(100);
    };
    for(const y of [-102,102]){
      await touch('#showPalette');await touch(palette);await touch(world(0,y));
    }
    const mobile=(await state()).math.nodes.filter(n=>n.kind==='box');assert.equal(mobile.length,2);
    await touch(pin(mobile[0].id,'from'));await touch(pin(mobile[1].id,'to'));
    assert.equal((await state()).math.wires.length,3);
    await touch('#status');await delay(180);await screenshot('mobile-repairs');
    assert.equal(await ev('report.open.length'),0);
    await waitFor('report.status==="Well typed"');await touch('#theory');await delay(220);
    await touch('[data-act=newRule]');await screenshot('mobile-capture');
    const facts=await ev(`(()=>{const f=s=>document.querySelector(s).getBoundingClientRect(),d=f('#drawer'),c=f('#canvas');
      return {fits:d.top>=c.bottom-1&&d.right<=innerWidth+1,visible:c.height>=265,overflow:document.documentElement.scrollWidth>innerWidth};})()`);
    assert.deepEqual(facts,{fits:true,visible:true,overflow:false});
    await touch(item(mobile[0].id));await touch('[data-act=additive]');await touch(item(mobile[1].id));
    assert.equal(await ev('selected.length'),2);
    await tap('[data-side=left]');assert.equal(await ev('theoremUI.draft.left.steps.length'),2);
    assert.deepEqual(b.errors,[]);
    console.log('PASS 390 px touch placement, two taps to connect, closed ports, split canvas, multiselect and rule-side capture');
  }catch(e){
    console.error(e.stack?.slice(0,620),b.errors);
    console.error(await ev(`({rev:s.revision,selected,drawer,connector,placing,issues:report.issues,modal:dialog.open&&dialog.innerText.slice(-300),message:$('#message').textContent})`));
    await screenshot('studio-failure');process.exitCode=1;
  }finally{await b.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
