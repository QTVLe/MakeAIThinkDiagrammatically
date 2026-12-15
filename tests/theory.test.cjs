'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../model.js'),R=require('../rules.js'),T=require('../theory.js'),J=require('../journal.js');
const E=require('../examples.js'),Recording=require('../recording.js');
const cmd=(match)=>({type:'apply_rule',ruleId:match.ruleId,direction:match.direction,match:match.key});
const edit=(s,c,revision=s.revision)=>J.dispatch(s,{type:'edit',commands:[c],revision},'human',R.apply);
const matches=(d,dir='forward')=>R.matches(d,d.theory.rules[0].id,dir);
test('original drawings, signed crossings and identity wires have typed captures',()=>{
  const original=M.sample(),d=M.validate(JSON.parse(JSON.stringify(original)));
  assert.equal(d.theory,undefined);
  assert.equal(R.capture(d).steps.at(-1).sign,1);
  const inverse=M.apply(d,{type:'flip',id:'beta'});
  assert.equal(R.capture(inverse).steps.at(-1).sign,-1);
  const w=d.math.wires[0];
  assert.deepEqual(R.capture(d,[w.id]),T.identity([M.portType(d,'from',w.from)]));
  const untied=M.apply(d,{type:'remove',ids:[w.id]});
  assert.throws(()=>R.capture(untied),/open/);
  const bad=M.apply(d,{type:'types',id:'beta',types:['A','B']});
  assert.throws(()=>R.capture(bad),/ill-typed/);
  assert.throws(()=>R.capture(M.blank()),/at least/);
  assert.deepEqual(T.library(T.readLibrary(T.library(d))),T.library(d));
});
test('data-only, versioned rules reject extra fields, unbound objects, invalid steps, ordered mismatches and tautologies',()=>{
  const d=E.open('symmetry'),lib=T.library(d);
  const invalid=[
    a=>{a.code='doSomething()';},a=>{a.format='weave-library/0';},a=>{a.rules[0].format='weave-rule/2';},
    a=>{a.rules[0].left.steps[0].eval='1';},a=>{a.rules[0].left.steps[0].sign=0;},
    a=>{a.rules[0].right=T.identity(['Y','X']);},a=>{a.rules[0].left.inputs[0]='Z';},
    a=>{a.rules[0].left.steps[0]={at:0,generator:'unbound'};},a=>{a.rules[0].id='constructor';},
    a=>{a.rules[0].right.steps=[{sign:1,at:0},{sign:1,at:0}];},a=>{a.rules[0].left.steps[0].at=1;},
    a=>{a.objects[0].color='url(x)';},a=>{a.rules.push(a.rules[0]);},a=>{a.objects[0].script='x';},
    a=>{a.rules[0].left.steps=Array(257).fill({at:0,sign:1});}
  ];
  for(const change of invalid){const x=M.clone(lib);change(x);assert.throws(()=>T.readLibrary(x),String(change));}
  assert.deepEqual(T.library(T.mergeLibrary(d,lib)),lib);
  assert.deepEqual(T.library(T.mergeLibrary(M.blank(),lib)),lib);
});
test('exact local replacement selects one pair, preserves surrounding state and rejects stale, incomplete and forged commands atomically',()=>{
  const d=E.open('projectors'),s=J.start(d),[a,b]=matches(d);
  assert.equal(matches(d).length,2);
  assert.equal(a.ids[1],b.ids[0]);
  assert.deepEqual(R.matches(d,a.ruleId,'forward',a.ids),[a]);
  assert.deepEqual(R.capture(d,b.ids).steps.map(x=>x.generator),['P','P']);
  assert.throws(()=>R.capture(d,[a.ids[0],b.ids[1]]),/re-enters/);
  assert.throws(()=>R.matches(d,a.ruleId),/direction/);
  const c=cmd(b),start=M.clone(s);
  for(const bad of [{...c,match:''},{...c,match:a.key+'x'},{...c,direction:'reverse'},{...c,repeat:true},{...c,match:'bad'}]){
    assert.throws(()=>edit(s,bad));assert.deepEqual(s,start);
  }
  assert.throws(()=>R.apply(d,[c,c]),/separate/);
  const x=R.apply(d,c);assert.deepEqual(x,R.apply(d,c));
  const spectator=d.math.nodes.find(n=>n.generator==='Q');
  assert.deepEqual(x.document.geometry.nodes[spectator.id],d.geometry.nodes[spectator.id]);
  assert.deepEqual(x.document.math.inputs,d.math.inputs);
  assert.ok(M.node(x.document,a.ids[0]));
  edit(s,c);const snapshot=M.clone(s);assert.equal(s.events[0].kind,'user axiom');
  assert.throws(()=>edit(s,c,0),/Stale/);assert.deepEqual(s,snapshot);
  assert.equal(R.compare(d,x.document).status,'unknown');
  J.dispatch(s,{type:'undo',revision:1});assert.deepEqual(s.doc,d);
  J.dispatch(s,{type:'redo',revision:2});assert.deepEqual(s.doc,x.document);
  const packed=Recording.pack(s.events);
  assert.deepEqual(Recording.unpack(packed).map(e=>e.kind),['user axiom','user axiom','user axiom']);
  packed.steps[0].axiom.match=a.key;
  assert.equal(Recording.unpack(packed)[0].kind,'exploratory');
});
test('example theories reduce and expand with identical ordered boundaries, free comparison stays unknown',()=>{
  for(const e of E.entries.filter(e=>e.rules.length)){
    const d=E.open(e.id),a=R.apply(d,cmd(matches(d)[0])),z=a.document;
    assert.equal(R.sound(z).status,'derived',e.id);
    assert.equal(R.compare(d,z).status,'unknown',e.id);
    const b=R.apply(z,cmd(matches(z,'reverse')[0])).document;
    assert.equal(R.compare(d,b).status,'equal',e.id);
    assert.deepEqual(z.math.inputs,d.math.inputs);assert.deepEqual(z.math.outputs,d.math.outputs);
  }
  const sym=E.open('symmetry');
  assert.equal(R.find(sym).some(m=>m.rule==='cancel'),false);
  const negative=M.apply(sym,{type:'flip',id:sym.math.nodes.filter(n=>n.kind==='braid')[1].id});
  assert.equal(matches(negative).length,0);assert.ok(R.find(negative).some(r=>r.rule==='cancel'));
});
test('a selection cannot jump over an intervening strand, a directed cycle has no valid capture',()=>{
  const d=T.drawSide(E.open('projectors'),{inputs:['X','Y','X'],outputs:['X','Y','X'],steps:[{at:0,generator:'P'},{at:2,generator:'P'}]});
  const ids=d.math.nodes.filter(n=>n.kind==='box').map(n=>n.id);
  assert.throws(()=>R.capture(d,ids),/skips a strand/);
  const mid=d.math.wires.find(w=>M.portType(d,'from',w.from)==='Y');
  assert.deepEqual(R.capture(d,[...ids,mid.id]).inputs,['X','Y','X']);
  const cycle=M.apply(T.blankLike(d),[{type:'add',kind:'box',generator:'P',id:'a',x:0,y:0},{type:'connect',id:'loop',from:['a',0],to:['a',0]}]);
  assert.equal(R.derive(cycle).status,'unknown');assert.throws(()=>R.capture(cycle),/cycles/);
});
test('signature editor protects axiom and wired symbols, supports arity zero and literal signatures',()=>{
  const d=E.open('projectors');
  assert.throws(()=>R.apply(d,{type:'delete_symbol',id:'P'}),/used/);
  assert.throws(()=>R.apply(d,{type:'edit_generator',id:'P',label:'k',inputs:[],outputs:[]}),/equation/);
  const changed=R.apply(d,{type:'edit_generator',id:'Q',label:'k',inputs:[],outputs:[]});
  assert.equal(require('../geometry').inspect(changed).open.length,0);
  assert.deepEqual(M.generator(changed,'Q').inputs,[]);
  let doc=R.apply(d,{type:'generator',id:'unit',label:'η',inputs:[],outputs:['X']});
  doc=R.apply(doc,{type:'edit_generator',id:'unit',label:'s',inputs:[],outputs:[]});
  assert.deepEqual(M.generator(doc,'unit'),{id:'unit',inputs:[],outputs:[]});
  assert.deepEqual(R.capture(T.drawSide(doc,{inputs:[],outputs:[],steps:[{at:0,generator:'unit'}]})).inputs,[]);
  assert.throws(()=>T.append(doc,T.identity(['X']),{at:0,generator:'unit'}),/source alongside/);
  const one=R.apply(doc,{type:'remove_rule',id:'idempotent'});
  assert.equal(one.theory.rules.length,0);
  assert.equal(R.apply(one,{type:'define_rule',rule:d.theory.rules[0]}).theory.rules.length,1);
});
test('literal tensor matches include independently delayed steps, without including skipped intermediate operations',()=>{
  const d=E.open('workshop');
  const p=d.math.nodes.filter(n=>n.generator==='P').map(n=>n.id);
  const q=d.math.nodes.find(n=>n.generator==='Q').id;
  const rule={format:T.ruleFormat,id:'parallel',name:'Parallel pair',left:R.capture(d,[p[2],q]),right:T.identity(['X','Y'])};
  const a=R.apply(d,{type:'define_rule',rule});
  const choices=R.matches(a,'parallel','forward');
  assert.equal(choices.length,3);
  for(const id of p)assert.ok(choices.some(m=>m.ids.includes(id)&&m.ids.includes(q)));
  assert.equal(R.matches(a,'parallel','forward',[p[2],q]).length,1);
  for(const m of choices){
    const out=R.apply(a,cmd(m)).document;
    assert.equal(R.sound(out).status,'derived');
    assert.equal(out.math.nodes.filter(n=>n.kind==='box').length,2);
    assert.equal(R.compare(a,out).status,'unknown');
  }
});
test('every bundled rule side materializes as a fresh typed board, including units and multiple equations',()=>{
  for(const e of E.entries){
    const d=E.open(e.id);
    for(const rule of d.theory.rules)for(const [side,direction]of [['left','forward'],['right','reverse']]){
      const board=T.drawSide(d,rule[side],'Example',164);board.theory=M.clone(d.theory);M.validate(board);
      assert.equal(R.sound(board).status,'derived',rule.id);
      const ms=R.matches(board,rule.id,direction);
      assert.ok(ms.length>=1,rule.id);
      const target=R.apply(board,cmd(ms[0])).document;
      assert.equal(R.sound(target).status,'derived');
      assert.equal(R.compare(board,target).status,'unknown');
    }
  }
});
