'use strict';
const {spawn}=require('node:child_process'),path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {startBrowser,delay,root,runDir}=require('./browser.cjs');
(async()=>{
  if(process.platform!=='win32')throw Error('This test exercises the Windows launcher.');
  fs.mkdirSync(runDir,{recursive:true});const folder=fs.mkdtempSync(path.join(runDir,'launcher-'));
  const env={...process.env,WEAVE_TEST_PROFILE:path.basename(folder)};
  if(process.argv.includes('--bundled')){
    const win=env.SystemRoot;
    for(const key of Object.keys(env))if(key.toLowerCase()==='path')delete env[key];
    env.Path=`${win}\\System32;${win};${win}\\System32\\WindowsPowerShell\\v1.0`;
  }
  const cp=spawn('cmd.exe',['/d','/s','/c','call "Launch Weave.cmd" --no-open --exit-on-stdin'],{
    cwd:root,windowsVerbatimArguments:true,windowsHide:true,env,stdio:['pipe','pipe','pipe']
  });
  const done=new Promise(r=>cp.once('exit',r));
  let output='',b;
  cp.stdout.on('data',buf=>{output+=buf;});cp.stderr.on('data',buf=>{output+=buf;});
  try{
    for(let i=0;i<150&&!output.includes('http://127.0.0.1:') && cp.exitCode===null;i++)await delay(100);
    const url=output.match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];
    assert.ok(url,output);
    b=await startBrowser(url,1366,768);
    await b.waitFor('live?.ready && report.status==="Well typed"');
    await b.screenshot('launched');
    await b.drag('[data-key="F"]',b.world(-166,-121));
    await b.waitFor('s.revision===1 && !live.pending');
    assert.equal(JSON.parse(fs.readFileSync(path.join(folder,'session.json'))).revision,1);
    assert.deepEqual(b.errors,[]);
    console.log('PASS Windows launcher → '+url+' → browser drag → saved revision 1');
    const config={command:process.execPath,args:[path.join(root,'mcp.cjs')]};
    const hand=require('node:child_process').spawnSync(config.command,config.args,{cwd:root,env,windowsHide:true,encoding:'utf8',timeout:15000,
      input:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25'}})+'\n'});
    assert.equal(hand.status,0,hand.stderr);
    assert.equal(JSON.parse(hand.stdout).result.serverInfo.name,'weave');
    console.log('PASS MCP configuration starts stdio without nonprotocol output');
    const demo=require('node:child_process').spawnSync('cmd.exe',['/d','/c','call',path.join(root,'Try MCP demo.cmd')],{cwd:root,env,windowsHide:true,encoding:'utf8',timeout:20000,input:'\n'});
    assert.equal(demo.status,0,demo.stdout+demo.stderr);
    await b.waitFor('live.proposal && !document.querySelector("#review").hidden');
    await b.click('#ai');await delay(220);await b.screenshot('demo-proposal');
    await b.click('#review [data-act=accept]');
    await b.waitFor('s.revision===2 && Motion.active');await delay(860);await b.screenshot('demo-move');
    await b.waitFor('!Motion.active && !live.run');
    assert.equal(await b.evaluate('s.events.at(-1).kind'),'verified');
    assert.equal(await b.evaluate('s.events.at(-1).actor'),'ai');
    assert.deepEqual(b.errors,[]);
    console.log('PASS Windows MCP rehearsal script → browser approval → verified slide');
    const live=await b.evaluate('s.doc');
    await b.openJSON(path.join(root,'examples','Six-projectors.weave-recording.json'));
    await b.waitFor('playing?.events.length===5 && !playing.running');
    await b.click('[data-act=playPause]');
    await b.waitFor('playing.running && !!document.querySelector(".axiomChange")');
    await b.waitFor('playing.index===5 && !playing.running',22000);
    assert.equal(await b.evaluate('doc().math.nodes.filter(n=>n.generator==="P").length'),1);
    assert.equal(await b.evaluate('doc().math.nodes.filter(n=>n.generator==="Q").length'),2);
    assert.deepEqual(await b.evaluate('playing.events.map(e=>e.kind)'),Array(5).fill('user axiom'));
    await b.key('Escape');await b.waitFor('!playing');
    assert.deepEqual(await b.evaluate('doc()'),live);
    assert.equal(JSON.parse(fs.readFileSync(path.join(folder,'session.json'))).revision,2);
    assert.deepEqual(b.errors,[]);
    console.log('PASS Windows launcher → drawing menu → Six projectors → Play → Esc → unchanged shared drawing');
  }finally{
    if(b)await b.close();
    cp.stdin.end('stop\n');
    const code=await Promise.race([done,delay(4000).then(()=>-1)]);
    assert.equal(code,0,output);
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
