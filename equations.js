'use strict';
// Choice is local to the browser. Only previewRule can submit a replacement.
function equationFinder(initialQuery=''){
  if(preview||gesture)return;
  if($('#message .undoApplied'))message('');
  if(theoremUI.draft){
    if(drawer!=='theory')toggleDrawer('theory');
    return message('Finish or close the current equation draft first.');
  }
  const snapshot=s.doc,rev=s.revision,list=Theory.theory(snapshot).rules;
  if(!list.length){
    if(drawer!=='theory')toggleDrawer('theory');
    theoremUI.tab='rules';renderDrawer();
    return message('Capture a new equation or choose an example theory.');
  }
  let restrict=selected.length>0,skip=0,adjoint=false;
  const page=10,query=typeof initialQuery==='string'?initialQuery:'';
  const chosen=[...selected],cache=new Map();
  modal('Find equations',`<div class="equationQuery"><label for="equationText" class="sr">Equation or symbol</label>
    <input id="equationText" type="search" value="${esc(query)}" placeholder="Filter by equation or symbol" autocomplete="off">
    ${chosen.length?`<label class="scopeCheck"><input id="equationScope" type="checkbox" checked> Selection only · ${chosen.length}</label>`:''}
    ${snapshot.math.structure?.dagger?'<label class="scopeCheck"><input type="checkbox" id="equationAdjoint"> Take the dagger of both sides</label>':''}
    <p>Choose a direction to inspect exact occurrences. Every use remains a user axiom.</p></div>
    <div id="ruleOptions"></div><div id="optionPages" class="row"></div>`);
  const input=$('#equationText'),box=$('#ruleOptions'),pages=$('#optionPages');
  const current=()=>rev===s.revision&&M.same(chosen,selected);
  function count(rule,direction){
    const key=rule.id+'/'+direction+'/'+restrict+'/'+adjoint;
    if(!cache.has(key)){
      try{cache.set(key,Rules.matches(snapshot,rule.id,direction,restrict?chosen:[],adjoint).length);}
      catch(error){cache.set(key,error.message);}
    }
    return cache.get(key);
  }
  function present(){
    const q=input.value.trim().toLowerCase().split(/\s+/);
    const match=r=>{
      const names=[r.name];
      if(adjoint)try{
        const q=Theory.adjointRule(snapshot,r);
        for(const step of [...q.left.steps,...q.right.steps])if(step.generator)names.push(M.label(snapshot,step.generator));
      }catch{/* Missing maps are explained in the rule card. */}
      for(const side of [r.left,r.right]){
        names.push(...side.inputs,...side.outputs);
        for(const op of side.steps)names.push(op.generator?M.label(snapshot,op.generator):op.sign===1?'β':'β⁻¹');
        for(const t of [...side.inputs,...side.outputs])names.push(M.label(snapshot,t));
      }
      const text=names.join(' ').toLowerCase();
      return q.every(token=>text.includes(token));
    };
    const items=list.filter(match),slice=items.slice(skip,skip+page);
    const cards=slice.map(r=>{
      const dirs=['forward','reverse'].map(d=>count(r,d));
      const issue=dirs.find(v=>typeof v==='string');
      const useful=dirs.some(v=>Number.isInteger(v)&&v>0);
      const pick=(k,i)=>`<button type="button" class="outline" data-pick="${r.id}" data-dir="${k}" ${Number.isInteger(dirs[i])&&dirs[i]>0?'':'disabled'}>
        ${i?'Right → left':'Left → right'}<strong>${Number.isInteger(dirs[i])?dirs[i]:'?'}</strong></button>`;
      return {useful,issue,html:`<article class="ruleOption ${useful?'':'noCandidates'}">
        <div class="row"><strong>${esc(r.name)}${adjoint?' †':''}</strong>${axiomBadge}</div>
        <div class="directions">${pick('forward',0)}${pick('reverse',1)}</div>
        ${issue?`<p class="repair">${esc(issue)}</p>${adjoint?'<button type="button" class="outline full" data-pick="'+r.id+'" data-dir="forward">Inspect adjoints…</button>':''}`:''}
      </article>`};
    }).sort((a,b)=>Number(b.useful)-Number(a.useful));
    box.innerHTML=(cards.length&&!cards.some(c=>c.useful||c.issue)?`<p class="finderNote">${restrict?'No matches here. Clear “Selection only” to check the whole board.':'No exact matches on this page. Check the types, signs and order of the drawing.'}</p>`:'')+
      (cards.map(c=>c.html).join('')||'<p>No equation with that name or symbol.</p>');
    box.scrollTop=0;
    pages.innerHTML=items.length>page?`<button type="button" data-page="-1" ${skip?'':'disabled'}>Previous</button>
      <small>${skip+1}–${skip+slice.length} of ${items.length}</small><button type="button" data-page="1" ${skip+page<items.length?'':'disabled'}>Next</button>`:'';
  }
  const pick=b=>{
    if(!b||b.disabled)return;
    if(!current()){$('#error').textContent='This drawing or selection changed. Reopen Find equations.';return;}
    dialog.close();
    Object.assign(theoremUI,{tab:'rules',browser:{id:b.dataset.pick,direction:b.dataset.dir,filter:restrict,adjoint},focus:[],error:''});
    if(drawer!=='theory')toggleDrawer('theory');else renderDrawer();
    paint();
  };
  box.onclick=e=>pick(e.target.closest('button[data-pick]'));
  pages.onclick=e=>{const b=e.target.closest('[data-page]');if(b){skip+=Number(b.dataset.page)*page;present();}};
  input.oninput=()=>{skip=0;present();};
  input.onkeydown=e=>{
    if(e.key!=='Enter')return;
    e.preventDefault();const options=box.querySelectorAll('[data-pick]:enabled');
    if(options.length===1)pick(options[0]);else options[0]?.focus();
  };
  if($('#equationAdjoint'))$('#equationAdjoint').onchange=e=>{adjoint=e.target.checked;skip=0;present();};
  if(chosen.length)$('#equationScope').onchange=e=>{restrict=e.target.checked;skip=0;present();};
  present();input.focus();input.select();
}
// The list remains authoritative when space is tight or a match is offscreen.
let pinUpdate=0;
function positionMatchPins(){
  if(pinUpdate)return;
  const pins=$('#matchPins');
  if(!pins)return;
  if(pins.hidden && (drawer!=='theory'||!theoremUI.browser))return;
  pinUpdate=requestAnimationFrame(()=>{
    pinUpdate=0;
    const state=theoremUI.browser;
    if(drawer!=='theory'||!state||state.revision!==s.revision||preview||gesture||connector||placing||Motion.active||!state.list?.length){
      pins.hidden=true;pins.replaceChildren();return;
    }
    const rect=canvas.getBoundingClientRect(),z=view.z,w=rect.width,h=rect.height;
    const occupied=$$('#canvas .float:not([hidden])').map(b=>{
      const r=b.getBoundingClientRect();
      return {left:r.left-rect.left,right:r.right-rect.left,top:r.top-rect.top,bottom:r.bottom-rect.top};
    });
    const screen=b=>({left:view.x+b.left*z,right:view.x+b.right*z,top:view.y+b.top*z,bottom:view.y+b.bottom*z});
    for(const n of s.doc.math.nodes)occupied.push(screen(G.rect(s.doc.geometry.nodes[n.id],M.boundary(n)?21:2)));
    const size=18,buttons=[];
    for(const [i,b] of (state.places||[]).entries()){
      if(!b||buttons.length>=24)continue;
      const r=screen(b),mx=(r.left+r.right)/2,my=(r.top+r.bottom)/2;
      if(mx<-size||mx>w+size||my<-size||my>h+size)continue;
      const candidates=[[r.right+24,my],[r.left-24,my],[r.right+24,r.top+12],[r.left-24,r.top+12],[r.right+24,r.bottom-12],[r.left-24,r.bottom-12]];
      const point=candidates.find(([x,y])=>x>size&&x<w-size&&y>size&&y<h-size&&
        !occupied.some(o=>x+size>o.left&&x-size<o.right&&y+size>o.top&&y-size<o.bottom));
      if(!point)continue;
      const [x,y]=point;
      occupied.push({left:x-size,right:x+size,top:y-size,bottom:y+size});
      buttons.push(`<button type="button" class="matchPin" data-act="rulePreview" data-index="${i}" title="Preview occurrence ${i+1}" aria-label="Preview occurrence ${i+1}" style="left:${Math.round(x)}px;top:${Math.round(y)}px">${i+1}</button>`);
    }
    const content=buttons.join('');
    pins.hidden=!content;
    if(pins.dataset.content!==content||pins.childElementCount!==buttons.length){
      pins.innerHTML=content;pins.dataset.content=content;
    }
  });
}
function equationControls(){
  actions.equations=()=>{dialog.close();equationFinder();};
  for(const host of [$('#drawer'),$('#matchPins')])for(const event of ['pointerover','focusin','pointerout','focusout'])host.addEventListener(event,e=>{
    if(drawer!=='theory')return;
    const row=e.target.closest('.matchRow,.matchPin');
    if(!row||row.contains(e.relatedTarget))return;
    const m=theoremUI.browser?.list?.[+row.dataset.index],over=!event.endsWith('out');
    if(!m)return;
    for(const b of $$(`.matchRow[data-index="${row.dataset.index}"],.matchPin[data-index="${row.dataset.index}"]`))b.classList.toggle('lit',over);
    setRuleFocus(over?[...m.ids,...m.wires]:[]);
  });
}
