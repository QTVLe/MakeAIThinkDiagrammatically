'use strict';
/* A small, conservative checker for local laws. 'derive' never reads positions.
   Extra drawing guards are separate from the categorical computation. */
var Rules=((M,G)=>{
  const block=typeof module==='object'?require('./block-law.js'):BlockLaw;
  const {node,wire,signature,ensure,label,portType,clone,same}=M;
  const incoming=(d,k,i)=>d.math.wires.find(w=>w.to[0]===k && w.to[1]===i);
  const outgoing=(d,k,i)=>d.math.wires.find(w=>w.from[0]===k && w.from[1]===i);
  const unknown=reason=>({status:'unknown',reason});
  function derive(d){
    const m=d.math,edges=new Map();
    for(const w of m.wires){
      if(portType(d,'from',w.from)!==portType(d,'to',w.to))return unknown('The graph is ill-typed.');
      for(const side of ['from','to'])edges.set(M.portKey(side,w[side]),w);
    }
    if(m.nodes.some(n=>M.ports(d,n).some(p=>!edges.has(M.portKey(p.side,p.p)))))return unknown('Some ports are open.');
    const out=(k,i)=>edges.get(M.portKey('from',[k,i]));
    let front=m.inputs.map(k=>out(k,0));
    const pending=new Set(m.nodes.filter(n=>!M.boundary(n)));
    const sources=[...pending].filter(n=>!signature(d,n).inputs.length);
    if(sources.length>1)return unknown('Several zero-input generators need more ordering information. Keep one state or sketch freely.');
    if(sources.length && front.length && !Number.isSafeInteger(sources[0].sourceAt))return unknown(signature(d,sources[0]).outputs.length?
      'Choose a gap for the zero-input state in Diagram check. Its position is independent of the drawn coordinates.':
      'A scalar alongside other strands has no supported placement.');
    const dom=m.inputs.map(k=>node(d,k).object),cod=m.outputs.map(k=>node(d,k).object);
    const layers=[],steps=[],canonical=[],notation=[];
    // A source consumes no wire. Its chosen gap in the initial domain is
    // mathematical data. It is never inferred from its horizontal location.
    if(sources.length&&front.length){
      const n=sources.shift(),{inputs,outputs}=signature(d,n),offset=n.sourceAt;
      const term=label(d,n.generator),before=front.map(w=>w.id);
      front.splice(offset,0,...outputs.map((_,i)=>out(n.id,i)));
      const step={id:n.id,kind:n.kind,offset,term,inputs,outputs,before,after:front.map(w=>w.id)};
      const symbols=dom.map(o=>'1('+label(d,o)+')');
      symbols.splice(offset,0,term);
      notation.push('('+symbols.join(' ⊗ ')+')');
      layers.push([step]);steps.push(step);canonical.push([[offset,n.kind,n.generator,inputs,outputs]]);
      pending.delete(n);
    }
    while(pending.size){
      const stage=[],symbols=[],stageCode=[];
      const next=[];
      const pre=front;
      let index=0,source=sources.shift();
      while(source || index<pre.length) {
        const n=source||node(d,pre[index].to[0]);
        source=null;
        const {inputs,outputs}=signature(d,n);
        const ready=pending.has(n) && inputs.every((_,j)=>pre[index+j]?.to[0]===n.id && pre[index+j].to[1]===j);
        if(!ready){
          const w=pre[index++];
          next.push(w);symbols.push('1('+label(d,portType(d,'from',w.from))+')');continue;
        }
        const offset=next.length,after=outputs.map((_,i)=>out(n.id,i));
        const term=n.kind==='box'?label(d,n.generator):n.sign===1?
          `β(${label(d,inputs[0])}, ${label(d,inputs[1])})`:`β⁻¹(${label(d,inputs[1])}, ${label(d,inputs[0])})`;
        const step={id:n.id,kind:n.kind,offset,term,inputs,outputs,
          before:[...next,...pre.slice(index)].map(w=>w.id),after:[...next,...after,...pre.slice(index+inputs.length)].map(w=>w.id)};
        stage.push(step);steps.push(step);symbols.push(term);
        stageCode.push([offset,n.kind,n.kind==='box'?n.generator:n.sign,inputs,outputs]);
        next.push(...after);index+=inputs.length;pending.delete(n);
      }
      if(!stage.length)return unknown('No ordered frontier is available. Check for cycles or implicit crossings.');
      front=next;layers.push(stage);canonical.push(stageCode);
      notation.push(symbols.length===1?symbols[0]:'('+symbols.join(' ⊗ ')+')');
    }
    if(!same(front.map(w=>w.to[0]),m.outputs))return unknown('Output order requires an explicit crossing.');
    return {status:'derived',domain:dom,codomain:cod,layers,steps,
      expression:notation.reverse().join(' ∘ ')||'1('+M.nameList(d,dom)+')',canonical:[dom,canonical,cod]};
  }
  function sound(d) {
    const graph=derive(d);
    if(graph.status!=='derived')return graph;
    const issue=G.inspect(d).issues[0];
    return issue?unknown('Resolve the drawing first. '+issue.message):graph;
  }
  const unary=(d,n)=>n.kind==='box'&&signature(d,n).inputs.length===1&&signature(d,n).outputs.length===1;
  function candidates(d,graph){
    const all=[],m=d.math,bounds=d.geometry.nodes;
    for(const b of m.nodes.filter(n=>n.kind==='braid')){
      const k=b.id;
      const peer=node(d,outgoing(d,k,0).to[0]);
      if(peer.kind==='braid' && peer.sign===-b.sign && same(peer.types,[...b.types].reverse()) &&
        [0,1].every(i=>same(outgoing(d,k,i).to,[peer.id,i]))){
        all.push({id:`cancel:${k}:${peer.id}`,rule:'cancel',label:'Cancel inverse pair',ids:[k,peer.id],
          reason:'The two adjacent crossings have opposite signs and matching intermediate ports. Each strand returns to its original position.'});
      }
      for(const direction of ['down','up']){
        const before=direction==='down';
        const options=[0,1].map(i=>{
          const a=before?node(d,incoming(d,k,i).from[0]):node(d,outgoing(d,k,1-i).to[0]);
          return unary(d,a)?{id:a.id,i}:null;
        }).filter(Boolean);
        if(!options.length)continue;
        const subsets=options.length===2?[options,[options[0]],[options[1]]]:[options];
        for(const boxes of subsets){
          const names=boxes.map(a=>label(d,node(d,a.id).generator)).join(' and ');
          all.push({id:`slide:${direction}:${k}:${boxes.map(a=>a.i).join('')}`,rule:'naturality',
            label:`Slide ${names} ${direction}`,direction,braid:k,boxes,ids:[k,...boxes.map(a=>a.id)],
            reason:`Naturality of the ${b.sign===1?'positive':'inverse'} braiding. ${names} ${boxes.length===1?'stays':'stay'} on the same ${boxes.length===1?'strand':'strands'} as the crossing passes through.`});
        }
      }
    }
    for(let i=0;i+2<graph.steps.length;i++){
      const [a,b,c]=graph.steps.slice(i,i+3),ids=[a.id,b.id,c.id],ns=ids.map(k=>node(d,k));
      if(ns.every(n=>n.kind==='braid'&&n.sign===ns[0].sign) && a.offset===c.offset && Math.abs(a.offset-b.offset)===1){
        all.push({id:'yb:'+ids.join(':'),rule:'yang-baxter',label:'Yang–Baxter move',ids,
          offsets:[a.offset,b.offset,c.offset],before:a.before,after:c.after,
          reason:'Three neighboring strands satisfy the braid relation σᵢ σᵢ₊₁ σᵢ = σᵢ₊₁ σᵢ σᵢ₊₁, also with every sign reversed.'});
      }
    }
    // Independent factors may exchange levels. The ordered port graph is unchanged.
    for(const layer of graph.layers)for(let j=1;j<layer.length;j++){
      const a=layer[j-1],b=layer[j];
      if(a.kind!=='box'||b.kind!=='box')continue;
      if(Math.abs(bounds[a.id].y-bounds[b.id].y)<1)continue;
      all.push({id:`interchange:${a.id}:${b.id}`,rule:'interchange',label:'Exchange independent levels',ids:[a.id,b.id],
        reason:'Tensor functoriality. The two boxes act on disjoint, ordered blocks of strands, so their relative heights may be exchanged.'});
    }
    all.push(...block.detect(d));
    return all;
  }
  function slide(d,r){
    const b=node(d,r.braid),geo=d.geometry.nodes,B=geo[b.id],down=r.direction==='down';
    const group=r.boxes.map(({id})=>geo[id]);
    const top=Math.min(...group.map(t=>t.y-t.height/2),B.y-B.height/2);
    const bottom=Math.max(...group.map(t=>t.y+t.height/2),B.y+B.height/2);
    const maxH=Math.max(...group.map(t=>t.height));
    ensure(bottom-top>B.height+maxH,'The crossing and boxes need more room');
    B.y=down?top+B.height/2:bottom-B.height/2;
    const plans=[];
    for(const {id,i} of r.boxes){
      const s=signature(d,node(d,id)),j=1-i;
      const first=down?incoming(d,id,0):incoming(d,b.id,i);
      const mid=down?outgoing(d,id,0):incoming(d,id,0);
      const last=down?outgoing(d,b.id,j):outgoing(d,id,0);
      plans.push({first,mid,last,id,i,j,s});
    }
    for(const {first,mid,last,id,i,j,s} of plans){
      first.to=down?[b.id,i]:[id,0];
      mid.from=down?[b.id,j]:[id,0];
      mid.to=down?[id,0]:[b.id,i];
      last.from=down?[id,0]:[b.id,j];
      b.types[i]=down?s.inputs[0]:s.outputs[0];
      const box=geo[id];
      box.x=B.x+((down?j:i)===1?1:-1)*Math.max(Math.abs(box.x-B.x),box.width/2+15);
      box.y=down?bottom-maxH/2:top+maxH/2;
    }
    return plans.flatMap(a=>[a.first.id,a.mid.id,a.last.id]);
  }
  function cancel(d,r){
    const [k,j]=r.ids;
    const inc=[incoming(d,k,0),incoming(d,k,1)],outs=[outgoing(d,j,0),outgoing(d,j,1)];
    const keep=inc.map(w=>w.id),remove=new Set([k,j]);
    for(let i=0;i<2;i++){
      const a=inc[i],b=outs[i],ps=G.points(d,a),qs=G.points(d,b);
      a.to=b.to;
      if(d.geometry.wires[a.id].bends.length||d.geometry.wires[b.id].bends.length){
        const bridge=G.knots(ps.at(-1),qs[0]),h=qs.at(-1).y-ps[0].y;
        const split=(ps.at(-1).y-ps[0].y)/h,join=(qs[0].y-ps[0].y)/h;
        const path=ps.map((_,i)=>{
          const t=i/48;
          return t<split?G.sample(ps,t/split):t<join?G.sample(bridge,(t-split)/(join-split)):G.sample(qs,(t-join)/(1-join));
        });
        d.geometry.wires[a.id].bends=G.offsets(path);
      }
    }
    d.math.wires=d.math.wires.filter(w=>{
      if(!remove.has(w.from[0])&&!remove.has(w.to[0]))return true;
      delete d.geometry.wires[w.id];return false;
    });
    d.math.nodes=d.math.nodes.filter(n=>!remove.has(n.id));
    for(const id of remove)delete d.geometry.nodes[id];
    return keep;
  }
  function yangBaxter(d,r){
    const [a,b]=r.offsets,base=Math.min(a,b),positions=[b,a,b];
    const front=r.before.map(k=>wire(d,k));
    const targets=r.after.slice(base,base+3).map(k=>wire(d,k).to);
    const geo=r.ids.map(k=>d.geometry.nodes[k]),x0=(geo[0].x+geo[2].x)/2,x1=geo[1].x;
    const affected=new Set();
    r.ids.forEach((k,t)=>{
      const n=node(d,k),p=positions[t];
      geo[t].x=t===1?x0:x1;
      n.types=front.slice(p,p+2).map(w=>portType(d,'from',w.from));
      for(let j=0;j<2;j++){
        const w=front[p+j];w.to=[k,j];affected.add(w.id);
        front[p+j]=outgoing(d,k,j);affected.add(front[p+j].id);
      }
    });
    targets.forEach((to,i)=>front[base+i].to=to);
    return [...affected];
  }
  function transform(d,r) {
    if(r.rule==='block-naturality')return block.apply(d,r,sound);
    const out=clone(d);
    let touched=[];
    switch(r.rule){
      case 'naturality':touched=slide(out,r);break;
      case 'cancel':touched=cancel(out,r);break;
      case 'yang-baxter':touched=yangBaxter(out,r);break;
      case 'interchange':{
        const [a,b]=r.ids.map(k=>out.geometry.nodes[k]);
        [a.y,b.y]=[b.y,a.y];break;
      }
      default:throw Error('Unsupported rule');
    }
    M.validate(out);
    let check=sound(out);
    if(check.status!=='derived' && touched.some(k=>out.geometry.wires[k].bends.length)) {
      for(const k of touched)out.geometry.wires[k].bends=[];
      check=sound(out);
    }
    ensure(check.status==='derived',check.reason);
    return out;
  }
  function find(d,selection=[]){
    const graph=sound(d);
    if(graph.status!=='derived')return [];
    const list=candidates(d,graph),results=[];
    for(const r of list){
      if(selection.length && !r.ids.some(k=>selection.includes(k)) && !d.math.wires.some(w=>selection.includes(w.id)&&r.ids.some(k=>[w.from[0],w.to[0]].includes(k))))continue;
      try{const out=transform(d,r);results.push({...r,expression:derive(out).expression});}
      catch{/* A valid law can still lack space for a safe local drawing. */}
    }
    return results;
  }
  const theory=typeof module==='object'?require('./theory.js'):Theory;
  function capture(d,keys=[]){return theory.capture(d,keys,{sound});}
  function matches(d,id,direction,selection=[]){return theory.find(d,id,direction,selection,{sound});}
  function apply(d,commands){
    const list=Array.isArray(commands)?commands:[commands];
    if(list.some(theory.isCustom)){
      ensure(list.length===1,'Each user axiom or change of theory is a separate atomic operation.');
      return theory.change(d,list[0],{sound});
    }
    if(!list.some(c=>c.type==='rewrite')){
      if(!list.some(c=>c.type==='pull'))return M.apply(d,list);
      // A material-coordinate pull lets an agent tug a strand just as a person can.
      let work=d,pending=[];
      for(const c of list){
        if(c.type!=='pull'){pending.push(c);continue;}
        if(pending.length){work=M.apply(work,pending);pending=[];}
        const w=wire(work,c.id);
        ensure(w && Number.isFinite(c.t) && c.t>0 && c.t<1 && Number.isFinite(c.dx) && Number.isFinite(c.dy),'A pull needs a wire, t strictly between 0 and 1, dx and dy');
        ensure(c.radius==null || (Number.isFinite(c.radius)&&c.radius>=.05&&c.radius<=1),'The pull radius must be 0.05 to 1');
        work=M.apply(work,{type:'reshape',id:c.id,bends:G.pull(G.points(work,w),c.t,c.dx,c.dy,c.radius)});
      }
      return pending.length?M.apply(work,pending):work;
    }
    ensure(list.length===1,'A checked rewrite must be a separate atomic step');
    const graph=sound(d);
    ensure(graph.status==='derived',graph.reason);
    const rule=candidates(d,graph).find(r=>r.id===list[0].id);
    ensure(rule,'No such checked rewrite applies at this revision');
    return {document:transform(d,rule),checked:rule};
  }
  function compare(a,b){
    M.validate(a);M.validate(b);
    const lhs=sound(a),rhs=sound(b);
    if(lhs.status!=='derived'||rhs.status!=='derived')return unknown(lhs.reason||rhs.reason);
    if(same(lhs.canonical,rhs.canonical))return {status:'equal',reason:'Same ordered typed layers up to independent levels and occurrence names.'};
    for(const [d,graph,target,side] of [[a,lhs,rhs,'left'],[b,rhs,lhs,'right']]){
      for(const r of candidates(d,graph)){
        try{
          const out=transform(d,r);
          if(same(derive(out).canonical,target.canonical))return {status:'equal',reason:r.reason,witness:{side,id:r.id}};
        }catch{}
      }
    }
    return unknown('No equality established by ordered layers or a single supported local law.');
  }
  return {derive,sound,find,apply,compare,capture,matches};
})(typeof module==='object'?require('./model.js'):Model,typeof module==='object'?require('./geometry.js'):Geometry);
if(typeof module==='object')module.exports=Rules;
