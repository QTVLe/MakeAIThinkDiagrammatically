'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {startBrowser,delay,root,runDir}=require('./browser.cjs'),Recording=require('../recording.js');
(async()=>{
  const b=await startBrowser(undefined,1350,875);
  const {waitFor,click,key,evaluate:ev,screenshot}=b;
  const downloads=fs.mkdtempSync(path.join(runDir,'sheet-'));
  const tap=async sel=>{
    await waitFor('!!document.querySelector('+JSON.stringify(sel)+')');
    await ev('document.querySelector('+JSON.stringify(sel)+').scrollIntoView({block:"nearest"})');
    await click(sel);
  };
  const insert=async (sel,text)=>{await tap(sel);await key('a',2);await b.send('Input.insertText',{text});};
  const submit=()=>tap('dialog [type=submit]');
  const open=async file=>{
    const {root:document}=await b.send('DOM.getDocument');
    const {nodeId}=await b.send('DOM.querySelector',{nodeId:document.nodeId,selector:'#file'});
    await b.send('DOM.setFileInputFiles',{nodeId,files:[file]});
    await waitFor('playing && !playing.running');await delay(200);
  };
  const find=async ext=>{
    for(let i=0;i<65;i++){
      const f=fs.readdirSync(downloads).find(f=>f.endsWith(ext));
      if(f)return path.join(downloads,f);
      await delay(50);
    }
    throw Error('Missing download '+ext);
  };
  const caption='Read p ∘ p as a named assumption. This <example> & the orange strand remain separate.';
  try{
    await b.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
    const original=await ev('s.doc');
    await open(path.join(root,'examples','Projector-workshop.weave-recording.json'));
    await tap('[data-act=seek][data-index="3"]');
    await tap('[data-act=editCaption]');await waitFor('dialog.open');
    await insert('#captionText',caption);await insert('#seconds','1.35');await insert('#pauseAfter','0.65');
    await delay(170);await screenshot('caption-editor');await submit();
    await waitFor('playing.edited');assert.deepEqual(await ev('s.doc'),original);assert.equal(await ev('s.revision'),0);
    await key('Escape');await waitFor('dialog.open&&!!document.querySelector("#saveEdits")');
    await tap('dialog [data-act=close]');await tap('[data-act=recording]');
    const json=await find('.weave-recording.json');
    const events=Recording.unpack(JSON.parse(fs.readFileSync(json)));
    assert.equal(events[2].caption,caption);
    assert.equal(events[2].animation.duration,1350);assert.equal(events[2].animation.pause,650);
    assert.equal(events[2].kind,'user axiom');
    await key('Escape');await waitFor('!playing');assert.deepEqual(await ev('s.doc'),original);
    await open(json);await tap('[data-act=seek][data-index="3"]');
    assert.equal(await ev('playing.events[2].caption'),caption);
    assert.equal(await ev('document.querySelector(".presenterText").textContent'),caption);
    assert.equal(await ev('!!document.querySelector(".presenterText example")'),false);
    await tap('[data-act=seek][data-index="2"]');await tap('[data-act=playPause]');
    await waitFor('playing.dwelling&&playing.running&&playing.index===3');
    assert.equal(await ev('document.querySelector(".presenterText").textContent'),caption);
    await tap('[data-act=playPause]');assert.equal(await ev('playing.running'),false);
    const report=await ev(`(()=>{
      const parse=(events,withNotes)=>new DOMParser().parseFromString(sheetHTML(events,'Test <b>title</b>',withNotes),'text/html');
      const a=parse(playing.events,true),z=parse(playing.events,false);
      const copy=structuredClone(playing.events);copy[2].axiom.match='invalid';
      const modified=parse(copy,true).querySelectorAll('article')[2];
      return {safe:a.querySelector('h1').textContent,caption:a.querySelector('aside').textContent,hidden:!z.querySelector('aside'),
        noMarkup:!a.querySelector('h1 b,aside example,script'),changed:modified.querySelector('.meta b').textContent,
        noClaim:!modified.querySelector('.assumption'),undo:a.querySelectorAll('article')[3].querySelector('p').textContent};
    })()`);
    assert.equal(report.safe,'Test <b>title</b>');assert.equal(report.caption,'Presenter '+caption);
    assert.ok(report.noMarkup&&report.hidden&&report.noClaim);
    assert.equal(report.changed,'Exploratory');assert.match(report.undo,/Undo restores/);
    console.log('PASS Captions remain on screen during pauses, are optional and inert, and never grant mathematical provenance');
    await tap('[data-act=editCaption]');await waitFor('dialog.open');
    await insert('#captionText','The lower pair of p boxes reduces to one by our projector law. Follow q on the orange strand.');
    await delay(150);await screenshot('caption-editor');await submit();
    await tap('[data-act=sheet]');await waitFor('dialog.open');
    await insert('#name','Projector calculation');await submit();
    const html=await find('.weave-sheet.html');
    const htmlCode=fs.readFileSync(html,'utf8');
    assert.ok(!htmlCode.includes('<script'));assert.ok(!htmlCode.includes('<example>'));
    assert.ok(htmlCode.includes('Content-Security-Policy'));
    await key('Escape');await tap('#loseEdits');await waitFor('!playing');
    assert.deepEqual(await ev('s.doc'),original);assert.equal(await ev('s.revision'),0);
    console.log('PASS Edited a separate replay, preserved its annotations and timing through export and reload, kept the original board and history intact');
    await b.send('Page.navigate',{url:pathToFileURL(html).href});
    await waitFor('document.readyState==="complete" && document.querySelectorAll("article").length===5');
    assert.equal(await ev('document.querySelectorAll("figure svg").length'),10);
    assert.equal(await ev('document.querySelectorAll("article .meta .axiom").length'),3);
    assert.equal(await ev('document.querySelectorAll("script,iframe,object,embed,example,[src]").length'),0);
    assert.equal(await ev('document.querySelectorAll(".assumption").length'),3);
    await ev('document.querySelectorAll("article")[2].scrollIntoView({block:"center"})');await delay(180);
    await screenshot('calculation-sheet');
    const print=await b.send('Page.printToPDF',{printBackground:true,preferCSSPageSize:true});
    const pdf=Buffer.from(print.data,'base64');
    assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
    const pages=(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length;
    assert.equal(pages,5);
    await b.resize(390,844);assert.equal(await ev('document.documentElement.scrollWidth<=innerWidth'),true);
    assert.deepEqual(b.errors,[]);
    fs.copyFileSync(html,path.join(runDir,'Projector.weave-sheet.html'));
    console.log('PASS Script-free local sheet with inline diagrams, plain-text notes, separate provenance and browser PDF printing',pages,'pages');
  }catch(e){
    console.error(e.message.slice(0,520),e.stack?.split('\n').slice(-4),b.errors);
    await screenshot('presentation-failure');process.exitCode=1;
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
