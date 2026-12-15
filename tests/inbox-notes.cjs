'use strict';
// Local browser checks only. Simulate a note on an irreducible example and
// a stale reply, using the same three restricted reads as the normal bridge.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {startBrowser,runDir,delay,fileURL}=require('./browser.cjs');
const {fixture}=require('./inbox-helper.cjs'),{launch}=require('../server.cjs');
async function main(){
  fs.mkdirSync(runDir,{recursive:true});
  const folder=fs.mkdtempSync(path.join(runDir,'codex-note-'));
  let calls=0,b;
  const advisor=async cfg=>{
    const result=await fixture(cfg);
    assert.equal(result.note.rewrite,'');calls++;
    result.note.note='Two positive crossings cannot cancel by the inverse law. <button>Apply</button>';
    if(calls===2)result.note.revision++;
    if(calls===3)result.note.rewrite='cancel:top:beta';
    return result;
  };
  const app=await launch({folder,port:0,advisor});
  try{
    b=await startBrowser(app.base+'/',1260,880);
    const {click,key,waitFor,evaluate:ev}=b;
    const tap=async sel=>{
      const dom=`$(${JSON.stringify(sel)})`;
      await waitFor(`!!${dom}&&!${dom}.disabled`);
      await ev(`${dom}.scrollIntoView({block:'nearest'})`);await delay(95);await click(sel);
    };
    const ask=async state=>{
      await tap('[data-act=askCodex]');await delay(160);await tap('#askOnce');
      await waitFor(`!dialog.open&&$('.advicePanel').dataset.advice===${JSON.stringify(state)}`);
    };
    await waitFor('live?.ready');await click('#document');await tap('dialog [data-id=double]');
    await waitFor('s.revision===1&&!live.pending&&!Motion.active');
    assert.deepEqual(await ev('s.doc.math.nodes.filter(n=>n.kind==="braid").map(n=>n.sign)'),[1,1]);
    assert.equal(await ev('Rules.find(s.doc).length'),0);
    const drawing=await ev('s.doc');
    await click('#ai');await delay(200);
    await ask('ready');await tap('[data-act=reviewAdvice]');await waitFor('dialog.open');
    assert.equal(await ev(`$('dialog [type=submit]')===null&&!$('dialog .agentNote button')`),true);
    assert.match(await ev(`$('dialog .agentNote').textContent`),/cannot cancel.*<button>Apply/);
    await key('Escape');await waitFor('!dialog.open');await tap('[data-act=dismissAdvice]');
    console.log('PASS Two positive crossings and a plain-text note offered no Apply button. Markup stayed inert.');
    for(const reason of ['stale','forged']){
      await ask('failed');
      assert.equal(await ev(`!!$('[data-act=reviewAdvice]')`),false);
      assert.equal(await ev('s.revision'),1);assert.deepEqual(await ev('s.doc'),drawing);
      await tap('[data-act=dismissAdvice]');
      console.log(`PASS A ${reason} recommendation had no preview or edit. Both crossings and geometry stayed intact.`);
    }
    assert.equal(calls,3);assert.equal(app.room.s.events.length,1);
    await b.navigate(fileURL);
    await click('#ai');await delay(230);
    assert.equal(await ev('live===null&&!$("[data-act=askCodex]")'),true);
    assert.equal(calls,3);assert.deepEqual(b.errors,[]);
    console.log('PASS Private file mode exposed no account request button.');
  }catch(e){
    if(b){console.error(await b.evaluate(`({drawer,rev:s.revision,title:s.doc.title,panel:$('#drawer').innerText.slice(0,380),dialog:dialog.open&&dialog.innerText.slice(0,180)})`));await b.screenshot('inbox-notes-error');}
    throw e;
  }finally{if(b)await b.close();await app.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
