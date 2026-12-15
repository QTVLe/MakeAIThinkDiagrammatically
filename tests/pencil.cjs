'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {startBrowser,delay,runDir}=require('./browser.cjs');
const M=require('../model'),G=require('../geometry'),V=require('../verification'),R=require('../rules'),D=require('../duals'),S=require('../strands'),T=require('../theory'),K=require('../kernel');
function capScene(){
 const line=T.drawSide(M.sample('empty'),T.identity(['A']),'Left turn',168);
 const end=line.math.outputs[0],start=line.math.inputs[0];
 line.geometry.nodes[start].y=-141;line.geometry.nodes[end].y=124;
 const cap=R.apply(line,{type:'bend_wire',wire:line.math.wires[0].id,mode:'cap',side:'left',span:102,tipY:-10});
 return {cap,end,start};
}
const scene=capScene(),d=scene.cap,endId=scene.end,lead=d.math.wires.find(w=>w.from[0]===endId);
const trace=[...Array.from({length:21},(_,i)=>G.cubic({x:-102,y:-10},{x:-68,y:-53},{x:86,y:-68},{x:103,y:-43},i/20)),...Array.from({length:27},(_,i)=>G.cubic({x:103,y:-43},{x:124,y:-7},{x:159,y:61},{x:175,y:112},(i+1)/27))];
const cmd={type:'bend_wire',wire:lead.id,side:'right',mode:'cup',tipX:175,tipY:112,span:277,stroke:trace};
function dotted(){
 const ps=G.resample(trace);
 return M.apply(d,[
  {type:'add',kind:'input',id:'loose',object:M.node(d,endId).object,x:ps[0].x,y:ps[0].y},
  {type:'add',kind:'output',id:'new',object:M.node(d,endId).object,x:ps.at(-1).x,y:ps.at(-1).y},
  {type:'connect',id:'dotted',from:['loose',0],to:['new',0],bends:G.offsets(ps)}
 ]);
}
function checked(board,sign){
  assert.equal(R.sound(board).status,'derived');assert.deepEqual(G.inspect(board).issues,[]);
  const {term,signature}=V.read(board);
  assert.deepEqual(term.inputs,['A']);assert.equal(term.outputs.length,1);
  assert.deepEqual(D.level(board,term.outputs[0]),{base:'A',power:-2});
  assert.equal(M.label(board,term.outputs[0]),'Aᴸᴸ');
  const beta=board.math.nodes.filter(n=>n.kind==='braid');
  assert.equal(beta.length,1);assert.equal(beta[0].sign,sign);
  assert.equal(K.compare(signature,T.identity(['A']),term).status,'unknown');
  assert.deepEqual(board.geometry.nodes.turn1,d.geometry.nodes.turn1);
  assert.deepEqual(board.geometry.nodes[scene.start],d.geometry.nodes[scene.start]);
  const p=board.geometry.nodes[endId];
  assert.ok(Math.hypot(p.x-175,p.y-112)<2,'The new tip should follow the last sample');
  const crossing=board.geometry.nodes[beta[0].id];
  assert.ok(Math.hypot(crossing.x,crossing.y+51)<22);
}
async function run(){
  const broken=dotted();
  assert.equal(R.sound(broken).status,'unknown');assert.ok(G.inspect(broken).badWires.has('dotted'));
  checked(S.continuedStroke(broken).after,-1);
  const invalid=M.apply(broken,{type:'move',id:'loose',x:-127,y:-10});
  assert.equal(S.continuedStroke(invalid),null);
  const turn=D.gestureCommand(d,cmd);assert.equal(turn.around,'over');
  checked(R.apply(d,turn),-1);checked(R.apply(d,{...turn,around:'under'}),1);
  const dir=fs.mkdtempSync(path.join(runDir,'pencil-'));
  const b=await startBrowser(process.argv[2],1194,834);
  const {key,click,evaluate:ev,waitFor,screenshot,world}=b;
  const load=async(doc,name)=>{
    const file=path.join(dir,name+'.json');fs.writeFileSync(file,JSON.stringify(doc));
    const r=await ev('s.revision');
    await b.openJSON(file);await waitFor('s.revision>'+r+'&&!Motion.active');
    await key('f');await delay(180);
  };
  const pen=(type,p,buttons=1)=>b.send('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:'left',buttons,
    pointerType:'pen',force:buttons?.49:0,tiltX:-16,tiltY:6,clickCount:type==='mouseMoved'?0:1});
  async function draw(){
    if(await ev('tool!=="ink"'))await click('[data-act=ink]');
    const pts=await Promise.all(trace.map(p=>world(p.x,p.y)));
    await pen('mousePressed',pts[0]);assert.equal(await ev('gesture.anchor.end'),endId);
    for(const q of pts.slice(1))await pen('mouseMoved',q);
    await pen('mouseReleased',pts.at(-1),0);await delay(155);
  }
  try{
    await load(d,'first');await draw();
    const ink=await ev('s.doc');checked(ink,-1);
    await key('v');await key('Escape');await screenshot('pencil-double');
    await key('z',2);assert.deepEqual(await ev('s.doc'),d);
    await ev('StrandUI.settings.over=false');await draw();
    await waitFor('dialog.open&&!!$("#strokePreview")');assert.deepEqual(await ev('s.doc'),d);
    await click('[data-pass=under]');await click('dialog [type=submit]');await delay(135);checked(await ev('s.doc'),1);
    await key('v');await key('Escape');await load(broken,'duplicate');await screenshot('pencil-duplicate');
    await click('#drawing [data-fix-wire=dotted]');await waitFor('dialog.open&&!!$("#strokePreview")');await delay(230);
    assert.match(await ev('dialog.innerText'),/Aᴸᴸ/);await screenshot('pencil-repair-preview');await key('Escape');
    assert.deepEqual(await ev('s.doc'),broken);
    await click('#drawing [data-hit="0"]');await waitFor('dialog.open&&!!$("#strokePreview")');
    await click('dialog [type=submit]');await delay(180);
    checked(await ev('s.doc'),-1);await screenshot('pencil-repaired');
    await key('z',2);assert.deepEqual(await ev('s.doc'),broken);
    await key('y',2);checked(await ev('s.doc'),-1);
    assert.deepEqual(b.errors,[]);
    console.log('PASS A left dual continued by pen to A double left dual. One signed braid at the stroke, original cap and pen tip fixed. Explicit under, old duplicate repair, cancel and undo.');
  }catch(e){
    console.error(e.message.slice(0,560),e.stack?.split('\n').slice(-4),b.errors,await ev('({r:s.revision,status:report.status,issues:report.issues,notice:$("#message").textContent,dialog:dialog.open&&dialog.innerText.slice(-220),view})'));
    await screenshot('pencil-error');process.exitCode=1;
  }finally{await b.close();}
}
fs.mkdirSync(runDir,{recursive:true});run().catch(e=>{console.error(e);process.exitCode=1;});
