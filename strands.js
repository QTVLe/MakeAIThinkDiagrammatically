'use strict';
// Plans only. Every accepted plan goes through the ordinary atomic edit path.
var Strands=((M,G,Editing,Rules)=>{
  const {node,wire,boundary,signature,portType,same,ensure}=M;
  const opposite=side=>side==='from'?'to':'from';
  const kindOf=side=>side==='to'?'output':'input';
  const connected=(d,side,p)=>d.math.wires.find(w=>same(w[side],p));
  const loose=(d,w)=>['from','to'].filter(side=>boundary(node(d,w[side][0])));
  const add=(type,params)=>({type,...params});
  function nextLabel(d,k){
    const base=[...M.label(d,k)].slice(0,55).join('')+'′';
    let label=base,i=2;
    while(d.math.generators.some(g=>M.label(d,g.id)===label))label=base+i++;
    return label;
  }
  // One new symbol and one retyped occurrence. Its other ports retain their
  // slot order. The original generator, all other uses and axioms stay intact.
  function variant(d,k,side,slot,object,insert=true){
    const n=node(d,k),g=signature(d,n),key=side==='to'?'inputs':'outputs';
    ensure(n.kind==='box'&&!g.bend,'Select an ordinary morphism.');
    const fresh={type:'generator',id:M.id('gen'),label:nextLabel(d,n.generator),inputs:[...g.inputs],outputs:[...g.outputs]};
    fresh[key].splice(slot,insert?0:1,object);
    const commands=[fresh,{type:'specialize',id:k,generator:fresh.id,side,index:slot,insert}];
    return {commands,label:fresh.label};
  }
  function movingEnd(d,id){
    const n=node(d,id);
    if(!n||!boundary(n))return null;
    const side=n.kind==='output'?'to':'from',w=connected(d,side,[id,0]);
    if(!w)return null;
    return {object:n.object,side,end:id,w,peer:w[opposite(side)]};
  }
  function targets(d,source,q,z){
    const radius=G.clamp(37/z,20,72),all=[];
    const offer=(a,bias=0)=>{
      if(a.dist>radius)return;
      const mismatch=a.object!==source.object;
      all.push({...a,score:a.dist+bias+(mismatch?radius*.85:0)+(a.full?radius*.72:0),mismatch});
    };
    for(const n of d.math.nodes){
      if(n.id===source.end||n.id===source.peer?.[0])continue;
      const pos=d.geometry.nodes[n.id];
      if(boundary(n)){
        if(source.palette)continue;
        const side=n.kind==='input'?'to':'from';
        if(source.side!==side)continue;
        const w=connected(d,opposite(side),[n.id,0]);
        if(!w||w===source.w||source.peer?.[0]===w[side][0])continue;
        let dist=G.dist(q,pos);
        // The exposed portion of a tail is also a drop target.
        if(dist>radius){
          const hit=G.nearest(G.points(d,w),q);
          if(hit.distance<Math.min(radius*.48,18) && (side==='to'?hit.t<.45:hit.t>.55))dist=hit.distance+radius*.45;
        }
        offer({side,dist,pos,p:w[side],object:portType(d,side,w[side]),end:n.id,target:w});
        continue;
      }
      if(Math.abs(q.x-pos.x)>pos.width/2+radius||Math.abs(q.y-pos.y)>pos.height/2+radius)continue;
      const sig=signature(d,n);
      for(const side of source.side?[source.side]:['to','from']){
        const ts=side==='to'?sig.inputs:sig.outputs;
        const face={x:G.clamp(q.x,pos.x-pos.width/2,pos.x+pos.width/2),y:pos.y+(side==='to'?-1:1)*pos.height/2};
        const faceDist=G.dist(q,face);
        let open=0;
        for(let i=0;i<ts.length;i++){
          const p=[n.id,i],at=G.port(d,side,p),dist=G.dist(q,at);
          if(connected(d,side,p)&&!M.tip(d,side,p))continue;
          open++;
          const whole=ts.length===1&&n.kind==='box'&&faceDist<radius;
          const tip=M.tip(d,side,p),tipDist=tip?G.dist(q,d.geometry.nodes[tip.n.id]):Infinity;
          offer({side,p,pos:at,object:ts[i],dist:Math.min(tipDist,whole?Math.min(dist,faceDist+6):dist)});
        }
        if(!open&&n.kind==='box'&&!sig.bend&&faceDist<radius){
          let i=0;
          while(i<ts.length&&G.port(d,side,[n.id,i]).x<=q.x)i++;
          offer({side,p:[n.id,i],pos:face,object:source.object,dist:faceDist,full:true});
        }
      }
    }
    return all.sort((a,b)=>a.score-b.score)[0];
  }
  function endpoint(d,source,hit){
    if(!hit)return null;
    const {side,p}=hit;
    const what=side==='to'?'input':'output',id=p[0],n=node(d,id);
    const obj=M.label(d,source.object),commands=[];
    const base={pos:hit.pos,side,object:source.object,focus:id,commands};
    let board=d,confirm=false,title='',detail='';
    if(hit.full||hit.mismatch){
      if(hit.end||n.kind!=='box'||signature(d,n).bend){
        return {...base,blocked:true,title:'Cannot join '+obj+' and '+M.label(d,hit.object),detail:'The ends have different types. A morphism between them is required.'};
      }
      const v=variant(d,id,side,p[1],source.object,!!hit.full);
      commands.push(...v.commands);board=M.apply(d,commands);
      confirm=true;
      title=hit.full?'No free '+what:'Type mismatch · '+obj+' ≠ '+M.label(d,hit.object);
      detail='Keep '+M.label(d,n.generator)+' as it is, or create '+v.label+' for just this occurrence. '+
        (hit.full?'The new symbol adds an '+what+' of type '+obj+'.':'The new symbol uses '+obj+' on this port.')+
        ' All other occurrences and equations keep their original types.';
    }
    const drop=hit.end?[hit.end]:[];
    if(source.end)drop.push(source.end);
    if(source.w&&!source.end)drop.push(source.w.id);
    if(drop.length)commands.push({type:'remove',ids:drop});
    let peer=source.peer;
    if(!peer){
      const cs=Editing.complete(board,[{side,p,type:source.object}]);
      commands.push(...cs);peer=[cs[0].id,0];
    }else{
      const from=side==='to'?peer:p,to=side==='to'?p:peer;
      const up=G.port(board,'from',from),down=G.port(board,'to',to);
      if(up.y+8>down.y&&!boundary(node(board,peer[0]))&&!boundary(n)){
        return {...base,blocked:true,title:'The receiving port is above the source',detail:'Move it lower, or introduce a dual bend.'};
      }
      if(boundary(node(board,peer[0]))&&!hit.end){
        const edge=G.port(board,side,p),old=board.geometry.nodes[peer[0]];
        const direction=side==='to'?-1:1;
        const limits=board.math.nodes.filter(a=>!boundary(a)).map(a=>{
          const b=board.geometry.nodes[a.id];return direction*b.y+b.height/2+75;
        });
        const y=direction*Math.max(old.y*direction,edge.y*direction+94,...limits);
        const x=Math.abs(old.x-edge.x)<165?edge.x:old.x;
        if(x!==old.x||y!==old.y)commands.push({type:'move',id:peer[0],x,y});
      }
      commands.push({type:'connect',id:source.w?.id||hit.target?.id||M.id('w'),from,to});
    }
    let after=M.apply(d,commands);
    if(drop.length||source.palette){
      const order=G.order(after);
      if(!same(order.inputs,after.math.inputs)||!same(order.outputs,after.math.outputs)){
        // Never silently reorder existing independent strands.
        const existing=k=>k!==peer[0];
        if(['inputs','outputs'].every(k=>same(after.math[k].filter(existing),order[k].filter(existing)))){
          commands.push(order);after=M.apply(after,order);
        }
      }
    }
    const label=hit.end?'Join '+obj+' strands':'Attach '+obj+' · '+what;
    return {...base,confirm,title:title||label,detail,after,keys:[commands.findLast(a=>a.type==='connect').id]};
  }
  function dock(d,source,q,z=1){
    if(!source)return null;
    return endpoint(d,source,targets(d,source,q,z));
  }
  function along(d,w,q,z=1){
    const options=loose(d,w).map(s=>movingEnd(d,w[s][0])).filter(Boolean);
    const best=options.map(src=>[src,targets(d,src,q,z)]).filter(([,t])=>t&&!t.end)
      .sort((a,b)=>a[1].score-b[1].score)[0];
    return best?endpoint(d,...best):null;
  }
  function portTail(d,fixed,q,z,oldWire){
    const source={object:portType(d,fixed.side,fixed.p),peer:fixed.p,w:oldWire,side:opposite(fixed.side)};
    const t=targets(d,source,q,z);
    if(!t?.end||d.geometry.nodes[t.end].tip&&G.dist(q,G.port(d,t.side,t.p))<25/z)return null;
    return endpoint(d,source,t);
  }
  // Only an intentional pull may propose crossings. A raw intersection,
  // loaded sketch or unrelated command alone cannot create one.
  function over(d,commands,active,{explicit=false}={}){
    if(!active)return null;
    const after=M.apply(d,commands),first=G.inspect(after);
    if(!first.hits.some(h=>h.a===active||h.b===active))return null;
    if(!explicit&&G.inspect(d).hits.some(h=>h.a===active||h.b===active))return null;
    for(const radius of [38,25,15]){
      try{
        let target=after,k=active;
        const result=[...commands],added=[];
        for(let i=0;i<6;i++){
          const report=G.inspect(target),hits=report.hits.filter(h=>h.a===k||h.b===k).sort((a,b)=>a.y-b.y);
          if(!hits.length)break;
          const h=hits[0];
          ensure(h.convertible,'No transverse intersection.');
          const upper=h.y-.5;
          const xAt=key=>{
            const ps=G.points(target,wire(target,key));
            for(let j=1;j<ps.length;j++)if(ps[j].y>=upper)
              return G.mix(ps[j-1].x,ps[j].x,(upper-ps[j-1].y)/(ps[j].y-ps[j-1].y));
            throw Error('No entry.');
          };
          const left=xAt(k)<xAt(h.a===k?h.b:h.a),sign=left?1:-1;
          const cs=G.promote(target,h,sign,Math.min(radius,hits[1]?(hits[1].y-h.y)*.37:radius));
          target=M.apply(target,cs);result.push(...cs);added.push(cs[1].id);
          const firstWire=cs.find(a=>a.type==='connect'&&a.id===k);
          ensure(firstWire.to[1]===(left?0:1),'Ambiguous sign.');
          k=cs.find(a=>a.type==='connect'&&a.from[0]===cs[1].id&&a.from[1]===1-firstWire.to[1]).id;
        }
        if(!added.length)continue;
        const order=G.order(target);
        if(!same(order.inputs,target.math.inputs)||!same(order.outputs,target.math.outputs)){
          const before=G.order(d);
          ensure(same(before.inputs,d.math.inputs)&&same(before.outputs,d.math.outputs),'Resolve the original boundary order first.');
          result.push(order);target=M.apply(target,order);
        }
        const report=G.inspect(target);
        ensure(!report.issues.some(i=>i.code!=='open'),'A new issue would be created.');
        if(!report.open.length)ensure(Rules.sound(target).status==='derived','No valid expression.');
        return {commands:result,keys:added,after:target,title:'Pulled strand over · '+added.length+' explicit crossing'+(added.length===1?'':'s')};
      }catch{/* Try a smaller transition, then retain the unresolved sketch. */}
    }
    return null;
  }
  // Rank repairs by the actual diagnostic result. Offer only plans that
  // improve the drawing and retain its mathematical data, unless the change
  // (a source gap, inserted port or marked crossing) is named explicitly.
  function repair(d,ids=[]){
    const report=G.inspect(d),options=[];
    const focus=ids.length?ids:report.issues.flatMap(i=>i.ids);
    const wires=d.math.wires.filter(w=>focus.some(k=>[w.id,w.from[0],w.to[0]].includes(k)));
    const smooth=list=>list.filter(w=>d.geometry.wires[w.id].bends.length).map(w=>({type:'reshape',id:w.id,bends:[]}));
    const score=r=>r.issues.filter(i=>i.code!=='open').length+r.hits.length;
    function tryPlan(commands,title){
      try{
        if(!commands.length)return;
        const t=M.apply(d,commands),v=G.inspect(t);
        if(!same(t.math,d.math)||score(v)>=score(report))return;
        if(!v.issues.length&&Rules.sound(t).status!=='derived')return;
        options.push({commands,title,score:score(v),after:t});
      }catch{/* An unavailable layout is never a repair suggestion. */}
    }
    for(const w of wires)tryPlan(smooth([w]),'Smooth this strand');
    tryPlan(smooth(wires),'Smooth nearby strands');
    tryPlan(smooth(d.math.wires),'Smooth all strands');
    try{tryPlan(Editing.arrange(d),'Re-space the ordered layers');}catch{}
    return options.sort((a,b)=>a.score-b.score||a.commands.length-b.commands.length)[0];
  }
  function gaps(d,k){
    const result=[];
    for(let at=0;at<=d.math.inputs.length;at++){
      try{
        const c={type:'place_state',id:k,at},target=M.apply(d,c),v=Rules.derive(target);
        if(v.status==='derived')result.push({at,command:c,expression:v.expression});
      }catch{}
    }
    return result;
  }
  return {movingEnd,dock,along,portTail,over,repair,gaps,variant};
})(typeof module==='object'?require('./model'):Model,typeof module==='object'?require('./geometry'):Geometry,
  typeof module==='object'?require('./editing'):Editing,typeof module==='object'?require('./rules'):Rules);
if(typeof module==='object')module.exports=Strands;
