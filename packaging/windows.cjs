'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {root,dest,release,local,set,files,sha}=require('./render.cjs');
const runDir=path.join(root,'.test-run');
const cache=path.join(runDir,'portable-build');
const archive=path.join(dest,'Weave-3.0-Windows-x64.zip');
const web=path.join(dest,'Weave-3.0.html');
const top='Weave 3.0';
const node='node-v24.24.0-win-x64';
const pinned={
  [node+'.zip']:'97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc',
  'node.exe':'48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e',
  LICENSE:'64baf6633cdbe45fcb8c0cabcb9c278b325b1ff1f828b51481d4e4e2b4c8c7c6'
};
const compiler=path.join(process.env.SystemRoot||'','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
function ps(script,env={}){
  const shell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const text="$env:PSModulePath=$PSHOME+'\\Modules'\n$ErrorActionPreference='Stop'\n[Console]::OutputEncoding=[Text.Encoding]::UTF8\n"+script;
  return execFileSync(shell,['-NoLogo','-NoProfile','-NonInteractive','-Command',text],
    {cwd:root,encoding:'utf8',env:{...process.env,TEMP:cache,TMP:cache,...env},windowsHide:true,timeout:110000}).trim();
}
function verifyRuntime(allowDownload){
  fs.mkdirSync(cache,{recursive:true});
  const zip=path.join(cache,node+'.zip');
  if(!fs.existsSync(zip)){
    assert.ok(allowDownload,'Supply the pinned official runtime ZIP under .test-run/portable-build or request --fetch-runtime.');
    ps("Invoke-WebRequest -UseBasicParsing -Uri 'https://nodejs.org/dist/v24.24.0/"+node+".zip' -OutFile $env:WEAVE_SOURCE",
      {WEAVE_SOURCE:zip});
    console.log('Downloaded the official Node.js redistributable.');
  }
  assert.equal(sha(fs.readFileSync(zip)),pinned[node+'.zip'],'Runtime ZIP must match the published Node.js SHA-256.');
  for(const key of ['node.exe','LICENSE']){
    const full=path.join(cache,key);
    if(!fs.existsSync(full))ps(`
      Add-Type -AssemblyName System.IO.Compression.FileSystem
      $zip=[IO.Compression.ZipFile]::OpenRead($env:WEAVE_SOURCE)
      try { [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry($env:WEAVE_ENTRY),$env:WEAVE_OUTPUT,$false) } finally { $zip.Dispose() }
    `,{WEAVE_SOURCE:zip,WEAVE_ENTRY:node+'/'+key,WEAVE_OUTPUT:full});
    assert.equal(sha(fs.readFileSync(full)),pinned[key],'Unexpected runtime member '+key);
  }
  ps(`
    $sig=Get-AuthenticodeSignature -LiteralPath $env:WEAVE_RUNTIME
    if($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch '^CN=OpenJS Foundation,'){throw 'Unverified runtime publisher'}
  `,{WEAVE_RUNTIME:path.join(cache,'node.exe')});
  console.log('Node.js v24.24.0 x64 archive, executable, publisher signature and full license verified.');
}
function packagedFiles(){
  const {offline,shared}=files();
  const plan=new Map();
  function add(name,data){
    if(!/^[\p{L}\d /_.–-]+$/u.test(name)||name.includes('..')||name.startsWith('/')||plan.has(name))throw Error('Unexpected path '+name);
    if(/(?:[A-Za-z]:\\Users\\|file:\/\/\/|\.runtime[/\\]|(?:Bearer|sk-)[a-z0-9_-]{24,})/i.test(data))throw Error('Personal path or session material '+name);
    plan.set(name,data);
  }
  add('Offline/Weave-3.0.html',offline);
  for(const [name,data] of Object.entries(shared))add('App/'+name,data);
  add('Quick start.html',local('guide.html'));
  add('KERNEL.md',release('KERNEL.md'));
  for(const file of ["certificates/naturality.json","certificates/naturality-end.json","certificates/ribbon.json","certificates/two-positive.json","certificates/assumed.json","certificates/countermodel.json","certificates/square.json","certificates/map.json","certificates/map-revised.json"])add(file,release(file));
  for(const name of ['host.cjs','data.cjs'])add('App/'+name,local(name));
  for(const name of ['verify.cjs','room.cjs','canvas-link.cjs','demo.cjs','advice.schema.json'])add('App/'+name,release(name));
  const server=release('server.cjs').split('function openBrowser(url)')[0].replace(/const profile=process\.env\.WEAVE_TEST_PROFILE;[\s\S]*?function atomic\(/,
    "const runtime=require('./data.cjs');\nfunction atomic(").replace("const {spawn}=require('node:child_process');\n",'');
  assert.ok(!server.includes('WEAVE_TEST_PROFILE')&&!server.includes('function openBrowser(')&&server.includes("require('./data.cjs')"));
  add('App/server.cjs',set(server,'PORT=43127','PORT=43128')+'module.exports={launch,PORT,runtime};\n');
  add('App/inbox.cjs',set(set(release('inbox.cjs'),
    "const profile=folder===path.join(__dirname,'.runtime')?null:folder;",
    "ensure(folder===require('./data.cjs'),'Unknown workspace.');\n  const profile=null;"),
    "const work=path.join(__dirname,'.test-run');","const work=path.join(folder,'Scratch');")
    .replace('See the connection check in MCP.md.','See Quick start in the Weave window.'));
  add('App/mcp.cjs',set(release('mcp.cjs'),'Launch Weave.cmd','Weave.exe'));
  const codex=release('codex-session.cjs')
    .replace(/  if\(folder\)\{\n    const profile=path\.basename\(folder\);[\s\S]*?\n  \}/,
      "  if(folder)throw Error('Local session required.');")
    .replace("const test=process.env.WEAVE_TEST_PROFILE?runtime:null;","const test=null;")
    .replace("const work=path.join(root,'.test-run');","const work=path.join(runtime,'Scratch');")
    .replace("function save(note,folder=path.join(root,'Advice'))","function save(note,folder=path.join(require('./data.cjs'),'Advice'))")
    .replaceAll('Launch Weave.cmd','Weave.exe');
  assert.ok(!codex.includes('.test-run')&&codex.includes("folder=path.join(require('./data.cjs')"));
  add('App/codex-session.cjs',codex);
  const examples=[
    "examples/Changed-idempotence.weave.json",
    "examples/Inverse crossings.weave.json",
    "examples/Merge-naturality.weave-recording.json",
    "examples/Naturality.weave-recording.json",
    "examples/Naturality.weave.json",
    "examples/Projector-workshop.weave-recording.json",
    "examples/Projector.weave-sheet.html",
    "examples/Projectors.weave-theory.json",
    "examples/Recorded-idempotence.weave-recording.json",
    "examples/Six-projectors.weave-recording.json",
    "examples/Two positive crossings.weave.json",
    "examples/Yang–Baxter.weave.json"
];
  assert.equal(examples.length,12);
  for(const name of examples){
    assert.match(name,/^examples\/[\w –-]+\.weave(?:(?:-recording|-theory)?\.json|-sheet\.html)$/u);
    add('Examples/'+path.basename(name),release(name));
  }
  const listed=JSON.parse(server.match(/const assets=(\[[^\]]*\]);/)[1].replaceAll("'",'"'));
  for(const asset of listed)assert.ok(plan.has('App/'+asset),'Missing browser asset '+asset);
  return plan;
}
module.exports={ps,zip,clearStage,packagedFiles,verifyRuntime,archive,web,compiler,top,cache,pinned};
function buildLauncher(stage){
  const icon=path.join(cache,'Weave.ico');
  ps(`
    Add-Type -AssemblyName System.Drawing
    function New-WeaveStroke([string]$hex,[single]$width) {
      $p=[Drawing.Pen]::new([Drawing.ColorTranslator]::FromHtml($hex),$width)
      $p.StartCap='Round'
      $p.EndCap='Round'
      return $p
    }
    $over=New-WeaveStroke '#315ed2' 5
    $gap=New-WeaveStroke '#ffffff' 11
    $under=New-WeaveStroke '#df7136' 5
    foreach($size in @(16,24,32,48,64,128,256)){
      $bitmap=[Drawing.Bitmap]::new($size,$size)
      $g=[Drawing.Graphics]::FromImage($bitmap)
      $g.SmoothingMode='AntiAlias'
      $scale=$size/36.0
      $g.ScaleTransform($scale,$scale)
      $g.DrawBezier($under,28,4,28,17,8,19,8,32)
      $g.DrawBezier($gap,8,4,8,17,28,19,28,32)
      $g.DrawBezier($over,8,4,8,17,28,19,28,32)
      $g.Dispose()
      $bitmap.Save($env:WEAVE_ICON+"."+$size+".png",[Drawing.Imaging.ImageFormat]::Png)
      $bitmap.Dispose()
    }
  `,{WEAVE_ICON:icon});
  // PNG resources preserve the color and transparent edges at every DPI.
  const sizes=[16,24,32,48,64,128,256],header=Buffer.alloc(6+16*sizes.length);
  header.writeUInt16LE(1,2);
  header.writeUInt16LE(sizes.length,4);
  let offset=header.length;
  const pages=sizes.map((size,index)=>{
    const data=fs.readFileSync(icon+'.'+size+'.png');
    const start=6+index*16;
    header[start]=header[start+1]=size%256;
    header.writeUInt16LE(1,start+4);
    header.writeUInt16LE(32,start+6);
    header.writeUInt32LE(data.length,start+8);
    header.writeUInt32LE(offset,start+12);
    offset+=data.length;
    return data;
  });
  fs.writeFileSync(icon,Buffer.concat([header,...pages]));
  const exe=path.join(stage,'Weave.exe');
  execFileSync(compiler,['/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001',
    '/win32icon:'+icon,'/resource:'+icon+'.128.png,WeaveLogo.png','/win32manifest:'+path.join(__dirname,'Weave.manifest'),'/out:'+exe,
    '/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll','/reference:System.Web.Extensions.dll',path.join(__dirname,'Launcher.cs')],
    {windowsHide:true,cwd:root,stdio:'inherit',env:{...process.env,TEMP:cache,TMP:cache}});
  assert.ok(fs.statSync(exe).size>9000);
}
function zip(stage,file){
  ps(`
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    Add-Type -AssemblyName System.IO.Compression
    $root=$env:WEAVE_STAGE
    $zip=[IO.Compression.ZipFile]::Open($env:WEAVE_ARCHIVE,[IO.Compression.ZipArchiveMode]::Create,[Text.Encoding]::UTF8)
    try {
      foreach($entry in [IO.Directory]::EnumerateFiles($root,'*',[IO.SearchOption]::AllDirectories)){
        $name=$entry.Substring($root.Length+1).Replace('\\','/')
        $z=$zip.CreateEntry($name,[IO.Compression.CompressionLevel]::Optimal)
        $z.LastWriteTime=[DateTimeOffset]::new(2026,12,15,0,0,0,[TimeSpan]::Zero)
        $src=[IO.File]::OpenRead($entry)
        try {
          $out=$z.Open()
          try { $src.CopyTo($out) } finally { $out.Dispose() }
        } finally { $src.Dispose() }
      }
    } finally { $zip.Dispose() }
  `,{WEAVE_STAGE:stage,WEAVE_ARCHIVE:file});
}
function clearStage(resolved,prefix){
  const full=path.resolve(resolved);
  assert.ok(path.dirname(full)===runDir&&path.basename(full).startsWith(prefix));
  assert.equal(fs.realpathSync(full),full);
  fs.rmSync(full,{recursive:true,force:false,maxRetries:4,retryDelay:220});
}
function build(){
  assert.equal(process.platform,'win32');
  verifyRuntime(process.argv.includes('--fetch-runtime'));
  fs.mkdirSync(dest,{recursive:true});
  const tmp=fs.mkdtempSync(path.join(runDir,'portable-stage-'));
  const stage=path.join(tmp,top);fs.mkdirSync(stage);
  buildLauncher(stage);
  const plan=packagedFiles();
  for(const [item,body] of plan){
    const target=path.join(stage,item);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,body,'utf8');
  }
  fs.copyFileSync(path.join(cache,'LICENSE'),path.join(stage,'App','Node-LICENSE.txt'));
  fs.copyFileSync(path.join(cache,'node.exe'),path.join(stage,'App','node.exe'));
  console.log('Included '+(plan.size+3)+' files. Building the ZIP…');
  const pending=path.join(cache,'pending-'+path.basename(tmp)+'.zip');
  zip(tmp,pending);
  assert.ok(fs.statSync(pending).size>26000000);
  fs.renameSync(pending,archive);
  fs.copyFileSync(path.join(stage,'Offline',path.basename(web)),web);
  const sums=[web,archive].map(file=>{
    const hash=sha(fs.readFileSync(file));
    console.log(path.basename(file),fs.statSync(file).size,'bytes · SHA-256',hash);
    return hash+'  '+path.basename(file)+'\n';
  }).join('');
  fs.writeFileSync(path.join(dest,'SHA256SUMS.txt'),sums);
  clearStage(tmp,'portable-stage-');
}
if(require.main===module)build();
