'use strict';
// Naturality for a whole nonempty ordered tensor word crossing one identity.
// The words are synthesized from a typed signature and elementary signed
// crossings only. User equations are never consulted to recognize this law.
var BlockLaw=((M,T,G)=>{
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
  // Follow the neighboring strand through the old crossings. Its material
  // curve is the guide for the new contacts, even when it was drawn by hand.
  function neighborPath(d,r,region){
    let w=M.wire(d,region.entries.at(r.left?-1:0));
    const path=G.points(d,w);
    for(const id of r.ids.slice(1)){
      const i=w.to[1];
      if(!d.geometry.nodes[id].contact)path.push(...G.strand(d,M.node(d,id),i).slice(1));
      w=d.math.wires.find(a=>a.from[0]===id&&a.from[1]===1-i);
      path.push(...G.points(d,w).slice(1));
    }
    return path;
  }
  function fitSlide(d,r,region,after,added){
    const down=r.direction==='down',dir=down?1:-1;
    const ports=(ids,side)=>ids.map(k=>G.port(d,side,M.wire(d,k)[side]));
    const start=ports(region.entries,'from'),end=ports(region.exits,'to');
    const far=down?end:start;
    const exits=r.left===down?far.slice(1):far.slice(0,-1);
    const box=after.geometry.nodes[r.box],old=d.geometry.nodes;
    box.width=old[r.box].width;box.height=old[r.box].height;
    const center=r.ids.slice(1).reduce((sum,id)=>sum+old[id].y,0)/(r.ids.length-1);
    const limit=Math.min(...exits.map(p=>dir*p.y))-box.height/2-14;
    box.x=exits.reduce((sum,p)=>sum+p.x,0)/exits.length;
    box.y=dir*Math.min(limit,dir*center+box.height/2+35);
    const crossings=added.filter(id=>id!==r.box);
    const lane=r.left?0:1;
    const arms=crossings.map(id=>{
      const a=after.math.wires.find(w=>w.to[0]===id&&w.to[1]===lane);
      const b=after.math.wires.find(w=>w.from[0]===id&&w.from[1]===1-lane);
      return {id,a,b,path:G.knots(G.port(after,'from',a.from),G.port(after,'to',b.to))};
    });
    const guide=neighborPath(d,r,region);
    // In a crowded sketch the old guide can graze a box. Also try a
    // relaxed guide between the same two ports before expanding the layout.
    for(const path of [guide,G.knots(guide[0],guide.at(-1))]){
      const hits=arms.map(arm=>G.crossPoints(arm.path,path));
      if(hits.some((list,i)=>list.length!==1||list[0].overlap||
        i&&list[0].y<=hits[i-1][0].y+1))continue;
      const routes=new Map();
      for(const [i,arm] of arms.entries()){
        const {x,y}=hits[i][0];
        Object.assign(after.geometry.nodes[arm.id],{x,y,width:38,height:32,contact:true});
        routes.set(arm.a.id,arm.path);routes.set(arm.b.id,arm.path);
      }
      for(const w of after.math.wires){
        if(!crossings.includes(w.from[0])&&!crossings.includes(w.to[0]))continue;
        const line=routes.get(w.id)||path;
        const p=G.port(after,'from',w.from),q=G.port(after,'to',w.to);
        if(q.y<=p.y)return null;
        after.geometry.wires[w.id].bends=G.fitted([p,...line.filter(a=>a.y>p.y&&a.y<q.y),q]);
      }
      if(!G.inspect(after).issues.length)return M.validate(after);
    }
    return null;
  }
  function apply(d,r,sound,legacy=false){
    const box=M.node(d,r.box),word=sides(M.signature(d,box),r.neighbor,r.left,r.sign);
    const down=r.direction==='down',a=down?word.before:word.after,b=down?word.after:word.before;
    const region=T.exactRegion(d,a,r.ids);
    M.ensure(region,'This signed block no longer fits the selected box.');
    const fit=legacy?null:(after,added)=>fitSlide(d,r,region,after,added);
    const target=T.realize(d,b,region,{sound,fit},box.id).document;
    M.ensure(M.node(target,box.id)?.generator===box.generator,'The generator occurrence must survive the slide.');
    return target;
  }
  return {sides,detect,apply};
})(typeof module==='object'?require('./model.js'):Model,typeof module==='object'?require('./theory.js'):Theory,
  typeof module==='object'?require('./geometry.js'):Geometry);
if(typeof module==='object')module.exports=BlockLaw;
