'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const K=require('../kernel'),V=require('../verification'),M=require('../model'),R=require('../rules');
const J=require('../journal'),C=require('../recording'),E=require('../examples');
const {Room}=require('../room.cjs');
const fs=require('node:fs'),path=require('node:path');
const sample=name=>JSON.parse(fs.readFileSync(path.join(__dirname,'../examples',name+'.json'),'utf8'));
const signed=(xs,n=3)=>({inputs:Array(n).fill('X'),steps:xs.map(x=>({at:Math.abs(x)-1,sign:Math.sign(x)})),outputs:Array(n).fill('X')});
const one={objects:['X'],generators:[]};
const verdict=(a,b,n)=>K.compare(one,signed(a,n),signed(b,n));
test('the two Artin generators, inverses, far commuting pairs and long-range braid relations',()=>{
  for(const sign of [-1,1]){
    for(let n=2;n<=11;n++)for(let i=1;i<n;i++){
      const x=i*sign,y=(i+1)*sign;
      assert.equal(verdict([x,-x],[],n).status,'equal');
      const sep=verdict([x,x],[],n);
      assert.equal(sep.status,'disproved');assert.equal(K.check(sep.proof).invariant,'artin');
      if(i+1<n){
        assert.equal(verdict([x,y,x],[y,x,y],n).status,'equal');
        assert.equal(verdict([x,y,x,-y,-x,-y],[],n).status,'equal');
        assert.equal(verdict([x,-y,x],[y,-x,y],n).status,'disproved');
      }
      if(i+2<n)assert.equal(verdict([x,-i-2],[-i-2,x],n).status,'equal');
    }
  }
  assert.equal(verdict([1,2,-1,-2,1,2,-1,-2,1,2,-1,-2],[]).status,'disproved');
  assert.equal(verdict(Array(96).fill([1,-2]).flat(),[]).status,'unknown');
});
test('all 1365 signed three-strand words through length five agree with an independent B3 calculation',()=>{
  // B3 modulo its centre maps faithfully to PSL(2,Z). Exponent sum
  // distinguishes powers of the full twist. Use integers only.
  function key(word){
    let a=1,b=0,c=0,d=1,e=0;
    for(const x of word){
      const s=Math.sign(x);e+=s;
      if(Math.abs(x)===1){b+=s*a;d+=s*c;}else{a-=s*b;c-=s*d;}
    }
    return [a,b,c,d,e].join(',');
  }
  let total=0;
  const representatives=new Map(),images=new Map();
  function visit(w){
    total++;
    const k=key(w),rep=representatives.get(k);
    if(rep)assert.equal(verdict(w,rep).status,'equal',JSON.stringify(w));
    else representatives.set(k,w);
    const p=verdict(w,[]);
    assert.equal(p.status,k===key([])?'equal':'disproved');
    if(p.status==='disproved')assert.equal(K.check(p.proof).valid,true);
    // Challenge a distinct representative too, including the same permutation.
    const prior=images.get(w.length);
    if(prior&&key(prior)!==k)assert.equal(verdict(w,prior).status,'disproved');
    images.set(w.length,w);
    if(w.length<5)for(const x of [1,-1,2,-2])visit([...w,x]);
  }
  visit([]);assert.equal(total,1365);
});
test('all local laws recheck without graphics, replay survives, mutations fail',()=>{
  const moves=[M.sample(),M.sample('inverse'),M.sample('yb'),E.block()];
  for(const d of moves){
    const r=R.find(d)[0],out=R.apply(d,{type:'rewrite',id:r.id});
    const p=JSON.parse(JSON.stringify(out.proof));
    assert.equal(K.check(p).scope,'free');assert.equal(V.against(p,out.document).current,true);
    assert.equal(V.against(p,d).atStart,true);
    assert.equal(V.against(V.reverse(p),d).current,true);
    assert.ok(!JSON.stringify(p).includes('geometry'));
    for(const mutate of [q=>q.steps[0].offset++,q=>q.steps[0].rule.sign*=-1,
      q=>q.steps[0].rule.law='trusted',q=>q.end.outputs.reverse(),q=>q.end.steps.push({sign:1,at:0}),
      q=>q.status='equal',q=>q.start.steps[0].at=-1,q=>q.format='weave-proof/2',q=>q.steps[0].reverse=1]){
      const bad=structuredClone(p);mutate(bad);
      assert.equal(K.check(bad).valid,false,mutate.toString());
    }
  }
});
test('explain exposes one reconstructed inference only after the entire proof checks',()=>{
  const events=C.unpack(sample('Six-projectors.weave-recording'));
  const {proof:p}=C.chain(events,events.at(-1).after);
  const all=p.steps.map((_,i)=>K.explain(p,i+1));
  assert.equal(all.length,5);
  assert.deepEqual(all.map(x=>x.detail.before.steps.length),[8,7,6,5,4]);
  assert.deepEqual(all.map(x=>x.detail.after.steps.length),[7,6,5,4,3]);
  for(const result of all){
    assert.equal(result.valid,true);
    assert.equal(result.scope,'conditional');
    const t=result.detail;
    assert.deepEqual(t.context.right,['Y']);
    assert.deepEqual(t.local.before,p.assumptions[0].left);
    assert.deepEqual(t.local.after,p.assumptions[0].right);
    assert.equal(t.context.prefix.length+t.context.suffix.length,t.before.steps.length-2);
  }
  assert.equal(K.check(p).detail,undefined);
  for(const n of [0,-1,1.1,6,'1',null,undefined])assert.equal(K.explain(p,n).valid,false);
  const invalid=structuredClone(p);invalid.steps[4].rule.id='other';
  const rejected=K.explain(invalid,1);
  assert.equal(rejected.valid,false);assert.equal(rejected.step,5);assert.equal(rejected.detail,undefined);
  const t={inputs:['X','X','X','X'],steps:[{at:1,sign:1},{at:1,sign:-1}],outputs:['X','X','X','X']};
  const q={format:K.version,signature:one,assumptions:[],start:t,end:{...t,steps:[]},steps:[
    {rule:{law:'cancel',sign:1,inputs:['X','X']},prefix:[],offset:1,suffix:[],reverse:false}
  ]};
  const local=K.explain(q,1).detail;
  assert.deepEqual(local.context.left,['X']);assert.deepEqual(local.context.right,['X']);
  assert.deepEqual(local.local.after.steps,[]);
  assert.deepEqual(K.explain(V.reverse(q),1).detail.local.after,local.local.before);
  const global=K.explain(K.compare(one,t,q.end).proof,1);
  assert.equal(global.detail.law,'artin');assert.equal(global.detail.local,undefined);
});
test('an interchange certificate cannot be relabelled as a braid computation',()=>{
  const t=signed([1,3],4),u=signed([3,1],4);
  const p={format:K.version,signature:one,assumptions:[],start:t,end:u,steps:[
    {rule:{law:'interchange'},result:u}
  ]};
  assert.equal(K.check(p).valid,true);
  p.steps[0].rule.law='artin';assert.equal(K.check(p).valid,false);
  p.steps[0].result=p.end=signed([1,1],4);assert.equal(K.check(p).valid,false);
});
test('an injected status, changed generator, missing endpoint or malformed order confers no authority',()=>{
  const s=J.start(M.sample()),original=structuredClone(s);
  const c={type:'rewrite',id:'slide:down:beta:01'};
  const out=R.apply(s.doc,c);
  const attempt=compute=>J.dispatch(s,{type:'edit',revision:0,commands:[c]},'ai',compute);
  assert.throws(()=>attempt(()=>({...out,proof:null})),/witness/);
  assert.throws(()=>attempt(()=>({...out,document:M.apply(out.document,{type:'flip',id:'beta'})})),/certify/);
  assert.deepEqual(s,original);
  for(const change of [m=>m.outputs.reverse(),m=>m.wires.pop(),m=>m.nodes.find(n=>n.kind==='braid').sign=0,
    m=>m.wires[1].from=m.wires[0].from,m=>m.generators[0].outputs=['B']]){
    const d=M.sample();change(d.math);assert.equal(V.inspect(d).valid,false);
  }
});
test('five substitutions, changed axiom p³=p, mixed records and forged history',()=>{
  const events=C.unpack(sample('Six-projectors.weave-recording'));
  const board=events.at(-1).after,chain=C.chain(events,board);
  assert.equal(chain.proof.steps.length,5);assert.equal(chain.audit.scope,'conditional');
  assert.deepEqual(chain.audit.changed,[]);
  const changed=structuredClone(board);changed.theory.rules[0].left.steps.push({at:0,generator:'P'});
  const check=V.against(chain.proof,changed);
  assert.equal(check.current,false);assert.equal(check.valid,true);assert.equal(check.changed.length,1);
  assert.equal((-1)**3,-1);assert.notEqual((-1)**2,-1);
  const tampered=structuredClone(chain.proof);
  tampered.assumptions[0].left.steps.push({at:0,generator:'P'});
  assert.equal(K.check(tampered).valid,false);
  const omitted=structuredClone(chain.proof);omitted.steps.splice(2,1);
  assert.equal(K.check(omitted).valid,false);
  const forged=structuredClone(events[0]);forged.after=events[2].after;
  assert.throws(()=>C.chain([forged],forged.after));
  const s=J.start(forged.after);s.events.push(forged);
  assert.equal(C.restore(s).events[0].kind,'exploratory');
  assert.equal(V.compare(events[0].before,board).invariant,'generator-count');
});
test('MCP review and stale revisions separate preview, live evidence and forged claims',()=>{
  const room=new Room(),ai=a=>room.handle(a,'ai'),human=a=>room.handle(a,'human');
  const p=ai({op:'apply_rewrite',revision:0,id:'slide:down:beta:01'});
  assert.ok(p.preview);assert.equal(ai({op:'get_verification'}).proposal.verification.step.scope,'free');
  assert.throws(()=>ai({op:'get_proof',revision:0}));
  const pending=ai({op:'check_proof',proof:p.proof,revision:0});
  assert.equal(pending.appliesToDrawing,false);assert.equal(pending.audit.atStart,true);
  human({op:'decision',revision:0,id:p.preview,accept:true});
  assert.throws(()=>ai({op:'get_proof',revision:0}),/Stale/);
  const result=ai({op:'get_proof',revision:1,fromRevision:0});
  assert.equal(result.audit.current,true);
  assert.equal(ai({op:'check_proof',revision:1,proof:result.proof}).appliesToDrawing,true);
  result.proof.end.steps[0].sign=-1;
  assert.equal(ai({op:'check_proof',revision:1,proof:result.proof}).audit.valid,false);
  assert.equal(room.revision,1);
});
test('a free invariant cannot refute an explicit live axiom, even at its exact endpoint',()=>{
  const {before,after}=C.unpack(sample('Recorded-idempotence.weave-recording'))[0];
  const free=R.decide(before,after);
  assert.equal(free.status,'disproved');
  const audit=V.against(free.proof,after);
  assert.ok(audit.valid&&audit.atEnd&&audit.freeOnly&&!audit.current);
  assert.equal(R.inTheory(before,after).status,'equal');
  const plain=structuredClone(after);delete plain.theory;
  assert.equal(V.against(free.proof,plain).current,true);
  const room=new Room({initial:J.start(after)});
  const response=room.handle({op:'check_proof',revision:0,proof:free.proof},'ai');
  assert.equal(response.appliesToDrawing,false);
  assert.match(response.audit.bindingReason,/free theory/);
});
test('a scalar model checks every current equation and every assigned symbol',()=>{
  const {before,after}=C.unpack(sample('Recorded-idempotence.weave-recording'))[0];
  const revised=structuredClone(after);revised.theory=sample('Changed-idempotence.weave').theory;
  const proof=R.inTheory(before,after).proof;
  assert.equal(K.check(proof).scope,'conditional');
  assert.equal(V.against(proof,revised).current,false);
  const model=R.inTheory(before,revised);
  assert.equal(model.status,'disproved');
  assert.equal(model.scope,'presentation');
  assert.deepEqual([model.prime,model.left,model.right],[3,1,2]);
  assert.equal(model.verified.length,1);
  assert.equal(V.against(model.proof,revised).current,true);
  assert.equal(V.against(model.proof,after).current,false);
  for(const mutate of [
    q=>q.prime=4,q=>q.prime=2,q=>q.prime='3',q=>q.values.pop(),
    q=>q.values[0].value=1,q=>q.values[0].value=-1,q=>q.values[0].value=NaN,
    q=>q.values[0].value=3,q=>q.values.push(q.values[0]),q=>q.verified=true,
    q=>q.assumptions=proof.assumptions,q=>q.assumptions.push(q.assumptions[0]),
    q=>q.start=q.end,q=>q.end.inputs=[]]){
    const f=structuredClone(model.proof);mutate(f);
    assert.equal(K.check(f).valid,false,mutate.toString());
  }
  const extra=structuredClone(revised);
  extra.theory.rules.push({...after.theory.rules[0],name:'Additional equation',id:'second'});
  assert.deepEqual(V.against(model.proof,extra).changed,['second']);
  assert.equal(R.inTheory(before,extra).status,'equal');
  const omitted=structuredClone(model.proof);omitted.assumptions=[];
  assert.equal(K.check(omitted).valid,true);
  assert.equal(V.against(omitted,revised).current,false);
});
test('a scalar model alone cannot decide a braid relation in a quotient',()=>{
  const a=M.sample(),b=M.apply(a,{type:'flip',id:'beta'});
  const {before}=C.unpack(sample('Recorded-idempotence.weave-recording'))[0];
  const active=structuredClone(a);
  active.math.objects.push(...before.math.objects);
  active.math.generators.push(...before.math.generators);
  Object.assign(active.geometry.labels,before.geometry.labels);
  active.theory=before.theory;
  assert.equal(R.decide(a,b).status,'disproved');
  const check=R.inTheory(a,b,active);
  assert.equal(check.status,'unknown');assert.match(check.reason,/scalar/);
});
test('standalone graph binding fails closed on malformed or future mathematics',()=>{
  const {before,after}=C.unpack(sample('Recorded-idempotence.weave-recording'))[0];
  const {proof}=R.inTheory(before,after);
  assert.equal(V.against(proof,after).current,true);
  for(const mutate of [
    d=>delete d.format,d=>d.format='weave/2',d=>d.math.claim=true,
    d=>d.math.nodes[0].implicitSwap=true,d=>d.math.wires[0].implicitTwist=true,
    d=>d.math.generators[0].op=null,d=>d.math.objects[0].dual=null,
    d=>d.theory.format='weave-theory/2',d=>d.theory.rules.push(d.theory.rules[0]),
    d=>d.theory.rules[0].left.steps[0].condition='never',
    d=>d.theory.rules[0].format='weave-rule/0']){
    const x=structuredClone(after);mutate(x);
    const check=V.against(proof,x);
    assert.ok(check.valid&&!check.current,mutate.toString());
  }
  const mathOnly=structuredClone(after);delete mathOnly.geometry;
  assert.equal(V.against(proof,mathOnly).current,true);
});
test('state and effect interchange preserves tensor maps in an independent finite-dimensional model',()=>{
  // Each object is F_7². Explicitly evaluate tensors and composition on
  // all basis vectors. The reference evaluator never reorders any maps.
  let seed=7254;
  const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor((seed/2**32)*n);};
  const X=n=>Array(n).fill('X'),generators=[],maps=new Map();
  for(let a=0;a<=2;a++)for(let b=0;b<=2;b++){
    const id='g'+a+b;generators.push({id,inputs:X(a),outputs:X(b)});
    maps.set(id,Array.from({length:2**a},()=>Array.from({length:2**b},()=>1+rand(6))));
  }
  const env=K.signature({objects:['X'],generators});
  function evaluate(t){
    const parts=[];
    for(let basis=0;basis<2**t.inputs.length;basis++){
      let row=Array(2**t.inputs.length).fill(0);row[basis]=1;
      for(const {at:k,generator:id} of t.steps){
        const matrix=maps.get(id),m=matrix.length,n=matrix[0].length;
        const out=Array(row.length*n/m).fill(0),stride=2**k;
        for(let i=0;i<row.length;i++)if(row[i]){
          const prefix=i%stride,local=Math.floor(i/stride)%m,suffix=Math.floor(i/stride/m);
          for(let j=0;j<n;j++){
            const z=prefix+stride*(j+suffix*n);
            out[z]=(out[z]+row[i]*matrix[local][j])%7;
          }
        }
        row=out;
      }
      parts.push(row);
    }
    return parts;
  }
  for(let i=0;i<300;i++){
    let n=rand(4);
    const t={inputs:X(n),steps:[]};
    for(let j=0;j<14;j++){
      const a=rand(Math.min(2,n)+1),b=rand(Math.min(2,5-n+a)+1);
      t.steps.push({at:rand(n-a+1),generator:'g'+a+b});
      n+=b-a;
    }
    t.outputs=X(n);
    const [inputs,word,outputs]=K.normal(env,t);
    const after={inputs,steps:word.map(([at,generator])=>({at,generator})),outputs};
    K.typed(env,after);assert.deepEqual(evaluate(t),evaluate(after));
  }
});
