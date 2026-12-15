'use strict';
// Reuse is construction. A placed drawing contributes its graph and only the
// symbols needed to read it. The board's assumptions always stay independent.
var Assembly=((M,G,R,T)=>{
  const {ensure,clone,node,signature,label,same}=M;
  const objectsAndBoxes=d=>[...d.math.objects,...d.math.generators];
  const idsOf=d=>[...objectsAndBoxes(d),...d.math.nodes,...d.math.wires].map(n=>n.id);
  function compatible(base,part){
    const boxes=new Set(),objects=new Set(),commands=[],colors=[];
    const occupied=new Set(idsOf(base));
    for(const n of part.math.nodes){
      if(n.kind==='box')boxes.add(n.generator);
      const s=signature(part,n);
      for(const k of [...s.inputs,...s.outputs])objects.add(k);
    }
    for(const id of boxes){
      const g=M.generator(part,id);
      if(g.op?.of)boxes.add(g.op.of);
      for(const x of [...g.inputs,...g.outputs])objects.add(x);
      if(g.op)ensure(same(part.math.structure,base.math.structure),'Choose matching structures before combining derived maps.');
    }
    for(const id of objects){
      const o=part.math.objects.find(o=>o.id===id);
      if(o.dual)objects.add(o.dual.base);
    }
    for(const [kind,ids]of [['object',objects],['generator',boxes]])for(const id of ids){
      const l=label(part,id),symbol=part.math[kind+'s'].find(x=>x.id===id);
      const list=base.math[kind+'s'],found=list.find(x=>x.id===id);
      if(found){
        ensure(label(base,id)===l&&same(found.inputs,symbol.inputs)&&same(found.outputs,symbol.outputs)&&same(found.dual,symbol.dual)&&same(found.bend,symbol.bend)&&same(found.op,symbol.op),
          `“${l}” has a different name or signature here. Check symbol ${id}.`);
        if(kind==='object'&&M.color(part,id)!==M.color(base,id))colors.push(l);
      }else{
        ensure(!occupied.has(id),'The saved symbol “'+l+'” has an ID already used on the board.');
        ensure(!list.some(x=>label(base,x.id)===l),'“'+l+'” names a different '+kind+' here. Choose a drawing with the same symbol IDs.');
        commands.push({type:kind,id,label:l,...(kind==='object'?{color:M.color(part,id),...(symbol.dual?{dual:symbol.dual}:{})}:
          {inputs:symbol.inputs,outputs:symbol.outputs,...(symbol.op?{op:symbol.op}:{}),...(symbol.bend?{bend:symbol.bend}:{})})});
      }
    }
    return {commands,colors};
  }
  function usable(d,where){
    M.validate(d);
    const check=R.sound(d);
    ensure(check.status==='derived',where+' · '+(check.reason||'Check the drawing.'));
    ensure(d.math.nodes.length,where+' is empty. Open a saved drawing first.');
    return check;
  }
  // Convert incoming and outgoing halves into one free strand. Preserve
  // the old paths above and below the gap. The middle is a smooth connector.
  function join(a,b){
    const p=a.at(-1),q=b[0],start=a[0].y,end=b.at(-1).y;
    ensure(p.y<q.y,'The two drawings need a vertical gap.');
    const knots=G.knots(p,q);
    const points=Array.from({length:49},(_,i)=>{
      const y=G.mix(start,end,i/48);
      if(y<p.y)return G.sample(a,(y-start)/(p.y-start));
      if(y>q.y)return G.sample(b,(y-q.y)/(end-q.y));
      return G.sample(knots,(y-p.y)/(q.y-p.y));
    });
    const offsets=G.offsets(points);
    return offsets.some(([x,y])=>Math.abs(x)+Math.abs(y)>.001)?offsets:[];
  }
  function selection(d,keys,title){
    ensure(keys.length,'Select a region first.');
    if(keys.length===d.math.nodes.length+d.math.wires.length&&idsOf(d).filter(k=>node(d,k)||M.wire(d,k)).every(k=>keys.includes(k))){
      const copy=clone(d);copy.title=title;return M.validate(copy);
    }
    const side=R.capture(d,keys);
    const piece=T.drawSide(d,side,title,162);
    if(d.theory)piece.theory=clone(d.theory);
    M.validate(piece);
    const status=R.sound(piece);
    ensure(status.status==='derived','The selection needs more room for a separate layout. Save the full board instead.');
    return piece;
  }
  function combine(base,part,mode){
    ensure(mode==='tensor'||mode==='compose','Choose Beside or Below.');
    const stack=mode==='compose',a=usable(base,'Current drawing'),b=usable(part,'Saved drawing');
    const top=base.math,bottom=part.math;
    if(stack){
      ensure(same(a.codomain,b.domain),'Below needs identical ordered types. Current outputs are '+M.nameList(base,a.codomain)+'. Saved inputs are '+M.nameList(part,b.domain)+'.');
      ensure(top.outputs.length,'Joining along the empty boundary is unsupported. Try Beside.');
    }
    const first=M.sources(base).length,second=M.sources(part).length;
    ensure(!stack||!second,'A state cannot start in the middle of a composition. Put that drawing first.');
    const {commands,colors}=compatible(base,part);
    const result=M.apply(base,commands),m=result.math,geo=result.geometry;
    const A=G.bounds(base),B=G.bounds(part),used=new Set([...idsOf(base),...idsOf(part)]);
    const centerX=(d,ks)=>ks.reduce((s,k)=>s+d.geometry.nodes[k].x,0)/ks.length;
    const dx=stack?centerX(base,top.outputs)-centerX(part,bottom.inputs):A.right-B.left+58;
    const dy=stack?A.bottom-B.top+24:A.y-B.y;
    const shift=p=>({...p,x:p.x+dx,y:p.y+dy});
    let count=0;
    const remap=new Map(),added=[];
    function key(k){
      if(remap.has(k))return remap.get(k);
      let fresh;
      do fresh='piece'+(++count);while(used.has(fresh));
      used.add(fresh);remap.set(k,fresh);return fresh;
    }
    for(const n of bottom.nodes){
      if(stack&&n.kind==='input')continue;
      const id=key(n.id);
      added.push(id);
      const next={...clone(n),id};
      if(n.pivot)next.pivot=[key(n.pivot[0]),n.pivot[1]];
      m.nodes.push(next);
      geo.nodes[id]=shift(part.geometry.nodes[n.id]);
    }
    const addr=([k,i])=>[key(k),i],seam=new Map();
    for(const w of bottom.wires){
      if(stack&&bottom.inputs.includes(w.from[0])){seam.set(w.from[0],w);continue;}
      const id=key(w.id);
      m.wires.push({id,from:addr(w.from),to:addr(w.to)});
      geo.wires[id]=clone(part.geometry.wires[w.id]);
    }
    if(stack){
      // Zip by the mathematical boundary arrays. Display order is never used.
      for(let i=0;i<top.outputs.length;i++){
        const old=top.outputs[i],left=top.wires.find(w=>w.to[0]===old),right=seam.get(bottom.inputs[i]);
        const existing=M.wire(result,left.id);
        existing.to=addr(right.to);
        for(const n of m.nodes)if(n.pivot&&n.pivot[0]===remap.get(right.id))n.pivot[0]=existing.id;
        geo.wires[left.id].bends=join(G.points(base,left),G.points(part,right).map(shift));
        delete geo.nodes[old];
      }
      m.nodes=m.nodes.filter(n=>!top.outputs.includes(n.id));
      m.outputs=bottom.outputs.map(key);
    }else{
      m.inputs.push(...bottom.inputs.map(key));m.outputs.push(...bottom.outputs.map(key));
      if(first||second)M.setRow(result,[...M.sourceRow(base),...M.sourceRow(part).map(key)]);
      for(const [list,fn]of [[m.inputs,Math.min],[m.outputs,Math.max]]){
        const y=fn(...list.map(k=>geo.nodes[k].y));
        for(const id of list)geo.nodes[id].y=y;
      }
    }
    M.validate(result);
    const check=R.sound(result);
    ensure(check.status==='derived','The combined drawing needs another layout. '+(check.reason||'Try Arrange drawing first.'));
    ensure(same(check.domain,stack?a.domain:[...a.domain,...b.domain])&&
      same(check.codomain,stack?b.codomain:[...a.codomain,...b.codomain]),'The expected boundary did not survive assembly.');
    ensure(same(base.theory,result.theory),'A placed drawing cannot change your assumptions.');
    return {document:result,added,symbols:commands.map(c=>c.label),colors,joined:stack?top.outputs.length:0,expression:check.expression};
  }
  return {combine,selection};
})(typeof module==='object'?require('./model.js'):Model,typeof module==='object'?require('./geometry.js'):Geometry,
  typeof module==='object'?require('./rules.js'):Rules,typeof module==='object'?require('./theory.js'):Theory);
if(typeof module==='object')module.exports=Assembly;
