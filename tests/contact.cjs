'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {startBrowser,delay,runDir}=require('./browser.cjs');
const {launch}=require('../server.cjs'),{client}=require('./collaboration.cjs');
const M=require('../model'),G=require('../geometry'),R=require('../rules'),V=require('../verification'),K=require('../kernel');

function check(){
  for(const sign of [1,-1]){
    const d=M.sample();M.node(d,'beta').sign=sign;
    const orig=V.read(d).term;
    const arcs=[0,1].map(i=>G.strand(d,M.node(d,'beta'),i));
    const before=[...d.math.wires.map(w=>G.points(d,w)),...arcs];
    const grip=G.braidGrip(d,'beta'),rest=grip.pose(0,0);
    const after=rest.math.wires.map(w=>G.points(rest,w));
    const delta=(a,b)=>Math.max(...a.flat().map(p=>Math.min(...b.map(ps=>G.nearest(ps,p).distance))));
    assert.ok(Math.max(delta(before,after),delta(after,before))<1.1);
    for(const [dx,dy] of [[22,18],[-40,19],[36,-18],[0,-65],[52,68],[-22,-15]]){
      const next=R.apply(d,{type:'pull_braid',id:'beta',dx,dy});
      assert.deepEqual(next.math,d.math);assert.deepEqual(G.inspect(next).issues,[]);
      assert.ok(next.geometry.nodes.beta.contact);
      for(const k in d.geometry.nodes)if(k!=='beta')assert.deepEqual(next.geometry.nodes[k],d.geometry.nodes[k]);
      assert.deepEqual(V.read(next).term,orig);
      assert.deepEqual(R.find(next).map(r=>r.id),['slide:down:beta:01','slide:down:beta:0','slide:down:beta:1']);
      for(const side of ['0','1']){
        const r=R.apply(next,{type:'rewrite',id:'slide:down:beta:'+side});
        assert.ok(K.check(r.proof).valid);
        const u=R.apply(r.document,{type:'rewrite',id:'slide:up:beta:'+side});
        assert.deepEqual(u.document.math,d.math);
      }
    }
    assert.throws(()=>R.apply(d,{type:'pull_braid',id:'beta',dx:1,dy:580}),/shorten/i);
    assert.throws(()=>R.apply(d,{type:'pull_braid',id:'F',dx:0,dy:0}),/crossing/i);
  }
  console.log('PASS Flexible crossing agrees with the original four arms to within 1.1 units. Both signs, external ends, signed terms, both single slides and their inverses survive the drag.');
}
async function run(){
  check();fs.mkdirSync(runDir,{recursive:true});
  const folder=fs.mkdtempSync(path.join(runDir,'braid-'));
  const app=await launch({port:0,folder});
  let b,cli;
  try{
    b=await startBrowser(app.base+'/',1240,790);cli=client(path.basename(folder));
    const {mouse,click,waitFor,screenshot,world,drag,evaluate:ev,key}=b;
    await cli.init();await waitFor('live?.ready');
    const read=()=>ev('s.doc'),start=await read();
    const changed=n=>waitFor('s.revision==='+n+'&&!live.pending&&!Motion.active');
    const p=start.geometry.nodes.beta;
    await mouse('mousePressed',await world(p.x,p.y),1);
    await mouse('mouseMoved',await world(p.x+27,p.y-18),1);
    await waitFor('!!live.lease');
    await assert.rejects(cli.call('edit_diagram',{revision:0,commands:[{type:'pull_braid',id:'beta',dx:14,dy:0}]}),/gesture/);
    assert.deepEqual(await read(),start);
    await mouse('mouseReleased',await world(p.x+27,p.y-18));
    await changed(1);
    const moved=await read(),c=moved.geometry.nodes.beta;
    assert.deepEqual(moved.math,start.math);assert.ok(c.contact);assert.deepEqual(G.inspect(moved).issues,[]);
    assert.equal(await ev('s.events.at(-1).kind'),'geometry');
    const actual=G.braidGrip(start,'beta').pose(0,0).geometry.nodes.beta;
    assert.ok(Math.abs(c.x-actual.x-27)<1.2&&Math.abs(c.y-actual.y+18)<1.2);
    assert.deepEqual((await cli.call('get_diagram',{geometry:true})).document,moved);
    await screenshot('braid-moved');
    const part={type:'pull_braid',id:'beta',dx:-55,dy:9};
    await cli.call('edit_diagram',{revision:1,commands:[part],mode:'preview'});
    await waitFor('!!live.proposal');await click('#review [data-act=preview]');await waitFor('!!preview');
    assert.deepEqual(await read(),moved);
    assert.deepEqual(await ev('preview'),R.apply(moved,part));
    await click('#review [data-act=accept]');await changed(2);
    const opposite=await read();assert.deepEqual(opposite,R.apply(moved,part));
    await assert.rejects(cli.call('edit_diagram',{revision:1,commands:[part]}),/Stale/);
    const q=opposite.geometry.nodes.beta;
    await drag('[data-key=F]',world(q.x,q.y+46));await changed(3);
    const first=await read();assert.ok(K.check(await ev('s.events.at(-1).proof')).valid);
    assert.deepEqual(first.geometry.nodes.G,start.geometry.nodes.G);
    const next=(await cli.call('find_rewrites',{ids:['G']})).rewrites.find(r=>r.id==='slide:down:beta:1');
    assert.ok(next);await cli.call('apply_rewrite',{revision:3,id:next.id,mode:'preview'});
    await waitFor('live.proposal');await click('#review [data-act=accept]');await changed(4);
    const last=await read();assert.deepEqual(last.math,R.apply(start,{type:'rewrite',id:'slide:down:beta:01'}).document.math);
    assert.deepEqual(G.inspect(last).issues,[]);
    const chain=await cli.call('get_proof',{revision:4,fromRevision:2});
    assert.ok(K.check(chain.proof).valid);assert.equal(chain.proof.steps.length,2);
    await screenshot('braid-both');
    for(const [i,d] of [first,opposite,moved,start].entries()){
      await key('z',2);await changed(i+5);assert.deepEqual(await read(),d);
    }
    await delay(150);assert.deepEqual(b.errors,[]);
    console.log('PASS Live browser and scripted MCP. A held crossing excluded concurrent edits. Real preview and approval reshaped it, stale revision failed. Human f and approved g combined into a two-step kernel certificate. Four exact Undos.');
  }catch(e){
    console.error(e.message.slice(0,300),e.stack?.split('\n').slice(-4),b?.errors,await b?.evaluate('({r:s.revision,notice:$("#message").textContent,issues:report.issues,preview:!!preview,proposal:!!live?.proposal})'));
    await b?.screenshot('braid-error');process.exitCode=1;
  }finally{cli?.close();await b?.close();await app.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
