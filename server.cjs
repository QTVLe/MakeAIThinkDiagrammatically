'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const M=require('./model.js'),J=require('./journal.js'),{Room}=require('./room.cjs');
const {Inbox}=require('./inbox.cjs');
const HOST='127.0.0.1',PORT=43127,MAX=8*1024*1024;
const token=()=>crypto.randomBytes(32).toString('hex');
const profile=process.env.WEAVE_TEST_PROFILE;
if(profile && !/^[A-Za-z0-9_-]{1,60}$/.test(profile))throw Error('Invalid local test directory');
const runtime=profile?path.join(__dirname,'.test-run',profile):path.join(__dirname,'.runtime');
function atomic(file,obj){
  const tmp=file+'.tmp';
  fs.writeFileSync(tmp,JSON.stringify(obj),{mode:0o600});fs.renameSync(tmp,file);
}
function readSession(file) {
  if(!fs.existsSync(file))return J.start(M.sample());
  const s=JSON.parse(fs.readFileSync(file,'utf8'));
  M.validate(s.doc);
  M.ensure(Number.isSafeInteger(s.revision)&&s.revision>=0,'Invalid saved revision');
  for(const e of [...s.past,...s.future,...s.events]){M.validate(e.before);M.validate(e.after);}
  return require('./recording.js').restore(s);
}
const assets=['index.html','style.css','sketchbook.css','sketchbook.js','assembly.js','theory.css','examples.js','theory-ui.js','equations.js','studio.js','lessons.js','timeline.js','editing.js','studio.css','weave.svg','model.js','kernel.js','verification.js','proof-ui.js','proof.css','night.css','duals.js','structures.js','structure-ui.js','pen.js','canvas-image.js','strands.js','strand-ui.js','geometry.js','cuts.js','block-law.js','compare.js','theory.js','rules.js','motion.js','recording.js','presentation.js','playback.js','journal.js','view.js','workspace.js','live.js','review.js','advice.js','inbox.js','advice-ui.js'];
const mime={html:'text/html',css:'text/css',svg:'image/svg+xml',js:'text/javascript'};
const keyEqual=(k,t)=>typeof k==='string'&&Buffer.byteLength(k)===Buffer.byteLength(t)&&crypto.timingSafeEqual(Buffer.from(k),Buffer.from(t));
function launch({port=PORT,folder=runtime,advisor}={}) {
  const filename=path.join(folder,'session.json'),credentials=path.join(folder,'access.json');
  fs.mkdirSync(folder,{recursive:true,mode:0o700});
  const human=token(),ai=token(),instance=M.id('local'),clients=new Set();
  let inbox,images;
  const room=new Room({initial:readSession(filename),persist:s=>atomic(filename,s),emit:packet=>{
    inbox?.refresh();
    const line=JSON.stringify({...packet,canvasClient:images?.tab||null})+'\n';
    for(const c of clients){
      if(c.writableLength>MAX)c.destroy();
      else c.write(line);
    }
  }});
  images=new (require('./canvas-link.cjs').CanvasLink)(room,clients);
  let base;
  inbox=new Inbox({room,folder,port:()=>server.address().port,advisor,images});
  const server=http.createServer(async(req,res)=>{
    const reply=(code,value,type='application/json')=>{
      res.writeHead(code,{'Content-Type':type+'; charset=utf-8'});
      res.end(type==='application/json'?JSON.stringify(value):value);
    };
    const reject=()=>reply(403,{error:'Local Weave requests only'});
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; form-action 'self'");
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    if('http://'+req.headers.host!==base || (req.headers.origin && req.headers.origin!==base))return reject();
    const p=req.url==='/'?'/index.html':req.url;
    if(req.method==='GET' && p==='/health')return reply(200,{name:'Weave',instance});
    if(req.method==='GET'&&assets.includes(p.slice(1))&&p.startsWith('/')){
      const f=path.join(__dirname,p.slice(1));
      if(!fs.existsSync(f))return reply(404,{error:'Asset unavailable'});
      return reply(200,fs.readFileSync(f),mime[p.split('.').at(-1)]);
    }
    if(req.method==='GET'&&p==='/session'&&req.headers['x-weave-app']==='canvas' &&
       req.headers['sec-fetch-site']==='same-origin')return reply(200,{key:human,instance});
    const key=req.headers['x-weave-key'];
    const role=keyEqual(key,ai)?'ai':keyEqual(key,human)&&req.headers['sec-fetch-site']==='same-origin'?'human':null;
    const advice=!!inbox.running?.key&&keyEqual(key,inbox.running.key);
    if(!role&&!advice)return reject();
    if(req.method==='GET'&&p==='/events'&&role==='human'){
      res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','Connection':'keep-alive'});
      const tab=req.headers['x-weave-view'];
      if(typeof tab==='string'&&/^tab_[a-zA-Z0-9_-]{1,60}$/.test(tab))res.weaveTab=tab;
      clients.add(res);
      res.write(JSON.stringify({type:'state',...room.snapshot()})+'\n');
      res.on('close',()=>{clients.delete(res);if(res.weaveTab)images.close(res.weaveTab);});return;
    }
    if(req.method!=='POST'||p!=='/command'||req.headers['content-type']?.split(';')[0]!=='application/json')return reject();
    if(role==='human'&&req.headers.origin!==base)return reject();
    try{
      const chunks=[];let size=0;
      for await(const buf of req){
        size+=buf.length;
        if(size>MAX)return reply(413,{error:'The command exceeds 8 MiB'});
        chunks.push(buf);
      }
      const a=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if(advice)return reply(200,await inbox.read(a));
      if(typeof a?.op==='string'&&a.op.startsWith('advice_')){
        if(role!=='human')return reject();
        return reply(200,inbox.handle(a));
      }
      if(a?.adviceId!==undefined){
        if(role!=='human')return reject();
        inbox.guardEdit(a);
      }
      if(a?.op==='share_canvas'||a?.op==='canvas_frame'){
        if(role!=='human')return reject();
        return reply(200,a.op==='share_canvas'?images.share(a):images.submit(a));
      }
      if(a?.op==='get_canvas'){
        if(role!=='ai')return reject();
        if(!room.agent.active){room.agent.active=true;room.signal();}
        return reply(200,await images.read(a));
      }
      const answer=room.handle(a,role);
      if(a.op==='presence'&&a.ids)inbox.refresh();
      return reply(200,answer);
    }catch(e){
      return reply(409,{error:e.message,revision:room.revision});
    }
  });
  server.requestTimeout=15000;server.headersTimeout=10000;
  const heartbeat=setInterval(()=>{inbox.refresh();for(const c of clients)c.write('\n');},12000);
  heartbeat.unref();
  return new Promise((resolve,reject)=>{
    server.once('error',e=>{clearInterval(heartbeat);reject(e);});
    server.listen({port,host:HOST,exclusive:true},()=>{
      base=`http://${HOST}:${server.address().port}`;
      try{atomic(credentials,{instance,port:server.address().port,key:ai});}
      catch(e){clearInterval(heartbeat);server.close();reject(e);return;}
      const close=()=>{
        clearInterval(heartbeat);clearTimeout(room.timer);images.close();
        for(const c of clients)c.end();
        try{if(JSON.parse(fs.readFileSync(credentials,'utf8')).instance===instance)fs.unlinkSync(credentials);}catch{}
        return Promise.all([inbox.close(),new Promise(r=>{server.close(r);server.closeAllConnections();})]);
      };
      resolve({base,server,room,close});
    });
  });
}
function openBrowser(url){
  if(process.platform==='win32')spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{detached:true,windowsHide:true,stdio:'ignore'}).unref();
}
if(require.main===module)(async()=>{
  const port=profile?Number(process.env.WEAVE_TEST_PORT||0):PORT,open=process.argv.includes('--open')&&!process.argv.includes('--no-open');
  try{
    const app=await launch({port});
    console.log(`Weave is running at ${app.base}/\nKeep this window open. Press Ctrl+C to stop.`);
    if(open)openBrowser(app.base+'/');
    const stop=()=>app.close().then(()=>process.exit(0));
    process.on('SIGINT',stop);process.on('SIGTERM',stop);
    if(profile && process.argv.includes('--exit-on-stdin'))process.stdin.once('data',stop);
  }catch(e){
    if(e.code==='EADDRINUSE'){
      const base=`http://${HOST}:${port}`;
      const check=await fetch(base+'/health',{redirect:'error',signal:AbortSignal.timeout(1500)}).then(r=>r.json()).catch(()=>null);
      const access=path.join(runtime,'access.json');
      if(check?.name==='Weave' && fs.existsSync(access) && JSON.parse(fs.readFileSync(access,'utf8')).instance===check.instance){
        console.log('Weave is already running at '+base+'/');if(open)openBrowser(base+'/');return;
      }
    }
    console.error('Unable to start the local workspace. '+e.message);
    process.exitCode=1;
  }
})();
module.exports={launch,PORT,runtime};
