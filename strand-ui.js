'use strict';
var StrandUI=(()=>{
  const pref='weave-display-1';
  const settings={theme:'dark',over:true,turns:true};
  try{
    const p=JSON.parse(localStorage.getItem(pref));
    if(p?.theme==='light')settings.theme='light';
    if(p?.over===false)settings.over=false;
    if(p?.turns===false)settings.turns=false;
  }catch{}
  function theme(){
    document.documentElement.dataset.theme=settings.theme;
    const b=$('#themeMode');
    if(b){
      b.textContent=settings.theme==='dark'?'☀':'☾';
      b.title=settings.theme==='dark'?'Use light mode':'Use dark mode';
      b.setAttribute('aria-label',b.title);
    }
  }
  function change(k,v){
    settings[k]=v;
    try{localStorage.setItem(pref,JSON.stringify(settings));}catch{}
    theme();
  }
  function options(){
    const check=(k,label,explanation)=>'<label class="strandOption"><input type="checkbox" id="pref-'+k+'" '+(settings[k]?'checked':'')+
      '><span><b>'+label+'</b><small>'+explanation+'</small></span></label>';
    modal('Canvas preferences',
      '<div class="row"><span>Appearance</span><button type="button" class="outline" id="toggleTheme"></button></div>'+
      check('over','Pull a strand over','A clean crossing becomes an explicit braid. The strand you pull passes over. Double-click it to flip. Hold Alt for an unresolved sketch.')+
      check('turns','Bend around a dual','A U-turn creates a typed cup or cap. Join neighboring dual outputs or inputs by dragging one tip onto the other. Left and right duals stay distinct. Hold Alt to sketch freely.')+
      '<p>Compatible ends snap together. A type change always asks first. Each accepted gesture is one undo step.</p>'+
      '<div class="actions">'+btn('close','','Done','','primary')+'</div>');
    const label=()=>$('#toggleTheme').textContent=settings.theme==='dark'?'Dark · switch to light':'Light · switch to dark';
    label();
    $('#toggleTheme').onclick=()=>{change('theme',settings.theme==='dark'?'light':'dark');label();};
    for(const k of ['over','turns'])$('#pref-'+k).onchange=e=>change(k,e.target.checked);
  }
  function drop(source,q){
    try{return Strands.dock(s.doc,source,q,view.z);}
    catch(e){return {blocked:true,title:e.message,pos:q};}
  }
  function tile(piece,q){
    if(piece.place!=='identity')return null;
    return drop({palette:true,object:piece.id},q);
  }
  function halo(plan){
    if(!plan?.pos)return '';
    const {x,y}=plan.pos,attention=plan.confirm||plan.blocked;
    const color=attention?'#a45211':'#08725b',bg=attention?'#fff1cf':'#dcfaf0';
    const label=plan.title.slice(0,48),width=Math.min(canvas.clientWidth-16,Math.max(115,label.length*7.5+28));
    const tx=G.clamp(view.x+x*view.z-width/2,8,canvas.clientWidth-width-8)-(view.x+x*view.z);
    const ty=view.y+y*view.z>102?-54:27;
    return '<g transform="translate('+x+' '+y+') scale('+1/view.z+')" pointer-events="none">'+
      '<circle r="18" fill="'+bg+'" fill-opacity=".32" stroke="'+color+'" stroke-width="2" stroke-dasharray="3 3"/>'+
      '<g transform="translate('+tx+' '+ty+')"><rect width="'+width+'" height="27" rx="8" fill="'+bg+'" stroke="'+color+'" stroke-opacity=".5"/>'+
      '<text x="'+width/2+'" y="18" text-anchor="middle" font-size="12" fill="'+color+'">'+esc(label)+'</text></g></g>';
  }
  function commit(plan,ms){
    if(!plan)return false;
    if(plan.blocked){
      message(plan.title+(plan.detail?' · '+plan.detail:''),5500);
      return false;
    }
    if(plan.confirm){
      try{previewBatch(plan.title,plan.detail,plan.commands,plan.keys,'Use new variant',false);}catch(e){message(e.message,4500);}
      return false;
    }
    const before=s.revision,ok=edit(plan.commands,plan.keys,ms);
    if(ok&&plan.turn){if(live?.pending)live.pending.frame=true;else frameChange(s.events.at(-1));}
    if(ok&&live?.pending)live.pending.notice=plan.title;
    else if(ok&&s.revision>before)undoNotice(plan.title,s.revision);
    return ok;
  }
  function turnTarget(d,src,q){
    if(!src?.end||!settings.turns)return null;
    const kind=M.node(d,src.end).kind;
    let distance=Math.min(G.clamp(23/view.z,10,42),G.dist(q,d.geometry.nodes[src.end])),result=null;
    for(const k of d.math[kind+'s']){
      if(k===src.end)continue;
      const end=d.geometry.nodes[k],r=G.dist(q,end);
      if(r>=distance)continue;
      const target=Strands.movingEnd(d,k);
      if(!target)continue;
      distance=r;result={pos:end,ends:[src.end,k]};
    }
    return result;
  }
  function join(d,target,apex){
    const {pos,ends}=target,c={type:'join_duals',ends,...(apex===undefined?{}:{apex})};
    try{
      const plan=Duals.join(d,c),check=Rules.sound(plan.after);
      M.ensure(check.status==='derived',check.reason+' The original ends are unchanged.');
      return {...plan,pos};
    }catch(e){return {pos,blocked:true,title:e.message};}
  }
  function track(g,d,q,free){
    g.dock=null;
    if(free||g.shift||g.kind!=='connect'&&selected.length!==1)return false;
    try{
      if(g.kind==='move'){
        const src=Strands.movingEnd(d,g.key);
        const pair=turnTarget(d,src,q);
        if(src)g.dock=pair?join(d,pair):drop(src,q);
      }else if(g.kind==='bend')g.dock=Strands.along(d,M.wire(d,g.key),q,view.z);
      else if(g.kind==='connect')g.dock=Strands.portTail(d,g.fixed,q,view.z,g.oldWire);
    }catch(e){g.dock={blocked:true,title:e.message,pos:q};}
    if(!g.dock&&settings.turns)g.dock=turn(d,g,q);
    if(!g.dock)return false;
    paint(g.dock.confirm||g.dock.blocked?d:g.dock.after,true);
    $('#overlay').innerHTML=halo(g.dock);
    return true;
  }
  function automatic(g,free){
    if(free||!settings.over||!g.commands?.length)return null;
    const w=g.kind==='bend'?M.wire(s.doc,g.key):g.kind==='move'&&selected.length===1?Strands.movingEnd(s.doc,g.key)?.w:null;
    if(!w)return null;
    try{return Strands.over(s.doc,g.commands,w.id);}catch{return null;}
  }
  function suggestion(d){
    if(preview||!report.issues.some(i=>!['open','type'].includes(i.code)))return '';
    const plan=Strands.repair(d);
    if(!plan)return '';
    return '<div class="repairPlan"><b>Repair available</b><p>'+esc(plan.title)+'. The ordered connections and crossing signs stay the same.</p>'+
      btn('repairNow','check','Preview repair','','outline full')+'</div>';
  }
  function gapHint(d,n){
    const slots=Strands.gaps(d,n.id);
    if(n.sourceAt!==undefined&&slots.some(v=>v.at===n.sourceAt))return '';
    const count=d.math.inputs.length;
    const intro='<p>A state creates strands from the tensor unit. Its gap says where they enter the ordered inputs.</p>';
    const where=at=>!at?'before the first input':at===count?'after the last input':'between inputs '+at+' and '+(at+1);
    if(!slots.length)return intro+'<p>Connect the open ends and check their order first. No gap currently produces a complete term.</p>';
    if(slots.length!==1)return intro+'<p>Several positions work. Choose the intended tensor order above.</p>';
    const v=slots[0];
    return intro+'<p>Only gap '+(v.at+1)+' works, '+where(v.at)+'.</p>'+
      btn('repairGap','check','Preview gap '+(v.at+1),'','outline full');
  }
  function repair(ids=[]){
    const plan=Strands.repair(s.doc,ids);
    if(!plan)return message('No geometry-only repair was found. Check the types or use the marked ports.',4700);
    previewBatch(plan.title,'This repairs the drawing while keeping the ordered port graph, generators and braid signs unchanged.',plan.commands,[],'Apply repair');
  }
  function fixMismatch(i){
    const problem=report.issues[i],w=problem&&M.wire(s.doc,problem.ids[0]);
    if(!w)return;
    for(const side of ['to','from']){
      const n=M.node(s.doc,w[side][0]);
      if(n.kind!=='box'||M.signature(s.doc,n).bend||M.signature(s.doc,n).op)continue;
      const other=side==='to'?'from':'to',object=M.portType(s.doc,other,w[other]);
      const plan=Strands.variant(s.doc,n.id,side,w[side][1],object,false);
      previewBatch('Change this box only','Create '+plan.label+' with '+M.label(s.doc,object)+' at the connected port. Other copies, the strand and the original definition keep their types.',plan.commands,[n.id],'Use new variant',false);
      return;
    }
    message('Disconnect this strand and choose an endpoint with a matching type.');
  }
  function objectTools(d,k){
    if(!k)return '';
    const {base,power}=Duals.level(d,k);
    return '<h3>Duals</h3><p>'+(power?'Level '+power+' of '+esc(M.label(d,base))+'. ':'')+
      'Left and right are distinct. Opposite turns undo one another.</p><div class="row">'+
      ['left','right'].map(side=>'<button type="button" class="outline" data-act="dual" data-id="'+k+'" data-side="'+side+'">'+
        (side==='left'?'Left':'Right')+' dual</button>').join('')+'</div>';
  }
  function dual(b){
    const d=s.doc,{id,side}=b.dataset;
    try{
      const plan=Duals.dual(d,id,side);
      dialog.close();
      if(!plan.commands.length)message('Already defined · '+M.label(d,plan.id));
      else edit(plan.commands,[]);
    }catch(e){$('#error').textContent=e.message;}
  }
  function selectedWire(){
    const key=selected[0],d=doc();
    return M.wire(d,key)||Strands.movingEnd(d,key)?.w;
  }
  function bend(){
    const w=selectedWire(),d=s.doc;
    if(!w||preview)return;
    const options=['snake'];
    if(M.node(d,w.to[0]).kind==='output')options.push('cap');
    if(M.node(d,w.from[0]).kind==='input')options.push('cup');
    const label={snake:'Double bend',cap:'Evaluation',cup:'Coevaluation'};
    modal('Bend a strand','<p>Choose the side of the return strand. A double bend can straighten by a snake identity. A single turn changes the boundary.</p>'+
      options.map(mode=>'<h3>'+label[mode]+'</h3><div class="turns">'+['left','right'].map(side=>{
        const dir=mode==='cup'?(side==='left'?'right':'left'):side;
        return '<button type="button" class="outline" data-act="bendChoice" data-wire="'+w.id+'" data-side="'+side+'" data-mode="'+mode+'">'+
          (side==='left'?'↶ Left':'Right ↷')+'<small>'+dir+' dual</small></button>';
      }).join('')+'</div>').join(''));
  }
  function choice(b){
    try{
      const {mode,wire,side}=b.dataset,cmd={type:'bend_wire',mode,wire,side};
      const plan=Duals.plan(s.doc,cmd);
      previewBatch(plan.title,'The arrow direction and the order of dual objects are recorded explicitly.',[cmd],plan.keys,'Add bend');
    }catch(e){$('#error').textContent=e.message;}
  }
  function turn(d,g,q){
    let src=g.kind==='move'&&Strands.movingEnd(d,g.key);
    const w=src?.w||(g.kind==='bend'?M.wire(d,g.key):null);
    if(!w||M.portType(d,'from',w.from)!==M.portType(d,'to',w.to))return null;
    const a=G.port(d,'from',w.from),b=G.port(d,'to',w.to);
    let mode='snake',x=g.p.x,soft=null,trial,preferred;
    if(!src){
      const dx=q.x-g.p.x,dy=q.y-g.p.y;
      const ps=G.knots(a,b,G.pull(g.ps,g.t,dx,dy)),{first,back}=G.retrace(ps);
      if(!first)return null;
      if(b.y>a.y){
        const commands=[{type:'reshape',id:w.id,bends:G.ease(ps)}];
        soft={commands,after:M.apply(d,commands),keys:[w.id],title:'Kept the strand flowing between its ports'};
      }
      // Allow a slight tremor or a nearly horizontal hand pull without
      // introducing a categorical operation at the first flat sample.
      if(back*view.z<8)return soft;
      const near=dy>0?'from':'to',opposite=near==='from'?'to':'from';
      const n=M.node(d,w[opposite][0]);
      const leg=n?.kind==='box'&&M.signature(d,n).bend;
      const freeEnd=Strands.movingEnd(d,w[near][0]);
      if(freeEnd&&(leg||(dy>0?g.t<.18:g.t>.82))&&Math.abs(dx)*view.z>12)src=freeEnd;
      else if(!freeEnd&&M.boundary(n))preferred=w[near][1]===0?'left':'right';
    }
    if(src){
      const cap=src.side==='to',root=cap?a:b;
      const actual={x:(cap?b:a).x+q.x-g.p.x,y:(cap?b:a).y+q.y-g.p.y};
      const pos=g.kind==='move'?actual:q,delta=(cap?1:-1)*(pos.y-root.y);
      const old=M.node(d,src.peer[0]);
      const attached=old?.kind==='box'&&M.signature(d,old).bend;
      if(attached)preferred=src.peer[1]?'right':'left';
      if(delta>0&&g.kind==='move'){
        const commands=[{type:'move',id:src.end,...actual}];
        trial=M.apply(d,commands);
        const ps=G.points(trial,w),{first,back}=G.retrace(ps);
        if(!first)return null;
        const reset={type:'reshape',id:w.id,bends:G.ease(ps)};
        soft={commands:[...commands,reset],after:M.apply(trial,reset),keys:[src.end],title:'Kept the end flowing'};
        if(back*view.z<8)return soft;
      }
      mode=cap?'cap':'cup';x=root.x;
    }
    const dx=q.x-x,span=Math.abs(dx),moved=Math.abs(q.x-g.p.x);
    const side=(span*view.z<13&&preferred)||((moved*view.z>4?dx:g.turnDx??dx)<0?'left':'right');
    if(span*view.z>=13)g.turnDx=dx;
    const options=[side];
    if(preferred&&preferred!==side&&span<46)options.push(preferred);
    if(span*view.z<13&&!preferred)options.push(side==='left'?'right':'left');
    for(const name of options){
      const cmd={type:'bend_wire',mode,side:name,wire:w.id,span:Math.max(46,span),...(src?{tipY:q.y}:{})};
      try{
        const plan=Duals.plan(d,cmd);
        if(Rules.sound(plan.after).status!=='derived')continue;
        return {...plan,pos:q,commands:[cmd],turn:true};
      }catch{/* Only show a typed, drawable turn. */}
    }
    if(soft&&!G.inspect(soft.after).issues.length)return soft;
    return {blocked:true,pos:q,title:'This turn needs more room',detail:'Pull the end farther sideways, or hold Alt to keep a sketch.'};
  }
  function bind(){
    theme();
    actions.themeMode=()=>change('theme',settings.theme==='dark'?'light':'dark');
    actions.preferences=options;
    actions.dual=dual;actions.bend=bend;actions.bendChoice=choice;
    actions.curve=()=>{
      const n=M.node(s.doc,selected[0]);
      if(n?.kind==='box')edit({type:'curve',id:n.generator,curve:!Duals.curve(s.doc,n)});
    };
    actions.repairNow=()=>repair();
    actions.repairGap=()=>{
      const n=loneState(s.doc),gaps=n&&Strands.gaps(s.doc,n.id);
      if(gaps?.length===1)previewBatch('Position this state','This is the only input gap compatible with the current port order.',[gaps[0].command],[n.id],'Set position',false);
    };
    actions.repairType=b=>fixMismatch(+b.dataset.index);
  }
  return {bind,objectTools,track,turnTarget,join,automatic,commit,drop,tile,halo,options,suggestion,gapHint,repair,settings};
})();
