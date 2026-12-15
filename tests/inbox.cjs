'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {startBrowser,runDir,delay}=require('./browser.cjs'),{launch}=require('../server.cjs');
const {fixture,hold}=require('./inbox-helper.cjs'),Rules=require('../rules.js');
async function exercise(url,folder,log=console.log,offline=null){
  let b,peer;
  const real=!offline;
  try{
    b=await startBrowser(url,1450,930);
    const {click,waitFor,evaluate:ev,key}=b;
    const snap=name=>b.screenshot((real?'inbox-':'stub-')+name);
    const wait=async (expr,ms)=>{await waitFor(expr,ms);await delay(165);};
    const tap=async sel=>{
      const dom=`$(${JSON.stringify(sel)})`;await waitFor(`!!${dom} && !${dom}.disabled`);
      await ev(`${dom}.scrollIntoView({block:'nearest'})`);await delay(60);await click(sel);
    };
    const select=async()=>{
      await click('#drawing [data-key=F]');await click('#drawing [data-key=G]',8);
      await wait(`selected.join(',')==='F,G'`);
    };
    const prepare=async()=>{
      await tap('#drawer [data-act=askCodex]');await wait(`dialog.open && $('#askOnce')&&!$('#askOnce').disabled`);
      assert.match(await ev(`dialog.innerText`),/whole diagram/);
      assert.match(await ev(`dialog.innerText`),/allowance/);
      assert.equal(await ev('dialog.scrollWidth<=dialog.clientWidth+1'),true);
    };
    const ready=async (capture=false)=>{
      await tap('#askOnce');await wait(`!dialog.open&&!!$('.advicePanel')`);
      if(capture){await wait(`['asking','failed','ready','expired'].includes($('.advicePanel').dataset.advice)`,85000);await snap('asking');}
      await wait(`['ready','expired','failed'].includes($('.advicePanel').dataset.advice)`,real?305000:6000);
      assert.equal(await ev(`$('.advicePanel').dataset.advice`),'ready',await ev(`$('.advicePanel').innerText`));
    };
    const review=async()=>{await tap('[data-act=reviewAdvice]');await wait(`dialog.open && !!$('#advicePlay')`);};
    const close=async()=>{await key('Escape');await wait('!dialog.open');};
    const creds=()=>fs.readdirSync(folder).filter(k=>/^advice-.*\.json$/.test(k));
    await wait(`live?.ready && live.access==='review' && s.revision===0`);
    const version=await b.send('Browser.getVersion',{},null);
    log(`Browser · ${version.product} · Preview first · fresh sample`);
    const before=await ev('s.doc');
    const move=Rules.find(before).find(m=>m.rule==='naturality'&&m.boxes.length===2);
    await select();await click('#ai');await delay(250);
    await snap('selection');
    assert.equal(await ev('agent.active'),false);
    await prepare();await snap('consent');await close();
    assert.deepEqual(creds(),[]);assert.equal(await ev('agent.active'),false);
    log('PASS · F + G selected at r0. Consent dialog cancelled without a client call or a request credential.');
    if(offline){
      assert.equal(offline.calls,0);
      await prepare();
      await ev(`$('#askOnce').click()`);await delay(200);
      assert.equal(offline.calls,0);
      await tap('#askOnce');await wait(`!dialog.open && $('.advicePanel').dataset.advice==='asking'`);
      assert.equal(offline.calls,1);
      await tap('[data-act=dismissAdvice]');await wait(`$('.advicePanel').dataset.advice==='idle'`);
      assert.equal(offline.last.signal.aborted,true);
      assert.deepEqual(creds(),[]);
      await b.resize(390,844);await delay(230);
      await prepare();await snap('consent-small');
      await close();await b.resize(1450,930);await delay(235);
      log('PASS · No automatic call from untrusted click. Stop request aborted the fixture and revoked its key. Phone consent fits.');
    }
    await prepare();
    await ready(real);
    assert.deepEqual(creds(),[]);
    assert.equal(await ev(`s.revision===0 && !live.proposal&&!live.run&&s.events.length===0`),true);
    assert.deepEqual(await ev('s.doc'),before);
    assert.equal(fs.existsSync(path.join(folder,'session.json')),false);
    assert.equal(await ev(`!!$('#ai.reply')`),true);
    await tap('.adviceReceipt summary');await delay(150);
    const receipt=await ev(`$('.adviceReceipt p').textContent`);
    for(const tool of ['get_diagram','get_selection','find_rewrites'])assert.ok(receipt.includes(tool));
    if(real)assert.match(receipt,/codex-cli [\d.]+/);
    log('Inspection · '+receipt);
    log('PASS · Three server reads matched client completions. Temporary credential revoked. No proposal, demonstration or edit. No advice file to locate.');
    await snap('ready');
    await tap('#ai');await delay(220);await tap('#ai');await delay(220);
    await review();
    const note=await ev(`$('.adviceReview .agentNote').textContent`);
    assert.ok(note.startsWith('Codex advice · '));
    assert.equal(await ev(`!!$('.adviceReview .agentNote b')`),false);
    assert.equal(await ev(`$$('.adviceReview .diagramThumb').length`),2);
    assert.equal(await ev(`$$('.adviceReview .formula')[1].textContent`),move.expression);
    assert.equal(await ev(`$('.adviceReview strong').textContent`),move.label);
    log((real?'Model recommendation':'Fixture')+' · '+note.substring('Codex advice · '.length));
    await snap('review');
    await tap('#advicePlay');await wait(`$('#advicePlay').textContent.includes('Stop')`);await delay(680);
    await snap('preview');await key('Escape');await wait(`dialog.open && $('#advicePlay').textContent.includes('Play')`);
    assert.deepEqual(await ev('s.doc'),before);assert.equal(await ev('s.revision'),0);
    if(offline){
      await close();await b.resize(390,844);await delay(210);
      assert.equal(await ev(`$('#drawer .scroll').scrollWidth<=$('#drawer .scroll').clientWidth+1`),true);
      await review();await snap('phone');
      assert.equal(await ev('dialog.scrollWidth<=dialog.clientWidth+1'),true);
      await close();await b.resize(1450,930);await delay(200);await review();
    }
    log('PASS · Browser played the local before/after preview. Esc stopped motion with the original graph, geometry and r0 intact.');
    await tap('dialog [type=submit]');await waitFor('s.revision===1 && !live.pending && Motion.active');await delay(480);await snap('apply');
    await wait('!Motion.active');
    const after=await ev('s.doc'),event=await ev('s.events.at(-1)');
    assert.deepEqual(after,Rules.apply(before,{type:'rewrite',id:move.id}).document);
    assert.equal(event.actor,'human');assert.equal(event.kind,'verified');assert.equal(event.rewrite,move.id);
    assert.equal(Rules.compare(before,after).status,'equal');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder,'session.json'))).doc,after);
    await snap('result');
    log(`PASS · Automated browser Apply move · ${event.actor} · ${event.kind} · ${event.rewrite} · r1 · ${Rules.derive(before).expression} = ${move.expression}`);
    const stale=async()=>{
      const reject=await ev(`live.post('edit',{revision:0,request:M.id('r'),action:{type:'edit',commands:[{type:'rewrite',id:${JSON.stringify(move.id)}}]}}).then(()=>'unexpected edit',e=>e.message)`);
      assert.match(reject,/Stale revision/);
    };
    await stale();
    await key('z',2);await wait('s.revision===2&&!live.pending&&!Motion.active');
    await stale();
    assert.deepEqual(await ev('s.doc'),before);assert.equal(await ev('s.revision'),2);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder,'session.json'))).doc,before);
    log('PASS · An automated browser replay of the r0 edit was rejected at r1 and after exact Undo at r2.');
    if(offline){
      await select();await prepare();await ready();await review();
      peer=await startBrowser(url,1150,870);await peer.waitFor('live?.ready && s.revision===2');
      await tap('#advicePlay');await wait(`$('#advicePlay').textContent.includes('Stop')`);
      await peer.drag('#drawing [data-key=F]',peer.world(-154,-126));
      await wait(`s.revision===3 && $('dialog [type=submit]').disabled && $('#advicePlay').disabled`);
      assert.match(await ev(`$('#error').textContent`),/expired/);
      await snap('changed');await close();
      assert.equal(await ev('s.events.at(-1).kind'),'geometry');
      assert.deepEqual(peer.errors,[]);
      log('PASS · Another browser moving a box stopped playback, disabled Apply and expired the inbox item.');
    }
    assert.deepEqual(b.errors,[]);
  }catch(e){
    if(b){
      await b.screenshot('inbox-error');
      console.error(await b.evaluate(`({revision:s.revision,selected,drawer,panel:$('.advicePanel')?.innerText,dialog:dialog.open&&dialog.innerText.slice(-180)})`),b.errors);
    }
    throw e;
  }finally{if(peer)await peer.close();if(b)await b.close();}
}
async function offlineRun(){
  const record={calls:0,last:null};
  const advisor=async cfg=>{
    record.last=cfg;
    if(++record.calls===1){cfg.onReady('test');return hold(cfg.signal);}
    return fixture(cfg);
  };
  fs.mkdirSync(runDir,{recursive:true});
  const folder=fs.mkdtempSync(path.join(runDir,'codex-offline-'));
  const app=await launch({folder,port:0,advisor});
  try{await exercise(app.base+'/',folder,console.log,record);}
  finally{await app.close();}
}
module.exports={exercise};
if(require.main===module)offlineRun().catch(e=>{console.error(e);process.exitCode=1;});
