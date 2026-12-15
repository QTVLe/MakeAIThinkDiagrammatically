'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {startBrowser,delay,runDir}=require('./browser.cjs'),{launch}=require('../server.cjs');
const Advice=require('../advice.js'),Rules=require('../rules.js'),Codex=require('../codex-session.cjs');
async function run(provide,mark=console.log){
  const real=typeof provide==='function';
  fs.mkdirSync(runDir,{recursive:true});
  const folder=fs.mkdtempSync(path.join(runDir,'codex-'));
  const app=await launch({folder,port:0}),room=app.room;
  let b,peer;
  try{
    b=await startBrowser(app.base+'/',1450,930);
    const {click,waitFor,evaluate:ev,key,screenshot,openJSON}=b;
    const photo=name=>screenshot((real?'codex-':'fixture-')+name);
    const wait=async exp=>{await waitFor(exp);await delay(165);};
    const tap=async sel=>{
      await waitFor('!!document.querySelector('+JSON.stringify(sel)+')');
      await ev('document.querySelector('+JSON.stringify(sel)+').scrollIntoView({block:"nearest"})');
      await click(sel);
    };
    await wait('live?.ready');
    await click('#drawing [data-key=F]');await click('#drawing [data-key=G]',8);
    await click('#ai');await delay(225);
    assert.deepEqual(room.human.ids,['F','G']);
    assert.equal(room.access,'review');
    const before=room.doc;
    mark('Browser · selected F and G on the fresh Naturality board · r0 · Preview first');
    await photo('selection');
    await tap('[data-act=aboutAdvice]');await wait('dialog.open');
    await photo('guide');await key('Escape');await waitFor('!dialog.open');
    const move=Rules.find(before).find(x=>x.rule==='naturality'&&x.boxes.length===2);
    const note=real?await provide(room,folder):{
      format:Advice.format,roomId:room.roomId,revision:0,selection:['F','G'],rewrite:move.id,
      note:'A test fixture with plain text <b>marks</b>. Both generators remain on their own strands.'
    };
    Advice.check(note,room.roomId,room.revision,room.human.ids);
    assert.equal(note.rewrite,move.id);
    assert.equal(room.preview,null);assert.equal(room.run,null);assert.equal(room.revision,0);
    const out=Codex.save(note,folder);
    const open=async()=>{await openJSON(out,'#drawer [data-act=openAdvice]');await wait('dialog.open && !!document.querySelector("#advicePlay")');};
    const close=async()=>{await key('Escape');await wait('!dialog.open');};
    if(!real){
      let n=0;
      const tryBad=async (change,expected)=>{
        const f=path.join(folder,`invalid${n++}.json`);fs.writeFileSync(f,JSON.stringify({...note,...change}));
        await openJSON(f,'#drawer [data-act=openAdvice]');
        await wait(`!dialog.open&&document.querySelector('#message').textContent.includes(${JSON.stringify(expected)})`);
        assert.equal(room.revision,0);
      };
      await tryBad({commands:[{type:'remove'}]},'extra fields');
      await tryBad({rewrite:'not-a-witness'},'cannot reproduce');
      await tryBad({roomId:'room_ffff111122223'},'different session');
      await tryBad({revision:14},'expired');
      await tryBad({selection:['F']},'selection has changed');
      await tryBad({format:'weave/1'},'extra fields');
      const blank=path.join(folder,'no-move.json');fs.writeFileSync(blank,JSON.stringify({...note,rewrite:''}));
      await openJSON(blank);await wait('dialog.open');
      assert.equal(await ev(`dialog.querySelector('button[type=submit]')===null`),true);await close();
      mark('PASS · Extra commands, a forged ID, stale session, stale revision, changed selection and wrong format rejected. A note without a move cannot apply anything.');
    }
    await open();
    assert.equal(await ev(`$$('.adviceReview .diagramThumb').length`),2);
    assert.equal(await ev(`document.querySelector('.adviceReview .agentNote').textContent`),'Advice file · '+note.note);
    assert.equal(await ev(`!!dialog.querySelector('.agentNote b')`),false);
    assert.equal(await ev(`dialog.querySelectorAll('.formula')[1].textContent`),move.expression);
    await photo('review');
    await tap('#advicePlay');await wait(`$('#advicePlay').textContent.includes('Stop')`);await delay(675);
    await photo('play');
    await key('Escape');await wait(`dialog.open && $('#advicePlay').textContent.includes('Play')`);
    assert.equal(room.revision,0);assert.deepEqual(room.doc,before);assert.equal(room.preview,null);
    mark('PASS · Esc interrupted the local preview. The room had no edit, pending proposal or animation.');
    if(!real){
      await close();await b.resize(390,844);await delay(200);
      await open();await photo('mobile');
      assert.equal(await ev('dialog.scrollWidth<=dialog.clientWidth+1'),true);
      await close();await b.resize(1450,930);await delay(220);await open();
    }
    await tap('dialog [type=submit]');await waitFor('s.revision===1 && !live.pending && Motion.active');
    await delay(465);await photo('motion');await wait('!Motion.active');
    const event=room.s.events.at(-1);
    assert.equal(event.actor,'human');assert.equal(event.kind,'verified');
    assert.equal(event.rewrite,note.rewrite);
    assert.deepEqual(room.doc,Rules.apply(before,{type:'rewrite',id:move.id}).document);
    assert.equal(Rules.compare(before,room.doc).status,'equal');
    await photo('result');
    mark(`PASS · Automated browser approval performed a human checked move at r1. ${Rules.derive(before).expression} = ${move.expression}`);
    await openJSON(out);
    await wait(`!dialog.open && $('#message').textContent.includes('Advice expired')`);
    await photo('expired');assert.equal(room.revision,1);
    await key('z',2);await wait('s.revision===2&&!live.pending&&!Motion.active');
    assert.deepEqual(room.doc,before);
    await openJSON(out);await wait(`!dialog.open && $('#message').textContent.includes('Advice expired')`);
    assert.equal(room.revision,2);
    mark('PASS · Exact stale file rejected after application and again after undo, even with identical restored geometry.');
    if(!real){
      await click('#drawing [data-key=F]');await click('#drawing [data-key=G]',8);
      const now=path.join(folder,'current.json');
      fs.writeFileSync(now,JSON.stringify({...note,revision:2}));
      await openJSON(now);await wait('dialog.open && !!document.querySelector("#advicePlay")');
      peer=await startBrowser(app.base+'/',1130,760);await peer.waitFor('live?.ready');
      await tap('#advicePlay');await wait(`$('#advicePlay').textContent.includes('Stop')`);
      await peer.drag('#drawing [data-key=F]',peer.world(-141,-120));
      await wait(`s.revision===3 && $('dialog button[type=submit]').disabled && $('#advicePlay').disabled`);
      assert.match(await ev(`$('#error').textContent`),/expired/);
      await photo('peer-edit');await close();
      assert.equal(room.s.events.at(-1).kind,'geometry');
      assert.deepEqual(peer.errors,[]);
      mark('PASS · Concurrent browser edit stopped an in-progress preview and disabled Apply. Narrow layout checked.');
    }
    assert.deepEqual(b.errors,[]);
  }catch(e){
    if(b){await b.screenshot('advice-error');console.error(await b.evaluate(`({revision:s.revision,message:$('#message').textContent,drawer,selected,dialog:dialog.open&&dialog.innerText.slice(-200)})`),b.errors);}
    throw e;
  }finally{
    if(peer)await peer.close();if(b)await b.close();await app.close();
    assert.ok(!fs.existsSync(path.join(folder,'access.json')));
    mark('Closed · browser profiles and test server. Local access file removed.');
  }
}
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
