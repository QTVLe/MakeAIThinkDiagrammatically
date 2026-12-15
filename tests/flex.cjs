'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {runDir,startBrowser,delay}=require('./browser.cjs');
const M=require('../model'),V=require('../verification'),G=require('../geometry'),R=require('../rules'),D=require('../duals'),T=require('../theory'),K=require('../kernel');
function wave(cup=true){
 const line=T.drawSide(M.sample('empty'),T.identity(['Bp']),'Folds',180);
 const end=line.math[cup?'inputs':'outputs'][0];let d=line;
 for(const span of [142,174,138]){
  const w=d.math.wires.find(w=>w.from[0]===end||w.to[0]===end);
  d=R.apply(d,{type:'bend_wire',wire:w.id,mode:w.to[0]===end?'cap':'cup',side:'left',span});
 }
 return d;
}
const J=require('../journal');
function beside(){
  return M.apply(wave(),[
    {type:'add',id:'p',kind:'input',object:'Bp',x:134,y:-151},
    {type:'add',id:'q',kind:'output',object:'Bp',x:109,y:134},
    {type:'connect',id:'stand',from:['p',0],to:['q',0]}]);
}

function check(){
  for(const mirrored of [false,true]){
    const d=wave(mirrored),rule=R.find(d,['turn2']).find(r=>r.rule==='snake'),a=R.apply(d,{type:'rewrite',id:rule.id});
    const remaining=a.document.math.nodes.filter(n=>n.kind==='box');
    assert.ok(K.check(a.proof).valid);
    assert.equal(remaining.length,1);
    assert.equal(M.signature(a.document,remaining[0]).bend,mirrored?'cup':'cap');
    assert.equal(a.document.geometry.nodes[remaining[0].id].width,494);
    const p=d.geometry.nodes.turn2;
    const reshape=D.tension(d,'turn2',p,0,(mirrored?-1:1)*57).pull(1);
    assert.deepEqual(reshape.after.math,d.math);
    assert.deepEqual(G.inspect(reshape.after).issues,[]);
    for(const id of ['turn1','turn2','turn3'])assert.ok(reshape.after.geometry.nodes[id].height<d.geometry.nodes[id].height);
    assert.throws(()=>M.apply(d,{type:'shape_turn',id:'turn2',x:0,y:0,height:12,width:90}),/positive span/);
    assert.throws(()=>M.apply(d,{type:'shape_turn',id:d.math.nodes.find(M.boundary).id,x:0,y:0,height:99,width:90}),/structural/);
  }
  const drawing=beside(),resolved=J.start(drawing).doc;
  assert.equal(V.inspect(drawing).valid,false);
  assert.equal(M.sourceRow(drawing),null);
  assert.deepEqual(M.sourceRow(resolved),['turn3','turn1','p']);
  assert.deepEqual(resolved.geometry,drawing.geometry);
  const changed=M.clone(drawing);changed.geometry.nodes.turn3.x=965;
  assert.deepEqual(M.sourceOrders(changed),M.sourceOrders(drawing));
  const scalar=M.apply(drawing,[{type:'generator',id:'s',inputs:[],outputs:[],label:'s'},{type:'add',id:'scalar',kind:'box',generator:'s',x:440,y:-45}]);
  assert.ok(M.sourceOrders(scalar).rows.length>1);assert.equal(M.sourceRow(M.completeRow(scalar)),null);
  console.log('PASS Two mirror-image arches, partial flex preserves the expression, one graph-derived row for a W with a spectator, and no guessing scalar positions.');
}
async function browse(){
  fs.mkdirSync(runDir,{recursive:true});
  const b=await startBrowser(process.argv[2],1440,905);
  const {click,drag,key,mouse,world,waitFor,evaluate:ev,screenshot}=b;
  const read=()=>ev('s.doc');
  const load=async d=>{
    const f=path.join(runDir,'test-wave.json');fs.writeFileSync(f,JSON.stringify(d));
    const before=await ev('s.revision');
    await b.openJSON(f);await waitFor('s.revision>'+before+'&&!Motion.active');await key('f');await delay(155);
    return read();
  };
  try{
    for(const sign of [-1,1]){
      const first=await load(sign===-1?beside():wave(false));
      assert.equal(R.sound(first).status,'derived');
      const p=first.geometry.nodes.turn2,grab=p.y-sign*p.height*.3775;
      const start=await world(p.x,grab),middle=await world(p.x+8,grab+sign*62),end=await world(p.x+6,grab+sign*175);
      await mouse('mousePressed',start,1);await mouse('mouseMoved',middle,1);
      await waitFor('gesture?.dock?.flex');
      assert.equal(await ev('gesture.dock.after.math.nodes.length'),first.math.nodes.length);
      await screenshot(sign<0?'wave-flex':'mirror-flex');
      await mouse('mouseMoved',end,1);await waitFor('gesture?.dock?.checked');
      await screenshot(sign<0?'wave-ready':'mirror-ready');
      assert.deepEqual(await read(),first);
      await mouse('mouseMoved',middle,1);await waitFor('gesture?.dock?.flex');
      await mouse('mouseReleased',middle);
      const partial=await read();assert.deepEqual(partial.math,first.math);assert.notDeepEqual(partial.geometry,first.geometry);
      assert.deepEqual(G.inspect(partial).issues,[]);
      assert.equal(await ev('s.events.at(-1).kind'),'geometry');
      await key('z',2);assert.deepEqual(await read(),first);
      await drag(start,end);await waitFor('s.events.at(-1).kind==="verified"&&!Motion.active');
      const done=await read();
      assert.equal(done.math.nodes.filter(n=>n.kind==='box').length,1);
      assert.deepEqual(G.inspect(done).issues,[]);
      if(sign===-1){
        for(const id of ['p','q'])assert.deepEqual(done.geometry.nodes[id],first.geometry.nodes[id]);
        assert.deepEqual(done.geometry.wires.stand,first.geometry.wires.stand);
      }
      assert.equal(K.check(await ev('s.events.at(-1).proof')).valid,true);
      await screenshot(sign<0?'wave-single':'mirror-single');
      await key('z',2);await waitFor('!Motion.active');assert.deepEqual(await read(),first);
    }
    const damaged=beside();damaged.geometry.nodes.turn2.y=-128;
    await load(damaged);await click('#drawing [data-fix-wire]');await waitFor('dialog.open');await delay(225);
    assert.match(await ev('dialog.innerText'),/Restore space between the turns/);
    await click('dialog [type=submit]');await waitFor('!dialog.open&&!report.issues.length');
    assert.ok(R.find(await read()).some(r=>r.rule==='snake'));
    assert.deepEqual(b.errors,[]);
    console.log('PASS Browser flex, scrub past and back, release to straighten, kernel witness, Undo, untouched adjacent wire, and repair of a previously inverted arc.');
  }catch(e){
    console.error(e.message.slice(0,285),e.stack?.split('\n').slice(-4),b.errors,await ev('({r:s.revision,tool,g:gesture?.kind,dock:gesture?.dock?.title,notice:$("#message").textContent,dialog:dialog.open&&dialog.innerText.slice(-250),issues:report.issues.map(i=>i.code)})'));
    await screenshot('wave-error');process.exitCode=1;
  }finally{await b.close();}
}
check();if(!process.argv.includes('--check-only'))browse().catch(e=>{console.error(e);process.exitCode=1;});
