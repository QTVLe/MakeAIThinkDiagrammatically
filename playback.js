'use strict';
// Read-only timeline player. The shared revision continues to advance independently.
const replaySpeeds=[.25,.5,1,1.5,2,4];
function saveRecording(events){
  if(!events.length)return message('Make an edit before exporting a recording');
  download(JSON.stringify(Recording.pack(events)),events.at(-1).after.title+'.weave-recording.json');
  if(playing?.events===events){playing.edited=false;renderDrawer();}
}
function cleanDiagram(d){
  const r=G.inspect(d),pad=24;
  const b=G.bounds(d)||{left:-120,top:-90,width:240,height:180};
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('xmlns','http://www.w3.org/2000/svg');
  svg.setAttribute('viewBox',`${b.left-pad} ${b.top-pad} ${b.width+2*pad} ${b.height+2*pad}`);
  svg.setAttribute('width',String(Math.ceil(b.width+2*pad)));
  svg.setAttribute('height',String(Math.ceil(b.height+2*pad)));
  svg.innerHTML=`<title>${esc(d.title)} · ${r.status}</title>
    <style>.math{font-family:Cambria,Georgia,serif;font-style:italic}.bridge{stroke-linecap:butt}</style>
    <rect x="${b.left-pad}" y="${b.top-pad}" width="${b.width+2*pad}" height="${b.height+2*pad}" fill="white"/>`+V.draw(d,[],r);
  svg.querySelectorAll('.halo,.hit,.braidBack,.boundaryBack,.sign,.port:not(.free),.portHalo,.port title').forEach(e=>e.remove());
  svg.querySelectorAll('[filter]').forEach(e=>e.removeAttribute('filter'));
  svg.querySelectorAll('.bridge').forEach(e=>e.setAttribute('stroke','white'));
  svg.querySelectorAll('*').forEach(el=>{for(const k of el.getAttributeNames())if(k.startsWith('data-'))el.removeAttribute(k);});
  return new XMLSerializer().serializeToString(svg);
}
function exportSvg(){
  download(cleanDiagram(doc()),doc().title+(playing?' - step '+playing.index:preview?' - preview':'')+'.svg','image/svg+xml');
}
function historyCard(e,index){
  const t=new Date(e.at),w=Theory.assumption(e,s.doc);
  return `<button class="record" data-act="seek" data-index="${index}" title="View this step">
    <span class="row"><strong>${esc(Lab.eventLabel(e))}</strong><small>${!Number.isNaN(t.valueOf())?t.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'}):''}</small></span>
    <span class="meta"><span class="${esc(e.kind)}">${esc(e.kind)}</span><span>${esc(Lab.eventOrigin(e))} · ${e.revision}</span></span>
    ${w&&w.status!=='current'?'<span class="basisBadge">Historical assumption</span>':''}
    ${e.reason?`<span class="reason">${esc(e.reason)}</span>`:''}</button>`;
}
function historyBody(){
  const disabled=!s.events.length?'disabled':'';
  return `<div class="row">
    <button data-act="replay" class="primary" ${disabled}>${icon('play',15)}Replay</button>
    <button data-act="recording" class="outline" ${disabled}>${icon('download',15)}Export log</button>
  </div>`+ProofUI.summaryCard()+(s.events.length?historyTools():'<p>Move a box or bend a strand. Each gesture is recorded as one step.</p>');
}
function playerControls(){
  const p=playing,n=p.events.length,idx=p.index,e=p.events[idx-1];
  const moving=p.running&&!p.dwelling&&idx<n,active=moving?p.events[idx]:e;
  const caption=active?.caption,note=active?.animation?.message;
  return `<div class="row"><span class="playState">${idx} / ${n} steps</span><span class="meta">Read only</span></div>
    <label for="timeline" class="sr">Seek through recorded steps</label><input type="range" min="0" max="${n}" step="1" id="timeline" value="${idx}">
    <div class="row playButtons">
     <button data-act="back" aria-label="Previous step" ${idx===0?'disabled':''}>${icon('undo')}</button>
     ${btn('playPause',p.running?'pause':'play',p.running?'Pause':idx===n?'Restart':'Play','','primary')}
     <button data-act="forward" aria-label="Next step" ${idx===n?'disabled':''}>${icon('redo')}</button>
     <label for="speed" class="sr">Playback speed</label><select id="speed">${replaySpeeds.map(v=>`<option value="${v}" ${v===p.speed?'selected':''}>${v}×</option>`).join('')}</select>
    </div>
    <div class="checkLine"><input type="checkbox" id="realTime" ${p.realTime?'checked':''}><label for="realTime">Use recorded pauses</label></div>
    <div class="replayAssumption">${replayAssumption(p,moving?idx:idx-1)}</div>
    <div class="playCaption">
      <h3>${moving?'Playing':idx?'Viewed':'Initial drawing'}</h3>
      <strong>${esc(active?.label||p.events[0].before.title)}</strong>
      ${active?`<div class="meta"><span class="${esc(active.kind)}">${esc(active.kind)}</span><span>${active.actor==='ai'?'AI':esc(active.actor)}</span></div>`:''}
      ${active?.reason?`<p>${esc(active.reason)}</p>`:''}
      ${note&&note!==active.reason?`<div class="recordedText">${esc(note)}</div>`:''}
      ${caption?`<div class="presenterText">${esc(caption)}</div>`:''}
    </div>
    <div class="snapshotActions">${btn('compareStep','compare','Compare','Inspect this step side by side','outline')}${btn('restoreStep','history','Restore…','Restore this snapshot as a new edit','outline')}</div>
    <div class="snapshotActions">${btn('editCaption','edit','Caption & timing','Edit this replay copy','outline')}${btn('sheet','book','Sheet…','Export a printable calculation sheet','outline')}</div>
    ${p.edited?'<p class="editNotice">Edited replay · Export log to keep these changes.</p>':''}
    ${!moving?ProofUI.summaryCard(p.events.slice(0,idx)):''}
    <div class="timelineList">${p.events.map((a,i)=>`<button data-act="seek" data-index="${i+1}" class="${i+1===idx?'active':''}"><span>${i+1}</span>${esc(a.label)}</button>`).join('')}</div>
    <div class="row">${btn('recording','download','Export log')}${btn('exportSvg','download','SVG')}</div>
    <hr>${btn('exitPlayback','right','Back to live drawing','','wide outline')}`;
}
function startReplay(events=s.events,index=0,autoplay=true){
  if(!events.length)return;
  if(live?.run || live?.mode==='proposal' || live?.pending)return message('Finish or stop the current preview first.');
  if(playing)return seekReplay(index);
  Motion.stop();cancel();message('');
  const p=playing={events:[...events],index,speed:1,realTime:false,running:false,timer:0,token:0,view:{...view},center:center(),selection:[...selected],fromDrawer:drawer,paletteOpen:!$('#palette').hidden};
  selected=[];drawer='playback';
  document.body.classList.add('replaying');
  if(smallPanels())togglePalette(false);
  preview=index?events[index-1].after:events[0].before;
  refresh();fit();
  if(autoplay)playSequence(p);
}
function pauseReplay(){
  if(!playing)return;
  playing.running=false;playing.token++;
  clearTimeout(playing.timer);
  Motion.stop();
  paint();renderDrawer();
}
function seekReplay(index) {
  if(!playing)return startReplay(s.events,index,false);
  pauseReplay();
  const p=playing;
  p.index=G.clamp(index,0,p.events.length);
  preview=p.index?p.events[p.index-1].after:p.events[0].before;
  refresh();fit();
}
function exitReplay(force=false){
  if(!playing)return;
  pauseReplay();
  if(playing.edited&&force!==true){confirmReplayExit();return;}
  const p=playing,c=center();playing=null;preview=null;selected=p.selection;
  view={...p.view,x:p.view.x+c.x-p.center.x,y:p.view.y+c.y-p.center.y};
  viewportCenter=c;
  document.body.classList.remove('replaying');
  drawer=p.fromDrawer==='learn'?'learn':'';if(p.paletteOpen&&!drawer)togglePalette(true);refresh();live?.show();
}
function playSequence(p) {
  if(!p||p.running)return;
  if(p.index===p.events.length)seekReplay(0);
  p.running=true;
  const token=++p.token;
  function next(){
    if(playing!==p||p.token!==token||!p.running)return;
    if(p.index>=p.events.length){p.running=false;renderDrawer();return;}
    p.dwelling=false;
    const e=p.events[p.index];
    const ms=replayDuration(e);
    renderDrawer();
    const previous=preview;
    preview=e.before;
    frameChange(e);
    setVisible('#empty',false);
    Motion.animate(e,$('#drawing'),completed=>{
      if(!completed||playing!==p||p.token!==token){if(playing===p)preview=previous;return;}
      p.index++;p.dwelling=true;preview=e.after;
      $('#title').textContent=preview.title;V.palette(preview);paint();renderDrawer();
      const later=p.events[p.index];
      const recorded=later?G.clamp(later.at-e.at-(later.duration||0),80,15000):0;
      const gap=p.realTime?recorded:(e.animation?.pause??400);
      p.timer=setTimeout(next,later?gap/p.speed:0);
    },ms/p.speed);
  }
  next();
}
function wirePlayback(){
  Object.assign(actions,{
    recording:()=>{dialog.close();saveRecording(playing?.events||s.events);},
    exportSvg:()=>{dialog.close();exportSvg();},
    editCaption,sheet:()=>sheetDialog(playing?.events||s.events),
    replay:()=>startReplay(),seek:b=>seekReplay(+b.dataset.index),
    playPause:()=>playing?.running?pauseReplay():playSequence(playing),
    back:()=>seekReplay(playing.index-1),forward:()=>seekReplay(playing.index+1),exitPlayback:exitReplay
  });
  document.addEventListener('change',e=>{
    if(!playing)return;
    if(e.target.id==='timeline')seekReplay(+e.target.value);
    if(e.target.id==='speed')playing.speed=+e.target.value;
    if(e.target.id==='realTime')playing.realTime=e.target.checked;
  });
}
