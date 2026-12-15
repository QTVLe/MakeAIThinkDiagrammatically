'use strict';
// Interaction-only data stays in this tab. All accepted changes go through edit.
let connector=null,additive=false,sheetFit=false;
const smallPanels=()=>matchMedia('(max-width:900px)').matches;
const workingTitle=(d,n)=>n.kind==='box'?M.label(d,n.generator):n.kind==='braid'?(n.sign===1?'β':'β⁻¹'):M.label(d,n.object);
function previewBatch(title,description,commands,keys=[],confirm='Apply changes',fitBoard=true){
  const before=s.doc,rev=s.revision,next=Rules.apply(before,commands);
  M.ensure(!M.same(before,next),'Already arranged this way.');
  const result=G.inspect(next),issues=[...new Set(result.issues.map(i=>i.message))];
  const unchanged=M.same(before.math,next.math);
  theoremUI.expected=rev;
  modal(title,`<p>${esc(description)}</p><div class="compareRule">
      <div><h3>Before</h3>${theoryThumb(before)}</div>
      <div><h3>After</h3>${theoryThumb(next,keys)}</div></div>
    <div class="row"><span class="changeKind">${unchanged?'Geometry only':'Construction'}</span><strong>${esc(result.status)}</strong></div>
    ${issues.length?`<p class="repair">${esc(issues.slice(0,3).join(' · '))}</p>`:''}
    <p>Undo restores the original drawing and every bend.</p>`,()=>{
      M.ensure(s.revision===rev,'The drawing changed. Reopen this preview.');
      const ok=edit(commands,keys);
      if(ok&&fitBoard){if(live?.pending)live.pending.load=true;else fit();}
      return ok;
    },confirm);
  dialog.classList.add('rulePreview');
}
function reviewBoundary(plan,action,next,adviceId,shown){
  const {drawn,kept}=plan,revision=s.revision,recovery=!action;
  const loading=recovery||action.commands.some(c=>c.type==='load');
  const left=loading?kept:s.doc;
  const rows=['inputs','outputs'].filter(side=>!M.same(left.math[side],drawn.math[side]));
  // Each number follows the same endpoint in both columns, even for A ⊗ A.
  const column=(d,heading)=>{
    const labels=rows.map(side=>{
      const order=left.math[side],items=d.math[side].map(k=>{
        const i=order.indexOf(k),n=M.node(d,k);
        return '<span class="changeKind">'+esc(M.label(d,n.object))+' · '+(i<0?'new':i+1)+'</span>';
      });
      return '<p>'+(side==='inputs'?'Inputs':'Outputs')+' from left</p><div class="row" style="flex-wrap:wrap">'+items.join(' ')+'</div>';
    }).join('');
    const issue=G.inspect(d).issues[0];
    return '<div><h3>'+heading+'</h3>'+theoryThumb(d,plan.ids)+labels+
      (issue?'<p class="repair">'+esc(issue.code==='intersection'?'Choose over or under after this move.':issue.message)+'</p>':'')+'</div>';
  };
  const choice=loading?'This older drawing placed some ends in a different order from the saved list. Keep the list by moving the ends, or use their pictured positions.':
    'This move takes an end past another. Changing the order can change the diagram, even when two labels match.';
  theoremUI.expected=revision;
  modal(loading?'Which order should open?':'Change endpoint order?',
    '<p>'+choice+' The numbers follow individual ends.</p><div class="compareRule" data-boundary-review>'+
    column(left,loading?'Saved order':'Now')+column(drawn,loading?'As drawn':'After the move')+'</div>'+
    '<p>Undo restores the previous drawing. This choice does not mark a strand over or under.</p>'+
    (loading&&!recovery?'<button type="button" class="outline full" id="keepOrder">Open with saved order</button>':''),()=>{
      M.ensure(s.revision===revision,'The drawing changed. Reopen this preview.');
      const ok=recovery?edit({type:'load',document:drawn},[]):act({...action,acceptOrder:plan.next},next,adviceId,shown);
      if(ok&&loading&&!live)fit();
      return ok;
    },loading?'Use pictured order':'Move and reorder');
  dialog.classList.add('rulePreview');
  if(recovery)$('dialog .actions [data-act="close"]').textContent='Keep saved order';
  if($('#keepOrder'))$('#keepOrder').onclick=()=>{
    if(s.revision!==revision){$('#error').textContent='The drawing changed. Reopen this preview.';return;}
    dialog.close();loadDocument(kept);
  };
}
function stopConnector(){
  connector=null;
  if(!gesture)$('#overlay').innerHTML='';
}
function beginConnector(a){
  if(!a)return;
  setTool('select');
  connector={side:a.side,p:[...a.p],revision:s.revision};
  selected=[a.p[0]];additive=false;paint();updateContext();
  live?.selection(selected);
  if(smallPanels() && drawer)toggleDrawer('');
  const p=G.port(s.doc,a.side,a.p);
  showConnector(connector,p);
}
function showConnector(fixed,q,oldWire=null){
  const d=s.doc,p=G.port(d,fixed.side,fixed.p),target=snap(d,q,fixed,oldWire),dest=target?.pos||q;
  const kind=M.portType(d,fixed.side,fixed.p);
  const binding=target&&Lab.feedback(d,fixed,target,oldWire);
  const color=M.color(d,binding?.object||kind);
  const mismatch=target&&!binding&&target.type!==kind;
  const end=mismatch?'#b25817':color;
  $$('#drawing .port').forEach(el=>{
    el.classList.toggle('target',!!target&&el.dataset.port===M.portKey(target.side,target.p));
    el.classList.toggle('suggested',!target && el.classList.contains('free') && el.dataset.port.startsWith(fixed.side==='from'?'to:':'from:') &&
      (M.portType(d,parsePort(el).side,parsePort(el).p)===kind||!!Lab.feedback(d,fixed,parsePort(el),oldWire)));
  });
  if(oldWire)$(`#drawing [data-key="${oldWire.id}"]`).style.opacity='.19';
  const warning=Lab.portHint(d,fixed,target,dest,binding,mismatch);
  $('#overlay').innerHTML=`<circle cx="${p.x}" cy="${p.y}" r="11" fill="${color}" opacity=".22"/>
    <path d="${G.simple(p,dest)}" stroke="${color}" stroke-width="5" ${mismatch?'stroke-dasharray="9 5"':''} fill="none" stroke-linecap="round"/>
    <circle cx="${dest.x}" cy="${dest.y}" r="6" fill="white" stroke="${end}" stroke-width="3"/>${warning}`;
}
function spliceCandidate(piece,q){
  if(piece.place!=='box')return null;
  const g=M.generator(s.doc,piece.id),hit=Editing.nearby(s.doc,g,q,15/view.z);
  if(!hit)return null;
  const box=M.dimensions(s.doc,{kind:'box',generator:piece.id});
  if(s.doc.math.nodes.some(n=>!M.boundary(n)&&G.overlap(G.rect({...hit.p,...box},4),G.rect(s.doc.geometry.nodes[n.id]))))return null;
  return hit;
}
function insertionPicker(){
  const d=doc(),w=M.wire(d,selected[0]);
  M.ensure(w,'Choose a wire.');
  const options=d.math.generators.filter(g=>Editing.canInsert(d,w,g));
  if(!options.length)return message('Define a one-input, one-output morphism matching the two ends first.');
  modal('Insert on this strand',`<p>The selected wire will be split at the new box. These morphisms match both ends.</p>
    <div class="insertList">${options.map(g=>`<button type="button" data-act="splice" data-id="${g.id}" data-wire="${w.id}"><em>${esc(M.label(d,g.id))}</em>
      <span class="sig">${types(d,g.inputs)} → ${types(d,g.outputs)}</span>${icon('right')}</button>`).join('')}</div>`);
}
function needsInitialRow(d){
  const a=M.sources(d);
  return !!(d.math.initialRow||a.length>1||a.length===1&&d.math.inputs.length&&!M.signature(d,a[0]).outputs.length);
}
function initialRowDialog(){
  const d=s.doc,rev=s.revision,screen=d.geometry.nodes,initial=M.sourceRow(d);
  const input=k=>M.node(d,k).kind==='input',sources=M.sources(d);
  const {rows,complete}=M.sourceOrders(d);
  const drawn=d.math.inputs.slice(),scalar=sources.some(n=>!M.signature(d,n).outputs.length);
  for(const n of sources.slice().sort((a,b)=>screen[a.id].x-screen[b.id].x)){
    const i=drawn.findIndex(k=>screen[k].x>screen[n.id].x);
    drawn.splice(i<0?drawn.length:i,0,n.id);
  }
  const options=[...rows];
  for(const opt of [drawn,initial])if(opt&&!options.some(x=>M.same(x,opt))&&
    Verification.inspect(M.apply(d,{type:'order_sources',order:opt})).valid)options.unshift(opt);
  const chosen=options.findIndex(x=>M.same(x,initial));
  let index=chosen>=0?chosen:Math.max(0,options.findIndex(x=>M.same(x,drawn)));
  let order=options[index]||drawn.slice();
  const manual=!options.length&&!complete;
  const command=()=>({type:'order_sources',order});
  const only=complete&&options.length===1;
  const intro=only?'The connections determine this order. The numbers show where the strands start, from left to right.':
    options.length?'Select a left-to-right order. Each option fits all the connections. The drawing stays in place.':
    manual?'This drawing has too many possible orders to check them all. Place each start where its wires enter the drawing.':
    'These starts cannot all sit side by side. Check for an unmarked crossing or a missing connection. A nested arch may need to start beside an existing wire.';
  modal('Where the strands start','<p>'+intro+'</p>'+
    (scalar?'<p>A scalar is a process with no incoming or outgoing strands. Choose where it belongs among the other pieces.</p>':'')+
    '<div id="rowMap"></div><div id="tensorRow" class="tensorRow"></div>'+
    (options.length>1?'<div class="row"><button type="button" class="outline" id="previousRow">Previous</button><span class="spacer"></span><small id="rowCount"></small><span class="spacer"></span><button type="button" class="outline" id="nextRow">Next</button></div>':'')+
    (manual?'<button type="button" class="outline" id="drawnRow">Use drawn order</button>':'')+
    '<div id="rowResult" aria-live="polite"></div>',()=>{
      M.ensure(s.revision===rev,'The board changed. Reopen this preview.');
      if(M.same(initial,order)||!options.length&&!manual)return true;
      M.ensure(Verification.inspect(M.apply(d,command())).valid,'This order does not fit the connections.');
      return edit(command(),sources.map(n=>n.id));
    },'Use this order');
  const button=(i,step)=>'<button type="button" data-rank="'+i+'" data-step="'+step+'" title="Move '+(step<0?'left':'right')+'" '+(!order[i+step]?'disabled':'')+'>'+(step<0?'←':'→')+'</button>';
  function draw(){
    const next=Rules.apply(d,command()),term=Verification.inspect(next);
    let marks='';
    const b=G.bounds(d),radius=G.clamp(Math.max(b.width/30,b.height/20),10,35);
    $('#tensorRow').innerHTML=order.map((k,i)=>{
      const n=M.node(d,k),sig=M.signature(d,n),p=screen[k];
      const name=input(k)?'Input':sig.bend==='cup'?'Arch':sig.outputs.length?'Box with no inputs':'Scalar';
      const title=sig.bend==='cup'?sig.outputs.map(x=>M.label(d,x)).join(' ⊗ '):M.label(d,n.generator||n.object);
      marks+='<g transform="translate('+p.x+' '+(p.y+(input(k)?10:0))+')"><circle r="'+radius+'" fill="#2657bb" stroke="white" stroke-width="2"/><text y="'+radius*.36+'" font-size="'+radius*1.17+'" font-weight="700" text-anchor="middle" fill="white">'+(i+1)+'</text></g>';
      return '<div class="row"><span class="tag">'+(i+1)+'</span><small>'+name+'</small><b>'+esc(title)+'</b><span class="spacer"></span>'+
        (input(k)||!manual?'':button(i,-1)+button(i,1))+'</div>';
    }).join('');
    $('#rowMap').innerHTML=theoryThumb(d).replace('</svg>',marks+'</svg>');
    for(const el of $$('[data-rank]'))el.onclick=()=>{
      const a=Number(el.dataset.rank),b=a+Number(el.dataset.step);
      [order[a],order[b]]=[order[b],order[a]];draw();
    };
    if($('#rowCount'))$('#rowCount').textContent='Order '+(index+1)+' of '+options.length;
    $('#rowResult').innerHTML=term.valid?'<details><summary>Checked expression</summary><div class="formula">'+esc(Rules.derive(next).expression)+'</div></details>':
      manual?'<p class="repair">This order would cross two strands. Move their starts or mark an explicit braid on the drawing.</p>':'';
    const buttonSubmit=$('dialog button[type=submit]');
    buttonSubmit.disabled=manual&&!term.valid;
    buttonSubmit.textContent=M.same(initial,order)||!term.valid?'Done':'Use this order';
  }
  const cycle=step=>{index=(index+options.length+step)%options.length;order=options[index];draw();};
  if($('#nextRow')){$('#nextRow').onclick=()=>cycle(1);$('#previousRow').onclick=()=>cycle(-1);}
  if($('#drawnRow'))$('#drawnRow').onclick=()=>{order=drawn.slice();draw();};
  draw();
}
function loneState(d){
  if(!d.math.inputs.length)return null;
  const states=M.sources(d);
  return states.length===1&&!states[0].pivot&&M.signature(d,states[0]).outputs.length?states[0]:null;
}
function statePositionDialog(){
  const d=s.doc,n=loneState(d),revision=s.revision;
  M.ensure(n,'Choose a board with one state and at least one input.');
  const dom=d.math.inputs.map(k=>M.node(d,k).object),name=M.label(d,n.generator);
  const where=i=>!i?'Before input 1':i===dom.length?'After input '+i:'Between inputs '+i+' and '+(i+1);
  const options=Array.from({length:dom.length+1},(_,i)=>`<option value="${i}" ${i===n.sourceAt?'selected':''}>Gap ${i+1} · ${where(i)}</option>`);
  const command=()=>{
    const value=$('#stateGap').value;
    return {type:'place_state',id:n.id,at:value===''?null:+value};
  };
  modal('Position '+name,`<p>Place this state among the ordered inputs, before any other process. This sets the tensor order and leaves the drawing in place.</p>
    <label for="stateGap">Input gap</label>
    <select id="stateGap"><option value="">${n.sourceAt===undefined?'Choose a gap…':'Clear position · keep as sketch'}</option>${options.join('')}</select>
    <div id="gapFront" aria-live="polite"></div>
    <p>Adding, removing or reordering inputs clears this position.</p>`,()=>{
      M.ensure(s.revision===revision,'The drawing changed. Reopen this choice.');
      return edit(command(),[n.id]);
    },'Set position');
  const draw=()=>{
    const c=command(),at=c.at,next=M.apply(d,c),check=Rules.derive(next);
    const submit=$('dialog button[type=submit]');
    submit.textContent=at===null&&n.sourceAt!==undefined?'Clear position':'Set position';
    submit.disabled=at===(n.sourceAt??null);
    let html='';
    if(at!==null){
      const op={at,generator:n.generator},row=Theory.append(d,Theory.identity(dom),op);
      html=`<h3>Initial row</h3>${sideThumb(d,row)}<div class="sig">${types(d,row.inputs)} → ${types(d,row.outputs)}</div>`;
      if(check.status==='derived')html+=`<div class="formula">${esc(check.expression)}</div>`;
      else html+=`<p class="repair">Expression unknown. ${esc(check.reason)}</p>`;
    }else html=`<p>Follows the drawing only. Choose a gap to include ${esc(name)} in the typed expression.</p>`;
    $('#gapFront').innerHTML=html;
  };
  $('#stateGap').onchange=draw;draw();$('#stateGap').focus();
}
// A state inside a diagram can be introduced next to a specific live wire.
// Offer nearby choices first, but only the selected order is recorded.
function sourcePositions(d,id){
  const n=M.node(d,id),m=d.math,p=d.geometry.nodes[id],list=[];
  M.ensure(n?.kind==='box'&&!M.signature(d,n).inputs.length,'Select a state or scalar.');
  const title=k=>{
    const a=M.node(d,k);
    return M.boundary(a)?a.kind+' '+(m[a.kind+'s'].indexOf(k)+1):workingTitle(d,a);
  };
  for(const [i,w] of m.wires.entries()){
    if(w.from[0]===id)continue;
    const points=G.points(d,w);
    const nearest=points.reduce((a,b)=>G.dist(p,a)<G.dist(p,b)?a:b);
    const label=M.label(d,M.portType(d,'from',w.from))+' · '+title(w.from[0])+' → '+title(w.to[0]);
    for(const side of ['left','right']){
      const matches=(p.x<nearest.x)===(side==='left');
      list.push({score:G.dist(p,nearest)+(matches?0:180),
        command:{type:'position_state',id,wire:w.id,side},
        name:(side==='left'?'Left':'Right')+' of strand '+(i+1)+' · '+label});
    }
  }
  const row=M.sourceRow(d)??(M.sources(d).every(a=>a.id===id)?m.inputs:null);
  if(row){
    const base=row.filter(k=>k!==id);
    for(let i=0;i<=base.length;i++){
      const order=base.toSpliced(i,0,id);
      const where=base[i]?'before '+title(base[i]):i?'after '+title(base[i-1]):'empty domain';
      list.push({score:1e6+i,command:{type:'position_state',id,order},name:'Initial row · gap '+(i+1)+' · '+where});
    }
  }
  return list.sort((a,b)=>a.score-b.score);
}
function positionSource(id){
  const d=s.doc,rev=s.revision,list=sourcePositions(d,id),n=M.node(d,id);
  M.ensure(list.length,'Set the initial tensor row for the other states first.');
  const lost=n.pivot&&!M.wire(d,n.pivot[0]);
  const current=list.findIndex(({command:c})=>c.wire&&n.pivot?c.wire===n.pivot[0]&&c.side===(n.pivot[1]?'right':'left'):
    !!c.order&&!n.pivot&&M.same(M.sourceRow(d),c.order));
  // Bound the search. Larger drawings still allow deliberate choice.
  const limit=d.math.nodes.length<80?20:d.math.nodes.length<200?6:0;
  const suggested=current>=0&&Verification.inspect(d).valid?current:
    list.slice(0,limit).findIndex(a=>Verification.inspect(M.apply(d,a.command)).valid);
  const choose=()=>list[$('#statePosition').selectedIndex].command;
  modal('Position '+workingTitle(d,n),'<p>'+(lost?'Its reference strand was removed. ':'')+
    'Place the state in the tensor order beside a highlighted strand, or in the initial row. The curves stay in place.</p>'+
    '<label for="statePosition">Tensor position</label><select id="statePosition">'+
    list.map((a,i)=>'<option'+(i===suggested?' selected':'')+'>'+esc(a.name)+(i===current?' · current':'')+'</option>').join('')+
    '</select><div id="statePreview" aria-live="polite"></div>'+
    '<p>Changing the order starts a new calculation. Undo restores the previous position.</p>',()=>{
      M.ensure(rev===s.revision,'The board changed. Reopen the state preview.');
      return edit(choose(),[id]);
    },'Set position');
  function draw(){
    const c=choose(),next=M.apply(d,c),result=Verification.inspect(next),keys=c.wire?[id,c.wire]:[id];
    const formula=result.valid?'<h3>Typed expression</h3><div class="formula">'+esc(Rules.derive(next).expression)+'</div>':
      '<p class="repair">'+esc(result.reason)+' Try another position or fix the remaining states.</p>';
    $('#statePreview').innerHTML=theoryThumb(next,keys)+formula;
    const submit=$('dialog button[type=submit]');
    submit.disabled=M.same(d.math,next.math);
    submit.textContent=result.valid?'Set position':'Keep as sketch';
  }
  $('#statePosition').onchange=draw;draw();
}
function statusBody(d){
  const {math:m}=d,ts=keys=>types(d,keys.map(k=>M.node(d,k).object));
  const advice={
    type:'Disconnect the marked wire or reconnect it to a port of the same type.',
    reverse:'Review both endpoints and the path between them.',
    loop:'A self-crossing has no interpretation in this theory. Smooth or redraw it.',
    alignment:'Separate the endpoints so their left-to-right order is visible.',
    order:'This old snapshot uses a different endpoint list. Restore the frame to choose the order to keep.',
    collision:'Move the overlapping pieces apart or try a layered layout.',
    intersection:'Choose a signed braid explicitly, or move the curves apart.',
    boundary:'Move the marked end past the obstruction or sideways into a clear column.',
    turn:'Pull the two legs apart horizontally, one on either side of the bend.'
  };
  let body=`<h3>Ordered boundary</h3><div class="sig">${ts(m.inputs)} → ${ts(m.outputs)}</div>`;
  const source=loneState(d);
  for(const n of m.nodes.filter(n=>n.pivot)){
    const missing=!M.wire(d,n.pivot[0]);
    body+='<div class="repairPlan"><b>'+esc(workingTitle(d,n))+(missing?' · missing strand':' · state position')+'</b><p>'+
      (missing?'The strand marking where this state enters was removed. Choose another strand or the initial row.':
      'Placed on the '+(n.pivot[1]?'right':'left')+' of strand '+(m.wires.findIndex(w=>w.id===n.pivot[0])+1)+'.')+
      '</p>'+panelButton('positionSource',missing?'Preview repair…':'Edit position…','data-id="'+n.id+'"','outline full')+'</div>';
  }
  if(source){
    const pos=source.sourceAt;
    body+=`<h3>Initial row</h3><div class="sourceChoice"><span>${V.sym(d,source.generator)} · ${pos===undefined?'Position needed':'Gap '+(pos+1)}</span>
      ${btn('placeState','edit',pos===undefined?'Choose gap…':'Edit position…','','outline')}</div>`;
  }
  if(source)body+=StrandUI.gapHint(d,source);
  if(needsInitialRow(d)){
    const row=M.sourceRow(d);
    body+='<h3>Where the strands start</h3><p>'+(row?'The starting order is recorded. Moving a piece keeps its place in that order.':'Choose how the upper arches and incoming pieces sit beside each other.')+
      '</p>'+btn('initialRow','layout',row?'See start order':'Review start order','','outline full');
  }
  body+=StrandUI.suggestion(d);
  const opens=report.open,inner=opens.filter(a=>!M.boundary(M.node(d,a.p[0])));
  if(opens.length){
    body+=`<h3>${opens.length} open port${opens.length>1?'s':''}</h3><p>Tap a port here, then another on the board. Or add typed endpoints for the open boxes.</p>`;
    if(inner.length)body+=btn('completePorts','plus','Add boundaries…','','primary full');
    body+='<div class="openList">'+opens.map(({side,p,type},index)=>{
      const name=workingTitle(d,M.node(d,p[0]));
      return `<button data-act="choosePort" data-index="${index}"><em>${esc(name)}</em><span>${side==='from'?'Output':'Input'} ${p[1]+1}</span><span class="spacer"></span>${V.sym(d,type)}${icon('right',15)}</button>`;
    }).join('')+'</div>';
  }
  if(report.issues.some(i=>i.code!=='open'))body+='<h3>Needs attention</h3>';
  for(const [j,i] of report.issues.entries()){
    if(i.code==='open')continue;
    const entry=i.ids.find(k=>M.wire(d,k)),bends=entry&&d.geometry.wires[entry].bends;
    const hit=report.hits.findIndex(h=>h.convertible&&i.ids.includes(h.a)&&i.ids.includes(h.b));
    const fix=(act,label)=>panelButton(act,label,`data-index="${j}"`,'mutedLink');
    body+=`<article class="issueCard">
      <button class="issueItem" data-act="issue" data-index="${j}">${icon('issue')}${esc(i.message)}</button>
      <p>${esc(i.code==='reverse'?StrandUI.explain(d,M.wire(d,entry)):advice[i.code]||'Select this issue to locate it on the board.')}</p>
      <div class="repairActions">${fix('issue','Locate')}
        ${i.code==='type'?fix('disconnectIssue','Disconnect wire')+fix('repairType','Change one box…'):''}
        ${['reverse','loop','collision'].includes(i.code)&&entry?fix('smoothIssue','Repair strand…'):''}
        ${i.code==='order'&&!preview?fix('orderPreview','Review endpoints…'):''}
        ${i.code==='intersection'&&hit>=0?panelButton('pickHit','Choose crossing…',`data-index="${hit}"`,'mutedLink'):''}
      </div></article>`;
  }
  const theory=Rules.derive(d);
  if(!report.issues.length)body+=theory.status==='derived'?`<h3>Typed expression</h3><div class="formula">${esc(theory.expression)}</div><p>All ports agree. No drawing issues detected.</p>`:
    `<h3>Expression unknown</h3><p class="repair">${esc(theory.reason)}</p>`;
  if(theory.status==='derived'&&m.nodes.length)body+=btn('tidy','layout','Arrange drawing…','','outline full');
  return body+ProofUI.detail()+btn('moves','flip','See checked moves','','menuItem')+`<hr><p>Flow runs from top to bottom. The geometric check samples your curves. Only explicitly signed crossings count as braids.</p>`;
}
function cycleSelection(step,extend=false){
  const d=doc(),geo=d.geometry.nodes;
  const keys=[...d.math.nodes].sort((a,b)=>geo[a.id].y-geo[b.id].y||geo[a.id].x-geo[b.id].x).concat(d.math.wires).map(n=>n.id);
  if(!keys.length)return openQuick();
  const i=keys.indexOf(selected.at(-1)),k=keys[(i<0?(step===1?0:keys.length-1):i+step+keys.length)%keys.length];
  stopConnector();select(extend?[...selected,k]:[k]);
  const n=M.node(d,k),w=M.wire(d,k),b=G.bounds(d,[k]);
  if(b.x*view.z+view.x<25||b.x*view.z+view.x>canvas.clientWidth-25||b.y*view.z+view.y<60||b.y*view.z+view.y>canvas.clientHeight-85){
    const c=center();view.fit=false;view.x=c.x-b.x*view.z;view.y=c.y-b.y*view.z;viewport();
  }
  const name=n?workingTitle(d,n)+' · '+M.nameList(d,M.signature(d,n).inputs)+' → '+M.nameList(d,M.signature(d,n).outputs):
    'Wire · '+M.label(d,M.portType(d,'from',w.from));
  $('#announcement').textContent=name;
}
function selectionActions(){
  const d=doc(),nodes=selected.map(k=>M.node(d,k)).filter(Boolean),w=selected.length===1?M.wire(d,selected[0]):null;
  const opt=(act,iconName,txt)=>btn(act,iconName,txt,'','menuItem');
  const aligns=[['alignX','Align in a column'],['alignY','Align in a row'],['spreadX','Space horizontally'],['spreadY','Space vertically']];
  modal('Selection',`<p>${selected.length} selected · ${nodes.length} pieces · ${selected.length-nodes.length} wires</p>
    ${w?opt('insertPicker','plus','Insert a morphism…'):''}
    ${w||selected.length===1&&Strands.movingEnd(d,selected[0])?opt('bend','wire','Bend options…'):''}
    ${nodes.length===1&&selected.length===1&&nodes[0].kind==='box'&&!M.signature(d,nodes[0]).inputs.length?opt('positionSource','layout','Set tensor position…'):''}
    ${d.theory?.rules.length&&!theoremUI.draft?opt('equations','book','Find equations here…'):''}
    ${opt('fitSelection','fit','Zoom to selection')}${opt('captureSelected','book','Use as left side…')}
    ${nodes.length>=2?`<h3>Arrange pieces</h3><div class="alignGroup">${aligns.filter(([a])=>!a.startsWith('spread')||nodes.length>=3).map(([a,t])=>panelButton('align',t,`data-mode="${a}"`)).join('')}</div>`:''}
    ${opt('keepRegion','book','Keep in sketchbook…')}${opt('copyNow','copy','Copy selection')}${opt('duplicateNow','copy','Duplicate')}${opt('deleteNow','delete','Delete')}`);
}
function openQuick(point=null){
  if(preview||gesture)return;
  const d=doc(),revision=s.revision,list=[];
  const add=(title,hint,picture,run)=>list.push({title,hint,picture,run});
  const addAction=(a,t,h,i)=>add(t,h,icon(i),()=>actions[a]());
  const piece=a=>point?place(a,point):arm(a);
  if(loneState(d))addAction('placeState','Position a state','Input gap','edit');
  if(selected.length)addAction('selectionMenu','Selection actions','Enter','more');
  for(const g of d.math.generators)add(M.label(d,g.id),M.nameList(d,g.inputs)+' → '+M.nameList(d,g.outputs),icon('box'),()=>piece({place:'box',id:g.id}));
  for(const o of d.math.objects)add('Identity on '+M.label(d,o.id),'Strand',`<span class="swatch" style="background:${M.color(d,o.id)}"></span>`,()=>piece({place:'identity',id:o.id}));
  if(d.math.objects.length)for(const sign of [1,-1])add(sign===1?'Left over':'Left under','Braiding',`<em>${sign===1?'β':'β⁻¹'}</em>`,()=>piece({place:'braid',sign}));
  addAction('object','Define object','Signature','plus');
  addAction('generator','Define morphism','Signature','box');
  addAction('tidy','Arrange drawing','Preview','layout');
  addAction('status','Inspect and repair','Diagram check','issue');
  addAction('preferences','Canvas preferences','Appearance & gestures','edit');
  addAction('proof','Inspect proof or export certificate','K','check');
  addAction('theory','Theory and rules','T','book');
  addAction('equations','Find equations here','E','book');
  addAction('erase','Eraser','Shift + E','delete');
  for(const r of d.theory?.rules||[])add(r.name,'User axiom',icon('book'),()=>equationFinder(r.name));
  addAction('examples','Example theories','Explore','book');
  addAction('sketchbook','Sketchbook','B','open');
  addAction('keepDrawing','Keep drawing','Sketchbook','copy');
  if(selected.length)addAction('keepRegion','Keep selection','Sketchbook','copy');
  addAction('reference',referenceBoard?'Compare with pinned drawing':'Pin current drawing','R','pin');
  addAction('moves','Checked moves','M','flip');
  addAction('fit','Fit drawing','F','fit');
  addAction('lessons','Learn by doing','Exercises','book');
  addAction('help','Quick guide','?','help');
  if(copyBuffer)add('Paste copy','Ctrl+V',icon('copy'),paste);
  modal(point?'Add here':'Find a piece or action',`<label class="sr" for="quickFind">Search by name, type or action</label>
    <input type="search" id="quickFind" autocomplete="off" placeholder="Search by name, type or action">
    <div id="quickChoices" role="listbox"></div><p class="quickHint">↑ ↓ to choose · Enter to ${point?'insert here':'use'} · Esc to close</p>`);
  const input=$('#quickFind'),results=$('#quickChoices');
  let subset=[],index=0;
  const draw=()=>{
    const q=input.value.toLowerCase().trim().split(/\s+/);
    subset=list.filter(a=>q.every(w=>(a.title+' '+a.hint).toLowerCase().includes(w)));
    results.innerHTML=subset.map((a,i)=>`<button type="button" id="findItem${i}" tabindex="-1" role="option" aria-selected="${index===i}" data-index="${i}"><span class="findIcon">${a.picture}</span><strong>${esc(a.title)}</strong><span class="keyHint">${esc(a.hint)}</span></button>`).join('')||'<p>No matches. Try a symbol name or “define”.</p>';
    if(subset.length){input.setAttribute('aria-activedescendant','findItem'+index);$('#findItem'+index).scrollIntoView({block:'nearest'});}
  };
  const choose=i=>{
    if(!subset[i])return;
    dialog.close();
    if(s.revision!==revision)return message('The drawing changed. Open search again.');
    try{subset[i].run();}catch(e){message(e.message);}
  };
  input.oninput=()=>{index=0;draw();};
  input.onkeydown=e=>{
    if(e.key==='Enter'){e.preventDefault();choose(index);}
    if(['ArrowDown','ArrowUp'].includes(e.key)&&subset.length){
      e.preventDefault();index=(index+(e.key==='ArrowDown'?1:-1)+subset.length)%subset.length;draw();
    }
  };
  results.onclick=e=>{const b=e.target.closest('button');if(b)choose(+b.dataset.index);};
  draw();if(!matchMedia('(pointer:coarse)').matches)input.focus();else $('.quickHint').textContent='Tap a piece, then tap the canvas to place it.';
}
// Use the outer margins for controls when the canvas is wide enough. A narrow
// viewport keeps the compact floating layout so it never runs off the screen.
function placeControlDock(){
    const context=$('#context'),status=$('#status'),zoom=$('#zoom'),tools=$('#tools'),note=$('#message');
    const width=canvas.clientWidth;
    const low=status.offsetLeft+status.offsetWidth+10,high=zoom.offsetLeft-10;
    const fits=!context.classList.contains('inkBar')&&width>=580&&context.offsetWidth>0&&high-low>=context.offsetWidth;
    context.classList.toggle('docked',fits);
    if(fits){
      const center=G.clamp(width/2,low+context.offsetWidth/2,high-context.offsetWidth/2);
      context.style.setProperty('--dock',center+'px');
    }
    const slot=Math.floor((width-tools.offsetWidth)/2)-22;
    // A short Undo label may fit even with both sidebars open. Include any
    // clipped text when measuring so a previous dock cannot trap it on resize.
    const label=note.querySelector('span:has(+ .undoApplied)');
    const needed=label?note.offsetWidth+label.scrollWidth-label.clientWidth+1:0;
    const beside=!!needed&&note.offsetWidth>0&&tools.offsetWidth>0&&slot>=Math.min(188,needed);
    note.classList.toggle('besideTools',beside);
    if(beside)note.style.setProperty('--available',Math.min(slot,415)+'px');
}
function dockCanvasControls(){
  const observer=new ResizeObserver(placeControlDock);
  for(const node of [canvas,$('#context'),$('#status'),$('#zoom'),$('#tools'),$('#message')])observer.observe(node);
}
function wireStudio(){
  dockCanvasControls();
  const closeThen=fn=>()=>{dialog.close();return fn();};
  const issueWire=b=>{
    const i=report.issues[+b.dataset.index];return i.ids.find(k=>M.wire(s.doc,k));
  };
  const flows={
    positionSource:b=>positionSource(b.dataset.id||selected[0]),
    initialRow:initialRowDialog,placeState:statePositionDialog,quick:()=>openQuick(),selectionMenu:selectionActions,insertPicker:insertionPicker,
    splice:b=>{
      const {commands,keys,expanded}=Editing.insert(s.doc,b.dataset.wire,b.dataset.id,.5,true);
      previewBatch('Insert a morphism','This splits the wire into two typed connections.'+(expanded?' Lower elements move down slightly to make room.':''),commands,keys,'Insert box');
    },
    additive:()=>{additive=!additive;updateContext();if(additive)message('Tap more pieces to add or remove them.',1800);},
    fitSelection:closeThen(()=>fit(selected)),copyNow:closeThen(()=>{if(copySelection())message('Selection copied',1200);}),
    duplicateNow:closeThen(actions.duplicate),deleteNow:closeThen(actions.delete),
    captureSelected:()=>{
      const left=Rules.capture(s.doc,selected);
      dialog.close();
      if(!theoremUI.draft)theoremUI.draft={id:M.id('rule'),name:'',left,right:null};
      else if(!theoremUI.draft.left)theoremUI.draft.left=left;
      else message('An equation is already open. Choose a side to recapture.');
      if(drawer!=='theory')toggleDrawer('theory');else renderDrawer();
    },
    align:b=>previewBatch('Arrange selection',b.textContent+'. Only the selected pieces move. Your wires follow their endpoints.',
      Editing.align(s.doc,selected,b.dataset.mode),selected,'Apply layout',false),
    completePorts:()=>previewBatch('Add typed boundaries','Every open port on a box or crossing gets its own matching endpoint. The preview shows the new input and output order.',
      Editing.complete(s.doc),[],'Add boundaries'),
    oneBoundary:()=>{
      const p=connector;
      M.ensure(p&&p.revision===s.revision,'Choose an open port first.');
      const cs=Editing.complete(s.doc,[{...p,type:M.portType(s.doc,p.side,p.p)}]);
      stopConnector();updateContext();previewBatch('Add one boundary','Connect the selected port to a new matching endpoint.',cs,[],'Add boundary');
    },
    choosePort:b=>beginConnector(report.open[+b.dataset.index]),
    disconnectIssue:b=>edit({type:'remove',ids:[issueWire(b)]},[]),
    smoothIssue:b=>StrandUI.wireHelp(issueWire(b)),
    orderPreview:()=>previewBatch('Change boundary order','This changes the mathematical order of the boundary to follow its current left-to-right placement.',
      [G.order(s.doc)],[],'Use drawn order'),
    pickHit:b=>resolveCross(+b.dataset.index),
    tidy:()=>previewBatch('Arrange drawing','Space the typed layers evenly and smooth all bends. Every piece, port, wire and crossing sign stays in the ordered graph.',
      Editing.arrange(s.doc),[],'Apply layout')
  };
  for(const [k,fn] of Object.entries(flows))actions[k]=b=>{
    if(preview){message('Return to live editing first.');return;}
    try{fn(b);}catch(e){if(dialog.open)$('#error').textContent=e.message;else message(e.message,4200);}
  };
  board.addEventListener('contextmenu',e=>{
    if(gesture||preview)return;
    e.preventDefault();stopConnector();
    const k=e.target.closest('[data-key]')?.dataset.key||e.target.closest('[data-owner]')?.dataset.owner;
    if(k){if(!selected.includes(k))select([k]);selectionActions();}
    else openQuick(pointer(e));
  });
  board.addEventListener('dblclick',e=>{
    if(gesture||preview||tool!=='select'||placing||connector||e.target.closest('[data-key],[data-port],[data-hit]'))return;
    openQuick(pointer(e));
  });
}
