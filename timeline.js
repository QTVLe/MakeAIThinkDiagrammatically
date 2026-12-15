'use strict';
let logFilter='all';
function historyTools(){
  const filters=[['all','Every action'],['verified','Checked moves'],['user axiom','User axioms'],['geometry','Geometry'],['construction','Construction'],['exploratory','Exploratory'],['ai','Agent edits'],['human','Human edits']];
  const subset=s.events.map((e,index)=>({e,index})).filter(({e})=>logFilter==='all'||e.kind===logFilter||e.actor===logFilter);
  return `<div class="historyTools"><label for="logFilter" class="sr">Filter recorded actions</label>
      <select id="logFilter">${filters.map(([k,title])=>`<option value="${k}" ${k===logFilter?'selected':''}>${title}</option>`).join('')}</select>
      ${btn('clip','cut','Clip…','Choose a range to replay or export','outline')}</div>
    <div class="historyHead"><strong>Revision ${s.revision}</strong><span>${subset.length} of ${s.events.length} steps</span></div>
    ${logFilter!=='all'?'<p>Filters change this list only. Playback includes intervening steps.</p>':''}
    ${subset.reverse().map(({e,index})=>historyCard(e,index+1)).join('')||'<p>No steps match this filter.</p>'}`;
}
function rangeDialog(){
  if(!s.events.length||playing)return;
  const events=[...s.events];
  const options=selected=>events.map((e,i)=>`<option value="${i+1}" ${selected===i+1?'selected':''}>${i+1} · ${esc(e.label)}</option>`).join('');
  const latest=events.findLastIndex(e=>e.label==='Open diagram');
  const first=Math.max(1,latest+2<=events.length?latest+2:1);
  modal('Choose a clip',`<p>Pick a continuous run of actions. The clip includes its starting board and every step between the endpoints.</p>
    <label for="clipFrom">First step</label><select id="clipFrom">${options(first)}</select>
    <label for="clipTo">Last step</label><select id="clipTo">${options(events.length)}</select>
    <div id="clipRange"></div><div class="actions">${btn('close','','Cancel')}<button type="button" class="outline" id="saveClip">${icon('download')}JSON</button>
      <button type="button" class="outline" id="sheetClip">Sheet…</button>
      <button id="playClip" type="button" class="primary">${icon('play')}Play clip</button></div>`);
  function range(){
    const lo=+$('#clipFrom').value,hi=+$('#clipTo').value;
    return events.slice(lo-1,hi);
  }
  function refreshClip(){
    const chosen=range(),ok=chosen.length>0;
    $('#sheetClip').disabled=$('#saveClip').disabled=$('#playClip').disabled=!ok;
    const count=type=>chosen.filter(e=>e.kind===type).length;
    $('#clipRange').innerHTML=ok?
      `<div class="rulePictures">${theoryThumb(chosen[0].before)}${icon('right')}${theoryThumb(chosen.at(-1).after)}</div>
       <p>${chosen.length} total · ${count('verified')} checked · ${count('user axiom')} by axiom · ${count('exploratory')} exploratory</p>`:
      '<p class="repair">The last step must come at or after the first.</p>';
  }
  $('#clipFrom').onchange=$('#clipTo').onchange=refreshClip;
  $('#playClip').onclick=()=>{const a=range();dialog.close();startReplay(a);};
  $('#sheetClip').onclick=()=>sheetDialog(range());
  $('#saveClip').onclick=()=>{saveRecording(range());dialog.close();};
  refreshClip();
}
const recordedExpressions=new WeakMap();
function assumptionExpression(d,r){
  let table=recordedExpressions.get(d);
  if(!table){table=new WeakMap();recordedExpressions.set(d,table);}
  if(table.has(r))return table.get(r);
  const value=[r.left,r.right].map(side=>{
    try{return Rules.derive(Theory.drawSide(d,side)).expression||'Expression unavailable';}
    catch{return 'Expression unavailable';}
  }).join(' = ');
  table.set(r,value);
  return value;
}
function assumptionNotice(w,count=1){
  if(!w)return '';
  const status=w.status;
  if(status==='invalid')return '<div class="pastBasis" data-assumption="invalid">Unconfirmed equation. This step cannot justify a move.</div>';
  if(status==='current')return '<p class="basisOK" data-assumption="current">The recorded equation matches the live rule.</p>';
  const title=w.index===undefined?'':`Step ${w.index+1} · `;
  const live=status==='missing'?'<p>The live theory has no rule with this ID.</p>':
    `<div><span>Live</span><em>${esc(assumptionExpression(s.doc,w.current))}</em></div>`;
  return `<div class="pastBasis" data-assumption="${status}">
    <strong>${icon('history',15)}Historical assumption</strong>
    <p>${title}${esc(w.rule.name)}</p>
    <div><span>Recorded</span><em>${esc(assumptionExpression(w.source,w.rule))}</em></div>${live}
    <p>This step relies on the recorded equation. Its justification does not carry over to the live theory.</p>
    ${count>1?`<small>${count} steps use historical assumptions.</small>`:''}</div>`;
}
function replayAssumption(p,index){
  if(p.inspected!==s.doc){p.inspected=s.doc;p.assumptions=Recording.audit(p.events,s.doc);}
  const {historical,steps}=p.assumptions;
  const warning=historical.find(x=>x.index===index)||historical[0];
  return assumptionNotice(warning||steps.find(x=>x.index===index),historical.length);
}
function stepAssumption(e){
  const w=Theory.assumption(e,s.doc);
  if(!w)return '';
  const current=w.status==='changed'?`<div><h3>Live equation</h3>${rulePictures(s.doc,w.current)}</div>`:'';
  return assumptionNotice(w)+(w.rule?`<details><summary>Inspect the assumed equation</summary>
      <div class="basisPictures"><div><h3>Recorded equation</h3>${rulePictures(w.source,w.rule)}</div>${current}</div></details>`:'');
}
function refreshReplayAssumptions(){
  if(!playing)return;
  const detail=$('#stepAssumption');
  if(dialog.open&&detail){
    const open=!!detail.querySelector('details[open]');
    detail.innerHTML=stepAssumption(playing.events[playing.index-1]||playing.events[0]);
    if(open&&detail.querySelector('details'))detail.querySelector('details').open=true;
  }
  renderDrawer();
}
function compareStep(){
  if(!playing)return;
  pauseReplay();
  const e=playing.events[playing.index-1]||playing.events[0],before=e.before,after=e.after;
  function highlights(a,b){
    return allKeys(a).filter(k=>!M.same(isKey(a,k),isKey(b,k))||
      !M.same(a.geometry.nodes[k]||a.geometry.wires[k],b.geometry.nodes[k]||b.geometry.wires[k]));
  }
  const brief={
    'user axiom':'This replacement assumes the named equation in this theory.',
    verified:'The kernel reproduced this move under the recorded structures.',
    geometry:'The ordered graph and user axioms are unchanged.',
    construction:'This changes a drawing or its definitions.',
    exploratory:'No mathematical justification has been certified for this edit.'
  }[e.kind];
  modal(e.label,`<div class="meta"><span class="${esc(e.kind)}">${esc(e.kind)}</span><span>${e.actor==='ai'?'AI':esc(e.actor)} · revision ${e.revision}</span></div>
    <div class="compareRule"><div><h3>Before</h3>${theoryThumb(before,highlights(before,after))}</div>
      <div><h3>After</h3>${theoryThumb(after,highlights(after,before))}</div></div>
    <p>${esc(e.reason||brief||'')}</p>
    <div id="stepAssumption">${stepAssumption(e)}</div>
    ${e.animation?.message?`<p class="agentNote">${esc(e.animation.message)}</p>`:''}
    <div class="actions">${btn('close','','Done','','primary')}</div>`);
  dialog.classList.add('rulePreview');
}
function restoreStep(){
  if(!playing)return;
  pauseReplay();
  const drawing=M.clone(preview),revision=s.revision;
  if(M.same(drawing,s.doc))return message('This is already the live drawing.');
  const changed=!M.same(Theory.theory(drawing),Theory.theory(s.doc));
  const sig=!M.same(drawing.math.objects,s.doc.math.objects)||!M.same(drawing.math.generators,s.doc.math.generators);
  modal('Restore this snapshot?',`<p>This replaces the current board at revision ${revision} with the selected snapshot. It adds one new step to your history. Ctrl+Z undoes the restore.</p>
    <div class="compareRule"><div><h3>Live drawing</h3>${theoryThumb(s.doc)}</div><div><h3>Snapshot</h3>${theoryThumb(drawing)}</div></div>
    ${playing.edited?'<p class="repair">Restoring closes this replay and discards any captions or timing you have not exported.</p>':''}
    ${changed||sig?`<p class="repair">The snapshot also restores ${sig?'its signature':''}${sig&&changed?' and ':''}${changed?'the theory “'+esc(Theory.theory(drawing).name)+'” with '+Theory.theory(drawing).rules.length+' user axioms':''}.</p>`:''}`,()=>{
      M.ensure(s.revision===revision,'The live board changed. Close this preview and review it again.');
      M.ensure(!live||live.ready&&!live.pending&&!live.run&&!live.proposal,'Finish the shared action first.');
      exitReplay(true);resetTheory();
      const ok=edit({type:'load',source:'history',document:drawing},[]);
      if(ok&&!live)fit();
      return ok;
    },'Restore snapshot');
  theoremUI.expected=revision;dialog.classList.add('rulePreview');
}
function previewScrub(index){
  if(!playing)return;
  const p=playing;
  if(p.running){
    p.running=false;p.token++;clearTimeout(p.timer);Motion.stop();
    const play=$('#drawer [data-act=playPause]');if(play)play.innerHTML=icon('play')+'Play';
  }
  p.index=G.clamp(index,0,p.events.length);
  preview=p.index?p.events[p.index-1].after:p.events[0].before;
  $('#title').textContent=preview.title;
  const info=$('#drawer .playState');
  if(info)info.textContent=p.index+' / '+p.events.length+' steps';
  const basis=$('#drawer .replayAssumption');
  if(basis)basis.innerHTML=replayAssumption(p,p.index-1);
  const cap=$('#drawer .playCaption');
  if(cap)cap.innerHTML=`<h3>Viewing step ${p.index}</h3><strong>${esc(p.index?p.events[p.index-1].label:preview.title)}</strong>`;
  fit();
}
function wireTimeline(){
  Object.assign(actions,{clip:rangeDialog,compareStep,restoreStep});
  document.addEventListener('change',e=>{
    if(e.target.id==='logFilter'){logFilter=e.target.value;renderDrawer();$('#logFilter')?.focus();}
  });
  document.addEventListener('input',e=>{if(e.target.id==='timeline')previewScrub(Number(e.target.value));});
}
