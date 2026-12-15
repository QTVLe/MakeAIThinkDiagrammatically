'use strict';
// Advice can arrive through the one-use inbox or an older advice file.
// Only the person at the canvas can review and apply the checked move.
const AdviceUI=(()=>{
  let current=null;
  function setup(){
    modal('Ask about a drawing',`<div class="adviceSteps">
      <ol><li><strong>Select the pieces.</strong> Try the two boxes in Naturality. Leave the selection empty for the full drawing.</li>
      <li><strong>Choose Ask Codex.</strong> Review the drawing and what will be shared. Choose <b>Ask once</b> to use your existing Codex account and allowance.</li>
      <li><strong>Choose Review advice.</strong> Compare both drawings, play the preview or interrupt it with Esc. Choose <b>Apply move</b> only if you want the change.</li></ol>
      <p>Keep the drawing and selection unchanged while you wait. Close this tab to discard its inbox.</p>
      <details><summary>Using a file or another client</summary><p>Run <b>Ask Codex.cmd</b> in this project. After you confirm, use <b>Open advice</b> to select the new JSON file in <b>Advice</b>.</p>
      <p>For a scripted rehearsal without a model, run <b>Try MCP demo.cmd</b>. Interactive clients may propose changes after tool approval. Keep <b>Preview first</b>. See <b>MCP.md</b>.</p></details>
      <div class="actions">${btn('openAdvice','open','Open advice')}${btn('close','','Back','','primary')}</div></div>`);
  }
  function panel(){return AdviceInbox.panel();}
  function offline(){
    return `<p>This is a private sketch. It stays in this browser.</p>
      <h3>Work with an agent</h3><ol class="localSteps"><li>Choose <b>Save</b> to keep a copy of this drawing.</li>
      <li>Double-click <b>Launch Weave.cmd</b> in the project folder. Keep its window open.</li>
      <li>In the new tab choose the drawing title, then <b>Open JSON file</b>. Open your saved drawing.</li>
      <li>Choose <b>AI → Ask Codex</b> for Codex, or run <b>Try MCP demo.cmd</b> for a scripted rehearsal.</li></ol>
      <h3>Human selection</h3><p class="ids">${esc(selected.join(', ')||'Nothing selected')}</p>`;
  }
  function requireCurrent(note,order){
    AdviceInbox.current(order);
    M.ensure(live?.ready,'Open this file in the shared session launched by Launch Weave.cmd.');
    Advice.check(note,live.roomId,s.revision,selected);
    M.ensure(!playing&&!preview&&!gesture&&!live.pending&&!live.run&&!live.proposal,'Return to live editing and finish any pending review first.');
  }
  function reset(card){
    if(!card)return;
    cancelAnimationFrame(card.frame);
    card.frame=0;
    card.holder.innerHTML=card.still;
    card.button.innerHTML=icon('play')+'Play preview';
  }
  function play(card){
    if(card.frame)return reset(card);
    requireCurrent(card.note,card.order);
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){
      $('#error').textContent='Reduced motion is on. The two drawings show the complete change.';return;
    }
    const event={before:s.doc,after:card.after,rewrite:card.candidate.id,kind:'verified',action:'edit'};
    const render=Motion.frames(event);
    const a=G.bounds(event.before),b=G.bounds(event.after);
    const left=Math.min(a.left,b.left)-14,top=Math.min(a.top,b.top)-14;
    const width=Math.max(a.right,b.right)-left+14,height=Math.max(a.bottom,b.bottom)-top+14;
    card.holder.innerHTML=`<svg class="diagramThumb" viewBox="${left} ${top} ${width} ${height}" aria-label="Playing the checked move"></svg>`;
    const target=card.holder.firstElementChild,start=performance.now();
    card.button.innerHTML=icon('stop')+'Stop preview';
    function tick(now){
      if(card!==current||!dialog.open||now-start>=1950){reset(card);return;}
      target.innerHTML=render((now-start)/1950);
      card.frame=requestAnimationFrame(tick);
    }
    tick(start);
  }
  function refreshStatus(){
    AdviceInbox.refresh();
    if(!current||!dialog.open||!dialog.querySelector('.adviceReview'))return;
    try{requireCurrent(current.note,current.order);}
    catch(e){
      reset(current);
      current.expired=true;
      current.button.disabled=true;$('dialog [type=submit]').disabled=true;
      $('#error').textContent=e.message;
    }
  }
  function inspect(note,order){
    requireCurrent(note,order);
    const result=Advice.find(note,s.doc,Rules);
    const commentary=`<p class="agentNote"><strong>${order?'Codex advice':'Advice file'}</strong> · ${esc(note.note)}</p>`;
    if(!result){
      modal('Advice for this drawing',commentary+`<p>No move was recommended. Revision ${note.revision} is unchanged.</p><div class="actions">${btn('close','','Done','','primary')}</div>`);
      return;
    }
    const {after,candidate}=result;
    const initial=Rules.derive(s.doc).expression;
    const following=Rules.derive(after).expression;
    const keys=candidate.ids.filter(k=>isKey(after,k));
    const card={note,order,after,candidate,frame:0};
    modal('Review a recommendation',`<div class="adviceReview">
      <div class="row"><strong>${esc(candidate.label)}</strong><span>Revision ${note.revision}</span></div>
      ${commentary}
      <div class="compareRule"><div><h3>Current drawing</h3>${theoryThumb(s.doc,candidate.ids)}<div class="formula">${esc(initial)}</div></div>
        <div><h3>Proposed move</h3><div id="adviceStage">${theoryThumb(after,keys)}</div><div class="formula">${esc(following)}</div></div></div>
      <div class="row"><span class="localWitness">${icon('check')}Checked by Weave</span>
      <button id="advicePlay" type="button" class="outline">${icon('play')}Play preview</button></div>
      <p>${esc(candidate.reason)}</p><p>Apply records a human edit. You can undo it with Ctrl+Z.</p>
    </div>`,()=>{
      requireCurrent(note,order);
      M.ensure(!card.expired,'This preview expired. Review a fresh recommendation.');
      const fresh=Advice.find(note,s.doc,Rules);
      M.ensure(fresh&&M.same(after,fresh.after),'The result changed. Review a fresh recommendation.');
      reset(card);
      return !!applyMove(candidate.id,order);
    },'Apply move');
    dialog.classList.add('rulePreview');
    current=card;card.holder=$('#adviceStage');card.button=$('#advicePlay');
    card.still=card.holder.innerHTML;
    card.button.onclick=()=>{try{play(card);}catch(e){$('#error').textContent=e.message;}};
    card.button.focus({preventScroll:true});
  }
  function bind(){
    AdviceInbox.bind();
    actions.aboutAdvice=setup;
    actions.openAdvice=()=>{if(dialog.open)dialog.close();$('#adviceFile').click();};
    $('#adviceFile').onchange=async e=>{
      const file=e.target.files[0];e.target.value='';if(!file)return;
      try{
        M.ensure(file.size<=128*1024,'Use a small .weave-advice.json file from the Advice folder.');
        const note=JSON.parse(await file.text());Advice.validate(note);inspect(note);
      }catch(err){message('Advice unavailable · '+err.message,5500);}
    };
    dialog.addEventListener('cancel',e=>{if(current?.frame){e.preventDefault();reset(current);}});
    dialog.addEventListener('close',()=>{if(!dialog.open&&current){reset(current);current=null;}});
  }
  return {bind,inspect,offline,panel,refreshStatus};
})();
