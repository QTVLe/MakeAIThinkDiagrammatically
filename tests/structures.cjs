'use strict';
const assert=require('node:assert/strict');
const {startBrowser,delay}=require('./browser.cjs');
(async()=>{
  const b=await startBrowser(process.argv[2],1366,868);
  const {click,evaluate:ev,waitFor,key,drag,world,screenshot,resize}=b;
  const tap=async sel=>{
    await ev('document.querySelector('+JSON.stringify(sel)+')?.scrollIntoView({block:"nearest"})');
    await click(sel);
  };
  const commit=async()=>{await tap('dialog [type=submit]');await waitFor('!dialog.open');};
  const tab=async()=>{
    if(await ev('drawer!=="theory"')){await key('t');await delay(230);}
    await tap('[data-act=theoryTab][data-id=structures]');await waitFor('!!$(".structPanel")');
  };
  const sample=async id=>{await tab();await tap('[data-act=structureDemo][data-id='+id+']');await delay(200);};
  const term=()=>ev('Verification.read(s.doc).term');
  try{
    await tab();await screenshot('structures');
    await tap('[data-act=chooseStructure]');
    assert.equal(await ev('$("dialog [name=unitaryTwist]").disabled'),true);
    for(const name of ['dagger','pivotal'])await tap('dialog [name='+name+']');
    await tap('#twistType');await key('ArrowDown');await key('Enter');
    await waitFor('!$("dialog [name=unitaryTwist]").disabled');
    await screenshot('structures-choices');await commit();
    assert.deepEqual(await ev('s.doc.math.structure'),{format:'weave-structures/1',dagger:true,pivotal:true,twist:'balanced',unitaryTwist:false});
    await tap('[data-act=defineMap]');await commit();
    assert.equal(await ev('s.doc.math.generators.filter(g=>g.op?.kind==="twist").length'),2);
    await key('t');await delay(220);
    await click('#document');await click('[data-act=new]');await delay(100);
    await drag('[data-place=identity][data-id=A]',world(0,0));await delay(100);
    await tap('[data-act=maps]');await tap('[data-kind=pivotal][data-inverse="0"]');await commit();
    assert.equal(await ev('Verification.inspect(s.doc).valid'),true);
    assert.equal(await ev('s.doc.math.objects.find(o=>o.id===Verification.read(s.doc).term.outputs[0]).dual.power'),2);
    console.log('PASS Board choices, disabled incompatibility, palette and explicit j from a strand to its distinct double dual.');
    await sample('dagger');
    const a=await term();
    for(let i=0;i<2;i++){
      await tap('[data-act=daggerBoard]');await waitFor('dialog.open');if(i===0)await screenshot('dagger-preview');await commit();
      assert.equal(await ev('s.events.at(-1).kind'),'construction');
      const v=await term();
      if(i===0){assert.equal(v.steps[0].sign,-1);assert.deepEqual(v.inputs,a.outputs);}
      else assert.deepEqual(v,a);
    }
    console.log('PASS Dagger twice in the actual browser, no spurious proof of equality to the original.');
    for(const [id,law] of [['pivotal','pivotal-naturality'],['twist','twist-naturality'],['balance','balance'],['ribbon','ribbon'],['inverse','map-inverse']]){
      await sample(id);
      assert.equal(await ev('report.status'),'Well typed');
      const before=await ev('s.doc');
      await tap('#drawer [data-act=labPreview]');await waitFor('dialog.open');
      assert.match(await ev('dialog.innerText'),/Checked move/);
      if(id==='balance'){await delay(200);await screenshot('balance-preview');}
      await commit();await waitFor('!Motion.active&&s.events.at(-1).kind==="verified"');
      assert.equal(await ev('s.events.at(-1).proof.steps[0].rule.law'),law);
      assert.equal(await ev('Verification.against(s.events.at(-1).proof,s.doc).current'),true);
      await key('k');await waitFor('dialog.open&&!!$("#exportCertificate")');
      if(id==='ribbon'){await delay(200);await screenshot('ribbon-proof');}
      await key('Escape');await key('z',2);await waitFor('!Motion.active');
      assert.deepEqual(await ev('s.doc'),before);
      console.log('PASS '+id+' preview, verified application, inspection and Undo');
    }
    await resize(834,1194);await delay(250);await tab();await screenshot('tablet-structures');
    assert.equal(await ev('document.documentElement.scrollWidth<=innerWidth'),true);
    assert.deepEqual(b.errors,[]);
  }catch(e){
    console.error(e,b.errors,await ev('({dialog:dialog.open&&dialog.innerText.slice(-350),drawer,rev:s.revision,issues:report.issues,tip:$("#message").textContent})'));
    await screenshot('structure-error');process.exitCode=1;
  }finally{await b.close();}
})();
