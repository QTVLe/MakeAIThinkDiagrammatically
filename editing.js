'use strict';
// Pure construction helpers. They return ordinary command batches, so every
// browser gesture is checked, serialized and undone through the shared journal.
var Editing=((M,G,R)=>{
  const {ensure,signature,node,wire,portType,boundary}=M;
  const move=(id,x,y)=>({type:'move',id,x,y});
  function canInsert(d,w,g){
    return w && g && g.inputs.length===1 && g.outputs.length===1 &&
      g.inputs[0]===portType(d,'from',w.from)&&g.outputs[0]===portType(d,'to',w.to);
  }
  function nearby(d,g,p,range){
    const candidates=[];
    for(const w of d.math.wires){
      if(!canInsert(d,w,g))continue;
      const ps=G.points(d,w),hit=G.nearest(ps,p);
      if(hit.distance>range||hit.p.y-ps[0].y<48||ps.at(-1).y-hit.p.y<48)continue;
      if(ps.some((p,i)=>i&&ps[i-1].y>=p.y))continue;
      candidates.push({...hit,wire:w.id});
    }
    candidates.sort((a,b)=>a.distance-b.distance);
    if(!candidates.length||candidates[1]?.distance<candidates[0].distance+range*.5)return null;
    return candidates[0];
  }
  function insert(d,wid,gid,t=.5,expand=false){
    const w=wire(d,wid),g=M.generator(d,gid);
    ensure(canInsert(d,w,g),'This morphism does not match both ends of the wire.');
    let ps=G.points(d,w);
    ensure(ps.every((p,i)=>!i||p.y>ps[i-1].y),'Straighten the returning strand before inserting a box.');
    const commands=[],keys=[];
    const space=114-(ps.at(-1).y-ps[0].y);
    if(expand&&space>0){
      for(const n of d.math.nodes){
        const b=d.geometry.nodes[n.id];
        if(b.y>=ps.at(-1).y)commands.push(move(n.id,b.x,b.y+space));
      }
      ps=G.points(M.apply(d,commands),w);
    }
    const hi=ps.at(-1).y-48,lo=ps[0].y+48;
    ensure(lo<=hi,'Make more room between the two ends of the strand.');
    function along(y){
      const j=ps.findIndex(p=>p.y>=y);
      return j<=0?0:(j-1+(y-ps[j-1].y)/(ps[j].y-ps[j-1].y))/48;
    }
    const cy=G.clamp(G.sample(ps,t).y,lo,hi),cx=G.sample(ps,along(cy)).x;
    const k=M.id(),id=M.id('w');keys.push(k);
    commands.push({type:'remove',ids:[wid]},{type:'add',kind:'box',id:k,generator:g.id,x:cx,y:cy});
    // Keep the old path outside the box. Blend the final horizontal difference
    // into the last few samples to meet the new ports exactly.
    function segment(a,b,upper){
      const path=Array.from({length:49},(_,i)=>G.sample(ps,G.mix(a,b,i/48)));
      const dx=cx-path[upper?48:0].x;
      path.forEach((pt,i)=>{pt.x+=dx*Math.pow((upper?i:48-i)/48,4);});
      const bends=G.offsets(path);
      return bends.some(([x,y])=>Math.abs(x)+Math.abs(y)>.002)?bends:[];
    }
    commands.push({type:'connect',id:wid,from:w.from,to:[k,0],bends:segment(0,along(cy-30),true)},
      {type:'connect',id,from:[k,0],to:w.to,bends:segment(along(cy+30),1,false)});
    return {commands,keys,expanded:space>0&&expand};
  }
  function complete(d,ports=G.inspect(d).open){
    const cs=[],geo=d.geometry.nodes,inner=d.math.nodes.filter(n=>!boundary(n)).map(n=>geo[n.id]);
    const todo=ports.filter(a=>!boundary(node(d,a.p[0])));
    ensure(todo.length,'Choose an open port on a box or crossing.');
    for(const side of ['to','from']){
      const above=side==='to',kind=above?'input':'output',sign=above?-1:1;
      const known=d.math[kind+'s'].map(k=>geo[k]),taken=known.map(b=>b.x);
      const bound=Math.max(...inner.map(b=>b.y*sign+b.height/2+94));
      const y=sign*Math.max(bound,...known.map(b=>b.y*sign));
      const row=todo.filter(p=>p.side===side).map(a=>({...a,...G.port(d,side,a.p)})).sort((a,b)=>a.x-b.x);
      for(const a of row){
        let x=a.x;
        for(let i=1;taken.some(v=>Math.abs(v-x)<37);i++)x=a.x+Math.ceil(i/2)*49*(i%2?1:-1);
        taken.push(x);
        const k=M.id();
        cs.push({type:'add',kind,id:k,object:a.type,x,y},
          {type:'connect',id:M.id('w'),from:above?[k,0]:a.p,to:above?a.p:[k,0]});
      }
    }
    return cs;
  }
  function arrange(d){
    const graph=R.derive(d);
    ensure(graph.status==='derived',graph.reason);
    const b=G.bounds(d);ensure(b,'Place something on the drawing first.');
    const m=d.math,geo=d.geometry.nodes;
    // A crossing spans two lanes. Its width is already the lane pitch.
    // Treating it as a one-lane box adds needless horizontal kinks.
    const braids=m.nodes.filter(n=>n.kind==='braid');
    const allBraids=braids.length>0&&!m.nodes.some(n=>n.kind==='box');
    const pitch=Math.max(allBraids?86:130,...m.nodes.map(n=>geo[n.id].width+(n.kind==='box'?34:0)));
    const rows=graph.layers.map(group=>({group,height:Math.max(...group.map(s=>geo[s.id].height))}));
    const gap=allBraids?36:76,margin=allBraids?64:82;
    const h=rows.length?rows.reduce((a,r)=>a+r.height,0)+gap*(rows.length-1)+2*margin:215;
    const adjustments=[];
    const x=(i,n)=>b.x+(i-(n-1)/2)*pitch;
    function line(ids,y){ids.forEach((k,i)=>adjustments.push(move(k,x(i,ids.length),y)));}
    let y=b.y-h/2;
    line(m.inputs,y);y+=margin-gap;
    let width=m.inputs.length;
    for(const row of rows){
      y+=gap+row.height/2;
      const after=width+row.group.reduce((a,s)=>a+s.outputs.length-s.inputs.length,0);
      let delta=0;
      for(const s of row.group){
        const left=x(s.offset-delta+(s.inputs.length-1)/2,width);
        const right=x(s.offset+(s.outputs.length-1)/2,after);
        adjustments.push(move(s.id,!s.inputs.length?right:!s.outputs.length?left:(left+right)/2,y));
        delta+=s.outputs.length-s.inputs.length;
      }
      width=after;y+=row.height/2;
    }
    line(m.outputs,b.y+h/2);
    for(const w of m.wires)if(d.geometry.wires[w.id].bends.length)adjustments.push({type:'reshape',id:w.id,bends:[]});
    const target=M.apply(d,adjustments),issue=G.inspect(target).issues[0];
    ensure(!issue,'A simple layered layout still has an issue. '+(issue?.message||''));
    ensure(M.same(d.math,target.math),'The ordered graph must remain unchanged.');
    return adjustments;
  }
  function align(d,keys,mode){
    const ids=keys.filter(k=>node(d,k)),geo=d.geometry.nodes;
    const axis=mode.endsWith('X')?'x':'y',spread=mode.startsWith('spread');
    ensure(ids.length>=(spread?3:2),'Select more than one piece.');
    ids.sort((a,b)=>geo[a][axis]-geo[b][axis]);
    const lo=geo[ids[0]][axis],hi=geo[ids.at(-1)][axis];
    return ids.map((k,i)=>{
      const p=spread?G.mix(lo,hi,i/(ids.length-1)):(lo+hi)/2;
      return {...move(k,geo[k].x,geo[k].y),[axis]:p};
    });
  }
  return {canInsert,nearby,insert,complete,arrange,align};
})(typeof module==='object'?require('./model.js'):Model,typeof module==='object'?require('./geometry.js'):Geometry,
  typeof module==='object'?require('./rules.js'):Rules);
if(typeof module==='object')module.exports=Editing;
