'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process'),K=require('../kernel.js');
const {startBrowser,delay,runDir,root}=require('./browser.cjs');
const {launch}=require('../server.cjs'),{client}=require('./collaboration.cjs');
(async()=>{
  fs.mkdirSync(runDir,{recursive:true});
  const folder=fs.mkdtempSync(path.join(runDir,'room-')),app=await launch({port:0,folder});
  const b=await startBrowser(app.base+'/',1440,940),cli=client(path.basename(folder));
  const {click,waitFor,evaluate:ev,screenshot,key,mouse,at}=b;
  const tap=async sel=>{await ev('document.querySelector('+JSON.stringify(sel)+')?.scrollIntoView({block:"center"})');await click(sel);};
  const frame=async (name,args)=>{
    const value=await cli.raw('get_canvas',args);
    assert.equal(value.isError,false,value.isError?value.content[0].text:'');
    const image=value.content.find(x=>x.type==='image'),meta=value.structuredContent;
    assert.equal(image.mimeType,'image/png');assert.equal(meta.revision,args.revision);
    assert.equal(Object.hasOwn(meta,'png'),false);assert.ok(meta.verification.valid);
    const png=Buffer.from(image.data,'base64');
    assert.equal(png.readUInt32BE(16),meta.width);assert.equal(png.readUInt32BE(20),meta.height);
    fs.writeFileSync(path.join(runDir,name+'.png'),png);
    return meta;
  };
  try{
    await waitFor('live?.ready');
    const tools=await cli.init();assert.equal(tools.find(t=>t.name==='get_canvas').annotations.readOnlyHint,true);
    await assert.rejects(()=>cli.call('get_canvas',{revision:0}),/images are off/);
    await click('[data-key="F"]');await click('[data-key="G"]',8);await delay(200);
    await click('#ai');await delay(220);await tap('[data-act=shareImages]');
    await waitFor('dialog.open');await delay(190);await screenshot('share-consent');
    await key('Escape');
    await assert.rejects(()=>cli.call('get_canvas',{revision:0}),/images are off/);
    await tap('[data-act=shareImages]');await delay(180);await tap('dialog [type=submit]');
    await waitFor('live.sharing');await delay(140);
    const actual=await frame('mcp-live',{revision:0});
    const checked=await cli.call('get_verification',{revision:0});
    assert.deepEqual(actual.selection,['F','G']);assert.deepEqual(actual.verification.term,checked.term);
    const available=await cli.call('find_rewrites',{ids:actual.selection});
    console.log('PASS Two MCP reads and the opted-in PNG agree',JSON.stringify({revision:actual.revision,selection:actual.selection,
      dimensions:[actual.width,actual.height],term:checked.term,moves:available.rewrites.map(r=>r.id)}));
    let id=available.rewrites.find(r=>r.rule==='naturality'&&r.boxes.length===2).id;
    if(process.argv.includes('--choose')){
      const reader=require('node:readline/promises').createInterface({input:process.stdin,output:process.stdout});
      try{
        id=(await reader.question('Pick one listed move to preview on this disposable board. ',{signal:AbortSignal.timeout(150000)})).trim();
        assert.ok(available.rewrites.some(r=>r.id===id));
      }finally{reader.close();}
    }
    await cli.call('highlight_elements',{revision:0,ids:['F','G','beta'],cursor:{x:100,y:2}});
    const offer=await cli.call('apply_rewrite',{id,revision:0,mode:'preview',message:'Slide the two generators across the braid by naturality.'});
    await waitFor('live.proposal');assert.equal(app.room.revision,0);
    const proposed=await frame('mcp-preview',{revision:0,proposal:offer.preview});
    assert.notDeepEqual(proposed.verification.term,checked.term);
    assert.deepEqual(proposed.verification.term,offer.proof.end);assert.equal(K.check(offer.proof).valid,true);
    await click('#review [data-act=preview]');await delay(320);
    assert.deepEqual(await ev('Verification.read(doc()).term'),proposed.verification.term);
    assert.deepEqual(await ev('Verification.read(s.doc).term'),checked.term);
    await screenshot('mcp-browser-preview');
    await click('#review [data-act=accept]');await waitFor('s.revision===1&&!Motion.active&&!live.proposal');await delay(220);
    const next=await frame('mcp-after',{revision:1,framing:'viewport'});
    assert.deepEqual(next.verification.term,proposed.verification.term);
    assert.equal((await cli.call('get_history')).events.at(-1).actor,'ai');
    const chain=await cli.call('get_proof',{revision:1,fromRevision:0});
    assert.equal(chain.audit.current,true);
    const check=await cli.call('check_proof',{revision:1,proof:chain.proof});
    assert.equal(check.appliesToDrawing,true);assert.equal(check.audit.scope,'free');
    const forged=structuredClone(chain.proof);forged.steps[0].rule.sign*=-1;
    assert.equal((await cli.call('check_proof',{revision:1,proof:forged})).audit.valid,false);
    await assert.rejects(()=>cli.call('get_canvas',{revision:0}),/Stale revision/);
    await assert.rejects(()=>cli.call('get_canvas',{revision:1,proposal:offer.preview}),/no longer pending/);
    await assert.rejects(()=>cli.call('apply_rewrite',{id,revision:0}),/Stale revision/);
    const downloads=path.join(folder,'exports');fs.mkdirSync(downloads);
    await b.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads},null);
    await key('k');await waitFor('dialog.open&&!!$("#exportCertificate")');await delay(200);
    await screenshot('mcp-proof');await click('#exportCertificate');await delay(450);await key('Escape');
    const name=fs.readdirSync(downloads).find(x=>x.endsWith('.weave-proof.json'));assert.ok(name);
    const file=path.join(downloads,name),board=path.join(folder,'snapshot.json');
    const js=JSON.parse(fs.readFileSync(file,'utf8'));assert.deepEqual(js,chain.proof);
    fs.writeFileSync(board,JSON.stringify(app.room.doc));
    const command=spawnSync(process.execPath,['verify.cjs',file,'--against',board],{cwd:root,encoding:'utf8',windowsHide:true});
    assert.equal(command.status,0,command.stdout+command.stderr);
    await b.openJSON(file);await waitFor('dialog.open&&!!$("#exportCertificate")');await key('Escape');
    console.log('PASS MCP proposal PNG, automated browser preview and acceptance, r1 proof, forgery and stale rejection, CLI and real certificate download/reopen.');
    const p=await at('[data-key="F"]');
    await mouse('mousePressed',p,1);await delay(190);
    await assert.rejects(()=>cli.call('get_canvas',{revision:1}),/gesture/);
    await mouse('mouseReleased',p);await delay(120);
    await tap('[data-act=shareImages]');await waitFor('!live.sharing');
    await assert.rejects(()=>cli.call('get_canvas',{revision:1}),/images are off/);
    const req=await cli.call('edit_diagram',{revision:1,mode:'direct',commands:[{type:'set_structures',structure:{...K.defaults,pivotal:true}}]});
    assert.ok(req.preview);await waitFor('live.proposal?.changesAssumptions');
    await tap('#review [data-act=preview]');await waitFor('dialog.open');assert.match(await ev('dialog.innerText'),/pivotal/);
    await tap('dialog [data-act=acceptAssumption]');await waitFor('s.revision===2&&s.doc.math.structure.pivotal');
    const theory=await cli.call('get_theory');assert.equal(theory.structure.pivotal,true);
    assert.equal((await cli.call('check_proof',{revision:2,proof:chain.proof})).audit.current,false);
    await b.send('Page.reload',{ignoreCache:true});await delay(310);await waitFor('live?.ready&&s.revision===2');
    assert.equal(await ev('live.sharing'),false);
    assert.deepEqual(b.errors,[]);
    console.log('PASS Gesture lock, image revocation, separate assumption review, revision-bound historical evidence and reload.');
  }catch(e){
    console.error(e,b.errors,await ev('({r:s.revision,notice:$("#message").textContent,dialog:dialog.open&&dialog.innerText.slice(-190),shared:live?.sharing})'));
    await screenshot('canvas-error');process.exitCode=1;
  }finally{cli.close();await b.close();await app.close();}
})();
