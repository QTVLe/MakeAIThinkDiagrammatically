'use strict';
// Presenter metadata belongs to the open replay copy, never to the live journal.
const replayDuration=e=>e.animation?.duration||G.clamp(e.duration||450,e.rewrite?900:320,4000);
function editCaption(){
  if(!playing)return;
  const p=playing,step=G.clamp(p.running&&!p.dwelling?p.index+1:p.index,1,p.events.length);
  seekReplay(step);
  const e=p.events[step-1],duration=replayDuration(e),pause=e.animation?.pause??400;
  modal('Caption and timing',`<div class="meta"><span class="${esc(e.kind)}">${esc(e.kind)}</span><span>Step ${step} of ${p.events.length}</span></div>
    <div class="clipMini"><strong>${esc(e.label)}</strong>${theoryThumb(e.after)}</div>
    <label for="captionText">Presenter caption</label>
    <textarea id="captionText" name="caption" maxlength="700" rows="3" placeholder="What should the viewer notice?">${esc(e.caption||'')}</textarea>
    <div class="timingFields">
      <label>Animation · seconds<input id="seconds" type="number" min=".1" max="6" step=".001" required name="duration" value="${duration/1000}"></label>
      <label>Pause · seconds<input id="pauseAfter" type="number" min="0" max="15" step=".001" required name="pause" value="${pause/1000}"></label>
    </div>
    <p>This edits the replay copy. Export the log to keep the caption and timing. The original drawing and its history stay unchanged.</p>`,fd=>{
      M.ensure(playing===p,'The replay closed.');
      const caption=fd.get('caption').trim();
      const ms=k=>Math.round(Number(fd.get(k))*1000);
      const a=ms('duration'),b=ms('pause');
      M.ensure(a>=100&&a<=6000&&b>=0&&b<=15000,'Use 0.1–6 seconds for movement and 0–15 seconds for a pause.');
      if(caption===(e.caption||'')&&a===duration&&b===pause)return;
      p.events[step-1]={...e,caption:caption||undefined,animation:{...e.animation,duration:a,pause:b}};
      p.edited=true;p.realTime=false;
      renderDrawer();
    },'Update replay');
  $('#captionText').focus();
}
function confirmReplayExit(){
  const p=playing;
  modal('Keep your replay edits?',`<p>The live board is unchanged. Save the annotated recording to reopen it later.</p>
    <div class="actions">${btn('close','','Keep editing')}<button type="button" id="loseEdits" class="danger">Discard</button>
    <button type="button" id="saveEdits" class="primary">Export and leave</button></div>`);
  const finish=save=>{
    if(playing!==p)return;
    if(save)saveRecording(p.events);
    dialog.close();exitReplay(true);
  };
  $('#loseEdits').onclick=()=>finish(false);
  $('#saveEdits').onclick=()=>finish(true);
}
function sheetHTML(events,title,withNotes){
  // Recompute every supported witness against the recorded states before
  // labelling it. Allow only text and our own static SVG and CSS in the sheet.
  const steps=Recording.unpack(Recording.pack(events));
  const brief={
    geometry:'The ordered graph and user axioms are unchanged.',
    construction:'A drawing or definition changed. No equality is asserted.',
    exploratory:'This step has no checked justification.'
  };
  const classify={
    'user axiom':'User axiom',verified:'Verified move',geometry:'Geometry',
    construction:'Construction',exploratory:'Exploratory'
  };
  const figure=(d,name)=>{
    const checked=Rules.sound(d);
    return `<figure><h3>${name}</h3>${cleanDiagram(d)}
      <figcaption>${checked.status==='derived'?esc(checked.expression):`<small>Expression unknown · ${esc(checked.reason)}</small>`}</figcaption></figure>`;
  };
  const card=(e,i)=>{
    const before=e.before,after=e.after;
    const w=Theory.assumption(e,s.doc),rule=w?.rule;
    const note=e.animation?.message;
    const explanation=e.reason||brief[e.kind]||'';
    const actor=e.actor==='ai'?'Agent':'Human';
    return `<article data-step="${i+1}">
      <div class="meta"><b class="${esc(e.kind)}">${esc(classify[e.kind])}</b> ${actor} · Revision ${e.revision} · Step ${i+1} / ${steps.length}</div>
      <h2>${esc(e.label)}</h2>
      ${withNotes&&e.caption?`<aside><b>Presenter</b> ${esc(e.caption)}</aside>`:''}
      <div class="diagrams">${figure(before,'Before')}${figure(after,'After')}</div>
      <p>${esc(explanation)}</p>
      ${rule?`<div class="assumption"><b>Recorded assumption · ${esc(Theory.theory(w.source).name)}</b> · ${esc(rule.name)}
        <div class="formula">${esc(assumptionExpression(w.source,rule))}</div>
        ${w.status!=='current'?'<p>Historical assumption. The live theory at export lacked this exact rule. This step uses the recorded equation above.</p>':''}</div>`:''}
      ${withNotes&&note&&note!==explanation?`<aside><b>Recorded note</b> ${esc(note)}</aside>`:''}
    </article>`;
  };
  const counts=Object.keys(classify).map(k=>[classify[k],steps.filter(e=>e.kind===k).length]).filter(([,n])=>n);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Weave</title>
<style>
*{box-sizing:border-box}
body{font:16px/1.55 'Segoe UI',system-ui,sans-serif;color:#1f2e46;background:#f6f8fd;margin:0;overflow-wrap:anywhere}
main{max-width:980px;padding:32px clamp(12px,4vw,42px);margin:auto}
header{margin-bottom:28px}
header b{font:600 24px Georgia,serif;color:#304fa7}
h1{font:600 clamp(27px,4vw,38px) Georgia,serif;margin:16px 0}
p{color:#4b5f7c;margin:10px 0 0}
.summary,.meta{font-size:14px;color:#566682}
article{border:1px solid #dce3f0;background:white;padding:clamp(14px,3vw,28px);border-radius:16px;margin:24px 0}
.meta b{margin-right:8px;display:inline-block;padding:3px 9px;border-radius:7px;background:#eaf0fb;color:#355d9e}
.meta .axiom{color:#683597;background:#f3ebff}
.meta .verified{color:#206c4b;background:#e5f6ef}
.meta .exploratory{color:#924b19;background:#fff1da}
h2{font-size:22px;line-height:1.35;margin:12px 0 16px}
.diagrams{display:grid;grid-template-columns:1fr 1fr;gap:14px}
figure{min-width:0;margin:0;text-align:center;border:1px solid #e1e6ee;border-radius:12px;padding:14px}
figure h3{font-size:12px;text-transform:uppercase;letter-spacing:.07em;color:#617592;margin:0}
figure svg{display:block;width:100%;height:clamp(185px,37vh,356px);margin:8px auto}
figcaption,.formula{font:italic 19px/1.55 'Cambria Math',Georgia,serif}
figcaption small{font:13px/1.4 'Segoe UI',sans-serif;color:#8b5722}
aside,.assumption{white-space:pre-wrap;background:#f2f6ff;border-radius:10px;padding:11px 15px;margin:14px 0;font-size:15px}
aside b{margin-right:6px;color:#345399}
.assumption{white-space:normal;color:#593781;background:#f6f0ff}
.assumption .formula{margin-top:5px}
@media(max-width:510px){main{padding:16px 8px}.diagrams{gap:7px}figure{padding:6px}figcaption{font-size:15px}figure svg{height:240px}}
@page{size:auto;margin:14mm}
@media print{
 body{background:white;font-size:11pt;print-color-adjust:exact}
 main{padding:0}
 article{border:none;margin:8mm 0;padding:0;break-inside:avoid}
 article+article{break-before:page}
 header{margin-bottom:0}
 h1{font-size:21pt;margin:5mm 0}
 figure svg{height:80mm}
}
</style></head>
<body><main><header><b>Weave</b><h1>${esc(title)}</h1>
<div class="summary">${counts.map(([kind,n])=>esc(kind)+' × '+n).join(' &nbsp; · &nbsp; ')}</div>
<p>Each label describes a single recorded step. Each user axiom refers to the typed equation saved with that step. Verified moves use the checked laws of the selected category structure.</p></header>
${steps.map(card).join('\n')}</main></body></html>`.replace(/^[ \t]+$/gm,'');
}
function sheetDialog(events){
  if(!events?.length)return;
  if(playing?.running)pauseReplay();
  const fallback=events.at(-1).after.title;
  modal('Calculation sheet',labelField(fallback,'Title')+`
    <div class="rulePictures">${theoryThumb(events[0].before)}${icon('right')}${theoryThumb(events.at(-1).after)}</div>
    <p>${events.length} step${events.length===1?'':'s'} with before and after drawings, classifications, actors and justifications. Open the downloaded HTML locally or use Ctrl+P to print a PDF.</p>
    <div class="checkLine"><input type="checkbox" id="sheetNotes" name="notes" checked><label for="sheetNotes">Include presenter captions and recorded notes</label></div>`,fd=>{
      const title=fd.get('name').trim();
      M.ensure(title,'Enter a title.');
      download(sheetHTML(events,title,fd.has('notes')),title+'.weave-sheet.html','text/html;charset=utf-8');
    },'Export sheet');
}
