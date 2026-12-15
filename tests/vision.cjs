'use strict';
// Default is a scripted, local stdio client. Only codex-live.cjs can
// explicitly request an account-backed recommendation for this fixture.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {startBrowser,runDir,delay}=require('./browser.cjs');
const {client}=require('./collaboration.cjs'),{launch}=require('../server.cjs');
const {access,hold,reply,post}=require('./inbox-helper.cjs');
const Codex=require('../codex-session.cjs'),K=require('../kernel');
async function exerciseVisual(url,folder,stats=null){
  const b=await startBrowser(url,1440,940);
  const {click,drag,at,evaluate:ev,waitFor,key,screenshot}=b;
  const tap=async sel=>{
    const el='document.querySelector('+JSON.stringify(sel)+')';
    await waitFor('!!'+el+'&&!'+el+'.disabled');
    await ev(el+'.scrollIntoView({block:"center"})');await delay(125);await click(sel);
  };
  const enabled=async()=>{
    await tap('[data-act=shareImages]');await waitFor('dialog.open');
    await tap('dialog [type=submit]');await waitFor('live.sharing');await delay(150);
  };
  async function start(){
    await tap('[data-act=askCodex]');await waitFor('dialog.open&&!!$("#includeFrame")&&!$("#askOnce").disabled');
    assert.equal(await ev('$("#includeFrame").checked'),false);
    assert.match(await ev('dialog.innerText'),/PNG/);
    await tap('#includeFrame');await waitFor('$("#askOnce").textContent==="Ask with image"');
    await screenshot('vision-consent');await tap('#askOnce');
    await waitFor('!dialog.open');
  }
  try{
    await waitFor("live?.ready&&live.access==='review'&&s.revision===0");
    const p=await at('[data-key="wa"] .hit');
    await drag(p,{x:p.x-72,y:p.y});await waitFor('s.revision===1&&!live.pending');
    const base=await ev('s.doc');assert.ok(base.geometry.wires.wa.bends.some(([x])=>x<-20));
    await click('[data-key="F"]');await click('[data-key="G"]',8);await delay(200);
    await click('#ai');await delay(220);await tap('[data-act=askCodex]');
    await waitFor('dialog.open&&!$("#askOnce").disabled');assert.equal(await ev('!!$("#includeFrame")'),false);
    await key('Escape');await delay(130);await enabled();
    if(stats){
      await start();await waitFor('$(".advicePanel").dataset.advice==="asking"',9000);
      const former=access(stats.last);
      await tap('[data-act=shareImages]');await waitFor('!live.sharing&&$(".advicePanel").dataset.advice==="expired"');
      await assert.rejects(post(former,{op:'get_canvas',revision:1}),/Local Weave/);
      assert.equal(stats.last.signal.aborted,true);
      await enabled();
      console.log('PASS Disabled by default. Stopping image sharing cancels an in-flight inspection and revokes the credential.');
    }
    await start();
    await waitFor('["asking","failed","ready","expired"].includes($(".advicePanel").dataset.advice)',80000);
    await waitFor('["failed","ready","expired"].includes($(".advicePanel").dataset.advice)',stats?25000:300000);
    assert.equal(await ev('$(".advicePanel").dataset.advice'),'ready',stats?.problem||await ev('$(".advicePanel").innerText'));
    assert.equal(await ev('live.lastImage'),1);
    assert.deepEqual(await ev('s.doc'),base);assert.equal(await ev('s.revision'),1);
    assert.equal(fs.readdirSync(folder).filter(k=>/^advice-.*\.json$/.test(k)).length,0);
    await tap('.adviceReceipt summary');await delay(140);
    const receipt=await ev('$(".adviceReceipt p").textContent');
    for(const op of Codex.reads(true))assert.ok(receipt.includes(op),op);
    if(!stats)assert.match(receipt,/codex-cli/);
    console.log('PASS Read-only receipt · '+receipt);
    await screenshot('vision-receipt');await tap('[data-act=reviewAdvice]');await delay(200);
    const note=await ev('$(".agentNote").textContent');
    console.log((stats?'Fixture':'Model recommendation')+' · '+note);
    await tap('#advicePlay');await waitFor('$("#advicePlay").innerText.includes("Stop")');await key('Escape');
    await waitFor('dialog.open&&$("#advicePlay").innerText.includes("Play")');
    assert.deepEqual(await ev('s.doc'),base);
    const contrast=await ev('('+require('./contrast.cjs').audit.toString()+')(dialog)');
    assert.deepEqual(contrast,[]);
    await screenshot('vision-review');
    await tap('dialog [type=submit]');await waitFor('s.revision===2&&!live.pending&&!Motion.active');
    const event=await ev('s.events.at(-1)');
    assert.equal(event.actor,'human');assert.equal(event.kind,'verified');
    assert.equal(event.rewrite,'slide:down:beta:01');assert.equal(K.check(event.proof).valid,true);
    await key('z',2);await waitFor('s.revision===3&&!live.pending&&!Motion.active');
    assert.deepEqual(await ev('s.doc'),base);
    await tap('[data-act=shareImages]');await waitFor('!live.sharing');
    console.log('PASS One fitted image and typed term. Escape left r1 untouched. Automated browser Apply yielded a checked r2, then Undo restored the hand-drawn wire at r3.');
    assert.deepEqual(b.errors,[]);
  }catch(e){
    await screenshot('vision-failure');
    console.error(await ev('({revision:s.revision,sharing:live?.sharing,frame:live?.lastImage,advice:$(".advicePanel")?.innerText,modal:dialog.open&&dialog.innerText.slice(-120)})'),stats?.problem,b.errors);
    throw e;
  }finally{await b.close();}
}
async function run(){
  fs.mkdirSync(runDir,{recursive:true});
  const folder=fs.mkdtempSync(path.join(runDir,'codex-vision-')),stats={calls:0};
  const advisor=async cfg=>{
    assert.ok(cfg.visual);stats.last=cfg;cfg.onReady('offline stdio fixture');
    if(++stats.calls===1)return hold(cfg.signal);
    const bridge=client(path.basename(folder),{WEAVE_INSPECT_ONLY:'1',WEAVE_ADVICE_SLOT:cfg.slot,WEAVE_ADVICE_VIEW:'1'});
    try{
      const tools=await bridge.init();
      assert.equal(tools.length,5);assert.ok(tools.every(t=>t.annotations.readOnlyHint));
      assert.deepEqual(tools.map(t=>t.name).sort(),Codex.reads(true).sort());
      await assert.rejects(bridge.call('edit_diagram',{revision:1,commands:[]}),/Unknown/);
      const token=access(cfg);
      await assert.rejects(post(token,{op:'get_canvas',revision:0}),/revision/);
      await assert.rejects(post(token,{op:'get_canvas',revision:1,proposal:'x'}),/Unsupported/);
      await assert.rejects(post(token,{op:'get_canvas',revision:1,framing:'viewport'}),/fitted/);
      await assert.rejects(post(token,{op:'get_diagram',geometry:true}),/geometry/);
      await assert.rejects(post(token,{op:'undo',revision:1}),/approved inspection/);
      const board=await bridge.call('get_diagram',{geometry:false});
      const selection=await bridge.call('get_selection');
      const verified=await bridge.call('get_verification',{revision:1});
      const image=await bridge.raw('get_canvas',{revision:1,framing:'fit'});
      assert.equal(image.content[0].mimeType,'image/png');
      assert.deepEqual(verified.term,image.structuredContent.verification.term);
      assert.deepEqual(selection.ids,image.structuredContent.selection);
      await assert.rejects(bridge.call('get_canvas',{revision:1}),/one image/);
      const moves=await bridge.call('find_rewrites',{ids:selection.ids});
      const res=reply(board,selection,moves);
      res.seen=Codex.reads(true).map(tool=>({tool,status:'completed',error:false}));
      return res;
    }catch(e){stats.problem=e.message.slice(0,170);throw e;}finally{bridge.close();}
  };
  const app=await launch({port:0,folder,advisor});
  try{await exerciseVisual(app.base+'/',folder,stats);}
  finally{await app.close();}
}
module.exports={exerciseVisual};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
