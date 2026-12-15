'use strict';
const M=Model,G=Geometry,V=View,J=Journal;
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const {escape:esc,icon,btn,types}=V;
const board=$('#board'),dialog=$('#dialog'),canvas=$('#canvas');
const narrow=()=>matchMedia('(max-width:750px)').matches;
const standalone=location.protocol==='file:';
const storageKey='weave-lab-source-1';
let s=J.start(M.sample()),selected=[],copyBuffer=null,report,gesture=null,placing=null,tool='select',space=false,drawer='',toastTimer,view={x:0,y:0,z:1},preview=null;
let live=null,playing=null,agent={ids:[]},hoverPoint=null;
const doc=()=>preview||s.doc;
const isKey=(d,k)=>M.node(d,k)||M.wire(d,k);
const allKeys=d=>[...d.math.nodes,...d.math.wires].map(n=>n.id);
const center=()=>({x:canvas.clientWidth/2,y:canvas.clientHeight/2});
let viewportCenter=center();
const local=e=>{const r=board.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};};
const world=p=>({x:(p.x-view.x)/view.z,y:(p.y-view.y)/view.z});
const pointer=e=>world(local(e));
const setVisible=(sel,yes)=>$(sel).hidden=!yes;
const duration=()=>gesture?performance.now()-gesture.start:0;
function message(text,ms=3100){
  $('#message').classList.remove('labReady','scrubbing');
  clearTimeout(toastTimer);
  $('#message').textContent=text||'';setVisible('#message',!!text);
  if(ms)toastTimer=setTimeout(()=>setVisible('#message',false),ms);
}
function axiomNotice(event){
  const panel=$('#message');
  if(panel.querySelector('.undoApplied'))message('');
  if(event.actor!=='human'||event.action!=='edit'||!event.axiom)return;
  undoNotice(event.axiom.name,event.revision,event.axiom.adjoint?'Dagger of user axiom':'User axiom');
}
function undoNotice(text,revision,category){
  const panel=$('#message');
  message('',0);
  const label=document.createElement('span'),undo=document.createElement('button');
  if(category){
    const badge=document.createElement('small');badge.textContent=category;label.append(badge);
  }
  label.append(text);label.title=text;
  undo.type='button';undo.className='undoApplied';undo.textContent='Undo';
  undo.onclick=()=>{
    message('');
    if(s.revision!==revision||preview||gesture||live?.pending||live?.run)return message('The board changed. Check History before undoing.');
    actions.undo();
  };
  panel.replaceChildren(label,undo);panel.hidden=false;placeControlDock();
  toastTimer=setTimeout(()=>{if(panel.contains(undo))message('');},4300);
}
function saveLocal(){
  if(live)return;
  try{
    localStorage.setItem(storageKey,JSON.stringify({...s,past:s.past.slice(-30),future:s.future.slice(-30),events:s.events.slice(-40)}));
    $('#sync').textContent='Local copy';
  }catch{
    try{localStorage.setItem(storageKey,JSON.stringify({...J.start(s.doc),revision:s.revision}));$('#sync').textContent='Drawing saved';}
    catch{$('#sync').textContent='Use Save';}
  }
}
function restoreLocal(){
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey));
    if(saved){
      M.validate(saved.doc);
      for(const e of [...saved.past,...saved.future,...saved.events]){M.validate(e.before);M.validate(e.after);}
      s=Recording.restore(saved);
    }
  }catch{message('Could not restore this browser’s last drawing. Use Open to choose a file.');}
  $('#sync').textContent='Local copy';
}
function viewport(){
  positionMatchPins();
  const {x,y,z}=view;
  $('#scene').setAttribute('transform',`translate(${x} ${y}) scale(${z})`);
  let pitch=24*z;
  while(pitch<15)pitch*=2;
  while(pitch>34)pitch/=2;
  const grid=$('#grid');
  for(const [k,v]of Object.entries({width:pitch,height:pitch,x:x%pitch,y:y%pitch}))grid.setAttribute(k,v);
  $('[data-act="scale"]').textContent=Math.round(z*100)+'%';
  board.classList.toggle('pan',space||tool==='pan');
  board.classList.toggle('panning',gesture?.kind==='pan');
  board.classList.toggle('placing',!!placing);
}
function fit(keys=null){sizeTo(G.bounds(doc(),keys));view.fit=!keys;paint();}
function sizeTo(b){
  const c=center(),w=canvas.clientWidth,h=canvas.clientHeight;
  const z=b?G.clamp(Math.min((w-94)/Math.max(140,b.width),(h-154)/Math.max(140,b.height),1.32),.1,2.5):1;
  viewportCenter=c;
  view={x:c.x-z*(b?.x||0),y:c.y+6-z*(b?.y||0),z,fit:true};viewport();
}
// Keep zoom steady for in-frame changes. Include both endpoints of a move
// when it adds layers so the animation never jumps between two scales.
function frameChange(event){
  const a=G.bounds(event.before),b=G.bounds(event.after);
  if(!a||!b||event.before.title!==event.after.title){sizeTo(b||a);return;}
  const left=Math.min(a.left,b.left),right=Math.max(a.right,b.right);
  const top=Math.min(a.top,b.top),bottom=Math.max(a.bottom,b.bottom);
  if(view.x+left*view.z>=12&&view.y+top*view.z>=61&&
     view.x+right*view.z<=canvas.clientWidth-12&&view.y+bottom*view.z<=canvas.clientHeight-55)return;
  sizeTo({width:right-left,height:bottom-top,x:(left+right)/2,y:(top+bottom)/2});
}
function zoom(factor,at=center()){
  const p=world(at),z=G.clamp(view.z*factor,.1,5);
  view={x:at.x-p.x*z,y:at.y-p.y*z,z};viewport();
}
function paint(d=doc(),quick=false) {
  if(!quick)report=G.inspect(d);
  $('#drawing').innerHTML=V.draw(d,selected,quick?{...report,hits:[]}:report,playing?[]:[...agent.ids,...(drawer==='theory'?theoremUI.focus:[]),...(lessonStage()?.focus||[])],view.z);
  if(!quick)updateStatus(d);else ProofUI.moving(d);
  setVisible('#empty',d.math.nodes.length===0 && !placing&&tool!=='ink');
}
function updateStatus(d) {
  const ok=!report.issues.length,m=d.math,ts=list=>types(d,list.map(k=>M.node(d,k).object));
  const info=ok?`<span class="divider"></span><span class="sig">${ts(m.inputs)} → ${ts(m.outputs)}</span>`:'';
  const source=ok&&loneState(d),need=source&&source.sourceAt===undefined;
  const unclear=source&&!need&&Rules.derive(d).status!=='derived';
  ProofUI.badge(d,info,need,unclear);
}
function updateContext(){
  positionMatchPins();
  const d=doc(),n=selected.length===1?M.node(d,selected[0]):null;
  let html='';
  if(!selected.length)additive=false;
  if(tool==='erase')html='<span class="tag">Tap or sweep</span>'+btn('select','check','Done','Finish erasing (V)');
  else if(tool==='ink')html=Pen.bar(d);
  else if(connector)html='<span class="tag">Tap another port</span>'+(!M.boundary(M.node(s.doc,connector.p[0]))?btn('oneBoundary','plus','Boundary','Preview a matching boundary'):'')+btn('cancel','close','','Cancel connection (Esc)');
  else if(placing)html=`<span class="tag">Place on canvas</span>`+btn('cancel','close','','Cancel placement (Esc)');
  else if(selected.length) {
    if(n?.kind==='braid'){
      html=`<span class="tag">${n.sign===1?'Left over':'Left under'}</span>`+btn('flip','flip','Flip','Flip crossing (X)')+btn('braidTypes','edit','','Edit crossing types');
    }else if(n?.kind==='box'){
      const def=M.signature(d,n);
      html=`<span class="tag">${esc(M.label(d,n.generator))}</span>`;
      if(!def.bend&&!def.op){
        html+=btn('editSelected','edit','','Edit generator');
        if(!def.inputs.length&&def.outputs.length===2||def.inputs.length===2&&!def.outputs.length)html+=btn('curve','wire',Duals.curve(d,n)?'As box':'As curve');
      }else if(def.bend){
        const snake=Rules.find(d,[n.id]).find(r=>r.rule==='snake');
        if(snake)html+='<button type="button" data-act="rewrite" data-rule="'+esc(snake.id)+'">Straighten</button>';
      }
      if(!n.pivot&&needsInitialRow(d)&&!def.inputs.length)html+=btn('initialRow','layout','Start order');
      if(n.pivot)html+=btn('positionSource','layout',M.wire(d,n.pivot[0])?'Position':'Repair position','Choose a live strand or initial row');
      if(!n.pivot&&loneState(d)===n)html+=btn('placeState','layout',n.sourceAt===undefined?'Choose gap':'Gap '+(n.sourceAt+1),'Set the position of this state among the inputs');
    }
    else if(n)html=`<span class="tag">${esc(M.label(d,n.object))}</span>`;
    else if(selected.length===1){
      const w=M.wire(d,selected[0]);
      if(d.math.generators.some(g=>Editing.canInsert(d,w,g)))html+=btn('insertPicker','plus','Insert','Insert a matching morphism');
      if(w&&report.issues.some(i=>i.ids.includes(w.id)))html+=btn('helpStrand','issue','Repair…','See the problem and preview a repair');
      else if(w&&d.geometry.wires[w.id].bends.length)html+=btn('smooth','wire','Clear bends','Remove hand-drawn bends and keep both endpoints fixed');
    }
    else html=`<span class="tag">${selected.length} selected</span>`;
    const ext=d.math.structure;
    if(ext&&(ext.pivotal||ext.twist!=='none')&&selected.length===1&&(!n||M.boundary(n)))html+=btn('maps','plus','Maps','Insert twist or pivotal component');
    html+=Lab.selectedOffer(d,selected);
    if(d.theory?.rules.length&&!theoremUI.draft)html+=btn('equations','book','','Find equations here (E)');
    html+=btn('additive','multi','',additive?'Finish adding to selection':'Tap to select multiple pieces',additive?'active':'')+btn('selectionMenu','more','','Selection actions (Enter)')+
      `<span class="divider"></span>`+btn('duplicate','copy','','Duplicate (Ctrl+D)')+btn('delete','delete','','Delete selection','danger');
  }
  $('#context').innerHTML=html;setVisible('#context',!!html && !gesture && !preview);
  $('#context').classList.toggle('inkBar',tool==='ink');
  if(tool==='ink')$('#context').classList.remove('docked');
  else if(html&&!gesture&&!preview)placeControlDock();
}
function refresh(){
  if(connector && connector.revision!==s.revision)stopConnector();
  selected=selected.filter(k=>isKey(doc(),k));
  document.title=doc().title+' · Weave 3.0';
  $('#title').textContent=doc().title;
  V.palette(doc());
  $('[data-act=undo]').disabled=!s.past.length;
  $('[data-act=redo]').disabled=!s.future.length;
  paint();updateContext();viewport();renderDrawer();
  if(s.reviewOrder&&!dialog.open){
    const drawn=s.reviewOrder;delete s.reviewOrder;
    reviewBoundary({drawn,kept:s.doc,ids:[]});
  }
}
function select(keys){
  stopConnector();
  selected=[...new Set(keys.filter(k=>isKey(doc(),k)))];
  paint();updateContext();
  if(live)live.selection(selected);
  if(['theory','ai','learn'].includes(drawer))renderDrawer();
}
function act(action,next=selected,adviceId,shown=false){
  if(preview){message('Return to live editing first.');return;}
  try{
    action.revision=s.revision;
    if(live){
      const ok=live.send(action,next,adviceId);
      if(ok&&live.pending&&shown)live.pending.shown=shown;
      return ok;
    }
    Motion.stop();
    const rev=s.revision;
    J.dispatch(s,action,'human',Rules.apply);
    selected=next;saveLocal();refresh();
    if(s.revision!==rev)showChange(s.events.at(-1),shown);
    return true;
  }catch(e){
    if(e.boundary){refresh();reviewBoundary(e.boundary,action,next,adviceId,shown);return false;}
    message(e.message);refresh();return false;
  }
}
function edit(commands,next=selected,ms=0,shown=false){
  return act({type:'edit',commands:Array.isArray(commands)?commands:[commands],duration:ms},next,undefined,shown);
}
function loadDocument(d){
  M.validate(d);
  if(edit({type:'load',document:d},[])){fit();message('');}
}
function togglePalette(show=$('#palette').hidden){
  setVisible('#palette',show);setVisible('#showPalette',!show);
  if(show && smallPanels()&&drawer)toggleDrawer('');
}
function toggleDrawer(name){
  if(playing){exitReplay();return;}
  if(drawer==='theory' && theoremUI.focus.length)setRuleFocus();
  const leftLearn=drawer==='learn';
  drawer=drawer===name?'':name;
  if(leftLearn)paint();
  if(drawer && smallPanels())togglePalette(false);
  sheetFit=smallPanels() && !!drawer;
  renderDrawer();
}
function renderDrawer(){
  ProofUI.revision();AdviceUI.refreshStatus();positionMatchPins();
  setVisible('#drawer',!!drawer);
  $('[data-act="moves"]').classList.toggle('active',drawer==='moves');
  if(theoremUI.expected!==null && theoremUI.expected!==s.revision && dialog.open && dialog.classList.contains('rulePreview')){
    $('#error').textContent='The board changed. Close this preview and choose a new match.';
    $$('dialog [type=submit],dialog [data-act=useReference],dialog [data-act=replacePin]').forEach(b=>b.disabled=true);
  }
  for(const k of ['history','ai','theory'])$('#'+k).classList.toggle('active',drawer===k);
  if(!drawer)return;
  const d=doc(),m=d.math;
  let title='',body='';
  switch(drawer){
    case 'learn':title='Learn by doing';body=lessonBody();break;
    case 'theory':title='Theory & rules';body=theoryBody(d);break;
    case 'moves':{
      title='Checked moves';
      const theory=Rules.sound(d),moves=Rules.find(d);
      body='<div class="labMoves"><div class="labPin">'+pinTools()+'</div><h3>Current expression</h3>'+  (theory.status==='derived'?'<div class="formula">'+esc(theory.expression)+'</div>':'<p>'+esc(theory.reason)+'</p>')+
        '<h3>Available here</h3>'+ (moves.length?moves.map(r=>`<article class="moveCard"><strong>${esc(r.label)}</strong><div class="formula">${esc(r.expression)}</div><div class="labActions">${Lab.previewButton(r)} <button class="primary" data-act="rewrite" data-rule="${esc(r.id)}">${icon('play',15)}Apply move</button></div><p>${esc(r.reason)}</p></article>`).join(''):
          Lab.noMove(d,theory))+
        '<hr><p>Drag inverse crossings together to cancel. To slide one or two boxes, pull them along the strands through their crossing. Pull back to cancel. Hold Alt for a free move.</p></div>';
      break;
    }
    case 'status':
      title='Diagram check';
      body=statusBody(d);break;
    case 'history':
      title='History';body=historyBody();break;
    case 'playback':
      title='Replay';body=playerControls();break;
    case 'ai':
      title='AI collaboration';
      body=live?live.panel():AdviceUI.offline();
      break;
  }
  $('#drawer').dataset.panel=drawer;
  $('#drawer').innerHTML=`<div class="sideTitle"><h2>${title}</h2>${btn('closeDrawer','close','','Close panel')}</div><div class="scroll">${body}</div>`;
  if(playing){
    const list=$('#drawer .timelineList'),selectedRow=list?.querySelector('.active');
    if(selectedRow)list.scrollTop=selectedRow.offsetTop-list.clientHeight/2+selectedRow.offsetHeight/2;
  }
}
function modal(title,body,submit=null,submitText='Save'){
  dialog.innerHTML=`<form><div class="sideTitle"><h2>${esc(title)}</h2>${btn('close','close','','Close dialog')}</div>${body}
    <p id="error" role="alert"></p>${submit?`<div class="actions">${btn('close','','Cancel')}<button class="primary" type="submit">${esc(submitText)}</button></div>`:''}</form>`;
  if(!dialog.open)dialog.showModal();
  $('dialog form').onsubmit=e=>{
    e.preventDefault();if(!submit)return;
    try{const result=submit(new FormData(e.target));if(result!==false)dialog.close();}
    catch(err){$('#error').textContent=err.message;}
  };
  if(!($('#quickFind')&&matchMedia('(pointer:coarse)').matches))$('dialog input')?.focus();
}
function fileMenu(){
  const buttons=entries=>entries.map(([a,i,t])=>btn(a,i,t,'','menuItem')).join('');
  const files=[['new','new','New drawing'],['open','open','Open JSON file'],['rename','edit','Rename'],['save','download','Save JSON copy'],
    ['tidy','layout','Arrange drawing…'],['exportSvg','download',preview&&!playing?'Export preview SVG':'Export SVG']];
  if(globalThis.WeaveTablet)files.push(['tabletGuide','help',WeaveTablet.getLabel()]);
  const theory=[['preferences','edit','Canvas preferences'],['labAbout','help','Explore Weave 3.0'],['lessons','play','Learn by doing'],['sketchbook','open','Sketchbook'],['examples','book','Example theories'],['exportTheory','download','Export theory']];
  const examples=[['naturality','Naturality'],['block','Naturality with a merge'],['inverse','Inverse crossings'],['double','Two positive crossings'],['yb','Yang–Baxter']];
  modal('Diagram',`<div class="fileMenu">
    <div>${buttons(files)}</div>
    <h3>Learn &amp; explore</h3>
    <div>${buttons(theory)}</div>
    <h3>Free braided examples</h3>
    <div>${examples.map(([id,t])=>`<button type="button" class="menuItem" data-act="example" data-id="${id}">${icon('wire')}${t}${icon('right')}</button>`).join('')}</div>
    <p>Opening a drawing is undoable. Save a copy to keep a separate file.</p></div>`);
}
const labelField=(value='',name='Name')=>`<label for="name">${name}</label><input id="name" name="name" maxlength="64" required value="${esc(value)}" autocomplete="off">`;
const colors=['#3066d9','#e57035','#098d83','#9258ce','#d4486d','#926337','#19779c','#25334b'];
function symbolDialog(k,isObject=true){
  const d=doc(),rev=s.revision,object=k?d.math.objects.some(o=>o.id===k):isObject;
  if(k&&!object)return generatorDialog(k);
  const color=k?M.color(d,k):colors[d.math.objects.length%colors.length];
  const body=labelField(k?M.label(d,k):'')+(object?
    `<label for="color">Wire color</label><div class="chipRow"><input type="color" name="color" id="color" value="${esc(color)}">${colors.map(c=>`<button type="button" data-act="color" data-color="${c}" title="Use ${c}" class="swatch" style="background:${c};min-height:22px;min-width:22px"></button>`).join('')}</div>`:'')+
    StrandUI.objectTools(d,k);
  modal(k?'Edit '+(object?'object':'morphism'):'New object',body,fd=>{
    M.ensure(rev===s.revision,'The drawing changed. Reopen this definition.');
    const label=fd.get('name').trim(),color=fd.get('color');
    M.ensure(label,'Enter a name');
    const c=k?{type:'style',id:k,label,color}:{type:'object',id:M.id('obj'),label,color};
    M.apply(d,c);return edit(c);
  },k?'Save':'Add object');
}
function generatorDialog(k=null,copy=false,outline=null){
  const d=doc(),g=k?M.generator(d,k):null,rev=s.revision;
  const sig={inputs:[...(g?.inputs||[])],outputs:[...(g?.outputs||[])]};
  const references=g&&!copy?Theory.theory(d).rules.filter(r=>[r.left,r.right].some(side=>side.steps.some(op=>op.generator===k))):[];
  const linked=g&&!copy?d.math.generators.filter(x=>x.op?.of===k):[];
  const dependents=[...references.map(r=>r.name),...linked.map(x=>M.label(d,x.id))];
  const locked=!copy&&!!(g?.bend||g?.op);
  const slots={inputs:sig.inputs.map((_,i)=>i),outputs:sig.outputs.map((_,i)=>i)};
  const uses=g&&!copy?d.math.nodes.filter(n=>n.generator===k).length:0;
  const title=g?(copy?'Duplicate morphism':'Edit morphism'):'New morphism';
  modal(title,labelField(g?M.label(d,k)+(copy?'′':''):'')+
    `<div class="signatureLine" aria-live="polite"></div>`+
    (locked?'<p>This structural map has a fixed signature. Duplicate it for an ordinary generator.</p>':
      '<p>'+(uses?uses+' current occurrence'+(uses>1?'s':'')+' will change. Removing a port removes its strand everywhere on this board. ':'')+
      'An empty side means the tensor unit I.</p>'+
      (dependents.length?'<p class="repair">If you change the signature, '+esc(dependents.join(', '))+' will keep the original symbol. The drawing will use the edited version.</p>':''))+
    (g&&!copy?'<button type="button" data-act="copySymbol" data-id="'+g.id+'" class="outline">Duplicate original</button>':'')+
    Object.keys(sig).map(side=>`<div class="field">${side==='inputs'?'Inputs':'Outputs'}</div><div id="${side}" class="portEdit"></div>
      ${locked?'':`<div class="chipRow">${d.math.objects.map(o=>`<button type="button" data-side="${side}" data-add="${o.id}" title="Append ${esc(M.label(d,o.id))}">${icon('plus',13)}${V.sym(d,o.id)}</button>`).join('')}</div>`}`).join('')+
    (!d.math.objects.length?'<p>There are no objects yet. You can save a scalar I → I or define an object first in the palette.</p>':''),fd=>{
        M.ensure(s.revision===rev,'The drawing changed. Reopen this definition.');
        const c={type:k&&!copy?'edit_generator':'generator',id:k&&!copy?k:M.id('gen'),label:fd.get('name').trim(),...sig};
        if(k&&!copy){
          if(locked)return edit({type:'style',id:k,label:c.label});
          c.slots=slots;
          if(dependents.length)c.newId=M.id('gen');
        }
        if(outline){
          const id=M.id('n'),commands=[c,{type:'add',kind:'box',id,generator:c.id,x:outline.x,y:outline.y}];
          Rules.apply(d,commands);return edit(commands,[id]);
        }
        Rules.apply(d,c);return edit(c);
      },k&&!copy?'Save changes':outline?'Add to drawing':'Add morphism');
  function signatureLine(){
    $('dialog .signatureLine').innerHTML=`<em>${esc($('#name').value.trim()||'f')}</em><span class="sig">${types(d,sig.inputs)} → ${types(d,sig.outputs)}</span>`;
  }
  function render(){
    for(const [side,ts] of Object.entries(sig)){
      $('#'+side).innerHTML=ts.map((id,i)=>{
        const description=(side==='inputs'?'input ':'output ')+(i+1)+' · '+esc(M.label(d,id));
        const shift=dx=>`<button type="button" data-side="${side}" data-shift="${dx}" data-index="${i}" title="Move ${description} ${dx<0?'left':'right'}" ${!ts[i+dx]?'disabled':''}>${icon('right',13)}</button>`;
        return locked?`<span class="lockedPort">${i+1} ${V.sym(d,id)}</span>`:`<span class="orderPort">${ts.length>1?shift(-1):''}
          <button type="button" data-side="${side}" data-remove="${i}" title="Remove ${description}"><small>${i+1}</small>${V.sym(d,id)}${icon('close',12)}</button>
          ${ts.length>1?shift(1):''}</span>`;
      }).join('')||'<em>I</em>';
    }
    $$('dialog [data-side]').forEach(b=>b.onclick=()=>{
      const a=b.dataset,ports=sig[a.side];
      if(a.add){ports.push(a.add);slots[a.side].push(null);}
      else if(a.shift){
        const i=Number(a.index),j=i+Number(a.shift);
        [ports[i],ports[j]]=[ports[j],ports[i]];
        const keys=slots[a.side];[keys[i],keys[j]]=[keys[j],keys[i]];
      }else {ports.splice(Number(a.remove),1);slots[a.side].splice(Number(a.remove),1);}
      render();
      if(a.shift)$(`dialog [data-side="${a.side}"][data-remove="${Number(a.index)+Number(a.shift)}"]`)?.focus({preventScroll:true});
    });
    signatureLine();
  }
  $('#name').addEventListener('input',signatureLine);
  render();
}
function braidTypes(){
  const n=M.node(doc(),selected[0]);
  if(n?.kind!=='braid')return;
  modal('Crossing inputs',n.types.map((k,i)=>`<label for="type${i}">${i?'Right':'Left'} strand</label><select name="type${i}" id="type${i}">${doc().math.objects.map(o=>`<option value="${o.id}" ${o.id===k?'selected':''}>${esc(M.label(doc(),o.id))}</option>`).join('')}</select>`).join('')+'<p>The two outputs are always in reverse order.</p>',
    fd=>edit({type:'types',id:n.id,types:[fd.get('type0'),fd.get('type1')]}));
}
function guide(){
  modal('Quick guide',btn('lessons','book','Learn by doing','','wide outline full')+`<p>Read from top to bottom. Each box starts with short strands. Pull two compatible ends together to join them. Click a wire or box for more actions.</p><hr><div class="guide">
    <span>Place a piece or identity</span><kbd>Drag from palette</kbd>
    <span>Find a piece or action</span><kbd>/ · Ctrl + K</kbd>
    <span>Place here</span><kbd>Right-click background</kbd>
    <span>Draw a strand, U or box</span><kbd>D · Pen tool</kbd>
    <span>Erase by tapping or sweeping</span><kbd>Shift + E</kbd>
    <span>Return to selection</span><kbd>V</kbd>
    <span>Join short ends</span><kbd>Tap two ports · Drag</kbd>
    <span>Insert a matching box</span><kbd>Drop onto wire</kbd>
    <span>Skip insertion</span><kbd>Hold Alt</kbd>
    <span>Extend a strand</span><kbd>Drag a short end</kbd>
    <span>Choose laws or try a calculation</span><kbd>Theory → Structures</kbd>
    <span>Bend a strand</span><kbd>Drag anywhere</kbd>
    <span>Join matching strand ends</span><kbd>Drag together</kbd>
    <span>Pull over · leave unresolved</span><kbd>Drag · Alt + drag</kbd>
    <span>Swap over and under</span><kbd>Double-click braid</kbd>
    <span>Select a region</span><kbd>Drag background</kbd>
    <span>Add to selection</span><kbd>Shift + click</kbd>
    <span>Cycle pieces and wires</span><kbd>[ · ]</kbd>
    <span>Selection actions</span><kbd>Enter · Right-click</kbd>
    <span>Pan and zoom</span><kbd>Space + drag · Wheel · Pinch</kbd>
    <span>Fit · Palette · History</span><kbd>F · P · H</kbd>
    <span>Open sketchbook</span><kbd>B</kbd>
    <span>Copy · Paste · Duplicate</span><kbd>Ctrl + C / V / D</kbd>
    <span>Undo · Redo</span><kbd>Ctrl + Z / Y</kbd>
    <span>Pin or compare</span><kbd>R</kbd><span>Inspect proof</span><kbd>K</kbd>
    <span>Find equations here</span><kbd>E</kbd>
    <span>Theory &amp; rules</span><kbd>T</kbd><span>Checked moves</span><kbd>M</kbd>
    <span>Cancel or deselect</span><kbd>Esc</kbd></div>`);
}
function download(data,name,mime='application/json'){
  const url=URL.createObjectURL(new Blob([data],{type:mime})),a=document.createElement('a');
  a.href=url;a.download=name.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_');a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function copySelection() {
  const d=doc(),keys=new Set(selected);
  if(!keys.size)return false;
  // Include internal edges. A copied isolated wire gets new boundary endpoints.
  const nodes=d.math.nodes.filter(n=>keys.has(n.id)),wires=d.math.wires.filter(w=>keys.has(w.id)||(keys.has(w.from[0])&&keys.has(w.to[0])));
  copyBuffer={d:M.clone(d),nodes:M.clone(nodes),wires:M.clone(wires),count:0};
  return true;
}
function paste(){
  if(!copyBuffer)return message('Select and copy part of the drawing first');
  const {d,nodes,wires}=copyBuffer,offset=(++copyBuffer.count)*40/view.z,commands=[],ids=new Map(),keys=[];
  const add=(n,b)=>{
    const k=M.id();ids.set(n.id,k);keys.push(k);
    commands.push({type:'add',...n,id:k,x:b.x+offset,y:b.y+offset,width:b.width,height:b.height,...(b.tip?{tip:true}:{}),...(b.apex?{apex:true}:{}),...(b.contact?{contact:true}:{})});
  };
  for(const n of nodes)add(n,d.geometry.nodes[n.id]);
  for(const w of wires){
    const endpoints={};
    for(const side of ['from','to']){
      const [old,i]=w[side];
      if(ids.has(old))endpoints[side]=[ids.get(old),i];
      else{
        const key=M.id();
        add({id:key,kind:side==='from'?'input':'output',object:M.portType(d,side,w[side])},G.port(d,side,w[side]));
        endpoints[side]=[ids.get(key),0];
      }
    }
    const k=M.id('w');keys.push(k);ids.set(w.id,k);
    commands.push({type:'connect',id:k,...endpoints,bends:d.geometry.wires[w.id].bends});
  }
  for(const c of commands)if(c.pivot){
    const anchor=ids.get(c.pivot[0]);
    if(anchor)c.pivot=[anchor,c.pivot[1]];else delete c.pivot;
  }
  edit(commands,keys);
}
function placeCommands(piece,p) {
  const {place,id:ref,sign}=piece;
  const k=M.id(),cmd={type:'add',id:k,kind:place,x:p.x,y:p.y};
  switch(place){
    case 'box':return [{...cmd,generator:ref}];
    case 'input':case 'output':return [{...cmd,object:ref}];
    case 'identity':{
      const b=M.id();
      return [{...cmd,kind:'input',object:ref,y:p.y-89},{...cmd,id:b,kind:'output',object:ref,y:p.y+89},
        {type:'connect',id:M.id('w'),from:[k,0],to:[b,0]}];
    }
    case 'braid':{
      const d=doc(),first=d.math.objects[0]?.id;
      M.ensure(first,'Define an object before adding a crossing');
      const known=selected.map(k=>M.node(d,k)).filter(n=>n && M.signature(d,n).outputs.length===1)
        .sort((a,b)=>d.geometry.nodes[a.id].x-d.geometry.nodes[b.id].x);
      const ts=known.length===2?known.map(n=>M.signature(d,n).outputs[0]):[first,d.math.objects[1]?.id||first];
      return [{...cmd,sign:Number(sign),types:ts}];
    }
    default:throw new Error('Unknown piece');
  }
}
function place(piece,p,free=false){
  try{
    const magnetic=free?null:StrandUI.tile(piece,p);
    if(magnetic){
      placing=null;$('#overlay').innerHTML='';message('');updateContext();
      return StrandUI.commit(magnetic,0);
    }
    const hit=free?null:spliceCandidate(piece,p);
    if(hit){
      const {commands,keys}=Editing.insert(s.doc,hit.wire,piece.id,hit.t);
      placing=null;$('#overlay').innerHTML='';message('');
      return edit(commands,keys);
    }
    const commands=placeCommands(piece,p);
    placing=null;$('#overlay').innerHTML='';message('');
    if(edit(commands,[commands.at(-1).id]) && piece.place==='braid')message('Drag the short ends to connect. Double-click the crossing to flip it.',3900);
  }catch(err){cancel();message(err.message);}
}
function setTool(name) {
  stopConnector();
  tool=name;placing=null;
  $('#overlay').innerHTML='';
  board.classList.toggle('erasing',tool==='erase');
  $('#tools [data-act=erase]').setAttribute('aria-pressed',String(tool==='erase'));
  $('#board').classList.toggle('inking',tool==='ink');
  $('#paletteHint').textContent=tool==='erase'?'Tap a piece or sweep over several. Lift to erase. Undo restores the whole stroke.':tool==='ink'?'Draw a strand, join compatible ends with a U, or outline a box. Pinch to zoom.':
    'Drag a strand to a port or another end. Pull over to cross. Set automatic turns and crossings in Canvas preferences.';
  $('#tools [data-act=ink]').setAttribute('aria-pressed',String(tool==='ink'));
  setVisible('#empty',doc().math.nodes.length===0&&tool!=='ink');
  for(const a of ['select','pan','ink','erase'])$(`[data-act=${a}]`).classList.toggle('active',a===tool);
  viewport();updateContext();
}
function arm(piece){
  setTool('select');placing=piece;board.focus({preventScroll:true});
  if(narrow())togglePalette(false);
  updateContext();viewport();
  $$('[data-place]').filter(b=>b.dataset.place===piece.place && b.dataset.id===piece.id && b.dataset.sign===piece.sign)
    .forEach(b=>b.closest('.tile').classList.add('chosen'));
}
function moveCommands(d,keys,dx,dy){
  return keys.filter(k=>M.node(d,k)).map(k=>{
    const b=d.geometry.nodes[k];return {type:'move',id:k,x:b.x+dx,y:b.y+dy};
  });
}
function cancel(){
  lastTap=null;
  stopConnector();
  if(gesture?.kind==='pan')view={...gesture.view};
  if(gesture){gesture=null;live?.release();}
  placing=null;$('#overlay').innerHTML='';message('');refresh();
}
function flip(k=selected[0]){
  if(M.node(doc(),k)?.kind==='braid')edit({type:'flip',id:k},[k]);
}
function resolveCross(i){
  const h=report.hits[i];
  if(h?.convertible){
    const difficult=report.badWires.has(h.a)||report.badWires.has(h.b)||
      report.hits.some(p=>p!==h&&p.a===h.a&&p.b===h.b);
    if(difficult)return StrandUI.crossingRepair(h);
    try{G.promote(doc(),h,1);}catch{return StrandUI.crossingRepair(h);}
  }
  if(!h?.convertible){
    if(h&&Strands.repair(doc(),[h.a,h.b]))return StrandUI.repair([h.a,h.b]);
    if(drawer!=='status')toggleDrawer('status');
    if(h){select([h.a,h.b]);fit([h.a,h.b]);}
    message('Pull the marked strand away from the crossing. Select the wire and choose Repair to check for a safe layout.',5600);return;
  }
  const held=s.revision;
  modal('Resolve intersection',`<p>This is a geometric intersection. Choose how the left incoming strand crosses the other.</p>
   <div class="crossings choice">${[1,-1].map(sign=>`<button type="button" class="tile" data-promote="${sign}">${V.braidIcon(sign)}Left ${sign===1?'over':'under'}</button>`).join('')}</div>
   <div class="actions">${btn('close','','Leave unresolved')}</div>`);
  $$('[data-promote]').forEach(b=>b.onclick=()=>{
    try{
      M.ensure(s.revision===held,'The board changed. Reopen the crossing.');
      const sign=Number(b.dataset.promote),cs=G.promote(doc(),h,sign);
      const chosen=cs.find(c=>c.type==='connect'&&c.to[0]===cs[1].id&&c.to[1]===(sign===1?0:1));
      const plan=Strands.over(doc(),[],chosen.id,{explicit:true});
      if(plan&&plan.keys.length===1){if(edit(plan.commands,plan.keys))dialog.close();}
      else{
        const candidate=M.apply(doc(),cs),next=G.inspect(candidate);
        M.ensure(!next.issues.some(x=>['reverse','collision','loop'].includes(x.code)),'Try Preview repair or move this crossing farther from nearby ports.');
        if(edit(cs,[cs[1].id]))dialog.close();
      }
    }
    catch(e){
      if(s.revision===held)return StrandUI.crossingRepair(h);
      $('#error').textContent=e.message;
    }
  });
}
'use strict';
const Lab=(()=>{
  // These experiments reuse the shipping command path and checker.
  const shorten=(s,n=22)=>{const xs=[...s];return xs.length<=n?s:xs.slice(0,n-1).join('')+'…'};
  const checked=(d,r)=>Rules.apply(d,[{type:'rewrite',id:r.id}]).document;
  const isSlide=r=>r.rule==='naturality'||r.rule==='block-naturality';
  function eligible(r,ids){
    if(r.rule==='cancel'||r.rule==='snake')return ids.length===1&&r.ids.includes(ids[0]);
    if(r.rule==='block-naturality')return ids.length===1&&r.box===ids[0];
    return r.rule==='naturality'&&ids.length===r.boxes.length&&r.boxes.every(a=>ids.includes(a.id));
  }
  // Project the hand onto its own strand. The crossing can move towards
  // the hand, and passing it need not mean hitting a tiny drop target.
  function slide(g,d,dx,dy,free){
    const old=g.flow;
    g.flow=null;
    if(free||!g.rules?.length)return false;
    const A=d.geometry.nodes[g.key];
    if(!A)return false;
    const matches=g.rules.filter(r=>{
      if(r.rule!=='naturality'||!r.boxes.some(b=>b.id===g.key))return false;
      const B=d.geometry.nodes[r.braid],travel=(r.direction==='down'?1:-1)*dy;
      const towards=(B.x-A.x)*dx>0;
      const angle=Math.abs(B.x-A.x)/Math.max(Math.abs(B.y-A.y),40);
      const lateral=Math.abs(dx);
      // Allow a straight pull, aiming for the crossing or tracing the exit
      // strand. A deliberate sideways move and Alt remain free positioning.
      const margin=old?.id===r.id?34:9;
      return (travel>0||old?.id===r.id&&travel>=-3)
        && lateral<=margin+travel*(towards?1+angle: .47)
        && lateral<=(towards?Math.abs(B.x-A.x)*2:0)+Math.max(66,A.width);
    });
    if(matches.length!==1)return false;
    const r=matches[0],dir=r.direction==='down'?1:-1;
    if(g.path?.id!==r.id){
      try{
        const doc=checked(d,r),render=Motion.slide(d,doc,r,selected);
        const [start,end]=render.crossing,dest=doc.geometry.nodes[g.key];
        const travel=dir*(dest.y-A.y);
        if(!(travel>0))return false;
        const cross=dir*(start-A.y)/Math.max(1,travel+dir*(start-end));
        const threshold=G.clamp(cross+(r.boxes.length===2?.14:.035),.3,.79);
        const distance=Math.max(28,Math.min(travel,dir*(start-A.y)/(threshold+.08)));
        g.path={id:r.id,doc,render,threshold,distance};
      }catch{return false;}
    }
    const {render,threshold,distance}=g.path,t=G.clamp(dir*dy/distance,0,1);
    const ready=t>=threshold;
    if(t>.21)g.traversing=true;
    const nudge=!g.traversing&&t<=.1&&t>0&&Math.hypot(dx,dy)<54&&
      !G.inspect(M.apply(d,g.commands)).issues.length;
    const frame=u=>render(u,{dx:t?dx*u/t:0,dy:t?dy*u/t:0});
    g.flow={id:r.id,render:frame,t,nudge};
    g.rewrite=ready?r:null;
    $('#overlay').innerHTML='';
    $('#drawing').innerHTML=frame(t);
    ProofUI.moving(ready?g.path.doc:d);
    const mark=r.id+(ready?'-ready':nudge?'-nudge':'-moving');
    if(g.lastShown!==mark){
      g.lastShown=mark;
      message(ready?'Release to '+r.label.toLowerCase()+' · Naturality':nudge?'Move a little or keep pulling through':
        'Keep pulling '+r.direction+' to pass through · '+(g.pointerType==='touch'||canvas.clientWidth<630?'Pull back to cancel':'Alt to move freely'),0);
      $('#message').classList.add('labReady');
      $('#message').classList.toggle('scrubbing',!ready);
    }
    return true;
  }
  function showDrag(g,d,free){
    const layer=$('#overlay');layer.innerHTML='';
    if(g.rewrite){
      const r=g.rewrite;
      if(g.sample?.id!==r.id){
        try{g.sample={id:r.id,doc:checked(d,r)};}
        catch{g.rewrite=null;g.sample=null;}
      }
      if(g.sample){
        if(g.lastShown!==r.id){
          paint(g.sample.doc,true);
          message('Preview · Release to '+r.label.toLowerCase()+(g.pointerType==='touch'||canvas.clientWidth<560?'':' · Alt for free drag'),0);
          $('#message').classList.add('labReady');
          g.lastShown=r.id;
        }
        return;
      }
    }
    if(g.lastShown||g.tip&&free){message('');$('#message').classList.remove('labReady');}
    g.lastShown=null;
    if(!free&&!report.issues.length&&g.commands?.length===1&&M.node(d,g.key)?.kind==='braid'){
      if(g.grip===undefined)g.grip=G.braidGrip(d,g.key);
      if(g.grip){
        const p=d.geometry.nodes[g.key],dx=g.commands[0].x-p.x,dy=g.commands[0].y-p.y;
        const step=g.grip.pull(dx,dy);
        if(step){
          const {fraction}=step;
          g.commands=[{type:'pull_braid',id:g.key,dx:dx*fraction,dy:dy*fraction}];
          paint(step.after,true);
          if(fraction<1){message('That is as far as these leads reach. Move the nearby box or end first.',2100);g.tip=true;}
        }else{g.commands=[];paint(d,true);}
      }else paint(M.apply(d,g.commands),true);
    }else paint(M.apply(d,g.commands),true);
    if(free||!g.rules?.length)return;
    const targets=new Set();
    for(const r of g.rules){
      const ids=r.rule==='naturality'?[r.braid]:r.ids.filter(i=>i!==g.key);
      for(const id of ids)if(M.node(d,id)?.kind==='braid')targets.add(id);
    }
    for(const id of targets){
      const b=d.geometry.nodes[id],rx=b.width*.36,ry=b.height*.32;
      layer.insertAdjacentHTML('beforeend',`<ellipse cx="${b.x}" cy="${b.y}" rx="${rx}" ry="${ry}" fill="#168775" fill-opacity=".08" stroke="#087d72" stroke-dasharray="5 5" stroke-width="1.7" vector-effect="non-scaling-stroke"/>`);
    }
    if(!g.tip&&targets.size){
      g.tip=true;
      message('Drag onto the dotted target to preview a checked move.',1800);
    }
  }
  let memo={};
  function selectedOffer(d,ids){
    if(playing||preview||connector||placing||gesture||theoremUI.draft||live?.proposal||live?.run||!ids.length||ids.length>5)return '';
    const nodes=ids.filter(id=>M.node(d,id));
    if(nodes.length!==ids.length||nodes.some(id=>M.boundary(M.node(d,id))))return '';
    const key=nodes.join(':');
    if(memo.d!==d||memo.key!==key){
      const list=Rules.find(d,nodes).filter(r=>r.component&&nodes.every(k=>r.ids.includes(k))||eligible(r,nodes)||
        (r.rule==='cancel'||r.rule==='yang-baxter')&&r.ids.length===nodes.length&&r.ids.every(id=>nodes.includes(id)));
      memo={d,key,list};
    }
    if(memo.list.length!==1)return '';
    const r=memo.list[0];
    return previewButton(r,isSlide(r)?'Preview slide':r.rule==='cancel'?'Cancel pair…':'Preview move');
  }
  function previewButton(r,text='Preview'){
    return `<button class="labPeek" type="button" data-act="labPreview" data-move="${esc(r.id)}" title="${esc('Preview · '+r.label)}">${icon('play',14)}${esc(text)}</button>`;
  }
  function previewMove(button){
    if(preview||playing||live?.proposal||live?.run||live?.pending||gesture||live&&!live.ready)return message('Finish the current review first.');
    const d=s.doc,revision=s.revision,id=button.dataset.move;
    try{
      const r=Rules.find(d).find(t=>t.id===id);
      M.ensure(r,'The available moves changed. Select the pieces again.');
      const after=checked(d,r);
      const side=(name,board,formula)=>`<figure><figcaption>${name}</figcaption>${theoryThumb(board)}<div>${esc(formula)}</div></figure>`;
      modal(r.label,`<div class="labCheck">
        <strong>${icon('check',16)} Checked move · ${esc(d.math.structure||r.rule==='snake'?StructureUI.summary(d):'free braided theory')}</strong>
        <div class="labPair">${side('Now',d,Rules.derive(d).expression)}${side('After',after,r.expression)}</div>
        <p>${esc(r.reason)}</p>
        ${isSlide(r)?'<p class="muted">You can also pull the selected boxes through the crossing, together or one at a time. Hold Alt to move freely.</p>':''}
      </div>`,()=>{
        M.ensure(s.revision===revision&&s.doc===d&&!playing&&!preview&&(!live||live.ready)&&!live?.run&&!live?.pending&&!live?.proposal&&!gesture,'The drawing or review changed. Close and preview again.');
        return applyMove(id);
      },'Apply move');
    }catch(e){message(e.message);}
  }
  function noMove(d,graph){
    const empty='<p>No checked move found. This does not imply inequality.</p>';
    const braids=d.math.nodes.filter(n=>n.kind==='braid');
    if(graph.status!=='derived')return '<p>Check the drawing before looking for a move.</p>'+btn('status','issue','Inspect drawing','','outline');
    if(braids.length!==2||braids[0].sign!==braids[1].sign)return empty;
    const together=(a,b)=>[0,1].every(i=>d.math.wires.some(w=>M.same(w.from,[a.id,i])&&M.same(w.to,[b.id,i])));
    if(!together(...braids)&&!together(...braids.slice().reverse()))return empty;
    const sign=braids[0].sign===1?'positive':'negative';
    return `<div class="labReason"><b>These crossings have the same sign.</b><p>Both are ${sign}. Inverse cancellation needs opposite signs on this pair of strands. Flipping one would change the diagram.</p></div>`+empty;
  }
  // One computation for the predicted color and actual type command.
  function binding(d,from,to,oldWire){
    for(const [side,p,other] of [['from',from,to],['to',to,from]]){
      const n=M.node(d,p[0]);
      if(n?.kind!=='braid'||M.node(d,other[0])?.kind==='braid')continue;
      const i=side==='from'?1-p[1]:p[1],opposite=side==='from'?'to':'from';
      const bound=d.math.wires.some(w=>w.id!==oldWire?.id&&
        (M.same(w.to,[n.id,i])&&!d.geometry.nodes[w.from[0]].tip||M.same(w.from,[n.id,1-i])&&!d.geometry.nodes[w.to[0]].tip));
      if(bound)continue;
      const types=[...n.types],k=M.portType(d,opposite,other);
      if(types[i]===k)continue;
      types[i]=k;
      return {command:{type:'types',id:n.id,types},object:k};
    }
    return null;
  }
  function feedback(d,fixed,target,oldWire){
    const from=fixed.side==='from'?fixed.p:target.p,to=fixed.side==='to'?fixed.p:target.p;
    return binding(d,from,to,oldWire);
  }
  function portHint(d,fixed,target,dest,bound,mismatch){
    if(!bound&&!mismatch)return '';
    const text=bound?'Strand takes '+shorten(M.label(d,bound.object),13):
      'Type mismatch · '+shorten(M.label(d,M.portType(d,fixed.side,fixed.p)),8)+' ≠ '+shorten(M.label(d,target.type),8);
    const width=Math.min(canvas.clientWidth-14,Math.max(132,Math.ceil([...text].length*7.6+24)));
    const x=G.clamp(view.x+dest.x*view.z+14,7,canvas.clientWidth-width-7);
    let y=view.y+dest.y*view.z-38;
    if(y<60)y=view.y+dest.y*view.z+15;
    const color=bound?'#056a5c':'#8c4713';
    return `<g transform="translate(${(x-view.x)/view.z} ${(y-view.y)/view.z}) scale(${1/view.z})"><rect width="${width}" height="26" rx="7" fill="${bound?'#e4f7f2':'#fff4df'}" stroke="${bound?'#71bcae':'#d8955d'}"/><text x="10" y="17" fill="${color}" font-size="12">${esc(text)}</text></g>`;
  }
  function saveLive(){
    if(dialog.open)dialog.close();
    if(preview&&!playing&&live?.mode!=='proposal')return message('Leave this preview before saving the live drawing.');
    if(preview&&!playing){
      const original=s.doc,rev=s.revision;
      modal('Save the live drawing?',`<div class="labCheck">
        <div class="labCaution">You’re viewing an unapplied proposal.</div>
        <div class="labPair"><figure><figcaption>Live · will save</figcaption>${theoryThumb(original)}</figure>
        <figure><figcaption>Preview only</figcaption>${theoryThumb(preview)}</figure></div>
        <p>Save keeps the current live drawing. To keep the proposed change, review it on the canvas, choose <b>Apply</b>, then save.</p>
        </div>`,()=>{
          M.ensure(s.doc===original&&s.revision===rev&&live?.ready&&live?.mode==='proposal'&&!live.pending,'The drawing changed. Close this dialog and check the current drawing.');
          download(JSON.stringify(original,null,2),original.title+'.weave.json');
          message('Prepared the live drawing. The proposal is still pending.');
        },'Save live drawing');
      return;
    }
    if(gesture||live?.pending||live?.run)return message('Finish this edit or stop playback before saving.');
    if(playing){
      if(playing.running)return message('Pause the replay to save a frame.');
      download(JSON.stringify(doc(),null,2),doc().title+' - step '+playing.index+'.weave.json');
      return;
    }
    download(JSON.stringify(s.doc,null,2),s.doc.title+'.weave.json');if(typeof Portable!=='undefined')Portable.exported(s.doc);
  }
  function sideCaption(d,side){
    try{
      const result=Rules.sound(Theory.drawSide(d,side));
      if(result.status!=='derived'||!result.expression)return '';
      const full=result.expression;
      return '<div class="labCaption" title="'+esc(full)+'">'+esc(full)+'</div>';
    }catch{return '';}
  }
  // Track only live, observed event origins. Never guess who made a saved step.
  const seen=new WeakMap();
  let past=[],future=[];
  function observe(packet,client){
    if(packet.type==='state'){past=[];future=[];return;}
    if(packet.type!=='change')return;
    const event=s.events.at(-1);
    if(!event||event.revision!==s.revision)return;
    if(event.actor==='human'&&packet.client)seen.set(event,packet.client===client?'This tab':'Other tab');
    if(event.action==='undo')future.push(past.pop());
    else if(event.action==='redo')past.push(future.pop());
    else {past.push(event);future.length=0;}
    if(past.length>s.past.length)past.splice(0,past.length-s.past.length);
    if(future.length>s.future.length)future.splice(0,future.length-s.future.length);
  }
  function eventOrigin(e){return seen.get(e)||(e.actor==='ai'?'AI':e.actor);}
  function eventLabel(e){
    if(e.label!=='Move selection')return e.label;
    const moved=e.after.math.nodes.filter(n=>n.kind==='box'&&e.before.geometry.nodes[n.id]&&
      !M.same(e.before.geometry.nodes[n.id],e.after.geometry.nodes[n.id]));
    return moved.length===1?'Move '+shorten(M.label(e.after,moved[0].generator),24):e.label;
  }
  function historyChange(action){
    const current=()=>action==='undo'?past.at(-1):future.at(-1);
    const entry=current();
    const submit=()=>act({type:action},[]);
    if(!live||!entry||seen.get(entry)!=='Other tab'||preview||playing)return submit();
    if(!live.ready||live.pending||live.run||gesture)return message('Finish the current edit before changing shared history.');
    const d=s.doc,revision=s.revision,word=action==='undo'?'Undo':'Redo';
    const target=action==='undo'?entry.before:entry.after;
    modal(word+' the other tab’s edit?',`<div class="labCheck">
      <div class="labCaution"><b>${esc(eventLabel(entry))}</b> · Other tab · Step ${entry.revision}</div>
      <p>${word} changes the shared drawing in every window. This step came from another tab.</p>
      <div class="labPair"><figure><figcaption>Now</figcaption>${theoryThumb(d)}</figure>
      <figure><figcaption>After ${word.toLowerCase()}</figcaption>${theoryThumb(target)}</figure></div>
    </div>`,()=>{
      M.ensure(s.doc===d&&s.revision===revision&&entry===current()&&live.ready&&!live.pending&&!live.run&&!preview&&!playing&&!gesture,'The shared drawing changed. Close and check the latest step.');
      return submit();
    },word+' for everyone');
  }
  function details(){
    const choices=preview||playing||live?.proposal||live?.run?[]:Rules.find(s.doc);
    const offer=choices.length===1?previewButton(choices[0],'Preview this move'):'';
    modal('Explore Weave 3.0',`<div class="labAbout">
      <p>Choose a sample, or open your own JSON drawing.</p>
      <ol><li><strong>See a slide before you commit.</strong> In Naturality, choose <b>Moves</b> and <b>Preview</b>. Or pull <em>f</em> down through the crossing by itself. Select both (Shift-click <em>g</em>) to move them together. Hold Alt to move freely.</li>
      <li><strong>Draw a new diagram.</strong> Press D for the pen. Draw a line or U-turn. Outline a box to pick a morphism. V returns to selection.</li>
      <li><strong>Experiment with duals and twists.</strong> Open Theory → Structures. Try Ribbon compatibility, preview a move, then press K to inspect its certificate.</li>
      <li><strong>Build a braid.</strong> Choose a new drawing. Place <em>f</em> and a braid. Drag from the output of <em>f</em> to the upper-left port of the braid. Look for the predicted type.</li>
      <li><strong>Capture an equation.</strong> Open <b>Theory</b> and start the projector workshop. The two sides stay together while you capture them.</li></ol>
      <p>Use Save to keep a copy. Pin a diagram with R, make changes, then press R to compare.</p>
      <div class="actions">${btn('close','','Back to canvas','',offer?'outline':'primary')}${offer}</div></div>`);
  }
  return {eligible,slide,showDrag,selectedOffer,previewButton,previewMove,noMove,binding,feedback,portHint,saveLive,sideCaption,details,observe,eventOrigin,eventLabel,historyChange};
})();

const actions={
  labAbout:Lab.details,labPreview:Lab.previewMove,
  shareImages:CanvasImage.toggle,inspectPlan:inspectProposal,moves:()=>toggleDrawer('moves'),rewrite:b=>applyMove(b.dataset.rule),preview:()=>live?.togglePreview(),stop:()=>{Motion.stop();live?.request('stop');},
  accept:()=>live?.acceptProposal(),acceptAssumption:()=>live?.acceptProposal(true),
  reject:()=>live?.request('decision',{id:live.proposal?.id,accept:false}),
  close:()=>dialog.close(),palette:()=>togglePalette(),help:guide,
  object:()=>symbolDialog(),generator:()=>generatorDialog(),editSymbol:b=>symbolDialog(b.dataset.id),
  editSelected:()=>symbolDialog(M.node(doc(),selected[0]).generator),braidTypes,
  boundary:b=>{dialog.close();arm({place:b.dataset.side,id:b.dataset.id});},
  color:b=>$('#color').value=b.dataset.color,
  new:()=>{dialog.close();loadDocument(Theory.blankLike(doc()));},
  example:b=>{dialog.close();resetTheory();loadDocument(b.dataset.id==='block'?Examples.block():M.sample(b.dataset.id));},
  open:()=>{dialog.close();$('#file').click();},
  rename:()=>modal('Rename diagram',labelField(doc().title,'Title'),fd=>edit({type:'title',title:fd.get('name').trim()})),
  save:Lab.saveLive,
  select:()=>setTool('select'),erase:Eraser.toggle,pan:()=>setTool('pan'),cancel,
  undo:()=>Lab.historyChange('undo'),redo:()=>Lab.historyChange('redo'),
  in:()=>zoom(1.2),out:()=>zoom(1/1.2),scale:()=>zoom(1/view.z),fit:()=>fit(),
  duplicate:()=>{if(copySelection())paste();},delete:()=>{if(selected.length)edit({type:'remove',ids:selected},[]);},
  smooth:()=>edit({type:'reshape',id:selected[0],bends:[]}),flip:()=>flip(),
  proof:ProofUI.inspect,closeDrawer:()=>toggleDrawer(''),status:()=>toggleDrawer('status'),
  issue:b=>{const item=report.issues[+b.dataset.index];if(item){select(item.ids);if(narrow())toggleDrawer('');fit(item.ids);}},
  order:()=>actions.orderPreview()
};
function parsePort(el){
  const [side,k,i]=el.dataset.port.split(':');return {side,p:[k,+i]};
}
function snap(d,q,fixed,oldWire){
  let best=null,min=25/view.z;
  for(const n of d.math.nodes)for(const a of M.ports(d,n)){
    if(a.side===fixed.side)continue;
    if(!M.tip(d,a.side,a.p)&&d.math.wires.some(w=>w.id!==oldWire?.id && M.same(w[a.side],a.p)))continue;
    const p=G.port(d,a.side,a.p),dist=G.dist(p,q);
    if(dist<min){min=dist;best={...a,pos:p};}
  }
  return best;
}
function connectionCommands(g,q){
  const d=s.doc,{fixed,oldWire}=g,target=snap(d,q,fixed,oldWire),cs=[];
  if(oldWire && target && M.same(target.p,oldWire[target.side]))return [];
  if(oldWire)cs.push({type:'remove',ids:[oldWire.id]});
  const type=M.portType(d,fixed.side,fixed.p);
  let peer;
  if(!target){
    const occupied=d.math.nodes.some(n=>M.ports(d,n).some(a=>a.side!==fixed.side && G.dist(G.port(d,a.side,a.p),q)<19/view.z));
    if(occupied){message('This port already has a wire. Drag its endpoint to reconnect it.');return [];}
    const k=M.id();
    cs.push({type:'add',id:k,kind:fixed.side==='to'?'input':'output',object:type,x:q.x,y:q.y});
    peer=[k,0];
  }else peer=target.p;
  const from=fixed.side==='from'?fixed.p:peer,to=fixed.side==='to'?fixed.p:peer;
  const binding=target&&Lab.binding(d,from,to,oldWire);
  if(binding)cs.push(binding.command);
  cs.push({type:'connect',id:oldWire?.id||M.id('w'),from,to,bends:oldWire?d.geometry.wires[oldWire.id].bends:[]});
  return cs;
}
function marquee(g,q) {
  const a=g.p,r={left:Math.min(a.x,q.x),right:Math.max(q.x,a.x),top:Math.min(a.y,q.y),bottom:Math.max(q.y,a.y)};
  const d=s.doc,keys=d.math.nodes.filter(n=>G.inside(r,d.geometry.nodes[n.id])).map(n=>n.id);
  for(const w of d.math.wires)if(G.points(d,w).every(p=>G.inside(r,p)))keys.push(w.id);
  selected=[...new Set([...(g.shift?g.prior:[]),...keys])];
  $('#overlay').innerHTML=`<rect x="${r.left}" y="${r.top}" width="${r.right-r.left}" height="${r.bottom-r.top}" stroke="#4676e6" fill="#466fee" fill-opacity=".07" rx="4" stroke-width="${1.3/view.z}"/>`;
  paint(d,true);
}
let lastTap=null;
function startGesture(e) {
  // A double tap is two consecutive unmodified clicks on the same piece.
  // A Shift-selection, drag, command or peer edit breaks that sequence.
  if(lastTap&&(lastTap.revision!==s.revision||lastTap.device!==e.pointerType||
    e.button!==0||e.shiftKey||e.ctrlKey||e.metaKey||e.altKey||additive||
    e.target.closest('[data-key]')?.dataset.key!==lastTap.k))lastTap=null;
  if(gesture||e.button>1&&!Eraser.hardware(e)||dialog.open)return;
  if(live && (!live.ready || live.pending))return;
  const tile=e.target.closest('[data-place]'),onBoard=board.contains(e.target);
  if(!tile && !onBoard)return;
  if($('#message .undoApplied'))message('');
  if(preview && !(space || tool==='pan' || e.button===1)){message(playing?'Exit playback to edit':'Choose Show live to edit');return;}
  // Stopping an animation replaces the SVG. Resolve this press against the
  // new frame so a removed port can never start a stale gesture.
  let target=e.target;
  if(Motion.active && !playing){
    Motion.stop();
    if(onBoard)target=document.elementFromPoint(e.clientX,e.clientY)||board;
  }
  if(tile && narrow())togglePalette(false);
  const erasing=onBoard&&(tool==='erase'||Eraser.hardware(e));
  if(onBoard&&!erasing&&target.closest('[data-fix-wire]')){
    e.preventDefault();return StrandUI.wireHelp(target.closest('[data-fix-wire]').dataset.fixWire);
  }
  if(onBoard&&!erasing && target.closest('[data-hit]'))return resolveCross(+target.closest('[data-hit]').dataset.hit);
  e.preventDefault();
  board.focus({preventScroll:true});
  const g={pointer:e.pointerId,pointerType:e.pointerType,start:performance.now(),screen:local(e),p:pointer(e),view:{...view},prior:[...selected],shift:e.shiftKey||e.ctrlKey||e.metaKey||additive,moved:false};
  const el=target.closest('[data-key]'),port=target.closest('[data-port]');
  const d=doc(),k=el?.dataset.key||port?.dataset.owner;
  if(tile){stopConnector();g.kind='place';g.piece={...tile.dataset};}
  else if(space||e.button===1)g.kind='pan';
  else if(erasing){stopConnector();Eraser.begin(g,e,d);}
  else if(tool==='pan'||tool==='ink'&&e.pointerType==='touch'&&!Pen.fingerDraws())g.kind='pan';
  else if(tool==='ink'){
    if(!Pen.active(d)){actions.object();return;}
    Pen.begin(g,d,k);
  }
  else if(placing){place(placing,g.p,e.altKey);return;}
  else if(connector){
    const start=connector;stopConnector();
    if(start.revision!==s.revision){message('Select the source port again.');return;}
    if(port && parsePort(port).side===start.side){
      if(M.same(parsePort(port).p,start.p)){cancel();return;}
      if(port.matches('.free,.magnetic'))beginConnector(parsePort(port));else cancel();
      return;
    }
    if(k&&!port&&!snap(d,g.p,start)&&!Strands.portTail(d,start,g.p,view.z,null)){cancel();select([k]);return;}
    g.kind='connect';g.fixed=start;g.finishTap=true;g.key=start.p[0];
  }
  else if(port && !(M.boundary(M.node(d,k)) && !port.classList.contains('free')) && !g.shift&&
    !(!e.altKey&&M.node(d,k)?.kind==='box'&&M.signature(d,M.node(d,k)).bend&&!port.classList.contains('free'))){
    const fixed=parsePort(port),old=M.tip(d,fixed.side,fixed.p)?null:d.math.wires.find(w=>M.same(w[fixed.side],fixed.p));
    g.kind='connect';g.oldWire=old;g.key=k;
    const opposite=fixed.side==='to'?'from':'to';
    g.fixed=old?{side:opposite,p:old[opposite]}:fixed;
  }else if(k){
    g.key=k;
    if(g.shift)selected=selected.includes(k)?selected.filter(a=>a!==k):[...selected,k];
    else if(!selected.includes(k))selected=[k];
    const w=M.wire(d,k);
    if(w){
      if(!g.shift)selected=[k];
      g.kind='bend';g.ps=G.points(d,w);g.t=G.nearest(g.ps,g.p).t;
    }else {
      g.kind='move';
      const ids=selected.filter(k=>M.node(d,k));
      g.rules=Rules.find(d,ids).filter(r=>Lab.eligible(r,ids));
    }
    paint(d,true);
  }else{g.kind='marquee';if(!g.shift)selected=[];}
  gesture=g;setVisible('#context',false);viewport();
  try{board.setPointerCapture(e.pointerId);}catch{}
  if(!['pan','marquee'].includes(g.kind))live?.lock();
}
function trackGesture(e){
  const g=gesture,q=pointer(e),p=local(e),d=s.doc;
  hoverPoint=q;
  if(!g){
    if(tool==='erase'&&board.contains(e.target)&&!preview&&!space)Eraser.cursor(q,e.pointerType);
    else if(connector && board.contains(e.target))showConnector(connector,q);
    else if(placing)placementGhost(placing,q,e.altKey);
    else if(board.contains(e.target)){
      const k=e.target.closest('[data-key]')?.dataset.key||e.target.closest('[data-owner]')?.dataset.owner;
      $$('.port.quiet').forEach(el=>el.classList.toggle('show',el.dataset.owner===k));
    }
    return;
  }
  if(g.pointer!==e.pointerId)return;
  if(!g.moved && G.dist(p,g.screen)<3)return;
  g.moved=true;lastTap=null;
  const dx=q.x-g.p.x,dy=q.y-g.p.y;
  if(['move','bend','connect'].includes(g.kind)){
    const prior=g.dock;
    if(StrandUI.track(g,d,q,e.altKey)){g.rewrite=null;return;}
    if(prior){$('#overlay').innerHTML='';paint(d,true);}
  }
  switch(g.kind){
    case 'erase':Eraser.track(g,e,q);break;
    case 'ink':Pen.track(g,e,q);break;
    case 'place':placementGhost(g.piece,q,e.altKey);break;
    case 'pan':view.fit=false;view.x=g.view.x+p.x-g.screen.x;view.y=g.view.y+p.y-g.screen.y;viewport();break;
    case 'marquee':marquee(g,q);break;
    case 'move':
      g.commands=moveCommands(d,selected,dx,dy);
      if(!e.altKey&&StrandUI.settings.turns)g.commands=Strands.carry(d,g.commands);
      if(Lab.slide(g,d,dx,dy,e.altKey))break;
      g.rewrite=e.altKey?null:dropTarget(g,d,dx,dy);
      Lab.showDrag(g,d,e.altKey);
      break;
    case 'bend':
      g.commands=[{type:'reshape',id:g.key,bends:G.pull(g.ps,g.t,dx,dy,e.altKey?.25:undefined)}];
      paint(M.apply(d,g.commands),true);break;
    case 'connect':{
      showConnector(g.fixed,q,g.oldWire);
      break;
    }
  }
}
function placementGhost(piece,p,free=false){
  try{
    const magnetic=free?null:StrandUI.tile(piece,p);
    if(magnetic){
      $('#overlay').innerHTML=StrandUI.halo(magnetic);return;
    }
    const hit=free?null:spliceCandidate(piece,p);
    const cs=placeCommands(piece,hit?.p||p),d=M.clone(doc());
    d.math.nodes=[];d.math.wires=[];d.math.inputs=[];d.math.outputs=[];
    d.geometry.nodes={};d.geometry.wires={};
    const target=M.finish(M.apply(d,cs));
    const hint=hit?`<g transform="translate(${hit.p.x} ${hit.p.y-48}) scale(${1/view.z})"><rect x="-86" y="-23" width="172" height="23" fill="#255bc1" rx="7"/><text x="0" y="-7" fill="white" font-size="12" text-anchor="middle">Insert on wire · Alt to skip</text></g>`:'';
    $('#overlay').innerHTML=`<g opacity="${hit?.94:.62}">${V.draw(target)}</g>`+hint;
  }catch{$('#overlay').innerHTML='';}
}
function endGesture(e){
  const g=gesture;
  if(!g||g.pointer!==e.pointerId)return;
  trackGesture(e);
  const ms=duration(),q=pointer(e),pos=local(e);
  gesture=null;$('#overlay').innerHTML='';
  const inBoard=pos.x>=0 && pos.x<=canvas.clientWidth && pos.y>=0 && pos.y<=canvas.clientHeight;
  let edited=false;
  if(g.kind==='erase'){
    if(inBoard)edited=Eraser.finish(g,ms);
  }else if(g.kind==='ink'){
    if(inBoard)edited=Pen.finish(g,ms,e.altKey);
  }else if(g.kind==='place'){
    if(g.moved && inBoard)place(g.piece,q,e.altKey);
    else if(!g.moved)arm(g.piece);
  }else if(g.moved&&g.dock&&inBoard){
    edited=StrandUI.commit(g.dock,ms);
  }else if(g.kind==='connect'){
    if((g.moved||g.finishTap) && inBoard){
      const cs=connectionCommands(g,q);
      if(cs.length)edited=edit(cs,[cs.at(-1).id],ms);
    }else if(!g.moved&&!g.oldWire)beginConnector(g.fixed);
    else selected=[g.key];
  }else if(g.moved && g.flow){
    message('');
    if(g.rewrite&&inBoard){
      edited=edit({type:'rewrite',id:g.flow.id},selected,ms,g.flow);
    }else if(g.flow.nudge&&inBoard){
      edited=edit(g.commands,selected,ms);
    }else{
      paint();updateContext();viewport();
      Motion.settle(g.flow,0,$('#drawing'),()=>paint());edited=true;
    }
  }else if(g.moved && g.rewrite){
    message('');edited=applyMove(g.rewrite.id);
  }else if(g.moved && g.commands?.length){
    const auto=StrandUI.automatic(g,e.altKey);
    edited=auto?StrandUI.commit(auto,ms):edit(g.commands,selected,ms);
  }else if(!g.moved && g.key && !g.shift){
    selected=[g.key];
    if(lastTap?.k===g.key && performance.now()-lastTap.time<360) {
      if(M.node(doc(),g.key)?.kind==='braid')flip(g.key);
      else if(M.node(doc(),g.key)?.kind==='box')actions.editSelected();
      lastTap=null;
    }else lastTap={k:g.key,revision:s.revision,device:g.pointerType,time:performance.now()};
  }
  if(!edited){paint();updateContext();viewport();if(drawer==='theory'||drawer==='learn')renderDrawer();}
  live?.release();live?.selection(selected);
}
function showChange(event,shown=false){
  if(!event||preview||gesture)return;
  axiomNotice(event);
  if(shown?.id&&shown.id===event.rewrite&&event.kind==='verified'){
    Motion.settle(shown,1,$('#drawing'),()=>{paint();positionMatchPins();});
    return;
  }
  if(shown||!event.rewrite && !event.axiom && event.actor==='human')return;
  if(event.rewrite?.startsWith('block:') || event.axiom)frameChange(event);
  const ms=event.animation?.duration ?? (event.rewrite?1100:event.axiom?670:440);
  Motion.animate(event,$('#drawing'),()=>{paint();positionMatchPins();},ms);
  positionMatchPins();
}
function applyMove(id,adviceId){
  const ok=act({type:'edit',commands:[{type:'rewrite',id}],duration:1100},[],adviceId);
  if(ok && narrow())toggleDrawer('');
  return ok;
}
function dropTarget(g,d,dx,dy){
  const positions=d.geometry.nodes;
  for(const r of g.rules||[]){
    if(r.rule==='cancel'||r.rule==='snake'){
      const a=positions[g.key],b=positions[r.ids.find(k=>k!==g.key)];
      if(a&&b&&Math.hypot(a.x+dx-b.x,a.y+dy-b.y)<Math.min(b.width,b.height)*.47)return r;
    }else if(r.rule==='block-naturality'){
      const a=positions[g.key];
      if(r.ids.slice(1).some(id=>{
        const cross=positions[id];
        return Math.abs(a.x+dx-cross.x)<cross.width*.58&&Math.abs(a.y+dy-cross.y)<cross.height*.43;
      }))return r;
    }
  }
  return null;
}
function keyboard(e){
  lastTap=null;
  if(dialog.open)return;
  const key=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
  if(playing&&key==='escape'){e.preventDefault();exitReplay();return;}
  if(e.target.matches('input,textarea,select,[contenteditable]'))return;
  if(playing){
    if(mod&&key==='s'){e.preventDefault();actions.save();return;}
    if(key===' '&&e.target.closest('button'))return;
    if(key===' '){e.preventDefault();actions.playPause();}
    if(key==='arrowleft')actions.back();
    if(key==='arrowright')actions.forward();
    return;
  }
  if(key==='escape' && Motion.active){Motion.stop();if(!live?.run)return;}
  if(key==='escape'){if(live?.run){actions.stop();return;}if(live?.mode==='proposal'){actions.preview();return;}if(gesture||placing||connector)cancel();else if(tool==='ink'||tool==='erase')setTool('select');else if(additive){additive=false;updateContext();}else if(drawer)toggleDrawer('');else select([]);return;}
  if(gesture)return;
  if(!mod && !e.altKey && (key==='['||key===']'||key==='{'||key==='}')){
    e.preventDefault();cycleSelection(key==='['||key==='{'?-1:1,e.shiftKey);return;
  }
  if(!mod && key==='enter' && !e.target.closest('button')){
    e.preventDefault();if(placing)place(placing,world(center()));else if(selected.length)selectionActions();else openQuick();return;
  }
  if(key===' ' && e.target.closest('button'))return;
  if(key===' '){e.preventDefault();space=true;viewport();return;}
  const shortcuts=mod?{
    k:actions.quick,z:e.shiftKey?actions.redo:actions.undo,y:actions.redo,s:actions.save,o:actions.open,
    a:()=>select(allKeys(doc())),c:()=>{if(copySelection())message('Selection copied',1100);},v:paste,d:actions.duplicate
  }:{
    delete:actions.delete,backspace:actions.delete,x:actions.flip,f:actions.fit,p:actions.palette,h:()=>toggleDrawer('history'),
    '/':actions.quick,'?':guide,k:actions.proof,b:actions.sketchbook,e:e.shiftKey?actions.erase:actions.equations,r:actions.reference,t:actions.theory,m:actions.moves,d:actions.ink,v:actions.select,'+':actions.in,'=':actions.in,'-':actions.out,'0':actions.fit
  };
  if(Object.hasOwn(shortcuts,key)){e.preventDefault();shortcuts[key]();return;}
  const dir={arrowright:[1,0],arrowleft:[-1,0],arrowup:[0,-1],arrowdown:[0,1]}[key];
  if(dir&&selected.length){
    e.preventDefault();const step=e.shiftKey?10:1;
    const cs=moveCommands(doc(),selected,dir[0]*step,dir[1]*step);if(cs.length)edit(cs);
  }
}
// Two touches replace a tentative single-pointer gesture without committing it.
function bindTouchViewport(){
  const touches=new Map();
  let pinch=null;
  const midpoint=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
  function consume(e){e.stopImmediatePropagation();if(e.cancelable)e.preventDefault();}
  document.addEventListener('pointerdown',e=>{
    if(e.pointerType==='pen'&&board.contains(e.target)){
      if(gesture?.pointerType==='touch')cancel();
      touches.clear();pinch=null;
    }
    if(e.pointerType!=='touch'||!board.contains(e.target)||dialog.open)return;
    if(gesture?.pointerType==='pen'){consume(e);return;}
    touches.set(e.pointerId,local(e));
    if(touches.size<2)return;
    consume(e);
    if(gesture||placing||connector)cancel();
    const [a,b]=touches.values();
    pinch={anchor:world(midpoint(a,b)),zoom:view.z,span:Math.max(2,G.dist(a,b))};
    try{board.setPointerCapture(e.pointerId);}catch{}
  },true);
  document.addEventListener('pointermove',e=>{
    if(!touches.has(e.pointerId))return;
    touches.set(e.pointerId,local(e));
    if(!pinch)return;
    consume(e);
    const [a,b]=touches.values(),at=midpoint(a,b);
    const z=G.clamp(pinch.zoom*G.dist(a,b)/pinch.span,.1,5);
    view={x:at.x-pinch.anchor.x*z,y:at.y-pinch.anchor.y*z,z};viewport();
  },true);
  for(const type of ['pointerup','pointercancel'])document.addEventListener(type,e=>{
    if(!touches.delete(e.pointerId)||!pinch)return;
    consume(e);
    if(touches.size<2){pinch=null;touches.clear();live?.flush();}
  },true);
  window.addEventListener('blur',()=>{touches.clear();pinch=null;});
}
// Some mobile browsers omit the compatibility click on a toolbar tap
// immediately after dragging the board. Own the complete single-touch
// gesture for these fixed buttons. Keyboard, mouse and pen use native clicks.
function bindHistoryTaps(){
  let held=null;
  const clear=()=>{held=null;};
  const within=p=>held&&p.identifier===held.id&&Math.hypot(p.clientX-held.x,p.clientY-held.y)<12;
  document.addEventListener('touchstart',e=>{if(e.touches.length>1)clear();},{capture:true,passive:true});
  for(const button of $$('#tools [data-act=undo],#tools [data-act=redo]')){
    button.addEventListener('touchstart',e=>{
      if(!e.cancelable)return;
      e.preventDefault();
      clear();
      if(e.touches.length!==1||button.disabled||gesture||dialog.open)return;
      const p=e.touches[0];
      held={button,id:p.identifier,x:p.clientX,y:p.clientY,revision:s.revision,time:e.timeStamp};
    },{passive:false});
    button.addEventListener('touchmove',e=>{if(!within(e.changedTouches[0]))clear();},{passive:true});
    button.addEventListener('touchcancel',clear,{passive:true});
    button.addEventListener('touchend',e=>{
      const p=e.changedTouches[0],tap=held;
      const ok=within(p)&&tap.button===button&&!e.touches.length&&e.timeStamp-tap.time<650;
      clear();
      if(!ok||gesture||button.disabled||dialog.open||tap.revision!==s.revision)return;
      if(button.contains(document.elementFromPoint(p.clientX,p.clientY)))button.click();
    },{passive:true});
  }
  window.addEventListener('blur',clear);
}
function setup(){
  StrandUI.bind();StructureUI.bind();Pen.bind();bindTouchViewport();bindHistoryTaps();AdviceUI.bind();wireTheory();wirePlayback();wireStudio();wireLessons();wireTimeline();wireComparison();Sketchbook.bind();
  $$('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon));
  if(narrow())togglePalette(false);
  for(const width of [750,900])matchMedia('(max-width:'+width+'px)').addEventListener('change',()=>{
    if(narrow()||smallPanels()&&drawer)togglePalette(false);
  });
  $('#document').onclick=fileMenu;$('#save').onclick=actions.save;
  $('#history').onclick=()=>toggleDrawer('history');$('#ai').onclick=()=>toggleDrawer('ai');
  $('#file').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    try{const data=JSON.parse(await file.text());
      if(data.format==='weave-recording/1')startReplay(Recording.unpack(data),0,false);
      else if([Kernel.version,Kernel.separation,Kernel.model].includes(data.format))ProofUI.audit(data);
      else if(data.format===Advice.format)AdviceUI.inspect(data);
      else if(data.format===Theory.libraryFormat)libraryDialog(data);
      else {M.validate(data);resetTheory();loadDocument(data);}
    }
    catch(err){message('Open failed · '+err.message,5000);}
  };
  dialog.addEventListener('click',e=>{if(e.target===dialog && !G.inside(dialog.getBoundingClientRect(),{x:e.clientX,y:e.clientY}))dialog.close();});
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(b?.dataset.act)actions[b.dataset.act]?.(b);
    else if(b?.dataset.place && e.detail===0)arm({...b.dataset});
  });
  document.addEventListener('pointerdown',startGesture);
  document.addEventListener('pointermove',trackGesture);
  document.addEventListener('pointerup',endGesture);
  document.addEventListener('pointercancel',e=>{if(gesture?.pointer===e.pointerId)cancel();});
  window.addEventListener('blur',()=>{space=false;if(gesture)cancel();viewport();});
  document.addEventListener('keydown',keyboard);
  document.addEventListener('keyup',e=>{if(e.key===' '){space=false;viewport();}});
  board.addEventListener('wheel',e=>{
    e.preventDefault();if(gesture)return;
    const dy=e.deltaY*(e.deltaMode===1?16:1);
    zoom(Math.exp(-G.clamp(dy,-220,220)*(e.ctrlKey?.006:.0017)),local(e));
  },{passive:false});
  board.addEventListener('pointerleave',()=>{if(!gesture)$('#overlay').innerHTML='';});
  new ResizeObserver(()=>{
    const c=center();view.x+=c.x-viewportCenter.x;view.y+=c.y-viewportCenter.y;viewportCenter=c;viewport();
    if(!gesture&&(sheetFit||view.fit&&!Motion.active)){
      sheetFit=false;
      if(Motion.active)sizeTo(G.bounds(doc()));else fit();
    }
  }).observe(canvas);
  if(standalone){restoreLocal();refresh();fit();}
  else {
    live=new LiveSession();
    refresh();fit();live.start();
    document.addEventListener('change',e=>{if(e.target.id==='access')live.request('access',{access:e.target.value});});
    document.addEventListener('pointermove',e=>{if(board.contains(e.target)&&!gesture)live.selection(selected,false);});
    document.addEventListener('pointerup',e=>{live.flush();if(board.contains(e.target)&&drawer==='ai')renderDrawer();});
  }
}
setup();
