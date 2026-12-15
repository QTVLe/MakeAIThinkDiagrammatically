'use strict';
// Opt-in, one tab, one revision, one in-memory PNG. No desktop capture and
// no browser-supplied mathematics. The server supplies all structured data.
const crypto=require('node:crypto');
const {ensure,same}=require('./model.js'),V=require('./verification.js'),G=require('./geometry.js');
class CanvasLink {
  constructor(room,clients){
    this.room=room;this.clients=clients;this.tab=null;this.pending=null;
  }
  close(tab){
    if(tab&&tab!==this.tab)return;
    this.tab=null;this.pending?.finish(Error('The sharing tab closed or revoked access.'));
  }
  share(a){
    this.room.checkRevision(a.revision);
    ensure(typeof a.enabled==='boolean'&&typeof a.client==='string'&&[...this.clients].some(c=>c.weaveTab===a.client),'Open this board in a connected tab first.');
    this.close();
    if(a.enabled)this.tab=a.client;
    this.room.signal();return {enabled:!!this.tab};
  }
  scope(a){
    const r=this.room;
    r.checkRevision(a.revision);
    ensure(this.tab,'Canvas images are off. The human can enable them in AI → Share diagram images. Use get_diagram and get_verification for structured data.');
    ensure(!r.busy&&!r.run,'A gesture or demonstration is in progress. Wait for the committed revision.');
    ensure(r.access!=='paused','Image requests are paused.');
    if(a.proposal!==undefined)ensure(typeof a.proposal==='string'&&r.preview?.id===a.proposal,'The requested proposal is no longer pending.');
    return a.proposal?r.preview.doc:r.doc;
  }
  async read(a){
    const doc=this.scope(a),r=this.room,framing=a.framing??'fit';
    ensure(['fit','viewport'].includes(framing),'Choose fit or viewport.');
    const target=[...this.clients].find(c=>c.weaveTab===this.tab);
    ensure(target&&!target.destroyed,'The sharing tab is disconnected.');
    ensure(!this.pending,'Wait for the previous image request.');
    const request=crypto.randomBytes(16).toString('hex');
    const selection=r.human.ids.slice(),highlights=r.agent.ids.slice();
    const data=await new Promise((resolve,reject)=>{
      const finish=(error,value)=>{
        if(this.pending?.request!==request)return;
        clearTimeout(timer);this.pending=null;error?reject(error):resolve(value);
      };
      const timer=setTimeout(()=>finish(Error('The sharing tab did not respond. Open the live canvas and try again.')),4600);
      this.pending={request,finish};
      const packet={type:'canvas-request',request,revision:r.revision,proposal:a.proposal,framing,selection,highlights};
      try{target.write(JSON.stringify(packet)+'\n');}catch(e){finish(e);}
    });
    ensure(doc===this.scope(a),'The drawing changed during rendering.');
    ensure(same(r.human.ids,selection)&&same(r.agent.ids,highlights),'The selection changed during rendering.');
    const report=G.inspect(doc),verification=V.inspect(doc);
    return {roomId:r.roomId,revision:r.revision,proposal:a.proposal??null,framing,
      source:'Weave diagram layer only',selection,highlights,verification,
      drawing:{status:report.status,issues:report.issues},...data};
  }
  submit(a){
    const item=this.pending;
    ensure(item&&this.tab&&a.client===this.tab&&item.request===a.request,'No matching canvas request.');
    try{
      this.room.checkRevision(a.revision);
      ensure(!a.declined,'The sharing tab is busy or unable to render this revision.');
      const {png,width,height,frame}=a;
      ensure(typeof png==='string'&&png.length<4000000&&/^[0-9A-Za-z+/]+=*$/.test(png),'Invalid or oversized frame.');
      const raw=Buffer.from(png,'base64');
      ensure(raw.length>40&&raw.readBigUInt64BE(0)===0x89504e470d0a1a0an&&raw.readUInt32BE(12)===0x49484452&&
        raw.readUInt32BE(16)===width&&raw.readUInt32BE(20)===height&&width&&height&&width<=1600&&height<=1600,'Expected a bounded PNG.');
      ensure(frame&&['x','y','width','height'].every(k=>Number.isFinite(frame[k]))&&frame.width>0&&frame.height>0,'Invalid diagram viewport.');
      item.finish(null,{width,height,frame:{x:frame.x,y:frame.y,width:frame.width,height:frame.height},png});
      return {ok:true};
    }catch(e){item.finish(e);throw e;}
  }
}
module.exports={CanvasLink};
