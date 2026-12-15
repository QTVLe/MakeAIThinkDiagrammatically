'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {startBrowser,delay,runDir}=require('./browser.cjs'),{launch}=require('../server.cjs');
const {client}=require('./collaboration.cjs');
const M=require('../model'),R=require('../rules'),T=require('../theory'),V=require('../verification');
const D=require('../duals'),G=require('../geometry'),K=require('../kernel');
const base=M.sample('empty'),pair=D.structure(base,'A','right'),d=M.apply(base,pair.commands);
const make=objects=>T.drawSide(d,T.identity(objects),'Dual ends',184);
const cap=make(['A',pair.other]),cup=make([pair.other,'A']);
const join=(source,key='outputs',index=0)=>({type:'join_duals',ends:source.math[key].slice(index,index+2).reverse()});
const snake=T.drawSide(d,{inputs:['A'],steps:[{at:1,generator:pair.cup}],outputs:['A',pair.other,'A']},'Snake',175);
function check(){
  for(const [source,key,bend] of [[cap,'outputs','cap'],[cup,'inputs','cup']]){
    const joined=R.apply(source,join(source,key));
    assert.equal(G.inspect(joined).issues.length,0);
    assert.deepEqual(V.read(joined).term.steps,[{at:0,generator:pair[bend]}]);
    assert.equal(joined.math[key].length,0);
    assert.deepEqual(joined.math.wires.map(w=>w.id).sort(),source.math.wires.map(w=>w.id).sort());
    assert.equal(joined.math.nodes.filter(n=>n.kind==='box').length,1);
  }
  assert.throws(()=>R.apply(cup,join(cup)),/explicit braid/);
  assert.throws(()=>R.apply(cap,join(cap,'inputs')),/explicit braid/);
  assert.throws(()=>R.apply(cap,{...join(cap),apex:NaN}),/finite/);
  assert.throws(()=>R.apply(snake,{type:'join_duals',ends:[snake.math.outputs[0],snake.math.outputs[2]]}),/neighboring/);
  const joined=R.apply(snake,join(snake)),move=R.find(joined).find(r=>r.rule==='snake');
  const out=R.apply(joined,{type:'rewrite',id:move.id});
  assert.equal(K.check(out.proof).valid,true);
  assert.deepEqual(V.read(out.document).term,T.identity(['A']));
  const ext=M.apply(cup,[
    {type:'generator',id:'s',label:'s',inputs:[],outputs:[]},
    {type:'add',id:'scalar',kind:'box',generator:'s',x:415,y:3},
    {type:'order_sources',order:['scalar',...cup.math.inputs]}
  ]);
  const placed=R.apply(ext,join(ext,'inputs'));
  assert.equal(M.sourceRow(placed)[0],'scalar');assert.equal(V.read(placed).term.steps.length,2);
  const separated=M.apply(ext,{type:'order_sources',order:[cup.math.inputs[0],'scalar',cup.math.inputs[1]]});
  assert.throws(()=>R.apply(separated,join(separated,'inputs')),/no state/);
  const wrong=make(['A','A']);
  assert.throws(()=>R.apply(wrong,join(wrong)),/matching dual/);
  console.log('PASS Port order, reversal, non-adjacent and wrong types, source positions, unchanged wire IDs and one verifiable snake.');
}
(async()=>{
  check();
  fs.mkdirSync(runDir,{recursive:true});
  const dir=fs.mkdtempSync(path.join(runDir,'dual-')),app=await launch({port:0,folder:dir});
  const cli=client(path.basename(dir)),b=await startBrowser(app.base+'/',834,1194);
  const {click,key,drag,world,waitFor,evaluate:ev,screenshot}=b;
  const applied=n=>waitFor('s.revision==='+n+'&&!live.pending&&!Motion.active');
  const load=async(source,n)=>{
    const name=path.join(dir,n+'.json');fs.writeFileSync(name,JSON.stringify(source));
    await b.openJSON(name);await applied(n);await key('f');await delay(160);
    return ev('s.doc');
  };
  const pen=(type,p,buttons=1)=>b.send('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:'left',buttons,
    pointerType:'pen',force:buttons?.51:0,tiltX:20,tiltY:6,clickCount:type==='mouseMoved'?0:1});
  const at=(source,id)=>{const p=source.geometry.nodes[id];return world(p.x,p.y);};
  const stroke=async(source,side,reverse)=>{
    if(await ev('tool!=="ink"'))await click('[data-act=ink]');
    const [a,b]=await Promise.all(source.math[side].map(id=>at(source,id)));
    const sign=side==='inputs'?-1:1;
    const pts=Array.from({length:27},(_,i)=>({x:a.x+(b.x-a.x)*(1-Math.cos(Math.PI*i/26))/2,
      y:a.y+sign*135*Math.sin(Math.PI*i/26)}));
    if(reverse)pts.reverse();
    await pen('mousePressed',pts[0]);
    for(const p of pts.slice(1))await pen('mouseMoved',p);
    await pen('mouseReleased',pts.at(-1),0);await delay(110);
  };
  try{
    await cli.init();await waitFor('live?.ready');
    await b.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
    const one=await load(cap,1);
    await drag(at(one,one.math.outputs[0]),at(one,one.math.outputs[1]));
    await applied(2);
    assert.deepEqual(V.read(await ev('s.doc')).term.steps,[{at:0,generator:pair.cap}]);
    assert.equal(await ev('report.issues.length'),0);assert.equal(await ev('s.events.at(-1).kind'),'construction');
    await waitFor('!!$("#message .undoApplied")');
    await delay(200);
    const spot=await b.at('#message .undoApplied');
    await b.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:9,...spot}]});
    await b.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await applied(3);assert.deepEqual(await ev('s.doc'),one);
    await stroke(one,'outputs',true);await applied(4);
    assert.equal(await ev('s.doc.math.outputs.length'),0);assert.equal(await ev('s.doc.math.wires.length'),2);
    await screenshot('dual-ends-pen');
    const two=await load(cup,5);await stroke(two,'inputs',false);await applied(6);
    assert.equal(await ev('s.doc.math.inputs.length'),0);assert.equal(await ev('s.doc.math.wires.length'),2);
    assert.deepEqual(V.read(await ev('s.doc')).term.steps,[{at:0,generator:pair.cup}]);
    await key('z',2);await applied(7);assert.deepEqual(await ev('s.doc'),two);
    await stroke(two,'outputs',true);await delay(130);
    assert.match(await ev('$("#message").textContent'),/explicit braid/);
    assert.equal(await ev('s.revision'),7);assert.deepEqual(await ev('s.doc'),two);
    await key('v');const start=await load(snake,8);
    const preview=await cli.call('edit_diagram',{revision:8,commands:[join(start)]});
    assert.equal(preview.verification.typed,true);assert.equal(preview.kind,'construction');
    await waitFor('live.proposal');assert.deepEqual(await ev('s.doc'),start);
    await click('#review [data-act=accept]');await applied(9);
    const move=R.find(await ev('s.doc')).find(r=>r.rule==='snake');
    await cli.call('apply_rewrite',{revision:9,id:move.id});
    await waitFor('live.proposal');await click('#review [data-act=accept]');await applied(10);
    const chain=await cli.call('get_proof',{revision:10});
    assert.equal(chain.from,9);assert.equal(chain.audit.current,true);
    assert.deepEqual(chain.proof.end,T.identity(['A']));
    const peer=await startBrowser(app.base+'/',1240,780);
    try{
      await peer.waitFor('live?.ready&&s.revision===10');
      const reference=await load(cap,11);
      await drag(at(reference,reference.math.outputs[0]),at(reference,reference.math.outputs[1]));
      await applied(12);await peer.waitFor('s.revision===12&&!Motion.active');
      await waitFor('!!$("#message .undoApplied")');await delay(200);
      const undo=await b.at('#message .undoApplied');
      await b.mouse('mousePressed',undo,1);
      await peer.key('z',2);await peer.waitFor("dialog.open&&dialog.innerText.includes('Undo for everyone')");
      await delay(220);await peer.click('dialog [type=submit]');
      await applied(13);await peer.waitFor('s.revision===13&&!live.pending');
      assert.equal(await ev('!!$("#message .undoApplied")'),false);
      await b.mouse('mouseReleased',undo,0);await delay(200);
      assert.equal(await ev('s.revision'),13);
      assert.deepEqual(await ev('s.doc'),reference);
      assert.deepEqual(await peer.evaluate('s.doc'),reference);
      assert.deepEqual(peer.errors,[]);
      console.log('PASS Freehand join, touch Undo, and a second browser retiring the original Undo button before pointer release.');
    }finally{await peer.close();}
    assert.deepEqual(b.errors,[]);
    console.log('PASS Mouse drop and portrait pen strokes joined two real endpoints. Wrong order left the board intact. Scripted MCP review built the snake then obtained a separate proof.');
  }catch(e){
    console.error(e.message.slice(0,480),e.stack?.split('\n').slice(-4),b.errors,await ev('({r:s.revision,tool,notice:$("#message").textContent,dialog:dialog.open&&dialog.innerText.slice(-150),view})'));
    await screenshot('join-error');process.exitCode=1;
  }finally{cli.close();await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
