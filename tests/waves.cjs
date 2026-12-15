'use strict';
const assert=require('node:assert/strict');
const M=require('../model'),G=require('../geometry'),D=require('../duals'),R=require('../rules'),K=require('../kernel'),V=require('../verification');
const {startBrowser,delay}=require('./browser.cjs');
const curve=(n,sign=1,direction=1,span=430)=>Array.from({length:24*(n+1)+1},(_,i)=>{
  const t=i/(24*(n+1));
  return {x:direction*span*(t-.5),y:sign*122*Math.cos(t*Math.PI*(n+1))};
});
const command=stroke=>({type:'draw_bends',object:'A',stroke});
const snakes=d=>R.find(d).filter(r=>r.rule==='snake');
function check(){
  let count=0;
  for(let n=1;n<=6;n++)for(const sign of [1,-1])for(const direction of [1,-1]){
    const d=M.sample('empty'),stroke=curve(n,sign,direction,125*(n+1));
    const wave=R.apply(d,command(stroke));
    assert.deepEqual(G.inspect(wave).issues,[]);
    assert.deepEqual(R.apply(d,command(stroke)),wave);
    assert.equal(wave.math.nodes.filter(n=>n.kind==='box').length,n);
    const output=wave.math.nodes.find(n=>n.id==='end2');
    assert.equal(D.level(wave,output.object).power,n%2?-sign*direction:0);
    const all=snakes(wave);assert.equal(all.length,n-1);
    if(n===3){
      const p=wave.geometry.nodes.turn2;
      for(let dy=4;dy<=224;dy+=4){
        const staged=D.tension(wave,'turn2',p,direction*dy*.2,-sign*dy).pull(1).after;
        assert.deepEqual(G.inspect(staged).issues,[]);
        assert.deepEqual(staged.math,wave.math);
      }
      const last=D.tension(wave,'turn2',p,0,-sign*226).pull(1).after;
      for(const r of all){
        const out=R.apply(wave,{type:'rewrite',id:r.id,focus:'turn2'}).document;
        const top=out.geometry.nodes[out.math.nodes.find(n=>n.kind==='box').id];
        assert.ok(Math.abs(top.x)<.1);
        for(const k of ['turn1','turn2','turn3'])assert.ok(G.dist(last.geometry.nodes[k],top)<1.5);
      }
    }
    for(const r of all){
      const step=R.apply(wave,{type:'rewrite',id:r.id});
      assert.ok(K.check(step.proof).valid);assert.ok(K.check(V.reverse(step.proof)).valid);
      const bad=M.clone(step.proof);bad.steps[0].rule.side=r.side==='left'?'right':'left';
      assert.equal(K.check(bad).valid,false);count++;
    }
    let next=wave;
    for(let j=0;j<Math.floor(n/2);j++){
      const rule=snakes(next).at(j%2?-1:0);
      assert.ok(rule);next=R.apply(next,{type:'rewrite',id:rule.id}).document;
      assert.deepEqual(G.inspect(next).issues,[]);
    }
    assert.equal(V.read(next).term.steps.length,n%2);
  }
  const d=M.sample('empty');
  for(const sx of [1,-1])for(const sy of [1,-1]){
    const stroke=[[0,0],[22,-75],[88,-94],[177,-65],[171,-6],[130,12],[72,-3],[58,-50]]
      .map(([x,y])=>({x:x*sx,y:y*sy}));
    assert.throws(()=>R.apply(d,command(stroke)),/farther apart/);
    const sketch=R.apply(d,{...command(stroke),sketch:true});
    assert.equal(D.level(sketch,M.node(sketch,'end2').object).power,-2*sx*sy);
    assert.equal(G.inspect(sketch).status,'Exploratory');
    assert.equal(R.sound(sketch).status,'unknown');
    assert.deepEqual(R.find(sketch),[]);
  }
  assert.throws(()=>R.apply(d,command([{x:0,y:0},{x:0,y:40},{x:0,y:100}])),/turn/);
  assert.throws(()=>R.apply(d,command([{x:1,y:2},{x:0,y:Infinity},{x:2,y:2}])),/finite/);
  assert.throws(()=>R.apply(d,{...command(curve(2)),end:'missing'}),/loose/);
  assert.equal(D.peaks([{x:1,y:0},{x:2,y:9},{x:3,y:8},{x:4,y:14}],12).length,0);
  console.log('PASS 24 wave shapes through six turns, '+count+' independently checked local snake contractions, inverse certificates, side tampering and repeated reductions.');
}
async function run(){
  check();
  const b=await startBrowser(process.argv[2],834,1112);
  const {click,key,waitFor,evaluate:ev,screenshot,world,drag}=b;
  const read=()=>ev('s.doc');
  const pen=(type,p,buttons=1)=>b.send('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:'left',buttons,
    pointerType:'pen',force:buttons?.55:0,tiltX:18,tiltY:9,clickCount:type==='mouseMoved'?0:1});
  const fresh=async()=>{
    await click('#document');await click('[data-act=new]');await delay(180);await key('f');
    if(await ev('tool!=="ink"'))await click('[data-act=ink]');
    await waitFor('tool==="ink"');await click('[data-act=inkColor][data-id=A]');
  };
  async function draw(ps,hint,issues=[]){
    const origin=await world(0,0),z=await ev('view.z');
    const points=ps.map(p=>({x:origin.x+p.x*z,y:origin.y+p.y*z}));
    const rev=await ev('s.revision');
    await pen('mousePressed',points[0]);
    for(const p of points.slice(1))await pen('mouseMoved',p);
    if(hint){
      assert.ok((await ev("$('#overlay').textContent")).includes(hint));
      await screenshot('wave-trace');
    }
    assert.equal(await ev('s.revision'),rev);
    await pen('mouseReleased',points.at(-1),0);await waitFor('s.revision==='+String(rev+1));
    await delay(100);assert.deepEqual(G.inspect(await read()).issues.map(i=>i.code),issues);
  }
  try{
    await fresh();const empty=await read();
    await draw(curve(3),'3 turns');
    const wave=await read();
    assert.equal(await ev('s.events.at(-1).kind'),'construction');assert.equal(snakes(wave).length,2);
    assert.equal(D.level(wave,M.node(wave,wave.math.outputs[1]).object).power,-1);
    await screenshot('wave-ink');
    await key('v');await key('Escape');
    const dip=wave.geometry.nodes.turn2;
    await drag(world(dip.x,dip.y),world(dip.x-50,dip.y-237),0,18);
    await waitFor('!Motion.active&&s.events.at(-1).kind==="verified"');
    const flat=await read();
    assert.ok(K.check(await ev('s.events.at(-1).proof')).valid);
    assert.equal(V.read(flat).term.steps.length,1);
    assert.deepEqual(flat.math.outputs,wave.math.outputs);
    assert.ok(Math.abs(flat.geometry.nodes[flat.math.nodes.find(n=>n.kind==='box').id].x)<3);
    for(const id of wave.math.outputs)assert.deepEqual(flat.geometry.nodes[id],wave.geometry.nodes[id]);
    await screenshot('wave-arch');
    await key('z',2);await waitFor('!Motion.active');assert.deepEqual(await read(),wave);
    await key('z',2);assert.deepEqual(await read(),empty);
    await fresh();await draw([{x:-175,y:-170},{x:-175,y:-30},{x:-175,y:42}]);
    const straight=await read(),id=straight.math.outputs[0];
    const start=straight.geometry.nodes[id];
    await draw(Array.from({length:73},(_,j)=>{
      const t=j/72;
      return {x:start.x+305*t,y:start.y+87*Math.sin(2.22*Math.PI*t)};
    }),'2 turns');
    const folded=await read();assert.deepEqual(folded.math.inputs,straight.math.inputs);
    assert.deepEqual(folded.math.outputs,straight.math.outputs);
    assert.ok(M.wire(folded,straight.math.wires[0].id));
    assert.equal(snakes(folded).length,1);await screenshot('wave-anchored');
    await key('z',2);assert.deepEqual(await read(),straight);
    const top=straight.geometry.nodes[straight.math.inputs[0]];
    const point=([x,y])=>({x:top.x+x,y:top.y+y});
    const spiral=[[0,0],[7,-33],[11,-71],[42,-90],[90,-91],[142,-88],[180,-82],
      [180,-4],[153,10],[121,11],[80,-4],[65,-23],[68,-50]].map(point);
    await draw(spiral,'2 turns · Aᴸᴸ',['boundary']);
    const sketch=await read();
    assert.equal(await ev('s.events.at(-1).kind'),'exploratory');
    assert.equal(await ev('$("#status").classList.contains("warn")'),true);
    assert.equal(await ev('$("#status").textContent'),'Exploratory');
    assert.match(await ev('$("#message").textContent'),/inner end/);
    assert.equal(D.level(sketch,M.node(sketch,sketch.math.inputs[0]).object).power,-2);
    assert.deepEqual(R.find(sketch),[]);
    await screenshot('spiral-sketch');
    for(const x of [50,119]){
      await draw([spiral.at(-1),point([x,-79]),point([x,-135])]);
      const completed=await read();
      assert.equal(R.sound(completed).status,'derived');
      assert.equal(await ev('$("#status").classList.contains("warn")'),false);
      assert.equal(completed.math.nodes.filter(n=>n.kind==='braid').length,1);
      assert.deepEqual(completed.math.inputs,straight.math.inputs);
      assert.deepEqual(completed.math.outputs,straight.math.outputs);
      await screenshot('spiral-through-'+x);
      await key('z',2);assert.deepEqual(await read(),sketch);
    }
    await key('z',2);assert.deepEqual(await read(),straight);
    await draw([...spiral,point([68,-80]),point([68,-135])],'2 turns · Aᴸᴸ');
    assert.equal((await read()).math.nodes.filter(n=>n.kind==='braid').length,1);
    assert.equal(R.sound(await read()).status,'derived');
    await key('z',2);assert.deepEqual(await read(),straight);
    console.log('PASS An incomplete spiral stays exploratory until the pen crosses either shoulder. Undo restores both stages.');
    assert.deepEqual(b.errors,[]);
    console.log('PASS Portrait browser pen traced a three-turn curve in one gesture. Live hint, checked contraction to one arch, fixed ends and exact Undo. Two-turn extension kept the original strand.');
  }catch(e){
    console.error(e.message.slice(0,220),e.stack?.split('\n').slice(-3),b.errors,
      await ev('({r:s.revision,notice:$("#message").textContent,hint:$("#overlay").textContent,tool,issues:report.issues,kind:s.events.at(-1)?.kind})'));
    await screenshot('wave-failure');process.exitCode=1;
  }finally{await b.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
