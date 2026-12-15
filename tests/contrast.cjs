'use strict';
// Focused computed-color check for UI copy in the browser. It cannot see
// background images, fonts, user-chosen strand colors or composited SVG.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {startBrowser,delay,runDir}=require('./browser.cjs');
const {launch}=require('../server.cjs');
function audit(root=document.body){
  function rgb(text){
    const [r,g,b,a=1]=text.match(/[\d.]+/g).map(Number);
    return [r,g,b,a];
  }
  const over=(color,base)=>base.slice(0,3).map((c,i)=>color[i]*color[3]+c*(1-color[3]));
  const luminance=color=>color.slice(0,3).reduce((t,c,i)=>{
    const n=c/255;
    return t+(n<=.04045?n/12.92:((n+.055)/1.055)**2.4)*[.2126,.7152,.0722][i];
  },0);
  const failed=[];
  for(const el of root.querySelectorAll('*')){
    if(!(el instanceof HTMLElement)||el.closest('svg,script,template,style,[hidden],button:disabled,option'))continue;
    if(!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))continue;
    const text=[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim();
    if(!text||el.closest('.sig em,.tile.object em,.strandSwatch,.inkSwatches,.chipRow em,.mini em'))continue;
    const css=getComputedStyle(el);
    if(css.filter!=='none')continue;
    const parents=[];
    let p=el;while(p){parents.unshift(p);p=p.parentElement;}
    let bg=[255,255,255];
    for(const ancestor of parents)bg=over(rgb(getComputedStyle(ancestor).backgroundColor),bg);
    const fg=over(rgb(css.color),bg),a=luminance(fg),b=luminance(bg);
    const ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    const size=parseFloat(css.fontSize);
    const required=size>=24||size>=18.67&&parseInt(css.fontWeight)>=700?3:4.5;
    const label=e=>e.id?'#'+e.id:e.tagName.toLowerCase()+(e.className?'.'+e.className.split(' ').join('.'):'');
    if(ratio+.001<required)failed.push({text:text.slice(0,34),el:label(el.parentElement)+' '+label(el),fg:fg.map(Math.round).join(','),bg:bg.map(Math.round).join(','),ratio:+ratio.toFixed(2)});
  }
  return failed;
}
async function test(){
  fs.mkdirSync(runDir,{recursive:true});
  const folder=fs.mkdtempSync(path.join(runDir,'room-')),app=await launch({port:0,folder});
  const b=await startBrowser(app.base+'/',1440,940),issues={};
  const {click,waitFor,evaluate:ev,key}=b;
  const tap=async sel=>{
    const el='document.querySelector('+JSON.stringify(sel)+')';
    await waitFor('!!'+el);
    await ev(el+'.scrollIntoView({block:"nearest"})');await delay(130);await click(sel);
  };
  async function check(name){
    await delay(170);
    const list=await ev('('+audit.toString()+')(dialog.open?dialog:document.body)');
    for(const item of list){
      const k=item.fg+'/'+item.bg;
      if(!issues[k])issues[k]={...item,name};
    }
  }
  const close=async()=>{await key('Escape');await delay(100);};
  try{
    await waitFor('live?.ready');
    await check('board');await click('#document');await check('files');await close();
    await click('#status');await check('status');await close();
    await click('[data-key="F"]');await check('selected');await close();
    await key('m');await check('moves');await close();
    await click('#theory');await check('theory');
    await tap('[data-act=theoryTab][data-id=structures]');await check('structures');
    await tap('[data-act=chooseStructure]');await check('options');await close();
    await click('#ai');await check('ai');
    await tap('[data-act=shareImages]');await check('sharing');await tap('dialog [type=submit]');
    await waitFor('live.sharing');
    await tap('[data-act=askCodex]');await waitFor('!!$("#includeFrame")');await check('consent');await close();
    await tap('[data-act=shareImages]');await waitFor('!live.sharing');
    await click('#ai');await delay(160);
    await click('[data-act=ink]');await check('pen');await key('v');
    await key('r');await key('r');await check('comparison');await close();
    await key('m');await tap('[data-act=rewrite]');await waitFor('s.revision===1&&!Motion.active');
    await key('k');await check('certificate');await close();
    await click('#history');await check('history');await close();
    await click('#learnShortcut');await check('lessons');await close();
    await tap('#themeMode');await check('light');
    const list=Object.values(issues);
    fs.writeFileSync(path.join(runDir,'contrast.json'),JSON.stringify(list,null,2));
    console.log(list.length+' text/background pairs below the target for their size.');
    for(const item of list)console.log(item.name,item.el,item.text,item.fg,item.bg,item.ratio);
    assert.deepEqual(b.errors,[]);
    assert.equal(list.length,0);
  }finally{await b.close();await app.close();}
}
module.exports={audit};
if(require.main===module)test().catch(e=>{console.error(e.message.slice(0,280));process.exitCode=1;});
