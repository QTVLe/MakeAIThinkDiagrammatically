'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {startBrowser,delay,runDir}=require('./browser.cjs'),{launch}=require('../server.cjs');
const {client}=require('./collaboration.cjs');
const M=require('../model'),G=require('../geometry'),J=require('../journal'),R=require('../rules');
const T=require('../theory'),V=require('../verification'),Tape=require('../recording');
const word=['A','A','A','B'];
function identities(){
  let d=T.drawSide(M.sample('empty'),T.identity(word),'Parallel identities',165);
  for(const [i,w] of d.math.wires.entries()){
    const a=d.geometry.nodes[w.from[0]],b=d.geometry.nodes[w.to[0]];
    a.y=-150+i%2*18;b.y=155-(i===3?21:0);
    if(i<2){
      b.x+=i?47:18;
      let ps=G.points(d,w);
      for(const [t,x] of [[.25,i?-21:29],[.6,i?-44:13]])ps=G.knots(a,b,G.pull(ps,t,x,0));
      d=M.apply(d,{type:'reshape',id:w.id,bends:G.offsets(ps)});
    }
  }
  assert.deepEqual(G.inspect(d).issues,[]);
  return d;
}
function swap(d,i=0,j=1,sides=['inputs','outputs']){
  const x=M.clone(d);
  for(const side of sides){
    const a=x.math[side];[a[i],a[j]]=[a[j],a[i]];
  }
  return x;
}
const d=identities(),legacy=swap(d),mixed=swap(d,2,3);
const edit=(s,commands)=>J.dispatch(s,{type:'edit',commands,revision:s.revision},'human',R.apply);
function check(){
  const {proof}=V.compare(d,d);
  assert.equal(V.inspect(legacy).valid,true);
  assert.equal(V.against(proof,legacy).current,false);
  assert.throws(()=>V.bind(proof,legacy,d,'verified'),/pictured/);
  assert.equal(V.compare(legacy,d).status,'unknown');
  assert.equal(R.decide(legacy,d).status,'unknown');
  assert.deepEqual(G.orderChange(legacy).ids,[...d.math.inputs.slice(0,2),...d.math.outputs.slice(0,2)]);
  for(const raw of [legacy,swap(d,0,2,['outputs']),swap(d,0,1,['inputs'])]){
    const live=J.start(raw);
    assert.deepEqual(live.doc,d);assert.equal(live.reviewOrder,undefined);
    assert.deepEqual(live.doc.geometry,raw.geometry);
    const e={revision:1,before:d,after:raw,kind:'verified',actor:'ai',action:'edit'};
    const restored=Tape.restore({doc:raw,past:[e],events:[e],future:[],revision:1});
    assert.deepEqual(restored.doc,d);assert.equal(restored.events[0].kind,'exploratory');
    for(const type of ['undo','redo']){
      J.dispatch(restored,{type,revision:restored.revision});assert.deepEqual(restored.doc,d);
    }
  }
  const a=M.apply(M.sample('empty'),[{type:'generator',id:'p',label:'p',inputs:['A'],outputs:['A']},
    {type:'generator',id:'q',label:'q',inputs:['A'],outputs:['A']}]);
  const pq=T.drawSide(a,{inputs:['A','A'],steps:[{at:0,generator:'p'},{at:1,generator:'q'}],outputs:['A','A']},'Different boxes',168);
  assert.equal(J.reconcile(swap(pq)).safe,false);
  for(const raw of [mixed,swap(pq)]){
    const s=J.start(raw);
    assert.deepEqual(s.doc.math,raw.math);assert.equal(G.orderChange(s.doc),null);
    assert.deepEqual(s.reviewOrder.geometry,raw.geometry);assert.equal(G.orderChange(s.reviewOrder),null);
    const before=J.start(d);
    assert.throws(()=>edit(before,[{type:'load',document:raw}]),/trade places/);
    assert.equal(before.revision,0);assert.deepEqual(before.doc,d);
  }
  const invalid={type:'order',inputs:legacy.math.inputs,outputs:legacy.math.outputs};
  assert.throws(()=>edit(J.start(d),[invalid]),/positions/);
  const tied=M.clone(d);tied.geometry.nodes[tied.math.inputs[1]].x=tied.geometry.nodes[tied.math.inputs[0]].x;
  assert.equal(V.against(proof,tied).current,false);assert.equal(R.find(tied).length,0);
  console.log('PASS Identity-only repair preserves every point. Labels, evidence and restart cannot hide exchanged ends. Mixed objects and distinct processes need a choice.');
}
(async()=>{
  check();fs.mkdirSync(runDir,{recursive:true});
  const dir=fs.mkdtempSync(path.join(runDir,'order-'));
  const app=await launch({port:0,folder:dir}),cli=client(path.basename(dir)),b=await startBrowser(app.base+'/');
  const {click,drag,key,world,waitFor,evaluate:ev,screenshot}=b;
  const applied=n=>waitFor('s.revision==='+n+'&&!live.pending&&!Motion.active');
  const load=async(source,name)=>{
    const file=path.join(dir,name+'.json');fs.writeFileSync(file,JSON.stringify(source));
    await b.openJSON(file);
  };
  const inspect=async(expected)=>{
    const value=await cli.call('get_diagram',{geometry:true});
    const report=await cli.call('get_verification',{revision:value.revision});
    assert.deepEqual(value.document,expected);assert.deepEqual(await ev('s.doc'),expected);
    for(const side of ['input','output']){
      const ids=await ev("Array.from(board.querySelectorAll('.piece."+side+"')).sort((a,b)=>a.getScreenCTM().e-b.getScreenCTM().e).map(e=>e.dataset.key)");
      assert.deepEqual(ids,value.math[side+'s']);
      assert.deepEqual(ids,expected.math[side+'s']);
    }
    assert.equal(report.drawing,'clear');assert.deepEqual(report.term,T.identity(word));
  };
  try{
    await cli.init();await waitFor('live?.ready');
    await load(legacy,'legacy');await applied(1);await inspect(d);await screenshot('boundary-identities');
    const downloads=fs.mkdtempSync(path.join(dir,'saved-'));
    await b.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
    await click('#save');for(let i=0;i<70&&!fs.readdirSync(downloads).some(f=>f.endsWith('.json'));i++)await delay(50);
    const saved=path.join(downloads,fs.readdirSync(downloads).find(f=>f.endsWith('.json')));
    assert.deepEqual(JSON.parse(fs.readFileSync(saved,'utf8')),d);
    await load(mixed,'mixed');await waitFor('dialog.open&&!!$("#keepOrder")');
    await delay(180);await screenshot('boundary-choices');
    assert.equal(await ev('s.revision'),1);await click('#keepOrder');await applied(2);
    assert.deepEqual(await ev('s.doc.math'),mixed.math);
    await b.openJSON(saved);await applied(3);await inspect(d);
    const x=d.geometry.nodes[d.math.outputs[1]].x+26,id=d.math.outputs[0],p=d.geometry.nodes[id];
    const move={type:'move',id,x,y:p.y};
    for(const cmd of [move,{type:'order',inputs:legacy.math.inputs,outputs:legacy.math.outputs}]){
      await assert.rejects(cli.call('edit_diagram',{revision:3,commands:[cmd]}),/trade places|positions/);
    }
    await inspect(d);assert.equal(await ev('s.revision'),3);
    await drag(world(p.x,p.y),world(x,p.y),1);
    await waitFor('dialog.open&&!!document.querySelector("[data-boundary-review]")');
    await inspect(d);await delay(200);await screenshot('boundary-repeated');
    await click('dialog [type=submit]');await applied(4);
    const other=await cli.call('get_diagram',{geometry:true});
    assert.deepEqual(other.math.outputs,swap(d).math.outputs);assert.equal(other.verification.drawing,'attention');
    assert.equal(G.orderChange(other.document),null);
    await key('z',2);await applied(5);await inspect(d);
    await key('y',2);await applied(6);assert.deepEqual(await ev('s.doc'),other.document);
    await key('z',2);await applied(7);await inspect(d);
    await assert.rejects(cli.call('edit_diagram',{revision:3,commands:[move]}),/Stale/);
    const order=G.order(M.apply(d,move));
    await cli.call('edit_diagram',{revision:7,commands:[move,order]});
    await waitFor('live.proposal');await inspect(d);
    await click('#review [data-act=reject]');await waitFor('!live.proposal');await inspect(d);
    assert.deepEqual(b.errors,[]);
    console.log('PASS The SVG x order, saved JSON, reopened file, undo, redo and scripted MCP match. Old drawing review, stale and inconsistent writes and rejection leave the live diagram protected.');
  }catch(e){
    console.error(e.message.slice(0,500),e.stack?.split('\n').slice(-4),b.errors,await ev('({r:s.revision,status:report.status,notice:$("#message").textContent,dialog:dialog.open&&dialog.innerText.slice(-220)})'));
    await screenshot('boundary-error');process.exitCode=1;
  }finally{cli.close();await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
