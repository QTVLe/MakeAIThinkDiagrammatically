'use strict';
const assert=require('node:assert/strict');
const {startBrowser,delay}=require('./browser.cjs');
(async()=>{
  const b=await startBrowser(process.argv[2],834,1194);
  const {click,waitFor,evaluate:ev,world,key,screenshot,resize}=b;
  const fresh=async()=>{
    await click('#document');await click('[data-act=new]');await delay(170);
    await key('f');if(await ev('tool!=="ink"'))await click('[data-act=ink]');
    await waitFor('tool==="ink"');
  };
  const doc=()=>ev('s.doc'),revision=()=>ev('s.revision');
  const pen=(type,p,buttons=1)=>b.send('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:'left',buttons,
    pointerType:'pen',force:buttons?.54:0,tiltX:24,tiltY:10,clickCount:type==='mouseMoved'?0:1});
  const touch=(type,touchPoints)=>b.send('Input.dispatchTouchEvent',{type,touchPoints});
  const path=(fn,count=28)=>Array.from({length:count+1},(_,i)=>fn(i/count));
  async function stroke(points,extra){
    const [origin,x,y]=await Promise.all([world(0,0),world(1,0),world(0,1)]);
    const ps=points.map(([a,b])=>({x:origin.x+(x.x-origin.x)*a,y:origin.y+(y.y-origin.y)*b}));
    await pen('mousePressed',ps[0]);
    for(const [i,p] of ps.slice(1).entries()){
      await pen('mouseMoved',p);
      if(i===Math.floor(ps.length/2)&&extra)await extra();
    }
    await pen('mouseReleased',ps.at(-1),0);await delay(95);
  }
  const shape=(offset=0)=>path(t=>[offset+52*Math.sin(t*Math.PI*2),320*t-160]);
  const clear=async()=>{
    assert.equal(await ev('report.open.length'),0);
    assert.equal(await ev('report.status'),'Well typed');assert.equal(await ev('Verification.inspect(s.doc).valid'),true);
  };
  try{
    await b.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
    await fresh();
    const n=await revision();await stroke(shape(),async()=>{
      assert.equal(await ev('gesture?.pointerType'), 'pen');assert.equal(await revision(),n);
      const p=await world(130,30);await touch('touchStart',[{id:5,...p}]);await touch('touchCancel',[]);
      assert.equal(await ev('gesture?.pointerType'),'pen');
    });
    assert.equal(await revision(),n+1);await clear();
    const first=await doc(),w=first.math.wires[0];assert.equal(first.geometry.wires[w.id].bends.length,47);
    assert.ok(first.geometry.wires[w.id].bends.some(b=>Math.abs(b[0])>45));
    await click('[data-act=inkColor][data-id=B]');
    await stroke(path(t=>[130-260*t,300*t-150]));
    await clear();
    const crossed=await doc(),beta=crossed.math.nodes.find(n=>n.kind==='braid');
    assert.equal(beta.sign,-1);assert.deepEqual(beta.types,['A','B']);
    assert.ok(crossed.geometry.nodes[beta.id].contact);
    await screenshot('pen-crossing');await key('z',2);assert.deepEqual(await doc(),first);
    await stroke(shape(142),async()=>{await key('Escape');});assert.deepEqual(await doc(),first);
    console.log('PASS Portrait stylus, pressure events, palm cancellation isolation, hand-shaped wire, typed crossing, one-step Undo and Escape.');
    await fresh();await click('[data-act=inkColor][data-id=A]');
    await stroke(path(t=>[-95*Math.cos(t*Math.PI),-110+230*Math.sin(t*Math.PI)]));await clear();
    const cap=await doc();assert.equal(cap.math.inputs.length,2);assert.equal(cap.math.outputs.length,0);
    assert.equal(cap.math.objects.at(-1).dual.power,1);
    await screenshot('pen-turn');await key('z',2);
    await stroke(path(t=>[-95*Math.cos(t*Math.PI),110-230*Math.sin(t*Math.PI)]));await clear();
    assert.equal((await doc()).math.objects.at(-1).dual.power,-1);
    console.log('PASS Pen U-turns introduced the two different dual levels and structural maps.');
    await fresh();
    const rect=cy=>[[-64,cy-34],[64,cy-34],[64,cy+34],[-64,cy+34],[-64,cy-34]];
    for(const y of [-135,135]){
      await stroke(rect(y));await waitFor('dialog.open&&!!$("[data-ink-box]")');await delay(140);
      if(y<0)await screenshot('pen-picker');
      await click('[data-ink-box=f]');await delay(130);
    }
    let d=await doc();assert.equal(d.math.wires.length,4);
    const before=await revision();
    await stroke([[0,-65],[27,-36],[18,15],[0,65]]);
    assert.equal(await revision(),before);assert.match(await ev('$("#message").textContent'),/Cannot connect/);
    await key('z',2);await stroke([[0,-66],[17,-22],[38,50],[9,163]]);
    await clear();d=await doc();
    assert.equal(d.math.wires.length,2);assert.ok(d.math.wires.some(w=>d.geometry.wires[w.id].bends.length>0));
    console.log('PASS Drawn outlines became two morphisms. A type conflict was rejected, then a loose tip was extended with a stroke.');
    await fresh();await resize(1194,834);await delay(300);await key('f');
    const start=await revision(),p=await world(-61,-90),q=await world(10,85);
    for(const draw of [false,true]){
      if(draw)await click('[data-act=inkFinger]');
      await touch('touchStart',[{id:1,...p}]);
      await touch('touchMove',[{id:1,...q}]);await touch('touchEnd',[]);await delay(100);
      assert.equal(await revision(),start+Number(draw));await key('f');
    }
    await clear();
    const touchDoc=await doc();
    await touch('touchStart',[{id:1,...p}]);await touch('touchMove',[{id:1,...q}]);await touch('touchCancel',[]);
    await waitFor('gesture===null');assert.deepEqual(await doc(),touchDoc);
    await key('v');await waitFor('tool==="select"');
    const id=touchDoc.math.wires[0].id;
    const mid=await ev('G.points(s.doc,s.doc.math.wires[0])[24]');
    await stroke([[mid.x,mid.y],[mid.x+22,mid.y],[mid.x+50,mid.y]]);
    assert.deepEqual((await doc()).math,touchDoc.math);assert.notDeepEqual((await doc()).geometry.wires[id],touchDoc.geometry.wires[id]);
    await screenshot('pen-landscape');
    assert.deepEqual(b.errors,[]);
    console.log('PASS Landscape pan vs optional finger ink, pointercancel rollback and regular pen deformation with unchanged mathematics.');
  }catch(e){
    console.error(e,b.errors,await ev('({tool,rev:s.revision,gesture:gesture?.kind,issues:report.issues,tip:$("#message").textContent,modal:dialog.open&&dialog.innerText.slice(-180),view})'));
    await screenshot('pen-error');process.exitCode=1;
  }finally{await b.close();}
})();
