'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {startBrowser,delay,runDir}=require('./browser.cjs');
const M=require('../model'),G=require('../geometry'),V=require('../verification'),R=require('../rules'),D=require('../duals'),K=require('../kernel');
function example(){
  const blank=M.sample('empty'),orange=D.structure(blank,'B','left');
  const one=M.apply(blank,orange.commands),purple=D.structure(one,'Bp','left');
  const seed=M.apply(one,purple.commands);
  const add=(id,kind,x,y,attrs)=>({type:'add',id,kind,x,y,...attrs});
  const join=(id,from,to)=>({type:'connect',id,from,to});
  const frame=M.apply(seed,[
    add('start','input',-43,-220,{object:'Bp'}),
    add('left','output',-175,220,{object:'Bp'}),
    add('mid','output',-55,210,{object:'Bp'}),
    add('right','output',115,215,{object:orange.other}),
    add('arch','box',55,-112,{generator:orange.cup,width:160,height:56}),
    add('G','box',-5,-5,{generator:'g'}),
    add('up','box',-74,74,{generator:purple.cup,pivot:['gout',0],width:86,height:48}),
    add('down','box',-28,150,{generator:purple.cap,width:86,height:48}),
    join('lead',['start',0],['left',0]),join('a',['arch',0],['G',0]),join('b',['arch',1],['right',0]),
    join('gout',['G',0],['down',1]),join('back',['up',1],['down',0]),join('foot',['up',0],['mid',0]),
    {type:'order_sources',order:['start','arch']}]);
  const ps=[{x:-43,y:-220},{x:-75,y:-215},{x:-155,y:-208},{x:-182,y:-204},{x:-190,y:-198},{x:-168,y:-184},{x:-156,y:-150},{x:-156,y:-102},{x:-167,y:26},{x:-175,y:195},{x:-175,y:220}];
  const leg=G.points(frame,M.wire(frame,'foot'));
  return M.apply(frame,[{type:'reshape',id:'lead',bends:G.fitted(ps)},{type:'reshape',id:'foot',bends:G.pull(leg,.6,-16,0)}]);
}
const initial=example();
const trace=Array.from({length:51},(_,i)=>G.cubic({x:-43,y:-220},{x:201,y:-246},{x:208,y:-194},{x:205,y:216},i/50));
const turn={type:'bend_wire',wire:'lead',mode:'cup',side:'right',tipX:205,tipY:216};
function nested(d){
  assert.equal(R.sound(d).status,'derived');assert.deepEqual(G.inspect(d).issues,[]);
  const out=d.math.outputs;
  assert.equal(d.math.inputs.length,0);assert.deepEqual(out,['left','mid','right','start']);
  assert.deepEqual(out.map(k=>D.level(d,M.node(d,k).object)),[{base:'Bp',power:0},{base:'Bp',power:0},{base:'B',power:-1},{base:'Bp',power:-1}]);
  const {term}=V.read(d);
  assert.equal(term.steps.length,5);assert.deepEqual(term.steps.slice(0,3),[{at:0,generator:'cup2'},{at:1,generator:'cup1'},{at:1,generator:'g'}]);
  assert.ok(!d.math.nodes.some(n=>n.kind==='braid'));
  assert.equal(d.math.objects.length,initial.math.objects.length);
  assert.equal(d.math.wires.length,initial.math.wires.length+1);
  for(const k of ['arch','up','down','G','left','mid','right'])assert.deepEqual(d.geometry.nodes[k],initial.geometry.nodes[k]);
  for(const k of ['gout','back','a','b','foot'])assert.deepEqual(d.geometry.wires[k],initial.geometry.wires[k]);
  const rule=R.find(d).find(r=>r.rule==='snake');assert.ok(rule);
  assert.ok(K.check(R.apply(d,{type:'rewrite',id:rule.id}).proof).valid);
  const p=d.geometry.nodes.start;assert.ok(Math.hypot(p.x-205,p.y-216)<2);
}
async function run(){
  assert.equal(R.sound(initial).status,'derived');
  nested(R.apply(initial,turn));nested(R.apply(initial,{...turn,stroke:trace}));
  const dir=fs.mkdtempSync(path.join(runDir,'enclose-')),file=path.join(dir,'nested.json');
  fs.writeFileSync(file,JSON.stringify(initial));
  const b=await startBrowser(process.argv[2],1230,880);
  const {drag,key,click,evaluate:ev,waitFor,screenshot,world}=b;
  const pen=(type,p,buttons=1)=>b.send('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:'left',buttons,
    pointerType:'pen',force:buttons?.46:0,tiltX:12,tiltY:15,clickCount:type==='mouseMoved'?0:1});
  try{
    await b.openJSON(file);await waitFor('s.revision===1');await key('f');await delay(200);
    assert.deepEqual(await ev('s.doc'),initial);
    await screenshot('nested-before');
    const p=initial.geometry.nodes.start;
    await drag(world(p.x,p.y),world(turn.tipX,turn.tipY),0,28);await delay(235);
    const arrow=await ev('s.doc');nested(arrow);
    assert.equal(await ev('s.events.at(-1).kind'),'construction');
    await key('Escape');await screenshot('nested-arrow');
    await key('z',2);assert.deepEqual(await ev('s.doc'),initial);
    await click('[data-act=ink]');
    const pts=await Promise.all(trace.map(p=>world(p.x,p.y)));
    await pen('mousePressed',pts[0]);assert.equal(await ev('gesture.anchor.end'),'start');
    for(const q of pts.slice(1))await pen('mouseMoved',q);
    await pen('mouseReleased',pts.at(-1),0);await delay(200);
    const ink=await ev('s.doc');nested(ink);
    assert.deepEqual(ink.math,arrow.math);
    await key('v');await key('Escape');await screenshot('nested-pen');
    await key('z',2);assert.deepEqual(await ev('s.doc'),initial);
    await key('y',2);assert.deepEqual(await ev('s.doc'),ink);
    const tip=ink.geometry.nodes.turn1;
    await drag(world(tip.x,tip.y),world(tip.x+21,tip.y-19));
    const lifted=await ev('s.doc');nested(lifted);
    assert.deepEqual(lifted.math,ink.math);assert.equal(await ev('s.events.at(-1).kind'),'geometry');
    assert.ok(Math.abs(lifted.geometry.nodes.turn1.y-tip.y+19)<1);
    await key('z',2);assert.deepEqual(await ev('s.doc'),ink);
    await key('z',2);await click('[data-act=ink]');
    const label=await b.at('[data-key=start] text');
    await pen('mousePressed',label);assert.equal(await ev('gesture.anchor.end'),'start');
    for(const q of pts.slice(1))await pen('mouseMoved',q);
    await pen('mouseReleased',pts.at(-1),0);await delay(120);nested(await ev('s.doc'));
    await key('z',2);assert.deepEqual(await ev('s.doc'),initial);
    const reverse=pts.slice().reverse();await pen('mousePressed',reverse[0]);
    for(const q of reverse.slice(1))await pen('mouseMoved',q);
    await pen('mouseReleased',reverse.at(-1),0);await delay(120);nested(await ev('s.doc'));
    assert.deepEqual(b.errors,[]);
    console.log('PASS Arrow and stylus enclosed a state, a morphism and a snake. Identical ordered graph, correct dual, no crossing or extra object. Undo, redo and kernel-checked inner contraction.');
  }catch(e){
    console.error(e.message.slice(0,400),e.stack?.split('\n').slice(-4),b.errors,await ev('({r:s.revision,status:report.status,issues:report.issues,notice:$("#message").textContent,dialog:dialog.open&&dialog.innerText.slice(-220),view})'));
    await screenshot('nested-error');process.exitCode=1;
  }finally{await b.close();}
}
fs.mkdirSync(runDir,{recursive:true});
run().catch(e=>{console.error(e);process.exitCode=1;});
