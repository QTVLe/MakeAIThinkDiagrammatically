'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {launch}=require('../server.cjs'),{startBrowser,runDir,delay}=require('./browser.cjs'),{client}=require('./collaboration.cjs');
(async()=>{
  fs.mkdirSync(runDir,{recursive:true});
  const folder=fs.mkdtempSync(path.join(runDir,'inspect-')),app=await launch({port:0,folder});
  const cli=client(path.basename(folder)),b=await startBrowser(app.base+'/',1380,860);
  const {evaluate:ev,waitFor,click,key,screenshot}=b,call=cli.call;
  const tap=async sel=>{
    await ev(`document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({block:'nearest'})`);
    await click(sel);
  };
  const inspect=async()=>{
    await waitFor('live.proposal');await tap('#review [data-act=inspectPlan]');
    await waitFor('dialog.open && !!document.querySelector("#proposedStep")');await delay(220);
  };
  const plan=async rev=>{
    const r=(await call('find_rewrites')).rewrites.find(r=>r.rule==='naturality'&&r.boxes.length===2);
    return call('animate_transformation',{revision:rev,steps:[
      {rewrite:r.id,duration:850,pause:400,message:'Follow f and g through the crossing.'},
      {commands:[{type:'pull',id:'wa',t:.4,dx:-18,dy:0}],duration:350,pause:60,message:'Shape the upper wire.'},
      {commands:[{type:'flip',id:'beta'}],duration:400,pause:0,message:'<note> New crossing sign.'}
    ]});
  };
  let peer;
  try{
    await cli.init();await waitFor('live?.ready');
    peer=await startBrowser(app.base+'/',1210,775);await peer.waitFor('live?.ready');
    await plan(0);await inspect();
    assert.deepEqual(await ev(`$$('.proposalCounts span').map(v=>v.textContent)`),['1 verified step','1 geometry step','1 construction step']);
    assert.equal(await ev(`$$('#proposedStep .diagramThumb').length`),2);
    await screenshot('review-plan');
    await click('#nextProposed');await click('#nextProposed');
    assert.equal(await ev("$('#nextProposed').disabled"),true);
    assert.match(await ev("$('#proposedStep').innerText"),/<note>/);
    assert.equal(await ev("$('#proposedStep note')"),null);assert.equal(app.room.revision,0);
    await peer.drag('#drawing [data-key=F]',peer.world(-137,-117));
    await waitFor('s.revision===1 && !dialog.open && !live.proposal');
    assert.deepEqual(await ev('s.doc'),await peer.evaluate('s.doc'));
    console.log('PASS Independently inspected proposed verified, geometric and construction steps, then a second browser invalidated the whole proposal');
    await plan(1);await b.resize(390,844);await inspect();
    await tap('#nextProposed');await screenshot('mobile-review-plan');
    assert.equal(await ev('dialog.scrollWidth<=dialog.clientWidth+1'),true);
    await tap('#approvePlan');await waitFor('live.run && !dialog.open && s.revision===2');
    await key('Escape');await waitFor('!live.run');await delay(1550);
    assert.equal(app.room.revision,2);
    assert.equal((await call('get_history')).events.at(-1).kind,'verified');
    assert.deepEqual(await ev('s.doc'),await peer.evaluate('s.doc'));
    console.log('PASS 390 px proposal review, approval and interruption after one committed step in both real tabs');
    await b.resize(1360,850);await click('#document');await tap('dialog [data-act=examples]');await tap('[data-act=theoryExample][data-id=projectors]');
    await waitFor('s.revision===3 && !live.pending');
    const [m]=(await call('find_rule_matches',{ruleId:'idempotent',direction:'forward'})).matches;
    const q=app.room.doc.math.nodes.find(n=>n.generator==='Q'),pos=app.room.doc.geometry.nodes[q.id];
    const command={type:'apply_rule',ruleId:m.ruleId,direction:m.direction,match:m.key};
    await call('animate_transformation',{revision:3,steps:[
      {commands:[command]},{commands:[{type:'move',id:q.id,x:pos.x+10,y:pos.y}]}
    ]});
    await inspect();
    assert.equal(await ev('live.proposal.kind'),'mixed');
    assert.deepEqual(await ev(`$$('.proposalCounts span').map(v=>v.textContent)`),['1 user axiom step','1 geometry step']);
    assert.match(await ev("$('#proposedStep').textContent"),/Idempotence/);
    await screenshot('review-axiom-plan');await tap('dialog [data-act=reject]');
    await waitFor('!live.proposal&&!dialog.open');
    assert.equal(app.room.revision,3);
    assert.deepEqual(b.errors,[]);assert.deepEqual(peer.errors,[]);
    console.log('PASS Mixed user axiom and geometry remain separately classified. Reject commits neither step');
  }catch(e){
    console.error(e.message.slice(0,510),e.stack?.split('\n').slice(-4),b.errors,await ev(`({rev:s.revision,proposal:live?.proposal?.id,drawer,state:live?.run,msg:$('#message').textContent,modal:dialog.open&&dialog.innerText.slice(-250)})`));
    await screenshot('review-failure');process.exitCode=1;
  }finally{cli.close();if(peer)await peer.close();await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
