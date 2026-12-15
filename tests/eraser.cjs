'use strict';
const {startBrowser,delay,runDir}=require('./browser.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const G=require('../geometry'),M=require('../model'),T=require('../theory'),D=require('../duals');
(async()=>{
  const b=await startBrowser(process.argv[2],1320,808);
  const {click,mouse,world,evaluate:ev,key,waitFor,screenshot}=b;
  fs.mkdirSync(runDir,{recursive:true});
  const read=()=>ev('s.doc'),revision=()=>ev('s.revision');
  const tool='#tools [data-act=erase]';
  const load=async d=>{
    const file=path.join(runDir,'eraser.json'),n=await revision();fs.writeFileSync(file,JSON.stringify(d));
    await b.openJSON(file);await waitFor('s.revision>'+n);await key('f');await delay(130);return read();
  };
  const clean=async()=>assert.deepEqual(G.inspect(await read()).open,[]);
  const touch=(type,points)=>b.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  const pen=(type,p,buttons=1)=>b.send('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:'left',buttons,
    pointerType:'pen',force:buttons?.56:0,clickCount:type==='mouseMoved'?0:1});
  try{
    await waitFor('typeof Eraser!=="undefined"');
    if(await ev('!!$("#share")'))assert.equal(await ev('getComputedStyle($("#share")).backgroundColor'),'rgb(32, 59, 100)');
    const initial=await read(),pos=initial.geometry.nodes.F;
    await click(tool);assert.equal(await ev('tool'),'erase');
    await click(world(pos.x,pos.y));
    assert.ok(!M.node(await read(),'F'));assert.ok(M.node(await read(),'G'));await clean();
    await waitFor('!!$("#message .undoApplied")');await delay(200);await click('#message .undoApplied');
    assert.deepEqual(await read(),initial);
    await key('Escape');assert.equal(await ev('tool'),'select');
    await key('e',8);assert.equal(await ev('tool'),'erase');
    const pair=T.drawSide(M.sample('empty'),T.identity(['A','B','Ap']),'Three strands',150);
    const start=await load(pair);
    const pts=await Promise.all(start.math.wires.map(w=>{const p=G.points(start,w)[24];return world(p.x,p.y);}));
    if(await ev('tool!=="erase"'))await click(tool);
    const mark=await revision();
    await mouse('mousePressed',pts[0],1);await mouse('mouseMoved',pts[2],1);
    assert.equal(await ev('gesture.erase.size'),3);assert.equal(await revision(),mark);
    await key('Escape');await mouse('mouseReleased',pts[2]);
    assert.deepEqual(await read(),start);
    await pen('mousePressed',pts[0]);await pen('mouseMoved',pts[1]);
    assert.equal(await ev('gesture.erase.size'),2);
    await screenshot('erase-sweep');
    await pen('mouseReleased',pts[1],0);
    assert.equal(await revision(),mark+1);assert.deepEqual((await read()).math.wires,[start.math.wires[2]]);
    await key('z',2);assert.deepEqual(await read(),start);
    await b.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
    await touch('touchStart',[{id:1,...pts[1]}]);await touch('touchStart',[{id:1,...pts[1]},{id:2,...pts[2]}]);
    await touch('touchEnd',[]);await delay(115);
    assert.deepEqual(await read(),start);
    await touch('touchStart',[{id:1,...pts[1]}]);await touch('touchEnd',[]);await delay(120);
    assert.deepEqual((await read()).math.wires,[start.math.wires[0],start.math.wires[2]]);
    await key('z',2);assert.deepEqual(await read(),start);
    await click(tool);assert.equal(await ev('tool'),'select');
    console.log('PASS Erased a morphism with no open ports, touch Undo, Shift+E, cancelled sweep, stylus sweep across two strands, single touch, pinch cancellation and one Undo per stroke.');
    const line=T.drawSide(pair,T.identity(['A']),'Arc');
    const arc=D.plan(line,{mode:'cap',side:'right',wire:line.math.wires[0].id}).after;
    const d=await load(arc),p=d.geometry.nodes.turn1;
    await click(tool);await click(world(p.x,p.y+p.height*.3775));
    assert.equal((await read()).math.nodes.length,0);await key('z',2);assert.deepEqual(await read(),d);
    await key('v');
    for(const mode of ['cup','cap']){
      const shape=D.plan(line,{mode,side:'right',wire:line.math.wires[0].id}).after;
      const generator=M.node(shape,'turn1').generator,blank=T.blankLike(shape);
      const loose=M.finish(M.apply(blank,{type:'add',kind:'box',id:'turn',generator,x:0,y:0,width:56,height:24,apex:true}),blank);
      const original=await load(loose);
      await click(tool);
      for(const w of original.math.wires){
        const ps=G.points(original,w);
        for(const q of [ps[24],w.from[0]==='turn'?ps.at(-1):ps[0]]){
          const mark=await revision();
          await click(world(q.x,q.y));
          assert.equal(await revision(),mark+1);
          assert.equal((await read()).math.nodes.length,0);
          await key('z',2);assert.deepEqual(await read(),original);
        }
      }
      await key('v');
    }
    console.log('PASS Either loose arm or tip erases the whole cup or cap with exact Undo.');
    for(const width of [320,390,768,1024]){
      await b.resize(width,940);await delay(185);
      const fits=await ev(`(()=>{const bar=$('#tools').getBoundingClientRect(),palette=$('#showPalette').getBoundingClientRect();
        const eraser=$('#tools [data-act=erase]').getBoundingClientRect();
        return bar.right<=innerWidth&&bar.left>=0&&(palette.right===0||palette.right<bar.left)&&eraser.width>=29&&eraser.height>=29;})()`);
      if(!fits)await screenshot('erase-width-'+width);
      assert.equal(fits,true,'toolbar fits '+width);
      if(width===390)await screenshot('erase-phone');
    }
    assert.deepEqual(b.errors,[]);
    console.log('PASS Erase on the drawn arc, restore the exact cup or cap and fit the toolbar at widths 320, 390, 768 and 1024.');
  }catch(e){
    console.error(e.message.slice(0,310),e.stack?.split('\n').slice(-4),b.errors,await ev('({t:tool,kind:gesture?.kind,notice:$("#message").textContent,rev:s.revision})'));
    await screenshot('eraser-error');process.exitCode=1;
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
