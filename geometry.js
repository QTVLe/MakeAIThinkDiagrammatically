'use strict';
var Geometry = ((M) => {
  const N=48;
  const {node,signature,portType,boundary,ensure}=M;
  const mix=(a,b,t)=>a+(b-a)*t;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const smooth=t=>t*t*(3-2*t);
  const base=(a,b,t)=>({x:mix(a.x,b.x,smooth(t)),y:mix(a.y,b.y,t)});
  function port(d,side,[k,i]) {
    const n=node(d,k),b=d.geometry.nodes[k],out=side==='from';
    if(boundary(n)||b.apex||b.contact)return {x:b.x,y:b.y};
    const count=signature(d,n)[out?'outputs':'inputs'].length;
    const pitch=n.kind==='braid'?b.width:(count<=1?0:(b.width-40)/(count-1));
    return {x:b.x+(i-(count-1)/2)*pitch,y:b.y+(out?1:-1)*b.height/2};
  }
  function knots(a,b,bends=[]) {
    return Array.from({length:N+1},(_,i)=>{
      const p=base(a,b,i/N),offset=bends[i-1];
      return offset?{x:p.x+offset[0],y:p.y+offset[1]}:p;
    });
  }
  // Shared x/y slopes at crossing seams. A monotone harmonic mean avoids
  // overshooting a lane. The renderer and the geometric screen use the same
  // cubics, while hand-shaped wires keep the exact stored material samples.
  function seam(d,side,p){
    const n=node(d,p[0]);
    if(n.kind!=='braid')return 0;
    const w=d.math.wires.find(w=>M.same(w[side],p));
    if(!w)return 0;
    const a=port(d,'from',w.from),b=port(d,'to',w.to);
    if(b.y<=a.y)return 0;
    const box=d.geometry.nodes[n.id],j=side==='to'?p[1]:1-p[1];
    if(box.contact){
      // Both halves use the same local tangent. The harmonic mean keeps
      // the shared tangent within the two measured slopes, including
      // nearly horizontal passes just next to an extremum.
      const slope=(wire,end)=>{
        if(!wire)return 0;
        const start=port(d,'from',wire.from),endpt=port(d,'to',wire.to);
        if(start.y>=endpt.y)return 0;
        const bends=d.geometry.wires[wire.id].bends;
        if(!bends.length)return (endpt.x-start.x)/(endpt.y-start.y);
        const ps=knots(start,endpt,bends),a=end==='to'?ps[N-1]:ps[0],b=end==='to'?ps[N]:ps[1];
        return b.y>a.y?(b.x-a.x)/(b.y-a.y):0;
      };
      const opposite=side==='to'?'from':'to';
      const next=d.math.wires.find(t=>t[opposite][0]===n.id&&t[opposite][1]===1-p[1]);
      const u=slope(w,side),v=slope(next,opposite);
      return u*v>0?2*u*v/(u+v):0;
    }
    const v=(j?-1:1)*box.width/box.height;
    const bends=d.geometry.wires[w.id].bends;
    if(bends.length){
      const ps=knots(a,b,bends),start=side==='from';
      const l=start?a:ps[N-3],r=start?ps[3]:b;
      if(r.y<=l.y)return 0;
      const u=(r.x-l.x)/(r.y-l.y);
      return u*v>0?Math.sign(v)*Math.min(1.85*Math.abs(v),Math.abs(u)):0;
    }
    const u=(b.x-a.x)/(b.y-a.y);
    return u*v>0?2*u*v/(u+v):0;
  }
  function arc(a,b,first,last){
    const ps=knots(a,b),h=b.y-a.y,dx=h*first,dy=h*last;
    if(first||last)ps.forEach((p,i)=>{
      const t=i/N;p.x+=t*(1-t)*((1-t)*dx-t*dy);
    });
    Object.defineProperty(ps,'cubic',{value:[{x:a.x+dx/3,y:a.y+h/3},{x:b.x-dy/3,y:b.y-h/3}]});
    return ps;
  }
  function points(d,w){
    const a=port(d,'from',w.from),b=port(d,'to',w.to),bends=d.geometry.wires[w.id].bends;
    const first=seam(d,'from',w.from),last=seam(d,'to',w.to);
    // A free cup or cap is the common horizontal tangent of its two
    // material leads. The zero-size seam is still an ordered, typed node.
    const start=d.geometry.nodes[w.from[0]].apex,end=d.geometry.nodes[w.to[0]].apex;
    if(!bends.length&&!start&&!end)return arc(a,b,first,last);
    const ps=knots(a,b,bends);
    if(!bends.length){
      const x=Math.max(16,Math.abs(b.x-a.x)*.54),y=(b.y-a.y)/3;
      const u=start?{x:a.x+(w.from[1]?x:-x),y:a.y}:{x:a.x+y*first,y:a.y+y};
      const v=end?{x:b.x+(w.to[1]?x:-x),y:b.y}:{x:b.x-y*last,y:b.y-y};
      for(let i=1;i<N;i++)ps[i]=cubic(a,u,v,b,i/N);
      Object.defineProperty(ps,'cubic',{value:[u,v]});
    }
    Object.defineProperty(ps,'flat',{value:[start,end]});
    Object.defineProperty(ps,'seams',{value:[first,last]});return ps;
  }
  function strand(d,n,i){
    const a=[n.id,i],b=[n.id,1-i];
    return arc(port(d,'to',a),port(d,'from',b),seam(d,'to',a),seam(d,'from',b));
  }
  function cubic(a,u,v,b,t){
    const s=1-t,f=k=>s*s*s*a[k]+3*t*s*s*u[k]+3*t*t*s*v[k]+t*t*t*b[k];
    return {x:f('x'),y:f('y')};
  }
  // Resample by length, including both original endpoints, so splitting
  // a long freehand strand never ties one half to a rigid template.
  function resample(points){
    const ds=[0];
    for(let i=1;i<points.length;i++)ds.push(ds.at(-1)+dist(points[i-1],points[i]));
    ensure(ds.at(-1)>0,'Give the two ends some separation.');
    let k=1;
    return Array.from({length:N+1},(_,i)=>{
      if(!i||i===N)return points[i?points.length-1:0];
      const t=i/N*ds.at(-1);
      while(k<points.length-1&&ds[k]<t)k++;
      const f=(t-ds[k-1])/(ds[k]-ds[k-1]||1),a=points[k-1],b=points[k];
      return {x:mix(a.x,b.x,f),y:mix(a.y,b.y,f)};
    });
  }
  function fitted(points){
    const ps=resample(points);
    return retrace(ps).first?ease(ps,.002):offsets(ps);
  }
  function offsets(ps) {
    return ps.slice(1,-1).map((p,i)=>{
      const a=base(ps[0],ps[N],(i+1)/N);
      return [p.x-a.x,p.y-a.y];
    });
  }
  function sample(ps,t) {
    const i=clamp(Math.floor(t*N),0,N-1),f=clamp(t*N-i,0,1);
    return {x:mix(ps[i].x,ps[i+1].x,f),y:mix(ps[i].y,ps[i+1].y,f)};
  }
  const round=x=>Math.round(x*100)/100;
  const xy=p=>`${round(p.x)} ${round(p.y)}`;
  // Limit the vertical tangents so a monotonically descending interval cannot
  // acquire a hidden reversal between knots. Horizontal motion stays unconstrained.
  function ySlope(prev,here,next){
    const u=here.y-prev.y,v=next.y-here.y;
    if(u*v<=0)return 0;
    return Math.sign(u)*Math.min(Math.abs((u+v)/2),1.5*Math.abs(u),1.5*Math.abs(v));
  }
  // Fit a short chain of cubic arcs to the stored material samples. Keep
  // end tangents vertical at ports and never smooth away a y extremum.
  function path(ps) {
    if(ps.cubic)return 'M'+xy(ps[0])+'C'+xy(ps.cubic[0])+' '+xy(ps.cubic[1])+' '+xy(ps.at(-1));
    if(ps.length<3)return simple(ps[0],ps.at(-1));
    const last=ps.length-1;
    let result='M'+xy(ps[0]);
    function tangent(i,length,delta){
      const a=ps[i-1]||ps[i],p=ps[i],b=ps[i+1]||ps[i];
      if((i===0||i===last)&&ps.flat?.[i?1:0])return {x:(b.x-a.x)*length/3,y:0};
      const vertical=i===0?b.y-p.y:i===last?p.y-a.y:ySlope(a,p,b);
      const y=vertical*delta>0?Math.sign(delta)*Math.min(Math.abs(vertical)*length/3,Math.abs(delta)*.5):0;
      return {x:i===0||i===last?y*(ps.seams?.[i?1:0]||0):(b.x-a.x)*length/6,y};
    }
    function fit(lo,hi){
      const a=ps[lo],b=ps[hi],n=hi-lo,dy=b.y-a.y,u=tangent(lo,n,dy),v=tangent(hi,n,dy);
      const c={x:a.x+u.x,y:a.y+u.y},d={x:b.x-v.x,y:b.y-v.y};
      let max=.35,split=-1;
      for(let i=lo+1;i<hi;i++){
        if((ps[i].y-ps[i-1].y)*(ps[i+1].y-ps[i].y)<0){split=i;break;}
        const t=(i-lo)/n,s=1-t;
        const coord=k=>s*s*s*a[k]+3*s*s*t*c[k]+3*s*t*t*d[k]+t*t*t*b[k];
        const err=Math.hypot(coord('x')-ps[i].x,coord('y')-ps[i].y);
        if(err>max){max=err;split=i;}
      }
      if(split!==-1){fit(lo,split);fit(split,hi);return;}
      result+='C'+xy(c)+' '+xy(d)+' '+xy(b);
    }
    fit(0,last);
    return result;
  }
  function simple(a,b) {
    return `M${xy(a)}C${round(a.x)} ${round(mix(a.y,b.y,1/3))} ${round(b.x)} ${round(mix(a.y,b.y,2/3))} ${xy(b)}`;
  }
  function nearest(ps,q) {
    let best={distance:Infinity};
    for(let i=1;i<ps.length;i++){
      const a=ps[i-1],b=ps[i],dx=b.x-a.x,dy=b.y-a.y;
      const u=clamp(((q.x-a.x)*dx+(q.y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);
      const p={x:a.x+u*dx,y:a.y+u*dy},distance=dist(p,q);
      if(distance<best.distance)best={distance,p,t:(i-1+u)/(ps.length-1)};
    }
    return best;
  }
  // Pull a smooth neighbourhood in material coordinates. The two ends stay pinned.
  function pull(ps,t,dx,dy,radius) {
    t=clamp(t,1/N,1-1/N);
    const length=ps.slice(1).reduce((s,p,i)=>s+dist(p,ps[i]),0);
    const r=radius??clamp(148/Math.max(1,length),0.12,0.83);
    const weights=ps.map((_,i)=>{
      const u=i/N;
      const fade=smooth(Math.min(1,u/Math.min(t,r*0.62),(1-u)/Math.min(1-t,r*0.62)));
      return Math.max(0,1-((u-t)/r)**2)**3*fade;
    });
    const i=Math.floor(t*N),scale=mix(weights[i],weights[i+1],t*N-i);
    return offsets(ps.map((p,i)=>({x:p.x+dx*weights[i]/scale,y:p.y+dy*weights[i]/scale})));
  }
  // Amount of upward retracing, measured against the highest point
  // already reached in the direction of the wire. A flat tangent is zero.
  function retrace(ps){
    let high=-Infinity,back=0,first=null;
    for(let i=0;i<ps.length;i++){
      const p=ps[i];
      if(p.y<=high&&!first)first=p;
      back=Math.max(back,high-p.y);high=Math.max(high,p.y);
    }
    return {back,first};
  }
  // Project sampled heights onto increasing heights, keeping x samples
  // and both ports fixed. Pool adjacent violations with a small positive
  // slope so a barely flat patch cannot become another backwards segment.
  function ease(ps,maxStep=.75){
    const a=ps[0].y,b=ps.at(-1).y,h=b-a,n=ps.length-1;
    ensure(h>0,'The receiving end is level with or above the sending end. Move one end or add a typed turn.');
    const step=Math.min(maxStep,h/n*.21),blocks=[];
    for(let i=1;i<n;i++){
      let sum=ps[i].y-step*i,count=1;
      while(blocks.length&&blocks.at(-1).avg>=sum/count){
        const prev=blocks.pop();sum+=prev.sum;count+=prev.count;
      }
      blocks.push({sum,count,avg:sum/count});
    }
    let i=1;
    const out=[ps[0]];
    for(const {count,avg} of blocks){
      const mean=clamp(avg,a,b-step*n);
      for(let j=0;j<count;j++,i++)out.push({x:ps[i].x,y:mean+i*step});
    }
    out.push(ps[n]);return offsets(out);
  }
  function rect(b,pad=0) {
    return {left:b.x-b.width/2-pad,top:b.y-b.height/2-pad,right:b.x+b.width/2+pad,bottom:b.y+b.height/2+pad};
  }
  const inside=(r,p)=>p.x>=r.left && p.x<=r.right && p.y>=r.top && p.y<=r.bottom;
  const overlap=(a,b)=>a.left<=b.right && a.right>=b.left && a.top<=b.bottom && a.bottom>=b.top;
  function bounds(d,selected) {
    const ps=[];
    for(const n of d.math.nodes){
      if(selected && !selected.includes(n.id))continue;
      const b=d.geometry.nodes[n.id],r=rect(b,boundary(n)?38:12);
      ps.push({x:r.left,y:r.top},{x:r.right,y:r.bottom});
    }
    for(const w of d.math.wires)if(!selected||selected.includes(w.id))ps.push(...points(d,w));
    if(!ps.length)return null;
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(const p of ps){left=Math.min(left,p.x);top=Math.min(top,p.y);right=Math.max(right,p.x);bottom=Math.max(bottom,p.y);}
    return {left,top,right,bottom,width:right-left,height:bottom-top,x:(left+right)/2,y:(top+bottom)/2};
  }
  function intersection(a,b,c,d) {
    const x=b.x-a.x,y=b.y-a.y,u=d.x-c.x,v=d.y-c.y,e=c.x-a.x,f=c.y-a.y,det=x*v-y*u;
    if(Math.abs(det)<1e-9) {
      if(Math.abs(e*y-f*x)>1e-7)return;
      const sq=x*x+y*y;
      if(sq<1e-9)return;
      const t0=(e*x+f*y)/sq,t1=t0+(u*x+v*y)/sq;
      const l=Math.max(0,Math.min(t0,t1)),h=Math.min(1,Math.max(t0,t1));
      if(l>h+1e-8)return;
      return {x:a.x+x*(l+h)/2,y:a.y+y*(l+h)/2,t:(l+h)/2,s:0,overlap:true};
    }
    const t=(e*v-f*u)/det,s=(e*y-f*x)/det;
    if(t< -1e-8||t>1+1e-8||s< -1e-8||s>1+1e-8)return;
    return {x:a.x+t*x,y:a.y+t*y,t,s};
  }
  function segmentInRect(p,q,box){
    if(inside(box,p)||inside(box,q))return true;
    if(Math.max(p.x,q.x)<box.left||Math.min(p.x,q.x)>box.right||Math.max(p.y,q.y)<box.top||Math.min(p.y,q.y)>box.bottom)return false;
    // Clip a potentially long segment to the open interior of the rectangle.
    let lo=0,hi=1;
    for(const [a,b,u,v] of [[p.x,q.x,box.left,box.right],[p.y,q.y,box.top,box.bottom]]){
      if(a===b)continue;
      const x=(u-a)/(b-a),y=(v-a)/(b-a);
      lo=Math.max(lo,Math.min(x,y));hi=Math.min(hi,Math.max(x,y));
    }
    return lo<=hi;
  }
  function extent(ps){
    const xs=ps.map(p=>p.x),ys=ps.map(p=>p.y);
    return {left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys)};
  }
  function crossPoints(p,q,self=false) {
    const hits=[];
    for(let i=1;i<p.length;i++){
      const a=p[i-1],b=p[i];
      for(let j=self?i+2:1;j<q.length;j++){
        const c=q[j-1],d=q[j];
        if(Math.min(a.y,b.y)>Math.max(c.y,d.y)||Math.max(a.y,b.y)<Math.min(c.y,d.y)||
          Math.min(a.x,b.x)>Math.max(c.x,d.x)||Math.max(a.x,b.x)<Math.min(c.x,d.x))continue;
        const h=intersection(a,b,c,d);
        if(h && !hits.some(k=>dist(h,k)<5)) {
          hits.push({...h,t:(i-1+h.t)/N,s:(j-1+h.s)/N});
          if(hits.length>=8)return hits;
        }
      }
    }
    return hits;
  }
  function order(d) {
    const sort=(list)=>[...list].sort((a,b)=>d.geometry.nodes[a].x-d.geometry.nodes[b].x);
    return {type:'order',inputs:sort(d.math.inputs),outputs:sort(d.math.outputs)};
  }
  // Ordered endpoints are identities, not just a word of object labels.
  function orderChange(d){
    const next=order(d),ids=[];
    for(const side of ['inputs','outputs'])next[side].forEach((id,i)=>{
      if(d.math[side][i]!==id)ids.push(id);
    });
    return ids.length?{next,ids}:null;
  }
  function inspect(d) {
    const {math:m,geometry:g}=d, issues=[],hits=[],badWires=new Set(),open=[],used=new Set(),strands=[];
    const issue=(code,message,ids)=>issues.push({code,message,ids});
    for(const w of m.wires){
      for(const side of ['from','to'])used.add(M.portKey(side,w[side]));
      const a=portType(d,'from',w.from),b=portType(d,'to',w.to);
      if(a!==b){
        issue('type',`Type mismatch · ${M.label(d,a)} → ${M.label(d,b)}`,[w.id]);
        badWires.add(w.id);
      }
      const ps=points(d,w);
      strands.push({id:w.id,ps,w});
      if(ps.some((p,i)=>i>0 && p.y<=ps[i-1].y)){
        issue('reverse',ps.at(-1).y<=ps[0].y?'The receiving end is level with or above the start':'A bend doubles back between its ports',[w.id]);
        badWires.add(w.id);
      }
      if(crossPoints(ps,ps,true).length)issue('loop','A strand crosses itself',[w.id]);
      for(const side of ['from','to']){
        const [k,i]=w[side];
        if(!g.nodes[k].apex)continue;
        const p=ps[side==='from'?1:N-1];
        if((p.x-g.nodes[k].x)*(i?1:-1)<=0)issue('turn','A turn needs one leg on each side',[w.id,k]);
      }
    }
    for(const n of m.nodes){
      for(const p of M.ports(d,n))if(!used.has(M.portKey(p.side,p.p)))open.push(p);
      if(n.kind==='braid'&&g.nodes[n.id].contact){
        const b=g.nodes[n.id];
        for(const side of ['from','to']){
          const pair=[0,1].map(i=>strands.find(s=>s.w&&s.w[side][0]===n.id&&s.w[side][1]===i));
          if(!pair.every(Boolean))continue;
          const [l,r]=pair.map(s=>s.ps[side==='from'?1:N-1]);
          const delta=(r.x-b.x)*Math.abs(l.y-b.y)-(l.x-b.x)*Math.abs(r.y-b.y);
          if(delta<=1e-8)issue('turn','The two legs have changed sides at this crossing',[n.id,...pair.map(s=>s.id)]);
        }
      }else if(n.kind==='braid')for(const i of [0,1])strands.push({id:n.id,ps:strand(d,n,i),i});
    }
    if(open.length)issue('open',`${open.length} open port${open.length===1?'':'s'}`,Array.from(new Set(open.map(p=>p.p[0]))));
    const change=orderChange(d);
    if(change)issue('order','Some endpoints have traded places',change.ids);
    for(const list of [m.inputs,m.outputs]){
      if(list.some((k,i)=>i && g.nodes[k].x===g.nodes[list[i-1]].x))issue('alignment','Separate boundary points horizontally',list);
    }
    for(const s of strands)s.extent=extent(s.ps);
    const inner=m.nodes.filter(n=>!boundary(n)&&!g.nodes[n.id].apex&&!g.nodes[n.id].contact);
    // Endpoints at different heights can slide vertically to a common
    // boundary whenever that extension is empty. Check the actual column
    // rather than forcing even a distant end past every process on the page.
    for(const [ends,sign] of [[m.inputs,-1],[m.outputs,1]]){
      for(const k of ends){
        const p=g.nodes[k];if(p.tip)continue;
        const ray={left:p.x,right:p.x,top:sign<0?-Infinity:p.y+1e-6,bottom:sign<0?p.y-1e-6:Infinity};
        const obstacle=inner.find(n=>overlap(rect(g.nodes[n.id]),ray))||
          strands.find(s=>overlap(s.extent,ray)&&s.ps.some((q,i)=>i&&segmentInRect(s.ps[i-1],q,ray)));
        if(obstacle)issue('boundary',sign<0?'A strand or box sits above this input':'A strand or box sits below this output',[k,obstacle.id]);
      }
    }
    for(let i=0;i<inner.length;i++){
      const a=inner[i],r=rect(g.nodes[a.id],-0.1);
      for(const b of inner.slice(i+1))if(overlap(r,rect(g.nodes[b.id])))issue('collision','Overlapping diagram elements',[a.id,b.id]);
      for(const s of strands){
        if(a.id===s.id||!overlap(r,s.extent))continue;
        if(s.ps.some((p,i)=>i && segmentInRect(s.ps[i-1],p,r))){
          issue('collision',a.kind==='box'?'A strand passes through a box':'A strand enters the crossing from the side',[a.id,s.id]);
        }
      }
    }
    for(let i=0;i<strands.length;i++)for(const b of strands.slice(i+1)){
      const a=strands[i];
      if(a.id===b.id||!overlap(a.extent,b.extent))continue;
      for(const h of crossPoints(a.ps,b.ps)) {
        if(a.w&&b.w&&['from','to'].some(side=>{
          const k=a.w[side][0],p=g.nodes[k];
          return (p.apex&&b.w[side][0]===k||p.contact&&(b.w.to[0]===k||b.w.from[0]===k))&&dist(h,p)<1e-6;
        }))continue;
        if(a.w && b.i!=null) {
          const isPort=(h.t<1e-6 && a.w.from[0]===b.id && 1-a.w.from[1]===b.i) ||
                       (h.t>1-1e-6 && a.w.to[0]===b.id && a.w.to[1]===b.i);
          if(isPort && (h.s<1e-6 || h.s>1-1e-6))continue;
        }
        if(!hits.some(m=>m.a===a.id && m.b===b.id))issue('intersection','Unmarked intersection · choose over or under',[a.id,b.id]);
        hits.push({...h,a:a.id,b:b.id,convertible:!!(a.w && b.w && !h.overlap)});
      }
    }
    const status=issues.some(i=>i.code==='type')?'Ill-typed':open.length?'Incomplete':issues.length?'Exploratory':'Well typed';
    return {status,issues,hits,badWires,open};
  }
  // Record a transverse crossing at the actual point of contact. Four
  // half-wires meet there. Their port indices encode which line passes
  // over, even for identically coloured strands. The material samples on
  // either side still belong to those strands.
  function contact(d,h,sign,fresh=M.id){
    ensure(h?.convertible&&[1,-1].includes(sign),'Choose one crossing and its sign.');
    const lines=[[h.a,h.t],[h.b,h.s]].map(([id,f])=>{
      const w=M.wire(d,id),ps=points(d,w),j=clamp(Math.floor(f*N),0,N-1);
      ensure(!retrace(ps).first&&f>1e-5&&f<1-1e-5,'Separate the turn from this crossing.');
      return {w,ps,f,dx:ps[j+1].x-ps[j].x,dy:ps[j+1].y-ps[j].y};
    });
    const [a,b]=lines,cross=a.dx*b.dy-a.dy*b.dx;
    ensure(Math.abs(cross)>1e-8,'These two paths touch without a clear transverse crossing.');
    if(cross<0)lines.reverse();
    const k=fresh('beta'),p={x:h.x,y:h.y};
    const commands=[{type:'remove',ids:[h.a,h.b]},
      {type:'add',kind:'braid',id:k,...p,width:38,height:32,contact:true,sign,
        types:lines.map(({w})=>portType(d,'from',w.from))}];
    lines.forEach(({w,ps,f},i)=>{
      const before=ps.filter((q,j)=>j/N<f&&q.y<p.y),after=ps.filter((q,j)=>j/N>f&&q.y>p.y);
      ensure(before.length&&after.length,'Move the crossing off the end of the wire.');
      commands.push({type:'connect',id:w.id,from:w.from,to:[k,i],bends:fitted([...before,p])},
        {type:'connect',id:fresh('link'),from:[k,1-i],to:w.to,bends:fitted([p,...after])});
    });
    return commands;
  }
  // Turn the four finite leads of a drawn braid into a meeting point.
  // Keep their occurrence and wire IDs, sign and ordered ports intact.
  // Each remote end stays pinned. Vertical compression uses a positive
  // scale on each arm so a drag cannot reverse one of the four leads.
  function braidGrip(d,id){
    const braid=node(d,id),box=d.geometry.nodes[id];
    if(braid?.kind!=='braid')return null;
    const rails=[0,1].map(i=>strand(d,braid,i));
    const hit=box.contact?box:crossPoints(...rails)[0];
    if(!hit||hit.overlap)return null;
    const arms=[];
    for(const side of ['to','from'])for(const i of [0,1]){
      const w=d.math.wires.find(w=>w[side][0]===id&&w[side][1]===i);
      if(!w||M.tip(d,side,w[side]))return null;
      const top=side==='to',j=top?i:1-i;
      let ps=points(d,w);
      if(!box.contact){
        const p={x:hit.x,y:hit.y};
        const material=top?[...ps,...rails[j].slice(1).filter(q=>q.y<hit.y),p]:
          [p,...rails[j].slice(0,-1).filter(q=>q.y>hit.y),...ps];
        ps=resample(material);
      }
      const end=top?ps[0]:ps.at(-1);
      const span=hit.y-end.y;
      if((top?1:-1)*span<=0)return null;
      arms.push({id:w.id,ps,end,span});
    }
    const pose=(dx,dy)=>{
      const next=M.clone(d);
      const c=next.geometry.nodes[id];
      Object.assign(c,{contact:true,x:hit.x+dx,y:hit.y+dy,width:38,height:32});
      for(const {id:k,ps,end,span} of arms){
        const bends=offsets(ps.map(p=>{
          const t=(p.y-end.y)/span;
          return {x:p.x+smooth(t)*dx,y:p.y+t*dy};
        }));
        next.geometry.wires[k]={bends};
      }
      return next;
    };
    const clear=a=>!inspect(a).issues.length;
    if(!box.contact&&!clear(pose(0,0)))return null;
    function pull(dx,dy){
      ensure([dx,dy].every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6),'Use finite crossing offsets.');
      const result=t=>({after:pose(dx*t,dy*t),fraction:t});
      const desired=result(1);
      if(clear(desired.after))return desired;
      let lo=0,hi=1,last=null;
      for(let i=0;i<10;i++){
        const mid=(lo+hi)/2,next=result(mid);
        if(clear(next.after)){lo=mid;last=next;}else hi=mid;
      }
      return last;
    }
    return {pose,pull};
  }
  // Promote two crossing segments only on explicit request. Retain exterior bends.
  function promote(d,h,sign,maxRadius=52,preferPoint=true) {
    ensure(h?.convertible,'Separate these strands first, then insert a crossing');
    const wa=M.wire(d,h.a),wb=M.wire(d,h.b),p=points(d,wa),q=points(d,wb);
    ensure([p,q].every(ps=>ps.every((s,i)=>!i||s.y>ps[i-1].y)),'A wire folds back between its ports. Choose Repair crossing to space the strands and preserve the crossing.');
    // Prefer the measured contact to a rectangular braid template.
    // Check the four tangents after resampling. Tangent contact, touching
    // tips and unsupported near-degeneracies must not invent a sign.
    if(preferPoint){
      try{
        const cs=contact(d,h,sign),tentative=M.apply(d,cs);
        const local=new Set(cs.slice(1).map(c=>c.id));
        const bad=inspect(tentative).issues.some(i=>i.code!=='intersection'&&i.code!=='order'&&i.ids.some(id=>local.has(id)));
        if(!bad)return cs;
      }catch{/* A finite-width crossing can sometimes separate a very short lead. */}
    }
    const half=Math.min(maxRadius,...[p,q].flatMap(ps=>[(h.y-ps[0].y)*0.76,(ps[N].y-h.y)*0.76]));
    ensure(half>=13,'Move this intersection further from its endpoints');
    function atY(ps,y){
      const i=ps.findIndex(p=>p.y>=y);
      return (i-1+(y-ps[i-1].y)/(ps[i].y-ps[i-1].y))/N;
    }
    const a=[wa,wb].map((w,i)=>{
      const ps=i?q:p,top=atY(ps,h.y-half),bot=atY(ps,h.y+half);
      return {w,ps,top,bot,x:sample(ps,top).x,end:sample(ps,bot).x};
    }).sort((a,b)=>a.x-b.x);
    ensure(a[0].end>a[1].end,'These strands do not exchange places cleanly');
    const width=clamp(((a[1].x-a[0].x)+(a[0].end-a[1].end))/2,33,158),k=M.id('beta');
    const commands=[{type:'remove',ids:[wa.id,wb.id]},
      {type:'add',kind:'braid',id:k,x:h.x,y:h.y,width,height:2*half,sign,types:a.map(({w})=>portType(d,'from',w.from))}];
    a.forEach(({w,ps,top,bot},i)=>{
      for(const before of [true,false]){
        const endX=h.x+(i?1:-1)*(before?1:-1)*width/2;
        const delta=endX-sample(ps,before?top:bot).x;
        const segment=Array.from({length:N+1},(_,j)=>{
          const t=j/N,p=sample(ps,before?t*top:mix(bot,1,t));
          p.x+=delta*smooth(before?t:1-t);return p;
        });
        commands.push({type:'connect',id:before?w.id:M.id('w'),from:before?w.from:[k,1-i],to:before?[k,i]:w.to,bends:offsets(segment)});
      }
    });
    return commands;
  }
  return {port,points,knots,strand,cubic,resample,fitted,offsets,path,simple,nearest,pull,retrace,ease,sample,mix,dist,clamp,rect,inside,overlap,bounds,inspect,promote,contact,braidGrip,crossPoints,order,orderChange};
})(typeof module==='object'?require('./model.js'):Model);
if(typeof module==='object')module.exports=Geometry;
