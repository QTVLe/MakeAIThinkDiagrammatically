'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../model.js'),T=require('../theory.js'),R=require('../rules.js'),J=require('../journal.js');
const E=require('../examples.js'),Recording=require('../recording.js'),{Room}=require('../room.cjs');
const clone=structuredClone;
function sample(){
  const projectors=E.open('projectors'),rule=projectors.theory.rules[0];
  const drawing=T.drawSide(projectors,rule.left);
  drawing.theory=clone(projectors.theory);
  const replacement=clone(rule);
  replacement.left.steps.push({generator:'P',at:0});
  const change={type:'define_rule',rule:replacement,replace:true};
  const apply=d=>{
    const m=R.matches(d,rule.id,'forward')[0];
    return {type:'apply_rule',ruleId:rule.id,direction:'forward',match:m.key};
  };
  const s=J.start(drawing);
  const edit=c=>J.dispatch(s,{type:'edit',revision:s.revision,commands:[c]},'human',R.apply);
  edit(apply(drawing));
  return {s,edit,rule,drawing,change,replacement};
}
test('p²=p replay remains historical under the same named, same ID p³=p. Countermodel p=−1 satisfies only the latter',()=>{
  const {s,edit,rule,drawing,change}=sample();
  const saved=JSON.stringify(Recording.pack(s.events));
  const [past]=Recording.unpack(JSON.parse(saved));
  assert.equal(past.kind,'user axiom');
  assert.equal(past.axiom.basis.format,'weave-assumption/1');
  assert.equal(R.derive(past.before).expression,'p ∘ p');
  assert.equal(R.derive(past.after).expression,'p');
  assert.equal(R.compare(past.before,past.after).status,'unknown');
  assert.equal(T.assumption(past,s.doc).status,'current');
  edit(change);
  const live=s.doc.theory.rules[0];
  assert.equal(live.name,rule.name);assert.equal(live.id,rule.id);
  assert.equal(s.events.length,2);assert.equal(s.events[0].axiom.basis.left.steps.length,2);
  const raw=JSON.parse(saved),events=Recording.unpack(raw);
  const result=Recording.audit(events,s.doc);
  assert.equal(result.steps.length,1);assert.equal(result.historical.length,1);
  assert.equal(result.historical[0].status,'changed');
  assert.deepEqual(result.historical[0].rule,rule);
  assert.deepEqual(result.historical[0].current,live);
  assert.equal(R.matches({...drawing,theory:s.doc.theory},live.id,'forward').length,0);
  const value=side=>side.steps.reduce((v,op)=>{assert.equal(op.generator,'P');return -v;},1);
  assert.equal(value(live.left),value(live.right));
  assert.notEqual(value(rule.left),value(rule.right));
  assert.deepEqual([value(rule.left),value(rule.right),value(live.left)],[1,-1,-1]);
  assert.equal(JSON.stringify(Recording.pack(events)),saved);
  assert.equal(new Room({initial:s}).handle({op:'get_history'},'ai').events[0].assumptionStatus,'changed');
  J.dispatch(s,{type:'undo',revision:s.revision});
  assert.equal(T.assumption(past,s.doc).status,'current');
  edit({type:'remove_rule',id:rule.id});
  assert.equal(T.assumption(past,s.doc).status,'missing');
  edit({type:'define_rule',rule:{...rule,id:'aNewID'}});
  assert.equal(T.assumption(past,s.doc).status,'missing');
});
test('Legacy snapshots recover exact pins across edit, undo and redo. A mismatched or unknown pin stays exploratory through export',()=>{
  const {s,change,edit}=sample();
  for(const type of ['undo','redo'])J.dispatch(s,{type,revision:s.revision});
  const old=clone(Recording.pack(s.events));
  for(const step of old.steps)delete step.axiom.basis;
  const restored=Recording.unpack(old);
  assert.equal(restored.length,3);
  const expected=s.events[0].axiom.basis;
  assert.deepEqual(restored.map(e=>e.axiom.basis),Array(3).fill(expected));
  const legacyEvents=clone(restored);for(const e of legacyEvents)delete e.axiom.basis;
  assert.deepEqual(Recording.pack(legacyEvents).steps.map(e=>e.axiom.basis),Array(3).fill(expected));
  edit(change);
  assert.deepEqual(Recording.audit(restored,s.doc).historical.map(e=>e.index),[0,1,2]);
  const normal=Recording.pack(restored);
  const changed=T.basis(s.doc,s.doc.theory.rules[0]);
  for(const forged of [null,{},changed,{...expected,format:'weave-assumption/9'},
    {...expected,unexpected:0},{...expected,generators:[]},{...expected,ruleId:'copied'}]){
    const data=clone(normal);data.steps[0].axiom.basis=forged;
    const loaded=Recording.unpack(data);
    assert.equal(loaded[0].kind,'exploratory');
    assert.ok(!loaded[0].axiom);
    assert.equal(Recording.unpack(Recording.pack(loaded))[0].kind,'exploratory');
    assert.equal(loaded[1].kind,'user axiom');
  }
  const mixed=clone(normal);mixed.steps[0].rewrite='slide:down:beta:01';
  assert.equal(Recording.unpack(mixed)[0].kind,'exploratory');
  const weaker=clone(normal);weaker.steps[0].kind='exploratory';
  assert.equal(Recording.unpack(weaker)[0].kind,'exploratory');
  const json=clone(normal);json.steps[0].axiom.basis=Object.fromEntries(Object.entries(expected).reverse());
  assert.equal(Recording.unpack(json)[0].kind,'user axiom');
  const inconsistent=clone(normal);inconsistent.initial.theory.rules[0]=change.rule;
  assert.equal(Recording.unpack(inconsistent)[0].kind,'exploratory');
});
test('Names, colors, independent definitions and object-key order do not change an assumption. Ordered signatures and braid signs do',()=>{
  const {s}=sample(),e=s.events[0],d=clone(s.doc);
  d.theory.name='New title';d.theory.rules[0].name='New caption';
  d.geometry.labels.P.label='e';d.geometry.labels.X.color='#345678';
  d.math.generators.reverse();d.math.objects.reverse();
  d.theory.rules[0].left.steps[0]={at:0,generator:'P'};
  d.math.generators[0].outputs=[];
  assert.equal(T.assumption(e,M.validate(d)).status,'current');
  const first=T.blankLike(d),second=clone(first);
  const law={format:T.ruleFormat,id:'unit',name:'Split identity',
    left:{inputs:['X'],steps:[{at:0,generator:'P'},{at:0,generator:'Q'}],outputs:['X']},right:T.identity(['X'])};
  const set=(target,intermediate)=>{
    target.math.generators=[{id:'P',inputs:['X'],outputs:intermediate},{id:'Q',inputs:intermediate,outputs:['X']}];
    target.theory={...T.defaults(),rules:[law]};M.validate(target);
  };
  set(first,['X','Y']);set(second,['Y','X']);
  const dep={kind:'user axiom',action:'edit',before:first,axiom:{ruleId:'unit',basis:T.basis(first,law)}};
  assert.equal(T.assumption(dep,second).status,'changed');
  const crossed=sign=>({...law,left:{inputs:['X','X'],steps:[{at:0,sign},{at:0,sign}],outputs:['X','X']},right:T.identity(['X','X'])});
  first.theory.rules=[crossed(1)];second.theory.rules=[crossed(-1)];M.validate(first);M.validate(second);
  dep.axiom.basis=T.basis(first,first.theory.rules[0]);
  assert.equal(T.assumption(dep,second).status,'changed');
});
