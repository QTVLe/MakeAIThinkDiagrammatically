'use strict';
// Manual opt-in test only. The default test suite uses offline fixtures.
// Exercise the ordinary consent UI on a fresh sample. Only the browser
// clicks Apply. The installed Codex client cannot send a write request.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawn}=require('node:child_process');
const {root,runDir,delay}=require('./browser.cjs');
const {exercise}=require('./inbox.cjs');
const match=/http:\/\/127\.0\.0\.1:\d+\//;
(async()=>{
  const visual=process.argv.length===4&&process.argv[3]==='--with-image';
  if((process.argv.length!==3&&!visual)||process.argv[2]!=='--use-existing-account-once'){
    console.log('No client was started. --use-existing-account-once requests one live Codex recommendation about the built-in Naturality sample using the existing ChatGPT account and its allowance. Appending --with-image explicitly includes one PNG of the sample and its checked term.');return;
  }
  assert.equal(process.platform,'win32','Windows launcher required.');
  fs.mkdirSync(runDir,{recursive:true});
  const folder=fs.mkdtempSync(path.join(runDir,'codex-sample-'));
  const env={...process.env,WEAVE_TEST_PROFILE:path.basename(folder)};
  const cp=spawn('cmd.exe',['/d','/s','/c','call "Launch Weave.cmd" --no-open --exit-on-stdin'],{
    cwd:root,windowsVerbatimArguments:true,windowsHide:true,env,stdio:['pipe','pipe','pipe']
  });
  const done=new Promise((resolve,reject)=>{cp.once('exit',resolve);cp.once('error',reject);});
  let output='';
  cp.stdout.on('data',buf=>{output+=buf;});cp.stderr.on('data',()=>{});
  try{
    for(let i=0;i<150&&!match.test(output)&&cp.exitCode===null;i++)await delay(100);
    const url=output.match(match)?.[0];
    assert.ok(url,'The local launch did not start a room.');
    const access=path.join(folder,'access.json');
    assert.ok(fs.existsSync(access),'Expected a disposable sample room.');
    const port=JSON.parse(fs.readFileSync(access)).port;
    assert.equal(+new URL(url).port,port);
    assert.ok(!fs.existsSync(path.join(folder,'session.json')),'Unexpected existing state.');
    if(visual)await require('./vision.cjs').exerciseVisual(url,folder);
    else await exercise(url,folder);
    const s=JSON.parse(fs.readFileSync(path.join(folder,'session.json'),'utf8'));
    const event=s.events.find(e=>e.revision===(visual?2:1));
    const result=require('../verification').against(event.proof,event.after);
    assert.ok(result.valid&&result.current&&result.scope==='free');
    assert.equal(result.trace[0].law,'naturality');
    console.log('PASS Applied event independently rechecked as naturality.');
  }finally{
    cp.stdin.end('stop\n');
    const code=await Promise.race([done,delay(6000).then(()=>-1)]);
    assert.equal(code,0,'Test room failed to shut down.');
    assert.ok(!fs.existsSync(path.join(folder,'access.json')));
    assert.equal(fs.readdirSync(folder).some(x=>/^advice-.*\.json$/.test(x)),false);
    console.log('Closed test room and checked removal of its credentials.');
  }
})().catch(e=>{console.error(e.message.slice(0,480));process.exitCode=1;});
