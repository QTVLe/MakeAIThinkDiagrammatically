'use strict';
const assert=require('node:assert/strict'),{startBrowser,delay,fileURL}=require('./browser.cjs');
(async()=>{
  const b=await startBrowser(fileURL,1280,720);
  const {evaluate:ev,waitFor,click,screenshot,world,mouse,key,resize}=b;
  try{
    const userAgent=await ev('navigator.userAgent');
    console.log('Browser',userAgent);
    await screenshot('laptop');
    await click('#document');await delay(200);await screenshot('file-menu');
    assert.equal(await ev('dialog.scrollHeight <= dialog.clientHeight+1'),true);
    await key('Escape');
    const v0=await ev('view'),anchor=await world(-145,-193);
    await b.send('Input.dispatchMouseEvent',{type:'mouseWheel',...anchor,deltaX:0,deltaY:-120});
    await waitFor(`view.z>${v0.z}`);
    const fixed=await world(-145,-193);
    assert.ok(Math.hypot(anchor.x-fixed.x,anchor.y-fixed.y)<2);
    await click('[data-act=pan]');const before=await ev('view');
    await b.drag(world(240,-110),world(285,-60));
    assert.ok((await ev('view')).x>before.x+40);
    await click('[data-act=select]');await key('f');assert.deepEqual(await ev('view'),v0);
    console.log('PASS Cursor-centered wheel zoom, pan tool and fit');
    const rev=await ev('s.revision');
    await b.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:3});
    const touch=(type,touchPoints)=>b.send('Input.dispatchTouchEvent',{type,touchPoints});
    const a=await world(-200,10),c=await world(200,10);
    await touch('touchStart',[{id:1,...a},{id:2,...c}]);
    await touch('touchMove',[{id:1,x:a.x-36,y:a.y+30},{id:2,x:c.x+36,y:c.y+30}]);
    await touch('touchEnd',[]);await delay(60);
    assert.equal(await ev('s.revision'),rev);
    assert.ok(await ev('view.z')>v0.z);assert.ok((await ev('view.y'))>v0.y+20);
    await b.send('Emulation.setTouchEmulationEnabled',{enabled:false});
    await key('f');console.log('PASS Two-finger zoom and pan leave the graph and history untouched');
    await click('[data-key="F"]');await key('ArrowRight',8);assert.equal(await ev('s.doc.geometry.nodes.F.x'),-114);
    await key('z',2);
    await click('[data-act=editSymbol][data-id="A"]');
    await click('[data-color="#d4486d"]');await click('dialog button[type=submit]');
    assert.equal(await ev('s.doc.geometry.labels.A.color'),'#d4486d');
    await key('z',2);await key('Escape');
    console.log('PASS Arrow-key nudge and changing object color, both undoable');
    await click('[data-act=palette]');await delay(80);await screenshot('focus');
    await click('#showPalette');await delay(80);
    const t=await ev(`(()=>{const data=s.doc,cs=[{type:"move",id:"F",x:-119,y:-112}],n=100,start=performance.now();
      for(let i=0;i<n;i++)paint(M.apply(data,cs),true);
      const mean=(performance.now()-start)/n;paint();return mean;})()`);
    console.log('Average CPU time for a small drag frame in ms',t.toFixed(2));
    for(const [w,h] of [[1024,700],[900,600],[760,660],[600,800],[390,844],[320,620]]){
      await resize(w,h);
      if(w<=750 && await ev('!document.querySelector("#palette").hidden'))await click('[data-act=palette]');
      await key('f');await delay(60);await screenshot('window-'+w);
      await click('#document');await delay(165);
      assert.equal(await ev('dialog.scrollWidth<=dialog.clientWidth+1'),true);
      if(w===320)await screenshot('file-menu-mobile');
      await key('Escape');
      const result=await ev(`(()=>{const r=s=>document.querySelector(s).getBoundingClientRect(),a=r("#tools"),b=r("#status"),c=r("#zoom"),d=r("#showPalette"),ui=r("header");
        return {overflow:document.documentElement.scrollWidth>innerWidth,tools:a.left<d.right&&d.width>0,bottom:b.right>c.left,header:document.querySelector("header").scrollWidth>innerWidth,allVisible:[a,b,c].every(x=>x.left>=0&&x.right<=innerWidth&&x.bottom<=innerHeight)};})()`);
      console.log('Layout',w,result);
      assert.equal(result.overflow,false);assert.equal(result.allVisible,true);assert.equal(result.bottom,false);
    }
    await click('#showPalette');await click('[data-place="box"][data-id="f"]');
    assert.equal(await ev('document.querySelector("#palette").hidden'),true);
    await click(world(-205,0));assert.equal(await ev('s.doc.math.nodes.length'),10);assert.equal(await ev('report.open.length'),0);
    assert.deepEqual(b.errors,[]);
    console.log('PASS Narrow layout lets a user place from the collapsible palette');
  }catch(e){console.error(e,b.errors);await screenshot('layout-failure');process.exitCode=1;}
  finally{await b.close();}
})();
