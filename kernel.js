'use strict';
// Weave verification kernel. Pure data in, no graph editing, rendering, I/O or
// imports.  The proof producer is untrusted.  Read check() from the bottom up.
var Kernel = (() => {
  const version = 'weave-proof/1', separation = 'weave-separation/1';
  const limit = Object.freeze({strands:1024, operations:2048, steps:256,
    total:65536, symbols:4096, artinLetters:32768, artinWork:2000000});
  const insist = (ok,why) => { if(!ok) throw Error(why); };
  const eq = (a,b) => JSON.stringify(a)===JSON.stringify(b);
  const count = (v,n=limit.operations) => Number.isSafeInteger(v) && v>=0 && v<=n;
  const list = (xs,n) => { insist(Array.isArray(xs)&&xs.length<=n,'Missing list or kernel size limit.'); return xs; };
  function fields(o,keys) {
    insist(o && Object.getPrototypeOf(o)===Object.prototype &&
      Object.keys(o).length===keys.length && keys.every(k=>Object.hasOwn(o,k)),
      'Expected exactly the fields '+keys.join(', ')+'.');
  }
  function symbol(x) {
    insist(typeof x==='string' && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(x) && !(x in Object.prototype),'Bad symbol ID.');
    return x;
  }
  // Each switch adds a named, standard structure.  An optional unitary twist
  // is a separate compatibility condition, never a consequence of a dagger.
  const defaults=Object.freeze({format:'weave-structures/1',dagger:false,pivotal:false,twist:'none',unitaryTwist:false});
  function structures(value) {
    fields(value,Object.keys(defaults));
    const {format,dagger,pivotal,twist,unitaryTwist}=value;
    insist(format===defaults.format&&[dagger,pivotal,unitaryTwist].every(b=>typeof b==='boolean')&&
      ['none','balanced','ribbon'].includes(twist),'Invalid structure choices.');
    insist(!unitaryTwist||dagger&&twist!=='none','A unitary twist requires both dagger and twist.');
    return {format,dagger,pivotal,twist,unitaryTwist};
  }
  function validateMaps(env) {
    const {structure:s,gens,levels}=env;
    const unique=new Set();
    const twice=(x,y)=>{
      const a=levels.get(x),b=levels.get(y);
      return a&&b&&a.base===b.base&&a.power+2===b.power;
    };
    for(const g of gens.values()){
      if(!g.op)continue;
      const {kind,inverse,of}=g.op;
      const {inputs:a,outputs:b}=g;
      insist(!g.bend,'A map cannot have two structural roles.');
      let key;
      if(kind==='twist'||kind==='pivotal'){
        fields(g.op,['kind','inverse']);
        insist(typeof inverse==='boolean','Specify the direction of the structural map.');
        if(kind==='twist')insist(s.twist!=='none'&&a.length>=1&&eq(a,b),'A twist is an automorphism of its specified tensor word.');
        else insist(s.pivotal&&a.length===1&&b.length===1&&
          (inverse?twice(b[0],a[0]):twice(a[0],b[0])),'A pivotal map must go from X to Xᴿᴿ or back.');
        g.op={kind,inverse};
        key=[kind,inverse,...a];
      }else{
        fields(g.op,['kind','of']);
        const f=gens.get(symbol(of));
        insist(f,'A derived map must reference a declared map.');
        if(kind==='adjoint'){
          insist(s.dagger&&f.op?.kind!=='adjoint'&&!(s.unitaryTwist&&f.op?.kind==='twist')&&
            eq(a,f.outputs)&&eq(b,f.inputs),'Adjoints reverse the boundary. Double adjoints reduce and unitary twists invert.');
        }else if(kind==='double-dual'){
          insist(s.pivotal&&a.length===1&&b.length===1&&f.inputs.length===1&&f.outputs.length===1&&
            twice(f.inputs[0],a[0])&&twice(f.outputs[0],b[0]),'Expected the double right dual of a unary map.');
        }else throw Error('Unknown map constructor.');
        g.op={kind,of};
        key=[kind,of];
        // Do not accept circular definitions, even if their arities agree.
        let t=f,depth=0;
        while(t?.op&&Object.hasOwn(t.op,'of')){
          insist(++depth<=64,'Cycle or excessive depth in derived maps.');
          t=gens.get(t.op.of);
        }
      }
      const k=JSON.stringify(key);
      insist(!unique.has(k),'Duplicate structural map.');unique.add(k);
    }
    return env;
  }
  function describe(env){
    const s=env.structure,labels=[];
    if(s.dagger)labels.push('dagger (unitary braiding)');
    if(s.pivotal)labels.push('pivotal');
    if(s.twist!=='none')labels.push(s.twist);
    if(s.unitaryTwist)labels.push('unitary twist');
    if([...env.levels.values()].some(v=>v.power!==0)&&!s.pivotal&&s.twist!=='ribbon')labels.push('rigid');
    labels.push('braided');
    return labels.join(' ');
  }
  function signature(sig) {
    const chosen=Object.hasOwn(sig,'structure');
    fields(sig,['objects','generators',...(chosen?['structure']:[])]);
    const structure=chosen?structures(sig.structure):defaults;
    const objects=new Set(), gens=new Map();
    const types=ts=>list(ts,limit.strands).map(t=>{
      insist(objects.has(t),'Unknown object in a tensor word.'); return t;
    });
    // A^k denotes iterated right (positive) or left (negative) duals.
    // A^1 and A^-1 have distinct identities. No pivotal quotient is taken.
    const levels=new Map(),positions=new Set(),turns=new Set();
    for(const o of list(sig.objects,limit.symbols)){
      const plain=typeof o==='string';
      if(!plain)fields(o,['id','base','power']);
      const id=symbol(plain?o:o.id),base=plain?id:symbol(o.base),power=plain?0:o.power;
      insist(plain||Number.isSafeInteger(power)&&power!==0&&Math.abs(power)<=10000,'Invalid dual level.');
      insist(!objects.has(id)&&!positions.has(base+':'+power),'Repeated object or dual level.');
      objects.add(id);levels.set(id,{base,power});positions.add(base+':'+power);
    }
    for(const {base} of levels.values())insist(levels.get(base)?.power===0,'A dual must have a primal base.');
    for(const g of list(sig.generators,limit.symbols)){
      fields(g,['id','inputs','outputs',...(Object.hasOwn(g,'bend')?['bend']:[]),...(Object.hasOwn(g,'op')?['op']:[])]);
      insist(!objects.has(symbol(g.id))&&!gens.has(g.id),'Repeated symbol.');
      const def={id:g.id,inputs:types(g.inputs),outputs:types(g.outputs)};
      if(Object.hasOwn(g,'bend')){
        const cup=g.bend==='cup';
        insist(cup||g.bend==='cap','Unknown duality operation.');
        const pair=cup?[...def.outputs].reverse():def.inputs;
        insist(pair.length===2&&!(cup?def.inputs:def.outputs).length,'Expected a binary turn and the tensor unit.');
        const [a,b]=pair.map(x=>levels.get(x));
        insist(a.base===b.base&&b.power===a.power+1,'Evaluation uses consecutive duals, coevaluation the reverse order.');
        const key=g.bend+':'+pair[0];
        insist(!turns.has(key),'Repeated structural duality map.');turns.add(key);
        def.bend=g.bend;
      }
      if(Object.hasOwn(g,'op')){
        insist(g.op&&typeof g.op==='object','Bad map constructor.');
        def.op=g.op;
      }
      gens.set(g.id,def);
    }
    return validateMaps({types,gens,levels,structure});
  }
  const operation = (at,value) => typeof value==='string'?{at,generator:value}:{at,sign:value};
  const value = op => op.generator??op.sign;
  const arity = (env,v) => typeof v==='string'?env.gens.get(v).inputs.length:2;
  const coarity = (env,v) => typeof v==='string'?env.gens.get(v).outputs.length:2;
  // Terms are read top to bottom. Tensor positions are zero based at the
  // instant of use. Associativity and unitors are strict, identities implicit.
  function run(env,inputs,ops) {
    const f=env.types(inputs);
    for(const [i,op] of list(ops,limit.operations).entries()){
      const box=Object.hasOwn(op,'generator');
      fields(op,box?['at','generator']:['at','sign']);
      const k=op.at;
      insist(count(k,f.length),'Step outside the ordered frontier.');
      if(box){
        const g=env.gens.get(op.generator);
        insist(g && eq(g.inputs,f.slice(k,k+g.inputs.length)),'Generator input mismatch.');
        // The explicit cut k is the position of a nullary generator too.
        // The graph reader separately requires declared positions for sources.
        f.splice(k,g.inputs.length,...g.outputs);
        insist(f.length<=limit.strands,'Frontier too wide.');
      }else{
        insist((op.sign===1||op.sign===-1)&&k+1<f.length,'Expected an adjacent signed crossing.');
        [f[k],f[k+1]]=[f[k+1],f[k]];
      }
    }
    return f;
  }
  function typed(env,t){
    fields(t,['inputs','steps','outputs']);
    insist(eq(run(env,t.inputs,t.steps),env.types(t.outputs)),'Wrong output boundary.');
    return t;
  }
  const parallel=(a,b)=>eq(a.inputs,b.inputs)&&eq(a.outputs,b.outputs);
  const sameSteps=(a,b)=>a.steps.length===b.steps.length&&a.steps.every((v,i)=>
    v.at===b.steps[i].at&&value(v)===value(b.steps[i]));
  // An insertion sort by tensor interchange. If b is wholly to a's left,
  // do b first and shift a by the change in width. A source can also move
  // up on the right, adjusting its own cut across a. Never pass a source
  // through the interior of another operation's output block. Keep the
  // original index as a tag for the graph constructor, not for equality.
  function schedule(env,t) {
    typed(env,t);
    const word=[];
    for(const [index,op] of t.steps.entries()){
      const b=value(op),width=arity(env,b),delta=coarity(env,b)-width;
      let i=word.length,at=op.at;
      while(i){
        const [k,a,tag]=word[i-1],m=arity(env,a),n=coarity(env,a);
        if(width){
          if(!m||at+width>k)break;
          word[i]=[k+delta,a,tag];
        }else if(at<=k&&(at<k||m||n||(!delta&&b<a))){
          word[i]=[k+delta,a,tag];
        }else if(m&&at>=k+n){
          word[i]=word[i-1];at+=m-n;
        }else break;
        i--;
      }
      word[i]=[at,b,index];
    }
    return word;
  }
  function normal(env,t) {
    return [t.inputs,schedule(env,t).map(([at,v])=>[at,v]),t.outputs];
  }
  const identical=(env,a,b)=>eq(normal(env,a),normal(env,b));
  const empty=types=>({inputs:types,steps:[],outputs:types});
  const braid=(at,sign)=>({at,sign});
  // The two words of naturality. f and g are unary when both are present.
  // With one identity the other may be a non-empty block of any size.
  function natural(env,inputs,f,g,sign) {
    insist((f!==null||g!==null) && (sign===1||sign===-1),'Missing factor or crossing sign.');
    const factor=(id,x)=>{
      if(id===null)return {inputs:[x],outputs:[x]};
      const h=env.gens.get(id);
      insist(h&&h.inputs.length&&h.outputs.length,'Unknown or empty naturality factor.');
      return h;
    };
    const a=factor(f,inputs[0]), b=factor(g,inputs.at(-1));
    insist(eq(inputs,[...a.inputs,...b.inputs]),'Naturality boundary mismatch.');
    if(f&&g) insist([a,b].every(h=>h.inputs.length===1&&h.outputs.length===1),'Unsupported two-block slide.');
    const cross=(m,n)=>{
      const ops=[];
      for(let j=0;j<n;j++)for(let i=m-1;i>=0;i--)ops.push(braid(i+j,sign));
      return ops;
    };
    const tensor=(x,y)=>[...(x.id?[operation(0,x.id)]:[]),...(y.id?[operation(x.outputs.length,y.id)]:[])];
    const outputs=[...b.outputs,...a.outputs];
    return [
      {inputs,steps:[...tensor(a,b),...cross(a.outputs.length,b.outputs.length)],outputs},
      {inputs,steps:[...cross(a.inputs.length,b.inputs.length),...tensor(b,a)],outputs}
    ];
  }
  function laws(env,assumptions) {
    const axioms=new Map();
    for(const r of list(assumptions,limit.steps)){
      fields(r,['id','left','right']);
      insist(!axioms.has(symbol(r.id))&&parallel(typed(env,r.left),typed(env,r.right)),'Bad or repeated assumption.');
      axioms.set(r.id,r);
    }
    return axioms;
  }
  // A move specifies the instantiation, never an arbitrary replacement.
  // Each pair is constructed here, within the common typed environment.
  // Contravariant, identity on objects, strict monoidal. Reversing a
  // composite reverses time and preserves the tensor position of each step.
  function adjoint(env,t) {
    insist(env.structure.dagger,'Dagger has not been enabled.');
    typed(env,t);
    const steps=t.steps.slice().reverse().map(op=>{
      if(op.sign)return braid(op.at,-op.sign);
      const f=env.gens.get(op.generator);
      let id;
      if(f.op?.kind==='adjoint')id=f.op.of;
      else if(f.op?.kind==='twist'&&env.structure.unitaryTwist)
        id=[...env.gens.values()].find(g=>g.op?.kind==='twist'&&g.op.inverse!==f.op.inverse&&eq(g.inputs,f.inputs))?.id;
      else id=[...env.gens.values()].find(g=>g.op?.kind==='adjoint'&&g.op.of===f.id)?.id;
      insist(id,'The signature has no adjoint for '+f.id+'.');
      return operation(op.at,id);
    });
    return typed(env,{inputs:t.outputs,steps,outputs:t.inputs});
  }
  function structural(env,w,xs) {
    const map=(id,kind)=>{
      const f=env.gens.get(id);
      insist(f&&(!kind||f.op?.kind===kind),'Expected a declared '+(kind||'morphism')+' map.');
      return f;
    };
    const pair=(a,b)=>{
      const terms=[a,b].map(steps=>({inputs:xs,steps,outputs:run(env,xs,steps)}));
      insist(parallel(...terms),'The structural equation must be parallel.');
      return terms;
    };
    if(w.law==='map-inverse'){
      fields(w,['law','inputs','first','second']);
      const a=map(w.first),k=a.op?.kind;
      insist(k==='twist'||k==='pivotal','No inverse law for this map.');
      const b=map(w.second,k);
      insist(a.op.inverse!==b.op.inverse&&eq(a.inputs,xs)&&eq(a.inputs,b.outputs)&&eq(a.outputs,b.inputs),'Expected the inverse of the same component.');
      return pair([operation(0,a.id),operation(0,b.id)],[]);
    }
    if(w.law==='twist-naturality'||w.law==='pivotal-naturality'){
      const pivotal=w.law==='pivotal-naturality',k=pivotal?'pivotal':'twist';
      fields(w,['law','inputs','f','source','target',...(pivotal?['rr']:[])]);
      const f=map(w.f),s=map(w.source,k),t=map(w.target,k);
      insist(eq(xs,f.inputs)&&eq(xs,s.inputs)&&eq(f.outputs,t.inputs)&&s.op.inverse===t.op.inverse,'Wrong naturality components.');
      if(pivotal)insist(!s.op.inverse&&map(w.rr,'double-dual').op.of===f.id,'Pivotal naturality requires the actual double dual of f.');
      return pair([operation(0,f.id),operation(0,t.id)],[operation(0,s.id),operation(0,pivotal?w.rr:f.id)]);
    }
    if(w.law==='balance'){
      fields(w,['law','inputs','tensor','left','right']);
      const [t,l,r]=[w.tensor,w.left,w.right].map(id=>map(id,'twist'));
      insist(xs.length===2&&eq(t.inputs,xs)&&eq(l.inputs,[xs[0]])&&eq(r.inputs,[xs[1]])&&
        l.op.inverse===t.op.inverse&&r.op.inverse===t.op.inverse,'Balancing needs two matching components and their tensor.');
      const sign=t.op.inverse?-1:1;
      return pair([operation(0,t.id)],[operation(0,l.id),operation(1,r.id),braid(0,sign),braid(0,sign)]);
    }
    if(w.law==='ribbon'){
      fields(w,['law','inputs','turn','left','right']);
      const c=map(w.turn),l=map(w.left,'twist'),r=map(w.right,'twist');
      const cup=c.bend==='cup',word=cup?c.outputs:c.inputs;
      insist(env.structure.twist==='ribbon'&&c.bend&&eq(xs,c.inputs)&&eq(l.inputs,[word[0]])&&
        eq(r.inputs,[word[1]])&&l.op.inverse===r.op.inverse,'Ribbon compatibility needs a structural dual pair and matched twists.');
      return pair(...[l,r].map((g,i)=>cup?[operation(0,c.id),operation(i,g.id)]:[operation(i,g.id),operation(0,c.id)]));
    }
    throw Error('Unsupported structural law.');
  }
  function instantiate(env,axioms,w) {
    const xs=env.types(w.inputs),sign=w.sign;
    if(['map-inverse','pivotal-naturality','twist-naturality','balance','ribbon'].includes(w.law))return structural(env,w,xs);
    if(w.law==='axiom'||w.law==='dagger-axiom'){
      fields(w,['law','inputs','id']);
      const r=axioms.get(w.id),star=w.law==='dagger-axiom';
      insist(r&&eq(xs,star?r.left.outputs:r.left.inputs),'Undeclared assumption or incorrect boundary.');
      // The premise is always the original equation. Reconstruct both
      // adjoints here so a producer cannot smuggle in a derived assumption.
      return star?[adjoint(env,r.left),adjoint(env,r.right)]:[r.left,r.right];
    }
    if(w.law==='naturality'){
      fields(w,['law','inputs','f','g','sign']);
      return natural(env,xs,w.f,w.g,sign);
    }
    if(w.law==='snake'){
      fields(w,['law','inputs','cup','cap','side']);
      const unit=env.gens.get(w.cup),counit=env.gens.get(w.cap);
      insist(unit?.bend==='cup'&&counit?.bend==='cap'&&xs.length===1,'Snake needs structural cup and cap.');
      insist(eq(unit.outputs,[...counit.inputs].reverse()),'Mismatched unit and counit.');
      insist(w.side==='left'||w.side==='right','Choose the side of the inserted cup.');
      const at=w.side==='left'?0:1;
      insist(unit.outputs[at]===xs[0],'Wrong surviving strand of the snake.');
      return [{inputs:xs,steps:[operation(at,w.cup),operation(1-at,w.cap)],outputs:xs},empty(xs)];
    }
    insist(sign===1||sign===-1,'Bad crossing sign.');
    if(w.law==='cancel'){
      fields(w,['law','inputs','sign']);
      insist(xs.length===2,'Inverse cancellation requires two strands.');
      return [{inputs:xs,steps:[braid(0,sign),braid(0,-sign)],outputs:xs},empty(xs)];
    }
    if(w.law==='yang-baxter'){
      fields(w,['law','inputs','sign']);
      insist(xs.length===3,'Yang–Baxter requires three strands.');
      return [0,1].map(i=>({inputs:xs,outputs:[...xs].reverse(),steps:[i,1-i,i].map(j=>braid(j,sign))}));
    }
    throw Error('Unsupported law.');
  }
  function embed(env,domain,prefix,offset,local,suffix){
    const f=run(env,domain,prefix);
    insist(count(offset,f.length) && eq(f.slice(offset,offset+local.inputs.length),local.inputs),'Non-contiguous or ill-typed tensor context.');
    const middle=local.steps.map(op=>operation(op.at+offset,value(op)));
    const steps=[...prefix,...middle,...suffix];
    return {inputs:domain,steps,outputs:run(env,domain,steps)};
  }
  // Artin's faithful action of B_n on F_n. A signed integer is a free-group
  // letter. Concatenation performs exact adjacent inverse cancellation.
  function artin(n,word) {
    const image=Array.from({length:n},(_,i)=>[i+1]);
    let work=0;
    function conjugate(a,b,reverse){
      const z=[];
      function push(x){
        insist(++work<=limit.artinWork,'Braid calculation exceeded its work limit.');
        if(z.at(-1)===-x)z.pop();else z.push(x);
        insist(z.length<=limit.artinLetters,'Free group image too long.');
      }
      function append(xs,inv){
        if(inv)for(let i=xs.length-1;i>=0;i--)push(-xs[i]);else for(const x of xs)push(x);
      }
      append(a,reverse);append(b,false);append(a,!reverse);
      return z;
    }
    for(const {at:k,sign} of word){
      const a=image[k], b=image[k+1];
      if(sign===1)[image[k],image[k+1]]=[conjugate(a,b,false),a];
      else [image[k],image[k+1]]=[b,conjugate(b,a,true)];
    }
    return image;
  }
  // Transport every unary generator back along its strand using naturality.
  // Keep the ordered list per input and the underlying uncoloured braid.
  function cables(env,t) {
    const order=t.inputs.map((_,i)=>i), paths=order.map(()=>[]), braid=[];
    for(const op of t.steps){
      const k=op.at;
      if(op.generator){
        const g=env.gens.get(op.generator);
        if(g.inputs.length!==1||g.outputs.length!==1)return null;
        paths[order[k]].push(op.generator);
      }else{
        [order[k],order[k+1]]=[order[k+1],order[k]];
        braid.push(op);
      }
    }
    return {order,paths,braid};
  }
  function decide(env,a,b){
    const na=normal(env,a),nb=normal(env,b);
    if(!parallel(a,b))return {status:'unknown',reason:'Different ordered boundaries. The terms are not parallel.'};
    if(eq(na,nb))return {status:'equal',law:'interchange',reason:'The ordered terms agree up to strict units, associativity and tensor interchange.'};
    if([a,b].some(t=>t.steps.some(step=>env.gens.get(step.generator)?.op)))
      return {status:'unknown',reason:'Use checked structural moves or a chain of certificates. Ordinary braid invariants alone omit these structure laws.'};
    const distinct=(invariant,left,right,reason)=>({status:'disproved',invariant,left,right,reason});
    // The target is the one-object strict symmetric category with endomorphism
    // monoid N^(generators) under addition. Every crossing maps to zero.
    // Structural cups and caps map to zero. They can disappear by snake.
    const counts=t=>t.steps.map(op=>op.generator).filter(id=>id&&!env.gens.get(id).bend).sort();
    const x=counts(a),y=counts(b);
    if(!eq(x,y)){
      const c=new Map();
      for(const id of x)c.set(id,(c.get(id)||0)+1);
      for(const id of y)c.set(id,(c.get(id)||0)-1);
      const id=[...c.keys()].find(k=>c.get(k));
      const m=x.filter(k=>k===id).length,n=y.filter(k=>k===id).length;
      return distinct('generator-count',{id,count:m},{id,count:n},'Generator '+id+' occurs '+m+' vs '+n+' times. Every free law preserves its count.');
    }
    const p=cables(env,a),q=cables(env,b);
    if(!p||!q)return {status:'unknown',reason:'No witness found by interchange or generator counts. A chain of checked local moves may still establish equality.'};
    if(!eq(p.order,q.order))return distinct('permutation',p.order,q.order,'Different permutations of the input strands.');
    if(!eq(p.paths,q.paths)){
      const i=p.paths.findIndex((path,j)=>!eq(path,q.paths[j]));
      return distinct('strand-labels',{input:i,labels:p.paths[i]},{input:i,labels:q.paths[i]},'Different generator sequences on input '+(i+1)+'.');
    }
    const u=artin(a.inputs.length,p.braid),v=artin(b.inputs.length,q.braid);
    const i=u.findIndex((z,j)=>!eq(z,v[j]));
    if(i!==-1)return distinct('artin',{basis:i+1,image:u[i]},{basis:i+1,image:v[i]},'The two braids send x'+(i+1)+' to different reduced words in the free group.');
    return {status:'equal',law:'artin',reason:'The ordered generators along each strand agree. The braids induce identical automorphisms of the free group by Artin’s faithful action.'};
  }
  // A *countermodel* in the given presentation, as opposed to a negative
  // invariant in the free category. There is one object I. Composition and
  // tensor are multiplication of residues, and each structural map is 1.
  // Dagger and taking duals act identically on these commuting scalars.
  const model='weave-model/1';
  function checkModel(proof){
    fields(proof,['format','signature','start','end','assumptions','prime','values']);
    const env=signature(proof.signature),p=proof.prime;
    insist([2,3,5,7,11].includes(p),'Choose one of the supported prime fields.');
    const a=typed(env,proof.start),b=typed(env,proof.end);
    insist(parallel(a,b),'Countermodels require parallel terms.');
    const axioms=laws(env,proof.assumptions);
    const assigned=new Map();
    for(const row of list(proof.values,limit.symbols)){
      fields(row,['id','value']);
      const g=env.gens.get(row.id);
      insist(g&&!g.op&&!g.bend&&!assigned.has(row.id)&&count(row.value,p-1),'Invalid or repeated scalar assignment.');
      assigned.set(row.id,row.value);
    }
    for(const g of env.gens.values())insist(g.op||g.bend||assigned.has(g.id),'Assign every generating map a scalar.');
    function scalar(g){
      if(g.op?.of)return scalar(env.gens.get(g.op.of));
      return g.op||g.bend?1:assigned.get(g.id);
    }
    const evaluate=t=>t.steps.reduce((v,op)=>op.sign?v:v*scalar(env.gens.get(op.generator))%p,1);
    const verified=[];
    for(const r of axioms.values()){
      const value=evaluate(r.left);
      insist(value===evaluate(r.right),'This model fails the equation '+r.id+'.');
      verified.push({id:r.id,value});
    }
    const left=evaluate(a),right=evaluate(b);
    insist(left!==right,'The proposed assignment does not distinguish these terms.');
    return {valid:true,status:'disproved',category:describe(env),scope:'presentation',invariant:'finite-scalars',
      prime:p,left,right,values:proof.values,verified,assumptions:[...axioms.keys()],
      reason:'In the one-object scalar category over F'+p+' the two sides evaluate to '+left+' and '+right+'. All '+axioms.size+' declared equations hold.'};
  }
  // An optional one-based focus exposes the reconstructed inference only
  // after the entire derivation, including its conclusion, has checked.
  function audit(proof,focus) {
    let position=0,detail;
    try{
      if(focus!==undefined)insist(proof?.format===version&&count(focus,limit.steps)&&focus>0&&focus<=proof.steps?.length,
        'Select a step of an equality certificate, counting from one.');
      if(proof?.format===model)return checkModel(proof);
      const negative=proof?.format===separation;
      fields(proof,negative?['format','signature','start','end','invariant']:['format','signature','assumptions','start','steps','end']);
      insist(negative||proof.format===version,'Unsupported proof version.');
      const env=signature(proof.signature);
      const start=typed(env,proof.start),end=typed(env,proof.end);
      const category=describe(env);
      insist(parallel(start,end),'The two sides do not have the same ordered boundary.');
      if(negative){
        const verdict=decide(env,start,end);
        insist(verdict.status==='disproved'&&proof.invariant===verdict.invariant,'No such separating invariant.');
        return {valid:true,scope:'free',category,...verdict};
      }
      const axioms=laws(env,proof.assumptions),used=new Set(),trace=[];
      let current=start,work=0;
      for(const item of list(proof.steps,limit.steps)){
        position++;
        const w=item.rule,prior=current;
        if(w.law==='artin'||w.law==='interchange'){
          fields(item,['rule','result']);fields(w,['law']);
          const result=typed(env,item.result);
          if(w.law==='interchange')insist(identical(env,current,result),'The two terms do not agree by interchange.');
          else {
            const claim=decide(env,current,result);
            insist(claim.status==='equal'&&claim.law==='artin','Artin comparison failed. Use interchange for identical ordered terms.');
          }
          if(position===focus)detail={step:position,law:w.law,before:prior,after:result};
          current=result;
        }else{
          fields(item,['rule','prefix','suffix','offset','reverse']);
          const {prefix,suffix,offset,reverse}=item;
          insist(typeof reverse==='boolean','Expected a direction.');
          list(prefix,limit.operations);list(suffix,limit.operations);
          const pair=instantiate(env,axioms,w);
          if(reverse)pair.reverse();
          const [from,to]=pair.map(t=>embed(env,start.inputs,prefix,offset,t,suffix));
          insist(identical(env,from,current),'This law does not match the previous term in this context.');
          insist(parallel(from,to),'Replacement changed the external boundary.');
          if(position===focus){
            const here=run(env,start.inputs,prefix),left=here.slice(0,offset),right=here.slice(offset+pair[0].inputs.length);
            detail={step:position,law:w.law,before:prior,after:to,
              local:{before:pair[0],after:pair[1]},context:{prefix,left,right,suffix,offset},
              ...(!sameSteps(prior,from)?{reordered:from}:{})};
          }
          if(w.law==='axiom'||w.law==='dagger-axiom')used.add(w.id);
          current=to;
        }
        work+=current.steps.length;
        insist(work<=limit.total,'Proof exceeds the total work limit.');
        trace.push({step:position,law:w.law,...(w.id?{id:w.id}:{}),reverse:item.reverse||false,offset:item.offset??0});
      }
      insist(identical(env,current,end),'Final term differs from the claimed conclusion.');
      insist(used.size===axioms.size,'The assumption list includes an unused equation.');
      if(detail&&focus===position&&!sameSteps(current,end))detail.conclusion=end;
      return {valid:true,status:'equal',category,scope:used.size?'conditional':'free',assumptions:[...used],trace,...(detail?{detail}:{})};
    }catch(e){
      return {valid:false,status:'unknown',step:position,reason:e.message};
    }
  }
  const check=proof=>audit(proof);
  const explain=(proof,step)=>audit(proof,step===undefined?null:step);
  function compare(sig,start,end) {
    try{
      const env=signature(sig),d=decide(env,start,end);
      if(d.status==='unknown')return d;
      const proof=d.status==='disproved'?
        {format:separation,signature:sig,start,end,invariant:d.invariant}:
        {format:version,signature:sig,start,assumptions:[],steps:[{rule:{law:d.law},result:end}],end};
      const result=check(proof);
      insist(result.valid,result.reason);
      return {...d,scope:'free',proof};
    }catch(e){return {status:'unknown',reason:e.message};}
  }
  return Object.freeze({version,separation,model,limit,check,explain,compare,signature,typed,schedule,normal,identical,structures,defaults,describe,adjoint,structural});
})();
if(typeof module==='object')module.exports=Kernel;
