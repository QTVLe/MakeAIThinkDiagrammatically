'use strict';
// Build from the application sources in this checkout. Never serialize a running workspace.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.dirname(__dirname),dest=path.join(root,'dist');
const sources=new Set([
  "KERNEL.md",
  "certificates/naturality.json",
  "certificates/naturality-end.json",
  "certificates/ribbon.json",
  "certificates/two-positive.json",
  "certificates/assumed.json",
  "certificates/countermodel.json",
  "certificates/square.json",
  "certificates/map.json",
  "certificates/map-revised.json",
  "advice-ui.js",
  "advice.js",
  "advice.schema.json",
  "assembly.js",
  "block-law.js",
  "codex-session.cjs",
  "compare.js",
  "cuts.js",
  "demo.cjs",
  "editing.js",
  "equations.js",
  "examples.js",
  "geometry.js",
  "inbox.cjs",
  "inbox.js",
  "index.html",
  "journal.js",
  "kernel.js",
  "verification.js",
  "proof-ui.js",
  "proof.css",
  "night.css",
  "duals.js",
  "structures.js",
  "structure-ui.js",
  "pen.js",
  "canvas-image.js",
  "canvas-link.cjs",
  "strands.js",
  "strand-ui.js",
  "lessons.js",
  "live.js",
  "mcp.cjs",
  "model.js",
  "motion.js",
  "playback.js",
  "presentation.js",
  "recording.js",
  "review.js",
  "verify.cjs",
  "room.cjs",
  "rules.js",
  "server.cjs",
  "sketchbook.css",
  "sketchbook.js",
  "studio.css",
  "studio.js",
  "style.css",
  "theory-ui.js",
  "theory.css",
  "theory.js",
  "timeline.js",
  "view.js",
  "weave.svg",
  "workspace.js",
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
]);
function release(name){
  if(!sources.has(name))throw Error('Unexpected input '+name);
  const file=path.resolve(root,name);
  if(fs.realpathSync(file)!==file||!fs.lstatSync(file).isFile())throw Error('Expected a regular project file '+name);
  return fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
}
function local(name){return fs.readFileSync(path.join(__dirname,name),'utf8').replace(/\r\n/g,'\n');}
function set(text,old,value){
  if(!text.includes(old)||text.indexOf(old)!==text.lastIndexOf(old))throw Error('Unexpected input around '+old.slice(0,80));
  return text.replace(old,()=>value);
}
const sha=(s,encoding='hex')=>crypto.createHash('sha256').update(s).digest(encoding);
const b64=text=>Buffer.from(text).toString('base64');
const boardToken='__WEAVE_DRAWING_DATA__',templateToken='__WEAVE_RELEASE_SOURCE__';
const transfer=`<template id="portableSource">${templateToken}</template>
<template id="portableDrawing">${boardToken}</template>`;
const offlinePanel=`'use strict';
const AdviceUI={
  bind(){},refreshStatus(){},
  inspect(){message('Advice belongs to the local Windows session where it was requested.');},
  offline(){
    return '<h3>Offline editor</h3><p>This file works on its own. Open <b>Share</b> for an editable HTML copy or <b>Save</b> for just the drawing.</p>'+
      '<h3>Optional AI tools</h3><p>For a local MCP connection or a read-only Codex consultation, open <b>Weave.exe</b> from the full Windows edition and import your saved drawing from the title menu.</p>'+
      '<h3>Your selection</h3><p class="ids">'+esc(selected.join(', ')||'Nothing selected')+'</p>';
  }
};`;
function files(){
  let index=release('index.html');
  const scripts=[...index.matchAll(/<script defer src="([\w.-]+\.js)"><\/script>/g)].map(m=>m[1]);
  const styles=[...index.matchAll(/<link rel="stylesheet" href="([\w.-]+\.css)">/g)].map(m=>m[1]);
  if(scripts.at(-1)!=='workspace.js'||!styles.length)throw Error('Unexpected release entry point.');
  index=set(index,'  <button id="ai"',`  <button id="share" data-act="shareCopy" title="Download an editable HTML copy to share" aria-label="Share an editable copy"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3m-5 5 5-5 5 5M5 12H3v9h18v-9h-2"/></svg><span>Share</span></button>
  <button id="ai"`);
  index=set(index,'</body>',transfer+'\n</body>');
  const logo=release('weave.svg');
  const workspace=set(release('workspace.js'),"  labAbout:Lab.details,labPreview:Lab.previewMove,","  labAbout:Lab.details,labPreview:Lab.previewMove,\n  shareCopy:()=>Portable.sheet(),");
  const css=local('portable.css');
  const portable=local('portable.js');
  const shared={};
  for(const name of [...styles,...scripts])shared[name]=release(name);
  shared['workspace.js']=workspace;
  const marker='\n/* Lab layer.';
  const split=shared['studio.css'].indexOf(marker);
  if(split<1)throw Error('Missing Lab styles');
  const labCSS=shared['studio.css'].slice(split);
  shared['studio.css']=shared['studio.css'].slice(0,split-1)+css;
  const common=index.replace('Weave · String diagrams','Weave 3.0 · String diagrams');
  const embedded={...shared};
  embedded['workspace.js']=set(set(set(set(workspace,
    "const standalone=location.protocol==='file:';","const standalone=true;"),
    "const storageKey='weave-lab-source-1';","const storageKey='weave-3-offline';"),
    'function saveLocal(){','function saveLocal(){\n  if(Portable.attached){Portable.changed();return;}'),
    'if(standalone){restoreLocal();refresh();fit();}',"if(standalone){Portable.restore();refresh();fit();}");
  embedded['workspace.js']=set(embedded['workspace.js'],"if(typeof Portable!=='undefined')Portable.exported(s.doc);","Portable.exported(s.doc);");
  embedded['sketchbook.js']=set(embedded['sketchbook.js'],"indexedDB.open('weave-lab-source-sketchbook',1)","indexedDB.open('weave-playtest-sketchbook',1)");
  embedded['advice-ui.js']=offlinePanel;
  const includes=scripts.filter(name=>!['live.js','inbox.js'].includes(name));
  const blocks=includes.map(name=>(name==='workspace.js'?portable+'\n':'')+embedded[name]);
  for(const block of blocks)if(/<\/script|__WEAVE_(?:RELEASE_SOURCE|DRAWING_DATA)__/i.test(block))throw Error('Unsafe inline script payload');
  const security=`default-src 'none'; script-src ${blocks.map(b=>"'sha256-"+sha(b,'base64')+"'").join(' ')}; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`;
  const base=common.replace('Weave 3.0 · String diagrams','Weave 3.0 · Offline editor')
    .replace('<meta charset="utf-8">',`<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${security}">`)
    .replaceAll('weave.svg','data:image/svg+xml;base64,'+b64(logo))
    .replace(/<link rel="stylesheet" href="([\w.-]+\.css)">/g,(_,file)=>`<style>${embedded[file]}</style>`)
    .replace(/<script defer src="[\w.-]+\.js"><\/script>\n?/g,'')
    .replace('</head>',()=>'<style>'+labCSS+'</style>\n</head>')
    .replace('</body>',()=>blocks.map(txt=>`<script>${txt}</script>`).join('\n')+'\n</body>');
  const encoded=b64(base);
  const page=html=>set(set(html,templateToken,encoded),boardToken,'');
  const offline=page(base);
  if(/<script [^>]*src=|<link rel="stylesheet"|fetch\(['"`]/i.test(offline))throw Error('Offline bundle contains an external dependency');
  // Full edition loads the normal local room. Its Share command also creates
  // the same sealed offline program. No network capability follows a copy.
  shared['index.html']=page(common);
  shared['workspace.js']=portable+'\n'+workspace;
  shared['studio.css']+='\n'+labCSS;
  shared['weave.svg']=logo;
  shared['advice-ui.js']=shared['advice-ui.js']
    .replace(/<details><summary>Using a file or another client<\/summary>[\s\S]*?<\/details>/,
      '<details><summary>Using another client</summary><p>In the Weave window choose <b>Try MCP demo</b> for an offline rehearsal, or <b>Copy MCP setup</b> to configure an existing local client. Keep <b>Preview first</b> while reviewing changes.</p></details>')
    .replaceAll('Launch Weave.cmd','Weave.exe').replaceAll('Try MCP demo.cmd','Try MCP demo');
  shared['live.js']=shared['live.js'].replaceAll('Launch Weave.cmd','Weave.exe')
    .replace('open Try MCP demo.cmd','choose Try MCP demo in the Weave window');
  return {offline,shared};
}
function makeOffline(){
  const {offline}=files();
  fs.mkdirSync(dest,{recursive:true});
  const file=path.join(dest,'Weave-3.0.html');
  fs.writeFileSync(file,offline);
  console.log(path.basename(file),Buffer.byteLength(offline),'bytes · SHA-256',sha(offline));
}
module.exports={root,dest,release,local,set,files,sha};
if(require.main===module)makeOffline();
