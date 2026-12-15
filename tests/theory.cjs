'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {startBrowser,delay,runDir}=require('./browser.cjs');
const Recording=require('../recording.js'),Rules=require('../rules.js'),Theory=require('../theory.js');
async function run(){
  const b=await startBrowser();
  const downloads=fs.mkdtempSync(path.join(runDir,'theory-files-'));
  const {waitFor,click,key,screenshot,evaluate:ev}=b;
  const tap=async (sel,mod=0)=>{
    await waitFor(`!!document.querySelector(${JSON.stringify(sel)})`);
    await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:'nearest'})`);
    await click(sel,mod);
  };
  const getFile=async ext=>{
    for(let i=0;i<65;i++){
      const file=fs.readdirSync(downloads).find(f=>f.endsWith(ext));
      if(file)return path.join(downloads,file);
      await delay(50);
    }
    throw Error('Missing file '+ext);
  };
  const openFile=async file=>{
    const root=await b.send('DOM.getDocument');
    const input=await b.send('DOM.querySelector',{nodeId:root.root.nodeId,selector:'#file'});
    await b.send('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[file]});
  };
  const text=async value=>b.send('Input.insertText',{text:value});
  try{
    await b.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
    await key('t');await delay(220);await tap('[data-act=workshop]');
    await waitFor(`s.doc.title==='Make your first rule'`);await delay(180);await screenshot('theory-workshop');
    const [p1,p2,p3]=await ev(`s.doc.math.nodes.filter(n=>n.generator==='P').map(n=>'#drawing [data-key="'+n.id+'"]')`);
    const spectator=await ev(`s.doc.math.nodes.find(n=>n.generator==='Q').id`);
    await tap('[data-act=newRule]');
    const a=await b.at(p1),z=await b.at(p2);
    await b.drag({x:a.x-82,y:a.y-66},{x:z.x+78,y:z.y+65});
    await tap('[data-side=left]');assert.equal(await ev('theoremUI.draft.left.steps.length'),2);
    await click(`#drawing [data-key=${spectator}]`);await tap('[data-side=right]');
    assert.equal(await ev(`document.querySelector('[data-act=nameRule]').disabled`),true);
    assert.match(await ev(`document.querySelector('#drawer .repair').textContent`),/Ordered inputs differ/);
    await click(p3);await tap('[data-side=right]');await tap('[data-act=nameRule]');
    await text('Projector law');await delay(180);await screenshot('theory-name');
    await tap('dialog [type=submit]');await waitFor('s.doc.theory.rules.length===1');
    const before=await ev('s.doc');
    assert.equal(before.theory.rules[0].name,'Projector law');
    console.log('PASS Captured a local two-box region and one-box side, rejected the wrong type, then authored a user axiom');
    await tap('[data-act=findRule][data-dir=forward]');await waitFor('theoremUI.browser.list.length===2');
    const second='.matchRow[data-index="1"]';
    await b.mouse('mouseMoved',await b.at(second));await delay(80);await screenshot('theory-matches');
    await tap(second);await waitFor('dialog.open && dialog.classList.contains("rulePreview")');
    await delay(120);await screenshot('theory-preview');
    assert.equal(await ev(`document.querySelectorAll('dialog .compareRule .diagramThumb').length`),2);
    assert.deepEqual(await ev('s.doc'),before);
    await tap('dialog [type=submit]');await waitFor('s.events.at(-1).kind==="user axiom" && !Motion.active');
    const after=await ev('s.doc');
    assert.equal(after.math.nodes.filter(n=>n.generator==='P').length,2);
    assert.deepEqual(after.geometry.nodes[spectator],before.geometry.nodes[spectator]);
    assert.equal(Rules.compare(before,after).status,'unknown');
    await key('z',2);await waitFor('!Motion.active');assert.deepEqual(await ev('s.doc'),before);
    await key('y',2);await waitFor('!Motion.active');assert.deepEqual(await ev('s.doc'),after);
    await tap('#save');await tap('[data-act=exportTheory]');
    const saved=await getFile('.weave.json'),library=await getFile('.weave-theory.json');
    assert.deepEqual(JSON.parse(fs.readFileSync(saved)),after);
    assert.deepEqual(JSON.parse(fs.readFileSync(library)),Theory.library(after));
    console.log('PASS Previewed the second of two matches, applied once, preserved the spectator and restored exact snapshots by undo/redo');
    await tap('#history');await delay(200);await screenshot('theory-history');
    await tap('[data-act=recording]');
    const log=await getFile('.weave-recording.json'),events=Recording.unpack(JSON.parse(fs.readFileSync(log)));
    assert.deepEqual(events.slice(-3).map(e=>e.kind),['user axiom','user axiom','user axiom']);
    assert.deepEqual(events.at(-1).after,after);
    fs.copyFileSync(log,path.join(runDir,'Projector-workshop.weave-recording.json'));
    await tap('#document');await tap('[data-act=new]');await waitFor('!s.doc.math.nodes.length');
    assert.deepEqual(await ev('s.doc.theory'),after.theory);
    await openFile(log);await waitFor('playing && !playing.running');await tap('[data-act=seek][data-index="5"]');
    assert.deepEqual(await ev('doc()'),after);
    await key('Escape');assert.equal(await ev('s.doc.math.nodes.length'),0);
    await openFile(saved);await waitFor('s.doc.math.nodes.length>0');
    assert.deepEqual(await ev('s.doc'),after);
    await openFile(library);await waitFor('dialog.open');await tap('#openLibrary');
    assert.deepEqual(await ev('Theory.library(s.doc)'),Theory.library(after));
    assert.equal(await ev('s.doc.math.nodes.length'),0);
    const bad=JSON.parse(fs.readFileSync(library));bad.rules[0].code='throw Error()';
    const malformed=path.join(downloads,'unsupported.json');fs.writeFileSync(malformed,JSON.stringify(bad));
    const rev=await ev('s.revision');await openFile(malformed);
    await waitFor(`document.querySelector('#message').textContent.includes('Unsupported field')`);
    assert.equal(await ev('s.revision'),rev);
    await key('z',2);await waitFor('!Motion.active');assert.deepEqual(await ev('s.doc'),after);
    console.log('PASS Round-tripped the drawing, theory library and replay, refused an executable field without changing the board');
    await tap('[data-act=findRule][data-dir=reverse]');await tap('.matchRow');await tap('dialog [type=submit]');
    await waitFor(`!Motion.active && s.doc.math.nodes.filter(n=>n.generator==='P').length===3`);
    await tap('[data-act=theoryTab][data-id=symbols]');await tap('[data-act=copySymbol][data-id=P]');
    await tap('dialog [data-side=inputs][data-add=Y]');
    await tap('dialog [type=submit]');await waitFor('s.doc.math.generators.length===3');
    assert.deepEqual(await ev('s.doc.math.generators.at(-1).inputs'),['X','Y']);
    const gid=await ev('s.doc.math.generators.at(-1).id');
    await tap(`.generatorDef [data-act=editSymbol][data-id="${gid}"]`);
    await tap('dialog [data-side=inputs][data-remove="0"]');await tap('dialog [type=submit]');
    assert.deepEqual(await ev('s.doc.math.generators.at(-1).inputs'),['Y']);
    assert.deepEqual(b.errors,[]);
    console.log('PASS Applied in reverse and copied and edited an ordered generator signature in the browser');
  }catch(e){
    console.error(e.message.slice(0,700),e.stack?.split('\n').slice(-4),b.errors);
    console.error(await ev(`({rev:s.revision,drawer,selected,msg:document.querySelector('#message').textContent,modal:dialog.open&&dialog.innerText.slice(-260),ui:theoremUI.error})`));
    await screenshot('theory-failure');process.exitCode=1;
  }finally{await b.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
