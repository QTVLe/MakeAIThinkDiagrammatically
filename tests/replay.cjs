'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {startBrowser,delay,runDir}=require('./browser.cjs');
const {launch}=require('../server.cjs'),{client}=require('./collaboration.cjs');
const Recording=require('../recording.js');
async function run(){
  fs.mkdirSync(runDir,{recursive:true});
  const folder=fs.mkdtempSync(path.join(runDir,'replay-')),downloads=fs.mkdtempSync(path.join(runDir,'media-'));
  const app=await launch({port:0,folder}),cli=client(path.basename(folder));
  const b=await startBrowser(app.base+'/',1376,856);
  const {waitFor,click,drag,world,key,screenshot,evaluate:ev}=b;
  const getFile=async ext=>{
    for(let i=0;i<60;i++){
      const file=fs.readdirSync(downloads).find(f=>f.endsWith(ext));
      if(file)return path.join(downloads,file);
      await delay(50);
    }
    throw Error('Missing download '+ext);
  };
  try{
    await b.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
    await cli.init();await waitFor('live?.ready');
    await click('[data-act=moves]');await click('[data-act=rewrite]');await waitFor('s.revision===1 && !Motion.active');
    await click('[data-act=closeDrawer]');await delay(100);
    await drag(world(124,127),world(170,127));await waitFor('s.revision===2');
    await cli.call('edit_diagram',{revision:2,mode:'preview',commands:[{type:'flip',id:'beta'}]});
    await waitFor('live.proposal');await click('#review [data-act=accept]');await waitFor('s.revision===3 && !Motion.active');
    const before=await ev('s.doc');
    await click('#history');await delay(200);await screenshot('history');await click('[data-act=recording]');
    const log=await getFile('.weave-recording.json');
    const file=JSON.parse(fs.readFileSync(log,'utf8')),decoded=Recording.unpack(file);
    assert.deepEqual(decoded.map(e=>e.kind),['verified','geometry','construction']);
    assert.deepEqual(decoded.map(e=>e.actor),['human','human','ai']);
    assert.deepEqual(decoded.at(-1).after,before);
    const altered=structuredClone(file);
    altered.steps[0].after.geometry.nodes.F.x+=12;
    assert.equal(Recording.unpack(altered)[0].kind,'exploratory');
    console.log('PASS Exported and independently validated typed steps, including rejection of a modified proof claim');
    await click('[data-act=replay]');await waitFor('playing?.running && Motion.active');
    await click('[data-act=playPause]');await waitFor('!playing.running && !Motion.active');
    await click('[data-act=forward]');assert.deepEqual(await ev('preview'),decoded[0].after);
    await click('#speed');
    for(const [key,code]of [['End',35],['Enter',13]])for(const type of ['keyDown','keyUp'])await b.send('Input.dispatchKeyEvent',{type,key,windowsVirtualKeyCode:code});
    assert.equal(await ev('playing.speed'),4);await screenshot('replay');
    await click('[data-act=playPause]');await waitFor('!playing.running && playing.index===3');
    assert.deepEqual(await ev('preview'),before);
    assert.equal(app.room.revision,3);assert.deepEqual(app.room.doc,before);
    await click('[data-act=exportSvg]');
    const svg=fs.readFileSync(await getFile('.svg'),'utf8');
    assert.ok(svg.includes('stroke-width="5.5"'));assert.ok(svg.includes('viewBox'));assert.ok(!svg.includes('class="hit"'));
    assert.equal(await ev(`new DOMParser().parseFromString(${JSON.stringify(svg)},"image/svg+xml").querySelectorAll("parsererror").length`),0);
    console.log('PASS Pause, seek, speed, replay, read-only state and valid SVG export');
    await click('[data-act=exitPlayback]');await waitFor('!playing && !preview');
    await click('#document');await click('[data-act=new]');await waitFor('s.revision===4');
    const root=await b.send('DOM.getDocument');
    const input=await b.send('DOM.querySelector',{nodeId:root.root.nodeId,selector:'#file'});
    await b.send('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[log]});
    await waitFor('playing?.events.length===3');
    await click('[data-act=seek][data-index="3"]');
    assert.deepEqual(await ev('doc()'),before);
    await key('Escape');await waitFor('!playing && !preview');
    assert.equal(await ev('s.doc.math.nodes.length'),0);
    assert.equal(app.room.revision,4);assert.deepEqual(b.errors,[]);
    console.log('PASS Imported recording replays independently, Escape restores the newer live board');
  }catch(e){
    console.error(e.message.slice(0,700),e.stack?.split('\n').slice(-3),b.errors);
    console.error(await ev('({rev:s.revision,drawer,idx:playing?.index,speed:playing?.speed,active:Motion.active,msg:document.querySelector("#message").textContent})'));
    await screenshot('replay-failure');process.exitCode=1;
  }finally{cli.close();await b.close();await app.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
