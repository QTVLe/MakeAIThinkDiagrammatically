'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const K=require('../kernel'),V=require('../verification'),M=require('../model'),R=require('../rules');
const S=require('../structures'),D=require('../duals'),J=require('../journal'),T=require('../theory'),G=require('../geometry');
const {Room}=require('../room.cjs');
const copy=structuredClone;
const step=(d,law)=>R.apply(d,{type:'rewrite',id:R.find(d).find(r=>r.rule===law)?.id});
const config=(d,options)=>S.configure(d,{...S.config(d),...options});
test('the six structure boards are typed, serializable and independently checked in context',()=>{
  for(const [name,law] of Object.entries({pivotal:'pivotal-naturality',twist:'twist-naturality',balance:'balance',ribbon:'ribbon',inverse:'map-inverse'})){
    const d=S.demo(name);
    assert.equal(R.sound(d).status,'derived');
    const library=T.library(d);
    assert.deepEqual(T.library(T.readLibrary(JSON.parse(JSON.stringify(library)))),library);
    const {document:out,proof}=step(d,law);
    assert.equal(V.against(proof,out).current,true);
    assert.equal(V.against(V.reverse(proof),d).current,true);
    assert.equal(K.check(V.join([proof,V.reverse(proof)])).valid,true);
    assert.equal(R.decide(d,out).status,'equal');
    assert.equal(R.decide(out,d).status,'equal');
    const bad=copy(proof);bad.steps[0].rule.law='custom-magic';
    assert.equal(K.check(bad).valid,false);
    const changed=copy(proof);changed.steps[0].rule.inputs.push('B');
    assert.equal(K.check(changed).valid,false);
    const off=copy(proof);delete off.signature.structure;
    assert.equal(K.check(off).valid,false);
    if(name!=='inverse'){
      const other=step(out,law).document;
      assert.deepEqual(V.read(other),V.read(d));
    }
  }
});
test('ribbon requires actual duality, and a historical certificate is insufficient under weaker assumptions',()=>{
  const d=S.demo('ribbon'),{document:out,proof}=step(d,'ribbon');
  const weak=config(out,{twist:'balanced'});
  const check=V.against(proof,weak);
  assert.equal(check.valid,true);assert.equal(check.current,false);
  assert.equal(check.signatureMatches,false);
  assert.equal(R.find(weak).some(x=>x.rule==='ribbon'),false);
  const f=copy(proof);f.signature.structure.twist='balanced';
  assert.equal(K.check(f).valid,false);
  const fake=copy(proof);
  delete fake.signature.generators.find(g=>g.bend==='cap').bend;
  assert.equal(K.check(fake).valid,false);
  assert.equal(R.decide(weak,config(d,{twist:'balanced'})).status,'unknown');
});
test('unitary braiding is automatic with dagger, twist unitarity is a separate choice',()=>{
  let d=S.demo('dagger');
  const adj=S.dagger(d),back=S.dagger(adj);
  assert.equal(V.read(adj).term.steps[0].sign,-1);
  assert.deepEqual(V.read(back).term,V.read(d).term);
  assert.deepEqual(back.geometry.nodes,d.geometry.nodes);
  assert.deepEqual(back.math.wires,d.math.wires);
  assert.equal(M.generator(adj,V.read(adj).term.steps[1].generator).op.of,'f');
  assert.throws(()=>config(d,{unitaryTwist:true}),/requires/);
  d=config(S.demo('twist'),{dagger:true});
  for(const unitaryTwist of [false,true]){
    const a=config(d,{unitaryTwist}),b=S.dagger(a),g=M.generator(b,V.read(b).term.steps[0].generator);
    assert.equal(g.op.kind,unitaryTwist?'twist':'adjoint');
    if(unitaryTwist)assert.equal(g.op.inverse,true);
    assert.deepEqual(V.read(S.dagger(b)).term,V.read(a).term);
  }
});
test('a bad pivotal, foreign TT map, made-up law, duplicate constructor or cyclic adjoint is rejected',()=>{
  const d=S.demo('pivotal'),{proof}=step(d,'pivotal-naturality');
  const p=copy(proof);
  const j=p.signature.generators.find(g=>g.op?.kind==='pivotal'&&!g.op.inverse);
  j.outputs=[...j.inputs];assert.equal(K.check(p).valid,false);
  const q=copy(proof);q.steps[0].rule.rr='f';
  assert.equal(K.check(q).valid,false);
  const r=copy(proof);r.signature.structure.isomorphic=true;
  assert.equal(K.check(r).valid,false);
  const t=copy(proof);t.signature.generators.push({...j,id:'other',outputs:proof.signature.generators.find(g=>g.id===j.id).outputs});
  assert.equal(K.check(t).valid,false);
  const a=S.dagger(S.demo('dagger'));a.math.generators.at(-1).op.of=a.math.generators.at(-1).id;
  assert.throws(()=>M.validate(a));
});
test('twist is not a free crossing and two same-sign components do not cancel',()=>{
  const d=S.demo('inverse'),a=V.read(d);
  const other=copy(d);
  const pair=other.math.nodes.filter(n=>n.kind==='box');
  pair[1].generator=pair[0].generator;
  assert.equal(R.find(other).length,0);
  assert.equal(K.compare(a.signature,V.read(other).term,{inputs:['A'],outputs:['A'],steps:[]}).status,'unknown');
  const bad=step(d,'map-inverse').proof;bad.steps[0].rule.second=bad.steps[0].rule.first;
  assert.equal(K.check(bad).valid,false);
  const p=step(S.demo('balance'),'balance').proof;
  assert.deepEqual(p.end.steps.slice(-2).map(op=>op.sign),[1,1]);
  p.end.steps.at(-1).sign=-1;assert.equal(K.check(p).valid,false);
});
test('every new box has ordered typed tails and each deletion, signature edit and undo preserves closure',()=>{
  const s=J.start(T.blankLike(M.sample()));
  const apply=c=>J.dispatch(s,{revision:s.revision,type:'edit',commands:Array.isArray(c)?c:[c]},'human',R.apply);
  const closed=()=>assert.equal(G.inspect(s.doc).open.length,0);
  apply([{type:'generator',id:'h',label:'h',inputs:['A','A','B'],outputs:['A']},
    {type:'add',id:'H',kind:'box',generator:'h',x:0,y:0},
    {type:'add',id:'L',kind:'box',generator:'h',x:220,y:220}]);
  closed();assert.equal(s.doc.math.wires.length,8);
  apply({type:'connect',from:['H',0],to:['L',1],id:'between'});closed();
  const before=copy(s.doc);
  apply({type:'edit_generator',id:'h',label:'h',inputs:['A','B'],outputs:['A'],slots:{inputs:[0,2],outputs:[0]}});
  closed();assert.equal(s.doc.math.wires.length,6);
  assert.ok(!M.wire(s.doc,'between'));
  J.dispatch(s,{type:'undo',revision:s.revision},'human',R.apply);assert.deepEqual(s.doc,before);
  apply({type:'remove',ids:['H']});closed();
  assert.equal(s.doc.math.wires.length,4);
});
test('both snake orientations verify and a curved ordinary effect has no implicit snake law',()=>{
  for(const side of ['left','right']){
    const raw=T.blankLike(M.sample()),line=T.drawSide(raw,{inputs:['A'],outputs:['A'],steps:[]});
    const d=R.apply(line,{type:'bend_wire',wire:line.math.wires[0].id,mode:'snake',side});
    assert.equal(d.math.objects.at(-1).dual.power,side==='left'?-1:1);
    const {document,proof}=step(d,'snake');
    assert.equal(K.check(proof).valid,true);
    assert.deepEqual(V.read(document).term,V.read(line).term);
    const fake=copy(d);delete fake.math.generators.find(g=>g.bend==='cap').bend;
    assert.deepEqual(D.snakes(fake),[]);
    const f=copy(proof);delete f.signature.generators.find(g=>g.bend==='cap').bend;
    assert.equal(K.check(f).valid,false);
  }
});
test('either turn can straighten a fold after a merge and a crossing on either side',()=>{
  const original=require('../examples').block();
  for(const [target,side] of [['output7','left'],['output9','right']]){
    let d=original;
    for(const mode of ['cap','cup']){
      const wire=d.math.wires.find(w=>w.to[0]===target||w.from[0]===target);
      d=R.apply(d,{type:'bend_wire',wire:wire.id,mode,side,span:110});
    }
    const snake=R.find(d).find(r=>r.rule==='snake');
    assert.ok(snake);
    for(const focus of snake.ids){
      const p=d.geometry.nodes[focus],dir=M.signature(d,M.node(d,focus)).bend==='cap'?-1:1;
      const {after,commands}=D.tension(d,focus,p,0,dir*10).pull(1);
      assert.deepEqual(M.apply(d,commands),after);
      assert.deepEqual(G.inspect(after).issues,[]);
      assert.ok(snake.ids.every(id=>after.geometry.nodes[id].apex));
      assert.deepEqual(after.math,d.math);
      for(const source of [d,after]){
        const {document,proof}=R.apply(source,{type:'rewrite',id:snake.id,focus});
        assert.equal(K.check(proof).valid,true);
        assert.deepEqual(V.read(document).term,V.read(original).term);
        assert.deepEqual(document.geometry.nodes.cross12,d.geometry.nodes.cross12);
      }
    }
  }
});
test('a direct AI cannot change category options or include them in an unchecked animation',()=>{
  const room=new Room();
  room.access='direct';
  const commands=[{type:'set_structures',structure:{...K.defaults,pivotal:true}}];
  assert.throws(()=>room.plan({revision:0,mode:'direct',steps:[{commands}]}),/cannot change/);
  const review=room.propose({revision:0,mode:'direct',action:{type:'edit',commands}});
  assert.equal(review.status,'awaiting human approval');
  assert.equal(room.revision,0);assert.equal(room.preview.changesAssumptions,true);
});
test('dagger recovers input order on multiple states, effects, scalar products and structural examples',()=>{
  const A=require('../assembly'),E=require('../examples'),mono=E.open('unital');
  const two=A.combine(mono,mono,'tensor').document;
  const scalarSig=M.apply(M.sample('empty'),{type:'generator',id:'s',label:'s',inputs:[],outputs:[]});
  const scalar=T.drawSide(scalarSig,{inputs:[],steps:[{at:0,generator:'s'}],outputs:[]});
  const pair=A.combine(scalar,scalar,'tensor').document;
  for(const raw of [two,pair,E.block(),M.sample('yb'),...['ribbon','twist','pivotal','balance','dagger','inverse'].map(S.demo)]){
    const d=config(raw,{dagger:true}),a=S.dagger(d),back=S.dagger(a);
    assert.equal(R.sound(a).status,'derived');assert.equal(R.sound(back).status,'derived');
    assert.ok(K.identical(K.signature(V.signature(back.math)),V.read(d).term,V.read(back).term));
    assert.deepEqual(M.sourceRow(back),M.sourceRow(d));
    assert.deepEqual(back.math.wires,d.math.wires);
  }
});
test('a re-ordered JSON constructor still has the same meaning',()=>{
  const d=S.demo('pivotal'),{document,proof}=step(d,'pivotal-naturality');
  const board=copy(document);
  for(const g of board.math.generators)if(g.op)g.op=Object.fromEntries(Object.entries(g.op).reverse());
  assert.equal(V.against(proof,board).current,true);
  board.math.generators.find(g=>g.op).op.extra=true;
  assert.equal(V.against(proof,board).current,false);
});
