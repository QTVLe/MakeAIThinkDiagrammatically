'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../model.js'),R=require('../rules.js'),T=require('../theory.js'),E=require('../examples.js');
const J=require('../journal.js'),Recording=require('../recording.js'),Editing=require('../editing.js');
const command=m=>({type:'apply_rule',ruleId:m.ruleId,direction:m.direction,match:m.key});
const state=d=>d.math.nodes.find(n=>n.generator==='unit');
const placed=(d,at)=>R.apply(d,{type:'place_state',id:state(d).id,at});
const unit=E.open('unital');
test('input gap is explicit and independent of geometry, changing the ordered boundary invalidates it',()=>{
  const n=state(unit),shape=unit.geometry.nodes[n.id];
  const sketch=placed(unit,null);
  assert.equal(R.derive(sketch).status,'unknown');
  assert.throws(()=>R.capture(sketch),/gap/);
  assert.throws(()=>R.matches(sketch,'leftUnit','forward'),/gap/);
  const moved=R.apply(sketch,{type:'move',id:n.id,x:shape.x-80,y:shape.y});
  assert.equal(R.derive(moved).status,'unknown');
  assert.equal(R.derive(placed(moved,0)).expression,'μ ∘ (η ⊗ 1(A))');
  assert.equal(R.compare(unit,placed(moved,0)).status,'equal');
  const wrong=placed(unit,1);
  assert.equal(R.derive(wrong).status,'unknown');
  assert.equal(R.compare(unit,wrong).status,'unknown');
  for(const at of [-1,2,.1,'0',undefined])assert.throws(()=>placed(unit,at),/gap/);
  const prior=R.apply(unit,{type:'add',id:'another',kind:'input',object:'A',x:-420,y:-220});
  assert.equal(state(prior).sourceAt,undefined);
  assert.equal(state(unit).sourceAt,0);
  const bad=M.clone(unit);state(bad).sourceAt=3;assert.throws(()=>M.validate(bad),/state position/);
  const badLabel=M.clone(unit);badLabel.geometry.labels.unit.color='url(untrusted)';
  assert.throws(()=>M.validate(badLabel),/hex color/);
  const extra=R.apply(unit,{type:'add',id:'second',kind:'box',generator:'unit',x:-310,y:-100});
  assert.equal(R.derive(extra).status,'unknown');
});
test('left and right units are separate literal assumptions and survive replay in both directions',()=>{
  const [left,right]=unit.theory.rules;
  const identity=R.apply(unit,command(R.matches(unit,left.id,'forward')[0])).document;
  assert.equal(R.compare(unit,identity).status,'unknown');
  assert.equal(R.matches(unit,right.id,'forward').length,0);
  const s=J.start(identity);
  for(const [i,rule] of [left,right].entries()){
    const apply=m=>J.dispatch(s,{type:'edit',commands:[command(m)],revision:s.revision},'human',R.apply);
    const [m]=R.matches(s.doc,rule.id,'reverse');apply(m);
    const board=s.doc;
    assert.equal(state(board).sourceAt,i);
    assert.equal(R.sound(board).expression,i===0?'μ ∘ (η ⊗ 1(A))':'μ ∘ (1(A) ⊗ η)');
    assert.deepEqual(R.capture(board).steps.map(k=>[k.generator,k.at]),[['unit',i],['mul',0]]);
    const inner=board.math.nodes.filter(n=>n.kind==='box').map(n=>n.id);
    assert.deepEqual(R.capture(board,inner),R.capture(board));
    assert.deepEqual(R.apply(board,Editing.arrange(board)).math,board.math);
    assert.equal(R.compare(unit,board).status,i===0?'equal':'unknown');
    assert.equal(R.matches(board,i===0?right.id:left.id,'forward').length,0);
    assert.equal(R.matches(board,rule.id,'reverse').length,0);
    apply(R.matches(board,rule.id,'forward')[0]);assert.equal(R.compare(s.doc,identity).status,'equal');
  }
  const recording=Recording.pack(s.events);
  assert.deepEqual(Recording.unpack(recording).map(e=>e.kind),Array(4).fill('user axiom'));
  const tampered=M.clone(recording);state(tampered.steps[0].after).sourceAt=1;
  assert.equal(Recording.unpack(tampered)[0].kind,'exploratory');
});
test('move a scalar from an ordered row to a live strand and back, leaving every other source in order',()=>{
  const n=state(unit),input=unit.math.inputs[0],w=unit.math.wires.find(w=>w.from[0]===input);
  const order=[n.id,input,'scalar'];
  const d=R.apply(unit,[
    {type:'generator',id:'s',label:'s',inputs:[],outputs:[]},
    {type:'add',id:'scalar',kind:'box',generator:'s',x:420,y:230},
    {type:'order_sources',order}
  ]);
  const v=require('../verification');
  assert.equal(v.inspect(d).valid,true);
  const c={type:'position_state',id:'scalar',wire:w.id,side:'right'};
  const inner=R.apply(d,c);
  assert.equal(v.inspect(inner).valid,true);
  assert.equal(state(inner).sourceAt,0);
  assert.deepEqual(M.sourceRow(inner),[n.id,input]);
  assert.deepEqual(R.apply(inner,{type:'position_state',id:'scalar',order}),d);
  assert.throws(()=>R.apply(inner,{type:'position_state',id:'scalar',order:[input,'scalar']}),/initial row/);
});
test('a state in a local unit law uses the matching top input even with a neighbor',()=>{
  const drawing=T.drawSide(unit,T.identity(['A','A']),'Two strands',280);
  drawing.theory=unit.theory;
  const ms=R.matches(drawing,'leftUnit','reverse');
  assert.equal(ms.length,2);
  const out=R.apply(drawing,command(ms[1])).document;
  assert.equal(state(out).sourceAt,1);
  assert.equal(R.sound(out).status,'derived');
  const [m]=R.matches(out,'leftUnit','forward');
  assert.deepEqual(m.entries,ms[1].entries);
  assert.deepEqual(M.wire(out,ms[0].entries[0]),M.wire(drawing,ms[0].entries[0]));
  assert.equal(R.matches(out,'rightUnit','forward').length,0);
  assert.equal(R.compare(drawing,R.apply(out,command(m)).document).status,'equal');
  const low=T.drawSide(unit,{inputs:['A','A'],steps:[{at:0,generator:'mul'}],outputs:['A']});
  low.theory=unit.theory;
  const lower=low.math.wires.find(w=>M.node(low,w.to[0]).kind==='output');
  assert.equal(R.matches(low,'leftUnit','reverse',[lower.id]).length,0);
});
