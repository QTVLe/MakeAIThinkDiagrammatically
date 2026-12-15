'use strict';
const {startBrowser,delay,runDir}=require('./browser.cjs'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),Recording=require('../recording.js');
(async()=>{
  const b=await startBrowser(),{evaluate:ev,click,key,waitFor,screenshot,mouse,at}=b;
  const downloads=fs.mkdtempSync(path.join(runDir,'clip-files-'));
  const tap=async sel=>{
    await ev(`document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({block:'nearest'})`);await click(sel);
  };
  const pick=async (selector,down)=>{
    await tap(selector);
    for(const [key,code] of [['Home',36],...Array(down).fill(['ArrowDown',40]),['Enter',13]])
      for(const type of ['keyDown','keyUp'])await b.send('Input.dispatchKeyEvent',{type,key,windowsVirtualKeyCode:code});
  };
  try{
    await b.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
    await click('#document');await click('[data-act=examples]');await tap('[data-id=projectors]');
    await waitFor('s.revision===1');await delay(210);
    const before=await ev('s.doc');
    await tap('[data-act=findRule][data-dir=forward]');await tap('.matchRow');await tap('dialog [type=submit]');
    await waitFor('s.revision===2&&!Motion.active');const after=await ev('s.doc');
    await key('z',2);await waitFor('!Motion.active');await key('y',2);await waitFor('!Motion.active');
    await click('#history');await delay(180);await pick('#logFilter',2);await waitFor('logFilter==="user axiom"');
    assert.equal(await ev("document.querySelectorAll('.record').length"),3);
    await screenshot('history-filter');await click('[data-act=clip]');await waitFor('dialog.open');
    await pick('#clipFrom',1);await pick('#clipTo',0);assert.equal(await ev("$('#playClip').disabled"),true);
    await pick('#clipTo',1);await screenshot('history-clip');await click('#saveClip');
    let log;
    for(let i=0;i<50&&!log;i++){log=fs.readdirSync(downloads).find(f=>f.endsWith('.json'));await delay(40);}
    assert.ok(log);
    const records=Recording.unpack(JSON.parse(fs.readFileSync(path.join(downloads,log))));
    assert.equal(records.length,1);assert.equal(records[0].kind,'user axiom');
    assert.deepEqual(records[0].before,before);assert.deepEqual(records[0].after,after);
    console.log('PASS Filtered axiom history, invalid range blocked, exported and revalidated a self-contained one-step clip');
    await click('[data-act=clip]');await pick('#clipFrom',1);await pick('#clipTo',1);
    await click('#sheetClip');await waitFor('dialog.open&&!!$("#sheetNotes")');
    await click('#sheetNotes');await click('dialog [type=submit]');
    let paper;
    for(let i=0;i<50&&!paper;i++){paper=fs.readdirSync(downloads).find(f=>f.endsWith('.weave-sheet.html'));await delay(40);}
    assert.ok(paper);
    const html=fs.readFileSync(path.join(downloads,paper),'utf8');
    assert.equal((html.match(/<article /g)||[]).length,1);
    assert.equal((html.match(/<figure>/g)||[]).length,2);
    assert.ok(html.includes('class="assumption"')&&!html.includes('<aside>'));
    assert.equal(await ev('s.revision'),4);
    console.log('PASS Exported one selected axiom as an illustrated sheet directly from history, including its equation');
    await click('[data-act=clip]');await pick('#clipFrom',1);await pick('#clipTo',1);await click('#playClip');
    await waitFor('playing?.events.length===1 && !playing.running && playing.index===1');
    await click('[data-act=compareStep]');await waitFor('dialog.open');
    assert.equal(await ev(`dialog.querySelector('.meta .axiom').textContent`),'user axiom');
    await screenshot('history-compare');await click('dialog [data-act=close]');
    const tl=await ev(`(()=>{const b=$('#timeline').getBoundingClientRect();return {x:b.left+7,y:b.top+b.height/2}})()`);
    await mouse('mousePressed',tl,1);await mouse('mouseReleased',tl);
    await waitFor('playing.index===0');
    assert.deepEqual(await ev('doc()'),before);
    assert.equal(await ev('s.revision'),4);
    await tap('[data-act=restoreStep]');await waitFor('dialog.open');await tap('dialog [type=submit]');
    await waitFor('s.revision===5&&!playing&&!preview');assert.deepEqual(await ev('s.doc'),before);
    assert.equal(await ev('s.events.at(-1).label'),'Restore history snapshot');
    await key('z',2);assert.deepEqual(await ev('s.doc'),after);
    assert.equal(await ev('s.events.length'),6);assert.deepEqual(b.errors,[]);
    console.log('PASS Clip playback, side-by-side provenance, timeline seek, explicit restoration and undo retaining the full journal');
  }catch(e){
    console.error(e.message.slice(0,450),e.stack?.split('\n').slice(-4),b.errors);
    console.error(await ev('({revision:s.revision,logFilter,drawer,index:playing?.index,dialog:dialog.open&&dialog.innerText.slice(-140)})'));
    await screenshot('timeline-failure');process.exitCode=1;
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
