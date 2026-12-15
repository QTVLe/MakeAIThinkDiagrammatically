'use strict';
// One transient recommendation per tab. Asking and applying are separate human
// actions. Nothing is sent on load, on selection, or when opening the AI panel.
const AdviceInbox=(()=>{
  let item=null,confirmation=null,timer;
  const active=state=>['starting','checking','asking'].includes(state);
  const scope=ids=>ids.length?`${ids.length} selected · ${ids.slice(0,5).join(', ')}${ids.length>5?'…':''}`:'Whole drawing';
  const same=a=>live?.ready&&live.roomId===a.roomId&&s.revision===a.revision&&a.selection.length===selected.length&&
    selected.every(k=>a.selection.includes(k))&&!live.proposal&&!live.run&&(!a.visual||live.sharing&&live.access!=='paused');
  function draw(){
    $('#ai').classList.toggle('reply',item?.state==='ready');
    AdviceUI.refreshStatus();
    if(drawer==='ai')renderDrawer();
  }
  function discard(id){
    if(id&&live?.ready)live.post('advice_dismiss',{id}).catch(()=>{});
  }
  function dismiss(quiet=false){
    const prev=item;
    clearTimeout(timer);item=null;
    discard(prev?.id);
    draw();
    if(!quiet&&active(prev?.state))message('Request stopped. Data already sent to Codex cannot be recalled.',4600);
  }
  function expire(){
    if(!item||(!active(item.state)&&item.state!=='ready'))return;
    clearTimeout(timer);
    discard(item.id);item.note=null;item.state='expired';
    item.problem='The drawing or selection changed. Ask again on the current revision.';
    $('#ai').classList.remove('reply');
  }
  function refresh(){
    if(confirmation&&dialog.open&&$('#askOnce')&&!same(confirmation)){
      $('#askOnce').disabled=true;
      $('#error').textContent='This drawing changed. Close and ask again.';
    }
    if(item&&!same(item))expire();
  }
  function current(id){
    if(id)M.ensure(item?.id===id&&item.state==='ready'&&same(item),'Advice expired. Ask again on the current drawing.');
  }
  function applied(id){
    if(id&&item?.id===id)dismiss(true);
  }
  function update(target,response){
    if(target!==item||(!active(target.state)&&target.state!=='ready'))return;
    if(!same(target)){expire();draw();return;}
    const changed=target.state!==response.state||target.reads?.length!==response.reads?.length;
    const first=target.state!=='ready'&&response.state==='ready';
    Object.assign(target,response);
    if(first){
      try{
        Advice.check(target.note,live.roomId,s.revision,selected);
        Advice.find(target.note,s.doc,Rules);
      }catch(e){target.state='failed';target.problem=e.message;target.note=null;discard(target.id);}
      if(target.state==='ready'&&drawer!=='ai')message('Your advice is ready. Open AI to review it.',6000);
    }
    if(changed)draw();
    if(active(target.state)||target.state==='ready'){
      clearTimeout(timer);
      timer=setTimeout(async()=>{
        if(target!==item)return;
        try{update(target,await live.post('advice_status',{id:target.id}));}
        catch{if(target===item){expire();draw();}}
      },target.state==='ready'?3000:850);
    }
  }
  async function confirm(e,request){
    if(!e.isTrusted||request!==confirmation||!request.id||!same(request)||$('#askOnce').disabled)return;
    $('#askOnce').disabled=true;
    confirmation=null;
    item=request;item.state='starting';
    dialog.close();draw();
    try{
      const result=await live.post('advice_start',{id:request.id,consent:request.visual?'ask-once-with-canvas':'ask-once',revision:request.revision});
      update(request,result);
    }catch(e){
      if(item!==request)return;
      discard(request.id);
      request.state='failed';request.problem=e.message;draw();
    }
  }
  async function prepare(){
    if(item&&(active(item.state)||item.state==='ready'))return;
    if(!live?.ready||live.pending||gesture||preview||playing||live.run||live.proposal){
      message('Return to the live drawing and finish any pending edits first.');return;
    }
    if(item)dismiss(true);
    message('');
    const request=confirmation={roomId:live.roomId,revision:s.revision,selection:[...selected]};
    modal('Ask Codex about this drawing?',`<div class="adviceConsent">
      <div class="adviceScope"><div>${theoryThumb(s.doc,selected)}</div>
        <div><strong>${esc(s.doc.title||'Drawing')}</strong><p>Revision ${s.revision}</p><span>${esc(scope(selected))}</span></div></div>
      <p>This sends the <b>whole diagram</b>, labels, signature, rules and selection to your signed-in Codex account for one recommendation. It uses your existing Codex allowance.</p>
      <p>Weave checks any recommended move here. Only you can apply it.</p>
      <div id="askView"></div>
      <details><summary>What happens next?</summary><p>Keep the selection and drawing unchanged until you review the reply. You can stop the request. Data already sent cannot be recalled. This tab keeps the reply temporarily.</p></details>
      <div class="actions">${btn('close','','Cancel')}<button type="button" class="primary" id="askOnce" disabled>${icon('stars')}Ask once</button></div>
      </div>`);
    const button=$('#askOnce');
    button.onclick=e=>confirm(e,request);
    $('.adviceConsent [data-act=close]').focus({preventScroll:true});
    try{
      const result=await live.post('advice_prepare',request);
      if(confirmation!==request||!dialog.open||button!==$('#askOnce')){discard(result.id);return;}
      request.id=result.id;
      if(result.canInclude&&live.sharing){
        $('#askView').innerHTML='<label class="includeFrame"><input type="checkbox" id="includeFrame"><span><strong>Also send one diagram image</strong><small>Include a fitted PNG with selection and highlights, plus the exact typed term and checker result. No other windows or tabs.</small></span></label>';
        const box=$('#includeFrame');
        box.onchange=e=>{
          if(!e.isTrusted||request!==confirmation){box.checked=!!request.visual;return;}
          request.visual=box.checked;button.disabled=!same(request);
          button.textContent=box.checked?'Ask with image':'Ask once';
        };
      }else $('#askView').innerHTML='<small>Structured data only. Enable Share diagram images in this tab to include a picture on request.</small>';
      if(same(request))button.disabled=false;
      else refresh();
    }catch(e){if(request===confirmation&&dialog.open)$('#error').textContent=e.message;}
  }
  function panel(){
    const a=item;
    const ask=label=>btn('askCodex','stars',label,'','primary full');
    const drop=btn('dismissAdvice','close','Dismiss','','outline');
    const footer=`<div class="row adviceWays">${btn('aboutAdvice','help','How to ask','','outline')}${btn('openAdvice','open','Open advice','','outline')}</div>`;
    const card=(title,body)=>`<div class="advicePanel" data-advice="${a?.state||'idle'}">
      <h3>${esc(title)}</h3><div role="status">${body}</div>${footer}</div>`;
    if(!a)return card('Read-only advice',`<p>Get one checked move for ${selected.length?'your selection':'this drawing'} with your existing Codex account.</p>${ask('Ask Codex')}`);
    if(active(a.state)){
      const progress=a.reads?.length||0,total=a.visual?5:3;
      return card(a.state==='asking'?'Asking Codex…':'Checking Codex…',`
        <p>${esc(scope(a.selection))} · r${a.revision}</p>
        <div class="adviceProgress" aria-hidden="true">${Array.from({length:total},(_,i)=>`<i class="${i<progress?'done':''}"></i>`).join('')}</div>
        <p>${progress===total?'All reads complete. Waiting for a recommendation.':a.visual?'One image approved. Keep this drawing and selection unchanged.':'Keep the drawing and selection unchanged.'}</p>
        ${btn('dismissAdvice','stop','Stop request','','outline full')}`);
    }
    if(a.state==='ready'){
      const match=a.note.rewrite&&Rules.find(s.doc,a.selection).find(m=>m.id===a.note.rewrite);
      return card('Advice ready',`<strong>${esc(match?.label||'A note about this selection')}</strong><p>${esc(scope(a.selection))} · r${a.revision}</p>
        <div class="row">${btn('reviewAdvice','compare','Review advice','','primary')}${drop}</div>
        <details class="adviceReceipt"><summary>${a.visual?'5 read-only tools · one image':'3 read-only tools'}</summary><p>${esc(a.version)} · ${esc(a.reads.join(', '))}</p></details>`);
    }
    return card(a.state==='expired'?'Advice expired':'Advice unavailable',`<p>${esc(a.problem)}</p><div class="row">${ask('Ask again')}${drop}</div>`);
  }
  function bind(){
    actions.askCodex=prepare;
    actions.dismissAdvice=()=>dismiss();
    actions.reviewAdvice=()=>{
      try{current(item?.id);AdviceUI.inspect(item.note,item.id);}
      catch(e){message(e.message,4800);}
    };
    dialog.addEventListener('close',()=>{
      if(confirmation&&!dialog.open){discard(confirmation.id);confirmation=null;}
    });
    window.addEventListener('pagehide',()=>{
      const id=item?.id||confirmation?.id;
      if(id&&live?.ready)fetch('/command',{method:'POST',keepalive:true,
        headers:{'Content-Type':'application/json','X-Weave-Key':live.key},
        body:JSON.stringify({op:'advice_dismiss',client:live.client,revision:s.revision,id})}).catch(()=>{});
    });
  }
  return {bind,panel,refresh,current,applied};
})();
