'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {startBrowser,delay,runDir}=require('./browser.cjs'),{launch}=require('../server.cjs');
const {client}=require('./collaboration.cjs');
const M=require('../model'),R=require('../rules'),V=require('../verification'),G=require('../geometry');
function fixture(side){
  const identity=M.apply(M.sample('empty'),[
    {type:'add',kind:'input',object:'A',id:'i',x:300,y:50},
    {type:'add',kind:'output',object:'A',id:'o',x:300,y:500},
    {type:'connect',id:'w',from:['i',0],to:['o',0]}
  ]);
  const snake=R.apply(identity,{type:'bend_wire',mode:'snake',side,wire:'w'});
  const broken=R.apply(snake,{type:'remove',ids:['w']});
  const n=broken.math.nodes.find(n=>n.pivot);
  const incoming=broken.math.wires.find(w=>w.from[0]===broken.math.inputs[0]);
  const command={type:'position_state',id:n.id,wire:incoming.id,side};
  const repair=R.apply(broken,command);
  assert.equal(G.inspect(broken).open.length,0);
  assert.match(V.inspect(broken).reason,/disconnected/);
  assert.deepEqual(V.read(repair),V.read(snake));
  assert.deepEqual(repair.geometry,broken.geometry);
  assert.equal(R.find(repair)[0].rule,'snake');
  assert.throws(()=>R.apply(broken,{...command,wire:'w'}),/strand/);
  assert.throws(()=>R.apply(broken,{...command,wire:broken.math.wires.find(w=>w.from[0]===n.id).id}),/strand/);
  assert.throws(()=>R.apply(broken,{...command,order:[]}),/initial/);
  assert.throws(()=>R.apply(broken,{...command,side:'beside'}),/side/);
  const order=[...broken.math.inputs];
  order.splice(side==='left'?0:1,0,n.id);
  const row=R.apply(repair,{type:'position_state',id:n.id,order});
  assert.deepEqual(V.read(row),V.read(snake));
  assert.deepEqual(R.apply(row,command),repair);
  return {broken,repair,command};
}
(async()=>{
  fixture('right');
  const {broken,repair,command}=fixture('left');
  fs.mkdirSync(runDir,{recursive:true});
  const folder=fs.mkdtempSync(path.join(runDir,'anchor-')),app=await launch({port:0,folder});
  const cli=client(path.basename(folder)),b=await startBrowser(app.base+'/',1100,815);
  const {waitFor,click,key,screenshot,evaluate:ev}=b,call=cli.call;
  const tap=async sel=>{
    await waitFor('!!document.querySelector('+JSON.stringify(sel)+')');
    await ev('document.querySelector('+JSON.stringify(sel)+').scrollIntoView({block:"nearest"})');
    await delay(140);await click(sel);
  };
  const applied=async rev=>waitFor('s.revision==='+rev+'&&!live.pending&&!Motion.active');
  try{
    await cli.init();await waitFor('live?.ready');
    const file=path.join(folder,'missing-position.json');
    fs.writeFileSync(file,JSON.stringify(broken));
    await b.openJSON(file);await applied(1);
    assert.equal((await call('get_verification',{revision:1})).typed,false);
    await tap('#status');await delay(260);
    await tap('#drawer [data-act=positionSource]');await waitFor('dialog.open&&!!$("#statePosition")');
    assert.match(await ev('$("#statePreview").textContent'),/Typed expression/);
    assert.equal(await ev('s.revision'),1);
    await delay(240);
    assert.deepEqual(await ev('('+require('./contrast.cjs').audit.toString()+')(dialog)'),[]);
    await screenshot('anchor-repair');
    await key('Escape');await delay(120);
    assert.deepEqual(await ev('s.doc'),broken);
    await tap('#drawer [data-act=positionSource]');
    await tap('dialog [type=submit]');await applied(2);
    assert.deepEqual(await ev('s.doc'),repair);
    assert.equal(await ev('s.events.at(-1).kind'),'construction');
    assert.deepEqual((await call('get_verification',{revision:2})).term,V.read(repair).term);
    await key('z',2);await applied(3);
    assert.deepEqual(await ev('s.doc'),broken);
    await assert.rejects(()=>call('edit_diagram',{revision:1,commands:[command]}),/Stale/);
    const offer=await call('edit_diagram',{revision:3,commands:[command]});
    assert.equal(offer.verification.typed,true);
    await waitFor('live.proposal');
    assert.equal((await call('get_verification',{revision:3})).typed,false);
    await tap('#review [data-act=accept]');await applied(4);
    assert.deepEqual(await ev('s.doc'),repair);
    const move=R.find(repair).find(r=>r.rule==='snake');
    await call('apply_rewrite',{revision:4,id:move.id});
    await waitFor('live.proposal');await tap('#review [data-act=accept]');await applied(5);
    const chain=await call('get_proof',{revision:5});
    assert.equal(chain.from,4);
    assert.equal(chain.audit.trace[0].law,'snake');
    assert.equal(chain.audit.current,true);
    assert.deepEqual(b.errors,[]);
    console.log('PASS Missing cup position on both sides. Browser preview, cancel, repair and exact Undo. Stale proposal refused. Scripted MCP review and checked snake begin after the repair.');
  }catch(e){
    console.error(e.message.slice(0,460),e.stack?.split('\n').slice(-4),b.errors,await ev('({rev:s.revision,drawer,selected,msg:$("#message").textContent,dialog:dialog.open&&dialog.innerText.slice(-280)})'));
    await screenshot('anchor-failure');process.exitCode=1;
  }finally{cli.close();await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
