'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../model'),G=require('../geometry'),R=require('../rules'),T=require('../theory'),A=require('../assembly'),E=require('../examples'),J=require('../journal');
const typed=d=>R.sound(d).status==='derived';
const id=(d,x)=>T.drawSide(d,T.identity(x));
const signed=d=>d.math.nodes.filter(n=>n.kind==='braid').map(n=>n.sign);
test('Tensor and composition use explicit boundary order and preserve signs, IDs, disjoint bends and source terms',()=>{
  const small=R.apply(M.sample('inverse'),{type:'pull',id:'wa',t:.48,dx:-24,dy:0});
  const copy=structuredClone(small);
  for(const mode of ['tensor','compose']){
    const out=A.combine(small,small,mode),d=out.document;
    assert.deepEqual(small,copy);assert.deepEqual(out,A.combine(small,small,mode));
    assert.ok(typed(d));assert.deepEqual(signed(d),[1,-1,1,-1]);
    assert.deepEqual(d.geometry.wires.wa,small.geometry.wires.wa);
    assert.deepEqual(R.derive(d).domain,mode==='tensor'?['A','B','A','B']:['A','B']);
    assert.deepEqual(R.derive(d).codomain,R.derive(d).domain);
    assert.equal(out.joined,mode==='tensor'?0:2);
    assert.deepEqual(d.math.inputs.slice(0,2),small.math.inputs);
    const check=R.compare(small,d);
    if(mode==='compose'){assert.equal(check.status,'equal');assert.match(check.witness.id,/^cancel:/);}
    else assert.equal(check.status,'unknown');
    assert.deepEqual(M.validate(JSON.parse(JSON.stringify(d))),d);
  }
  const mono=E.open('unital'),other=id(mono,['A','A']);
  const state=d=>d.math.nodes.find(n=>n.sourceAt!==undefined);
  assert.equal(state(A.combine(other,mono,'tensor').document).sourceAt,2);
  assert.equal(state(A.combine(mono,other,'tensor').document).sourceAt,0);
  const both=A.combine(mono,mono,'tensor').document;
  assert.equal(M.sourceRow(both).length,4);assert.equal(typed(both),true);
  assert.deepEqual(both.math.initialRow.map(k=>M.node(both,k).kind),['box','input','box','input']);
  assert.throws(()=>A.combine(id(mono,['A']),mono,'compose'),/middle/);
  const bent=A.combine(id(small,['A','B']),small,'compose').document;
  assert.ok(bent.math.wires.some(w=>bent.geometry.wires[w.id].bends.length===47));
  assert.equal(R.compare(bent,small).status,'equal');
});
test('Reuse cannot silently import equations, conflate generator IDs or pass through ill-typed and reversed diagrams',()=>{
  const current=E.open('workshop'),saved=E.open('projectors'),untouched=structuredClone(current);
  for(const mode of ['tensor','compose']){
    const result=A.combine(current,saved,mode);
    assert.equal(T.theory(result.document).rules.length,0);
    assert.equal(T.theory(saved).rules.length,1);
    const s=J.start(current);
    J.dispatch(s,{type:'edit',commands:[{type:'load',source:mode,document:result.document}],revision:0},'human',R.apply);
    assert.equal(s.events[0].kind,'construction');
    J.dispatch(s,{type:'undo',revision:1});assert.deepEqual(s.doc,untouched);
    J.dispatch(s,{type:'redo',revision:2});assert.deepEqual(s.doc,result.document);
  }
  const renamed=M.apply(saved,{type:'style',id:'P',label:'f'});
  assert.throws(()=>A.combine(current,renamed,'tensor'),/name or signature/);
  const bad=M.apply(saved,{type:'remove',ids:[saved.math.wires[0].id]});
  assert.throws(()=>A.combine(current,bad,'tensor'),/open/);
  const inverse=M.sample('inverse');
  assert.throws(()=>A.combine(current,inverse,'compose'),/identical ordered types/);
  const swapped=id(inverse,['B','A']);
  assert.throws(()=>A.combine(inverse,swapped,'compose'),/identical ordered types/);
  assert.throws(()=>A.combine(inverse,M.apply(inverse,{type:'types',id:'top',types:['B','A']}),'tensor'),/ill-typed/);
  assert.throws(()=>A.combine(inverse,M.apply(inverse,{type:'move',id:'a',x:-166,y:57}),'tensor'),/Resolve/);
  assert.deepEqual(current,untouched);
});
test('A selected region becomes a reusable typed drawing with external boundaries and only needed symbols transfer',()=>{
  const saved=E.open('projectors'),ps=saved.math.nodes.filter(n=>n.generator==='P').map(n=>n.id);
  const cut=A.selection(saved,ps.slice(0,2),'Pair');
  assert.deepEqual(R.capture(cut),R.capture(saved,ps.slice(0,2)));
  assert.equal(cut.title,'Pair');
  const nat=M.sample(),result=A.combine(nat,cut,'tensor');
  assert.deepEqual(result.symbols.sort(),['X','p']);assert.ok(typed(result.document));
  assert.equal(result.document.theory,undefined);
  assert.equal(M.generator(result.document,'Q'),undefined);
  assert.throws(()=>A.selection(saved,[ps[0],ps[2]],'Gap'),/re-enters/);
  const braid=A.selection(nat,['beta'],'Braid');
  assert.deepEqual(signed(braid),[1]);
  assert.deepEqual(R.derive(braid).domain,['Ap','Bp']);
  const identity=A.selection(nat,['wa'],'Identity');
  assert.equal(R.derive(identity).expression,'1(A)');
});
test('Across small signed examples the reconstructed word agrees with tensor and composition on the literal layers',()=>{
  const bare=M.sample(),cross=(a,b,sign)=>T.drawSide(bare,{inputs:[a,b],steps:[{at:0,sign}],outputs:[b,a]});
  const pieces=[bare,M.sample('inverse'),M.sample('double'),M.sample('yb'),id(bare,['A']),id(bare,['A','B']),
    cross('A','B',1),cross('B','A',-1),cross('Bp','Ap',1),E.open('projectors'),E.open('workshop')];
  let tensors=0,composites=0;
  for(const x of pieces)for(const y of pieces){
    const a=R.capture(x),b=R.capture(y);
    for(const mode of ['tensor','compose']){
      const stack=mode==='compose';
      if(stack&&!M.same(a.outputs,b.inputs))continue;
      const board=A.combine(x,y,mode).document;
      const word={
        inputs:stack?a.inputs:[...a.inputs,...b.inputs],outputs:stack?b.outputs:[...a.outputs,...b.outputs],
        steps:[...a.steps,...b.steps.map(s=>({...s,at:s.at+(stack?0:a.outputs.length)}))]
      };
      const expected=T.drawSide(board,word);
      assert.deepEqual(R.derive(board).canonical,R.derive(expected).canonical,x.title+' / '+mode+' / '+y.title);
      if(stack)composites++;else tensors++;
    }
  }
  assert.equal(tensors,121);assert.ok(composites>=15);
});
