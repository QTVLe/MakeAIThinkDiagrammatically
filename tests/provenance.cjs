'use strict';
// Exercise the public canvas and actual local downloads. All edits, rule
// captures, playback, undo and redo are browser input, including the peer tab.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {startBrowser,runDir,delay}=require('./browser.cjs'),{launch}=require('../server.cjs');
const R=require('../rules.js'),Recording=require('../recording.js'),T=require('../theory.js');
async function test(){
  fs.mkdirSync(runDir,{recursive:true});
  const folder=fs.mkdtempSync(path.join(runDir,'history-room-'));
  const downloads=fs.mkdtempSync(path.join(runDir,'history-data-'));
  const file=path.join(runDir,'provenance.txt');
  fs.writeFileSync(file,`Historical equations · ${new Date().toISOString()}\n`);
  const log=s=>{console.log(s);fs.appendFileSync(file,s+'\n');};
  let app,b,peer;
  const ev=exp=>b.evaluate(exp);
  const wait=async(exp,t)=>{await b.waitFor(exp,t);await delay(165);};
  const rev=n=>wait(`s.revision===${n}&&!live.pending&&!Motion.active&&!dialog.open`);
  const tap=async(sel,mod=0)=>{
    const query=`$(${JSON.stringify(sel)})`;
    await b.waitFor(`!!${query}&&!${query}.disabled`);
    await ev(`${query}.scrollIntoView({block:'nearest'})`);await delay(65);
    await b.click(sel,mod);
  };
  const confirm=async n=>{await wait('dialog.open');await tap('dialog [type=submit]');await rev(n);};
  const downloaded=async ext=>{
    for(let t=0;t<100;t++){
      const f=fs.readdirSync(downloads).find(f=>f.endsWith(ext));
      if(f)return path.join(downloads,f);
      await delay(50);
    }
    throw Error('Missing download '+ext);
  };
  const start=async()=>{
    app=await launch({folder,port:0});
    b=await startBrowser(app.base+'/',1460,960);
    await b.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
    await wait('live?.ready');
  };
  const stop=async()=>{
    if(peer){await peer.close();peer=null;}
    if(b){await b.close();b=null;}
    if(app){await app.close();app=null;}
  };
  const close=async()=>{await b.key('Escape');await wait('!dialog.open');};
  try{
    await start();
    log('Browser · '+(await b.send('Browser.getVersion',{},null)).product+' · fresh local session');
    await tap('#document');await tap('dialog [data-act=examples]');await tap('dialog [data-id=projectors]');await rev(1);
    const projectors=await ev('s.doc'),original=projectors.theory.rules[0];
    await tap('[data-act=startSide][data-id=idempotent][data-side=left]');await confirm(2);
    const lhs=await ev('s.doc');
    assert.equal(R.derive(lhs).expression,'p ∘ p');
    if(await ev(`drawer!=='theory'`)){await tap('#theory');await delay(200);}
    await tap('[data-act=findRule][data-id=idempotent][data-dir=forward]');await tap('.matchRow');await confirm(3);
    const rhs=await ev('s.doc');assert.equal(R.derive(rhs).expression,'p');
    assert.equal(R.compare(lhs,rhs).status,'unknown');
    await tap('#history');await delay(200);await tap('[data-act=clip]');await wait('dialog.open');
    assert.deepEqual(await ev(`[$('#clipFrom').value,$('#clipTo').value]`),['3','3']);
    await tap('#saveClip');await wait('!dialog.open');
    const clip=await downloaded('.weave-recording.json');
    const bytes=fs.readFileSync(clip,'utf8'),raw=JSON.parse(bytes);
    const [event]=Recording.unpack(raw);
    assert.deepEqual(event.before,lhs);assert.deepEqual(event.after,rhs);
    assert.deepEqual(event.axiom.basis,T.basis(lhs,original));assert.equal(event.kind,'user axiom');
    log('PASS · Open left, applied p ∘ p = p, saved the single-step r3 clip with weave-assumption/1. Free comparison remains unknown.');
    await b.key('z',2);await rev(4);
    await b.key('z',2);await rev(5);
    assert.deepEqual(await ev('s.doc'),projectors);
    await tap('#theory');await delay(200);
    await tap('[data-act=editRule][data-id=idempotent]');
    const ids=projectors.math.nodes.filter(n=>n.generator==='P').map(n=>n.id);
    assert.equal(ids.length,3);
    for(const [i,id] of ids.entries())await b.click(`#drawing [data-key=${id}]`,i?8:0);
    await wait('selected.length===3');
    await tap('[data-act=captureSide][data-side=left]');
    assert.equal(await ev('theoremUI.draft.left.steps.length'),3);
    await tap('[data-act=nameRule]');await wait('dialog.open');
    assert.equal(await ev(`$('#name').value`),original.name);
    assert.match(await ev(`$('#earlierEquation').textContent`),/keep the recorded equation/);
    await b.screenshot('provenance-edit');await confirm(6);
    const revised=await ev('s.doc'),changed=revised.theory.rules[0];
    assert.equal(original.id,changed.id);assert.equal(original.name,changed.name);
    assert.equal(changed.left.steps.length,3);assert.deepEqual(changed.right,original.right);
    assert.equal(await ev('s.events[2].axiom.basis.left.steps.length'),2);
    assert.equal(await ev('s.events.length'),6);
    const evalP=side=>side.steps.reduce((x,op)=>{assert.equal(op.generator,'P');return -x;},1);
    assert.deepEqual([evalP(original.left),evalP(changed.left),evalP(changed.right)],[1,-1,-1]);
    await tap('#history');await wait(`$$('.record .basisBadge').length===2`);
    await b.screenshot('provenance-history');
    log('PASS · Shift-selected all three p boxes, recaptured the same rule ID and name with p ∘ p ∘ p = p at r6. Both the old application and its undo were flagged.');
    log('Countermodel · p = −1 gives p³ = −1 = p and p² = 1 ≠ p. The old equality cannot follow from the new equation alone.');
    await tap('#save');const liveFile=await downloaded('.weave.json');
    const drawingBytes=fs.readFileSync(liveFile);
    assert.deepEqual(JSON.parse(drawingBytes),revised);
    // Retain the verified download before closing the disposable browser.
    // Chromium can discard a just-completed download while exiting.
    await delay(400);
    assert.deepEqual(b.errors,[]);
    await stop();await start();await rev(6);assert.deepEqual(await ev('s.doc'),revised);
    await b.openJSON(clip);
    const past=`$('[data-assumption=changed]')`;
    await wait(`playing?.index===0 && !!${past}`);
    assert.deepEqual(await ev('doc()'),lhs);
    const formulas=`$$('.pastBasis em').map(e=>e.textContent)`;
    assert.deepEqual(await ev(formulas),['p ∘ p = p','p ∘ p ∘ p = p']);
    await tap('[data-act=playPause]');await wait('playing.index===1&&!playing.running');
    assert.deepEqual(await ev('doc()'),rhs);
    assert.deepEqual(await ev('s.doc'),revised);
    assert.equal(await ev('s.revision'),6);
    assert.equal(await ev('playing.events[0].kind'),'user axiom');
    await b.screenshot('provenance-replay');
    await tap('[data-act=compareStep]');await wait('dialog.open');
    await tap('#stepAssumption summary');await delay(210);
    assert.equal(await ev(`$$('#stepAssumption .rulePictures').length`),2);
    await b.screenshot('provenance-compare');
    await close();
    await tap('[data-act=sheet]');await wait('dialog.open');await tap('dialog [type=submit]');await wait('!dialog.open');
    const sheet=fs.readFileSync(await downloaded('.weave-sheet.html'),'utf8');
    assert.match(sheet,/Historical assumption/);assert.match(sheet,/p ∘ p = p/);
    assert.doesNotMatch(sheet,/p ∘ p ∘ p = p/);
    log('PASS · Restarted server and browser. Reopened the actual download and replayed the original endpoints with both equations visible. Compare showed both diagrams. The sheet retained the old assumption and marked it historical.');
    peer=await startBrowser(app.base+'/',1170,810);
    await peer.waitFor('live?.ready&&s.revision===6');
    await peer.key('z',2);
    await wait(`s.revision===7 && playing.index===1 && !!$('[data-assumption=current]')`);
    assert.deepEqual(await ev('doc()'),rhs);
    await tap('[data-act=compareStep]');await wait(`dialog.open && !!$('#stepAssumption [data-assumption=current]')`);
    await peer.key('y',2);
    await wait(`s.revision===8 && !!$('#stepAssumption [data-assumption=changed]')`);
    assert.deepEqual(await ev('doc()'),rhs);assert.deepEqual(await ev('s.doc'),revised);
    await close();await b.key('Escape');await wait('!playing&&!preview');
    assert.deepEqual(await ev('s.doc'),revised);assert.equal(fs.readFileSync(clip,'utf8'),bytes);
    assert.deepEqual(peer.errors,[]);
    log('PASS · Peer Undo and Redo at r7 and r8 refreshed the assumption while replay and Compare stayed open. Escape returned to the revised board, with the original saved clip byte-for-byte intact.');
    const old=structuredClone(raw);delete old.steps[0].axiom.basis;
    const legacyFile=path.join(downloads,'legacy.json');
    fs.writeFileSync(legacyFile,JSON.stringify(old));
    await b.openJSON(legacyFile);await wait(`playing?.index===0 && !!${past}`);
    assert.equal(await ev('playing.events[0].axiom.basis.left.steps.length'),2);
    await b.resize(390,844);await delay(240);
    assert.equal(await ev(`$('#drawer .scroll').scrollWidth<=$('#drawer .scroll').clientWidth+1`),true);
    await b.screenshot('provenance-phone');
    await b.key('Escape');await wait('!playing');await b.resize(1460,960);await delay(210);
    const modified=structuredClone(raw);modified.steps[0].axiom.basis=T.basis(revised,changed);
    const bad=path.join(downloads,'tampered.json');fs.writeFileSync(bad,JSON.stringify(modified));
    await b.openJSON(bad);await wait(`playing?.index===0`);await tap('[data-act=forward]');
    await wait(`playing.index===1 && !!$('.playCaption .exploratory')`);
    assert.equal(await ev('!!playing.events[0].axiom'),false);
    await b.key('Escape');await wait('!playing');assert.deepEqual(await ev('s.doc'),revised);
    assert.deepEqual(b.errors,[]);
    log('PASS · A legacy file recovered the old equation on a phone-width viewport. A forged replacement basis was downgraded to exploratory.');
    fs.copyFileSync(clip,path.join(runDir,'Recorded-idempotence.weave-recording.json'));
    fs.writeFileSync(path.join(runDir,'Changed-idempotence.weave.json'),drawingBytes);
  }catch(e){
    if(b){
      console.error(await ev(`({revision:s.revision,title:s.doc.title,drawer,selected,playing:playing?.index,message:$('#message').textContent,panel:$('#drawer').innerText.slice(0,260),dialog:dialog.open&&dialog.innerText.slice(-180)})`),b.errors);
      await b.screenshot('provenance-error');
    }
    throw e;
  }finally{await stop();}
}
test().catch(e=>{console.error(e);process.exitCode=1;});
