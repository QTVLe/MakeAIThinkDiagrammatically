'use strict';
// This drawer is an editor for finite equations. A draft stays in the tab until
// Save. The only live operation is a single revision-checked command.
const theoremUI={tab:'rules',draft:null,browser:null,focus:[],error:'',expected:null};
function theoryThumb(d,keys=[],size=''){
  const b=G.bounds(d)||{left:-50,top:-30,width:100,height:60},p=16;
  const svg=V.draw(d,[],G.inspect(d),keys).replace(/\sdata-[\w-]+="[^"]*"/g,'').replace(/ filter="url\(#shadow\)"/g,'');
  return `<svg class="diagramThumb ${size}" viewBox="${b.left-p} ${b.top-p} ${b.width+p*2} ${b.height+p*2}" aria-hidden="true">${svg}</svg>`;
}
function sideThumb(d,side,cls=''){
  try{return theoryThumb(Theory.drawSide(d,side),[],cls);}
  catch{return '<p>Missing symbols. Recapture this side.</p>';}
}
const axiomBadge='<span class="axiom">User axiom</span>';
const panelButton=(a,text,data='',cls='outline')=>`<button type="button" data-act="${a}" ${data} class="${cls}">${esc(text)}</button>`;
function rulePictures(d,r){
  return `<div class="rulePictures">${sideThumb(d,r.left)}<span class="equals">=</span>${sideThumb(d,r.right)}</div>`;
}
function launchableSides(d,r){
  const button=side=>`<button type="button" class="sideLauncher" data-act="startSide" data-side="${side}" data-id="${r.id}" title="Start a new drawing from the ${side} side" aria-label="Start from the ${side} side of ${esc(r.name)}">
    ${sideThumb(d,r[side])}<small>${icon('new',13)}Open ${side}</small></button>`;
  return `<div class="rulePictures launchSides">${button('left')}<span class="equals">=</span>${button('right')}</div>`;
}
function startFromSide(b){
  const {id,side}=b.dataset,d=s.doc,r=Theory.theory(d).rules.find(r=>r.id===id);
  const label=r.name.slice(0,53)+(side==='left'?' · left':' · right');
  const next=Theory.drawSide(d,r[side],label,164);
  next.theory=M.clone(d.theory);
  previewBatch('Open the '+side+' side','Start a fresh drawing of “'+r.name+'” with the same signature and user axioms. The current drawing remains in History.',
    [{type:'load',document:next}],[],'Open drawing');
}
function ruleCard(d,r){
  const key=`data-id="${r.id}"`;
  return `<article class="ruleCard"><div class="row"><strong>${esc(r.name)}</strong>
    ${panelButton('editRule','Edit',key,'mutedLink')}</div>
    <div class="row">${axiomBadge}<span class="thin">${r.left.inputs.length} in · ${r.left.outputs.length} out</span></div>
    ${launchableSides(d,r)}
    <div class="directions">${panelButton('findRule','Left → right',key+' data-dir="forward"')}${panelButton('findRule','Right → left',key+' data-dir="reverse"')}</div>
    ${d.math.structure?.dagger?panelButton('findRule','Dagger of both sides…',key+' data-dir="forward" data-adjoint="true"','outline full'):''}
    </article>`;
}
function isWorkshop(d){
  return Theory.theory(d).name==='Projector workshop' && d.title==='Make your first rule' &&
    d.math.nodes.filter(n=>n.generator==='P').length===3 && d.math.nodes.some(n=>n.generator==='Q');
}
function theoryTabs(d){
  const t=Theory.theory(d),list=t.rules;
  const options=[['rules','Rules · '+list.length],['symbols','Signature'],['structures','Structures']];
  let sections=`<div class="row theoryName"><strong>${esc(t.name)}</strong>${btn('renameTheory','edit','','Rename theory')}</div>
  <div class="segments">${options.map(([k,v])=>panelButton('theoryTab',v,`data-id="${k}"`,theoremUI.tab===k?'active':'')).join('')}</div>`;
  if(theoremUI.tab==='structures')sections+=StructureUI.tab(d);
  else if(theoremUI.tab==='symbols'){
    sections+=`<div class="sectionHead"><h3>Objects</h3>${btn('object','plus','','Define object')}</div>`;
    for(const o of d.math.objects)sections+=`<div class="definition"><span class="swatch" style="background:${M.color(d,o.id)}"></span>${V.sym(d,o.id)}
      <span class="spacer"></span>${panelButton('editSymbol','Edit',`data-id="${o.id}"`,'mutedLink')}${panelButton('removeSymbol','Remove',`data-id="${o.id}"`,'mutedLink')}</div>`;
    sections+=`<div class="sectionHead"><h3>Morphisms</h3>${btn('generator','plus','','Define morphism')}</div>`;
    for(const g of d.math.generators)sections+=`<div class="definition generatorDef">
      <div><em>${esc(M.label(d,g.id))}</em><div class="sig">${types(d,g.inputs)} → ${types(d,g.outputs)}</div></div>
      <span class="spacer"></span>${panelButton('editSymbol','Edit',`data-id="${g.id}"`,'mutedLink')}
      ${panelButton('copySymbol','Copy',`data-id="${g.id}"`,'mutedLink')}${panelButton('removeSymbol','Remove',`data-id="${g.id}"`,'mutedLink')}</div>`;
    sections+='<p>Copy a generator to give it a different signature while keeping its existing equations.</p>';
  }else{
    sections+=btn('newRule','plus','New equation','New equation','primary wide full');
    if(!list.length&&isWorkshop(d))sections+=`<div class="noRules"><h2>Make <em>p ∘ p = p</em></h2>
      <p>Click New equation. Drag a rectangle around the first two <em>p</em> boxes and capture the left side.</p>
      <p>Click just the last <em>p</em> and capture the right side. The orange strand stays outside your rule.</p></div>`;
    else if(!list.length)sections+=`<div class="noRules"><h2>Turn a drawing into a rule</h2>
      <p>Capture two diagrams with the same ordered inputs and outputs. Each application will cite your equation.</p>
      ${btn('workshop','play','Try the projector workshop','','outline')}</div>`;
    else sections+=btn('equations','flip','Find equations','Find equations here (E)','outline full findEquations')+list.map(r=>ruleCard(d,r)).join('');
  }
  return sections+`<hr><div class="theoryLinks">${btn('examples','book','Example theories','','menuItem')}
    ${btn('importTheory','open','Import theory','','menuItem')}${btn('exportTheory','download','Export theory','','menuItem')}
    ${btn('emptyTheory','new','Start an empty theory','','menuItem')}</div>`;
}
function stepChoices(d,side){
  const ts=side.outputs,choices=[];
  for(const gen of d.math.generators)for(let i=0;i<=ts.length-gen.inputs.length;i++){
    if(!gen.inputs.length&&(side.steps.length||ts.length&&!gen.outputs.length))continue;
    if(sameTypes(ts.slice(i,i+gen.inputs.length),gen.inputs))choices.push({generator:gen.id,at:i});
  }
  for(let i=0;i+1<ts.length;i++)for(const sign of [1,-1])choices.push({sign,at:i});
  return choices;
}
const sameTypes=(a,b)=>M.same(a,b);
function composer(d,draft){
  const side=draft.build,choices=stepChoices(d,side);
  return `<div class="row">${btn('cancelCompose','undo','Back')}${btn('backStep','undo','Undo step')}</div>
    <h3>Compose right side</h3>${sideThumb(d,side,'tall')}
    <div class="sig">${types(d,side.inputs)} → ${types(d,side.outputs)}</div>
    <p>Append a generator to the numbered output strands. The leftmost strand is 1. Gap 1 is before it.</p>
    ${choices.map((op,i)=>{
      const count=op.generator?M.generator(d,op.generator).inputs.length:2;
      const text=op.generator?M.label(d,op.generator):(op.sign===1?'Left over':'Left under');
      const lanes=count===0?(side.outputs.length?'gap '+(op.at+1):'unit'):count===1?'strand '+(op.at+1):'strands '+(op.at+1)+'–'+(op.at+count);
      return `<button type="button" data-act="appendStep" data-index="${i}" class="appendStep"><em>${esc(text)}</em><span>${lanes}</span>${icon('plus',15)}</button>`;
    }).join('')||'<p>No symbol fits these outputs.</p>'}
    <hr>${btn('useComposed','check','Use this side','','primary wide full')}`;
}
function capturePanel(d,q){
  if(q.build)return composer(d,q);
  const hasBoth=q.left&&q.right;
  let error='';
  if(hasBoth)try{Theory.checkRule(d,{format:Theory.ruleFormat,id:q.id,name:'Draft',left:q.left,right:q.right});}
  catch(e){error=e.message;}
  const choice=selected.length?`${selected.length} selected`:'Whole drawing';
  return `<div class="row">${btn('leaveDraft','undo','Rules')}${q.edit?btn('removeRule','delete','Remove','','danger'):''}</div>
    <div class="captureNotice"><strong>${q.edit?esc(q.name):'New equation'}</strong><p>${q.edit?'Recapture a side or change the name.':'Select a region on the board. With nothing selected, capture uses the whole drawing.'}</p>
    <div class="row"><span class="thin">${choice}</span>${selected.length?btn('deselect','close','Clear'):''}</div></div>
    ${!q.edit&&isWorkshop(d)&&!q.right?`<p class="workshopCue">${q.left?'Now click a single p box. Capture it on the right.':'Drag around the first two p boxes, or Shift-click both. Capture them on the left.'}</p>`:''}
    <div class="labCapture">${['left','right'].map((side,i)=>{
      const stored=q[side],title=i?'Right':'Left';
      return `<section class="captureSlot ${(!i&&!q.left)||(i&&q.left&&!q.right)?'nextSlot':''}">
        <div class="row"><h3>${title} side</h3>${stored?'<span class="savedMark">Captured</span>':''}</div>
        ${stored?sideThumb(d,stored)+Lab.sideCaption(d,stored)+`<div class="sig">${types(d,stored.inputs)} → ${types(d,stored.outputs)}</div>`:''}
        ${panelButton('captureSide',(stored?'Recapture ':'Capture ')+side,`data-side="${side}"`,stored?'outline full':'primary full')}
        ${i&&q.left?`<div class="composeOptions">${panelButton('compose','Compose…','','mutedLink')}${sameTypes(q.left.inputs,q.left.outputs)?panelButton('ruleIdentity','Use identity','','mutedLink'):''}</div>`:''}
      </section>`;
    }).join('')}</div>
    ${error?`<p class="repair">${esc(error)}</p>`:''}
    <button data-act="nameRule" class="primary wide full" ${!hasBoth||error?'disabled':''}>${icon('check')}Name & save</button>
    <p>Saved as a user axiom in this theory. It does not change free-theory comparison.</p>`;
}
function browseMatches(d,state){
  const r=Theory.theory(d).rules.find(t=>t.id===state.id);
  if(!r){theoremUI.browser=null;return theoryTabs(d);}
  if(!selected.length)state.filter=false;
  let list=[],error='',shown=r,prepare=false;
  try{
    if(state.adjoint)shown=Theory.adjointRule(d,r);
    list=Rules.matches(d,r.id,state.direction,state.filter?selected:[],!!state.adjoint);
  }catch(e){
    error=e.message;
    if(state.adjoint&&d.math.structure?.dagger&&shown===r){
      try{
        const next=Rules.apply(d,{type:'define_map',kind:'adjoint',ruleId:r.id});
        prepare=next.math.generators.length>d.math.generators.length;
      }catch{/* Explicit display of the unsupported case below. */}
    }
  }
  state.list=list;state.revision=s.revision;
  const places=list.map(m=>G.bounds(d,m.ids.length?m.ids:m.wires));
  state.places=places;
  const positions=key=>[...new Set(places.map(b=>Math.round(b?.[key]||0)))].sort((a,b)=>a-b);
  const xs=positions('x'),ys=positions('y');
  function where(b,i){
    const x=xs.indexOf(Math.round(b?.x||0)),y=ys.indexOf(Math.round(b?.y||0));
    const col=xs.length===2?['Left','Right'][x]:xs.length>2?'Column '+(x+1):'';
    const row=ys.length===2?['Upper','Lower'][y]:ys.length===3?['Top','Middle','Bottom'][y]:ys.length>3?'Row '+(y+1):'';
    return [row,col].filter(Boolean).join(' · ')||'Occurrence '+(i+1);
  }
  return `<div class="row">${btn('leaveMatches','undo','Rules')}${axiomBadge}</div>
    <h2 class="wrapTitle">${esc(r.name)}${state.adjoint?' †':''}</h2>
    ${state.adjoint?'<p>The original user axiom remains the premise. Taking the dagger reverses composition and inverts crossings.</p>':''}
    ${state.adjoint&&shown===r?'<h3>Original equation</h3>':''}${rulePictures(d,shown)}
    ${d.math.structure?.dagger||state.adjoint?panelButton('switchAdjoint',state.adjoint?'Show original equation':'Take dagger of both sides','','outline full'):''}
    <div class="segments">${['forward','reverse'].map((dir,i)=>panelButton('findRule',i?'Right → left':'Left → right',`data-id="${r.id}" data-dir="${dir}"`,dir===state.direction?'active':'')).join('')}</div>
    <div class="row"><h3>${list.length} exact match${list.length===1?'':'es'}</h3>${selected.length?panelButton('filterMatches',state.filter?'Show all':'Selection only','','mutedLink'):''}</div>
    ${error?`<p class="repair">${esc(error)}</p>${prepare?btn('prepareAdjoints','plus','Define missing adjoints…','','primary full'):btn('status','issue','Inspect drawing')}`:!list.length?'<p>No exact occurrence here. Check generator IDs, order and crossing signs, or select the region first.</p>':'<p>Preview a numbered match on the board or choose one here. Hover a row to locate it.</p>'}
    ${list.map((m,i)=>{
      const b=places[i];
      const description=m.ids.map(k=>{const n=M.node(d,k);return n.kind==='box'?M.label(d,n.generator):n.sign===1?'β':'β⁻¹';}).join(' · ')||'Identity';
      return `<button class="matchRow" data-act="rulePreview" data-index="${i}">
       <span class="matchNo">${i+1}</span><span><strong>${esc(description)}</strong><small>${where(b,i)}</small></span><span class="spacer"></span>Preview ${icon('right',14)}</button>`;
    }).join('')}`;
}
function theoryBody(d){
  const q=theoremUI;
  return (q.error?`<p class="repair" role="alert">${esc(q.error)}</p>`:'')+
    (q.draft?capturePanel(d,q.draft):q.browser?browseMatches(d,q.browser):theoryTabs(d));
}
function showExamples(){
  modal('Example theories',`<p>Open a working board with its own typed signature. The title menu also has free braided examples. Undo returns to your previous board.</p>
    <div class="exampleList">${Examples.entries.map(e=>`<button type="button" data-act="theoryExample" data-id="${e.id}">
      ${theoryThumb(Examples.open(e.id))}<span><strong>${esc(e.title)}</strong><small>${esc(e.subtitle)}</small></span>${icon('right',15)}</button>`).join('')}</div>`);
}
function resetTheory(){
  Object.assign(theoremUI,{tab:'rules',draft:null,browser:null,focus:[],error:'',expected:null});
}
function openExample(id){
  dialog.close();resetTheory();selected=[];
  drawer='theory';renderDrawer();loadDocument(Examples.open(id));

}
function setRuleFocus(ids=[]){
  if(gesture||Motion.active||playing)return;
  theoremUI.focus=ids;
  paint();
}
function previewRule(i){
  const b=theoremUI.browser,d=s.doc,m=b.list[i];
  M.ensure(b.revision===s.revision && m,'The diagram changed. Find the occurrence again.');
  const c={type:'apply_rule',ruleId:m.ruleId,direction:m.direction,match:m.key};
  const result=Rules.apply(d,c),a=result.axiom,z=result.document;
  const after=a.added.length?a.added:m.entries.filter(k=>M.wire(z,k));
  theoremUI.expected=s.revision;
  modal((a.adjoint?'Apply dagger of “':'Apply “')+a.name+'”',`<div class="row"><span>${axiomBadge} · ${esc(Theory.theory(d).name)}</span><span>Match ${i+1} · ${m.direction==='forward'?'Left → right':'Right → left'}</span></div>
    <div class="compareRule"><div><h3>Current board</h3>${theoryThumb(d,[...m.ids,...m.wires])}</div><div><h3>Proposed board</h3>${theoryThumb(z,after)}</div></div>
    ${a.adjoint?'<p>The checker reconstructs the adjoint of each side from the original axiom. No new assumption is added.</p>':''}
    <p>Only the highlighted occurrence will be replaced. The ordered inputs and outputs agree.</p>
    ${a.shifted.length?`<p class="repair">The preview moves ${a.shifted.length} lower elements down to make room.</p>`:''}
    ${a.smoothed?'<p class="repair">The new path needs its boundary bends smoothed.</p>':''}
    <p>Undo restores the exact drawing. This step assumes your axiom.</p>`,()=>{
      M.ensure(theoremUI.expected===s.revision,'This preview is stale. Close it and select a fresh match.');
      resetTheory();return edit(c,after,540);
    },'Apply axiom');
  dialog.classList.add('rulePreview');
}
function libraryDialog(data){
  const incoming=Theory.readLibrary(data),t=incoming.theory,revision=s.revision;
  const c={type:'merge_theory',library:data};
  let error='';
  try{Rules.apply(s.doc,c);}catch(e){error=e.message;}
  modal('Import theory',`<h2 class="wrapTitle">${esc(t.name)}</h2><p>${data.objects.length} objects · ${data.generators.length} morphisms · ${t.rules.length} user axioms</p>
    <div class="importRules">${t.rules.map(r=>`<h3>${esc(r.name)}</h3>${rulePictures(incoming,r)}`).join('')}</div>
    <p>Open starts a new drawing with these definitions. Merge keeps the board and adds compatible definitions. Both actions can be undone.</p>
    ${error?`<p class="repair">${esc(error)}</p>`:''}
    <div class="actions">${btn('close','','Cancel')}<button type="button" class="outline" id="merge" ${error?'disabled':''}>Merge</button>
    <button type="button" class="primary" id="openLibrary">Open new board</button></div>`);
  const run=merge=>{
    if(s.revision!==revision){$('#error').textContent='The board changed. Reopen the file before importing.';return;}
    resetTheory();drawer='theory';
    if(!merge){incoming.title=t.name;loadDocument(incoming);}
    else edit(c);
    dialog.close();renderDrawer();
  };
  $('#merge').onclick=()=>run(true);$('#openLibrary').onclick=()=>run(false);
}
function wireTheory(){
  const ui=theoremUI;
  const guarded=(title,body,callback,caption)=>{
    const rev=s.revision;
    modal(title,body,fd=>{
      M.ensure(s.revision===rev,'The drawing changed. Close this dialog and try again.');
      return callback(fd);
    },caption);
  };
  const handlers={
    theory:()=>toggleDrawer('theory'),startSide:startFromSide,
    theoryTab:b=>{ui.tab=b.dataset.id;},
    renameTheory:()=>guarded('Name this theory',labelField(Theory.theory(doc()).name,'Theory name'),fd=>{
      const c={type:'rename_theory',name:fd.get('name').trim()};
      Rules.apply(s.doc,c);return edit(c);
    }),
    newRule:()=>{ui.draft={id:M.id('rule'),name:'',left:null,right:null};},
    editRule:b=>{
      const original=Theory.theory(doc()).rules.find(r=>r.id===b.dataset.id);
      ui.draft={...M.clone(original),edit:true,original};
    },
    leaveDraft:()=>{ui.draft=null;},
    removeRule:()=>{
      const r=ui.draft;
      guarded('Remove equation?',`<p>Remove “${esc(r.name)}” from this theory? Previously recorded applications keep their original assumptions.</p>`,()=>{
        M.ensure(M.same(Theory.theory(s.doc).rules.find(x=>x.id===r.id),r.original),'This equation changed. Reopen it before removing.');
        resetTheory();return edit({type:'remove_rule',id:r.id});
      },'Remove');
    },
    captureSide:b=>{ui.draft[b.dataset.side]=Rules.capture(doc(),selected);},
    compose:()=>{ui.draft.build=Theory.identity(ui.draft.left.inputs);},
    cancelCompose:()=>{delete ui.draft.build;},
    appendStep:b=>{
      const side=ui.draft.build;
      ui.draft.build=Theory.append(doc(),side,stepChoices(doc(),side)[Number(b.dataset.index)]);
    },
    backStep:()=>{
      const side=ui.draft.build;
      ui.draft.build=side.steps.slice(0,-1).reduce((a,t)=>Theory.append(doc(),a,t),Theory.identity(side.inputs));
    },
    useComposed:()=>{ui.draft.right=ui.draft.build;delete ui.draft.build;},
    ruleIdentity:()=>{ui.draft.right=Theory.identity(ui.draft.left.inputs);},
    deselect:()=>select([]),
    nameRule:()=>{
      const r=ui.draft;
      const changes=r.edit&&!M.same(Theory.basis(s.doc,r.original),Theory.basis(s.doc,{...r.original,left:r.left,right:r.right}));
      const earlier=changes&&s.events.some(e=>e.axiom?.ruleId===r.id&&Theory.assumption(e,s.doc)?.status==='current');
      const notice=earlier?'<p class="repair" id="earlierEquation">Earlier steps keep the recorded equation. Replay will mark their assumption as historical.</p>':'';
      guarded(r.edit?'Edit equation':'Name your equation',labelField(r.name,'Rule name')+rulePictures(doc(),r)+notice+
        `<p>${axiomBadge} · The two sides have the same ordered boundary. Saving assumes this equation in your theory.</p>`,fd=>{
        if(r.edit)M.ensure(M.same(Theory.theory(s.doc).rules.find(x=>x.id===r.id),r.original),'This axiom changed. Reopen the latest version.');
        const rule={format:Theory.ruleFormat,id:r.id,name:fd.get('name').trim(),left:r.left,right:r.right};
        const c={type:'define_rule',rule,replace:!!r.edit};
        Rules.apply(s.doc,c);resetTheory();
        return edit(c,[]);
      },'Save axiom');
    },
    findRule:b=>{ui.browser={id:b.dataset.id,direction:b.dataset.dir,filter:!!ui.browser?.filter,
      adjoint:b.dataset.adjoint==='true'||!!(ui.browser?.id===b.dataset.id&&ui.browser.adjoint)};},
    switchAdjoint:()=>{ui.browser.adjoint=!ui.browser.adjoint;},
    prepareAdjoints:()=>{
      const c={type:'define_map',kind:'adjoint',ruleId:ui.browser.id};
      const next=Rules.apply(s.doc,c),added=next.math.generators.slice(s.doc.math.generators.length);
      M.ensure(added.length,'All required maps already exist.');
      const rows=added.map(g=>'<p><strong>'+esc(M.label(next,g.id))+'</strong> · '+types(next,g.inputs)+' → '+types(next,g.outputs)+'</p>').join('');
      guarded('Add the adjoints?',rows+'<p>This adds the displayed maps to the signature. The drawing and the original axiom stay in place. You can undo the addition.</p>',
        ()=>edit(c),'Add to signature');
    },
    leaveMatches:()=>{ui.browser=null;},
    filterMatches:()=>{ui.browser.filter=!ui.browser.filter;},
    rulePreview:b=>previewRule(Number(b.dataset.index)),
    examples:showExamples,workshop:()=>openExample('workshop'),
    theoryExample:b=>openExample(b.dataset.id),
    exportTheory:()=>{dialog.close();download(JSON.stringify(Theory.library(doc()),null,2),Theory.theory(doc()).name+'.weave-theory.json');},
    importTheory:()=>{dialog.close();$('#file').click();},
    emptyTheory:()=>{
      guarded('Start an empty theory?',`<p>Start a blank board with no objects, morphisms or equations. Undo restores this drawing and its theory.</p>`,()=>{
        resetTheory();ui.tab='symbols';loadDocument(M.blank());
      },'Start empty');
    },
    copySymbol:b=>generatorDialog(b.dataset.id,true),
    removeSymbol:b=>{
      const id=b.dataset.id,c={type:'delete_symbol',id};
      Rules.apply(s.doc,c);
      guarded('Remove symbol?',`<p>Remove “${esc(M.label(doc(),id))}” from the signature?</p>`,()=>edit(c),'Remove');
    }
  };
  for(const [k,fn] of Object.entries(handlers))actions[k]=b=>{
    if(preview){message('Return to live editing first.');return;}
    ui.error='';ui.focus=[];
    const before=drawer;
    try{fn(b);}catch(e){ui.error=e.message;}
    if(!dialog.open && before==='theory' && drawer==='theory'){
      const top=$('#drawer .scroll')?.scrollTop||0;
      renderDrawer();
      if(['appendStep','backStep','captureSide','deselect','ruleIdentity','filterMatches'].includes(k)&&!ui.error)$('#drawer .scroll').scrollTop=top;
      if(!Motion.active)paint();
    }
  };
  dialog.addEventListener('close',()=>{
    if(dialog.open)return;
    dialog.classList.remove('rulePreview');ui.expected=null;
    if(ui.focus.length)setRuleFocus();
  });
  equationControls();
}
