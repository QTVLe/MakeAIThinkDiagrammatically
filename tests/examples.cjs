'use strict';
// Open exactly the files delivered to the user in a fresh browser profile.
const {startBrowser,root,delay}=require('./browser.cjs'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
(async()=>{
  const b=await startBrowser(),folder=path.join(root,'examples');
  const open=file=>b.openJSON(path.join(folder,file));
  const {evaluate:ev,waitFor,key,click}=b;
  const expected={
    'Naturality':['geometry','verified'],
    'Merge-naturality':['verified','verified'],
    'Six-projectors':Array(5).fill('user axiom'),
    'Projector-workshop':['construction','construction','user axiom','user axiom','user axiom']
  };
  try{
    for(const file of fs.readdirSync(folder).filter(f=>f.endsWith('.weave.json'))){
      const saved=JSON.parse(fs.readFileSync(path.join(folder,file)));
      await open(file);
      await waitFor(`s.doc.title===${JSON.stringify(saved.title)}`);
      assert.deepEqual(await ev('s.doc'),saved);
      assert.equal(await ev('Rules.sound(s.doc).status'),'derived');
      console.log('PASS Opened weave/1 example without migrating or altering data · '+file);
    }
    const live=await ev('s.doc');
    for(const [name,kinds] of Object.entries(expected)){
      const file=name+'.weave-recording.json';
      const data=JSON.parse(fs.readFileSync(path.join(folder,file)));
      await open(file);await waitFor('playing && playing.index===0');await delay(90);
      assert.deepEqual(await ev('playing.events.map(e=>e.kind)'),kinds);
      assert.deepEqual(await ev('doc()'),data.initial);
      if(name==='Six-projectors'){
        await click('[data-act=playPause]');
        await waitFor('playing.running && !!document.querySelector(".axiomChange")');
        await waitFor('playing.index===5&&!playing.running',20000);
        assert.equal(await ev('doc().math.nodes.filter(n=>n.generator==="P").length'),1);
        assert.equal(await ev('doc().math.nodes.filter(n=>n.generator==="Q").length'),2);
        console.log('PASS Drawing menu opened the supplied six-projector calculation and Play ran the complete five-step animation');
      }else await click(`[data-act=seek][data-index="${kinds.length}"]`);
      await waitFor('playing.index==='+kinds.length);
      assert.deepEqual(await ev('doc()'),data.steps.at(-1).after);
      await key('Escape');await waitFor('!playing');
      assert.deepEqual(await ev('doc()'),live);
      console.log('PASS Browser rechecked recording and preserved the live board · '+file);
    }
    await open('Changed-idempotence.weave.json');
    await waitFor('s.doc.theory?.rules[0]?.left?.steps.length===3');
    const revised=await ev('s.doc');
    await open('Recorded-idempotence.weave-recording.json');
    await waitFor(`playing?.index===0 && !!$('[data-assumption=changed]')`);
    assert.deepEqual(await ev(`$$('.pastBasis em').map(e=>e.textContent)`),['p ∘ p = p','p ∘ p ∘ p = p']);
    await click('[data-act=playPause]');await waitFor('playing.index===1 && !playing.running');
    assert.equal(await ev('playing.events[0].kind'),'user axiom');
    await key('Escape');await waitFor('!playing');assert.deepEqual(await ev('s.doc'),revised);
    console.log('PASS Supplied paired files show the original equation and revised live assumption with the same ID and name');
    assert.deepEqual(b.errors,[]);
  }catch(e){console.error(e.message.slice(0,620),b.errors);await b.screenshot('examples-failure');process.exitCode=1;}
  finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
