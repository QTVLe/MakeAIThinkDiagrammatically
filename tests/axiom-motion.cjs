'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const {startBrowser,delay,root}=require('./browser.cjs');
(async()=>{
  const b=await startBrowser(undefined,1380,890);
  const {waitFor,evaluate:ev,click,mouse,at,screenshot,key}=b;
  const tap=async sel=>{
    await waitFor(`!!document.querySelector(${JSON.stringify(sel)})`);
    await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:'nearest'})`);
    await click(sel);
  };
  try{
    await click('#document');await click('[data-act=examples]');await tap('[data-id=projectors]');
    await waitFor('s.revision===1');await delay(200);
    const start=await ev('s.doc'),q=start.math.nodes.find(n=>n.generator==='Q'),p=start.math.nodes.filter(n=>n.generator==='P');
    const spectator=`#drawing [data-key="${q.id}"]`;
    const before=await at(spectator);
    await key('e');await tap('[data-pick=idempotent][data-dir=forward]');await tap('.matchPin[data-index="1"]');
    // Read each actual SVG update in one browser task. A fixed wall-clock delay
    // can land in the later crossfade, where a third outline is intentional.
    await ev(`(()=>{
      const draw=$('#drawing');
      const snapshots=[];
      const watcher=new MutationObserver(()=>{
        const group=$$('.axiomChange .axiomPiece');
        if(!group.length)return;
        const r=document.querySelector(${JSON.stringify(spectator)}).getBoundingClientRect();
        snapshots.push({positions:group.map(g=>g.transform.baseVal[0].matrix.f),
          context:draw.querySelectorAll('.axiomContext .piece.box').length,
          x:r.left+r.width/2,y:r.top+r.height/2,
          font:getComputedStyle(group[0].querySelector('text')).fontSize});
      });
      watcher.observe(draw,{childList:true});
      window.motionProbe={watcher,snapshots};
    })()`);
    await tap('dialog [type=submit]');
    await waitFor('motionProbe.snapshots.length>1');
    await screenshot('projector-motion');
    await waitFor('!Motion.active');
    const frames=await ev('(()=>{motionProbe.watcher.disconnect();return motionProbe.snapshots;})()');
    assert.ok(frames.length>1);
    assert.ok(frames.every(f=>f.context===2&&f.font==='34px'&&Math.hypot(before.x-f.x,before.y-f.y)<.1));
    const beforeMerge=frames.filter(f=>f.positions.length===2);
    assert.ok(beforeMerge.some(({positions:[a,b]})=>a>start.geometry.nodes[p[1].id].y&&b<start.geometry.nodes[p[2].id].y));
    assert.ok(frames.some(f=>f.positions.length===3),'Expected fading outline at the merge');
    const dock=await ev(`["canvas","context","message","status","zoom","tools"].map(id=>{const e=document.getElementById(id);return [id,e.className,e.offsetLeft,e.offsetWidth];})`);
    assert.ok(await ev('$("#context").classList.contains("docked")&&$("#message").classList.contains("besideTools")'),JSON.stringify(dock));
    assert.ok(await ev('$("#context").getBoundingClientRect().left>$("#status").getBoundingClientRect().right&&$("#context").getBoundingClientRect().right<$("#zoom").getBoundingClientRect().left'));
    const noticeLayout=()=>ev(`(()=>{
      const m=$('#message'),r=m.getBoundingClientRect(),t=$('#tools').getBoundingClientRect(),c=canvas.getBoundingClientRect();
      const label=m.querySelector('span');
      return {beside:r.left>=t.right+8&&r.right<c.right,below:r.top>=t.bottom+8,
        full:!!label&&label.scrollWidth<=label.clientWidth};
    })()`);
    assert.deepEqual(await noticeLayout(),{beside:true,below:false,full:true});
    await b.resize(1290,890);
    assert.deepEqual(await noticeLayout(),{beside:false,below:true,full:true});
    await b.resize(1380,890);
    assert.deepEqual(await noticeLayout(),{beside:true,below:false,full:true});
    assert.equal(await ev('s.events.at(-1).kind'),'user axiom');
    await key('z',2);await waitFor('Motion.active && !!document.querySelector("#drawing .axiomChange")');
    await delay(160);await click(spectator);
    await waitFor('!Motion.active&&selected.length===1');
    assert.deepEqual(await ev('selected'),[q.id]);
    assert.deepEqual(await ev('s.doc'),start);
    assert.equal(await ev('s.revision'),3);
    console.log('PASS Visible projector contraction, fixed spectator, reversed animation and pointer takeover leave one committed axiom and its undo');
    const count=await ev(`(()=>{
      let count=0;
      for(const e of Examples.entries){
        const d=Examples.open(e.id);
        for(const r of Theory.theory(d).rules)for(const [side,direction] of [['left','forward'],['right','reverse']]){
          const initial=Theory.drawSide(d,r[side],'Test',164);
          initial.theory=M.clone(d.theory);
          const candidate=Rules.matches(initial,r.id,direction)[0];
          const temp=J.start(initial);
          J.dispatch(temp,{type:'edit',revision:0,commands:[{type:'apply_rule',ruleId:r.id,direction,match:candidate.key}]},'human',Rules.apply);
          J.dispatch(temp,{type:'undo',revision:1});
          const old=JSON.stringify(temp);
          for(const event of temp.events){
            const render=Motion.frames(event);
            for(const t of [0,.2,.5,.83,1]){
              const markup=render(t);
              if(!markup.includes('class="axiomChange"')||/NaN|undefined|Infinity/.test(markup))throw Error('Bad frame '+r.id);
              const frame=new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">'+markup+'</svg>','image/svg+xml');
              if(frame.querySelector('parsererror'))throw Error('Invalid SVG '+r.id);
              count++;
            }
          }
          if(JSON.stringify(temp)!==old)throw Error('Mutation '+r.id);
        }
      }
      return count;
    })()`);
    assert.ok(count>90);
    console.log('PASS',count,'valid SVG frames for all bundled equations in both directions and undo, with unchanged journal snapshots');
    await key('Escape');await delay(170);
    await click('[data-act=pan]');await b.drag(b.world(10,56),b.world(73,115));await click('[data-act=select]');
    await click(spectator);await delay(90);
    const camera=await ev('view'),prior=await ev('selected');
    const {root:document}=await b.send('DOM.getDocument');
    const {nodeId}=await b.send('DOM.querySelector',{nodeId:document.nodeId,selector:'#file'});
    await b.send('DOM.setFileInputFiles',{nodeId,files:[path.join(root,'examples','Naturality.weave-recording.json')]});
    await waitFor('!!playing');await delay(200);await key('Escape');await waitFor('!playing');await delay(200);
    assert.deepEqual(await ev('selected'),prior);
    const after=await ev('view');
    for(const k of ['x','y','z'])assert.ok(Math.abs(camera[k]-after[k])<.001,JSON.stringify({camera,after}));
    assert.deepEqual(b.errors,[]);
    console.log('PASS Closing a recording opened from the full-width canvas preserves manual pan, zoom and selection');
  }catch(e){
    console.error(e.message.slice(0,560),e.stack?.split('\n').slice(-4),b.errors);
    console.error(await ev(`({rev:s.revision,sel:selected,mode:drawer,opening:dialog.open&&dialog.innerText.slice(-150),notice:$('#message').textContent})`));
    await screenshot('axiom-motion-failure');process.exitCode=1;
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
