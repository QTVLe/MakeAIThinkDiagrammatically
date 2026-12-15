'use strict';
/* Shared room transport. Pointer samples stay in this browser. Only the final
   command changes the graph. A stream update cannot redraw over a gesture. */
class LiveSession {
  constructor(){
    this.client=M.id('tab');this.key=null;this.ready=false;this.pending=null;
    this.proposal=null;this.access='review';this.run=null;this.lease=null;
    this.sharing=false;this.lastImage=null;this.deferred=[];this.lastPresence=0;this.mode=null;
  }
  async post(op,body={}) {
    const response=await fetch('/command',{method:'POST',headers:{'Content-Type':'application/json','X-Weave-Key':this.key},
      body:JSON.stringify({op,client:this.client,revision:s.revision,...body}),signal:AbortSignal.timeout(8500)});
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'Local session refused the request');
    return result;
  }
  async start(){
    $('#sync').textContent='Connecting…';
    try{
      const r=await fetch('/session',{headers:{'X-Weave-App':'canvas'},cache:'no-store'});
      if(!r.ok)throw Error('Open Weave through Launch Weave.cmd');
      this.key=(await r.json()).key;
      const response=await fetch('/events',{headers:{'X-Weave-Key':this.key,'X-Weave-View':this.client},cache:'no-store'});
      if(!response.ok)throw Error('Could not open the shared stream');
      const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
      let rest='';
      while(true){
        const {done,value}=await reader.read();
        if(done)throw Error('Server closed');
        rest+=value;
        const lines=rest.split('\n');rest=lines.pop();
        for(const line of lines)if(line)this.receive(JSON.parse(line));
      }
    }catch(err){
      this.sharing=false;this.lastImage=null;this.ready=false;this.pending=null;$('#sync').textContent='Reconnecting…';
      AdviceUI.refreshStatus();
      if(drawer==='ai')renderDrawer();
      setTimeout(()=>this.start(),2200);
    }
  }
  receive(packet){
    if(packet.type==='canvas-request'){CanvasImage.respond(this,packet);return;}
    if(Object.hasOwn(packet,'canvasClient'))this.sharing=packet.canvasClient===this.client;
    if(gesture && packet.type!=='presence'){this.deferred.push(packet);return;}
    if(packet.type==='presence' && packet.revision!==s.revision)return;
    const first=packet.type==='state',changed=packet.type==='change';
    if(changed && packet.revision<=s.revision)return;
    if(first){
      const {revision,doc,past,future,events}=packet;
      s={revision,doc,past,future,events};
      this.ready=true;this.pending=null;$('#sync').textContent='Local session';
    }else if(changed){
      const event={...packet.event,before:s.doc,after:packet.doc};
      s={revision:packet.revision,doc:packet.doc,past:packet.past,future:packet.future,events:[...s.events,event].slice(-180)};
    }
    if(packet.run && !this.run && !drawer && !playing && !gesture && innerWidth>=1150)drawer='ai';
    Lab.observe(packet,this.client);
    this.roomId=packet.roomId;
    this.access=packet.access;this.run=packet.run;
    this.proposal=packet.preview;
    if(this.reviewDialog && this.reviewDialog!==this.proposal?.id){
      if(dialog.open && dialog.querySelector('[data-review-axiom],[data-review-plan]'))dialog.close();
      this.reviewDialog=null;
    }
    agent=packet.agent;
    AdviceUI.refreshStatus();
    if(this.mode==='proposal' && (!this.proposal||this.proposal.id!==this.reviewing))this.leavePreview();
    if(playing){
      if(first||changed)refreshReplayAssumptions();
      return;
    }
    if(changed||first){
      Motion.stop();
      const ours=changed && packet.client===this.client && this.pending?.request===packet.request;
      const reset=ours&&this.pending.load,frame=ours&&this.pending.frame,shown=ours&&this.pending.shown,notice=ours&&this.pending.notice;
      if(ours){selected=this.pending.next;this.pending=null;}
      if(changed && !ours && !this.run && packet.event.actor==='ai')message(packet.event.label+' · AI',1700);
      refresh();
      if(first||reset)fit();else if(frame)frameChange(s.events.at(-1));
      if(ours)this.selection(selected);
      if(changed)showChange(s.events.at(-1),shown);
      if(notice&&!preview&&!this.run)undoNotice(notice,s.revision);
    }else if(!gesture){if(!Motion.active)paint();if(drawer==='ai')renderDrawer();}
    this.show();
  }
  flush(){
    if(!gesture && this.deferred.length)for(const p of this.deferred.splice(0))this.receive(p);
  }
  send(action,next,adviceId){
    if(!this.ready||this.pending){message(this.ready?'Finishing the previous edit':'The shared session is reconnecting');return false;}
    const request=M.id('r'),lease=this.lease;
    const load=action.commands?.some(c=>c.type==='load');
    try{if(action.type==='edit')Rules.apply(s.doc,action.commands);}
    catch(e){message(e.message);refresh();return false;}
    this.pending={request,next,load};
    const commit=async()=>{
      try{
        if(lease)await lease.granted;
        const result=await this.post('edit',{action,request,revision:action.revision,adviceId});
        if(result.applied&&adviceId)AdviceInbox.applied(adviceId);
        if(!result.applied){this.pending=null;refresh();}
      }catch(e){
        if(this.pending?.request===request)this.pending=null;
        this.flush();refresh();message('Edit not applied · '+e.message,4800);
      }finally{
        if(lease)this.endLock(lease);
      }
    };
    commit();
    return true;
  }
  lock(){
    if(!this.ready)return;
    const lease={id:M.id('gesture'),revision:s.revision};
    const lock=()=>this.post('lock',{gesture:lease.id,revision:lease.revision});
    this.lease=lease;lease.granted=lock();
    lease.granted.catch(()=>{});
    lease.renew=setInterval(()=>lock().catch(()=>{}),2500);
  }
  endLock(lease){
    clearInterval(lease.renew);
    if(this.lease===lease)this.lease=null;
    lease.granted.then(()=>this.post('release',{gesture:lease.id})).catch(()=>{});
  }
  release(){
    if(this.lease && !this.pending)this.endLock(this.lease);
    this.flush();
  }
  selection(ids,always=true){
    if(!this.ready || this.pending || preview)return;
    const now=performance.now();
    if(!always && now-this.lastPresence<120)return;
    this.lastPresence=now;
    this.post('presence',{ids,cursor:hoverPoint,viewport:view}).catch(()=>{});
  }
  async request(op,params={}){
    try{return await this.post(op,params);}
    catch(e){message(e.message,4500);renderDrawer();return null;}
  }
  reviewAssumption(){
    const p=this.proposal;if(!p?.changesAssumptions)return;
    const before=Theory.theory(s.doc),after=Theory.theory(p.doc);
    const changed=(a,b)=>a.rules.filter(r=>!b.rules.some(v=>M.same(v,r)));
    const additions=changed(after,before),removed=changed(before,after);
    const cards=(d,rules,title)=>rules.map(r=>`<h3>${title} · ${esc(r.name)}</h3>${rulePictures(d,r)}`).join('');
    this.reviewDialog=p.id;
    modal('Review assumptions',`<div data-review-axiom>${additions.length||removed.length?axiomBadge:'Category structure'} · ${esc(after.name)}</div>
      ${!M.same(s.doc.math.structure,p.doc.math.structure)?'<h3>Before</h3><p>'+esc(StructureUI.summary(s.doc))+'</p><h3>After</h3><p>'+esc(StructureUI.summary(p.doc))+'</p>':''}
      <p>These changes affect the equations available to you and the agent. Free-theory comparisons stay separate.</p>
      <div class="assumptionReview">${cards(s.doc,removed,'Remove')}${cards(p.doc,additions,'Add')}</div>
      <p>${esc(p.message||p.reason||p.label)}</p>
      <div class="actions">${btn('close','','Later')}${btn('reject','close','Reject','','danger')}${btn('acceptAssumption','check','Approve change','','primary')}</div>`);
  }
  acceptProposal(confirmed=false){
    const p=this.proposal;
    if(!p)return;
    if(p.changesAssumptions && !confirmed)return this.reviewAssumption();
    if(confirmed && (this.reviewDialog!==p.id || !dialog.open))return;
    this.request('decision',{id:p.id,accept:true,revision:p.revision});
  }
  leavePreview(){
    this.mode=null;preview=null;
    if(this.priorView){
      const {selection,viewport:previous,center:origin}=this.priorView,c=center();
      selected=selection.filter(k=>isKey(s.doc,k));
      view={...previous,x:previous.x+(c.x-origin.x),y:previous.y+(c.y-origin.y)};
      viewportCenter=c;
      this.priorView=null;
    }
  }
  togglePreview(){
    if(this.proposal?.changesAssumptions)return this.reviewAssumption();
    if(!this.proposal)return;
    if(this.mode==='proposal')this.leavePreview();
    else{
      if($('#message .undoApplied'))message('');
      this.priorView={selection:[...selected],viewport:{...view},center:center()};
      this.mode='proposal';this.reviewing=this.proposal.id;preview=this.proposal.doc;
      frameChange({before:s.doc,after:preview});
    }
    refresh();this.show();
  }
  show(){
    const p=this.proposal,a=this.mode==='proposal',r=this.run;
    const notice=$('#review');
    document.body.classList.toggle('labReviewing',a);
    if(a)$('#sync').textContent='Preview only';
    else if($('#sync').textContent==='Preview only')$('#sync').textContent=this.ready?'Local session':'Reconnecting…';
    document.body.classList.toggle('reviewing',!!p||!!r);
    if((p||r)&&notice.hidden&&narrow()&&!gesture)togglePalette(false);
    notice.hidden=!p&&!r;
    notice.innerHTML=r?`<span>Demonstration · ${r.index}/${r.total}</span>`+btn('stop','stop','Stop','','danger'):
      p?.changesAssumptions?`<span>${esc(p.label)}</span>`+btn('preview','book','Review','','primary')+btn('reject','close','','Reject proposal'):
      p?`<span>${a?'Unapplied preview':esc(p.label)} · ${esc(p.kind)}</span>`+btn('preview','',a?'Show live':'Preview')+
        btn('inspectPlan','book',p.steps?'Steps':'Details','Inspect each proposed step')+
        btn('accept','check','Apply','','primary')+btn('reject','close','','Reject proposal'):'';
    $('#ai').classList.toggle('online',agent.active);
    $('#ai').classList.toggle('pending',!!p);
    const markers=(agent.destinations||[]).map(({x,y,id})=>{
      const b=s.doc.geometry.nodes[id];if(!b)return '';
      const w=Math.max(28,b.width),h=Math.max(28,b.height);
      return `<path d="M${b.x} ${b.y}L${x} ${y}" stroke="#8b62d5" stroke-width="2" stroke-dasharray="7 6"/><rect x="${x-w/2}" y="${y-h/2}" width="${w}" height="${h}" rx="12" fill="#8b62d5" fill-opacity=".13" stroke="#8b62d5" stroke-width="2" stroke-dasharray="4 4"/>`;
    });
    const c=agent.cursor;
    if(c)markers.push(`<g transform="translate(${c.x} ${c.y}) scale(${1/view.z})"><path d="M0 0L8 26L13 14L25 10Z" fill="#7741cc" stroke="white" stroke-width="1.7"/><rect x="16" y="18" rx="8" width="33" height="23" fill="#7741cc"/><text x="32" y="34" text-anchor="middle" font-size="13" fill="white">AI</text></g>`);
    $('#presence').innerHTML=markers.join('');
  }
  panel(){
    const p=this.proposal;
    const proposed=p?.definition?rulePictures(p.doc,p.definition):p?.axiom?
      `<div class="rulePictures">${theoryThumb(s.doc,p.axiom.ids)}${icon('right')}${theoryThumb(p.doc,p.axiom.added)}</div>`:'';
    const review=p?.changesAssumptions?btn('preview','book','Review','','primary'):
      btn('preview','',this.mode==='proposal'?'Live':'Preview')+btn('accept','check','Apply','','primary');
    return `<div class="connection"><span class="led ${this.ready?'on':''}"></span>${this.ready?'Local session · r'+s.revision:'Reconnecting'}</div>
      <h3>Agent access</h3><label for="access" class="sr">Agent access</label>
      <select id="access" ${this.ready?'':'disabled'}>${[['review','Preview first'],['direct','Allow direct edits'],['paused','Pause agent edits']].map(([k,t])=>`<option value="${k}" ${this.access===k?'selected':''}>${t}</option>`).join('')}</select>
      <p>${this.access==='review'?'You approve every proposed change.':this.access==='direct'?'An agent can edit or request approval. Changing assumptions always needs review.':'The agent may inspect the diagram. Edits and highlights are paused.'}</p>
      ${p?`<div class="proposal"><h3>Proposed · ${esc(p.kind)}</h3><strong>${esc(p.label)}</strong><p>${esc(p.message||p.reason||'')}</p>${proposed}${!p.changesAssumptions?btn('inspectPlan','book',p.steps?'Inspect steps':'Inspect change','','wide outline full'):''}<div class="row">${review}${btn('reject','close','','Reject proposal')}</div></div>`:''}
      ${!p&&!this.run?AdviceUI.panel():''}
      ${CanvasImage.panel(this)}
      <h3>MCP activity</h3><p>${agent.active?'An MCP client has accessed this session.':'No client has read this session yet. For a scripted rehearsal, open Try MCP demo.cmd.'}</p>
      ${agent.message && agent.message!==p?.message?`<p class="agentNote">${esc(agent.message)}</p>`:''}
      <h3>Human selection</h3><p class="ids">${esc(selected.join(', ')||'Nothing selected')}</p>
      <hr><p>Weave runs locally. An external client may share diagram data with its provider.</p>`;
  }
}
