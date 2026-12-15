'use strict';
// A reproducible collaboration example. Browser input is scripted. The MCP
// client computes a finite plan from a document copy and sends exact keys.
// The room checks the plan again before a person could approve any step.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {startBrowser,delay,runDir}=require('./browser.cjs'),{client}=require('./collaboration.cjs');
const {launch}=require('../server.cjs'),R=require('../rules'),Recording=require('../recording');
(async()=>{
  fs.mkdirSync(runDir,{recursive:true});
  const folder=fs.mkdtempSync(path.join(runDir,'workshop-'));
  const room=await launch({folder,port:0}),cli=client(path.basename(folder));
  const b=await startBrowser(room.base+'/',1440,950);
  const {waitFor,evaluate:ev,key,click,screenshot}=b;
  const read=()=>cli.call('get_diagram',{geometry:true});
  const commit=async n=>{await waitFor(`s.revision===${n}&&!live.pending&&!Motion.active`);await delay(140);};
  const tap=async (sel,mod=0)=>{
    await waitFor('!!document.querySelector('+JSON.stringify(sel)+')');
    await ev('document.querySelector('+JSON.stringify(sel)+').scrollIntoView({block:"nearest"})');await click(sel,mod);
  };
  const submit=()=>tap('dialog button[type=submit]');
  const box=k=>`#drawing [data-key="${k}"]`;
  const input=async (sel,text)=>{await tap(sel);await key('a',2);await b.send('Input.insertText',{text});};
  const choose=async(sel,n)=>{
    await tap(sel);
    for(const [key,code] of [['Home',36],...Array(n-1).fill(['ArrowDown',40]),['Enter',13]])
      for(const type of ['keyDown','keyUp'])await b.send('Input.dispatchKeyEvent',{type,key,windowsVirtualKeyCode:code});
  };
  const file=async ext=>{
    for(let i=0;i<70;i++){
      const f=fs.readdirSync(folder).find(x=>x.endsWith(ext));if(f)return path.join(folder,f);await delay(50);
    }
    throw Error('Missing export '+ext);
  };
  try{
    await b.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:folder});
    await cli.init();await waitFor('live?.ready');await key('t');await delay(220);await tap('[data-act=workshop]');await commit(1);
    const initial=await read(),ps=initial.math.nodes.filter(n=>n.generator==='P');
    await tap('[data-act=newRule]');await tap(box(ps[0].id));await tap(box(ps[1].id),8);
    await tap('[data-act=captureSide][data-side=left]');await tap(box(ps[2].id));
    await tap('[data-act=captureSide][data-side=right]');await tap('[data-act=nameRule]');
    await input('#name','Idempotence of p');await submit();await commit(2);
    const theory=await cli.call('get_theory'),rule=theory.userTheory.rules[0];
    assert.equal(rule.name,'Idempotence of p');
    await key('b');await tap('[data-act=keepDrawing]');await input('#name','Three projectors');await submit();
    await tap('.bookCard');await tap('#sketchBelow');await submit();await commit(3);
    await click('#document');await tap('[data-act=rename]');await input('#name','Six projectors');await submit();await commit(4);
    const start=await read(),p=start.math.nodes.filter(n=>n.generator==='P').sort((a,b)=>start.geometry.nodes[a.id].y-start.geometry.nodes[b.id].y);
    await click(b.world(-235,-100));await tap(box(p[2].id));await tap(box(p[3].id),8);await delay(180);
    const ids=(await cli.call('get_selection')).ids;
    assert.deepEqual(ids,[p[2].id,p[3].id]);
    const query={ruleId:rule.id,direction:'forward'};
    const m=(await cli.call('find_rule_matches',{...query,ids})).matches;
    assert.equal(m.length,1);
    const messages=[
      'The selected pair straddles the join of the two drawings. Apply the assumed equation p ∘ p = p once.',
      'Five p boxes remain. Reduce the central pair again. Both q boxes act on the other strand.',
      'The blue strand now contains four p boxes. The same named equation replaces just the middle two.',
      'Of the three remaining boxes on X, combine the bottom two. The ordered boundary is still X ⊗ Y → X ⊗ Y.',
      'Reduce the final pair. One p and both q boxes remain. The calculation depends on the user axiom.'
    ];
    let work=start.document;
    const steps=messages.map((message,i)=>{
      const all=R.matches(work,rule.id,'forward');
      assert.equal(all.length,5-i);
      const match=i?all[Math.floor(all.length/2)]:m[0];
      const command={type:'apply_rule',...query,match:match.key};
      work=R.apply(work,command).document;
      return {commands:[command],duration:1050,pause:750,message};
    });
    const plan=await cli.call('animate_transformation',{revision:4,mode:'preview',steps,message:'Reduce the six projectors, starting at the selected pair. Each step uses your named axiom.'});
    assert.equal(plan.steps.length,5);
    await waitFor('live.proposal');await tap('#review [data-act=inspectPlan]');await waitFor('!!$("#proposedStep")');await delay(190);
    assert.equal(await ev("$('.proposalCounts .axiom').textContent"),'5 user axiom steps');
    assert.deepEqual((await read()).document,start.document);
    await screenshot('six-review');await tap('#approvePlan');
    await waitFor('live.run && s.revision===5 && !!document.querySelector(".axiomChange")');await delay(305);
    await screenshot('six-action');
    await waitFor('s.revision===9&&!live.run&&!Motion.active',21000);
    const finished=await read();
    assert.deepEqual(finished.document,work);
    assert.equal(finished.math.nodes.filter(n=>n.generator==='P').length,1);
    assert.equal(finished.math.nodes.filter(n=>n.generator==='Q').length,2);
    assert.equal((await cli.call('compare_diagrams',{target:start.document})).status,'disproved');
    console.log('PASS Browser entered an equation, composed six p boxes, selected the central pair and reviewed five exact scripted MCP steps. Generator count separates the free terms.');
    await key('z',2);await commit(10);
    assert.equal((await read()).math.nodes.filter(n=>n.generator==='P').length,2);
    await key('y',2);await commit(11);
    assert.deepEqual((await read()).document,work);
    await tap('#history');await delay(190);await tap('[data-act=clip]');
    await choose('#clipFrom',5);await choose('#clipTo',9);await tap('#saveClip');
    const out=await file('.weave-recording.json'),log=JSON.parse(fs.readFileSync(out));
    const events=Recording.unpack(log);
    assert.deepEqual(events.map(e=>e.animation.message),messages);
    assert.ok(events.every(e=>e.kind==='user axiom'&&e.actor==='ai'));
    assert.deepEqual(events[0].before,start.document);assert.deepEqual(events.at(-1).after,work);
    await b.navigate(room.base+'/');await waitFor('live?.ready');await commit(11);
    const {root:document}=await b.send('DOM.getDocument');
    const {nodeId}=await b.send('DOM.querySelector',{nodeId:document.nodeId,selector:'#file'});
    await b.send('DOM.setFileInputFiles',{nodeId,files:[out]});
    await waitFor('playing?.events.length===5');await tap('[data-act=seek][data-index="1"]');
    await waitFor('!!document.querySelector(".recordedText")');await delay(190);await screenshot('six-replay');
    await tap('[data-act=seek][data-index="5"]');
    assert.deepEqual(await ev('doc()'),work);await key('Escape');await waitFor('!playing');
    assert.equal((await read()).revision,11);
    assert.deepEqual(b.errors,[]);
    fs.copyFileSync(out,path.join(runDir,'Six-projectors.weave-recording.json'));
    console.log('PASS Undo, redo, save the five-step clip, reload the shared session, reopen and inspect the narrated calculation without changing the live revision');
  }catch(e){
    console.error(e.message.slice(0,530),e.stack?.split('\n').slice(-4),b.errors,await ev(`({revision:s.revision,sel:selected,dialog:dialog.open&&dialog.innerText.slice(-370),message:$('#message').textContent,drawer,run:live.run})`));
    await screenshot('workshop-failure');process.exitCode=1;
  }finally{cli.close();await b.close();await room.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
