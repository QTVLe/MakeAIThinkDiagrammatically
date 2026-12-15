'use strict';
const assert=require('node:assert/strict');
const M=require('../model.js'),G=require('../geometry.js'),K=require('../kernel.js'),R=require('../rules.js');
const {startBrowser,delay}=require('./browser.cjs');
const slide=(d,dir,i)=>R.apply(d,{type:'rewrite',id:'slide:'+dir+':beta:'+i});
function verify(){
  for(const sign of [1,-1])for(const first of [0,1]){
    let d=M.sample();
    M.node(d,'beta').sign=sign;
    d=R.apply(d,{type:'pull',id:'wa',t:.48,dx:-52,dy:0});
    const original=M.clone(d),both=slide(d,'down','01').document;
    for(const dir of ['down','up']){
      for(const i of [first,1-first]){
        const prev=d,other=i?'F':'G',step=slide(d,dir,i);
        d=step.document;
        const check=K.check(step.proof),w=step.proof.steps[0];
        assert.equal(check.valid,true);assert.equal(w.rule.law,'naturality');
        assert.equal(w.rule[i?'g':'f'],i?'g':'f');assert.equal(w.rule[i?'f':'g'],null);
        assert.equal(w.reverse,dir==='up');assert.equal(w.rule.sign,sign);
        assert.deepEqual(d.geometry.nodes[other],prev.geometry.nodes[other]);
        assert.deepEqual(d.geometry.wires.wa,original.geometry.wires.wa);
        assert.deepEqual(G.inspect(d).issues,[]);
        for(const id of [...d.math.inputs,...d.math.outputs])assert.deepEqual(d.geometry.nodes[id],original.geometry.nodes[id]);
        assert.equal(M.node(d,'beta').sign,sign);
      }
      assert.deepEqual(d.math,dir==='down'?both.math:original.math);
    }
  }
  console.log('PASS Both signs, both orders and both directions. Each single slide has a checked identity factor and keeps the spectator, manual input bend and all four outside ends.');
}
async function browse(){
  const b=await startBrowser(process.argv[2],1370,852);
  const {evaluate:ev,waitFor,world,click,drag,key,at,mouse,screenshot}=b;
  const pen=(type,p,buttons=1)=>b.send('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:'left',buttons,
    pointerType:'pen',force:buttons?.54:0,tiltX:24,tiltY:10,clickCount:type==='mouseMoved'?0:1});
  const state=()=>ev('s.doc'),frame=()=>ev(`(()=>{
    const boxes=['F','G'].map(id=>{
      const rect=document.querySelector('[data-key="'+id+'"] rect.box');
      const local=rect.getCTM(),root=$('#drawing').getCTM();
      const p=root.inverse().multiply(local);
      return [p.e,p.f];
    });
    return {boxes,t:gesture?.flow?.t,ready:gesture?.rewrite?.id,rev:s.revision,
      finite:!($('#drawing').innerHTML.match(/NaN|Infinity/)),bad:$('#status').classList.contains('warn')};
  })()`);
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const f='[data-key=F]',g='[data-key=G]';
  try{
    await click('#learnShortcut');await click('[data-act=startLesson][data-id=naturality]');
    await waitFor('lessonStage()?.step===1');await delay(200);
    const w=await at('[data-key=wa] .hit');
    await drag(w,{x:w.x-46,y:w.y});
    await waitFor('lessonStage()?.step===2');
    const init=await state(),rev=await ev('s.revision');
    await drag(world(-201,-184),world(198,-55));await waitFor('lessonStage()?.step===3');
    const start=await at(f),z=await ev('view.z'),to=dy=>({x:start.x,y:start.y+z*dy});
    await mouse('mousePressed',start,1);
    let last=await frame(),worst=0,mid;
    for(let dy=4;dy<=212;dy+=4){
      await mouse('mouseMoved',to(dy),1);
      const now=await frame();
      assert.ok(now.finite&&!now.bad);assert.equal(now.rev,rev);assert.ok(now.t>0&&now.t<1);
      for(let i=0;i<2;i++){
        const step=dist(last.boxes[i],now.boxes[i]);
        worst=Math.max(worst,step);
        assert.ok(step<18,'A box jumped '+step+' on the way through');
        assert.ok(now.boxes[i][1]>=last.boxes[i][1]-.01);
      }
      if(dy===120){mid=now;await screenshot('slide-mid-pair');}
      last=now;
    }
    assert.equal(last.ready,'slide:down:beta:01');
    assert.deepEqual(await state(),init);
    await mouse('mouseMoved',to(120),1);
    assert.deepEqual((await frame()).boxes,mid.boxes);
    await mouse('mouseMoved',to(90),1);
    await mouse('mouseReleased',to(90));
    await waitFor('!Motion.active');assert.deepEqual(await state(),init);assert.equal(await ev('s.revision'),rev);
    await mouse('mousePressed',start,1);await mouse('mouseMoved',to(210),1);
    await key('Escape');await mouse('mouseReleased',to(210));assert.deepEqual(await state(),init);
    await click(world(-225,0));
    console.log('PASS Measured 53 SVG positions during a two-box pull. Largest travel per four-unit pointer step '+worst.toFixed(2)+'. Reverse, early release and Escape leave history untouched.');
    const one=async(id,dir,stylus=false)=>{
      const a=await at(id),sign=dir==='down'?1:-1;
      const pre=await state(),before=await frame(),prev=before.rev,other=id===f?1:0;
      const action=stylus?pen:mouse;
      const {x,y}=pre.geometry.nodes.beta,target=await world(x,y+sign*38);
      const point=t=>({x:a.x+(target.x-a.x)*t,y:a.y+(target.y-a.y)*t});
      await action('mousePressed',a,1);
      let last=before;
      for(let i=1;i<=20;i++){
        await action('mouseMoved',point(i/20),1);
        const now=await frame();
        assert.equal(now.rev,prev);assert.ok(now.finite&&!now.bad);
        assert.ok(dist(now.boxes[other],before.boxes[other])<.05,'spectator moved');
        if(i===14)await screenshot('slide-'+(other?'f':'g')+'-'+dir);
        assert.ok(dist(now.boxes[1-other],last.boxes[1-other])<48);
        last=now;
      }
      assert.equal(last.ready,'slide:'+dir+':beta:'+(other?0:1));
      assert.equal(await ev('gesture.pointerType'),stylus?'pen':'mouse');
      await action('mouseReleased',target,0);
      const settled=await frame();
      assert.ok(dist(settled.boxes[1-other],last.boxes[1-other])<49,'release restarted the animation');
      await waitFor('s.revision==='+String(prev+1)+'&&!Motion.active');
      const e=await ev('s.events.at(-1)');
      assert.ok(K.check(e.proof).valid);assert.equal(e.kind,'verified');
      assert.equal(e.rewrite,last.ready);assert.deepEqual(G.inspect(await state()).issues,[]);
    };
    await one(f,'down',true);
    const first=await state();await waitFor("lessonStage()?.move==='slide:down:beta:1'");
    await screenshot('slide-second-step');
    await one(g,'down');
    await waitFor('lessonStage()?.done&&lessonStage().separate');
    assert.deepEqual((await state()).math,slide(init,'down','01').document.math);
    await screenshot('slide-both-finished');
    await click('[data-act=lessonReplay]');await waitFor('playing?.running');
    await waitFor('playing?.index===2 && !playing?.running',8000);
    await key('Escape');
    await key('z',2);await waitFor('!Motion.active');assert.deepEqual(await state(),first);
    await key('z',2);await waitFor('!Motion.active');assert.deepEqual(await state(),init);
    await one(g,'down');await one(g,'up');
    assert.deepEqual((await state()).math,init.math);
    const from=await state(),p=await at(f);
    await drag(p,{x:p.x+3*z,y:p.y+14*z});
    assert.equal(await ev('s.events.at(-1).kind'),'geometry');
    const shifted=await state();
    assert.ok(Math.abs(shifted.geometry.nodes.F.y-from.geometry.nodes.F.y-14)<1.5);
    assert.deepEqual(shifted.math,from.math);
    assert.deepEqual(b.errors,[]);
    console.log('PASS Pen and mouse single slides with a stationary neighbour, forward and reverse, no restart on release, solved exercise, two-step replay and two exact Undos.');
  }catch(e){
    console.error(e.message.slice(0,240),e.stack?.split('\n').slice(-3),b.errors,
      await ev('({r:s.revision,selected,drawer,lesson:lessonStage(),t:gesture?.flow?.t,issues:report.issues,notice:$("#message").textContent})'));
    await screenshot('slide-failure');process.exitCode=1;
  }finally{await b.close();}
}
verify();browse().catch(e=>{console.error(e);process.exitCode=1;});
