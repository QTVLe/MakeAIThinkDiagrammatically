'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {startBrowser,delay,runDir}=require('./browser.cjs');
const M=require('../model'),R=require('../rules'),G=require('../geometry'),D=require('../duals');
const {audit}=require('./contrast.cjs');
const T=require('../theory'),V=require('../verification'),K=require('../kernel'),S=require('../strands');
// Synthetic regression with two inverted leads crossing twice below a cap.
// The reflected case has the same contacts above a cup.
function tangled(direction=1){
  const start=T.drawSide(M.sample('empty'),T.identity(['A']),'Close crossings',150);
  const f=D.plan(start,{wire:start.math.wires[0].id,mode:direction===1?'cap':'cup',side:'right'}).after;
  const map=f.math.nodes.find(n=>n.kind==='box');
  const arc=f.geometry.nodes[map.id];
  Object.assign(arc,{x:23,y:-33*direction,width:286,height:60});
  const pair=f.math.wires.slice().sort((a,b)=>a[direction===1?'to':'from'][1]-b[direction===1?'to':'from'][1]);
  const shapes=[
    [[-205,-2],[-122,25],[-80,34],[-43,35],[-19,30],[-12,22],[-17,11],[-33,-3],[-75,-25],[-96,-42],[-100,-63]],
    [[-120,39],[-114,24],[-63,6],[-32,-2],[14,-14],[112,-42],[140,-53],[146,-63]]
  ];
  for(const [i,w] of pair.entries()){
    const pts=shapes[i].map(([x,y])=>({x,y:y*direction}));
    Object.assign(f.geometry.nodes[w[direction===1?'from':'to'][0]],pts[0]);
    if(direction<0)pts.reverse();
    const samples=Array.from({length:49},(_,j)=>{
      const t=j*(pts.length-1)/48,lo=Math.min(pts.length-2,Math.floor(t));
      return {x:G.mix(pts[lo].x,pts[lo+1].x,t-lo),y:G.mix(pts[lo].y,pts[lo+1].y,t-lo)};
    });
    f.geometry.wires[w.id].bends=G.offsets(samples);
  }
  return M.validate(f);
}

function test(){
  for(const hand of [1,-1]){
    const d=tangled(hand),r=G.inspect(d);
    assert.equal(r.hits.length,2);assert.equal(r.badWires.size,2);
    const clear=S.repair(d);
    assert.ok(clear);assert.deepEqual(clear.after.math,d.math);
    assert.deepEqual(G.inspect(clear.after).issues,[]);
    assert.throws(()=>S.crossing(d,r.hits[0],[1]),/every crossing/);
    assert.throws(()=>S.crossing(d,r.hits[0],[1,0]),/every crossing/);
    for(const signs of [[1,-1],[-1,1],[1,1],[-1,-1]]){
      const fix=S.crossing(d,r.hits[1],signs);
      assert.equal(fix.scope,'pair');
      const after=R.apply(d,fix.commands);
      assert.deepEqual(after,fix.after);
      assert.deepEqual(G.inspect(after).issues,[]);
      assert.deepEqual(V.read(after).term.steps.filter(o=>o.sign).map(o=>o.sign),signs);
      assert.deepEqual([after.math.inputs,after.math.outputs],[d.math.inputs,d.math.outputs]);
      const cancel=R.find(after).find(r=>r.rule==='cancel');
      if(signs[0]===signs[1])assert.equal(cancel,undefined);
      else{
        assert.ok(cancel);
        const out=R.apply(after,{type:'rewrite',id:cancel.id});
        assert.ok(K.check(out.proof).valid);
        assert.deepEqual(V.read(out.document).term,V.read(d).term);
      }
    }
  }
  console.log('PASS Two contacts with reversed ports at a cup and at a cap, both signs at each crossing, identical exterior types, opposite signs cancel and equal signs stay.');
}
async function browse(){
  fs.mkdirSync(runDir,{recursive:true});
  const b=await startBrowser(process.argv[2],1366,820);
  const {click,key,evaluate:ev,waitFor,world,screenshot}=b;
  const read=()=>ev('s.doc');
  const load=async d=>{
    const f=path.join(runDir,'crossing-fixture.json');
    fs.writeFileSync(f,JSON.stringify(d));const before=await ev('s.revision');
    await b.openJSON(f);await waitFor('s.revision>'+before);await key('f');await delay(180);
    return read();
  };
  try{
    const d=await load(tangled());
    await screenshot('crossing-two-warning');
    await click('[data-hit="1"]');await waitFor('dialog.open&&!!$(".crossFix")');await delay(230);
    assert.equal(await ev('$("#fixSigns").children.length'),2);
    assert.equal(await ev(`$('#fixSigns [data-order="1"][aria-pressed=true]').dataset.start`),'-1');
    assert.deepEqual(await ev('('+audit.toString()+')(dialog)'),[]);
    await screenshot('crossing-two-choice');
    assert.deepEqual(await read(),d);
    await click('[data-remedy="clear"]');await click('dialog [type=submit]');
    await waitFor('!dialog.open&&!report.issues.length');
    assert.deepEqual((await read()).math,d.math);
    assert.equal(await ev('s.events.at(-1).kind'),'geometry');
    const clean=await read(),arc=clean.geometry.nodes[clean.math.nodes.find(n=>n.kind==='box').id];
    await key('Escape');await b.drag(world(arc.x,arc.y+arc.height*.37),world(arc.x,arc.y-132));
    const movedArc=await read();
    assert.deepEqual(movedArc.math,d.math);assert.equal(G.inspect(movedArc).issues.length,0);
    assert.ok(movedArc.geometry.nodes[d.math.inputs[0]].y<clean.geometry.nodes[d.math.inputs[0]].y-50);
    await key('z',2);assert.deepEqual(await read(),clean);
    await key('z',2);assert.deepEqual(await read(),d);
    await click('#drawing [data-fix-wire]');await waitFor('dialog.open&&!!$(".crossFix")');await delay(180);
    await click('#fixSigns [data-order="1"][data-start="1"]');
    await click('dialog [type=submit]');await waitFor('!dialog.open&&!report.issues.length');
    const moved=await read();assert.equal(await ev('s.events.at(-1).kind'),'construction');
    assert.deepEqual(V.read(moved).term.steps.filter(s=>s.sign).map(s=>s.sign),[1,1]);
    assert.equal(R.find(moved).some(r=>r.rule==='cancel'),false);
    await screenshot('crossing-two-applied');
    await key('z',2);assert.deepEqual(await read(),d);
    await click('#status');await delay(200);await click('[data-act=smoothIssue]');await waitFor('dialog.open&&!!$(".crossFix")');
    await delay(220);await click('dialog [type=submit]');await waitFor('!dialog.open&&!report.issues.length');
    assert.ok(R.find(await read()).some(r=>r.rule==='cancel'));
    await key('Escape');
    await b.resize(390,844);
    await load(tangled(-1));await click('[data-hit="0"]');await waitFor('dialog.open&&!!$(".crossFix")');await delay(200);
    assert.equal(await ev('dialog.scrollWidth<=dialog.clientWidth+2'),true);
    await screenshot('crossing-phone');
    await key('Escape');
    const single=T.drawSide(M.sample('empty'),T.identity(['A']),'Reversed',160);
    single.geometry.nodes[single.math.outputs[0]].y=-134;
    const reversed=await load(single);
    await click('#drawing [data-fix-wire]');await waitFor('dialog.open');await delay(180);
    assert.match(await ev('dialog.innerText'),/above or level/);
    await click('dialog [type=submit]');await waitFor('!dialog.open&&!report.issues.length');
    const good=await read();assert.deepEqual(good.math,reversed.math);
    const p=G.points(good,good.math.wires[0])[24];await click(world(p.x,p.y));
    assert.equal(await ev('!!$("#context [data-act=smooth]")'),false);
    assert.deepEqual(b.errors,[]);
    console.log('PASS Actual question mark, red warning and issue panel open repair. Preview, both sign options, Undo, geometry-only repair, reversed straight ends and 390 px layout.');
  }catch(e){
    console.error(e.message.slice(0,400),e.stack?.split('\n').slice(-4),b.errors,await ev('({r:s.revision,notice:$("#message").textContent,dialog:dialog.open&&dialog.innerText.slice(-350),issues:report.issues.map(i=>i.code)})'));
    await screenshot('crossing-failed');process.exitCode=1;
  }finally{await b.close();}
}
test();
if(!process.argv.includes('--check-only'))browse().catch(e=>{console.error(e);process.exitCode=1;});
