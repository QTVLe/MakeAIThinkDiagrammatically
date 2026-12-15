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
      message('Draw a line, a U or a wave. Outline a box to pick a morphism. V returns to selection.',4300);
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
    if(!marker&&!snap&&!e.altKey&&StrandUI.settings.turns&&g.ink.length>=3){
      const turns=inkTurns(g),n=turns.length,span=q.x-g.p.x;
      if(n&&(n>1||Math.abs(span)*view.z>18)){
        const {base,power}=Duals.level(s.doc,g.inkObject);
        const next=turns.reduce((k,t)=>k+(t.cap?1:-1)*(n===1?Math.sign(span):t.direction),power);
        const o=s.doc.math.objects.find(o=>o.dual?.base===base&&o.dual.power===next);
        const count=Math.abs(next),mark=next>0?'ᴿ':'ᴸ';
        const destination=o?M.label(s.doc,o.id):M.label(s.doc,base)+(count<4?mark.repeat(count):mark+'('+count+')');
        marker=StrandUI.halo({pos:q,title:(n===1?(turns[0].cap?'Evaluation':'Coevaluation'):n+' turns')+' · '+destination});
      }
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
  const tolerance=()=>G.clamp(13/view.z,3,32);
  function inkTurns(g){
    return Duals.peaks(g.ink,tolerance(),g.anchor?(g.anchor.side==='to'?1:-1):0);
  }
  function foldedStroke(d,g){
    const c={type:'draw_bends',sketch:true,object:g.inkObject,tolerance:tolerance(),
      stroke:g.ink.map(({x,y})=>({x,y})),...(g.anchor?{end:g.anchor.end}:{})};
    const plan=Duals.drawBends(d,c);
    if(StrandUI.settings.over){
      const tail=plan.commands.findLast(cmd=>cmd.type==='connect');
      const crossing=Strands.over(d,plan.commands,tail.id);
      if(crossing)return {...crossing,turn:true};
    }
    return {commands:[c],keys:plan.keys,title:plan.title,turn:true};
  }
  function strand(d,ps,object,free){
    const start=ps[0],end=ps.at(-1);
    if(start.y>end.y)ps=ps.slice().reverse();
    const a=ps[0],b=ps.at(-1);
    const from=free?null:nearest(d,a,'output'),to=free?null:nearest(d,b,'input',from?.w.id);
    if(from&&to)M.ensure(from.object===to.object,
      'Cannot connect '+M.label(d,from.object)+' to '+M.label(d,to.object)+'. Add a morphism between the strands.');
    object=from?.object||to?.object||object;
    // Extending one loose end keeps its identity and its position relative
    // to existing cups. Recreating the input would discard the source row.
    const extend=from&&to?null:from||to;
    const commands=[],drop=[],points=ps.slice();
    const anchor=(hit,top,p)=>{
      if(!hit){
        if(extend){
          commands.push({type:'move',id:extend.end,x:p.x,y:p.y});
          return [extend.end,0];
        }
        const k=M.id('end');
        commands.push({type:'add',id:k,kind:top?'input':'output',object,x:p.x,y:p.y});
        return [k,0];
      }
      if(!extend)drop.push(hit.end);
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
    const bends=sample(points,monotone);
    commands.push(extend?{type:'reshape',id,bends}:{type:'connect',id,from:head,to:foot,bends});
    if(!free&&StrandUI.settings.over&&monotone){
      const auto=Strands.over(d,commands,id);
      if(auto)return auto;
    }
    return {commands,keys:[id],title:monotone?(extend?'Extended strand':drop.length?'Joined strand':'Drew '+M.label(d,object)):'Sketch · pull an end back for a typed turn'};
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
        const turns=inkTurns(g);
        if(turns.length>1||turns.length===1&&!g.anchor)plan=foldedStroke(d,g);
        else if(g.anchor){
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
      if(issues.length)plan.title=issues[0].code==='boundary'&&plan.turn?
        'Sketch · Pull the inner end through the loop':'Sketch · '+issues[0].message;
      return StrandUI.commit(plan,ms);
    }catch(err){message(err.message,5500);return false;}
  }
  function bind(){
    Object.assign(actions,{ink:enable,inkColor:b=>{chosen=b.dataset.id;updateContext();},
      inkFinger:()=>{finger=!finger;updateContext();message(finger?'One finger draws. Pinch with two to navigate.':'One finger pans. Draw with pen or mouse.');}});
  }
  return {bar,active,begin,track,finish,bind,fingerDraws:()=>finger};
})();
