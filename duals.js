'use strict';
// Strict autonomous convention. Right raises the level, left lowers it.
// ε_k : A^k A^(k+1) → I, η_k : I → A^(k+1) A^k.
// Levels are signed integers. No identification modulo two.
var Duals=((M,G)=>{
  const {ensure,same,node,wire,signature,portType,label}=M;
  function supply(d){
    const used=new Set([...d.math.objects,...d.math.generators,...d.math.nodes,...d.math.wires].map(x=>x.id));
    return prefix=>{
      let a=1;
      while(used.has(prefix+a))a++;
      const id=prefix+a;used.add(id);return id;
    };
  }
  function unique(d,kind,text){
    let n=2,value=[...text].slice(0,55).join('');
    const names=d.math[kind].map(v=>label(d,v.id)),base=value;
    while(names.includes(value))value=base+'·'+n++;
    return value;
  }
  function level(d,id){
    const o=d.math.objects.find(o=>o.id===id);
    ensure(o,'Unknown object for dualization.');
    return o.dual||{base:id,power:0};
  }
  function dual(d,id,direction,fresh=supply(d)){
    ensure(['left','right'].includes(direction),'Choose a left or right dual.');
    const a=level(d,id),base=a.base,power=a.power+(direction==='right'?1:-1);
    if(!power)return {id:base,commands:[]};
    const existing=d.math.objects.find(o=>o.dual?.base===base&&o.dual.power===power);
    if(existing)return {id:existing.id,commands:[]};
    const magnitude=Math.abs(power),mark=power>0?'ᴿ':'ᴸ';
    const name=label(d,base)+(magnitude<4?mark.repeat(magnitude):mark+'('+magnitude+')');
    const k=fresh('dual'),cmd={type:'object',id:k,dual:{base,power},color:M.color(d,base),label:unique(d,'objects',name)};
    return {id:k,commands:[cmd]};
  }
  function structure(d,id,direction,fresh=supply(d)){
    const object=dual(d,id,direction,fresh),other=object.id;
    const pair=direction==='right'?[id,other]:[other,id],commands=object.commands.slice();
    const board=M.apply(d,commands);
    function turn(cup){
      const bend=cup?'cup':'cap',inputs=cup?[]:pair,outputs=cup?[...pair].reverse():[];
      const old=d.math.generators.find(g=>g.bend===bend&&same(g.inputs,inputs)&&same(g.outputs,outputs));
      if(old)return old.id;
      const k=fresh(bend);
      commands.push({type:'generator',id:k,bend,inputs,outputs,
        label:unique(board,'generators',(cup?'η':'ε')+'('+label(board,pair[0])+')')});
      return k;
    }
    return {commands,other,cup:turn(true),cap:turn(false)};
  }
  const connected=(d,k,side,i)=>d.math.wires.find(w=>same(w[side],[k,i]));
  function snakes(d){
    const result=[];
    for(const n of d.math.nodes){
      if(n.kind!=='box'||signature(d,n).bend!=='cup')continue;
      for(const i of [0,1]){
        const link=connected(d,n.id,'from',i);
        if(!link||link.to[1]!==1-i)continue;
        const cap=node(d,link.to[0]);
        if(cap?.kind!=='box'||signature(d,cap).bend!=='cap')continue;
        if(!same(signature(d,n).outputs,[...signature(d,cap).inputs].reverse()))continue;
        const inlet=connected(d,cap.id,'to',i),outlet=connected(d,n.id,'from',1-i);
        if(!inlet||!outlet||inlet.from[0]===n.id||outlet.to[0]===cap.id)continue;
        const side=i===0?'right':'left';
        result.push({id:'snake:'+n.id+':'+cap.id,rule:'snake',side,ids:[n.id,cap.id],cup:n.id,cap:cap.id,
          entry:inlet.id,exit:outlet.id,middle:link.id,label:'Straighten the '+side+' bend',
          reason:'Snake identity. The structural coevaluation and evaluation match in reverse order. The remaining strand is the identity on '+label(d,portType(d,'from',inlet.from))+'.'});
      }
    }
    return result;
  }
  const isTurn=(d,n)=>n?.kind==='box'&&signature(d,n).bend;
  // A cap between two cups (or its reflection) straightens to ONE
  // continuous arch. Release the old seam by spanning the two outside
  // legs of the original curve. Keep their manual offsets when possible.
  function stretchArch(d,out,r,a,b){
    const geo=d.geometry.nodes;
    for(const [leftover,removed,cup,tip] of [[a.from[0],r.cup,true,b],[b.to[0],r.cap,false,a]]){
      const n=node(out,leftover);
      if(isTurn(out,n)!==(cup?'cup':'cap'))continue;
      const p=geo[leftover],q=geo[removed],s=cup?1:-1;
      const l=Math.min(p.x-(p.width-40)/2,q.x-(q.width-40)/2);
      const u=Math.max(p.x+(p.width-40)/2,q.x+(q.width-40)/2);
      const y0=Math.min(p.y*s-p.height/2,q.y*s-q.height/2);
      const wires=out.math.wires.filter(w=>w[cup?'from':'to'][0]===n.id);
      if(wires.length!==2)continue;
      const away=cup?'to':'from';
      const room=Math.min(...wires.map(w=>s*G.port(out,away,w[away]).y))-y0-8;
      if(room<24)continue;
      const height=Math.min(room,Math.max(p.height,q.height,G.clamp((u-l)*.34,40,175)));
      const after=M.clone(out);
      Object.assign(after.geometry.nodes[n.id],{x:(l+u)/2,y:s*(y0+height/2),width:u-l+40,height});
      after.geometry.wires[a.id]=M.clone(d.geometry.wires[tip.id]);
      if(!G.inspect(after).issues.length)return M.validate(after);
      after.geometry.wires[a.id].bends=[];
      if(!G.inspect(after).issues.length)return M.validate(after);
    }
    return out;
  }
  // When a dip lies between two crests, lift all three extrema together.
  // Each outside arm keeps its own material samples and its remote endpoint.
  // At full travel either valid snake leaves exactly the same visible arch.
  function gatheredArch(d,id){
    const bend=isTurn(d,node(d,id)),p=d.geometry.nodes[id];
    if(!bend||!p.apex)return null;
    const cap=bend==='cap',side=cap?'to':'from',opposite=cap?'from':'to';
    const arms=[];
    for(const i of [0,1]){
      const inner=connected(d,id,side,i);
      if(!inner||inner[opposite][1]!==1-i)return null;
      const key=inner[opposite][0],b=d.geometry.nodes[key];
      if(!b.apex||isTurn(d,node(d,key))!==(cap?'cup':'cap'))return null;
      const outer=connected(d,key,opposite,i);
      if(!outer)return null;
      const anchor=G.port(d,side,outer[side]);
      arms.push({i,key,b,anchor,outer,inner,external:G.points(d,outer),middle:G.points(d,inner)});
    }
    const [l,r]=arms;
    if(!(l.b.x<p.x&&p.x<r.b.x))return null;
    const goal={x:(l.b.x+r.b.x)/2,y:(l.b.y+r.b.y)/2};
    const depth=p.y-goal.y;
    if(arms.some(a=>(a.anchor.x-goal.x)*(a.i?1:-1)<=1||(a.anchor.y-goal.y)*(cap?1:-1)<=1))return null;
    const reshape=(ps,left,right)=>{
      const a=ps[0],b=ps.at(-1),stretch=(right.x-left.x)/(b.x-a.x);
      const strip=ps.map(q=>{
        const t=(q.y-a.y)/(b.y-a.y);
        const x=stretch>0&&stretch<=4?left.x+(q.x-a.x)*stretch:
          q.x+G.mix(left.x-a.x,right.x-b.x,t*t*(3-2*t));
        return {x,y:G.mix(left.y,right.y,t)};
      });
      return G.offsets(strip);
    };
    const outside=(arm,q)=>cap?reshape(arm.external,q,arm.anchor):reshape(arm.external,arm.anchor,q);
    function finish(out){
      const alive=arms.filter(a=>node(out,a.key));
      if(alive.length!==1||node(out,id))return null;
      const board=M.clone(out),k=alive[0].key;
      Object.assign(board.geometry.nodes[k],goal);
      for(const arm of arms){
        const wire=connected(board,k,opposite,arm.i);
        if(!wire||!same(wire[side],arm.outer[side]))return null;
        board.geometry.wires[wire.id].bends=outside(arm,goal);
      }
      return G.inspect(board).issues.length?null:M.validate(board);
    }
    function tension(dx,dy){
      const progress=()=>Math.max(0,-dy/depth);
      const turn=(key,b,q)=>({type:'shape_turn',id:key,...q,width:b.width,height:b.height,apex:true});
      function pull(t){
        const u=G.clamp(progress()*t/.96,0,.992);
        const remain=(1-u)**2*(1+u);
        const toward=q=>({x:G.mix(goal.x,q.x,remain),y:G.mix(goal.y,q.y,remain)});
        const mid=toward(p);
        mid.x+=G.clamp(dx*t,(l.b.x-p.x)*.78,(r.b.x-p.x)*.78)*remain;
        const commands=[turn(id,p,mid)];
        for(const a of arms){
          const q=toward(a.b);
          commands.push(turn(a.key,a.b,q),{type:'reshape',id:a.outer.id,bends:outside(a,q)},
            {type:'reshape',id:a.inner.id,bends:cap?reshape(a.middle,q,mid):reshape(a.middle,mid,q)});
        }
        return {commands,after:M.apply(d,commands)};
      }
      return {near:arms.map(a=>a.key),progress,pull,gather:true};
    }
    return {finish,tension};
  }
  function contract(d,r){
    const a=wire(d,r.entry),b=wire(d,r.exit);
    const commands=[{type:'remove',ids:r.ids},{type:'connect',id:a.id,from:a.from,to:b.to}];
    const row=M.sourceRow(d);
    if(row?.includes(r.cup)&&M.sources(d).length>1)commands.push({type:'order_sources',order:row.filter(k=>k!==r.cup)});
    const out=M.apply(d,commands);
    for(const n of out.math.nodes)if(n.pivot?.[0]===b.id)n.pivot[0]=a.id;
    if(d.geometry.nodes[r.cup].apex&&d.geometry.nodes[r.cap].apex){
      for(const id of r.focus===r.cup?[r.cup,r.cap]:[r.cap,r.cup]){
        const smooth=gatheredArch(d,id)?.finish(out);
        if(smooth)return smooth;
      }
      // Flatten only the reversing interval. An isotonic fit retains the
      // surrounding hand-shaped shoulders and the exact attachment points.
      const start=G.points(d,a),middle=G.points(d,wire(d,r.middle)),end=G.points(d,b);
      if(start[0].y<end.at(-1).y){
        const path=[...start,...middle.reverse().slice(1),...end.slice(1)];
        const shape=G.fitted(path);
        const fitted=M.apply(out,{type:'reshape',id:a.id,bends:shape});
        if(!G.inspect(fitted).issues.length)return fitted;
      }
    }
    return stretchArch(d,M.validate(out),r,a,b);
  }
  // A new turn may extend past a nearby end. Lengthen those boundary
  // leads only as far as needed, keeping all existing operations in place.
  function clearance(d){
    const moves=[],g=d.geometry.nodes,inner=d.math.nodes.filter(n=>!M.boundary(n)).map(n=>g[n.id]);
    for(const [ids,sign] of [[d.math.inputs,-1],[d.math.outputs,1]]){
      const limit=Math.max(...inner.map(p=>sign*p.y+p.height/2))+24;
      for(const id of ids){
        const p=g[id];
        if(!p.tip&&p.y*sign<limit)moves.push({type:'move',id,x:p.x,y:sign*limit});
      }
    }
    return moves;
  }
  // Walk the unbranched, oriented component. The same end can be
  // folded past its neighbor repeatedly. A full rotation uses one
  // EXPLICIT braid, never a pivotal identification or an invisible twist.
  function pathEnds(d,start){
    let w=start.w,k=start.id,side=start.side;
    const ids=new Set([k]);
    for(let j=0;j<=d.math.wires.length;j++){
      if(!w)return null;
      const other=side==='from'?'to':'from';
      const [id,i]=w[other],n=node(d,id);
      ids.add(id);
      if(M.boundary(n))return {ids,n};
      if(isTurn(d,n))side=other;
      else if(n.kind!=='braid')return null;
      w=connected(d,id,side,1-i);
    }
    return null;
  }
  function gestureCommand(d,c,over=true){
    if(c.mode==='snake')return c;
    const cap=c.mode==='cap',edge=cap?'to':'from',root=cap?'from':'to';
    const w=wire(d,c.wire),[k,i]=w[root];
    if(isTurn(d,node(d,k))!==(cap?'cup':'cap')||c.side!==(i?'left':'right'))return c;
    const path=pathEnds(d,{id:w[edge][0],side:edge,w});
    if(!path)return c;
    const crosses=path.n.kind===node(d,w[edge][0]).kind;
    if(crosses&&!over)return c;
    return {...c,around:crosses?'over':'outside'};
  }
  function roll(d,c,w,object,fresh){
    const cap=c.mode==='cap',sign=c.side==='right'?1:-1,i=sign===1?0:1;
    const root=cap?'from':'to',edge=cap?'to':'from';
    const k=w[root][0],old=node(d,k),end=node(d,w[edge][0]);
    ensure(isTurn(d,old)===(cap?'cup':'cap')&&w[root][1]===i&&end.kind===(cap?'output':'input'),
      'Start on the free leg of a structural turn and pull toward the other leg.');
    const peer=connected(d,k,root,1-i);
    const component=pathEnds(d,{w,id:end.id,side:edge});
    ensure(component&&peer,'This rotation needs one uninterrupted strand.');
    const sibling=component.n,inside=sibling.kind===end.kind;
    if(inside)ensure(c.around==='over'||c.around==='under','A rotation past the other strand needs an explicit crossing.');
    else ensure(c.around==='outside','Use an outside bend to continue this strand.');
    const row=M.sourceRow(d);
    ensure(row,'Place the existing starts before continuing the turn.');
    const {commands,other,cup,cap:effect}=structure(d,object,cap?c.side:i?'right':'left',fresh);
    const newId=fresh('turn'),keys=[newId],geo=d.geometry.nodes;
    const ySign=cap?-1:1;
    const fixed=[...component.ids].filter(id=>id!==end.id).map(id=>geo[id]);
    const add=(x,y,width,height)=>commands.push({type:'add',kind:'box',id:newId,generator:cap?effect:cup,x,y,width,height});
    const link=(a,b,id=fresh('link'))=>commands.push({type:'connect',id,from:cap?b:a,to:cap?a:b});
    const loose=(x,y)=>commands.push({type:'add',kind:cap?'input':'output',id:end.id,object:other,x,y});
    const corner=G.port(d,root,w[root]);
    if(!inside){
      // Reach around the outside of the whole component, leaving its
      // earlier crossings in their original order.
      const x=sign*Math.max(...fixed.map(p=>p.x*sign+p.width/2+54),sign*corner.x+(c.span||98));
      const span=Math.abs(x-corner.x),h=G.clamp(span*.33,44,104);
      const near=Math.max(...fixed.map(p=>p.y*ySign+p.height/2+32));
      const far=Math.max(...fixed.map(p=>-p.y*ySign+p.height/2+36));
      commands.push({type:'remove',ids:[end.id]});
      add((x+corner.x)/2,-ySign*(far+h/2),span+40,h);
      loose(x,ySign*near);
      link([newId,i],w[root],w.id);link([newId,1-i],[end.id,0]);
      if(cap){
        if(M.sources(d).length){
          const at=row.findIndex(id=>geo[id].x>x);
          row.splice(at<0?row.length:at,0,end.id);commands.push({type:'order_sources',order:row});
        }
      }else{
        const enclosed=row.filter(id=>component.ids.has(id)&&id!==end.id);
        ensure(enclosed.every(id=>isTurn(d,node(d,id))==='cup')&&enclosed.length<=1,
          'This strand has additional starts. Position the turn explicitly.');
        for(const id of enclosed)commands.push({type:'position_state',id,side:c.side,wire:w.id});
        commands.push({type:'order_sources',order:row.filter(id=>!enclosed.includes(id)).map(id=>id===end.id?newId:id)});
      }
    }else{
      const far=G.port(d,edge,peer[edge]),gap=G.clamp((c.span||168)*.46,62,134);
      const ht=gap*.49,braidHeight=gap*.81;
      const prior=[...component.ids].filter(id=>id!==end.id&&id!==k).map(id=>geo[id]);
      const t=Math.max(...prior.map(p=>p.y*ySign+p.height/2))+26;
      const x=far.x+sign*gap*.5,beta=fresh('beta'),betaY=t+ht+18+braidHeight/2;
      const oldY=betaY+braidHeight/2+18+ht/2;
      const type=portType(d,edge,peer[edge]);
      const over=cap?i:1-i;
      // The crossing has a designated incident wire even when colors agree.
      const signB=(over===0?1:-1)*(c.around==='over'?1:-1);
      const types=over===0?[object,type]:[type,object];
      keys.push(beta);
      commands.push({type:'remove',ids:[end.id,peer.id]},
        {type:'shape_turn',id:k,x,y:oldY*ySign,width:gap+40,height:ht},
        {type:'add',kind:'braid',id:beta,x,y:betaY*ySign,width:gap,height:braidHeight,sign:signB,types});
      add(x+sign*gap,ySign*(t+ht/2),gap+40,ht);
      loose(far.x+sign*2*gap,ySign*(oldY+ht/2+39));
      link(peer[edge],[beta,i],peer.id);
      link([newId,i],[beta,1-i],w.id);
      link([beta,1-i],[k,1-i]);link([beta,i],[k,i]);
      link([newId,1-i],[end.id,0]);
      if(cap){
        const at=row.indexOf(k);
        ensure(at>=0,'The earlier turn needs a starting position.');
        row.splice(at+(sign===1?1:0),0,end.id);
        commands.push({type:'order_sources',order:row});
      }else{
        commands.push({type:'position_state',id:newId,side:c.side,wire:peer.id});
        if(M.sources(d).length)commands.push({type:'order_sources',order:row.filter(id=>id!==end.id)});
      }
    }
    let after=M.apply(d,commands);
    const pad=clearance(after);if(pad.length){commands.push(...pad);after=M.apply(after,pad);}
    return {after,commands,keys,other,mode:c.mode,side:c.side,
      title:label(after,other)+(inside?' · pulled strand '+c.around:' · outside bend')};
  }
  const pointTurn=(id,generator,p,pivot)=>({type:'add',id,kind:'box',generator,x:p.x,y:p.y,
    apex:true,width:56,height:24,...(pivot?{pivot}:{})});
  const finitePoint=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.max(Math.abs(p.x),Math.abs(p.y))<=1e6;
  // Find complete independent states between the two new legs. Only
  // zero-input components can be enclosed without crossing a live input.
  // A position in a gap is written explicitly into the graph, never
  // inferred by the proof checker from where a point happens to be.
  function insideCup(d,root,end,row){
    if(!row)return [];
    const lo=Math.min(root.x,end.x),hi=Math.max(root.x,end.x);
    const middle=k=>d.geometry.nodes[k].x>lo&&d.geometry.nodes[k].x<hi;
    const queue=d.math.outputs.filter(middle),inside=new Set(queue);
    const adj=new Map(d.math.nodes.map(n=>[n.id,[]]));
    for(const w of d.math.wires){
      adj.get(w.from[0]).push(w.to[0]);adj.get(w.to[0]).push(w.from[0]);
    }
    for(let k=0;k<queue.length;k++)for(const id of adj.get(queue[k]))if(!inside.has(id)){
      inside.add(id);queue.push(id);
    }
    if(d.math.inputs.some(k=>inside.has(k))||d.math.outputs.some(k=>inside.has(k)&&!middle(k)))return [];
    return row.filter(k=>inside.has(k));
  }
  function nest(d,commands,states,arm){
    for(const id of states){
      commands.push({type:'position_state',id,wire:arm,side:'right'});
      const last=signature(d,node(d,id)).outputs.length-1;
      arm=connected(d,id,'from',last).id;
    }
  }
  function extend(d,c,w,object,fresh){
    const cap=c.mode==='cap',s=cap?1:-1,sign=c.side==='right'?1:-1,i=sign===1?0:1;
    const end={x:c.tipX,y:c.tipY};
    ensure(finitePoint(end),'Finish the turn at a point on the board.');
    const k=cap?w.to[0]:w.from[0],n=node(d,k);
    ensure(n.kind===(cap?'output':'input'),'Start at the loose end of the strand.');
    let lead=G.points(d,w);
    if(!cap)lead.reverse();
    const root=lead[0],old=lead.at(-1);
    const row=M.sourceRow(d),inside=cap?[]:insideCup(d,root,end,row);
    const dir=cap?c.side:sign>0?'left':'right';
    const {commands,cup,cap:effect,other}=structure(d,object,dir,fresh);
    let tip,far;
    if(c.stroke){
      ensure(Array.isArray(c.stroke)&&c.stroke.length>=2&&c.stroke.length<=1800&&c.stroke.every(finitePoint),'Use a finite pen stroke.');
      if(d.geometry.nodes[k].tip&&G.dist(c.stroke[0],root)<G.dist(c.stroke[0],old))lead=[root];
      const ps=[...lead,...c.stroke.slice(1,-1),end];
      let at=0;
      for(let j=1;j<ps.length;j++)if((ps[j].y-ps[at].y)*s>0)at=j;
      tip=ps[at];lead=ps.slice(0,at+1);far=ps.slice(at);
      ensure(at>0&&at<ps.length-1,'Continue the stroke back along the other side of the turn.');
    }else{
      // Preserve the old lead and grow a shoulder from its existing tangent.
      const gap=(end.x-old.x)*sign,span=Math.abs(end.x-root.x);
      ensure(gap>6&&span>=14,'Finish the arch beyond the original end.');
      const prev=lead.at(-3),slope=G.clamp(sign*(old.x-prev.x)/Math.max(.1,G.dist(old,prev)),0,1);
      const dx=gap*(.48-.34*slope),rise=Math.min(110,dx*.62)*(1-.88*slope);
      const height=Math.max(s*old.y+rise,s*end.y+18);
      tip={x:old.x+sign*dx,y:s*height};
      const delta=tip.y-old.y;
      const a={x:old.x+sign*dx*.36*slope,y:old.y+delta*.68},b={x:tip.x-sign*dx*.45,y:tip.y};
      for(let j=1;j<=20;j++)lead.push(G.cubic(old,a,b,tip,j/20));
      const turn=G.clamp(Math.abs(end.x-tip.x)/Math.max(1,Math.abs(end.y-tip.y)),.05,1);
      const u={x:G.mix(tip.x,end.x,.67),y:tip.y},v={x:end.x,y:G.mix(tip.y,end.y,.07+.23*turn)};
      far=Array.from({length:49},(_,j)=>G.cubic(tip,u,v,end,j/48));
    }
    ensure((tip.y-root.y)*s>1&&(tip.y-end.y)*s>1,'Finish the turn away from the top of the arch.');
    const id=fresh('turn'),arm=fresh('link');
    const leadPath=cap?lead:lead.reverse(),farPath=cap?far.reverse():far;
    for(const run of [leadPath,farPath])ensure(G.retrace(run).back<8,'This stroke turns more than once. Make one turn at a time.');
    commands.push({type:'remove',ids:[k]},pointTurn(id,cap?effect:cup,tip),
      {type:'add',kind:cap?'input':'output',object:other,id:k,...end},
      {type:'connect',id:w.id,from:cap?w.from:[id,i],to:cap?[id,i]:w.to,bends:G.fitted(leadPath)},
      {type:'connect',id:arm,from:cap?[k,0]:[id,1-i],to:cap?[id,1-i]:[k,0],bends:G.fitted(farPath)});
    if(row&&!cap){
      nest(d,commands,inside,i===0?w.id:arm);
      commands.push({type:'order_sources',order:row.filter(v=>!inside.includes(v)).map(v=>v===k?id:v)});
    }else if(row&&M.sources(d).length){
      const j=row.findIndex(v=>d.geometry.nodes[v].x>end.x);
      row.splice(j<0?row.length:j,0,k);
      commands.push({type:'order_sources',order:row});
    }
    const after=M.apply(d,commands);
    return {commands,keys:[id],after,other,mode:c.mode,side:c.side,turn:true,
      title:(cap?'Evaluation':'Coevaluation')+' · '+label(after,other)};
  }
  // Intersect one traced turn with the neighbouring lead. Keep the user's
  // actual apex, old arc, free end and external ports in place. Only the
  // small neighbourhood of the transverse contact becomes a braid.
  function crossedTurn(d,c,w,object){
    const cap=c.mode==='cap',root=cap?'from':'to',[k,i]=w[root];
    if(isTurn(d,node(d,k))!==(cap?'cup':'cap'))return null;
    const peer=connected(d,k,root,1-i);
    if(!peer)return null;
    const fresh=supply(d),plan=extend(d,c,w,object,fresh),base=plan.after;
    const report=G.inspect(base),hit=report.hits[0],id=plan.keys[0];
    if(report.hits.length!==1||!hit.convertible||![hit.a,hit.b].includes(peer.id))return null;
    const moving=wire(base,hit.a===peer.id?hit.b:hit.a);
    if(!moving||moving[cap?'to':'from'][0]!==id)return null;
    const commands=G.contact(base,hit,1,fresh),braid=commands[1];
    const left=commands.find(x=>x.type==='connect'&&x.id===moving.id).to[1]===0;
    braid.sign=(left?1:-1)*(c.around==='over'?1:-1);
    if(!cap)commands.push({type:'position_state',id,wire:peer.id,side:left?'left':'right'});
    const after=M.apply(base,commands);
    const verify=typeof module==='object'?require('./verification'):Verification;
    if(!verify.inspect(after).valid||G.inspect(after).issues.length)return null;
    return {...plan,after,keys:[id,braid.id],commands:[...plan.commands,...commands],
      title:label(after,plan.other)+' · pulled strand '+c.around};
  }
  // A local reversal has two extrema. Split the actual material path at
  // those points, reversing only the middle run, and place the structural
  // maps there. The wire's two original endpoints never move.
  function extrema(ps){
    let peak=0,high=0,low=0,back=0;
    for(let j=1;j<ps.length;j++){
      if(ps[j].y>ps[peak].y)peak=j;
      const diff=ps[peak].y-ps[j].y;
      if(diff>back){back=diff;high=peak;low=j;}
    }
    return {high,low,back};
  }
  function fold(d,c,w,object,fresh){
    ensure(Array.isArray(c.trace)&&c.trace.length===47&&c.trace.every(p=>Array.isArray(p)&&p.length===2&&finitePoint({x:p[0],y:p[1]})),
      'Supply the 47 material offsets of one folded wire.');
    const a=G.port(d,'from',w.from),b=G.port(d,'to',w.to),ps=G.knots(a,b,c.trace);
    const {high,low,back}=extrema(ps);
    ensure(high>0&&low<48&&back>.01,'Place the two turning points inside the wire.');
    const sign=c.side==='right'?1:-1,i=sign===1?0:1;
    const peak=ps[high],valley=ps[low];
    ensure(peak.y>a.y&&valley.y<b.y,'Pull the middle rather than the loose end.');
    const runs=[ps.slice(0,high+1),ps.slice(high,low+1).reverse(),ps.slice(low)];
    ensure(runs.every(run=>G.retrace(run).back<4),'One fold at a time. This pull turned back twice.');
    const {commands,cup,cap,other}=structure(d,object,c.side,fresh);
    const u=fresh('turn'),v=fresh('turn');
    const link=(from,to,ps,id=fresh('link'))=>({type:'connect',id,from,to,bends:G.fitted(ps)});
    commands.push({type:'remove',ids:[w.id]},pointTurn(u,cup,valley,[w.id,1-i]),pointTurn(v,cap,peak),
      link(w.from,[v,i],runs[0],w.id),link([u,i],[v,1-i],runs[1]),link([u,1-i],w.to,runs[2]));
    const after=M.apply(d,commands);
    return {commands,keys:[u,v],after,other,mode:c.mode,side:c.side,turn:true,
      title:'Double bend · '+label(after,other)};
  }
  // Scan by vertical prominence, so pen tremor never generates a string
  // of tiny duals. Each real extremum separates two oriented half-wires.
  function peaks(ps,tolerance,initial=0){
    const turns=[];
    let dir=initial,at=0;
    for(let j=1;j<ps.length;j++){
      if(!dir){
        const delta=ps[j].y-ps[0].y;
        if(Math.abs(delta)<tolerance)continue;
        dir=Math.sign(delta);
      }
      const climb=(ps[j].y-ps[at].y)*dir;
      if(climb>0)at=j;
      else if(climb<=-tolerance){
        // For a nearly level summit use the middle of its shoulder.
        let lo=at,hi=at;
        const flat=Math.min(1,tolerance*.07);
        while(lo>0&&Math.abs(ps[lo-1].y-ps[at].y)<flat)lo--;
        while(hi+1<ps.length&&Math.abs(ps[hi+1].y-ps[at].y)<flat)hi++;
        const mid=Math.round((lo+hi)/2);
        // Compare the two shoulders of this turn. In a spiral the pen
        // sweeps back the other way at the next extremum.
        while(lo>0&&Math.abs(ps[lo].y-ps[at].y)<tolerance)lo--;
        while(hi<j&&Math.abs(ps[hi].y-ps[at].y)<tolerance)hi++;
        const direction=Math.sign(ps[hi].x-ps[lo].x)||Math.sign(ps.at(-1).x-ps[0].x);
        turns.push({at:mid,cap:dir>0,direction});
        at=j;dir=-dir;
      }
    }
    return turns;
  }
  // Each local reversal has its own ordering and its own dual level.
  // The pen can retain an unfinished rotation as an exploratory drawing.
  function drawBends(d,c){
    const ps=c.stroke,tol=c.tolerance??12;
    ensure(Array.isArray(ps)&&ps.length>=3&&ps.length<=1800&&ps.every(finitePoint),'Draw a finite open curve.');
    ensure(Number.isFinite(tol)&&tol>=1&&tol<=48,'Choose a pen tolerance from 1 to 48.');
    const anchor=c.end===undefined?null:node(d,c.end);
    ensure(c.end===undefined||anchor&&M.boundary(anchor),'Start at a loose end.');
    const type=anchor?anchor.object:c.object;
    level(d,type);
    ensure(!anchor||c.object===undefined||type===c.object,'Start with the object already on the end.');
    const start=anchor?(anchor.kind==='output'?1:-1):0;
    const turns=peaks(ps,tol,start);
    ensure(turns.length&&turns.length<=24,'Draw between one and 24 clear turns per stroke.');
    let head,lead=[],attached,first=turns[0].cap,object=type;
    const fresh=supply(d),ids=[],commands=[],created=[];
    if(anchor){
      const side=first?'to':'from';
      attached=connected(d,anchor.id,side,0);
      ensure(attached&&portType(d,'from',attached.from)===portType(d,'to',attached.to),'Choose a correctly typed loose end.');
      head=first?attached.from:attached.to;
      lead=G.points(d,attached);
      if(!first)lead.reverse();
      if(d.geometry.nodes[anchor.id].tip&&G.dist(ps[0],lead[0])<G.dist(ps[0],lead.at(-1)))lead=[lead[0]];
      ensure(G.dist(ps[0],lead.at(-1))<Math.max(50,4*tol),'Start the stroke at the chosen end.');
      commands.push({type:'remove',ids:[anchor.id]});
    }else{
      head=[fresh('end'),0];created.push(head[0]);
      commands.push({type:'add',id:head[0],kind:first?'input':'output',object:type,x:ps[0].x,y:ps[0].y});
    }
    let defs=d,at=0;
    function leg(j,dest,down){
      const path=!ids.length&&lead.length?[...lead,...ps.slice(1,j+1)]:ps.slice(at,j+1);
      if(!down)path.reverse();
      ensure(path.length>1&&path.at(-1).y-path[0].y>1,'Give each turn a little more height.');
      const id=attached&&!ids.length?attached.id:fresh('link');
      commands.push({type:'connect',id,from:down?head:dest,to:down?dest:head,bends:G.fitted(path)});
      at=j;
    }
    for(const turn of turns){
      const p=ps[turn.at],id=fresh('turn');
      const {direction}=turn;
      ensure(direction,'Finish the stroke on the other side of the bend.');
      const i=direction>0?0:1;
      const right=turn.cap?direction>0:direction<0;
      const piece=structure(defs,object,right?'right':'left',fresh);
      defs=M.apply(defs,piece.commands);object=piece.other;
      commands.push(...piece.commands,pointTurn(id,turn.cap?piece.cap:piece.cup,p));
      leg(turn.at,[id,i],turn.cap);
      ids.push(id);created.push(id);head=[id,1-i];
    }
    const down=!turns.at(-1).cap,end=anchor?.id||fresh('end'),last=ps.at(-1);
    created.push(end);
    commands.push({type:'add',id:end,kind:down?'output':'input',object,x:last.x,y:last.y});
    leg(ps.length-1,[end,0],down);
    let after=M.apply(d,commands);
    if(M.sources(after).length){
      // Retain the order of old sources, including genuine scalars.
      // Insert only the new sources at their drawn columns.
      const row=M.sourceRow(d)?.filter(k=>k!==anchor?.id);
      ensure(row,'Review the existing start order before adding this curve.');
      const x=k=>after.geometry.nodes[k].x;
      const newItems=new Set(created);
      const incoming=[...after.math.inputs,...M.sources(after).map(n=>n.id)].filter(k=>newItems.has(k)).sort((a,b)=>x(a)-x(b));
      for(const k of incoming){
        const pos=row.findIndex(v=>x(v)>x(k));
        row.splice(pos===-1?row.length:pos,0,k);
      }
      const order={type:'order_sources',order:row};
      commands.push(order);after=M.apply(after,order);
    }
    if(c.sketch!==true){
      const report=G.inspect(after);
      ensure(!report.hits.length,'For a crossing, draw to the first bend, lift the pen, then continue from the dot across the other leg.');
      ensure(!report.issues.length,'Draw the turns a little farther apart and away from other strands. The drawing is unchanged.');
    }
    return {after,commands,keys:ids,other:object,turn:true,title:(turns.length===1?
      (turns[0].cap?'Evaluation':'Coevaluation'):turns.length+' turns')+' · '+label(after,object)};
  }
  function plan(d,c){
    const {side,mode}=c;
    ensure(['left','right'].includes(side)&&['cup','cap','snake'].includes(mode),'Choose a bend and side.');
    const w=wire(d,c.wire);ensure(w,'Select one connected wire.');
    const object=portType(d,'from',w.from);
    ensure(object===portType(d,'to',w.to),'Resolve the type mismatch before bending this wire.');
    const sign=side==='right'?1:-1,i=sign===1?0:1;
    const fresh=supply(d);
    if(c.around!==undefined){
      ensure(mode!=='snake'&&['over','under','outside'].includes(c.around)&&
        (c.span===undefined||Number.isFinite(c.span)&&c.span>0&&c.span<=1800),'Choose a rotation side and span.');
      if(c.stroke&&c.around!=='outside'){
        const drawn=crossedTurn(d,c,w,object);
        ensure(drawn,'Take the stroke across the other leg once, then finish on its far side.');
        return drawn;
      }
      return roll(d,c,w,object,fresh);
    }
    if(mode==='snake'&&c.trace!==undefined)return fold(d,c,w,object,fresh);
    if(mode!=='snake'&&c.tipX!==undefined)return extend(d,c,w,object,fresh);
    const dir=mode==='cup'?(side==='right'?'left':'right'):side;
    const {commands,other,cup,cap}=structure(d,object,dir,fresh);
    const a=G.port(d,'from',w.from),b=G.port(d,'to',w.to);
    for(const value of [c.span,c.tipY,c.apex])ensure(value===undefined||Number.isFinite(value)&&Math.abs(value)<=1e6,'Choose finite bend coordinates.');
    const pitch=G.clamp(Math.abs(c.span??105),46,1800);
    const keys=[];
    function turn(generator,x,y,height,pivot){
      const id=fresh('turn');
      commands.push({type:'add',kind:'box',generator,id,x,y,width:pitch+40,height,...(pivot?{pivot}:{})});
      keys.push(id);return id;
    }
    const link=(from,to,id=fresh('link'))=>commands.push({type:'connect',id,from,to});
    if(mode==='snake'){
      // A reverse run in the middle of one strand has *two* extrema.
      // Anchor the coevaluation beside the incoming material wire.
      const left=!!M.boundary(node(d,w.from[0])),right=!!M.boundary(node(d,w.to[0]));
      if(b.y-a.y<150){
        if(right)b.y=a.y+150;
        else if(left)a.y=b.y-150;
      }
      const h=b.y-a.y;
      ensure(h>=94,'Move the lower box down to make room for the double bend.');
      const height=G.clamp((h-36)*.32,24,66),padding=G.clamp(h*.12,11,36);
      const x=!left?a.x:!right?b.x-2*sign*pitch:(a.x+b.x)/2-sign*pitch;
      if(left)commands.push({type:'move',id:w.from[0],x,y:a.y});
      if(right)commands.push({type:'move',id:w.to[0],x:x+2*sign*pitch,y:b.y});
      commands.push({type:'remove',ids:[w.id]});
      const u=turn(cup,x+sign*pitch*1.5,a.y+height/2+padding,height,[w.id,1-i]);
      const v=turn(cap,x+sign*pitch*.5,b.y-height/2-padding,height);
      link(w.from,[v,i],w.id);link([u,i],[v,1-i]);link([u,1-i],w.to);
      // Route fixed ports around the two turns without clipping the arcs.
      const staged=M.apply(d,commands);
      for(const [fixed,cmd] of [[!left,commands.at(-3)],[!right,commands.at(-1)]]){
        if(!fixed)continue;
        const ps=G.points(staged,wire(staged,cmd.id)),first=cmd.id===w.id;
        const curve=ps.map(p=>{
          const dist=first?p.y-a.y:b.y-p.y;
          const u=G.clamp(dist/padding,0,1),t=u*u*(3-2*u);
          return {x:first?G.mix(a.x,x,t):G.mix(b.x,x+2*sign*pitch,t),y:p.y};
        });
        cmd.bends=G.offsets(curve);
      }
    }else{
      const up=mode==='cap',oldEnd=node(d,up?w.to[0]:w.from[0]);
      ensure(oldEnd?.kind===(up?'output':'input'),'Bend a free end, or use a double bend between two ports.');
      const root=up?a:b,dirY=up?1:-1,geo=d.geometry.nodes;
      const row=M.sourceRow(d),old=geo[oldEnd.id];
      const height=G.clamp(pitch*.48,26,84);
      const apex=Math.max(dirY*root.y+height+22,dirY*(c.apex??old.y));
      const far=dirY*(apex-height/2);
      const q={x:root.x+sign*pitch,y:dirY*Math.min(apex-height-24,dirY*(c.tipY??root.y))};
      commands.push({type:'remove',ids:[oldEnd.id]});
      const v=turn(up?cap:cup,root.x+sign*pitch/2,far,height);
      commands.push({type:'add',kind:up?'input':'output',object:other,id:oldEnd.id,...q});
      if(up){
        link(w.from,[v,i],w.id);link([oldEnd.id,0],[v,1-i]);
        if(row&&M.sources(d).length){
          // Keep the relative order of every existing source, including scalars.
          const at=row.findIndex(k=>geo[k].x>q.x);
          row.splice(at<0?row.length:at,0,oldEnd.id);
          commands.push({type:'order_sources',order:row});
        }
      }else{
        link([v,i],w.to,w.id);link([v,1-i],[oldEnd.id,0]);
        if(row)commands.push({type:'order_sources',order:row.map(k=>k===oldEnd.id?v:k)});
      }
      const bends=d.geometry.wires[w.id].bends;
      if(bends.length){
        const staged=M.apply(d,commands),test=M.apply(staged,{type:'reshape',id:w.id,bends});
        const ps=G.points(test,wire(test,w.id));
        if(ps.every((p,i)=>!i||p.y>ps[i-1].y))commands.push({type:'reshape',id:w.id,bends});
      }
    }
    let after=M.apply(d,commands);
    const moves=clearance(after);
    if(moves.length){commands.push(...moves);after=M.apply(after,moves);}
    return {commands,keys,after,other,mode,side,title:(mode==='snake'?'Double bend':mode==='cap'?'Evaluation':'Coevaluation')+' · '+label(after,other)};
  }
  // Promote a preset arc to the same material representation on its
  // first direct grab. Sample the two halves of the displayed cubic.
  function loosen(d,n,joins){
    const p=d.geometry.nodes[n.id],cup=signature(d,n).bend==='cup',s=cup?1:-1;
    function half(j){
      const t=j/48;
      return {x:p.x+(p.width-40)*(t*t*(3-2*t)-.5),y:p.y+s*p.height*(.5-3*1.17*t*(1-t))};
    }
    const commands=[{type:'shape_turn',id:n.id,...half(24),width:56,height:24,apex:true}];
    for(const w of joins){
      const i=(cup?w.from:w.to)[1],ps=G.points(d,w);
      const arc=Array.from({length:24},(_,j)=>half(24+(i?j:-j)));
      const path=cup?[...arc,...ps]:[...ps,...arc.reverse()];
      commands.push({type:'reshape',id:w.id,bends:G.fitted(path)});
    }
    return commands;
  }
  // A free extremum and its two arms form one continuous curve. Spread
  // motion by distance along the string. Two loose ends on an isolated
  // arc follow only once the apex would overtake them. Keep all attached
  // ends fixed. Scale heights on compression to preserve monotonicity.
  function freeTension(d,n,joins,near,dx,dy,neighbor=[]){
    const id=n.id,p=d.geometry.nodes[id],cup=signature(d,n).bend==='cup';
    const sign=cup?-1:1;
    const progress=k=>{
      const b=d.geometry.nodes[k],room=(p.y-b.y)*sign+(b.apex?0:b.height*.3775);
      return Math.max(0,-dy*sign/Math.max(1,room));
    };
    const arms=joins.map(w=>{
      const ps=G.points(d,w);
      if(!cup)ps.reverse();
      const lengths=[0];
      for(let j=1;j<ps.length;j++)lengths.push(lengths.at(-1)+G.dist(ps[j-1],ps[j]));
      return {w,ps,lengths};
    });
    const isolated=!near.length&&arms.every(({w})=>M.boundary(node(d,(cup?w.to:w.from)[0])));
    function pull(t){
      const reach=Math.max(125,Math.hypot(dx,dy)*t*1.8);
      const x=p.x+dx*t,y=p.y+dy*t;
      const commands=[...neighbor,{type:'shape_turn',id,x,y,width:p.width,height:p.height,apex:true}];
      for(const {w,ps,lengths} of arms){
        const span=Math.abs(ps.at(-1).y-p.y);
        const clearance=Math.min(span*.6,48);
        const carry=isolated?sign*Math.min(0,sign*dy*t+span-clearance):0;
        if(carry)commands.push({type:'move',id:(cup?w.to:w.from)[0],x:ps.at(-1).x,y:ps.at(-1).y+carry});
        const radius=Math.min(reach,lengths.at(-1));
        const points=ps.map((q,j)=>{
          if(!j)return {x,y};
          if(j===ps.length-1)return {x:q.x,y:q.y+carry};
          const r=G.clamp(lengths[j]/radius,0,1),u=Math.abs(q.y-p.y);
          const a=1-r*r*(3-2*r),scale=Math.max(Math.abs(dy*t)*2+1,reach);
          const b=span<=scale||carry?1-u/span:Math.max(0,1-u/scale)**2;
          return {x:q.x+dx*t*a,y:q.y+dy*t*b+carry*(1-b)};
        });
        if(!cup)points.reverse();
        commands.push({type:'reshape',id:w.id,bends:G.offsets(points)});
      }
      return {commands,after:M.apply(d,commands)};
    }
    return {near,progress,pull};
  }
  // A turn is a piece of string. Pulling a shoulder changes the span.
  // Pulling vertically into the next turn also flattens its neighbor.
  function tension(d,id,grab,dx,dy){
    const n=node(d,id),bend=isTurn(d,n);
    if(!bend)return null;
    const sigma=bend==='cap'?1:-1,side=sigma===1?'to':'from',away=side==='to'?'from':'to';
    const p=d.geometry.nodes[id],span=p.width-40,curvature=.3775;
    const shoulder=G.clamp((grab.x-p.x)*2/Math.max(1,span),-1,1);
    const joins=[0,1].map(i=>connected(d,id,side,i)).filter(Boolean);
    const peers=joins.map(w=>node(d,w[away][0])).filter(v=>isTurn(d,v)&&isTurn(d,v)!==bend);
    const near=[...new Set(peers.map(v=>v.id))];
    if(p.apex&&joins.length===2){
      if(near.length===2&&dy*sigma<0){
        const arch=gatheredArch(d,id);
        if(arch)return arch.tension(dx,dy);
      }
      return freeTension(d,n,joins,near,dx,dy);
    }
    if(near.length<=1&&joins.length===2&&!p.apex){
      try{
        // Adjacent preset turns can already be touching at their box
        // limits. Free both arcs so the hand can still compress the fold.
        let loose=d,neighbor=[];
        if(near.length&&!d.geometry.nodes[near[0]].apex){
          const peer=peers[0],arms=[0,1].map(i=>connected(d,peer.id,away,i));
          if(arms.every(Boolean)){
            const release=loosen(d,peer,arms);
            loose=M.apply(d,release);
            // The shared arm is reshaped again by the grabbed turn.
            neighbor=release.filter(c=>!joins.some(w=>w.id===c.id));
          }
        }
        loose=M.apply(loose,loosen(loose,n,joins));
        if(!G.inspect(loose).issues.length)return freeTension(loose,n,joins,near,dx,dy,neighbor);
      }catch{/* A crowded legacy arc can still use bounded span changes. */}
    }
    const depth=k=>sigma*(p.y-d.geometry.nodes[k].y)+curvature*(p.height+d.geometry.nodes[k].height);
    const progress=k=>Math.max(0,-dy*sigma/Math.max(30,depth(k)));
    const shape=(k,x,y,width,height)=>({type:'shape_turn',id:k,x,y,width,height});
    function pull(t){
      const take=dx*t,delta=dy*t;
      const width=Math.max(64,p.width+shoulder*take);
      const x=p.x+take-.5*shoulder*(width-p.width);
      const height=G.clamp(p.height+sigma*delta*.46,24,Math.max(320,p.height));
      let y=p.y+delta+sigma*(p.height-height)*curvature;
      const commands=[];
      for(const k of near){
        const b=d.geometry.nodes[k];
        const h=G.clamp(b.height*(1-.64*t*Math.min(1,progress(k))),24,b.height);
        const center=b.y+sigma*(h-b.height)*curvature;
        if(h!==b.height)commands.push(shape(k,b.x,center,b.width,h));
        const limit=center*sigma+(height+h)/2+4;
        y=sigma*Math.max(y*sigma,limit);
      }
      commands.push(shape(id,x,y,width,height));
      let after=M.apply(d,commands);
      const pad=clearance(after);
      if(pad.length){commands.push(...pad);after=M.apply(after,pad);}
      return {commands,after};
    }
    return {near,progress,pull};
  }
  // Existing files may already contain a turn pulled past its neighbors.
  // Move only the affected arc and short leads back into a usable range.
  function restoreTurn(d,k){
    const bend=isTurn(d,node(d,k));
    if(!bend)return [];
    const sign=bend==='cap'?1:-1,side=sign===1?'to':'from',other=side==='from'?'to':'from';
    const p=d.geometry.nodes[k],wires=[0,1].map(i=>connected(d,k,side,i)).filter(Boolean);
    const floor=Math.max(...wires.map(w=>sign*G.port(d,other,w[other]).y))+p.height/2+44;
    if(sign*p.y>floor)return [];
    const commands=[{type:'move',id:k,x:p.x,y:sign*floor}];
    return [...commands,...clearance(M.apply(d,commands))];
  }
  // Two existing ends can be closed without inventing a third boundary.
  // Read the boundary order before looking at any drawing coordinates.
  function pairing(d,ends){
    ensure(Array.isArray(ends)&&ends.length===2&&ends[0]!==ends[1],'Choose two different loose ends.');
    const both=ends.map(k=>node(d,k));
    ensure(both.every(n=>n&&M.boundary(n))&&both[0].kind===both[1].kind,'Choose two inputs or two outputs.');
    const cap=both[0].kind==='output',s=cap?1:-1,all=cap?d.math.outputs:d.math.inputs;
    const ordered=all.filter(k=>ends.includes(k));
    ensure(ordered.length===2&&all.indexOf(ordered[1])===all.indexOf(ordered[0])+1,'A bend joins neighboring ends. Move the middle strand with an explicit braid first.');
    const types=ordered.map(k=>node(d,k).object),[x,y]=types.map(k=>level(d,k));
    const labelPair=types.map(k=>label(d,k)).join(' ⊗ '),mode=cap?'Evaluation':'Coevaluation';
    ensure(x.base===y.base&&y.power===x.power+s,
      mode+' needs '+(cap?'X ⊗ Xᴿ':'Xᴿ ⊗ X')+' in that order. Found '+labelPair+'. '+(x.base===y.base&&y.power===x.power-s?'Try an explicit braid first.':'Keep both types and choose a matching dual.'));
    return {cap,s,ordered,all,types,title:mode+' · '+labelPair};
  }
  function join(d,c){
    const {cap,s,ordered,all,types,title}=pairing(d,c.ends);
    const row=cap?null:M.sourceRow(d),side=cap?'to':'from',other=cap?'from':'to';
    if(!cap)ensure(row&&row.indexOf(ordered[1])===row.indexOf(ordered[0])+1,
      'Set the initial row so the two inputs are adjacent, with no state between them.');
    ensure(c.apex===undefined||Number.isFinite(c.apex)&&Math.abs(c.apex)<=1e6,'Choose a finite height for the turn.');
    const edges=ordered.map(k=>connected(d,k,side,0)),geo=d.geometry.nodes;
    ensure(edges.every((w,i)=>w&&portType(d,other,w[other])===types[i]),'Repair the existing connections before bending these ends.');
    const ends=ordered.map(k=>geo[k]),fixed=edges.map(w=>G.port(d,other,w[other]));
    const span=ends[1].x-ends[0].x,x=(ends[0].x+ends[1].x)/2;
    ensure(span>=12,'Space the ends apart in their recorded order first.');
    const floor=Math.max(...fixed.map(p=>p.y*s))+18;
    const ceiling=Math.min(...all.filter(k=>!geo[k].tip&&!ordered.includes(k)).map(k=>geo[k].y*s-16));
    const height=Math.min(G.clamp(span*.44,26,102),ceiling-floor);
    ensure(height>=24,cap?'Pull the other outputs lower to leave room for this evaluation.':'Pull the other inputs higher to leave room for this coevaluation.');
    const desired=c.apex===undefined?Math.max(...ends.map(p=>p.y*s))+height*.45:c.apex*s;
    const y=s*(G.clamp(desired,floor+height,ceiling)-height/2);
    const fresh=supply(d),pair=structure(d,types[cap?0:1],'right',fresh);
    const id=fresh('turn'),generator=cap?pair.cap:pair.cup;
    const commands=[...pair.commands,{type:'remove',ids:ordered},
      {type:'add',kind:'box',id,generator,x,y,width:span+40,height}];
    edges.forEach((w,i)=>commands.push({type:'connect',id:w.id,from:cap?w.from:[id,i],
      to:cap?[id,i]:w.to,bends:d.geometry.wires[w.id].bends}));
    if(!cap){
      const order=row.slice();order.splice(order.indexOf(ordered[0]),2,id);
      commands.push({type:'order_sources',order});
    }
    return {after:M.apply(d,commands),commands:[c],keys:[id],title,turn:true};
  }
  function curve(d,n){
    if(n.kind!=='box')return null;
    const def=signature(d,n);
    if(def.bend)return def.bend;
    if(d.geometry.labels[n.generator].curve===false)return null;
    if(!def.inputs.length&&def.outputs.length===2)return 'cup';
    if(!def.outputs.length&&def.inputs.length===2)return 'cap';
    return null;
  }
  return {level,dual,structure,snakes,contract,plan,peaks,drawBends,extrema,gestureCommand,tension,restoreTurn,pairing,join,curve};
})(typeof module==='object'?require('./model'):Model,typeof module==='object'?require('./geometry'):Geometry);
if(typeof module==='object')module.exports=Duals;
