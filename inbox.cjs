'use strict';
// A human can commission one read-only inspection. The child never receives a
// human session key. Its separate loopback credential expires with the request.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const {ensure}=require('./model.js'),Rules=require('./rules.js'),Advice=require('./advice.js');
const Codex=require('./codex-session.cjs');
const nonce=()=>crypto.randomBytes(16).toString('hex');
const sameIds=(a,b)=>Array.isArray(a)&&a.length===b.length&&new Set(a).size===a.length&&a.every(k=>b.includes(k));
const expired='Advice expired. The session, revision or selection changed. Ask again on the current drawing.';
function fields(a,extra){
  const allowed=['op','client','revision','id',...extra];
  ensure(Object.keys(a).every(k=>allowed.includes(k)),'Unexpected advice field.');
}

// CLI discovery and login checks spawn local commands. Keep these checks off
// the room's event loop so dragging, editing and cancellation remain available.
if(!isMainThread&&workerData?.weaveCheck){
  try{parentPort.postMessage({cfg:Codex.check(workerData.profile,workerData.slot,workerData.visual)});}
  catch(e){parentPort.postMessage({error:e.message});}
}
function discover(profile,slot,signal,visual){
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    const worker=new Worker(__filename,{workerData:{weaveCheck:true,profile,slot,visual}});
    const stop=()=>{worker.terminate();reject(signal.reason);};
    signal.addEventListener('abort',stop,{once:true});
    worker.once('message',msg=>msg.cfg?resolve(msg.cfg):reject(Error(msg.error)));
    worker.once('error',reject);
    worker.once('exit',()=>{
      signal.removeEventListener('abort',stop);
      reject(Error('Unable to check the installed client.'));
    });
  });
}
async function runCodex({folder,slot,signal,onReady,visual}){
  const profile=folder===path.join(__dirname,'.runtime')?null:folder;
  const cfg=await discover(profile,slot,signal,visual);
  signal.throwIfAborted();
  onReady(cfg.version);
  const work=path.join(__dirname,'.test-run');
  fs.mkdirSync(work,{recursive:true});
  const cwd=fs.mkdtempSync(path.join(work,'guest-'));
  try{
    return await Codex.ask(cfg,visual?Codex.visualRequest:Codex.request,cwd,()=>{},signal);
  }finally{
    try{fs.rmdirSync(cwd);}catch{} // Only our own empty scratch directory.
  }
}

class Inbox{
  constructor({room,folder,port,advisor=runCodex,images=null}){
    this.images=images;
    this.room=room;this.folder=folder;this.port=port;this.advisor=advisor;
    this.items=new Map();
    this.running=null;
  }
  current(job){
    const r=this.room;
    if(job.visual&&(this.images?.tab!==job.tab||r.access==='paused'))return false;
    return job.roomId===r.roomId&&job.revision===r.revision&&sameIds(job.selection,r.human.ids)&&!r.run&&!r.preview;
  }
  revoke(job){
    job.key=null;
    if(job.file){
      try{fs.unlinkSync(job.file);}catch{}
      job.file=null;
    }
  }
  invalidate(job){
    this.revoke(job);
    job.controller?.abort();
    job.note=null;
    job.state='expired';job.problem=expired;
  }
  refresh(){
    for(const [owner,job] of this.items){
      if(Date.now()>=job.expires){
        this.invalidate(job);
        this.items.delete(owner);
      }else if(job.state!=='expired'&&!this.current(job))this.invalidate(job);
    }
  }
  status(job){
    const {state,id,revision,reads,version,problem,note}=job;
    return {state,id,revision,visual:!!job.visual,canInclude:!!job.canInclude,reads:[...reads],version,problem,...(state==='ready'?{note}:{})};
  }
  owner(a){
    const job=this.items.get(a.client);
    ensure(job&&job.id===a.id,'This advice request is closed or belongs to another tab.');
    return job;
  }
  handle(a){
    this.refresh();
    ensure(typeof a.client==='string'&&/^tab_[a-f0-9]{13}$/.test(a.client),'Expected a browser tab.');
    const r=this.room;
    if(a.op==='advice_prepare'){
      fields(a,['selection','roomId']);
      ensure(!a.id&&a.roomId===r.roomId,'The session changed. Ask again.');
      r.checkRevision(a.revision);
      ensure(!r.busy&&!r.preview&&!r.run,'Finish the current edit or review first.');
      ensure(sameIds(a.selection,r.human.ids)&&a.selection.length<=1024,'Wait for your selection to sync and try again.');
      ensure(!this.running,'One request is already in progress. Finish or stop it first.');
      ensure(!this.items.has(a.client)||this.items.get(a.client).state!=='ready','Dismiss the previous advice first.');
      ensure(this.items.size<12||this.items.has(a.client),'There are too many outstanding requests. Close an earlier one.');
      const job={id:nonce(),roomId:r.roomId,revision:r.revision,selection:[...a.selection],
        state:'consent',tab:a.client,canInclude:this.images?.tab===a.client&&r.access!=='paused',expires:Date.now()+120000,reads:[]};
      this.items.set(a.client,job);
      return this.status(job);
    }
    fields(a,a.op==='advice_start'?['consent']:[]);
    const job=this.owner(a);
    if(a.op==='advice_status')return this.status(job);
    if(a.op==='advice_dismiss'){
      this.invalidate(job);this.items.delete(a.client);
      return {dismissed:true};
    }
    const visual=a.consent==='ask-once-with-canvas';
    ensure(a.op==='advice_start'&&(a.consent==='ask-once'||visual),'Confirm this request in the canvas first.');
    if(visual)ensure(job.canInclude&&this.images?.tab===a.client&&r.access!=='paused','Enable diagram images in this tab before asking.');
    ensure(job.state==='consent'&&this.current(job),job.problem||'This confirmation has already been used.');
    r.checkRevision(a.revision);
    ensure(!this.running&&!r.busy,'Finish the current request or edit first.');
    job.visual=visual;
    job.state='checking';job.expires=Date.now()+300000;
    job.controller=new AbortController();
    this.running=job;
    job.finished=this.run(job);
    return this.status(job);
  }
  async run(job){
    const slot=nonce(),signal=job.controller.signal;
    try{
      const key=crypto.randomBytes(32).toString('hex');
      const file=path.join(this.folder,'advice-'+slot+'.json');
      fs.writeFileSync(file,JSON.stringify({port:this.port(),key}),{flag:'wx',mode:0o600});
      job.key=key;job.file=file;
      const onReady=version=>{
        signal.throwIfAborted();
        ensure(this.current(job),expired);
        job.state='asking';job.version=version;
      };
      const {note,seen}=await this.advisor({folder:this.folder,slot,signal,onReady,visual:job.visual});
      signal.throwIfAborted();
      ensure(this.current(job),expired);
      ensure(Codex.reads(job.visual).every(tool=>job.reads.includes(tool)&&seen.some(a=>a.tool===tool&&a.status==='completed'&&!a.error)),
        'Weave could not confirm the approved inspection. No recommendation was accepted.');
      Advice.check(note,job.roomId,job.revision,job.selection);
      Advice.find(note,this.room.doc,Rules);
      job.note=note;job.state='ready';
    }catch(e){
      if(!signal.aborted){
        job.state='failed';
        // Only surface safe guidance. Do not send CLI output, paths or account details to browsers.
        const msg=String(e.message);
        job.problem=/existing ChatGPT login|API key or endpoint/.test(msg)?'An existing ChatGPT sign-in with no API override is required. No request was made.':
          /No installed Codex/.test(msg)?'The installed Codex CLI was not found. No request was made.':
          /timed out/.test(msg)?'Codex timed out. No recommendation was saved.':
          /different session|selection has changed|expired/.test(msg)?expired:
          /cannot reproduce|recommendation|inspection|three reads/.test(msg)?'Weave could not verify a recommendation for this selection.':
          'The local Codex request could not finish. See the connection check in MCP.md.';
      }
    }finally{
      this.revoke(job);job.expires=Date.now()+900000;
      if(this.running===job)this.running=null;
    }
  }
  async read(a){
    this.refresh();
    const job=this.running,r=this.room;
    ensure(job?.key&&job.state==='asking'&&this.current(job),expired);
    ensure(!r.busy,'A human is moving the drawing. Please wait.');
    ensure(Codex.reads(job.visual).includes(a.op),job.visual?'Only the approved inspection tools are available.':'This advice credential allows only three reads.');
    if(a.op==='get_verification'||a.op==='get_canvas'){
      const image=a.op==='get_canvas';
      const fields=image?['op','revision','framing']:['op','revision'];
      ensure(Object.keys(a).every(k=>fields.includes(k)),'Unsupported inspection argument.');
      ensure(a.revision===job.revision,'Use the exact approved revision.');
      if(image){
        ensure(a.framing===undefined||a.framing==='fit','Only the fitted diagram was approved.');
        ensure(!job.sentImage,'A request can receive one image only.');
        job.sentImage=true;
      }
      const result=image?await this.images.read({revision:job.revision,framing:'fit'}):r.handle(a,'ai');
      ensure(this.running===job&&job.key&&job.state==='asking'&&this.current(job)&&!r.busy,expired);
      if(!job.reads.includes(a.op))job.reads.push(a.op);
      return result;
    }
    const args=a.op==='get_diagram'?['geometry']:a.op==='find_rewrites'?['ids']:[];
    ensure(Object.keys(a).every(k=>k==='op'||args.includes(k)),'Unsupported inspection argument.');
    ensure(!a.geometry,'Advice does not include wire geometry.');
    if(a.op==='find_rewrites')ensure(a.ids===undefined||sameIds(a.ids,job.selection),'Inspect the exact approved selection.');
    const result=r.handle(a.op==='find_rewrites'?{op:a.op,ids:job.selection}:{op:a.op},'ai');
    if(!job.reads.includes(a.op))job.reads.push(a.op);
    if(a.op==='get_selection'){
      const {roomId,revision,ids,humanGesture}=result;
      return {roomId,revision,ids,humanGesture};
    }
    return result;
  }
  guardEdit(a){
    // This is still a regular human edit, submitted via Apply move. A second
    // check here also covers another tab changing selection during review.
    this.refresh();
    const job=this.owner({client:a.client,id:a.adviceId});
    const cmds=a.action?.commands;
    ensure(a.op==='edit'&&job.state==='ready'&&job.note?.rewrite&&this.current(job)&&!this.room.busy,expired);
    ensure(a.revision===job.revision&&a.action.type==='edit'&&Array.isArray(cmds)&&cmds.length===1&&
      cmds[0]?.type==='rewrite'&&cmds[0].id===job.note.rewrite,'The edit differs from the reviewed move.');
    Advice.find(job.note,this.room.doc,Rules);
  }
  async close(){
    for(const job of this.items.values())this.invalidate(job);
    this.items.clear();
    await this.running?.finished;
  }
}
module.exports={Inbox};
