'use strict';
// Browser, standalone verifier and stdio MCP should see precisely the same
// evidence, including the exact equation revision that permits it.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process'),C=require('../recording');
const {startBrowser,delay,runDir,root}=require('./browser.cjs');
const {launch}=require('../server.cjs'),{client}=require('./collaboration.cjs');
(async()=>{
  fs.mkdirSync(runDir,{recursive:true});
  const dir=fs.mkdtempSync(path.join(runDir,'room-')),app=await launch({port:0,folder:dir});
  const b=await startBrowser(app.base+'/',1270,885),cli=client(path.basename(dir));
  const {click,waitFor,evaluate:ev,key,screenshot}=b;
  const tap=async sel=>{
    await ev('document.querySelector('+JSON.stringify(sel)+').scrollIntoView({block:"center"})');await click(sel);
  };
  const sample=n=>JSON.parse(fs.readFileSync(path.join(root,'examples',n+'.json'),'utf8'));
  const {before,after}=C.unpack(sample('Recorded-idempotence.weave-recording'))[0];
  const current=structuredClone(after);
  current.theory=sample('Changed-idempotence.weave').theory;
  const file=(name,content)=>{const p=path.join(dir,name+'.json');fs.writeFileSync(p,JSON.stringify(content));return p;};
  const load=async(f,n)=>{await b.openJSON(f);await waitFor('s.revision==='+n+'&&!live.pending&&!Motion.active');};
  const check=async()=>{
    await key('r');await waitFor('dialog.open&&!!$("#checkPresentation")');
    assert.equal(await ev("$('.compareResult').innerText"),'Disproved');
    await tap('#checkPresentation');await waitFor('!!$("#exportCertificate")');
  };
  try{
    await waitFor('live?.ready');
    const tools=await cli.init();assert.equal(tools.find(x=>x.name==='compare_in_theory').annotations.readOnlyHint,true);
    const first=file('left',before),second=file('right',after),third=file('revised',current);
    await load(first,1);await key('r');await load(second,2);await check();
    assert.match(await ev('dialog.innerText'),/Checked under assumptions/);
    const one=await cli.call('compare_in_theory',{source:before,target:after,revision:2});
    assert.equal(one.scope,'conditional');assert.equal(one.status,'equal');
    await key('Escape');
    const free=await cli.call('compare_diagrams',{source:before,target:after,revision:2});
    const checked=await cli.call('check_proof',{proof:free.proof,revision:2});
    assert.ok(checked.audit.valid&&checked.audit.atEnd&&checked.audit.freeOnly&&!checked.appliesToDrawing);
    const freeFile=file('free',free.proof);
    await b.openJSON(freeFile);await waitFor('dialog.open&&!!$("#proofRelation")');
    assert.match(await ev('$("#proofRelation").innerText'),/only the free theory/);
    const offline=spawnSync(process.execPath,['verify.cjs',freeFile,'--against',second],{cwd:root,encoding:'utf8',windowsHide:true});
    assert.equal(offline.status,2);assert.equal(JSON.parse(offline.stdout).freeOnly,true);
    await key('Escape');await load(third,3);
    await assert.rejects(()=>cli.call('compare_in_theory',{source:before,target:after,revision:2}),/Stale/);
    assert.equal((await cli.call('check_proof',{proof:one.proof,revision:3})).appliesToDrawing,false);
    await check();await delay(140);
    const content=await ev('dialog.innerText');
    assert.match(content,/Counterexample under recorded equations/);
    assert.match(content,/modulo 3 · 1 ≠ 2/);assert.match(content,/p \[P\] = 2 \(−1\)/);
    assert.match(content,/idempotent · 2 = 2/);
    const model=await cli.call('compare_in_theory',{source:before,target:current,revision:3});
    assert.equal(model.status,'disproved');assert.equal(model.scope,'presentation');
    assert.equal((await cli.call('check_proof',{proof:model.proof,revision:3})).appliesToDrawing,true);
    await screenshot('model-f3');
    const downloads=path.join(dir,'proof');fs.mkdirSync(downloads);
    await b.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads},null);
    await tap('#exportCertificate');await delay(550);await key('Escape');
    const saved=path.join(downloads,fs.readdirSync(downloads).find(x=>x.endsWith('.weave-proof.json')));
    assert.deepEqual(JSON.parse(fs.readFileSync(saved,'utf8')),model.proof);
    for(const [board,status] of [[third,0],[second,2]]){
      const result=spawnSync(process.execPath,['verify.cjs',saved,'--against',board],{cwd:root,encoding:'utf8',windowsHide:true});
      assert.equal(result.status,status);assert.equal(JSON.parse(result.stdout).valid,true);
    }
    await b.openJSON(saved);await waitFor('dialog.open&&!!$(".modelEvidence")');await key('Escape');
    const fake=structuredClone(model.proof);fake.values[0].value=1;
    await b.openJSON(file('forgery',fake));await waitFor('dialog.open&&dialog.innerText.includes("Certificate rejected")');
    assert.equal(await ev('s.revision'),3);
    assert.deepEqual(await ev('s.doc'),current);assert.deepEqual(b.errors,[]);
    console.log('PASS p² = p by the literal old axiom. Replacing it by p³ = p makes the first proof historical.');
    console.log('PASS Browser + stdio MCP + offline CLI agreed on F3, p = −1, p³ = p = 2 but p² = 1. Stale revision and forged assignment rejected.');
  }catch(e){
    console.error(e,b.errors,await ev('({r:s.revision,notice:$("#message").textContent,dialog:dialog.open&&dialog.innerText.slice(0,430)})'));
    await screenshot('model-error');process.exitCode=1;
  }finally{cli.close();await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
