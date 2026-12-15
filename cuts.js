'use strict';
// Independent processes need not sit in the same row of one chosen evaluation.
// Enumerate typed input cuts without interleaving every schedule of the graph.
var Cuts=((M)=>{
  function firstUses(d,side){
    const lane=side.inputs.map((_,i)=>i);
    const slots=side.inputs.map(()=>null);
    for(const [i,op] of side.steps.entries()){
      const sig=op.generator?M.generator(d,op.generator):{inputs:[0,1],outputs:[0,1]};
      const consumed=lane.splice(op.at,sig.inputs.length,...sig.outputs.map(()=>null));
      consumed.forEach((k,port)=>{if(k!==null)slots[k]={op,i,port};});
    }
    return slots;
  }
  function extra(d,side,idx,cutFor,keys,accept){
    if(side.inputs.length<2)return;
    M.ensure(side.inputs.length<=128,'For wide rules, select the whole occurrence with its entering wires.');
    const uses=firstUses(d,side),nodes=new Map(d.math.nodes.map(n=>[n.id,n]));
    const selected=[...keys].some(k=>nodes.has(k)&&!M.boundary(nodes.get(k)));
    const options=side.inputs.map((type,i)=>{
      const request=uses[i];
      return d.math.wires.filter(w=>{
        const [id,port]=w.to;
        if(type!==idx.from(w))return false;
        if(!request)return side.steps.length>0||!keys.size||keys.has(w.id);
        if(selected&&!keys.has(id)||request.port!==port)return false;
        const n=nodes.get(id);
        return request.op.generator?n.kind==='box'&&n.generator===request.op.generator:n.kind==='braid'&&n.sign===request.op.sign;
      });
    });
    if(options.some(list=>list.length===0))return;
    const block=[],assigned=new Map(),used=new Set(),inside=new Set();
    let budget=16000;
    const bounded=()=>M.ensure(--budget>=0,'Too many possible cuts. Select one occurrence, including any identity strands, then use Selection only.');
    function visit(i){
      if(i===options.length){accept([...block]);return;}
      const req=uses[i];
      for(const w of options[i]){
        bounded();
        if(used.has(w.id))continue;
        const n=w.to[0],bound=req&&assigned.get(req.i);
        if(req&&(bound?bound!==n:inside.has(n)))continue;
        if(req&&!bound){assigned.set(req.i,n);inside.add(n);}
        block.push(w);used.add(w.id);
        let cut;
        try{cut=cutFor(d,idx,inside,block);}catch{/* No simultaneous contiguous frontier for this prefix. */}
        if(cut?.every((v,j)=>v.id===block[j].id))visit(i+1);
        block.pop();used.delete(w.id);
        if(req&&!bound){assigned.delete(req.i);inside.delete(n);}
      }
    }
    visit(0);
  }
  return {extra};
})(typeof module==='object'?require('./model.js'):Model);
if(typeof module==='object')module.exports=Cuts;
