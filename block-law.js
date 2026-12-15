'use strict';
// Naturality for a whole nonempty ordered tensor word crossing one identity.
// The words are synthesized from a typed signature and elementary signed
// crossings only. User equations are never consulted to recognize this law.
var BlockLaw=((M,T)=>{
  function sides(g,neighbor,left,sign){
    const F=g.id,ins=g.inputs,outs=g.outputs;
    const cross=n=>Array.from({length:n},(_,i)=>({at:left?n-1-i:i,sign}));
    const inputs=left?[...ins,neighbor]:[neighbor,...ins],outputs=left?[neighbor,...outs]:[...outs,neighbor];
    return {
      before:{inputs,outputs,steps:[{at:left?0:1,generator:F},...cross(outs.length)]},
      after:{inputs,outputs,steps:[...cross(ins.length),{at:left?1:0,generator:F}]}
    };
  }
  function detect(d){
    if(!d.math.nodes.some(n=>n.kind==='braid'))return [];
    const incoming=new Map(),outgoing=new Map(),nodes=new Map(d.math.nodes.map(n=>[n.id,n]));
    for(const w of d.math.wires){incoming.set(w.to.join(':'),w);outgoing.set(w.from.join(':'),w);}
    const found=[];
    for(const box of d.math.nodes){
      if(box.kind!=='box')continue;
      const g=M.signature(d,box),m=g.inputs.length,n=g.outputs.length;
      // Unary boxes use the specialized slide with an animated strand trace.
      if(!m||!n||m===1&&n===1||m>255||n>255)continue;
      for(const down of [true,false])for(const left of [true,false]){
        const count=down?n:m,links=[],direction=down?'down':'up';
        const port=down?(left?0:1):(left?1:0);
        for(let i=0;i<count;i++){
          const k=box.id+':'+(left?count-1-i:i);
          const end=down?outgoing.get(k)?.to:incoming.get(k)?.from;
          if(!end||end[1]!==port)break;
          const braid=nodes.get(end[0]);
          if(braid?.kind!=='braid'||links.includes(braid))break;
          if(i){
            // The neighboring strand passes through this uninterrupted chain.
            const last=links.at(-1),w=outgoing.get(last.id+':'+(left?0:1));
            if(last.sign!==braid.sign || w?.to[0]!==braid.id || w.to[1]!== (left?1:0))break;
          }
          links.push(braid);
        }
        if(links.length!==count)continue;
        const neighbor=links[0].types[left?1:0],sign=links[0].sign,word=sides(g,neighbor,left,sign);
        const a=down?word.before:word.after,ids=[box.id,...links.map(v=>v.id)];
        if(!T.exactRegion(d,a,ids))continue;
        const name=M.label(d,g.id),other=M.label(d,neighbor),size=down?m:n;
        found.push({rule:'block-naturality',id:['block',direction,left?'left':'right',sign===1?'positive':'inverse',...ids].join(':'),
          label:`Slide ${name} ${direction} past ${other}`,box:box.id,braid:links[0].id,ids,sign,left,direction,neighbor,
          reason:`Naturality with one neighboring strand. ${name} has ${m} input${m===1?'':'s'} and ${n} output${n===1?'':'s'}. `+
            `The entire ${sign===1?'positive':'inverse'} braid moves across ${name}, changing ${count} crossing${count===1?'':'s'} to ${size}. The order within each block stays fixed.`});
      }
    }
    return found;
  }
  function apply(d,r,sound){
    const box=M.node(d,r.box),word=sides(M.signature(d,box),r.neighbor,r.left,r.sign);
    const down=r.direction==='down',a=down?word.before:word.after,b=down?word.after:word.before;
    const region=T.exactRegion(d,a,r.ids);
    M.ensure(region,'This signed block no longer fits the selected box.');
    const target=T.realize(d,b,region,{sound},box.id).document;
    M.ensure(M.node(target,box.id)?.generator===box.generator,'The generator occurrence must survive the slide.');
    return target;
  }
  return {sides,detect,apply};
})(typeof module==='object'?require('./model.js'):Model,typeof module==='object'?require('./theory.js'):Theory);
if(typeof module==='object')module.exports=BlockLaw;
