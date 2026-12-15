'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../model.js'),R=require('../rules.js'),G=require('../geometry.js'),J=require('../journal.js'),{Room}=require('../room.cjs');
const run=(d,id)=>R.apply(d,[{type:'rewrite',id}]).document;
const flip=(d,id='beta')=>M.apply(d,{type:'flip',id});
const set=(d,id,x,y)=>M.apply(d,{type:'move',id,x,y});
test('A material pull follows the exact grabbed point and remains anchored across an endpoint move',()=>{
  const d=M.sample(),w=M.wire(d,'wa'),points=G.points(d,w),p=G.sample(points,.427);
  const bends=G.pull(points,.427,-41,3);
  const after=M.apply(d,{type:'reshape',id:w.id,bends});
  const shifted=G.sample(G.points(after,w),.427);
  assert.ok(G.dist(shifted,{x:p.x-41,y:p.y+3})<1e-8);
  assert.deepEqual(G.points(after,w)[0],points[0]);assert.deepEqual(G.points(after,w).at(-1),points.at(-1));
  const moved=set(after,'F',-149,-116);
  assert.deepEqual(moved.geometry.wires.wa.bends,bends);
  assert.deepEqual(moved.math,d.math);assert.equal(R.compare(d,moved).status,'equal');
  assert.deepEqual(M.validate(JSON.parse(JSON.stringify(moved))),moved);
});
test('Positive and negative braids have distinct ordered layers even with identical terminal types',()=>{
  const d=M.sample(),inv=flip(d);
  assert.notDeepEqual(R.derive(d).canonical,R.derive(inv).canonical);
  assert.equal(R.compare(d,inv).status,'unknown');
  assert.equal(R.derive(inv).expression,'β⁻¹(B′, A′) ∘ (f ⊗ g)');
  for(const s of [d,inv]){
    const next=run(s,'slide:down:beta:01');
    assert.equal(R.compare(next,s).status,'equal');
    assert.deepEqual(next.math.nodes.find(n=>n.id==='beta').types,['A','B']);
    assert.deepEqual(next.math.nodes.find(n=>n.id==='beta').sign,s.math.nodes.find(n=>n.id==='beta').sign);
    assert.deepEqual(run(next,'slide:up:beta:01'),s);
  }
});
test('No sign combination permits cancellation unless signs are opposite and strands adjacent',()=>{
  for(const a of [1,-1])for(const b of [1,-1]){
    const d=M.sample('inverse');M.node(d,'top').sign=a;M.node(d,'beta').sign=b;
    const steps=R.find(d);
    if(a===b){
      assert.equal(steps.length,0);
      assert.throws(()=>run(d,'cancel:top:beta'));continue;
    }
    const after=run(d,steps[0].id);
    assert.equal(R.derive(after).expression,'1(A ⊗ B)');
    assert.equal(after.math.nodes.length,4);assert.equal(after.math.wires.length,2);
    assert.equal(R.compare(d,after).status,'equal');
    assert.equal(R.compare(M.sample('double'),after).status,'unknown');
  }
});
test('The typed Yang–Baxter move is reversible for both uniform signs and guarded for mixed signs',()=>{
  for(const sign of [-1,1]){
    const d=M.sample('yb');
    for(const b of d.math.nodes.filter(n=>n.kind==='braid'))b.sign=sign;
    const step=R.find(d)[0];assert.equal(step.rule,'yang-baxter');
    const out=run(d,step.id);assert.equal(R.compare(out,d).status,'equal');
    assert.deepEqual(R.derive(out).steps.map(a=>a.offset),[1,0,1]);
    assert.deepEqual(run(out,step.id),d);
    assert.equal(R.find(flip(d,'cross0')).length,0);
  }
});
test('Exchange disjoint levels and derive the same expression independently of node array order or geometry',()=>{
  const d=set(M.sample(),'G',124,-84),graph=R.derive(d);
  assert.ok(R.find(d).some(r=>r.id==='interchange:F:G'));
  const after=run(d,'interchange:F:G');assert.deepEqual(after.math,d.math);
  assert.equal(R.compare(d,after).status,'equal');
  after.math.nodes.reverse();after.math.wires.reverse();
  assert.deepEqual(graph.canonical,R.derive(after).canonical);
});
test('Unknown, ill-typed, incomplete, boundary permutation and reversed curves never acquire a proof',()=>{
  const d=M.sample();
  const ill=M.apply(d,{type:'types',id:'beta',types:['A','B']});
  const incomplete=M.apply(d,{type:'remove',ids:['wg']});
  const reversed=M.apply(d,{type:'reshape',id:'wa',bends:G.pull(G.points(d,M.wire(d,'wa')),.5,40,-125)});
  const permuted=M.apply(d,{type:'order',inputs:['b','a'],outputs:['outL','outR']});
  for(const [s,status] of [[ill,'Ill-typed'],[incomplete,'Incomplete'],[reversed,'Exploratory'],[permuted,'Exploratory']]){
    assert.equal(G.inspect(s).status,status);assert.equal(R.compare(d,s).status,'unknown');
    assert.deepEqual(R.find(s),[]);assert.throws(()=>run(s,'slide:down:beta:01'));
  }
  assert.deepEqual(reversed.math,d.math);assert.equal(R.derive(reversed).status,'derived');
});
test('A multi-input generator with no outputs and a state with no inputs compose through the tensor unit',()=>{
  const d=M.apply(M.sample('empty'),[
    {type:'generator',id:'unit',label:'η',inputs:[],outputs:['A','B','A']},
    {type:'generator',id:'effect',label:'ε',inputs:['A','B','A'],outputs:[]},
    {type:'add',kind:'box',id:'u',generator:'unit',x:0,y:-77},
    {type:'add',kind:'box',id:'v',generator:'effect',x:0,y:77},
    ...[0,1,2].map(i=>({type:'connect',id:'w'+i,from:['u',i],to:['v',i]}))
  ]);
  assert.equal(R.sound(d).expression,'ε ∘ η');
  const scalar=M.apply(d,[{type:'generator',id:'scalar',label:'s',inputs:[],outputs:[]},{type:'add',kind:'box',id:'t',generator:'scalar',x:150,y:0}]);
  assert.equal(G.inspect(scalar).status,'Well typed');assert.equal(R.derive(scalar).status,'unknown');
});
test('A verified event requires exactly one rechecked law, never a user-provided status',()=>{
  const d=M.sample(),s=J.start(d),step={type:'rewrite',id:'slide:down:beta:01'};
  assert.throws(()=>J.dispatch(s,{type:'edit',revision:0,commands:[step,{type:'flip',id:'beta'}]},'ai',R.apply));
  assert.equal(s.revision,0);
  const bad={...d,checked:{label:'Fake proof'},title:'Claimed proof'};
  J.dispatch(s,{type:'edit',revision:0,commands:[{type:'load',document:bad}]},'human',R.apply);
  assert.notEqual(s.events[0].kind,'verified');
  J.dispatch(s,{type:'edit',revision:1,commands:[step]},'ai',R.apply);
  assert.equal(s.events[1].kind,'verified');
  J.dispatch(s,{type:'undo',revision:2});J.dispatch(s,{type:'redo',revision:3});
  assert.equal(s.revision,4);assert.equal(s.events.at(-1).rewrite,step.id);
});
test('Malformed inputs and duplicate ports fail atomically',()=>{
  const d=M.sample(),original=M.clone(d);
  for(const cmd of [
    {type:'connect',id:'bad',from:['a',0],to:['F',0]},
    {type:'add',id:'constructor',kind:'box',generator:'f',x:0,y:0},
    {type:'move',id:'F',x:NaN,y:0},
    {type:'object',id:'one',label:'one',color:'red" onload="bad'},
    {type:'order',inputs:['a','a'],outputs:d.math.outputs}
  ])assert.throws(()=>M.apply(d,[{type:'move',id:'G',x:92,y:44},cmd]));
  assert.deepEqual(d,original);
});
test('Invalid second step rejects a whole planned demonstration. User intervention expires proposals.',()=>{
  const room=new Room(),a={revision:0,op:'animate_transformation',steps:[{rewrite:'slide:down:beta:01'},{rewrite:'cancel:top:beta'}]};
  assert.throws(()=>room.handle(a,'ai'));assert.equal(room.preview,null);
  const p=room.handle({...a,steps:a.steps.slice(0,1)},'ai');
  assert.equal(room.revision,0);assert.ok(p.preview);
  room.handle({op:'edit',revision:0,client:'human',request:'r1',action:{type:'edit',commands:[{type:'flip',id:'beta'}]}},'human');
  assert.equal(room.preview,null);
  assert.throws(()=>room.handle({op:'decision',id:p.preview,revision:0,accept:true},'human'),/Stale/);
  assert.equal(room.revision,1);
});
test('A persistence failure keeps the old graph and revision in memory',()=>{
  const room=new Room({persist:()=>{throw Error('disk full');}});
  const old=M.clone(room.doc);
  assert.throws(()=>room.handle({op:'edit',revision:0,client:'human',request:'r1',action:{type:'edit',commands:[{type:'flip',id:'beta'}]}},'human'),/disk full/);
  assert.equal(room.revision,0);assert.deepEqual(old,room.doc);
});
test('The compact agent pull command reproduces a direct manipulation, including a local radius',()=>{
  const d=M.sample(),w=M.wire(d,'wa');
  const args={type:'pull',id:'wa',t:.39,dx:-28,dy:0,radius:.35};
  const agent=R.apply(d,[args]);
  const human=M.apply(d,{type:'reshape',id:'wa',bends:G.pull(G.points(d,w),args.t,args.dx,args.dy,args.radius)});
  assert.deepEqual(agent,human);
  assert.equal(R.compare(d,agent).status,'equal');
  assert.throws(()=>R.apply(d,[{...args,t:1}]));
  assert.throws(()=>R.apply(d,[{...args,radius:0}]));
});
test('Long wires cannot tunnel through a box between two sample points',()=>{
  const d=M.apply(M.sample('empty'),[
    {type:'generator',id:'s',label:'s',inputs:[],outputs:[]},
    {type:'add',id:'scalar',kind:'box',generator:'s',x:0,y:300},
    {type:'add',id:'hi',kind:'input',object:'A',x:0,y:-20000},
    {type:'add',id:'lo',kind:'output',object:'A',x:0,y:20000},
    {type:'connect',id:'w',from:['hi',0],to:['lo',0]}
  ]);
  assert.ok(G.inspect(d).issues.some(i=>i.code==='collision'));
});
test('Edited replay metadata never certifies a step, including after another export and an undo',()=>{
  const Recording=require('../recording.js'),s=J.start(M.sample());
  J.dispatch(s,{type:'edit',revision:0,commands:[{type:'rewrite',id:'slide:down:beta:01'}]},'human',R.apply);
  J.dispatch(s,{type:'undo',revision:1});
  const log=structuredClone(Recording.pack(s.events));
  log.steps[0].caption='<plain text>'.repeat(80);
  log.steps[0].animation={duration:Infinity,pause:30000,message:'A note from the presenter'};
  const [first,undo]=Recording.unpack(log);
  assert.equal(first.caption.length,700);assert.equal(first.animation.duration,500);
  assert.equal(first.animation.pause,15000);assert.equal(first.kind,'verified');
  assert.equal(undo.kind,'verified');assert.match(undo.reason,/original justification/);
  log.steps[0].rewrite='unknown';log.steps[0].kind='verified';
  const altered=Recording.unpack(log);
  assert.equal(altered[0].kind,'exploratory');
  assert.equal(Recording.unpack(Recording.pack(altered))[0].kind,'exploratory');
});
