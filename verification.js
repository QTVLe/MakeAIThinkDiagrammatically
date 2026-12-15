'use strict';
// Read-only bridge. Reconstruct a term directly from the ordered port graph.
// Deliberately independent of Rules.derive, the pattern finder and renderer.
var Verification=((K)=>{
  const insist=(ok,message)=>{if(!ok)throw Error(message);};
  const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
  const sym=id=>typeof id==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(id)&&!(id in Object.prototype);
  const copy=t=>({inputs:[...t.inputs],steps:t.steps.map(s=>Object.hasOwn(s,'generator')?{at:s.at,generator:s.generator}:{at:s.at,sign:s.sign}),outputs:[...t.outputs]});
  const byId=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
  function record(x,required,optional=[]){
    insist(x&&Object.getPrototypeOf(x)===Object.prototype&&required.every(k=>Object.hasOwn(x,k))&&
      Object.keys(x).every(k=>required.includes(k)||optional.includes(k)),'Unsupported or missing mathematical field.');
  }
  function signature(m){
    insist(Array.isArray(m.objects)&&Array.isArray(m.generators)&&m.objects.length<=K.limit.symbols&&m.generators.length<=K.limit.symbols,'Invalid signature lists.');
    const objects=m.objects.map(o=>{
      record(o,['id'],['dual']);
      if(!Object.hasOwn(o,'dual'))return {id:o.id};
      record(o.dual,['base','power']);
      return {id:o.id,base:o.dual.base,power:o.dual.power};
    }).sort(byId).map(o=>Object.hasOwn(o,'base')?o:o.id);
    const generators=m.generators.map(g=>{
      record(g,['id','inputs','outputs'],['bend','op']);
      insist(Array.isArray(g.inputs)&&Array.isArray(g.outputs),'Malformed generator boundary.');
      const out={id:g.id,inputs:[...g.inputs],outputs:[...g.outputs]};
      if(Object.hasOwn(g,'bend'))out.bend=g.bend;
      if(Object.hasOwn(g,'op')){
        const op=g.op;
        const field=Object.hasOwn(op,'of')?'of':'inverse';
        record(op,['kind',field]);out.op={kind:op.kind,[field]:op[field]};
      }
      return out;
    }).sort(byId);
    return {...(Object.hasOwn(m,'structure')?{structure:K.structures(m.structure)}:{}),objects,generators};
  }
  const compatible=(small,large)=>same(small.structure||K.defaults,large.structure||K.defaults)&&['objects','generators'].every(k=>small[k].every(x=>large[k].some(y=>same(x,y))));
  function common(a,b){
    if(compatible(a,b))return b;
    if(compatible(b,a))return a;
    throw Error('The two drawings use different typed signatures.');
  }
  const assumption=r=>({id:r.id,left:copy(r.left),right:copy(r.right)});
  const invalid=reason=>({valid:false,status:'unknown',reason});
  function graph(m){
    record(m,['objects','generators','inputs','outputs','nodes','wires'],['structure','initialRow']);
    const sig=signature(m),env=K.signature(sig),nodes=new Map(),edges=new Map();
    const taken=new Set([...env.levels.keys(),...env.gens.keys()]);
    const claim=id=>{insist(sym(id)&&!taken.has(id),'Invalid or duplicate ID.');taken.add(id);};
    insist(Array.isArray(m.nodes)&&Array.isArray(m.wires)&&m.nodes.length<=2*K.limit.strands+K.limit.operations,'Graph exceeds the kernel limits.');
    const sources=[],placements=[],anchors=[];
    for(const n of m.nodes){
      claim(n.id);
      if(n.kind==='box')record(n,['kind','id','generator'],['pivot','sourceAt']);
      else if(n.kind==='braid')record(n,['kind','id','types','sign']);
      else record(n,['kind','id','object']);
      let shape;
      switch(n.kind){
        case 'box': shape=env.gens.get(n.generator);break;
        case 'input': shape={inputs:[],outputs:[n.object]};break;
        case 'output': shape={inputs:[n.object],outputs:[]};break;
        case 'braid':
          insist([1,-1].includes(n.sign)&&Array.isArray(n.types)&&n.types.length===2,'Unknown crossing sign or arity.');
          shape={inputs:n.types,outputs:[...n.types].reverse()};break;
      }
      insist(shape,'Unknown generating morphism or occurrence.');
      const ins=env.types(shape.inputs),outs=env.types(shape.outputs);
      const v={n,ins,outs,incoming:ins.map(()=>null),outgoing:outs.map(()=>null)};
      nodes.set(n.id,v);
      if(Object.hasOwn(n,'pivot')){
        insist(!shape.inputs.length&&n.kind==='box'&&!Object.hasOwn(n,'sourceAt')&&Array.isArray(n.pivot)&&n.pivot.length===2&&
          sym(n.pivot[0])&&[0,1].includes(n.pivot[1]),'Invalid placement of a state.');
        anchors.push(v);
      }else if(n.kind==='box'&&!ins.length){
        sources.push(v);
      }else insist(!Object.hasOwn(n,'sourceAt'),'Unexpected source position.');
    }
    function boundary(side){
      const ids=m[side+'s'];
      insist(Array.isArray(ids)&&ids.length===new Set(ids).size&&ids.length===[...nodes.values()].filter(v=>v.n.kind===side).length&&
        ids.every(k=>nodes.get(k)?.n.kind===side),'Bad ordered '+side+' boundary.');
      return env.types(ids.map(k=>nodes.get(k).n.object));
    }
    const inputs=boundary('input'),outputs=boundary('output');
    if(Object.hasOwn(m,'initialRow')){
      const remaining=new Map(sources.map(v=>[v.n.id,v]));
      let k=0,input=0;
      insist(Array.isArray(m.initialRow)&&remaining.size>0&&m.initialRow.length===inputs.length+remaining.size,'Wrong initial row length.');
      for(const id of m.initialRow){
        const v=remaining.get(id);
        if(v){
          insist(!Object.hasOwn(v.n,'sourceAt'),'Conflicting source placements.');
          remaining.delete(id);placements.push({v,at:k});k+=v.outs.length;
        }else{
          insist(input<inputs.length&&id===m.inputs[input++],'Unknown, repeated or reordered input on the initial row.');k++;
        }
      }
      insist(!remaining.size&&input===inputs.length,'Incomplete initial row.');
    }else if(sources.length){
      insist(sources.length===1,'Review the left-to-right order of the starts in the initial row.');
      const v=sources[0],at=v.n.sourceAt;
      if(inputs.length)insist(v.outs.length&&Number.isInteger(at)&&at>=0&&at<=inputs.length,'Choose the input gap of the state.');
      else insist(!Object.hasOwn(v.n,'sourceAt'),'Unexpected gap in an empty domain.');
      placements.push({v,at:at??0});
    }
    function port(pair,side,id){
      insist(Array.isArray(pair)&&pair.length===2&&Number.isInteger(pair[1]),'Bad port.');
      const v=nodes.get(pair[0]),i=pair[1];
      insist(v&&i>=0&&i<v[side].length&&v[side][i]===null,'Unknown or reused port.');
      v[side][i]=id;
      return (side==='incoming'?v.ins:v.outs)[i];
    }
    for(const w of m.wires){
      record(w,['id','from','to']);
      claim(w.id);
      const type=port(w.from,'outgoing',w.id);
      insist(type===port(w.to,'incoming',w.id),'Wire joins different object types.');
      edges.set(w.id,{type,from:w.from[0],to:w.to[0]});
    }
    for(const v of nodes.values())insist(!v.incoming.includes(null)&&!v.outgoing.includes(null),'Connect all open ports to check this term.');
    for(const v of anchors)insist(edges.has(v.n.pivot[0]),'The wire locating this state was disconnected. Reposition the state.');
    const initial=m.inputs.map(k=>nodes.get(k).outgoing[0]);
    const final=m.outputs.map(k=>nodes.get(k).incoming[0]);
    const operations=[...nodes.values()].filter(v=>['box','braid'].includes(v.n.kind));
    insist(operations.length<=K.limit.operations,'Too many occurrences.');
    // A chosen set is processed before the next set, each in the leftmost
    // available order. It may be used to expose a proposed contiguous cut.
    function sequence(groups=[]){
      const front=[...initial],steps=[],order=[],cuts=[],unused=new Set(operations.map(v=>v.n.id));
      let sourceIndex=0;
      // An initial tensor row fixes the relative positions of sources.
      // During factorization we can emit an independent source on the
      // right first. Subtract widths on its left which have not yet been
      // inserted. This only proposes a cut. The kernel must still match
      // both embedded terms to the original ordered graphs by interchange.
      let scheduled=placements;
      if(groups.length&&placements.length>1){
        const rank=id=>{
          const index=groups.findIndex(g=>g.has(id));
          return index===-1?groups.length:index;
        };
        scheduled=placements.map(({v,at},i)=>{
          const group=rank(v.n.id);
          for(let j=0;j<i;j++)if(rank(placements[j].v.n.id)>group)at-=placements[j].v.outs.length;
          return {v,at,group};
        }).sort((a,b)=>a.group-b.group);
      }
      function take(v,k){
        const n=v.n;
        insist(unused.delete(n.id),'Repeated occurrence.');
        steps.push(n.kind==='box'?{at:k,generator:n.generator}:{at:k,sign:n.sign});
        order.push(n.id);
        front.splice(k,v.ins.length,...v.outgoing);
        insist(front.length<=K.limit.strands,'Frontier too wide.');
      }
      for(const ids of [...groups,unused]){
        const pending=new Set(ids);
        cuts.push({front:[...front],index:steps.length});
        while(pending.size){
          if(sourceIndex<scheduled.length){
            const {v,at}=scheduled[sourceIndex++];
            insist(pending.delete(v.n.id),'The declared initial row must precede this context.');
            take(v,at);continue;
          }
          const waiting=anchors.find(v=>pending.has(v.n.id)&&front.includes(v.n.pivot[0]));
          if(waiting){
            const [key,side]=waiting.n.pivot;
            pending.delete(waiting.n.id);take(waiting,front.indexOf(key)+side);continue;
          }
          let found=false;
          for(let k=0;k<front.length;k++){
            if(anchors.some(v=>unused.has(v.n.id)&&v.n.pivot[0]===front[k]))continue;
            const id=edges.get(front[k]).to;
            if(!pending.has(id))continue;
            const v=nodes.get(id);
            if(!v.incoming.every((w,i)=>w===front[k+i]))continue;
            take(v,k);pending.delete(id);found=true;break;
          }
          insist(found,'No ordered cut. Check for a cycle, skipped strand or unmarked crossing.');
        }
      }
      insist(same(front,final),'The ordered output boundary is inconsistent.');
      const term=K.typed(env,{inputs,steps,outputs});
      return {term,order,cuts};
    }
    return {sig,env,nodes,edges,sources,anchors,initial,sequence};
  }
  // A state may be inserted immediately beside a specified live wire. A gap
  // relative to a wire survives layout, unlike a guessed x coordinate.
  function ordered(d){
    const g=graph(d.math),{term,order}=g.sequence();
    const front=[...g.initial];
    return {term,events:order.map((id,i)=>{
      const v=g.nodes.get(id),before=[...front],offset=term.steps[i].at;
      front.splice(offset,v.ins.length,...v.outgoing);
      return {id,kind:v.n.kind,inputs:v.ins,outputs:v.outs,before,after:[...front],offset};
    })};
  }
  function read(d){
    insist(d?.format==='weave/1','Expected a weave/1 mathematical graph.');
    const g=graph(d.math);
    return {signature:g.sig,term:g.sequence().term};
  }
  function inspect(d){
    try{
      const {signature,term}=read(d);
      return {valid:true,status:'typed',category:K.describe(K.signature(signature)),signature,term,operations:term.steps.length};
    }catch(e){return invalid(e.message);}
  }
  // Proof production. A bad schedule or a lying move descriptor can only
  // yield a rejected proof. Kernel.check reconstructs both sides from scratch.
  function factor(g,ids,entries) {
    const region=new Set(ids),prefix=new Set(),queue=[...entries];
    for(const source of g.sources)if(!region.has(source.n.id))prefix.add(source.n.id);
    while(queue.length){
      const k=g.edges.get(queue.pop()).from,v=g.nodes.get(k);
      if(v.n.kind==='input'||prefix.has(k))continue;
      insist(!region.has(k),'A cut cannot re-enter its own region.');
      prefix.add(k);queue.push(...v.incoming);
    }
    if(g.anchors.length){
      for(const k of g.sequence().order){
        if(region.has(k))break;
        prefix.add(k);
      }
    }
    const {term,cuts}=g.sequence([prefix,region]);
    const top=cuts[1],bottom=cuts[2],wires=new Set(entries);
    const offset=entries.length?top.front.findIndex(k=>wires.has(k)):0;
    const selected=top.front.slice(offset,offset+entries.length);
    insist(offset>=0 && selected.length===entries.length && selected.every(k=>wires.has(k)),'The input cut skips a strand.');
    const inputs=selected.map(k=>g.edges.get(k).type);
    return {prefix:term.steps.slice(0,top.index),suffix:term.steps.slice(bottom.index),offset,inputs};
  }
  function instance(g,w){
    let entries=w.entries;
    if(!entries){
      const ids=new Set(w.ids);
      entries=[...g.edges].filter(([,e])=>!ids.has(e.from)&&ids.has(e.to)).map(([k])=>k);
    }
    const {inputs,...context}=factor(g,w.ids,entries);
    const n=id=>g.nodes.get(id).n;
    let reverse=false,rule;
    if(w.component){
      rule={...w.component,inputs};
      reverse=w.direction==='reverse';
    }else if(w.rule==='snake'){
      rule={law:'snake',inputs,cup:n(w.cup).generator,cap:n(w.cap).generator,side:w.side};
    }else if(w.ruleId){
      reverse=w.direction==='reverse';
      rule={law:w.adjoint?'dagger-axiom':'axiom',id:w.ruleId,inputs};
    }else if(w.rule==='naturality'||w.rule==='block-naturality'){
      const pair=[null,null];
      if(w.rule==='naturality')for(const b of w.boxes)pair[b.i]=n(b.id).generator;
      else pair[w.left?0:1]=n(w.box).generator;
      reverse=w.direction==='up';
      rule={law:'naturality',inputs,f:pair[0],g:pair[1],sign:n(w.braid).sign};
    }else{
      if(w.rule==='yang-baxter')reverse=w.offsets[0]>w.offsets[1];
      rule={law:w.rule,inputs,sign:n(w.ids[0]).sign};
    }
    return {...context,rule,reverse};
  }
  function exact(proof) {
    const result=K.check(proof);
    insist(result.valid,'Kernel rejected the proposed step. '+result.reason);
    return proof;
  }
  function prove(before,after,w) {
    const g=graph(before.math),start=g.sequence().term,{term:end,signature:sig}=read(after);
    const combined=common(g.sig,sig);
    if(w.ruleId)insist(same(g.sig,sig)&&same(before.theory,after.theory),'The signature or assumptions changed.');
    const assumptions=[];
    if(w.ruleId){
      const r=before.theory?.rules.find(r=>r.id===w.ruleId);
      insist(r,'The named assumption is missing.');
      assumptions.push(assumption(r));
    }
    const item=w.rule==='interchange'?{rule:{law:'interchange'},result:end}:instance(g,w);
    return exact({format:K.version,signature:combined,start,steps:[item],assumptions,end});
  }
  function reverse(proof){
    const steps=[];
    let previous=proof.start;
    for(const s of proof.steps){
      if(s.result){
        // Whole-term interchange/Artin is used only as a single-step witness
        // here, so its previous term is known without trusting a stored state.
        insist(proof.steps.length===1,'Reverse individual steps before joining proofs.');
        steps.unshift({rule:s.rule,result:previous});previous=s.result;
      }else steps.unshift({...s,reverse:!s.reverse});
    }
    return exact({...proof,start:proof.end,steps,end:proof.start});
  }
  function join(proofs){
    insist(proofs.length,'No checked moves in this interval.');
    const {signature:sig,start}=proofs[0],env=K.signature(sig),steps=[],used=new Map();
    let end=start;
    for(const p of proofs){
      insist(p.format===K.version && same(p.signature,sig)&&K.identical(env,end,p.start),'A construction or theory edit interrupts this chain.');
      for(const r of p.assumptions){
        insist(!used.has(r.id)||same(used.get(r.id),r),'Different equations use the same ID.');
        used.set(r.id,r);
      }
      steps.push(...p.steps);end=p.end;
    }
    return exact({format:K.version,signature:sig,assumptions:[...used.values()],start,steps,end});
  }
  // Always distinguish the abstract statement from its relevance to this
  // drawing and this exact revision of the assumptions.
  function checkTheory(env,theory){
    if(theory===undefined)return;
    record(theory,['format','name','rules']);
    insist(theory.format==='weave-theory/1'&&Array.isArray(theory.rules)&&theory.rules.length<=K.limit.steps,'Invalid theory revision.');
    const ids=new Set(),names=new Set();
    for(const r of theory.rules){
      record(r,['format','name','id','left','right']);
      insist(r.format==='weave-rule/1'&&sym(r.id)&&!ids.has(r.id)&&typeof r.name==='string'&&!names.has(r.name),'Bad or ambiguous equation.');
      ids.add(r.id);names.add(r.name);
      K.typed(env,r.left);K.typed(env,r.right);
      insist(same(r.left.inputs,r.right.inputs)&&same(r.left.outputs,r.right.outputs),'Equation has different boundaries.');
    }
  }
  // Reading a term does not depend on geometry. Binding evidence to a
  // drawing additionally requires an unambiguous display of its ordered
  // endpoints. A math-only certificate still has no canvas dependency.
  function displayed(d){
    if(!Object.hasOwn(d,'geometry'))return;
    for(const side of ['inputs','outputs']){
      let prev=-Infinity;
      for(const id of d.math[side]){
        const x=d.geometry.nodes[id].x;
        insist(Number.isFinite(x)&&x>prev,'The pictured endpoints do not show the declared order.');
        prev=x;
      }
    }
  }
  function against(proof,d,step){
    const result=step===undefined?K.check(proof):K.explain(proof,step);
    if(!result.valid)return result;
    try{
      displayed(d);
      const {signature:sig,term}=read(d);
      const env=K.signature(sig);
      checkTheory(env,d.theory);
      const changed=(proof.assumptions||[]).filter(a=>{
        const r=d.theory?.rules.find(r=>r.id===a.id);
        return !r||!same(assumption(r),assumption(a));
      }).map(a=>a.id);
      if(proof.format===K.model){
        const asserted=new Set(proof.assumptions.map(r=>r.id));
        for(const rule of d.theory?.rules||[])if(!asserted.has(rule.id))changed.push(rule.id);
      }
      const pe=K.signature(proof.signature);
      const signatureMatches=compatible({structure:pe.structure,objects:[...pe.levels].map(([id,v])=>v.power?{id,...v}:id),generators:[...pe.gens.values()]},sig);
      const atStart=signatureMatches&&K.identical(env,term,proof.start);
      const atEnd=signatureMatches&&K.identical(env,term,proof.end);
      // Free separation need not descend to a quotient. In particular, even
      // when the end term matches, user equations may assert this very pair.
      // Only a presentation model that satisfies every live rule can refute
      // equality in that presentation. Free equalities remain sound there.
      const freeOnly=proof.format===K.separation&&!!d.theory?.rules.length;
      return {...result,signatureMatches,changed,atStart,atEnd,
        ...(freeOnly?{freeOnly:true,bindingReason:'This witness checks only the free theory. Check with current equations for the live presentation.'}:{}),
        current:atEnd&&!changed.length&&!freeOnly};
    }catch(e){return {...result,current:false,reason:e.message};}
  }
  // Bind a fresh certificate to an exact event. Undo proves the inverse
  // direction. Stored integrity labels are never a premise.
  function bind(proof,before,after,kind){
    const checked=against(proof,after);
    insist(checked.valid&&checked.current&&checked.status==='equal'&&
      checked.scope===(kind==='user axiom'?'conditional':'free'),'Witness does not certify this result.');
    displayed(before);
    const start=read(before);
    insist(same(start.signature,proof.signature)&&same(before.theory,after.theory)&&
      K.identical(K.signature(start.signature),start.term,proof.start),'Proof starts from another drawing or theory.');
    return checked;
  }
  function compare(a,b){
    try{
      displayed(a);displayed(b);
      const x=read(a),y=read(b);
      return K.compare(common(x.signature,y.signature),x.term,y.term);
    }catch(e){return {status:'unknown',reason:e.message};}
  }
  return Object.freeze({signature,ordered,read,inspect,prove,reverse,join,against,bind,compare,assumption,compatible});
})(typeof module==='object'?require('./kernel.js'):Kernel);
if(typeof module==='object')module.exports=Verification;
