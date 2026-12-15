'use strict';
const M=require('./model.js'),G=require('./geometry.js'),J=require('./journal.js');
const {ensure,clone}=M;
const Verify=require('./verification.js'),Kernel=require('./kernel.js'),Recording=require('./recording.js');
function verification(d,event,detail=false){
  const report=Verify.inspect(d),issue=G.inspect(d).issues[0];
  const last=event?.proof&&Verify.against(event.proof,d);
  return {kernel:Kernel.version,typed:report.valid,drawing:issue?'attention':'clear',
    ...(report.valid?{category:report.category,operations:report.operations,...(detail?{signature:report.signature,term:report.term}:{})}:{reason:report.reason}),
    ...(issue?{drawingIssue:issue.message}:{}),
    ...(last?.valid&&last.current&&!issue?{step:{scope:last.scope,assumptions:last.assumptions,trace:last.trace}}:{})};
}
const Rules=require('./rules.js'),Theory=require('./theory.js');
// get_diagram keeps v1's derived expression under "theory". A full saved
// drawing has optional user definitions in that slot. Never confuse the two.
function comparable(a){
  if(a?.format==='weave/1' && a.theory?.status && a.userTheory){
    const {format,title,math,geometry,userTheory}=a;
    return {format,title,math,geometry,theory:userTheory};
  }
  return a;
}
function axiomCommand({ruleId,direction,match}){
  return {type:'apply_rule',ruleId,direction,match};
}
const validId=k=>typeof k==='string' && /^[A-Za-z0-9_-]{1,80}$/.test(k);
const point=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.abs(p.x)<1e6&&Math.abs(p.y)<1e6;
function cleanText(t,max=500){
  ensure(t==null||typeof t==='string'&&t.length<=max,'Text is too long');
  return (t||'').trim();
}
function plainReport(d){
  const r=G.inspect(d);
  return {status:r.status,issues:r.issues,open:r.open,intersections:r.hits};
}
function historySummary(s){
  return s.events.map(e=>{
    const {before,after,proof,...rest}=e;
    const witness=Theory.assumption(e,s.doc);
    if(witness){
      rest.assumptionStatus=witness.status;
      if(witness.basis)rest.axiom={...e.axiom,basis:witness.basis};
    }
    return rest;
  });
}
function normalizeAction(a,revision,human=false) {
  ensure(a && ['edit','undo','redo'].includes(a.type),'Unknown action');
  if(a.type==='edit')ensure(Array.isArray(a.commands)&&a.commands.length>0&&a.commands.length<=2000,'Expected a nonempty command list (up to 2000 commands)');
  return {type:a.type,commands:a.commands,revision,duration:a.duration,acceptOrder:human?a.acceptOrder:undefined};
}
function copyJournal(s){
  return {...s,past:[...s.past],future:[...s.future],events:[...s.events]};
}
class Room {
  constructor({initial=J.start(M.sample()),emit=()=>{},persist=()=>{},compute=Rules.apply}={}){
    this.s=initial;
    this.roomId=M.id('room'); // Public session identifier. Never authorizes a request.
    this.emit=emit;
    this.persist=persist;
    this.compute=compute;
    this.access='review';
    this.agent={ids:[],cursor:null,destinations:[],message:'',active:false};
    this.human={ids:[],cursor:null,viewport:null};
    this.preview=null;
    this.lease=null;
    this.run=null;
    this.timer=null;
  }
  get revision(){return this.s.revision;}
  get doc(){return this.s.doc;}
  get busy(){return !!(this.lease&&this.lease.expiry>Date.now());}
  checkRevision(revision){
    ensure(Number.isSafeInteger(revision)&&revision===this.revision,`Stale revision. Current revision is ${this.revision}. Read the diagram again.`);
  }
  roomInfo(){
    const {access,agent,human,preview,run}=this;
    return {roomId:this.roomId,revision:this.revision,access,agent,human,preview,run:run?{index:run.index,total:run.steps.length,actor:run.actor}:null};
  }
  snapshot(){
    const {revision,doc,events,past,future}=this.s;
    return {revision,doc,events,reviewOrder:this.s.reviewOrder,past:{length:past.length},future:{length:future.length},...this.roomInfo()};
  }
  signal(){
    this.emit({type:'presence',...this.roomInfo()});
  }
  select(ids) {
    ensure(Array.isArray(ids)&&ids.every(k=>M.node(this.doc,k)||M.wire(this.doc,k)),'Unknown element in selection');
    return [...new Set(ids)];
  }
  lock(a) {
    this.checkRevision(a.revision);
    ensure(validId(a.client)&&validId(a.gesture),'Missing gesture ID');
    ensure(!this.busy || this.lease.client===a.client,'Another person is editing');
    if(this.run)this.stop('Interrupted by a human gesture');
    this.lease={client:a.client,gesture:a.gesture,expiry:Date.now()+8000};
    return {ok:true};
  }
  release(a){
    if(this.lease?.client===a.client && this.lease?.gesture===a.gesture)this.lease=null;
    return {ok:true};
  }
  available(actor,client) {
    ensure(!this.busy || (actor==='human' && this.lease.client===client),'Human gesture in progress. Read the diagram again after release.');
    if(actor==='ai')ensure(this.access!=='paused','Agent editing is paused by the human.');
  }
  dispatch(action,actor,client=null,request=null,animation=null){
    this.checkRevision(action.revision);
    this.available(actor,client);
    if(actor==='human' && this.run)this.stop('Interrupted by a human edit');
    const next=copyJournal(this.s);
    J.dispatch(next,action,actor,this.compute);
    if(next.revision===this.revision)return {revision:this.revision,applied:false};
    const event=next.events.at(-1);
    if(animation)event.animation=clone(animation);
    this.persist(next);
    this.s=next;
    this.preview=null;
    if(actor==='human')this.lease=null;
    this.human.ids=this.human.ids.filter(k=>M.node(this.doc,k)||M.wire(this.doc,k));
    this.agent.ids=this.agent.ids.filter(k=>M.node(this.doc,k)||M.wire(this.doc,k));
    this.agent.destinations=[];
    if(actor==='human'){this.agent.ids=[];this.agent.cursor=null;this.agent.message='';}
    const {before,after,...info}=event;
    this.emit({type:'change',doc:this.doc,request,client,event:info,past:{length:next.past.length},future:{length:next.future.length},...this.roomInfo()});
    return {revision:this.revision,applied:true,event:info,verification:verification(this.doc,event)};
  }
  highlight(a) {
    this.checkRevision(a.revision);this.available('ai');
    const ids=this.select(a.ids??[]);
    ensure(a.cursor==null||point(a.cursor),'Invalid agent cursor');
    const destinations=a.destinations??[];
    ensure(Array.isArray(destinations)&&destinations.every(p=>point(p)&&M.node(this.doc,p.id)),'Invalid proposed destination');
    this.agent={active:true,ids,cursor:a.cursor??null,destinations:destinations.map(({x,y,id})=>({x,y,id})),message:cleanText(a.message)};
    this.signal();
    return {revision:this.revision,highlighted:ids};
  }
  propose(a) {
    this.checkRevision(a.revision);
    this.available('ai');
    ensure(!this.run,'Stop the active demonstration first');
    ensure(!this.preview,'A proposal is already awaiting human review.');
    ensure(['direct','preview',undefined].includes(a.mode),'Choose direct or preview');
    const action=normalizeAction(a.action,a.revision);
    ensure(!action.commands?.some(c=>c.type==='load'),'Only the human may replace the entire drawing');
    const message=cleanText(a.message);
    const target=action.type==='undo'?this.s.past.at(-1)?.before:action.type==='redo'?this.s.future.at(-1)?.after:null;
    const changesAssumptions=action.commands?.some(c=>c.type==='define_rule'||c.type==='set_structures') ||
      (target && (!M.same(target.theory,this.doc.theory)||!M.same(target.math.structure,this.doc.math.structure)));
    if(!changesAssumptions && a.mode==='direct' && this.access==='direct'){
      this.agent.message=message;
      return this.dispatch(action,'ai');
    }
    const draft=copyJournal(this.s);
    J.dispatch(draft,action,'ai',this.compute);
    ensure(draft.revision!==this.revision,'This would leave the drawing unchanged');
    const e=draft.events.at(-1);
    const definition=action.commands?.find(c=>c.type==='define_rule')?.rule;
    const label=definition?'New user axiom · '+definition.name:e.label;
    const reason=definition?'This adds an assumption to your theory. Check both sides of the equation before accepting.':e.reason;
    this.preview={id:M.id('proposal'),revision:this.revision,doc:draft.doc,label,kind:e.kind,reason,message,action,definition,proof:e.proof,axiom:e.axiom,changesAssumptions:!!changesAssumptions};
    this.signal();
    return {revision:this.revision,preview:this.preview.id,status:'awaiting human approval',kind:e.kind,label,report:plainReport(draft.doc),verification:verification(draft.doc,e),proof:e.proof};
  }
  decide(a) {
    this.checkRevision(a.revision);
    const p=this.preview;
    ensure(p && p.revision===this.revision && p.id===a.id,'Proposal expired');
    if(a.accept===true) {
      if(p.steps)return this.startSequence(p.steps,'ai');
      this.agent.message=p.message;
      return this.dispatch(p.action,'ai');
    }
    this.preview=null;
    this.agent={ids:[],cursor:null,destinations:[],message:'',active:this.agent.active};
    this.signal();return {revision:this.revision,rejected:true};
  }
  setAccess(a){
    ensure(['paused','review','direct'].includes(a.access),'Unknown permission mode');
    if(this.run)this.stop('Stopped after access changed');
    this.access=a.access;
    if(this.access==='paused'){
      this.preview=null;
      this.agent={ids:[],cursor:null,destinations:[],message:'',active:this.agent.active};
    }
    this.signal();return {access:this.access};
  }
  plan(a){
    this.checkRevision(a.revision);this.available('ai');
    ensure(!this.run,'Stop the current demonstration first');
    ensure(!this.preview,'A proposal is already awaiting human review.');
    ensure(['direct','preview',undefined].includes(a.mode),'Choose direct or preview');
    ensure(Array.isArray(a.steps) && a.steps.length>0 && a.steps.length<=40,'Provide 1–40 steps');
    const work=copyJournal(this.s);
    const usesAxiom=a.steps.some(step=>step.commands?.some(c=>c.type==='apply_rule'));
    const fingerprint=d=>JSON.stringify(Rules.derive(d).canonical);
    const prior=usesAxiom?new Set([fingerprint(work.doc)]):null;
    const steps=a.steps.map(raw=>{
      ensure(!!raw.rewrite!==!!raw.commands,'Choose either one rewrite or a command list per step.');
      const commands=raw.rewrite?[{type:'rewrite',id:raw.rewrite}]:raw.commands;
      const action=normalizeAction({type:'edit',commands},work.revision);
      ensure(!commands.some(c=>c.type==='load'),'Only the human may replace a drawing');
      ensure(!commands.some(c=>c.type==='set_structures'||Theory.isCustom(c)&&c.type!=='apply_rule'),'A demonstration cannot change the user theory.');
      const before=work.doc;
      const duration=raw.duration??(raw.rewrite?1100:500),pause=raw.pause??650;
      ensure(Number.isInteger(duration)&&duration>=100&&duration<=6000,'Duration must be 100–6000 ms');
      ensure(Number.isInteger(pause)&&pause>=0&&pause<=15000,'Pause must be 0–15000 ms');
      action.duration=duration;
      const rule=commands[0].type==='rewrite'?Rules.find(before).find(r=>r.id===commands[0].id):undefined;
      const found=commands[0].type==='apply_rule'?Rules.matches(before,commands[0].ruleId,commands[0].direction).find(m=>m.key===commands[0].match):null;
      const ids=raw.ids??rule?.ids??(found?[...found.ids,...found.wires]:null)??commands.map(c=>c.id).filter(k=>M.node(before,k)||M.wire(before,k));
      ensure(Array.isArray(ids)&&ids.every(k=>M.node(before,k)||M.wire(before,k)),'Unknown element to highlight');
      ensure(raw.cursor==null||point(raw.cursor),'Invalid cursor position');
      J.dispatch(work,action,'ai',this.compute);
      ensure(work.doc!==before,'A demonstration step must change the diagram');
      const event=work.events.at(-1);
      if(usesAxiom && !M.same(work.doc.math,before.math)){
        const key=fingerprint(work.doc);
        ensure(key,'A demonstration using user axioms must keep every step typed and ordered.');
        ensure(!prior.has(key),'This demonstration revisits a previous expression. Choose a single occurrence or a non-cyclic sequence.');
        prior.add(key);
      }
      const center=before.geometry.nodes[ids[0]];
      const cursor=raw.cursor??(center?{x:center.x+center.width/2+12,y:center.y-10}:null);
      const destinations=ids.flatMap(id=>{
        const b=before.geometry.nodes[id],v=work.doc.geometry.nodes[id];
        if(!b||!v||b.x===v.x&&b.y===v.y)return [];
        return [{id,x:v.x,y:v.y}];
      });
      return {action,ids,cursor,destinations,duration,pause,message:cleanText(raw.message)||event.reason||event.label,kind:event.kind,axiom:event.axiom,proof:event.proof};
    });
    if(a.mode==='direct' && this.access==='direct')return this.startSequence(steps,'ai');
    const label=`Demonstration · ${steps.length} step${steps.length>1?'s':''}`;
    this.preview={id:M.id('proposal'),revision:this.revision,doc:work.doc,label,
      message:cleanText(a.message)||steps.map(x=>x.message).join(' '),kind:steps.every(x=>x.kind===steps[0].kind)?steps[0].kind:'mixed',steps};
    this.signal();
    return {revision:this.revision,preview:this.preview.id,status:'awaiting human approval',label,steps:steps.map(x=>({kind:x.kind,message:x.message}))};
  }
  startSequence(steps,actor){
    this.available(actor);
    this.checkRevision(steps[0].action.revision);
    this.preview=null;
    const run=this.run={actor,steps,index:0};
    const advance=()=>{
      if(this.run!==run)return;
      if(run.index===steps.length){
        const note=this.agent.message;
        this.stop(note);return;
      }
      const step=steps[run.index++];
      const {ids,cursor,destinations,duration,pause,message}=step;
      this.agent={active:true,ids,cursor,destinations,message};this.signal();
      this.timer=setTimeout(()=>{
        if(this.run!==run)return;
        try{
          this.dispatch(step.action,actor,null,null,{duration,pause,ids,cursor,message});
          this.timer=setTimeout(advance,duration+pause);
        }catch(e){this.stop('Stopped · '+e.message);}
      },Math.max(220,Math.min(850,Math.round(duration*.55))));
    };
    advance();
    return {revision:this.revision,started:true,count:steps.length};
  }
  stop(message='Sequence stopped') {
    clearTimeout(this.timer);
    this.run=null;this.timer=null;
    this.agent.message=message;this.agent.ids=[];this.agent.cursor=null;this.agent.destinations=[];
    this.signal();return {revision:this.revision,stopped:true};
  }
  handle(a,role){
    ensure(a && typeof a.op==='string','Missing operation');
    if(role==='human'){
      switch(a.op){
        case 'state':return this.snapshot();
        case 'lock':return this.lock(a);
        case 'release':return this.release(a);
        case 'presence':
          this.checkRevision(a.revision);
          if(a.ids)this.human.ids=this.select(a.ids);
          if(point(a.cursor))this.human.cursor={x:a.cursor.x,y:a.cursor.y};
          if(point(a.viewport)&&Number.isFinite(a.viewport.z))this.human.viewport={x:a.viewport.x,y:a.viewport.y,z:a.viewport.z};
          return {revision:this.revision};
        case 'edit':
          ensure(validId(a.client)&&validId(a.request),'Invalid client or request');
          return this.dispatch(normalizeAction(a.action,a.revision,true),'human',a.client,a.request);
        case 'decision':return this.decide(a);
        case 'access':return this.setAccess(a);
        case 'stop':return this.stop();
        default:throw Error('Unsupported browser operation');
      }
    }
    ensure(role==='ai','Unknown actor');
    if(!this.agent.active){this.agent.active=true;this.signal();}
    const head={roomId:this.roomId,revision:this.revision,access:this.access,humanGesture:this.busy};
    switch(a.op){
      case 'get_verification':{
        if(a.revision!==undefined)this.checkRevision(a.revision);
        const proposal=this.preview;
        return {...head,...verification(this.doc,this.s.events.at(-1),true),selection:this.human.ids,
          proposal:proposal?{id:proposal.id,kind:proposal.kind,revision:proposal.revision,
            verification:verification(proposal.doc,proposal,true),proof:proposal.proof,
            steps:proposal.steps?.map(x=>({kind:x.kind,proof:x.proof}))}:null};
      }
      case 'get_proof':{
        this.checkRevision(a.revision);
        ensure(a.fromRevision===undefined||Number.isSafeInteger(a.fromRevision)&&a.fromRevision>=0&&a.fromRevision<this.revision,'Invalid starting revision.');
        const chain=Recording.chain(this.s.events,this.doc,a.fromRevision);
        ensure(chain.to===this.revision&&chain.audit.current&&!G.inspect(this.doc).issues.length,'This proof is not current.');
        return {...head,...chain};
      }
      case 'check_proof':{
        this.checkRevision(a.revision);
        const audit=Verify.against(a.proof,this.doc,a.step);
        const clear=!G.inspect(this.doc).issues.length;
        return {...head,audit,appliesToDrawing:!!audit.current&&clear,drawingClear:clear};
      }
      case 'get_diagram':return {...head,verification:verification(this.doc,this.s.events.at(-1)),format:this.doc.format,theory:Rules.derive(this.doc),userTheory:Theory.theory(this.doc),title:this.doc.title,math:this.doc.math,labels:this.doc.geometry.labels,report:plainReport(this.doc),selection:this.human.ids,
        ...(a.geometry?{geometry:this.doc.geometry,document:this.doc}:{}),preview:this.preview?.id??null,sequence:this.roomInfo().run};
      case 'get_selection':return {...head,...this.human,agent:this.agent};
      case 'get_geometry':return {...head,geometry:this.doc.geometry,ports:this.doc.math.nodes.flatMap(n=>M.ports(this.doc,n).map(p=>({...p,...G.port(this.doc,p.side,p.p)})))};
      case 'get_theory':return {...head,userTheory:Theory.theory(this.doc),comparison:'compare_diagrams uses the structural laws alone. compare_in_theory also checks current user axioms.',structure:this.doc.math.structure||Kernel.defaults,category:'Free strict '+Kernel.describe(Kernel.signature(Verify.signature(this.doc.math)))+' monoidal category',flow:'Top to bottom. Positive = left input over right. Negative on X,Y is inverse beta(Y,X).',objects:this.doc.math.objects,generators:this.doc.math.generators,labels:this.doc.geometry.labels};
      case 'get_history':return {...head,events:historySummary(this.s).slice(-Math.max(1,Math.min(180,Number(a.limit)||20)))};
      case 'animate_transformation':return this.plan(a);
      case 'stop_animation':this.checkRevision(a.revision);return this.stop();
      case 'find_rewrites':return {...head,rewrites:Rules.find(this.doc,this.select(a.ids||[])),expression:Rules.derive(this.doc)};
      case 'capture_rule_side':return {...head,side:Rules.capture(this.doc,this.select(a.ids??this.human.ids))};
      case 'find_rule_matches':return {...head,ruleId:a.ruleId,direction:a.direction,provenance:'user axiom',
        ...(a.adjoint?{adjoint:true}:{}),matches:Rules.matches(this.doc,a.ruleId,a.direction,this.select(a.ids??[]),a.adjoint)};
      case 'apply_rule':return this.propose({...a,action:{type:'edit',commands:[axiomCommand(a)]}});
      case 'define_rule':return this.propose({...a,mode:'preview',action:{type:'edit',commands:[{type:'define_rule',rule:a.rule}]}});
      case 'compare_in_theory':{
        this.checkRevision(a.revision);
        return {...head,...Rules.inTheory(comparable(a.source||this.doc),comparable(a.target),this.doc)};
      }
      case 'compare_diagrams':{
        if(a.revision!==undefined)this.checkRevision(a.revision);
        return {...head,...Rules.decide(comparable(a.source||this.doc),comparable(a.target)),scope:'free '+Kernel.describe(Kernel.signature(Verify.signature((a.source||this.doc).math)))+' theory'};
      }
      case 'apply_rewrite':return this.propose({...a,action:{type:'edit',commands:[{type:'rewrite',id:a.id,...(a.focus!==undefined?{focus:a.focus}:{})}]}});
      case 'highlight_elements':return this.highlight(a);
      case 'edit_diagram':
        ensure(!a.commands?.some(Theory.isCustom),'Use define_rule or apply_rule for user equations. Other theory changes are made by the human.');
        return this.propose({...a,action:{type:'edit',commands:a.commands}});
      case 'undo':case 'redo':return this.propose({...a,action:{type:a.op}});
      default:throw Error('Unknown tool');
    }
  }
}
module.exports={Room,plainReport,copyJournal};
