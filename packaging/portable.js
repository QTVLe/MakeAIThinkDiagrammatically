'use strict';
// Build downloads from the original offline program embedded at release time.
// Never serialize the live DOM, browser storage, room object, journal or UI.
const Portable=(()=>{
  const source=document.getElementById('portableSource').content.textContent;
  const input=document.getElementById('portableDrawing').content.textContent;
  const from64=text=>new TextDecoder().decode(Uint8Array.from(atob(text),ch=>ch.charCodeAt(0)));
  function to64(text){
    const data=new TextEncoder().encode(text),chunks=[];
    for(let i=0;i<data.length;i+=16384)chunks.push(String.fromCharCode(...data.subarray(i,i+16384)));
    return btoa(chunks.join(''));
  }
  function project(d){
    M.validate(d);
    const fields=(obj,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]));
    const m=d.math,g=d.geometry;
    const math={
      ...fields(m,['structure','initialRow']),
      objects:m.objects.map(o=>fields(o,['id','dual'])),
      generators:m.generators.map(g=>fields(g,['id','inputs','outputs','bend','op'])),
      nodes:m.nodes.map(n=>fields(n,['id','kind',...(n.kind==='box'?['generator','sourceAt','pivot']:n.kind==='braid'?['types','sign']:['object'])])),
      wires:m.wires.map(({id,from,to})=>({id,from,to})),
      inputs:m.inputs,outputs:m.outputs
    };
    const mapEntries=(items,table,keys)=>Object.fromEntries(items.map(({id})=>[id,fields(table[id],keys)]));
    const geometry={
      labels:mapEntries([...m.objects,...m.generators],g.labels,['label','color','curve']),
      nodes:mapEntries(m.nodes,g.nodes,['x','y','width','height','tip','apex','contact']),
      wires:mapEntries(m.wires,g.wires,['bends'])
    };
    // Theory.validate enforces an exact declarative schema at every level.
    return M.validate({format:d.format,title:d.title,math,geometry,...(d.theory?{theory:d.theory}:{})});
  }
  function initial(){
    return input?project(JSON.parse(from64(input))):null;
  }
  // A received HTML file is an immutable starting point. Unlike the empty
  // editor it never replaces the sender's drawing with browser storage.
  let saved=null;
  function warn(event){
    event.preventDefault();
    event.returnValue='';
  }
  function changed(){
    if(!input)return;
    const dirty=JSON.stringify(s.doc)!==saved;
    window[dirty?'addEventListener':'removeEventListener']('beforeunload',warn);
    $('#save').classList.toggle('keepEdits',dirty);
    $('#save').title=dirty?'Save edits before closing (Ctrl+S)':'Save a copy (Ctrl+S)';
    $('#sync').textContent=dirty?'Save to keep edits':'Shared copy';
  }
  function exported(d){
    if(!input||d!==s.doc)return;
    saved=JSON.stringify(d);
    changed();
  }
  function sheet(){
    if(live&&(!live.ready||live.pending||live.run)||playing||preview||gesture){
      message('Return to the live drawing and finish any pending edit first.');return;
    }
    const board=s.doc,version=s.revision;
    const n=Theory.theory(board).rules.length;
    modal('Make a copy to share',`<div class="transferPanel">
      <p>Download one HTML file. Anyone can open it in a desktop browser and edit offline.</p>
      <div class="transferBoard"><div>${theoryThumb(board)}</div>
        <div><strong>${esc(board.title)}</strong><p>${board.math.generators.length} generator${board.math.generators.length===1?'':'s'} · ${n} user axiom${n===1?'':'s'}</p>
        <span>Includes this drawing, its labels, full signature and rules.</span></div></div>
      <button type="button" class="primary" id="withDrawing">${icon('download')}Editor with this drawing</button>
      <button type="button" class="outline" id="onlyEditor">${icon('new')}Editor only</button>
      <p class="transferHint">Editor only opens the built-in Naturality example. Both copies leave out history, your Sketchbook, account and live connection.</p>
      <p class="transferHint">Already have Weave? <button type="button" class="textOnly" id="shareJSON">Save drawing as JSON</button></p>
      </div>`);
    function save(include,jsonOnly=false){
      try{
        if(include)M.ensure(s.revision===version&&s.doc===board&&(!live||live.ready&&!live.pending&&!live.run),
          'The drawing changed. Close and reopen Share to check it again.');
        const drawing=include?project(board):null;
        if(jsonOnly){
          download(JSON.stringify(drawing,null,2),drawing.title+'.weave.json');
          exported(board);
          dialog.close();
          message('Drawing prepared. Open the JSON file from the title menu in Weave.');
          return;
        }
        const payload=include?to64(JSON.stringify(drawing)):'';
        const page=from64(source)
          .replace('__WEAVE_'+'RELEASE_SOURCE__',()=>source)
          .replace('__WEAVE_'+'DRAWING_DATA__',()=>payload);
        const title=board.title.replace(/[<>:"/\\|?*\x00-\x1F\u202a-\u202e\u2066-\u2069]/g,'_');
        download(page,include?'Weave-3.0 - '+title+'.html':'Weave-3.0.html','text/html;charset=utf-8');
        if(include)exported(board);
        dialog.close();
        message('Copy prepared. Send the downloaded HTML file to share it.',4900);
      }catch(e){$('#error').textContent=e.message;}
    }
    $('#withDrawing').onclick=()=>save(true);
    $('#onlyEditor').onclick=()=>save(false);
    $('#shareJSON').onclick=()=>save(true,true);
  }
  function restore(){
    if(!input){restoreLocal();return;}
    try{
      s=J.start(initial());
      exported(s.doc);
      message('This copy opens at the shared drawing. Choose Save or Share to keep edits.',7000);
    }catch{
      $('#sync').textContent='Read error';
      message('The attached drawing failed validation. Open a valid drawing from the title menu.',9500);
    }
  }
  return {restore,sheet,changed,exported,attached:!!input};
})();
