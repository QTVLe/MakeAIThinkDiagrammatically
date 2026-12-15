'use strict';
// Installable static distribution. No executable backend is copied to it.
const fs=require('node:fs'),path=require('node:path');
const {dest,root,files,local,set,sha}=require('./render.cjs');
const {zip,ps,cache,clearStage}=require('./windows.cjs');
const runDir=path.join(root,'.test-run');
const archive=path.join(dest,'Weave-3.0-Tablet.zip'),name='Weave-Tablet';
const icons=[180,192,512];
const manifest={
  name:'Weave · String diagrams',short_name:'Weave',
  description:'Draw and check typed string diagrams with a pen.',
  id:'./index.html',start_url:'./index.html',scope:'./',lang:'en',
  display:'standalone',theme_color:'#101826',background_color:'#101826',
  icons:icons.map(n=>({src:'icon-'+n+'.png',sizes:n+'x'+n,type:'image/png'}))
};
function drawIcons(dir){
  ps(`
    Add-Type -AssemblyName System.Drawing
    function New-WeaveTabletPen([string]$hex,[single]$width){
      $p=[Drawing.Pen]::new([Drawing.ColorTranslator]::FromHtml($hex),$width)
      $p.StartCap='Round'
      $p.EndCap='Round'
      return $p
    }
    $over=New-WeaveTabletPen '#759DFE' 5
    $gap=New-WeaveTabletPen '#101826' 10
    $under=New-WeaveTabletPen '#F59865' 5
    foreach($size in @(180,192,512)){
      $bitmap=[Drawing.Bitmap]::new($size,$size)
      $g=[Drawing.Graphics]::FromImage($bitmap)
      $g.Clear([Drawing.ColorTranslator]::FromHtml('#101826'))
      $g.SmoothingMode='AntiAlias'
      $g.ScaleTransform($size/46.0,$size/46.0)
      $g.TranslateTransform(5,5)
      $g.DrawBezier($under,28,4,28,17,8,19,8,32)
      $g.DrawBezier($gap,8,4,8,17,28,19,28,32)
      $g.DrawBezier($over,8,4,8,17,28,19,28,32)
      $g.Dispose()
      $bitmap.Save((Join-Path $env:WEAVE_ICONS ('icon-'+$size+'.png')),[Drawing.Imaging.ImageFormat]::Png)
      $bitmap.Dispose()
    }
    $over.Dispose()
    $under.Dispose()
    $gap.Dispose()
  `,{WEAVE_ICONS:dir});
}
function page(){
  const js=local('tablet-app.js');
  const {offline}=files();
  const hash=sha(js,'base64');
  let html=set(offline,"; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none';",
    " 'sha256-"+hash+"'; style-src 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self'; manifest-src 'self'; connect-src 'none';");
  const extra=`<link rel="manifest" href="./weave.webmanifest">
<link rel="apple-touch-icon" sizes="180x180" href="./icon-180.png">
<meta name="theme-color" content="#101826">
<meta name="apple-mobile-web-app-title" content="Weave">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<style>
html[data-tablet] #document::after{content:'';height:7px;width:7px;flex:none;border-radius:50%;background:#efa454}
html[data-tablet=ready] #document::after{background:#27bb9b}
@media (pointer:coarse){input,select,textarea{font-size:16px!important}button{touch-action:manipulation}}
</style>`;
  html=set(html,'</head>\n<body>\n<header>',extra+'\n</head>\n<body>\n<header>');
  return set(html,'\n</body>\n</html>','\n<script>'+js+'</script>\n</body>\n</html>');
}
function build(){
  fs.mkdirSync(cache,{recursive:true});fs.mkdirSync(dest,{recursive:true});
  const tmp=fs.mkdtempSync(path.join(runDir,'tablet-build-')),dir=path.join(tmp,name);
  const pending=path.join(cache,path.basename(tmp)+'.zip');
  try{
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(tmp,'Start here.txt'),local('tablet-install.txt'));
    const asset=(file,bytes)=>fs.writeFileSync(path.join(dir,file),bytes);
    asset('index.html',page());asset('weave.webmanifest',JSON.stringify(manifest,null,2));
    drawIcons(dir);
    const hashes=Object.fromEntries(fs.readdirSync(dir).sort().map(k=>[k,sha(fs.readFileSync(path.join(dir,k)))]));
    asset('weave-worker.js',set(set(local('tablet-worker.js'),'__WEAVE_ASSET_DIGESTS__',JSON.stringify(hashes)),
      '__WEAVE_BUILD__',sha(JSON.stringify(hashes))));
    zip(tmp,pending);
    fs.renameSync(pending,archive);
    console.log(path.basename(archive),fs.statSync(archive).size,'bytes · SHA-256',sha(fs.readFileSync(archive)));
  }finally{clearStage(tmp,'tablet-build-');}
}
module.exports={page,manifest,archive,name,build};
if(require.main===module)build();
