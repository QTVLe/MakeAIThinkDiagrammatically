'use strict';
// Regression tests for the 2.10 playtest. All drawings and user profiles are temporary.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFile}=require('node:child_process'),{promisify}=require('node:util');
const {root,runDir,startBrowser,delay}=require('./browser.cjs');
const {launch}=require('../server.cjs');
const {openOffline,download}=require('../packaging/check-editor.cjs');
const {files,sha}=require('../packaging/render.cjs');
const print=(...a)=>console.log('PASS',...a);
const F='#drawing [data-key="F"]',G='#drawing [data-key="G"]';
const file=path.join(root,'Weave-Lab.html');
async function offline(){
  assert.equal(sha(fs.readFileSync(file)),sha(files().offline),'Run the offline build and refresh Weave-Lab.html');
  const b=await openOffline(file,1280,800);
  const {evaluate:ev,waitFor,click,drag,world,key,mouse,at}=b;
  const select=async()=>{await click(F);await click(G,8);await waitFor("!!$('#context .labPeek')");};
  try{
    const original=await ev('s.doc'),c=original.geometry.nodes.beta;
    await select();await click('#context .labPeek');await waitFor("dialog.open&&!!$('.labPair')");
    assert.equal(await ev('s.revision'),0);
    await key('Escape');await waitFor('!dialog.open');await delay(175);
    const start=await at(F),end=await world(c.x,c.y);
    await mouse('mouseMoved',start);await mouse('mousePressed',start,1);await mouse('mouseMoved',end,1);
    await waitFor("gesture?.rewrite?.rule==='naturality'");
    await key('Escape');await mouse('mouseReleased',end);await key('Escape');
    assert.equal(await ev('s.revision'),0);assert.deepEqual(await ev('s.doc'),original);await delay(390);
    const positions=[[F,0,0],[G,0,0],[F,-124,0],[G,124,0],[F,-16,-8],[G,16,-8],[F,16,10],[G,-16,10],[F,0,120],[G,-124,0]];
    const free=[[F,-307,-102],[G,335,-120],[G,0,0,1]];
    for(const [index,[selector,x,y,modifier=0]] of [...positions,...free].entries()){
      await select();await drag(selector,world(c.x+x,c.y+y),modifier,9);
      const expected=index<positions.length?'verified':index===positions.length+1?'geometry':'exploratory';
      assert.equal(await ev('s.events.at(-1).kind'),expected,JSON.stringify([selector,x,y,modifier]));
      if(await ev('Motion.active'))await key('Escape');
      await key('z',2);if(await ev('Motion.active'))await key('Escape');
      await key('Escape');assert.deepEqual(await ev('s.doc'),original);await delay(65);
    }
    // A rapid Shift-selection and re-click must not edit the generator.
    await click(F);await click(G,8);await click(F);
    assert.equal(await ev('dialog.open'),false);assert.deepEqual(await ev('selected'),['F']);
    await key('Escape');await click(F);await click(F);
    await waitFor('dialog.open');await key('Escape');await key('Escape');
    assert.deepEqual(await ev('s.doc'),original);
    print('Ten slides through or past the crossing, three free gestures, exact Undo and intentional double-click only');
    await click('#document');await delay(220);await click('[data-act=new]');await waitFor('!Motion.active');
    const place=async(q,x,y)=>{await drag(q,world(x,y));return ev('s.doc.math.nodes.at(-1).id');};
    const f=await place('[data-place=box][data-id=f]',-110,-115);
    const cross=await place('[data-place=braid][data-sign="-1"]',0,60);
    const port=(id,side,i=0)=>`[data-port="${side}:${id}:${i}"]`;
    async function connect(source,target){
      const a=await at(source),z=await at(target);
      await mouse('mouseMoved',a);await mouse('mousePressed',a,1);await mouse('mouseMoved',z,1);
      const hint=await ev("$('#overlay').textContent");await mouse('mouseReleased',z);return hint;
    }
    await drag(port(cross,'from',1),world(174,238));
    assert.match(await connect(port(f,'from'),port(cross,'to')),/Type mismatch · A′ ≠ A/);
    assert.equal(await ev(`M.node(s.doc,'${cross}').types[0]`),'A');
    for(let i=0;i<2;i++){await key('z',2);await waitFor('!Motion.active');}
    assert.match(await connect(port(cross,'to'),port(f,'from')),/Strand takes A′/);
    assert.equal(await ev(`M.node(s.doc,'${cross}').types[0]`),'Ap');
    assert.equal(await ev(`M.node(s.doc,'${cross}').sign`),-1);
    print('Correct distinction between unbound and incompatible strands');
    assert.deepEqual(b.errors,[]);
  }finally{await b.close();}
}
async function shared(){
  fs.mkdirSync(runDir,{recursive:true});
  const folder=fs.mkdtempSync(path.join(runDir,'room-'));
  const app=await launch({port:0,folder});
  let b,peer;
  try{
    b=await startBrowser(app.base+'/',1280,800);
    const {click,evaluate:ev,waitFor,key}=b;
    await waitFor('live?.ready');const initial=await ev('s.doc');
    await promisify(execFile)(process.execPath,['demo.cjs'],{cwd:root,env:{...process.env,WEAVE_TEST_PROFILE:path.basename(folder)},windowsHide:true,timeout:16000});
    await waitFor('!!live.proposal');await click('#review [data-act=preview]');await waitFor('!!preview');
    const proposal=await ev('preview');assert.notDeepEqual(proposal.math,initial.math);
    await b.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:folder});
    await key('s',2);await waitFor("dialog.open&&!!$('.labCheck')");await delay(240);
    const saved=await download(b,folder,'.weave.json','dialog [type=submit]');
    assert.deepEqual(JSON.parse(fs.readFileSync(saved,'utf8')),initial);
    assert.equal(await ev('s.revision'),0);assert.deepEqual(await ev('preview'),proposal);
    await click('#review [data-act=reject]');await waitFor('!preview&&!live.proposal');
    print('Save exports the live drawing and leaves the proposal pending');
    peer=await startBrowser(app.base+'/',1180,740);await peer.waitFor('live?.ready');
    const both=async n=>{
      const check=`s.revision===${n}&&!live.pending&&!Motion.active`;
      await waitFor(check);await peer.waitFor(check);
      assert.deepEqual(await ev('s.doc'),await peer.evaluate('s.doc'));
    };
    await click(F);await click(G,8);await click('#context .labPeek');await delay(225);
    await peer.drag(G,peer.world(165,-127));await both(1);
    await click('dialog [type=submit]');await waitFor("dialog.open&&$('#error').innerText.includes('changed')");
    await key('Escape');await key('z',2);await waitFor("dialog.open&&dialog.innerText.includes('Undo for everyone')");await delay(230);
    await peer.drag(F,peer.world(-155,-120));await both(2);
    await click('dialog [type=submit]');await waitFor("dialog.open&&$('#error').innerText.includes('changed')");
    await key('Escape');await peer.key('z',2);await both(3);
    await key('z',2);await waitFor("dialog.open&&dialog.innerText.includes('Undo for everyone')");await delay(230);
    await click('dialog [type=submit]');await both(4);assert.deepEqual(await ev('s.doc'),initial);
    print('Stale move and stale shared Undo rejected. Reviewed Undo restores both tabs');
    assert.deepEqual(b.errors,[]);assert.deepEqual(peer.errors,[]);
  }finally{if(peer)await peer.close();if(b)await b.close();await app.close();}
}
(async()=>{await offline();await shared();})().catch(e=>{console.error(e.stack);process.exitCode=1;});
