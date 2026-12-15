'use strict';
const {startBrowser,runDir,delay}=require('./browser.cjs'),{launch}=require('../server.cjs'),{client}=require('./collaboration.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const R=require('../rules.js');
(async()=>{
  fs.mkdirSync(runDir,{recursive:true});
  const folder=fs.mkdtempSync(path.join(runDir,'block-')),app=await launch({port:0,folder});
  const cli=client(path.basename(folder)),b=await startBrowser(app.base+'/');
  const {click,key,waitFor,screenshot,drag,evaluate:ev}=b;
  const item=id=>`#drawing [data-key="${id}"]`;
  try{
    await cli.init();await waitFor('live?.ready');
    await click('#document');await click('[data-act=example][data-id=block]');await waitFor('s.revision===1');
    const first=await ev('s.doc'),[r]=(await cli.call('find_rewrites')).rewrites;
    assert.equal(r.rule,'block-naturality');assert.equal(r.sign,1);
    await key('r');await delay(120);await drag(item(r.box),item(r.braid));
    await waitFor('s.revision===2&&Motion.active');
    await delay(410);await screenshot('block-during');
    assert.equal(await ev("document.querySelectorAll('#drawing .piece.box').length"),1);
    await waitFor('!Motion.active');await delay(220);await screenshot('block-after');
    const second=await ev('s.doc');assert.equal(second.math.nodes.filter(n=>n.kind==='braid').length,2);
    assert.deepEqual(second.math.inputs,first.math.inputs);
    assert.equal(R.compare(first,second).status,'equal');
    assert.equal(await ev('s.events.at(-1).kind'),'verified');
    await key('r');await waitFor('dialog.open');await delay(220);await screenshot('block-before-after');await click('dialog [data-act=close]');
    const move=(await cli.call('find_rewrites',{ids:[r.box]})).rewrites.find(v=>v.rule==='block-naturality');
    assert.equal(move.direction,'up');
    const proposal=await cli.call('animate_transformation',{revision:2,mode:'preview',steps:[{rewrite:move.id,duration:1350,pause:0}]});
    assert.equal(proposal.steps[0].kind,'verified');
    await waitFor('live.proposal');await click('#review [data-act=accept]');
    await waitFor('s.revision===3&&Motion.active');await waitFor('!live.run&&!Motion.active');
    const current=await cli.call('get_diagram',{geometry:true});assert.deepEqual(current.document,await ev('s.doc'));
    assert.equal(R.compare(first,current.document).status,'equal');assert.equal(current.math.nodes.filter(n=>n.kind==='braid').length,1);
    const recording=require('../recording.js').pack(await ev('s.events.slice(1)'));
    assert.deepEqual(require('../recording.js').unpack(recording).map(e=>e.kind),['verified','verified']);
    fs.writeFileSync(path.join(runDir,'Merge-naturality.weave-recording.json'),JSON.stringify(recording,null,2)+'\n');
    await key('z',2);await waitFor('s.revision===4&&!Motion.active');assert.deepEqual(await ev('s.doc'),second);
    const c=second.math.nodes.find(n=>n.kind==='braid');
    await click(item(c.id));await key('x');await waitFor('s.revision===5');
    assert.equal((await cli.call('find_rewrites')).rewrites.some(r=>r.rule==='block-naturality'),false);
    await b.resize(1220,660);await key('h');await delay(170);
    await ev(`document.querySelector('[data-act=seek][data-index="1"]').scrollIntoView({block:'nearest'})`);
    await click('[data-act=seek][data-index="1"]');
    await waitFor('playing && playing.index===1');await delay(150);
    await click('[data-act=playPause]');
    await waitFor('playing.index===2');await delay(70);
    const visible=await ev(`(()=>{
      const b=G.bounds(doc());
      return {top:b.top*view.z+view.y,bottom:canvas.clientHeight-(b.bottom*view.z+view.y)};
    })()`);
    assert.ok(visible.top>50&&visible.bottom>45,JSON.stringify(visible));
    await screenshot('block-replay');await key('Escape');
    await waitFor('!playing');
    assert.deepEqual(b.errors,[]);

    console.log('PASS Browser dragged a two-input merge past one strand, observed one moving box and two resulting braids, MCP replayed the reverse and refused a mixed-sign chain');
  }catch(e){
    console.error(e.stack?.slice(0,560),b.errors,await ev(`({rev:s.revision,drawer,gesture:gesture?.kind,active:Motion.active,msg:$('#message').textContent})`));
    await screenshot('block-failure');process.exitCode=1;
  }finally{cli.close();await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
