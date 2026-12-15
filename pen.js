'use strict';
// Coalesced Pencil/stylus samples are temporary. Only the same public diagram
// commands as a mouse gesture can cross the journal and collaboration boundary.
var Pen=(()=>{
  let chosen=null,finger=false,seen=false;
  const active=d=>d.math.objects.some(o=>o.id===chosen)?chosen:d.math.objects[0]?.id;
  function bar(d){
    const k=active(d);
    if(!k)return btn('object','plus','Define the first object');
    return '<span class="tag">Draw</span><div class="inkSwatches">'+d.math.objects.map(o=>{
      const title=esc(M.label(d,o.id));
      return '<button type="button" data-act="inkColor" data-id="'+o.id+'" title="Draw '+title+'" aria-pressed="'+(o.id===k)+'" style="--ink-color:'+M.color(d,o.id)+'"><i></i>'+title+'</button>';
    }).join('')+'</div><button type="button" data-act="inkFinger" aria-pressed="'+finger+'" title="Toggle single-finger drawing">'+(finger?'Finger draws':'Finger pans')+'</button>'+btn('select','check','','Finish drawing');
  }
  function enable(){
    if(tool==='ink')return setTool('select');
    if(preview)return message('Return to the live drawing to use the pen.');
    selected=[];setTool('ink');paint();
    board.focus({preventScroll:true});
    if(!s.doc.math.objects.length){actions.object();return;}
    if(!seen){
      seen=true;
      message('Draw a strand or a U-turn. Outline a box to pick a morphism. V returns to selection.',4300);
    }
  }
  function begin(g,d,key){
    g.kind='ink';g.inkObject=active(d);
    const end=key&&Strands.movingEnd(d,key);
    if(end)g.p={x:d.geometry.nodes[key].x,y:d.geometry.nodes[key].y};
    g.ink=[g.p];g.anchor=nearest(d,g.p);
    if(g.anchor)g.inkObject=g.anchor.object;
    g.inkRevision=s.revision;
  }
  // Either the loose tip or the generating port itself can anchor a stroke.
  function nearest(d,p,side,skip){
    let best=null,distance=G.clamp(24/view.z,10,48);
    for(const n of d.math.nodes){
      if(!M.boundary(n)||side&&n.kind!==side)continue;
      const src=Strands.movingEnd(d,n.id);
      if(!src||src.w.id===skip)continue;
      const end=d.geometry.nodes[n.id],tail=end.tip;
      const start=n.kind==='output'?'from':'to';
      const port=G.port(d,start,src.peer);
      const r=G.dist(p,end),at=tail?G.dist(p,port):Infinity;
      if(Math.min(r,at)<distance){
        distance=Math.min(r,at);
        best={...src,pos:r<=at?end:port,tail,port};
      }
    }
    return best;
  }
  function returnEnd(d,g,q){
    if(!g.anchor||!StrandUI.settings.turns)return null;
    const pair=StrandUI.turnTarget(d,g.anchor,q);
    if(pair)return pair;
    // A Pencil may land on the port at the base of a short strand.
    const b=nearest(d,q,g.anchor.side==='to'?'output':'input',g.anchor.w.id);
    if(!b?.tail||G.dist(q,b.pos)>=G.dist(q,g.anchor.pos))return null;
    return {pos:b.pos,ends:[g.anchor.end,b.end]};
  }
  function track(g,e,q){
    const ps=g.ink;
    for(const sample of [...(e.getCoalescedEvents?.()||[]),e]){
      const p=sample===e?q:pointer(sample);
      if(G.dist(p,ps.at(-1))*view.z>=1.5)ps.push(p);
    }
    if(ps.length>1750)g.ink=ps.filter((_,i)=>i%2===0||i===ps.length-1);
    const side=q.y>g.p.y?'input':'output',snap=nearest(s.doc,q,side,g.anchor?.w.id);
    const target=e.altKey?null:returnEnd(s.doc,g,q);
    let marker='';
    if(target){
      try{marker=StrandUI.halo({...target,title:Duals.pairing(s.doc,target.ends).title});}
      catch(error){marker=StrandUI.halo({...target,title:error.message,blocked:true});}
    }
    const color=M.color(s.doc,g.inkObject),width=(3.2+(e.pointerType==='pen'?e.pressure*2.7:1))/view.z;
    const path=g.ink.map(p=>Math.round(p.x*10)/10+','+Math.round(p.y*10)/10).join(' ');
    $('#overlay').innerHTML='<polyline fill="none" stroke="'+color+'" stroke-width="'+width+'" stroke-linecap="round" stroke-linejoin="round" opacity=".9" points="'+path+'"/>'+
      (marker||(snap?StrandUI.halo({...snap,title:snap.object===g.inkObject?'Join '+M.label(s.doc,snap.object):'Different type · '+M.label(s.doc,snap.object),blocked:snap.object!==g.inkObject}):''));
  }
  function sample(points,monotone){
    // Stabilize tremor in material distance, preserving the two endpoints.
    const ds=[0];let length=0;
    for(let i=1;i<points.length;i++)ds.push(length+=G.dist(points[i],points[i-1]));
    M.ensure(length>0,'Draw a longer stroke.');
    let j=1,ps=Array.from({length:49},(_,i)=>{
      const u=length*i/48;
      while(j<ds.length-1&&ds[j]<u)j++;
      const a=points[j-1],b=points[j],k=(u-ds[j-1])/(ds[j]-ds[j-1]||1);
      return {x:G.mix(a.x,b.x,k),y:G.mix(a.y,b.y,k)};
    });
    ps[0]=points[0];ps[48]=points.at(-1);
    for(let pass=0;pass<3;pass++)ps=ps.map((p,i)=>i===0||i===48?p:{
      x:(ps[i-1].x+2*p.x+ps[i+1].x)/4,y:(ps[i-1].y+2*p.y+ps[i+1].y)/4
    });
    if(monotone){
      const step=(ps[48].y-ps[0].y)/240;
      for(let i=1;i<48;i++)ps[i].y=G.clamp(ps[i].y,ps[i-1].y+step,ps[48].y-(48-i)*step);
    }
    return G.offsets(ps);
  }
  function outline(ps){
    const left=Math.min(...ps.map(p=>p.x)),right=Math.max(...ps.map(p=>p.x));
    const top=Math.min(...ps.map(p=>p.y)),bottom=Math.max(...ps.map(p=>p.y));
    const w=right-left,h=bottom-top;
    if(Math.min(w,h)*view.z<32||G.dist(ps[0],ps.at(-1))>Math.min(w,h)*.48)return null;
    const onSide=p=>Math.min(Math.abs(p.x-left)/w,Math.abs(p.x-right)/w,Math.abs(p.y-top)/h,Math.abs(p.y-bottom)/h)<.14;
    if(ps.filter(onSide).length<ps.length*.78)return null;
    return {x:(left+right)/2,y:(top+bottom)/2};
  }
  function picker(p){
    const d=s.doc,rev=s.revision;
    modal('Place a morphism','<p>Choose a morphism for this outline. The box and all its strands will appear together.</p>'+
      '<div class="inkPick">'+d.math.generators.filter(g=>!g.bend).map(g=>'<button type="button" class="outline" data-ink-box="'+g.id+'"><b>'+esc(M.label(d,g.id))+'</b><span>'+types(d,g.inputs)+' → '+types(d,g.outputs)+'</span></button>').join('')+'</div>'+
      '<div class="actions">'+btn('close','','Discard outline')+'<button type="button" id="inkNew" class="primary">New morphism</button></div>');
    for(const el of $$('[data-ink-box]'))el.onclick=()=>{
      if(s.revision!==rev)return $('#error').textContent='The board changed. Draw again.';
      dialog.close();place({place:'box',id:el.dataset.inkBox},p,true);
    };
    $('#inkNew').onclick=()=>{dialog.close();generatorDialog(null,false,p);};
  }
  function uTurn(d,ps,object){
    const a=ps[0],b=ps.at(-1),ys=ps.map(p=>p.y);
    const lo=Math.min(...ys),hi=Math.max(...ys),h=hi-lo;
    const cap=hi-Math.max(a.y,b.y)>.60*h,cup=Math.min(a.y,b.y)-lo>.60*h;
    if(!cap&&!cup)return null;
    const width=Math.abs(b.x-a.x);
    if(h*view.z<40||width*view.z<36||width<34||h<48)return null;
    const i=a.x<b.x?0:1,side=i?'left':'right',mid=ys.indexOf(cap?hi:lo);
    if(mid<2||mid>ps.length-3)return null;
    const sign=cap?1:-1;
    // Reject a second large extremum or a self-crossing sketch.
    const legs=[ps.slice(0,mid+1),ps.slice(mid).reverse()];
    for(const leg of legs){
      let top=leg[0].y*sign;
      for(const p of leg){
        if(top-p.y*sign>.17*h)return null;
        top=Math.max(top,p.y*sign);
      }
    }
    const base=Duals.structure(d,object,cap?side:i?'right':'left'),id=M.id('turn');
    const height=G.clamp(width*.42,24,Math.min(h*.6,105)),cx=(a.x+b.x)/2;
    const y=cap?hi-height/2:lo+height/2;
    const generator=cap?base.cap:base.cup;
    const commands=[...base.commands,{type:'add',kind:'box',id,generator,x:cx,y,width:width+40,height}];
    for(const [j,end] of [a,b].entries()){
      const k=M.id('end'),port=[id,j?1-i:i];
      commands.push({type:'add',kind:cap?'input':'output',id:k,object:j?base.other:object,x:end.x,y:end.y});
      const point={x:end.x,y:y-sign*height/2};
      const shape=legs[j].filter(p=>(p.y-point.y)*sign<0);shape.push(point);
      if(!cap)shape.reverse();
      const bends=shape.length>=3?sample(shape,true):[];
      commands.push({type:'connect',id:M.id('w'),from:cap?[k,0]:port,to:cap?port:[k,0],bends});
    }
    if(!cap&&d.math.inputs.length){
      const at=d.math.inputs.filter(k=>d.geometry.nodes[k].x<cx).length;
      commands.push({type:'place_state',id,at});
    }
    const after=Rules.apply(d,commands);
    M.ensure(Verification.inspect(after).valid||!Verification.inspect(d).valid,'This bend needs an explicit state order. Draw it in a separate tensor position.');
    return {commands,keys:[id],title:cap?'Evaluation':'Coevaluation'};
  }
  function strand(d,ps,object,free){
    const start=ps[0],end=ps.at(-1);
    if(start.y>end.y)ps=ps.slice().reverse();
    const a=ps[0],b=ps.at(-1);
    const from=free?null:nearest(d,a,'output'),to=free?null:nearest(d,b,'input',from?.w.id);
    if(from&&to)M.ensure(from.object===to.object,
      'Cannot connect '+M.label(d,from.object)+' to '+M.label(d,to.object)+'. Add a morphism between the strands.');
    object=from?.object||to?.object||object;
    const commands=[],drop=[],points=ps.slice();
    const anchor=(hit,top,p)=>{
      if(!hit){
        const k=M.id('end');
        commands.push({type:'add',id:k,kind:top?'input':'output',object,x:p.x,y:p.y});
        return [k,0];
      }
      drop.push(hit.end);
      const old=G.points(d,hit.w);
      if(hit.tail&&!d.geometry.wires[hit.w.id].bends.length){
        points[top?0:points.length-1]=hit.port;
      }else if(top)points.unshift(...old.slice(0,-1));
      else points.push(...old.slice(1));
      return hit.peer;
    };
    const head=anchor(from,true,a),foot=anchor(to,false,b);
    M.ensure(head[0]!==foot[0]&&points.at(-1).y-points[0].y>8,'Draw a descending strand, or draw a wider U for a cup or cap.');
    if(drop.length)commands.unshift({type:'remove',ids:drop});
    let high=-Infinity,back=0;
    for(const p of points){high=Math.max(high,p.y);back=Math.max(back,high-p.y);}
    const monotone=back*view.z<15||back<.09*(b.y-a.y);
    const id=from?.w.id||to?.w.id||M.id('w');
    commands.push({type:'connect',id,from:head,to:foot,bends:sample(points,monotone)});
    if(!free&&StrandUI.settings.over&&monotone){
      const auto=Strands.over(d,commands,id);
      if(auto)return auto;
    }
    return {commands,keys:[id],title:monotone?(drop.length?'Joined strand':'Drew '+M.label(d,object)):'Sketch · pull an end back for a typed turn'};
  }
  function finish(g,ms,free){
    if(!g.moved||g.ink.length<2)return false;
    try{
      M.ensure(s.revision===g.inkRevision,'The board changed. Draw the stroke again.');
      const d=s.doc,ps=g.ink,box=free||g.anchor?null:outline(ps);
      if(!free&&!box&&!g.anchor&&StrandUI.settings.turns){
        const anchor=nearest(d,ps.at(-1));
        if(anchor){
          g.anchor=anchor;g.inkObject=anchor.object;
          ps.reverse();g.p=ps[0];
        }
      }
      const pair=free?null:returnEnd(d,g,ps.at(-1));
      if(pair){
        const sign=g.anchor.side==='to'?1:-1;
        const apex=sign*Math.max(...ps.map(p=>sign*p.y));
        const depth=sign*apex-Math.max(sign*g.p.y,sign*ps.at(-1).y);
        return StrandUI.commit(StrandUI.join(d,pair,depth*view.z>24?apex:undefined),ms);
      }
      if(box){picker(box);return false;}
      let plan;
      if(!free&&StrandUI.settings.turns){
        if(!g.anchor)plan=uTurn(d,ps,g.inkObject);
        else{
          const a=g.anchor,cap=a.side==='to',end=ps.at(-1),height=cap?1:-1;
          const y=Math.max(...ps.map(p=>p.y*height)),span=Math.abs(end.x-g.p.x);
          // The first leg already exists when the pen starts on a loose
          // end. A stroke straight around the corner is enough to return.
          const returns=(y-end.y*height)*view.z;
          const join=nearest(d,end,cap?'input':'output',a.w.id);
          if(!join&&span*view.z>=14&&returns>13){
            const c=Duals.gestureCommand(d,{type:'bend_wire',mode:cap?'cap':'cup',wire:a.w.id,side:end.x<g.p.x?'left':'right',span,
              apex:height*y,tipX:end.x,tipY:end.y,stroke:ps.map(({x,y})=>({x,y}))},true);
            const bend=Duals.plan(d,c);Rules.apply(d,c);
            plan={commands:[c],keys:bend.keys,turn:true,title:bend.title};
            if(c.around==='over'&&!StrandUI.settings.over){
              StrandUI.chooseTurn({...bend,commands:[c],original:a.object});return false;
            }
          }
        }
      }
      plan=plan||strand(d,ps,g.inkObject,free);
      const after=Rules.apply(d,plan.commands),issues=G.inspect(after).issues;
      if(issues.length)plan.title='Sketch · '+issues[0].message;
      return StrandUI.commit(plan,ms);
    }catch(err){message(err.message,5500);return false;}
  }
  function bind(){
    Object.assign(actions,{ink:enable,inkColor:b=>{chosen=b.dataset.id;updateContext();},
      inkFinger:()=>{finger=!finger;updateContext();message(finger?'One finger draws. Pinch with two to navigate.':'One finger pans. Draw with pen or mouse.');}});
  }
  return {bar,active,begin,track,finish,bind,fingerDraws:()=>finger};
})();
