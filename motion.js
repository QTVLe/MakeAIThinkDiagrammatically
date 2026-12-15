'use strict';
// Cosmetic frames are never fed back into the mathematical checker or journal.
var Motion=((M,G,V,R)=>{
  const emptyReport={hits:[],issues:[],open:[],badWires:new Set()};
  const ease=t=>G.clamp(t,0,1)**2*(3-2*G.clamp(t,0,1));
  const line=(ps,color,width=5.5)=>`<path ${width>5.5?'class="bridge" ':''}d="${G.path(ps)}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
  function trace(d,k,group) {
    let w=M.wire(d,k),box=null;
    const type=M.portType(d,'from',w.from),ps=[],wires=[],crossings=[];
    while(w){
      wires.push(w.id);ps.push(...G.points(d,w).slice(ps.length?1:0));
      const [id,i]=w.to;
      if(!group.has(id))break;
      const n=M.node(d,id);
      if(n.kind==='braid'){
        crossings.push({id,i});
        ps.push(...G.strand(d,n,i).slice(1));
      }else{
        box=n;
        ps.push(G.port(d,'from',[id,0]));
      }
      const j=n.kind==='braid'?1-i:0;
      w=d.math.wires.find(a=>a.from[0]===id && a.from[1]===j);
      if(wires.includes(w?.id))throw Error('Cycle');
    }
    return {type,box,ps,wires,crossings};
  }
  function sampleX(ps,y) {
    let low=0,high=ps.length-1;
    while(high-low>1){const m=(high+low)>>1;if(ps[m].y<y)low=m;else high=m;}
    const a=ps[low],b=ps[high];
    return G.mix(a.x,b.x,G.clamp((y-a.y)/(b.y-a.y||1),0,1));
  }
  // Parameterize both halves of each strand by distance in height from
  // the same crossing. Blending at absolute height alone can turn the X
  // into two nearly coincident vertical tracks halfway through a slide.
  function naturality(before,after,rule,tracks,fixed,selection){
    const id=rule.braid,a=before.geometry.nodes[id],b=after.geometry.nodes[id];
    function center(box,field){
      if(box.contact)return box.y;
      const [left,right]=[0,1].map(i=>tracks.find(k=>k.i===i)[field].ps);
      let lo=box.y-box.height/2,hi=box.y+box.height/2;
      for(let i=0;i<18;i++){
        const y=(lo+hi)/2;
        if(sampleX(left,y)<sampleX(right,y))lo=y;else hi=y;
      }
      return (lo+hi)/2;
    }
    const y0=center(a,'start'),y1=center(b,'end');
    const pair=rule.boxes.length===2;
    // Let the over-strand take the lead. The offset is zero at both
    // endpoints. Each box travels monotonically even when scrubbing back.
    for(const t of tracks)if(t.from){
      const d={...before,math:{...before.math,nodes:[t.start.box],wires:[]},
        geometry:{...before.geometry,nodes:{[t.start.box.id]:{...t.from,x:0,y:0}}}};
      t.body=V.draw(d,selection,emptyReport);
    }
    const still=[V.draw(before,selection,emptyReport),V.draw(after,selection,emptyReport)];
    const draw=(t,hand)=>{
      if(t<=0||t>=1)return still[t<=0?0:1];
      // Start as a free nudge, then bring the crossing into the pull.
      const grip=hand?1-ease((t-.10)/.215):0;
      const progress=t*(1-grip);
      const cy=G.mix(y0,y1,progress),lift=16*t*t*(1-t)*(1-t);
      const frames=tracks.map((k,index)=>{
        // Remove the length occupied by the old box, blend its bare
        // strand, then insert the box at its new material position.
        const H=k.from?.height||0,upper=k.hi-H;
        const m0=y0-(y0>k.from?.y?H:0),m1=y1-(y1>k.to?.y?H:0);
        const m=G.mix(m0,m1,progress);
        const sample=(ps,mid,box,y)=>{
          const at=y<=m?G.mix(k.lo,mid,(y-k.lo)/(m-k.lo)):G.mix(mid,upper,(y-m)/(upper-m));
          return sampleX(ps,box&&at>=box.y-H/2?at+H:at);
        };
        const raw=y=>G.mix(sample(k.start.ps,m0,k.from,y),sample(k.end.ps,m1,k.to,y),progress);
        const f=t+(pair?(index?1:-1)*.172*lift:0);
        const y=k.from?G.mix(G.mix(k.from.y,k.to.y,f),k.from.y+(hand?.dy||0),grip):0;
        const shift=k.from?grip*(k.from.x+(hand?.dx||0)-raw(y-H/2)):0;
        const x=k.from?raw(y-H/2)+shift:0;
        const body=k.from?'<g data-slide-box="'+k.start.box.id+'" transform="translate('+x+' '+y+')">'+k.body+'</g>':'';
        const xs=h=>{
          if(!k.from)return raw(h);
          const free=(h<y?y-k.lo:k.hi-y)-H/2,u=Math.max(0,Math.abs(h-y)-H/2);
          const v=G.clamp(u/Math.max(.001,Math.min(25,free)),0,1);
          return raw(y-H/2+Math.sign(h-y)*u*v*(2-v))+shift*(1-ease(u/Math.max(.001,free)));
        };
        const path=(l,h)=>G.path(Array.from({length:81},(_,j)=>{
          const y=G.mix(l,h,j/80);return {x:xs(y),y};
        }));
        const paths=k.from?[[path(k.lo,y),k.color],[path(y,k.hi),k.next]]:[[path(k.lo,k.hi),k.color]];
        const wire='<g class="wire" data-slide-track="'+k.i+'">'+paths.map(([p,c])=>
          '<path d="'+p+'" stroke="'+c+'" stroke-width="5.5" stroke-linejoin="round" stroke-linecap="round" fill="none"/>').join('')+'</g>';
        const bridge=index&&'<path class="bridge" d="'+path(Math.max(cy-26,k.lo),Math.min(cy+26,k.hi))+'" stroke="#fafbfd" stroke-width="17" fill="none"/>';
        return {body,wire,bridge};
      });
      const [under,over]=frames;
      return under.wire+under.body+over.bridge+over.wire+fixed+over.body;
    };
    draw.crossing=[y0,y1];
    return draw;
  }
  function morph(before,after,rule,selection=[]) {
    if(rule.rule==='block-naturality')return morphBlock(before,after,rule,selection);
    const group=new Set(rule.ids),hidden=new Set(rule.ids);
    const braid=M.node(before,rule.braid||rule.ids[0]);
    const front=rule.rule==='yang-baxter'?rule.before.slice(Math.min(...rule.offsets),Math.min(...rule.offsets)+3):null;
    const tracks=before.math.wires.filter(w=>group.has(w.to[0])&&!group.has(w.from[0])).map(w=>{
      const start=trace(before,w.id,group),end=trace(after,w.id,group);
      start.wires.forEach(k=>hidden.add(k));
      const i=front?front.indexOf(w.id):start.crossings[0].i;
      const data={start,end,i,color:M.color(before,start.type),lo:start.ps[0].y,hi:start.ps.at(-1).y};
      if(start.box){
        const n=start.box;
        data.from=before.geometry.nodes[n.id];data.to=after.geometry.nodes[n.id];
        data.next=M.color(before,M.signature(before,n).outputs[0]);data.label=V.escape(M.label(before,n.generator));
      }
      return data;
    }).sort((a,b)=>braid.sign*(b.i-a.i));
    const back=M.clone(before);
    back.math.nodes=back.math.nodes.filter(n=>!hidden.has(n.id));
    back.math.wires=back.math.wires.filter(w=>!hidden.has(w.id));
    const fixed=V.draw(back,selection,emptyReport);
    if(rule.rule==='naturality')return naturality(before,after,rule,tracks,fixed,selection);
    return t=>{
      const u=ease(t),paths=[];
      tracks.forEach((a,index)=>{
        const ps=Array.from({length:85},(_,i)=>{
          const y=G.mix(a.lo,a.hi,i/84);
          return {x:G.mix(sampleX(a.start.ps,y),sampleX(a.end.ps,y),u),y};
        });
        if(index>0)paths.push(line(ps,'#fafbfd',18));
        paths.push(line(ps,a.color));
      });
      return paths.join('')+fixed;
    };
  }
  // Trace each input and output up to the moving generator, and trace the
  // uninterrupted spectator once. The number of braid nodes can change.
  function blockPaths(d,box,braids){
    const tracks=new Map(),hidden=new Set([...braids,box]);
    const starts=d.math.wires.filter(w=>!braids.has(w.from[0])&&(w.from[0]===box||hidden.has(w.to[0])));
    for(const start of starts){
      const ps=[];let w=start;
      const color=M.color(d,M.portType(d,'from',w.from));
      while(w){
        if(hidden.has(w.id))throw Error('Repeated braid segment.');
        hidden.add(w.id);ps.push(...G.points(d,w).slice(ps.length?1:0));
        const [k,i]=w.to;
        if(!braids.has(k))break;
        if(!d.geometry.nodes[k].contact)ps.push(...G.strand(d,M.node(d,k),i).slice(1));
        w=d.math.wires.find(v=>v.from[0]===k&&v.from[1]===1-i);
      }
      const key=start.from[0]===box?'out'+start.from[1]:w.to[0]===box?'in'+w.to[1]:'neighbor';
      if(tracks.has(key))throw Error('A path is ambiguous.');
      tracks.set(key,{color,ps});
    }
    return {tracks,hidden};
  }
  function morphBlock(before,after,r,selection=[]){
    const old=new Set(r.ids.filter(id=>id!==r.box));
    const added=new Set(after.math.nodes.filter(n=>n.kind==='braid'&&!M.node(before,n.id)).map(n=>n.id));
    const a=blockPaths(before,r.box,old),b=blockPaths(after,r.box,added);
    const active=[...a.tracks].map(([key,{ps,color}])=>{
      const other=b.tracks.get(key).ps;
      const sample=(path,i)=>{
        const y=G.mix(path[0].y,path.at(-1).y,i/100);
        return {x:sampleX(path,y),y};
      };
      const pairs=Array.from({length:101},(_,i)=>[sample(ps,i),sample(other,i)]);
      return {key,color,pairs};
    });
    const bg=M.clone(before),fg=M.clone(before);
    bg.math.nodes=bg.math.nodes.filter(n=>!a.hidden.has(n.id));
    bg.math.wires=bg.math.wires.filter(w=>!a.hidden.has(w.id));
    fg.math.nodes=fg.math.nodes.filter(n=>n.id===r.box);fg.math.wires=[];
    const boxOver=r.left===(r.sign===1);
    const from=before.geometry.nodes[r.box],to=after.geometry.nodes[r.box];
    const draw=(t,hand)=>{
      if(t<=0||t>=1)return V.draw(t<=0?before:after,selection,emptyReport);
      const u=hand?t:ease(t);
      // A small nudge follows the pointer. As the hand passes through,
      // let each arm settle into its own crossing without moving the ends.
      const grip=hand?1-ease((t-.1)/.26):0;
      const dx=grip*((hand?.dx||0)-(to.x-from.x)*u);
      const dy=grip*((hand?.dy||0)-(to.y-from.y)*u);
      for(const part of [bg,fg])for(const n of part.math.nodes){
        const x=before.geometry.nodes[n.id],y=after.geometry.nodes[n.id];
        for(const k of ['x','y','width','height'])part.geometry.nodes[n.id][k]=G.mix(x[k],y[k],u);
      }
      fg.geometry.nodes[r.box].x+=dx;fg.geometry.nodes[r.box].y+=dy;
      const ground=[],bridges=[],upper=[];
      for(const {key,color,pairs} of active){
        const path=pairs.map(([p,q],i)=>{
          const weight=key==='neighbor'?0:key.startsWith('in')?ease(i/100):1-ease(i/100);
          return {x:G.mix(p.x,q.x,u)+dx*weight,y:G.mix(p.y,q.y,u)+dy*weight};
        });
        const over=key==='neighbor'?!boxOver:boxOver;
        if(over)bridges.push(line(path,'#fafbfd',17));
        (over?upper:ground).push('<g class="wire" data-slide-track="'+key+'">'+line(path,color)+'</g>');
      }
      const body=V.draw(fg,selection,emptyReport);
      return ground.join('')+(boxOver?'':body)+bridges.join('')+upper.join('')+(boxOver?body:'')+V.draw(bg,[],emptyReport);
    };
    const center=(d,ids)=>[...ids].reduce((sum,id)=>sum+d.geometry.nodes[id].y,0)/ids.size;
    draw.crossing=[center(before,old),center(after,added)];
    return draw;
  }
  function tween(before,after) {
    // Anchor replay at the visible crossing when a formerly finite
    // braid is first dragged, in either direction through the journal.
    for(const n of before.math.nodes){
      if(n.kind!=='braid')continue;
      const a=before.geometry.nodes[n.id],b=after.geometry.nodes[n.id];
      if(!a.contact&&b.contact)before=G.braidGrip(before,n.id)?.pose(0,0)||before;
      if(a.contact&&!b.contact)after=G.braidGrip(after,n.id)?.pose(0,0)||after;
    }
    const d=M.clone(before);
    return t=>{
      const f=ease(t);
      for(const [k,b]of Object.entries(d.geometry.nodes)){
        const l=before.geometry.nodes[k],r=after.geometry.nodes[k];
        for(const u of ['x','y','width','height'])b[u]=G.mix(l[u],r[u],f);
      }
      for(const [k,w]of Object.entries(d.geometry.wires)){
        const l=before.geometry.wires[k].bends,r=after.geometry.wires[k].bends;
        if(!l.length&&!r.length)continue;
        w.bends=Array.from({length:47},(_,i)=>[0,1].map(j=>G.mix(l[i]?.[j]||0,r[i]?.[j]||0,f)));
      }
      return V.draw(d,[],emptyReport);
    };
  }
  // Named laws have no canonical motion. Keep the untouched context visible
  // once, and blend only the two local drawings. Interpolate any layout shifts.
  function assumption(event){
    const {before,after,axiom}=event;
    const stable=new Set(before.math.nodes.filter(n=>M.same(n,M.node(after,n.id))).map(n=>n.id));
    const wires=new Set(before.math.wires.filter(w=>stable.has(w.from[0])&&stable.has(w.to[0])&&
      M.same(w,M.wire(after,w.id))&&M.same(before.geometry.wires[w.id],after.geometry.wires[w.id])).map(w=>w.id));
    const context=M.clone(before);
    context.math.nodes=context.math.nodes.filter(n=>stable.has(n.id));
    context.math.wires=context.math.wires.filter(w=>wires.has(w.id));
    const moving=context.math.nodes.map(n=>n.id).filter(id=>!M.same(before.geometry.nodes[id],after.geometry.nodes[id]));
    const fixed=moving.length?'':V.draw(context,[],emptyReport);
    function local(d){
      const graph=M.clone(d),pieces=graph.math.nodes.filter(n=>!stable.has(n.id));
      const edges=graph.math.wires.filter(w=>!wires.has(w.id));
      const bodies={...graph,math:{...graph.math,nodes:pieces,wires:[]}};
      const boxes=V.draw(bodies,[],emptyReport);
      function draw(){
        return edges.map(w=>{
          const ps=G.points(graph,w),color=M.color(graph,M.portType(graph,'from',w.from));
          return line(ps,color);
        }).join('')+boxes;
      }
      for(const id of moving)graph.geometry.nodes[id]=context.geometry.nodes[id];
      const svg=moving.length?'':draw();
      return {graph,pieces,edges,draw:()=>svg||draw()};
    }
    const lhs=local(before),rhs=local(after);
    // On a single typed strand two identical endomorphisms can visibly blend
    // into one when, and only when, a user explicitly applied that equation.
    const pair=lhs.pieces.length===2?lhs:rhs,one=pair===lhs?rhs:lhs;
    function unaryChain(){
      if(pair.pieces.length!==2||one.pieces.length!==1||pair.edges.length!==3||one.edges.length!==2)return;
      const n=one.pieces[0],k=n.generator;
      if(n.kind!=='box'||!pair.pieces.every(p=>p.kind==='box'&&p.generator===k))return;
      const sig=M.signature(one.graph,n);
      if(sig.inputs.length!==1||!M.same(sig.inputs,sig.outputs))return;
      const first=a=>a.edges.find(w=>stable.has(w.from[0])),last=a=>a.edges.find(w=>stable.has(w.to[0]));
      const a=first(pair),b=last(pair),c=first(one),d=last(one);
      if(!a||!b||!c||!d||!M.same(a.from,c.from)||!M.same(b.to,d.to))return;
      if(!pair.edges.some(w=>w.from[0]===a.to[0]&&w.to[0]===b.from[0]))return;
      const x=pair.graph.geometry.nodes[a.to[0]],y=pair.graph.geometry.nodes[b.from[0]],z=one.graph.geometry.nodes[n.id];
      const shade=M.color(one.graph,sig.inputs[0]),text=V.escape(M.label(one.graph,k));
      const mixGeometry=(shape,v)=>{
        const result={};
        for(const key of ['x','y','width','height'])result[key]=G.mix(shape[key],z[key],v);
        return result;
      };
      const blend=(left,right,u)=>left.map((p,i)=>({x:G.mix(p.x,right[i].x,u),y:G.mix(p.y,right[i].y,u)}));
      const twoDoc=pair===lhs?before:after,oneDoc=pair===lhs?after:before;
      const top=G.points(twoDoc,a),bottom=G.points(twoDoc,b);
      const inPath=G.points(oneDoc,c),outPath=G.points(oneDoc,d);
      const middle=G.points(twoDoc,pair.edges.find(w=>w!==a&&w!==b));
      const ink=(p,alpha=1)=>`<circle cx="${p.x}" cy="${p.y}" r="4.8" opacity="${alpha}" fill="${shade}" stroke="white" stroke-width="1.8"/>`;
      const body=(b,t)=>`<g class="axiomPiece" transform="translate(${b.x} ${b.y})">
        <rect x="${-b.width/2}" y="${-b.height/2}" width="${b.width}" height="${b.height}" rx="13" fill="white" stroke="${t>.02?'#8355d7':'#354355'}" stroke-width="${1.8+.8*t}" filter="url(#shadow)"/>
        <text class="math" y="10" font-size="34" text-anchor="middle" fill="#17253d">${text}</text></g>`;
      return u=>{
        const v=pair===lhs?u:1-u,p=mixGeometry(x,v),q=mixGeometry(y,v),accent=Math.sin(Math.PI*v);
        const incoming=blend(top,inPath,v),outgoing=blend(bottom,outPath,v);
        const link=middle.map(a=>({x:G.mix(a.x,z.x,v),y:G.mix(a.y,z.y,v)}));
        const gap=q.y-q.height/2-(p.y+p.height/2),inside=ease(gap/32);
        const upper={x:p.x,y:p.y+p.height/2},lower={x:q.x,y:q.y-q.height/2};
        link.forEach((a,i)=>{a.y+=z.height*(.5-i/(link.length-1))*v;});
        const join=gap>0?line(link,shade):line([upper,lower],shade);
        // Combine overlapping outlines into a single outline near the merge.
        const collapse=ease(1-(q.y-p.y)/Math.max(1,p.height*.84));
        const shell={x:(p.x+q.x)/2,y:(p.y+q.y)/2,width:Math.max(p.width,q.width)+Math.abs(p.x-q.x),height:q.y-p.y+(p.height+q.height)/2};
        const faces=collapse>0?`<g opacity="${1-collapse}">${body(p,accent)+body(q,accent)}</g>
          <g opacity="${collapse}">${body(shell,accent)}</g>`:body(p,accent)+body(q,accent);
        return line(incoming,shade)+line(outgoing,shade)+join+faces+ink(incoming.at(-1))+ink(outgoing[0])+ink(upper,inside)+ink(lower,inside);
      };
    }
    const merge=unaryChain();
    return t=>{
      const u=ease(t);
      for(const id of moving)for(const k of ['x','y','width','height'])
        context.geometry.nodes[id][k]=G.mix(before.geometry.nodes[id][k],after.geometry.nodes[id][k],u);
      const bg=fixed||V.draw(context,[],emptyReport);
      const center=merge?merge(u):`<g opacity="${1-u}">${lhs.draw()}</g><g opacity="${u}">${rhs.draw()}</g>`;
      return `<g class="axiomContext">${bg}</g><g class="axiomChange" data-rule="${V.escape(axiom.ruleId)}">${center}</g>`;
    };
  }
  function frames(event){
    if(event.kind==='user axiom'&&event.axiom)return assumption(event);
    const {before,after,rewrite}=event;
    if(rewrite){
      const reverse=event.action==='undo',a=reverse?after:before,b=reverse?before:after;
      const rule=R.find(a).find(r=>r.id===rewrite);
      if(rule?.rule==='block-naturality'){
        const render=morphBlock(a,b,rule);
        return reverse?t=>render(1-t):render;
      }
      if(rule && ['naturality','cancel','yang-baxter'].includes(rule.rule)){
        const render=morph(a,b,rule);
        return t=>render(rule.rule==='naturality'?ease(reverse?1-t:t):reverse?1-t:t);
      }
    }
    if(M.same(before.math,after.math)&&M.same(before.geometry.labels,after.geometry.labels))return tween(before,after);
    const l=V.draw(before),r=V.draw(after);
    return t=>`<g opacity="${1-ease(t)}">${l}</g><g opacity="${ease(t)}">${r}</g>`;
  }
  let current=null;
  function stop(){
    if(current){cancelAnimationFrame(current.id);const finish=current.finish;current=null;finish(false);}
  }
  function animate(event,target,finish,ms=1050) {
    stop();
    if(matchMedia('(prefers-reduced-motion: reduce)').matches||ms<1)return finish(true);
    let render;
    try{render=frames(event);}catch{return finish(true);}
    play(render,target,finish,ms);
  }
  // Finish only the small remainder of a hand-driven slide. Never replay
  // its already travelled part when the local command is acknowledged.
  function settle(flow,place,target,finish){
    stop();
    const {render,t}=flow,ms=Math.min(285,Math.abs(place-t)*440);
    if(ms<12||matchMedia('(prefers-reduced-motion: reduce)').matches)return finish(true);
    play(u=>render(G.mix(t,place,1-(1-u)**2)),target,finish,ms);
  }
  function play(render,target,finish,ms){
    const start=performance.now();
    current={finish,id:0};
    function tick(now){
      const t=G.clamp((now-start)/ms,0,1);
      if(t>=1){current=null;finish(true);return;}
      target.innerHTML=render(t);
      current.id=requestAnimationFrame(tick);
    }
    tick(start);
  }
  return {animate,stop,frames,settle,slide:morph,get active(){return !!current;}};
})(Model,Geometry,View,Rules);
