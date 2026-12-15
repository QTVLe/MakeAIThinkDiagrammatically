'use strict';
// Exercise the exact archive through a temporary, static loopback origin.
// The server is gone before the second open. No browser profile is reused.
const {archive,manifest,name,page}=require('./tablet.cjs');
const {ps,clearStage}=require('./windows.cjs');
const {startBrowser,delay,runDir}=require('../tests/browser.cjs');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const assert=require('node:assert/strict');
const allowed=['index.html','weave-worker.js','weave.webmanifest',...manifest.icons.map(i=>i.src)].sort();
const shut=async server=>{
  if(server.listening)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
};
async function trial(dir,corrupt=false){
  const seen=[];
  const server=http.createServer((req,res)=>{
    const key=req.url.slice(7);
    if(req.method!=='GET'||!req.url.startsWith('/board/')||!allowed.includes(key)){
      res.writeHead(404);res.end();return;
    }
    seen.push(key);
    res.setHeader('Content-Type',key.endsWith('js')?'text/javascript':key.endsWith('html')?'text/html; charset=utf-8':
      key.endsWith('png')?'image/png':'application/manifest+json');
    res.setHeader('Cache-Control','no-store');
    res.end(corrupt&&key==='icon-512.png'?Buffer.from('wrong bytes'):fs.readFileSync(path.join(dir,key)));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port+'/board/index.html';
  let b=null;
  try{
    b=await startBrowser(url,834,1194);
    const {click,waitFor,evaluate:ev,world,key,send,screenshot}=b;
    const tap=async sel=>{await ev('document.querySelector('+JSON.stringify(sel)+').scrollIntoView({block:"nearest"})');await click(sel);};
    const ready='document.documentElement.dataset.tablet==="ready"';
    if(corrupt){
      await waitFor('document.documentElement.dataset.tablet==="check"',14000);
      assert.equal(await ev('navigator.serviceWorker.controller'),null);
      assert.equal((await ev('caches.keys()')).length,0);
      console.log('PASS Altered static asset prevented cache setup and no offline claim appeared.');return;
    }
    await waitFor(ready,18000);
    assert.deepEqual(await ev('({live,standalone})'),{live:null,standalone:true});
    assert.equal(await ev('document.querySelector("link[rel=manifest]").href'),new URL('weave.webmanifest',url).href);
    assert.deepEqual([...new Set(seen)].sort(),allowed);
    assert.deepEqual(await ev('(async()=>{const keys=await caches.keys();const c=await caches.open(keys[0]);return (await c.keys()).map(r=>r.url.split("/").pop()).sort();})()'),allowed.filter(x=>x!=='weave-worker.js'));
    await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
    await click('#document');await waitFor('dialog.open');await delay(155);
    await tap('dialog [data-act=tabletGuide]');await waitFor('!!$("#tabletStatus")');
    assert.match(await ev('dialog.innerText'),/Offline ready/);
    await screenshot('tablet-guide');await key('Escape');
    await click('[data-act=moves]');await waitFor('!!$("[data-act=rewrite]")');await delay(220);
    await tap('[data-act=rewrite]');await waitFor('s.revision===1&&!Motion.active');await delay(160);
    const checked=await ev('s.events.at(-1).proof');
    assert.equal(checked.format,'weave-proof/1');
    await shut(server);
    await send('Network.enable');
    await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    async function reopen(){
      await send('Page.navigate',{url:'about:blank'});await waitFor("location.href==='about:blank'");
      await b.navigate(url);await waitFor(ready);assert.equal(await ev('navigator.onLine'),false);
    }
    await reopen();
    assert.equal(await ev('s.revision'),1);assert.deepEqual(await ev('s.events.at(-1).proof'),checked);
    await key('k');await waitFor('!!$("#exportCertificate")');await key('Escape');
    await click('#document');await delay(180);await tap('dialog [data-act=new]');await delay(170);
    await click('[data-act=ink]');await waitFor('tool==="ink"');
    const pen=async(type,p,buttons)=>send('Input.dispatchMouseEvent',{type,...p,button:'left',buttons,pointerType:'pen',force:buttons?.62:0,clickCount:1});
    for(let i=0;i<=24;i++){
      const a=Math.PI*i/24;
      const p=await world(-96*Math.cos(a),-103+220*Math.sin(a));
      await pen(i?'mouseMoved':'mousePressed',p,1);
      if(i===24)await pen('mouseReleased',p,0);
    }
    await waitFor('s.revision===3');
    const d=await ev('s.doc');
    assert.equal(d.math.objects.at(-1).dual.power,1);
    assert.equal(await ev('Verification.inspect(s.doc).valid'),true);
    assert.equal(await ev('report.open.length'),0);
    await screenshot('tablet-offline-drawing');
    await b.resize(1194,834);await reopen();
    assert.deepEqual(await ev('s.doc'),d);
    assert.equal(await ev('document.body.scrollWidth<=innerWidth'),true);
    const downloads=path.join(dir,'downloads');fs.mkdirSync(downloads);
    await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads},null);
    await click('#share');await waitFor('dialog.open&&!!$("#withDrawing")');await delay(210);
    await tap('#withDrawing');await delay(620);
    const copy=fs.readdirSync(downloads).find(n=>n.endsWith('.html'));
    assert.ok(copy);
    const html=fs.readFileSync(path.join(downloads,copy),'utf8');
    assert.doesNotMatch(html,/weave-worker\.js|weave\.webmanifest|worker-src 'self'/);
    assert.match(html,/connect-src 'none'/);
    assert.deepEqual(b.errors,[]);
    console.log('PASS Tablet ZIP installed on private loopback. Server stopped, networking disabled, proof and new stylus bend survived two offline launches.');
    console.log('PASS Shared copy leaves out the install helper and worker. Browser and synthetic inputs only.');
  }catch(e){
    if(b){
      await b.screenshot('tablet-failure').catch(()=>{});
      console.error('Requests',seen,'errors',b.errors.slice(-2),await b.evaluate('({state:document.documentElement.dataset.tablet,rev:s?.revision,notice:$("#message")?.textContent,dialog:dialog.open&&dialog.innerText.slice(0,120)})').catch(()=>null));
    }
    throw e;
  }finally{if(b)await b.close();await shut(server);}
}
(async()=>{
  fs.mkdirSync(runDir,{recursive:true});
  const temp=fs.mkdtempSync(path.join(runDir,'tablet-test-')),dir=path.join(temp,name);
  try{
    ps(`Add-Type -AssemblyName System.IO.Compression.FileSystem
      [IO.Compression.ZipFile]::ExtractToDirectory($env:WEAVE_INPUT,$env:WEAVE_DIR)`,{WEAVE_INPUT:archive,WEAVE_DIR:temp});
    assert.deepEqual(fs.readdirSync(temp).sort(),['Start here.txt',name]);
    assert.deepEqual(fs.readdirSync(dir).sort(),allowed);
    assert.equal(fs.readFileSync(path.join(dir,'index.html'),'utf8')===page(),true,'Rebuild the tablet edition first.');
    await trial(dir);await trial(dir,true);
  }finally{clearStage(temp,'tablet-test-');}
})().catch(e=>{console.error(e);process.exitCode=1;});
