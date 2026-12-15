'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const K=require('../kernel'),V=require('../verification'),M=require('../model'),R=require('../rules');
const S=require('../structures'),T=require('../theory'),J=require('../journal'),C=require('../recording');
const E=require('../examples'),{Room}=require('../room.cjs');
const cmd=m=>({type:'apply_rule',ruleId:m.ruleId,direction:m.direction,match:m.key});
const dagger=d=>S.configure(d,{...K.defaults,dagger:true});
const ready={type:'define_map',kind:'adjoint',ruleId:'composite'};
function fixture(){
  const base=dagger(M.apply(M.sample('empty'),[
    {type:'generator',id:'q',label:'q',inputs:['Ap'],outputs:['B']},
    {type:'generator',id:'h',label:'h',inputs:['A'],outputs:['B']}
  ]));
  const side=(...xs)=>({inputs:['A'],steps:xs.map(generator=>({generator,at:0})),outputs:['B']});
  const axiom={format:T.ruleFormat,id:'composite',name:'Named composite',left:side('f','q'),right:side('h')};
  const d=T.drawSide(base,axiom.left);
  d.theory={...T.defaults(),rules:[axiom]};
  return R.apply(d,{type:'dagger'});
}
if(require.main===module){
  test('the dagger consequence reverses the composite with its original premise and boundary, in both directions',()=>{
    const d=fixture(),r=d.theory.rules[0];
    assert.throws(()=>R.matches(d,r.id,'forward',[],true),/adjoint/);
    const src=R.apply(d,ready);
    assert.deepEqual(src.theory,d.theory);
    assert.equal(src.math.generators.length,d.math.generators.length+1);
    assert.deepEqual(R.matches(src,r.id,'forward'),[]);
    const [m]=R.matches(src,r.id,'forward',[],true);
    assert.equal(m.adjoint,true);
    const result=R.apply(src,cmd(m)),end=result.document,p=result.proof;
    const adj=g=>src.math.generators.find(v=>v.op?.of===g).id;
    assert.deepEqual(p.start.steps.map(s=>s.generator),[adj('q'),adj('f')]);
    assert.deepEqual(p.start.inputs,['B']);assert.deepEqual(p.end.outputs,['A']);
    assert.deepEqual(p.end.steps.map(s=>s.generator),[adj('h')]);
    assert.deepEqual(p.assumptions,[V.assumption(r)]);
    const audit=K.explain(p,1);
    assert.equal(audit.scope,'conditional');
    assert.equal(audit.trace[0].law,'dagger-axiom');
    assert.deepEqual(audit.detail.local.before,p.start);
    assert.deepEqual(result.axiom.basis,T.basis(src,r));
    assert.equal(R.inTheory(src,end).scope,'conditional');
    assert.equal(R.decide(src,end).status,'unknown');
    assert.equal(R.inTheory(end,src).proof.steps[0].reverse,true);
    const reverse=R.matches(end,r.id,'reverse',[],true)[0];
    const back=R.apply(end,cmd(reverse));
    assert.deepEqual(V.read(back.document),V.read(src));
    for(const change of [
      a=>a.steps[0].rule.law='axiom',a=>a.steps[0].rule.inputs=['A'],
      a=>a.signature.structure.dagger=false,a=>a.start.steps.reverse(),
      a=>a.assumptions[0].right=a.assumptions[0].left,
      a=>a.assumptions=[],a=>a.steps[0].rule.unchecked=true
    ]){
      const fake=structuredClone(p);change(fake);
      assert.equal(K.check(fake).valid,false);
    }
    const original=cmd(m);
    assert.throws(()=>R.apply(src,{...original,match:original.match.slice(7)}));
    const s=J.start(src);
    J.dispatch(s,{revision:0,type:'edit',commands:[original]},'human',R.apply);
    for(const type of ['undo','redo'])J.dispatch(s,{revision:s.revision,type});
    const data=C.pack(s.events);
    assert.deepEqual(C.unpack(data).map(e=>e.kind),['user axiom','user axiom','user axiom']);
    data.steps[0].axiom.adjoint=false;
    assert.equal(C.unpack(data)[0].kind,'exploratory');
    const room=new Room({initial:J.start(src)});
    const matches=room.handle({op:'find_rule_matches',ruleId:r.id,direction:'forward',adjoint:true},'ai');
    assert.equal(matches.matches[0].key,m.key);
    assert.throws(()=>room.handle({op:'find_rule_matches',ruleId:r.id,direction:'forward',adjoint:'true'},'ai'));
  });
  test('taking the dagger of a symmetry axiom proves a negative pair only under that axiom',()=>{
    const source=E.open('symmetry'),r=source.theory.rules[0];
    assert.throws(()=>T.adjointRule(source,r),/Dagger/);
    const d=S.dagger(dagger(source));
    const m=R.matches(d,r.id,'forward',[],true)[0],out=R.apply(d,cmd(m));
    const p=out.proof;
    assert.deepEqual(p.start.steps.map(s=>s.sign),[-1,-1]);
    assert.equal(p.end.steps.length,0);
    assert.equal(K.check(p).scope,'conditional');
    assert.equal(R.decide(d,out.document).status,'disproved');
    assert.equal(R.inTheory(d,out.document).scope,'conditional');
    assert.equal(V.against(p,out.document).current,true);
    const changed=structuredClone(out.document);changed.theory.rules[0].left.steps[0].sign=-1;
    assert.equal(V.against(p,changed).current,false);
    p.signature.structure.dagger=false;
    assert.equal(K.check(p).valid,false);
  });
  test('a dagger axiom applies locally in the presence of a spectator and replays the original generator counts',()=>{
    const d=S.dagger(dagger(E.open('projectors'))),r=d.theory.rules[0];
    const candidates=R.matches(d,r.id,'forward',[],true);
    assert.equal(candidates.length,2);
    for(const m of candidates){
      const out=R.apply(d,cmd(m)),v=K.explain(out.proof,1);
      assert.equal(v.scope,'conditional');assert.deepEqual(v.detail.context.right,['Y']);
      const step=v.detail.local.before.steps[0];assert.equal(M.generator(d,step.generator).op.of,'P');
      assert.deepEqual(out.document.theory,d.theory);
    }
  });
}
module.exports={fixture};
