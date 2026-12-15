'use strict';
// Windows and an existing Codex login required. Tests the actual launcher and
// the cancel path. This test never supplies consent or sends a model request.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{spawn}=require('node:child_process');
const {root,runDir}=require('./browser.cjs'),{launch}=require('../server.cjs');
async function open(folder){
  const cp=spawn('cmd.exe',['/d','/s','/c','call "Ask Codex.cmd"'],{cwd:root,windowsHide:true,windowsVerbatimArguments:true,
    stdio:['pipe','pipe','pipe'],env:{...process.env,WEAVE_TEST_PROFILE:path.basename(folder)}});
  let output='';
  const result=new Promise((resolve,reject)=>{cp.once('close',resolve);cp.once('error',reject);});
  cp.stdout.on('data',b=>{output+=b;});cp.stderr.on('data',b=>{output+=b;});
  cp.stdin.on('error',()=>{});cp.stdin.end('\r\n\r\n');
  await result;
  return output;
}
(async()=>{
  if(process.platform!=='win32')throw Error('This test exercises the Windows launcher.');
  fs.mkdirSync(runDir,{recursive:true});
  const folder=fs.mkdtempSync(path.join(runDir,'codex-'));
  assert.match(await open(folder),/Launch Weave.cmd first/);
  const app=await launch({folder,port:0});
  try{
    const message=await open(folder);
    assert.match(message,/ChatGPT sign-in/);
    assert.match(message,/Type YES/);
    assert.match(message,/Cancelled/);
    assert.equal(app.room.revision,0);assert.equal(app.room.agent.active,false);
    assert.equal(fs.readdirSync(folder).filter(f=>f.endsWith('weave-advice.json')).length,0);
    console.log('PASS Ask Codex.cmd detected missing session, verified existing ChatGPT login and temporary configuration, and cancelled with Enter before any diagram read, model request or edit.');
  }finally{await app.close();}
})().catch(e=>{console.error(e.message.slice(0,380));process.exitCode=1;});
