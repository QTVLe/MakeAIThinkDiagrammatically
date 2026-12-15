'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn,execFileSync}=require('node:child_process'),{once}=require('node:events');
const {pathToFileURL}=require('node:url');
const {runDir,startBrowser,delay,root}=require('../tests/browser.cjs');
const {ps,packagedFiles,archive,web,compiler,top,cache,pinned,clearStage}=require('./windows.cjs');
const {share,openOffline}=require('./check-editor.cjs');
const {sha}=require('./render.cjs');
const base='http://127.0.0.1:43128/';
async function health(){
  try{const r=await fetch(base+'health',{signal:AbortSignal.timeout(1000),redirect:'error'});return r.ok?(await r.json()).instance:'busy';}
  catch(e){if(e.cause?.code==='ECONNREFUSED')return null;throw e;}
}
const temp='portable-unpack-';
function extract(work){
  const manifest=fs.readFileSync(path.join(root,'dist','SHA256SUMS.txt'),'utf8');
  for(const file of [archive,web])assert.ok(manifest.includes(sha(fs.readFileSync(file))+'  '+path.basename(file)+'\n'));
  const target=path.join(work,'Extracted for β');
  const out=ps(`
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip=[IO.Compression.ZipFile]::OpenRead($env:WEAVE_ZIP)
    try {
      foreach($item in $zip.Entries){
        if((-not $item.FullName.StartsWith('Weave 3.0/')) -or $item.FullName.Contains('..') -or $item.FullName.Contains('\\') -or $item.FullName.Contains(':')){throw 'Invalid archive entry'}
        [Console]::WriteLine($item.FullName)
      }
    } finally { $zip.Dispose() }
    [IO.Compression.ZipFile]::ExtractToDirectory($env:WEAVE_ZIP,$env:WEAVE_UNPACK)
    `,{WEAVE_ZIP:archive,WEAVE_UNPACK:target});
  const folder=path.join(target,top), entries=out.replaceAll('\r','').trim().split('\n');
  const plan=packagedFiles();
  const extra=['Weave.exe','App/node.exe','App/Node-LICENSE.txt'];
  const inventory=[...plan.keys(),...extra].map(name=>top+'/'+name).sort();
  assert.deepEqual(entries.sort(),inventory);
  for(const [file,data] of plan){
    const actual=fs.readFileSync(path.join(folder,file),'utf8');
    assert.equal(sha(actual),sha(data),file);
    if(process.env.USERNAME&&process.env.USERNAME.length>3)assert.ok(!actual.toLowerCase().includes(process.env.USERNAME.toLowerCase()),'Local username in '+file);
    assert.ok(!actual.toLowerCase().includes(root.toLowerCase()),'Local path in '+file);
    if(/\.json$/.test(file))JSON.parse(actual);
    if(/\.c?js$/.test(file))new (require('node:vm').Script)(actual,{filename:file});
  }
  for(const [name,board,status,scope] of [
    ['naturality','naturality-end',0,'free'],['assumed','map',0,'conditional'],
    ['assumed','map-revised',2,'conditional'],['countermodel','map-revised',0,'presentation']
  ]){
    const result=require('node:child_process').spawnSync(path.join(folder,'App','node.exe'),
      ['App/verify.cjs','certificates/'+name+'.json','--against','certificates/'+board+'.json'],
      {cwd:folder,env:environment(work),encoding:'utf8',windowsHide:true,timeout:12000});
    assert.equal(result.status,status,result.stderr);
    const audit=JSON.parse(result.stdout);
    assert.equal(audit.scope,scope);assert.ok(audit.valid);assert.equal(audit.current,status===0);
  }
  console.log('PASS · Bundled checker verified naturality, historical assumptions and a finite scalar counterexample.');
  const exe=fs.readFileSync(path.join(folder,'Weave.exe'));
  for(const enc of ['utf8','utf16le'])assert.ok(!exe.includes(Buffer.from(root,enc)));
  assert.equal(sha(fs.readFileSync(path.join(folder,'App','node.exe'))),pinned['node.exe']);
  assert.equal(sha(fs.readFileSync(path.join(folder,'App','Node-LICENSE.txt'))),pinned.LICENSE);
  assert.equal(sha(fs.readFileSync(path.join(folder,'Offline',path.basename(web)))),sha(fs.readFileSync(web)));
  console.log(`PASS · ${inventory.length} expected ZIP entries, exactly one root, clean drawings and no profile paths. Official engine and license match.`);
  return folder;
}
function environment(profile){
  const env={...process.env};
  for(const k of Object.keys(env))if(/^(path|localappdata|temp|tmp|node_options|node_path|weave_.+|codex_.+|openai_.+)$/i.test(k))delete env[k];
  const sys=process.env.SystemRoot;
  return {...env,LOCALAPPDATA:profile,TEMP:profile,TMP:profile,Path:path.join(sys,'System32')+';'+sys};
}
async function exerciseControls(folder,work){
  const driver=path.join(work,'FormCheck.exe'),exe=path.join(folder,'Weave.exe');
  execFileSync(compiler,['/nologo','/target:exe','/platform:x64','/codepage:65001','/out:'+driver,
    '/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll',path.join(__dirname,'CheckLauncher.cs')],
    {cwd:work,stdio:'inherit',windowsHide:true,env:{...process.env,TEMP:cache,TMP:cache}});
  const profile=path.join(work,'Form user');fs.mkdirSync(profile);
  const app=path.join(folder,'App'),screen=path.join(runDir,'portable-launcher.png');
  const result=execFileSync(driver,[exe,screen],{cwd:work,env:environment(profile),encoding:'utf8',windowsHide:true,timeout:36000});
  const setup=JSON.parse(result.trim());
  assert.deepEqual(setup,{mcpServers:{weave:{command:path.join(app,'node.exe'),args:[path.join(app,'mcp.cjs')]}}});
  assert.equal(await health(),null);
  assert.equal(fs.existsSync(path.join(profile,'Weave','3.0','access.json')),false);
  console.log('PASS · Rendered the extracted Windows form, validated MCP setup and invoked Try MCP demo and Quit Weave. Clipboard left untouched.');
}
async function launch(folder,profile){
  assert.equal(await health(),null,'Port 43128 in use. Leave any existing process alone.');
  const proc=spawn(path.join(folder,'Weave.exe'),['--stdio'],{cwd:profile,windowsHide:true,env:environment(profile),stdio:['pipe','pipe','pipe']});
  const closed=once(proc,'exit');
  const access=path.join(profile,'Weave','3.0','access.json');
  let stopped=false;
  async function stop(){
    if(stopped)return;
    stopped=true;
    proc.stdin.end();
    let timer;
    const code=await Promise.race([closed,new Promise(r=>{timer=setTimeout(()=>r(null),7500);})]);
    clearTimeout(timer);
    if(!code){proc.kill();await closed;throw Error('The Weave launcher did not exit cleanly.');}
    assert.equal(code[0],0);
    assert.equal(fs.existsSync(access),false,'Stale access credentials');
    assert.equal(await health(),null,'Host is still listening');
  }
  try{
    for(let n=0;n<120&&proc.exitCode===null;n++){
      if(fs.existsSync(access)){
        const id=JSON.parse(fs.readFileSync(access,'utf8')).instance;
        if(await health()===id)return {stop,id};
      }
      await delay(115);
    }
    throw Error('The packaged Windows app did not reach readiness. Exit '+proc.exitCode);
  }catch(e){await stop();throw e;}
}
async function check(){
  assert.equal(await health(),null,'Close your packaged copy of Weave before testing.');
  const work=fs.mkdtempSync(path.join(runDir,temp)),profile=path.join(work,'Local user');
  fs.mkdirSync(profile);
  let app,b;
  try{
    const folder=extract(work);
    const before=fs.readdirSync(folder,{recursive:true}).sort();
    await exerciseControls(folder,work);
    app=await launch(folder,profile);
    console.log('PASS · Actual Weave.exe started under a fresh local profile, outside its own directory, without Node on PATH.');
    const session=path.join(profile,'Weave','3.0','session.json');
    if(!process.argv.includes('--launcher-only')){
      assert.equal((await fetch(base+'session')).status,403);
      assert.equal((await fetch(base+'health',{headers:{origin:'https://example.invalid'}})).status,403);
      assert.equal((await fetch(base+'data.cjs')).status,403);
      b=await startBrowser(base,1450,930);
      const current=await exerciseCanvas(b,work,folder,profile);
      assert.deepEqual(JSON.parse(fs.readFileSync(session,'utf8')).doc,current);
      await b.close();b=null;
      const old=app.id;
      await app.stop();app=null;
      app=await launch(folder,profile);
      assert.notEqual(old,app.id);
      b=await startBrowser(base,1390,920);
      await b.waitFor('live.ready&&s.revision>0');
      assert.deepEqual(await b.evaluate('s.doc'),current);
      assert.equal(await b.evaluate('live.access'),'review');
      await b.key('z',2);await b.waitFor('s.future.length>0&&!Motion.active&&!live.pending');
      assert.equal(await b.evaluate('s.events.at(-1).action'),'undo');
      await b.openJSON(path.join(folder,'Examples','Naturality.weave-recording.json'));
      await b.waitFor('!!playing');
      assert.deepEqual(b.errors,[]);
      await b.close();b=null;
      console.log('PASS · Restart opened the same drawing with a fresh session, undo remained available and an included recording opened for replay.');
    }
    await app.stop();app=null;
    assert.deepEqual(fs.readdirSync(folder,{recursive:true}).sort(),before);
    console.log('PASS · Clean shutdown, access revoked, port released and no new files in the distribution.');
  }catch(e){
    if(b){
      try{await b.screenshot('portable-windows-error');console.error(await b.evaluate(`({rev:s.revision,title:s.doc.title,drawer,open:dialog.open,status:$('#message').textContent,errors:$('#error')?.textContent})`),b.errors.slice(-3));}catch{}
    }
    console.error('Test directory',path.basename(work));
    throw e;
  }finally{
    if(b)await b.close();
    if(app)await app.stop();
    if(!process.argv.includes('--keep-test'))clearStage(work,temp);
  }
}
if(require.main===module)check().catch(e=>{console.error(String(e.stack||e).slice(0,2100));process.exitCode=1;});
async function exerciseCanvas(b,work,folder,profile){
  const {click,waitFor,key,evaluate:ev}=b;
  await waitFor('live.ready&&!standalone&&report.status==="Well typed"');
  console.log('Windows canvas · '+(await b.send('Browser.getVersion',{},null)).product);
  assert.equal(await ev('live.access'),'review');
  assert.equal(await ev('s.revision'),0);
  const start=await ev('s.doc');
  await b.drag('#drawing [data-key=F]',b.world(-150,-115));
  await waitFor('s.revision===1&&!live.pending&&!Motion.active');
  assert.deepEqual(await ev('s.doc.math'),start.math);
  await key('z',2);
  await waitFor('s.revision===2&&!live.pending&&!Motion.active');
  assert.deepEqual(await ev('s.doc'),start);
  await key('Escape');await delay(220);
  await click('#ai');await waitFor(`!!$('#drawer [data-act=askCodex]')`);await delay(250);
  await click('#drawer [data-act=askCodex]');await waitFor(`dialog.open && $('#askOnce')&&!$('#askOnce').disabled`);
  await delay(200);await click('.adviceConsent [data-act=close]');await waitFor('!dialog.open');
  assert.ok(fs.readdirSync(path.join(profile,'Weave','3.0')).every(n=>!n.startsWith('advice-')));
  await click('#ai');await delay(240);
  console.log('PASS · Browser drag and undo, human-review default, protected room routes and cancellation before sending any Codex request.');
  const demo=()=>{
    const app=path.join(folder,'App');
    const txt=execFileSync(path.join(app,'node.exe'),[path.join(app,'demo.cjs')],{cwd:work,windowsHide:true,env:environment(profile),encoding:'utf8',timeout:18000});
    assert.match(txt,/Proposed/);
  };
  demo();
  await waitFor('live.proposal?.steps?.length===1');
  await click('#review [data-act=preview]');await waitFor('!!preview');
  assert.deepEqual(await ev('s.doc'),start);
  await delay(315);
  await b.screenshot('portable-mcp-preview');
  await click('#review [data-act=reject]');await waitFor('!live.proposal&&!preview');
  assert.deepEqual(await ev('s.doc'),start);
  demo();
  await waitFor('live.proposal?.steps?.length===1');
  await click('#review [data-act=accept]');
  await waitFor('s.revision===3&&!live.run&&!live.pending&&!Motion.active',9200);
  assert.equal(await ev('s.events.at(-1).kind'),'verified');
  assert.equal(await ev('s.events.at(-1).actor'),'ai');
  const updated=await ev('s.doc');
  assert.notDeepEqual(updated.math,start.math);
  console.log('PASS · Bundled scripted MCP proposed naturality, preview did not mutate, reject preserved the document, explicit Apply committed one checked move.');
  const downloads=path.join(work,'Exports');fs.mkdirSync(downloads);
  await b.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  const other=await startBrowser(base,1300,880);
  try{
    await other.waitFor('live.ready&&s.revision===3');
    // Count download activations in the document, independent of temporary
    // browser housekeeping files in the download directory.
    await ev(`(()=>{
      const original=HTMLAnchorElement.prototype.click;
      window.shareActivations=[];
      HTMLAnchorElement.prototype.click=function(){
        if(this.download)shareActivations.push(this.download);
        return original.apply(this,arguments);
      };
    })()`);
    await click('#share');await waitFor('dialog.open&&!!$("#withDrawing")');await delay(200);
    await other.key('z',2);await waitFor('s.revision===4&&!Motion.active');
    await click('#withDrawing');await waitFor("dialog.open&&$('#error').textContent.includes('drawing changed')");
    await ev("$('#shareJSON').scrollIntoView({block:'nearest'});$('#error').textContent=''");
    await click('#shareJSON');await waitFor("dialog.open&&$('#error').textContent.includes('drawing changed')");
    await key('Escape');await waitFor('!dialog.open');
    await delay(500);
    assert.deepEqual(await ev('shareActivations'),[]);
    assert.deepEqual(fs.readdirSync(downloads).filter(x=>!x.endsWith('.crdownload')),[]);
    await other.key('y',2);
    await waitFor('s.revision===5&&!Motion.active');
    assert.deepEqual(await ev('s.doc'),updated);
    assert.deepEqual(other.errors,[]);
    console.log('PASS · A change in another browser blocked a stale Share dialog, produced no file and allowed a fresh share after redo.');
  }finally{await other.close();}
  const plain=await share(b,downloads,false);
  assert.equal(sha(fs.readFileSync(plain)),sha(fs.readFileSync(web)));
  const rich=await share(b,downloads,true,'portable-windows-share');
  assert.deepEqual(await ev('shareActivations'),[path.basename(plain),path.basename(rich)]);
  const carried=await openOffline(rich);
  try{
    assert.deepEqual(await carried.evaluate('s.doc'),updated);
    assert.deepEqual(await carried.evaluate('[s.revision,s.events.length]'),[0,0]);
    assert.deepEqual(carried.errors,[]);
    const guide=pathToFileURL(path.join(folder,'Quick start.html')).href;
    await carried.send('Page.navigate',{url:guide});
    await carried.waitFor(`location.href===${JSON.stringify(guide)}&&!!document.querySelector('.go')`);
    await delay(230);await carried.screenshot('portable-quick-start');
    await carried.resize(375,819);
    assert.ok(await carried.evaluate('document.documentElement.scrollWidth<=innerWidth'));
    await carried.click('.go');
    await carried.waitFor("typeof s!=='undefined'&&standalone&&report.status==='Well typed'");
    assert.equal(await carried.evaluate('s.doc.title'),'Naturality');
    assert.deepEqual(carried.errors,[]);
  }finally{await carried.close();}
  assert.deepEqual(b.errors,[]);
  console.log('PASS · Full Windows room exported the standalone app and the result. A new browser opened both it and Quick start → offline editor disconnected.');
  return updated;
}
