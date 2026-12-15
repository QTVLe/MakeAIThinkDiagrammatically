'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {runDir,startBrowser,delay,root}=require('../tests/browser.cjs');
const {sha}=require('./render.cjs');
const source=path.join(root,'dist','Weave-Lab.html');
const fileURL=file=>pathToFileURL(file).href;
async function openOffline(file,width=1430,height=920){
  const b=await startBrowser(fileURL(file),width,height);
  try{
    await b.send('Network.enable');
    await b.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    await b.navigate(fileURL(file));
    await b.waitFor('!live && standalone && !!report?.status');
    assert.equal(await b.evaluate(`performance.getEntriesByType('resource').filter(e=>/^(https?|wss?):/.test(e.name)).length`),0);
    assert.equal(await b.evaluate(`!!document.querySelector('script[src],link[rel="stylesheet"]')`),false);
    return b;
  }catch(e){await b.close();throw e;}
}
async function download(b,folder,ext,selector){
  const previous=new Set(fs.readdirSync(folder));
  await b.click(selector);
  for(let i=0;i<125;i++){
    const name=fs.readdirSync(folder).find(v=>v.endsWith(ext)&&!previous.has(v));
    if(name){
      const target=path.join(folder,name);
      if(fs.statSync(target).size){await delay(170);return target;}
    }
    await delay(55);
  }
  throw Error('Missing download for '+selector+' · '+await b.evaluate(`$('#error')?.textContent`));
}
async function share(b,folder,withBoard,photo){
  await b.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:folder});
  await b.click('#share');await b.waitFor('dialog.open&&!!$("#withDrawing")');await delay(195);
  assert.ok(await b.evaluate('dialog.scrollWidth<=dialog.clientWidth+1'));
  if(photo)await b.screenshot(photo);
  const sel=withBoard?'#withDrawing':'#onlyEditor';
  await b.evaluate(`$('${sel}').scrollIntoView({block:"nearest"})`);
  const file=await download(b,folder,'.html',sel);
  await b.waitFor('!dialog.open');
  return file;
}
async function check(){
  fs.mkdirSync(runDir,{recursive:true});
  const work=fs.mkdtempSync(path.join(runDir,'portable-test-'));
  const downloads=path.join(work,'Only this file');fs.mkdirSync(downloads);
  const recipient=path.join(work,'Recipient');fs.mkdirSync(recipient);
  const third=path.join(work,'Third');fs.mkdirSync(third);
  const isolated=path.join(downloads,'Weave – ε 2.10.html');
  fs.copyFileSync(source,isolated);
  const cleanHash=sha(fs.readFileSync(source));
  let a,b,c;
  try{
    a=await openOffline(isolated);
    const {click,waitFor,evaluate:ev,key,drag,world}=a;
    console.log('Offline · '+(await a.send('Browser.getVersion',{},null)).product);
    assert.deepEqual(fs.readdirSync(downloads),[path.basename(isolated)]);
    assert.equal(await ev('report.status'),'Well typed');
    const initial=await ev('s.doc');
    await a.screenshot('portable-editor');
    await drag('#drawing [data-key=F]',world(-155,-120));
    await waitFor('s.revision===1');
    assert.deepEqual((await ev('s.doc')).math,initial.math);
    assert.notDeepEqual((await ev('s.doc')).geometry,initial.geometry);
    await key('z',2);await waitFor('s.revision===2&&!Motion.active');
    assert.deepEqual(await ev('s.doc'),initial);
    await click('[data-act=moves]');await waitFor(`!!$('[data-act=rewrite]')`);await delay(240);
    await click('[data-act=rewrite]');await waitFor('s.revision===3&&!Motion.active');
    assert.equal(await ev('s.events.at(-1).kind'),'verified');
    console.log('PASS · Single copied HTML opened with network disabled, moved a generator, undid exactly and applied checked naturality.');
    for(const width of [1100,870,720,550,390,320,1430]){
      await a.resize(width,width===1430?920:840);
      const info=await ev(`(()=>{const r=$('header').getBoundingClientRect(),last=$('#ai').getBoundingClientRect(),title=$('#title').getBoundingClientRect();
        return {width:innerWidth,overflow:r.width<last.right-1,title:title.width,scroll:$('header').scrollWidth-$('header').clientWidth}})()`);
      assert.ok(!info.overflow&&info.title>=15&&info.scroll<=1,JSON.stringify(info));
    }
    await click('#document');await waitFor('dialog.open');await delay(180);
    await click('dialog [data-act=examples]');await waitFor(`!!$('dialog [data-id=projectors]')`);await delay(145);
    await click('dialog [data-id=projectors]');await waitFor(`s.doc.theory?.rules[0]?.id==='idempotent'`);await delay(240);
    assert.equal(await ev('s.doc.theory.rules[0].left.steps.length'),2);
    const current=await ev('s.doc');
    const privateKey='NOT_IN_THE_COPY_78913';
    const untrusted={...current,title:'Échange β · 私 </script><i>abc</i>',separateNotes:privateKey};
    untrusted.geometry.nodes[current.math.nodes[0].id].unrelated=privateKey;
    const input=path.join(work,'external.weave.json');
    fs.writeFileSync(input,JSON.stringify(untrusted));
    await a.openJSON(input);await waitFor('s.doc.title.includes("Échange")');
    assert.ok(await ev(`JSON.stringify(s.events).includes('${privateKey}')`));
    const board={...current,title:untrusted.title};
    delete board.geometry.nodes[current.math.nodes[0].id].unrelated;
    const rich=await share(a,downloads,true,'portable-share');
    const data=fs.readFileSync(rich,'utf8');
    const encoded=data.match(/<template id="portableDrawing">([a-zA-Z0-9+/=]*)<\/template>/)[1];
    const payload=Buffer.from(encoded,'base64').toString('utf8');
    assert.deepEqual(JSON.parse(payload),board);
    assert.ok(!payload.includes(privateKey)&&!data.includes(privateKey));
    assert.ok(!data.includes(untrusted.title));
    await click('#share');await waitFor('dialog.open&&!!$("#shareJSON")');await delay(190);
    const onlyDrawing=await download(a,downloads,'.weave.json','#shareJSON');
    assert.deepEqual(JSON.parse(fs.readFileSync(onlyDrawing,'utf8')),board);
    assert.ok(!fs.readFileSync(onlyDrawing,'utf8').includes(privateKey));
    const plain=await share(a,downloads,false);
    assert.equal(sha(fs.readFileSync(plain)),cleanHash);
    console.log('PASS · Clean export byte-identical to release. Drawing export preserved Unicode, signature, user rule and geometry, excluded extra metadata and journal.');
    assert.deepEqual(a.errors,[]);
    b=await openOffline(rich);
    assert.deepEqual(await b.evaluate('s.doc'),board);
    assert.deepEqual(await b.evaluate('[s.revision,s.events.length,s.past.length,s.future.length]'),[0,0,0,0]);
    assert.equal(await b.evaluate(`!!$('#title i')`),false);
    await b.key('t');await b.waitFor(`!!$('[data-act=findRule][data-dir=forward]')`);await delay(210);
    await b.click('[data-act=findRule][data-dir=forward]');await b.waitFor('!!$(".matchRow")');await delay(175);
    await b.click('.matchRow');await b.waitFor('dialog.open');await delay(180);
    await b.click('dialog [type=submit]');await b.waitFor('s.revision===1&&!Motion.active');
    assert.equal(await b.evaluate('s.events[0].axiom.basis.format'),'weave-assumption/1');
    const updated=await b.evaluate('s.doc');
    assert.equal(await b.evaluate(`$('#save').classList.contains('keepEdits')`),true);
    const withoutWork=await share(b,recipient,false);
    assert.equal(sha(fs.readFileSync(withoutWork)),cleanHash);
    assert.equal(await b.evaluate(`$('#save').classList.contains('keepEdits')`),true);
    // Actual navigation triggers the browser's native beforeunload confirmation.
    const reload=b.send('Page.reload').catch(()=>{});
    await delay(420);
    await b.send('Page.handleJavaScriptDialog',{accept:false});
    await reload;
    assert.deepEqual(await b.evaluate('s.doc'),updated);
    console.log('PASS · Requested a real reload after Editor only, dismissed the browser warning and retained the unsaved edits.');
    await b.resize(390,844);await delay(220);
    const next=await share(b,recipient,true,'portable-share-phone');
    assert.equal(await b.evaluate("$('#save').classList.contains('keepEdits')"),false);
    assert.ok(Math.abs(fs.statSync(rich).size-fs.statSync(next).size)<35000);
    await b.key('z',2);await b.waitFor("!!$('#save.keepEdits')&&!Motion.active");
    await b.key('y',2);await b.waitFor("!$('#save.keepEdits')&&!Motion.active");
    const json=await download(b,recipient,'.weave.json','#save');
    assert.deepEqual(JSON.parse(fs.readFileSync(json,'utf8')),updated);
    await b.navigate(fileURL(rich));assert.deepEqual(await b.evaluate('s.doc'),board);
    assert.deepEqual(b.errors,[]);
    c=await openOffline(next);
    assert.deepEqual(await c.evaluate('s.doc'),updated);
    assert.equal(await c.evaluate('s.events.length'),0);
    const clean=await share(c,third,false);
    assert.equal(sha(fs.readFileSync(clean)),cleanHash);
    assert.deepEqual(c.errors,[]);
    console.log('PASS · Two recipient profiles opened, applied the user axiom, saved JSON, re-shared an editable copy on a 390px viewport and recovered the clean app. No inherited history.');
  }catch(e){
    for(const [label,x] of Object.entries({a,b,c}))if(x){await x.screenshot('portable-error-'+label);console.error(label,await x.evaluate(`({title:s.doc.title,rev:s.revision,drawer,dialog:dialog.open&&dialog.innerText.slice(-210),message:$('#message').textContent,width:innerWidth})`),x.errors);}
    throw e;
  }finally{
    for(const x of [c,b,a])if(x)await x.close();
    if(!process.argv.includes('--keep-test'))require('./windows.cjs').clearStage(work,'portable-test-');
  }
}
module.exports={share,download,openOffline,check};
if(require.main===module)check().catch(e=>{console.error(String(e.stack||e).slice(0,2500));process.exitCode=1;});
