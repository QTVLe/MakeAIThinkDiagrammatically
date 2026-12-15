'use strict';
const {startBrowser,delay}=require('./browser.cjs'),assert=require('node:assert/strict');
(async()=>{
  const b=await startBrowser(),{click,drag,at,key,waitFor,evaluate:ev,screenshot}=b;
  const show=async expected=>{
    await key('r');await waitFor('dialog.open');
    assert.equal(await ev("dialog.querySelector('.compareResult').textContent"),expected);
  };
  try{
    await key('r');assert.equal(await ev('referenceBoard.rev'),0);
    const p=await at('[data-key=wa] .hit');
    await drag(p,{x:p.x-42,y:p.y});
    await show('Equal');await click('dialog [data-act=close]');
    await key('m');await delay(200);await click('[data-act=rewrite]');await waitFor('s.revision===2&&!Motion.active');
    await show('Equal');assert.match(await ev('dialog.innerText'),/Naturality/);
    await screenshot('compare-equal');
    await click('dialog [data-act=close]');await key('z',2);await waitFor('!Motion.active');
    await click('[data-key=beta]');await key('x');await show('Disproved');await screenshot('compare-disproved');
    await click('[data-act=useReference]');await waitFor('drawer==="theory" && theoremUI.draft?.right');
    assert.equal(await ev('theoremUI.draft.left.steps.at(-1).sign'),1);
    assert.equal(await ev('theoremUI.draft.right.steps.at(-1).sign'),-1);
    assert.equal(await ev('Theory.theory(s.doc).rules.length'),0);
    await ev(`$('[data-act=nameRule]').scrollIntoView({block:'nearest'})`);await click('[data-act=nameRule]');
    await b.send('Input.insertText',{text:'Crossing assumption'});await click('dialog button[type=submit]');
    await waitFor('s.doc.theory.rules.length===1');await show('Disproved');
    await click('[data-act=clearPin]');assert.equal(await ev('referenceBoard'),null);
    assert.deepEqual(b.errors,[]);
    console.log('PASS Browser pin, geometry invariance, naturality witness, opposite signs separated in the free theory before and after adding an explicit assumption');
  }catch(e){
    console.error(e.message.slice(0,450),e.stack?.split('\n').slice(-4),b.errors,await ev(`({drawer,rev:s.revision,err:theoremUI.error,modal:dialog.open&&dialog.innerText.slice(-200)})`));
    await screenshot('comparison-failure');process.exitCode=1;
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
