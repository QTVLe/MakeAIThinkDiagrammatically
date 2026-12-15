'use strict';
// Explicit, per-browser snapshots. The shared server and MCP never receive a
// snapshot until a person chooses to place, open, or import it on the board.
const Sketchbook=(()=>{
  const fallback=new Map();
  let storage=null,volatile=false,serial=0;
  function connect(){
    if(storage)return storage;
    storage=new Promise((resolve,reject)=>{
      let open;
      try{open=indexedDB.open('weave-lab-source-sketchbook',1);}catch(err){reject(err);return;}
      open.onupgradeneeded=()=>open.result.createObjectStore('drawings',{keyPath:'id'});
      open.onsuccess=()=>{
        const db=open.result;
        db.onversionchange=()=>{db.close();storage=null;};
        resolve(db);
      };
      open.onerror=()=>reject(open.error);
    }).catch(()=>{volatile=true;return null;});
    return storage;
  }
  async function access(op,item){
    const db=await connect();
    if(!db){
      if(op==='all')return [...fallback.values()];
      if(op==='save')fallback.set(item.id,item);else fallback.delete(item.id);
      return;
    }
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('drawings',op==='all'?'readonly':'readwrite');
      const store=tx.objectStore('drawings');
      const req=op==='all'?store.getAll():op==='save'?store.add(item):store.delete(item.id);
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=()=>reject(Error('This browser could not update the sketchbook. Use Save JSON copy to keep this drawing.'));
    });
  }
  function current(){
    M.ensure(!preview&&!gesture,'Return to the live drawing first.');
    M.ensure(!live||live.ready&&!live.pending&&!live.run,'Finish the shared action first.');
  }
  const back=()=>panelButton('sketchbook','Back to sketchbook','','mutedLink');
  const fields='Save a copy of this board or a selected region. Each copy keeps its signature and named assumptions.';
  const count=(n,one,many=one+'s')=>n+' '+(n===1?one:many);
  const itemInfo=d=>[count(d.math.nodes.filter(n=>n.kind==='box').length,'box','boxes'),count(d.math.nodes.filter(n=>n.kind==='braid').length,'crossing'),count(Theory.theory(d).rules.length,'axiom')].join(' · ');
  const subtitle=d=>`<div class="sig">${types(d,d.math.inputs.map(k=>M.node(d,k).object))} → ${types(d,d.math.outputs.map(k=>M.node(d,k).object))}</div>`;
  function fail(e){
    if(dialog.open)$('#error').textContent=e.message;else message(e.message);
  }
  function handle(fn){return (...args)=>Promise.resolve().then(()=>fn(...args)).catch(fail);}
  function stage(kind){
    current();
    const base=s.doc,rev=s.revision,region=kind==='region';
    const title=region?'Selection':base.title;
    const drawing=region?Assembly.selection(base,selected,title):M.clone(base);
    const body=labelField(title,'Name for this copy')+
      `<div class="snapshotPreview">${theoryThumb(drawing)}${subtitle(drawing)}</div>
      <p>${region?'This copy redraws the selected typed region with its own boundary.':'This copy preserves the complete drawing, including its bends.'} History stays with the original board.</p>
      <p id="storeScope">Saved in this browser only. Export JSON to keep a portable file.</p>`;
    modal(region?'Keep a selection':'Keep this drawing',body,fd=>{
      M.ensure(s.revision===rev,'The board changed. Capture the new drawing again.');
      drawing.title=fd.get('name').trim();M.validate(drawing);
      const item={id:M.id('sketch'),doc:M.clone(drawing),revision:rev,at:Date.now(),region};
      const button=$('dialog [type=submit]');button.disabled=true;
      access('save',item).then(()=>{
        if(dialog.open&&dialog.contains(button))open();
        else message('Kept “'+item.doc.title+'” in the sketchbook');
      }).catch(e=>{button.disabled=false;fail(e);});
      return false;
    },'Keep copy');
    $('#name').select();
    const scope=$('#storeScope');
    connect().then(db=>{if(!db)scope.textContent='Browser storage is unavailable. This copy will last only until you reload or close this tab. Use Save JSON copy for a portable file.';});
  }
  function detail(item){
    const d=item.doc,issue=G.inspect(d).status,content=Theory.theory(d),scope=live?'shared':'current';
    modal(d.title,`<div id="sketchDetail">${back()}
      <div class="snapshotPreview">${theoryThumb(d)}${subtitle(d)}</div>
      <div class="row"><strong>${esc(issue)}</strong><small>${esc(itemInfo(d))}</small></div>
      <p>${esc(content.name)} · ${esc(new Date(item.at).toLocaleString())}</p>
      <div class="sketchUse">
        <button type="button" id="sketchOpen">${icon('open')}<span>Open copy<small>Replace the ${scope} board and theory</small></span></button>
        <button type="button" id="sketchCompare">${icon('compare')}<span>Compare<small>Check against the live board</small></span></button>
        <button type="button" id="sketchBeside"><em>⊗</em><span>Place beside<small>Tensor on the right</small></span></button>
        <button type="button" id="sketchBelow"><em>∘</em><span>Attach below<small>Join matching outputs and inputs</small></span></button>
      </div>
      <p>Placement keeps the current assumptions. Review the combined drawing before committing it.</p>
      <div class="sketchExtra"><button type="button" id="sketchExport" class="outline">${icon('download',15)}JSON</button>
      <button type="button" id="sketchTheory" class="outline">Import theory…</button>
      <button type="button" id="sketchRemove" class="danger">${icon('delete',15)}Remove…</button></div></div>`);
    $('#sketchOpen').onclick=handle(()=>placement(item,'open'));
    $('#sketchBeside').onclick=handle(()=>placement(item,'tensor'));
    $('#sketchBelow').onclick=handle(()=>placement(item,'compose'));
    $('#sketchCompare').onclick=handle(()=>{
      current();dialog.close();
      compareReference({doc:d,rev:item.revision,source:'Saved copy'});
    });
    $('#sketchExport').onclick=()=>download(JSON.stringify(d,null,2),d.title+'.weave.json');
    $('#sketchTheory').onclick=handle(()=>{current();libraryDialog(Theory.library(d));});
    $('#sketchRemove').onclick=()=>remove(item);
  }
  function remove(item){
    modal('Remove this copy?',`<p>“${esc(item.doc.title)}” will be removed from this browser’s sketchbook. The live drawing and downloaded files will stay as they are.</p>
      <p>This removal cannot be undone. Save a JSON copy first if you want to keep it.</p>
      <div class="actions"><button type="button" id="backSketch">Cancel</button>
        <button type="button" id="confirmRemove" class="danger">Remove copy</button></div>`);
    $('#backSketch').onclick=()=>detail(item);
    $('#confirmRemove').onclick=handle(async e=>{
      const b=e.target.closest('button');b.disabled=true;
      try{await access('remove',item);if(dialog.open&&dialog.contains(b))open();}
      finally{b.disabled=false;}
    });
  }
  function placement(item,mode){
    current();
    const rev=s.revision,base=s.doc,part=item.doc,replace=mode==='open';
    const z=replace?{document:part,added:[],symbols:[],colors:[]}:Assembly.combine(base,part,mode);
    const target=z.document,op=replace?'Open drawing':mode==='tensor'?'Place beside':'Attach below';
    const annotate=replace?
      `Opening “${esc(part.title)}” also loads its signature and ${count(Theory.theory(part).rules.length,'named assumption')}.`:
      mode==='tensor'?'The saved drawing goes on the right. Boundary points extend to a common height.':
        `Join ${z.joined} matching output${z.joined===1?'':'s'} in order. The new strands follow both original curves.`;
    theoremUI.expected=rev;
    modal(op,`<div class="row"><span class="changeKind">Construction</span><small>Revision ${rev}</small></div>
      <div class="compareRule"><div><h3>Current board</h3>${theoryThumb(base)}</div><div><h3>Proposed board</h3>${theoryThumb(target,z.added)}</div></div>
      <p>${annotate}</p>
      ${!replace?`<div class="formula">${esc(z.expression)}</div>
       <p>No saved axioms are imported. ${z.symbols.length?'Added symbols · '+esc(z.symbols.join(', '))+'.':''}
       ${z.colors.length?'Current colors kept for '+esc(z.colors.join(', '))+'.':''}</p>`:''}
      ${theoremUI.draft&&replace?'<p class="repair">This closes your unsaved equation draft.</p>':''}
      <p>The ${live?'shared':'current'} drawing will change in one undoable step. Your saved copy stays in the sketchbook.</p>`,()=>{
        current();M.ensure(rev===s.revision,'The board changed. Preview your choice again.');
        if(replace)resetTheory();
        const committed=edit({type:'load',source:replace?'sketchbook':mode,document:target},z.added);
        if(committed&&!live)fit();
        return committed;
      },op);
    dialog.classList.add('rulePreview');
  }
  const open=handle(async ()=>{
    if(gesture||preview)return;
    const id=++serial;
    modal('Sketchbook',`<div id="bookBody"><p>Loading saved drawings…</p></div>`);
    const body=$('#bookBody');
    const raw=await access('all');
    if(!dialog.open||id!==serial||!dialog.contains(body))return;
    const items=raw.filter(r=>{try{return !!M.validate(r.doc)&&Number.isFinite(r.at);}catch{return false;}}).sort((a,b)=>b.at-a.at);
    const storageNote=volatile?'Copies last only in this tab. Local storage is unavailable. Download JSON before closing.':
      'Stored in this browser. Download JSON for a portable copy.';
    body.innerHTML=`<p class="bookHint">${storageNote}</p>
      <div class="keepActions">${btn('keepDrawing','plus','Keep drawing','','primary')}${selected.length?btn('keepRegion','copy','Keep selection','','outline'):''}</div>
      ${items.length?'<label class="sr" for="sketchSearch">Find a saved copy</label><input id="sketchSearch" type="search" autocomplete="off" placeholder="Find a drawing, theory or equation"><div class="bookGrid"></div>':
        `<div class="emptyBook">${theoryThumb(s.doc)}<h3>Start with this drawing</h3><p>${fields}</p></div>`}
      ${raw.length!==items.length?'<p class="repair">A saved copy could not be read. Try opening its JSON backup.</p>':''}`;
    if(!items.length)return;
    const input=$('#sketchSearch'),grid=$('.bookGrid');
    function render(){
      const q=input.value.toLowerCase().trim();
      grid.innerHTML=items.map(({doc:d,at},i)=>{
        const t=Theory.theory(d);
        if(![d.title,t.name,...t.rules.map(r=>r.name),...Object.values(d.geometry.labels).map(l=>l.label)].some(l=>l.toLowerCase().includes(q)))return '';
        return `<button type="button" class="bookCard" data-item="${i}">${theoryThumb(d)}<strong>${esc(d.title)}</strong>
          <span>${esc(t.name)} · ${esc(new Date(at).toLocaleDateString())}</span>${subtitle(d)}</button>`;
      }).join('')||'<p>No matching drawing.</p>';
    }
    grid.onclick=handle(e=>{
      const k=e.target.closest('[data-item]');if(k)detail(items[+k.dataset.item]);
    });
    input.oninput=render;
    input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();grid.querySelector('button')?.click();}};
    render();
    if(!narrow())input.focus();
  });
  function bind(){
    Object.assign(actions,{sketchbook:open,keepDrawing:handle(()=>stage('all')),keepRegion:handle(()=>stage('region'))});
  }
  return {bind};
})();
