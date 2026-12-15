'use strict';
// A fresh local headless browser. No WebDriver, login or browser extension required.
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),runDir=path.join(root,'.test-run');
const fileURL=pathToFileURL(path.join(root,'index.html')).href;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function startBrowser(url=fileURL,width=1440,height=900){
  const chrome=[process.env.WEAVE_BROWSER,
    ...[process.env.ProgramFiles,process.env['ProgramFiles(x86)']].filter(Boolean).flatMap(base=>[path.join(base,'Google','Chrome','Application','chrome.exe'),path.join(base,'Microsoft','Edge','Application','msedge.exe')]),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/chromium','/usr/bin/google-chrome'].find(f=>f && fs.existsSync(f));
  if(!chrome)throw Error('Set WEAVE_BROWSER to the path of Chrome or Edge');
  fs.mkdirSync(runDir,{recursive:true});
  const profile=fs.mkdtempSync(path.join(runDir,'testing-'));
  const cp=spawn(chrome,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check',
    '--disable-sync','--disable-background-mode','--disable-extensions','--disable-background-networking','--disable-component-update',
    '--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+profile,'about:blank'],
    {cwd:root,windowsHide:true,stdio:['ignore','ignore','pipe']});
  let logs='',ws,seq=0,sessionId,dead=false;
  const exited=new Promise(r=>cp.once('exit',()=>{dead=true;r();}));
  const errors=[],pending=new Map(),fileChoosers=[];
  const send=(method,params={},session=sessionId)=>new Promise((resolve,reject)=>{
    const id=++seq,t=setTimeout(()=>{pending.delete(id);reject(Error('Browser timeout '+method));},12000);
    pending.set(id,m=>{clearTimeout(t);m.error?reject(Error(method+': '+m.error.message)):resolve(m.result);});
    ws.send(JSON.stringify({id,method,params,sessionId:session??undefined}));
  });
  async function close(){
    if(ws?.readyState===1){try{await send('Browser.close',{},null);}catch{}ws.close();}
    if(!dead)await Promise.race([exited,delay(1200)]);
    if(!dead){cp.kill();await exited;}
    await delay(chrome.toLowerCase().includes('msedge')?1500:230);
    if(path.dirname(profile)===runDir && path.basename(profile).startsWith('testing-')){
      try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:4,retryDelay:150});}catch(e){console.warn(e.message);}
    }
  }
  async function evaluate(expression){
    const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
    return r.result.value;
  }
  async function waitFor(expression,ms=5000){
    const end=Date.now()+ms;
    do{try{if(await evaluate(expression))return;}catch{}await delay(30);}while(Date.now()<end);
    throw Error(`Timed out waiting for ${expression}. Errors: ${errors.join('\n')}`);
  }
  async function navigate(target){
    await send('Page.navigate',{url:target});
    await waitFor(`location.href===${JSON.stringify(target)} && document.readyState==='complete' && document.querySelector('#drawing') && typeof s!=='undefined'`);
    await delay(110);
  }
  async function screenshot(name){
    const r=await send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(path.join(runDir,name+'.png'),Buffer.from(r.data,'base64'));
  }
  async function resize(width,height){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await delay(55);
  }
  const mouse=(type,p,buttons=0,modifiers=0)=>send('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:type==='mouseMoved'&&!buttons?'none':'left',buttons,modifiers,clickCount:type==='mouseMoved'?0:1});
  const at=selector=>evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});if(!b)throw Error('Element missing');const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  const pos=p=>typeof p==='string'?at(p):p;
  const world=(x,y)=>evaluate(`(()=>{const r=board.getBoundingClientRect();return {x:r.x+view.x+view.z*${x},y:r.y+view.y+view.z*${y}}})()`);
  async function drag(start,end,mod=0,steps=8){
    const a=await pos(start),b=await pos(end);
    await mouse('mouseMoved',a,0,mod);await mouse('mousePressed',a,1,mod);
    for(let i=1;i<=steps;i++)await mouse('mouseMoved',{x:a.x+(b.x-a.x)*i/steps,y:a.y+(b.y-a.y)*i/steps},1,mod);
    await mouse('mouseReleased',b,0,mod);
  }
  const click=async(target,mod=0)=>{const p=await pos(target);await mouse('mouseMoved',p,0,mod);await mouse('mousePressed',p,1,mod);await mouse('mouseReleased',p,0,mod);};
  async function openJSON(file,selector){
    await send('Page.setInterceptFileChooserDialog',{enabled:true});
    if(!selector){
      await click('#document');
      await waitFor('!!document.querySelector("[data-act=open]")');
      await delay(160);
      selector='[data-act=open]';
    }
    await evaluate('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"nearest"})');
    await click(selector);
    for(let i=0;i<45&&!fileChoosers.length;i++)await delay(40);
    const picker=fileChoosers.shift();
    if(picker?.mode!=='selectSingle')throw Error('Expected a file picker from the drawing menu');
    await send('DOM.setFileInputFiles',{backendNodeId:picker.backendNodeId,files:[file]});
    await send('Page.setInterceptFileChooserDialog',{enabled:false});
  }
  const key=async(key,modifiers=0)=>{
    const windowsVirtualKeyCode=key.length===1?key.toUpperCase().charCodeAt(0):({Escape:27,Enter:13,Delete:46,Backspace:8})[key];
    for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key,modifiers,windowsVirtualKeyCode});
  };
  try{
    const endpoint=await new Promise((resolve,reject)=>{
      const signal=path.join(profile,'DevToolsActivePort');
      const poll=setInterval(()=>{
        if(!fs.existsSync(signal))return;
        try{
          const [port,route]=fs.readFileSync(signal,'utf8').trim().split(/\r?\n/);
          if(/^\d+$/.test(port)&&/^\/devtools\/browser\/[0-9a-f-]+$/i.test(route)){
            clearTimeout(timer);clearInterval(poll);resolve('ws://127.0.0.1:'+port+route);
          }
        }catch{}
      },80);
      const timer=setTimeout(()=>{clearInterval(poll);reject(Error('Could not start browser: '+logs.slice(-900)));},21000);
      cp.once('error',e=>{clearInterval(poll);clearTimeout(timer);reject(e);});
      cp.stderr.on('data',buf=>{logs+=buf;const u=logs.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/[^\s]+)/);if(u){clearInterval(poll);clearTimeout(timer);resolve(u[1]);}});
    });
    ws=new WebSocket(endpoint);
    await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;});
    ws.onmessage=e=>{
      const m=JSON.parse(e.data);
      if(m.id){pending.get(m.id)?.(m);pending.delete(m.id);}
      if(m.method==='Page.fileChooserOpened')fileChoosers.push(m.params);
      if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);
      if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errors.push(JSON.stringify(m.params.args));
    };
    const targetId=(await send('Target.getTargets')).targetInfos.find(t=>t.type==='page').targetId;
    sessionId=(await send('Target.attachToTarget',{targetId,flatten:true})).sessionId;
    await send('Page.enable');await send('Runtime.enable');await resize(width,height);
    await navigate(url);
    return {send,evaluate,errors,openJSON,waitFor,navigate,screenshot,resize,at,world,click,drag,key,mouse,close};
  }catch(e){await close();throw e;}
}
module.exports={startBrowser,delay,root,runDir,fileURL};
if(require.main===module)(async()=>{
  const b=await startBrowser(process.argv[2]||fileURL,+process.argv[3]||1440,+process.argv[4]||900);
  try{
    console.log(await b.evaluate('({url:location.href,status:report.status,title:document.title,svg:board.querySelectorAll("path").length,viewport:view})'));
    console.log(b.errors);await b.screenshot('first-look');
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
