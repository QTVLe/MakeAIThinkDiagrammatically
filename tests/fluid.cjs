'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {startBrowser,delay,runDir}=require('./browser.cjs');
const M=require('../model'),G=require('../geometry'),V=require('../verification'),R=require('../rules'),D=require('../duals'),K=require('../kernel');
function demo(){
  let board=M.apply(M.sample('empty'),[
    {type:'add',id:'inlet',kind:'input',object:'B',x:264,y:-154},
    {type:'add',id:'G',kind:'box',generator:'g',x:66,y:-7},
    {type:'add',id:'outlet',kind:'output',object:'Bp',x:-354,y:203},
    {type:'connect',id:'orange',from:['inlet',0],to:['G',0]},
    {type:'connect',id:'purple',from:['G',0],to:['outlet',0]}
  ]);
  const ps=[{x:66,y:23},{x:62,y:34},{x:50,y:44},{x:-19,y:77},{x:-48,y:97},{x:-87,y:130},{x:-128,y:155},{x:-146,y:164},
    {x:-184,y:167},{x:-261,y:171},{x:-315,y:175},{x:-333,y:177},{x:-342,y:182},{x:-351,y:193},{x:-354,y:203}];
  return M.apply(board,{type:'reshape',id:'purple',bends:G.fitted(ps)});
}
const start=demo(),wire=M.wire(start,'purple'),material=G.points(start,wire);
const grip=G.nearest(material,{x:-185,y:167});
function distance(d,ps){
const rails=d.math.wires.filter(w=>w.id!=='orange').map(w=>G.points(d,w));
return Math.max(...ps.map(p=>Math.min(...rails.map(line=>G.nearest(line,p).distance))));
}
function folded(dy){
const trace=G.pull(material,grip.t,0,dy),ps=G.knots(material[0],material.at(-1),trace),{high,low,back}=D.extrema(ps);
const c={type:'bend_wire',wire:wire.id,mode:'snake',side:ps[low].x<ps[high].x?'left':'right',trace};
const after=R.apply(start,c);
return {c,after,ps,back};
}
function pinned(after){
  for(const id of ['inlet','outlet','G'])assert.deepEqual(after.geometry.nodes[id],start.geometry.nodes[id]);
  assert.deepEqual(after.geometry.wires.orange,start.geometry.wires.orange);
}
function check(){
  let max=0;
  for(let dy=7;dy<=90;dy++){
    const {after,ps}=folded(dy);pinned(after);
    const error=distance(after,ps);assert.ok(error<1);max=Math.max(max,error);
    assert.deepEqual(G.inspect(after).issues,[]);
    assert.equal(R.sound(after).status,'derived');
    const r=R.find(after).find(r=>r.rule==='snake');
    const out=R.apply(after,{type:'rewrite',id:r.id});
    assert.equal(K.check(out.proof).valid,true);pinned(out.document);
    assert.deepEqual(V.read(out.document).term,V.read(start).term);
  }
  const {after,c}=folded(37);
  assert.throws(()=>R.apply(start,{...c,side:'right'}),/turn/);
  assert.throws(()=>R.apply(start,{...c,trace:[[1,2]]}),/47/);
  const turn=after.math.nodes.find(n=>n.generator&&M.signature(after,n).bend==='cap');
  const p=after.geometry.nodes[turn.id],move=D.tension(after,turn.id,p,14,8).pull(1);
  assert.deepEqual(move.after.math,after.math);pinned(move.after);
  assert.deepEqual(G.inspect(move.after).issues,[]);
  console.log('PASS 84 successive one-unit pulls with pinned ends and the original box. Worst material sample displacement from the requested curve '+max.toFixed(2)+' world units. Every snake contracts with a kernel witness.');
}
async function run(){
  check();
  fs.mkdirSync(runDir,{recursive:true});const dir=fs.mkdtempSync(path.join(runDir,'fluid-')),file=path.join(dir,'bend.json');
  fs.writeFileSync(file,JSON.stringify(start));
  const b=await startBrowser(process.argv[2],1350,850);
  const {key,click,evaluate:ev,waitFor,screenshot,world,mouse,drag}=b;
  const state=()=>ev('s.doc');
  try{
    await b.openJSON(file);await waitFor('s.revision===1');await key('f');await delay(200);
    const at=dy=>world(grip.p.x,grip.p.y+dy),z=await ev('view.z');
    await screenshot('fold-before');await mouse('mousePressed',await at(0),1);
    // Sample the actual rendered SVG, including both sides of the point
    // where the two structural turns first appear.
    const rendered=()=>ev(`Array.from(document.querySelectorAll('#drawing .wire:not([data-key=orange]) .hit')).map(el=>{
      const length=el.getTotalLength();
      return Array.from({length:Math.ceil(length)+1},(_,i)=>{
        const p=el.getPointAtLength(Math.min(i,length));return {x:p.x,y:p.y};
      });
    })`);
    let last=await rendered(),worst=0,went=false;
    const drift=(a,b)=>Math.max(...a.flat().map(p=>Math.min(...b.map(ps=>G.nearest(ps,p).distance))));
    for(let dy=1;dy<=38;dy++){
      await mouse('mouseMoved',await at(dy),1);
      const paths=await rendered();
      assert.ok(paths.length===1||paths.length===3);
      if(paths.length===3)went=true;
      if(dy===12)await screenshot('fold-small');
      const delta=Math.max(drift(paths,last),drift(last,paths));
      worst=Math.max(worst,delta);assert.ok(delta<4.8,'Curve jumped '+delta+' at step '+dy);
      last=paths;
    }
    assert.equal(went,true);
    await mouse('mouseMoved',await at(4),1);assert.equal((await rendered()).length,1);
    await key('Escape');await mouse('mouseReleased',await at(4));assert.deepEqual(await state(),start);
    await drag(at(0),at(35));await delay(150);await key('Escape');
    const shape=await state();pinned(shape);
    assert.equal(await ev('view.z'),z);assert.equal(await ev('s.events.at(-1).kind'),'construction');
    assert.equal(R.sound(shape).status,'derived');assert.ok(R.find(shape).some(r=>r.rule==='snake'));
    await screenshot('fold-final');
    const cap=shape.geometry.nodes.turn2;
    await drag(world(cap.x,cap.y),world(cap.x+6,cap.y+9));await delay(150);
    assert.equal(await ev('s.events.at(-1).kind'),'geometry');assert.deepEqual((await state()).math,shape.math);
    await key('z',2);assert.deepEqual(await state(),shape);
    await drag(world(cap.x,cap.y),world(cap.x,cap.y-38));await waitFor('s.events.at(-1).kind==="verified"&&!Motion.active');
    const straight=await state();pinned(straight);
    assert.ok(K.check(await ev('s.events.at(-1).proof')).valid);
    assert.deepEqual(V.read(straight).term,V.read(start).term);
    await screenshot('fold-straight');
    await key('z',2);await waitFor('!Motion.active');assert.deepEqual(await state(),shape);
    await key('z',2);await waitFor('!Motion.active');assert.deepEqual(await state(),start);
    assert.deepEqual(b.errors,[]);
    console.log('PASS Browser SVG measured across 38 frames. Largest step '+worst.toFixed(2)+' world units including the drag threshold. Scrub back, Escape, re-grab, verified contraction and exact Undo.');
  }catch(e){
    console.error(e.message.slice(0,400),e.stack?.split('\n').slice(-4),b.errors,await ev('({r:s.revision,status:report.status,issues:report.issues,notice:$("#message").textContent,gesture:gesture?.kind,dock:gesture?.dock?.title,kind:s.events.at(-1)?.kind,view})'));
    await screenshot('fluid-error');process.exitCode=1;
  }finally{await b.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
