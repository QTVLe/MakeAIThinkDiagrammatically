'use strict';
const assert=require('node:assert/strict'),{startBrowser,delay}=require('./browser.cjs');
const R=require('../rules'),D=require('../duals'),T=require('../theory'),M=require('../model'),G=require('../geometry');
const K=require('../kernel'),V=require('../verification');
const initial=T.drawSide(M.sample('empty'),T.identity(['A']),'Bends',166);
const turn=(d,id,side,span=98)=>{
  const w=d.math.wires.find(w=>w.from[0]===id||w.to[0]===id);
  return {type:'bend_wire',wire:w.id,mode:w.to[0]===id?'cap':'cup',side,span};
};
function typed(d){
  assert.deepEqual(G.inspect(d).issues,[]);
  assert.equal(R.sound(d).status,'derived');assert.equal(V.inspect(d).valid,true);
}
function test(){
  for(const from of ['inputs','outputs'])for(const side of ['left','right']){
    let d=initial;
    const id=d.math[from][0];
    for(let i=0;i<8;i++){
      d=R.apply(d,turn(d,id,side,[82,139,60,119][i%4]));typed(d);
      const power=D.level(d,M.node(d,id).object).power;
      const expected=(from==='inputs'?-1:1)*(side==='left'?-1:1);
      assert.equal(power,i%2?0:expected);assert.equal(d.math.wires.length,i+2);
    }
    const proofs=[];
    for(let i=0;i<4;i++){
      const move=R.find(d).find(r=>r.rule==='snake');
      assert.ok(move,'a zigzag should straighten one snake at a time');
      const out=R.apply(d,{type:'rewrite',id:move.id});
      proofs.push(out.proof);d=out.document;typed(d);
    }
    assert.deepEqual(V.read(d).term,T.identity(['A']));
    assert.equal(K.check(V.join(proofs)).valid,true);
  }
  const p=G.points(initial,initial.math.wires[0]);
  for(let i=8;i<18;i++)p[i].y-=i*3;
  assert.ok(G.retrace(p).first);
  const smooth=G.knots(p[0],p.at(-1),G.ease(p));
  assert.equal(G.retrace(smooth).first,null);assert.deepEqual(smooth.map(x=>x.x),p.map(x=>x.x));
  console.log('PASS Left and right turns from either endpoint, eight folds then four kernel-checked snake reductions. Flat patches relax between the same fixed ports.');
}
async function browse(){
  const b=await startBrowser(process.argv[2],1440,900);
  const {click,drag,world,waitFor,evaluate:ev,key,screenshot}=b;
  const read=()=>ev('s.doc');
  async function fresh(){
    await click('#document');await click('[data-act=new]');await delay(120);await key('f');await delay(75);
    await drag('[data-place=identity][data-id=A]',world(0,0));await delay(100);await key('Escape');
    return read();
  }
  try{
    await waitFor('typeof StrandUI!=="undefined"');
    for(const [group,sign,body] of [['outputs',-1,false],['inputs',1,true],['outputs',1,true],['inputs',-1,false]]){
      const start=await fresh(),id=start.math[group][0],direction=group==='inputs'?-1:1;
      const z=await ev('view.z');
      const at=(p)=>world(p.x,p.y);
      const a=start.geometry.nodes[id];
      await drag(at(a),world(a.x+sign*106,-direction*98));await delay(90);
      const first=await read();typed(first);
      const tip=first.geometry.nodes[id];
      assert.equal(D.level(first,M.node(first,id).object).power,sign*direction);
      assert.ok(Math.abs(tip.x-a.x-sign*106)<2);assert.ok(Math.abs(tip.y+direction*98)<2);
      assert.equal(await ev('view.z'),z);
      const w=first.math.wires.find(w=>w.from[0]===id||w.to[0]===id);
      await drag(at(body?G.points(first,w)[24]:tip),world(tip.x+sign*118,direction*145));await delay(105);
      const second=await read();typed(second);
      assert.equal(M.node(second,id).object,'A');
      assert.equal(second.math.nodes.filter(n=>n.kind==='box').length,2);
      assert.equal(R.find(second).filter(r=>r.rule==='snake').length,1);
      if(group==='outputs'&&sign===-1)await screenshot('left-leg-snake');
      await key('z',2);assert.deepEqual(await read(),first);
      await key('y',2);assert.deepEqual(await read(),second);
      const p=second.geometry.nodes.turn2;
      await click(world(p.x,p.y-direction*p.height*.38));
      await click('#context [data-act=rewrite]');await waitFor('!Motion.active&&s.events.at(-1).kind==="verified"');
      assert.deepEqual(V.read(await read()).term,T.identity(['A']));
    }
    assert.deepEqual(b.errors,[]);
    console.log('PASS Actual browser pulls on the tip and on the leg of a cup or cap, pointer-relative shape, steady zoom, Undo, Redo and Straighten.');
  }catch(e){
    console.error(e.message.slice(0,300),e.stack?.split('\n').slice(-3),b.errors,await ev('({revision:s.revision,notice:$("#message").textContent,report:report.issues,geometry:s.doc.geometry.nodes})'));
    await screenshot('turns-error');process.exitCode=1;
  }finally{await b.close();}
}
test();
if(!process.argv.includes('--check-only'))browse().catch(e=>{console.error(e);process.exitCode=1;});
