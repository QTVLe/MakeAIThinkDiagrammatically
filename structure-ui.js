'use strict';
var StructureUI=(()=>{
  const summary=d=>Kernel.describe(Kernel.signature(Verification.signature(d.math)));
  const examples=[
    ['dagger','Dagger and unitary braiding','Take † twice and inspect the crossing sign.'],
    ['pivotal','Pivotal naturality','Move j past f to obtain fᴿᴿ.'],
    ['twist','Naturality of θ','Slide the twist to the other end of f.'],
    ['balance','Twist on a tensor','Expand θ into two twists and a double braid.'],
    ['ribbon','Ribbon compatibility','Pass a twist through evaluation.'],
    ['inverse','Inverse components','Cancel θ followed by θ⁻¹.']
  ];
  function tab(d){
    const c=Structures.config(d);
    return '<div class="structPanel"><h3>On this board</h3><strong>'+esc(summary(d))+'</strong>'+
      '<p>Left and right duals are distinct. Each proof records the selected laws.</p>'+
      btn('chooseStructure','edit','Choose structures','','outline full')+
      (c.dagger?btn('daggerBoard','flip','Take the dagger †','','outline full'):'')+
      (d.math.structure?btn('defineMap','plus','Add structural maps','','outline full'):'')+
      '<h3>Try a calculation</h3><p>Each example opens a separate theory. Undo returns to this board.</p>'+
      examples.map(([key,name,explain])=>'<button type="button" class="structureSample" data-act="structureDemo" data-id="'+key+'"><span><b>'+name+'</b><small>'+explain+'</small></span>'+icon('right',14)+'</button>').join('')+'</div>';
  }
  function choose(){
    const d=s.doc,c=Structures.config(d),revision=s.revision;
    const item=(key,name,explain)=>'<label class="strandOption"><input type="checkbox" name="'+key+'" '+(c[key]?'checked':'')+'><span><b>'+name+'</b><small>'+explain+'</small></span></label>';
    modal('Choose structures','<p>Weave always uses ordered tensor products and explicit signed braids. These optional laws apply to this board.</p>'+
      item('dagger','Braided dagger','Identity on objects. Dagger reverses composition and sends each braid to its inverse.')+
      item('pivotal','Pivotal','Use the monoidal natural isomorphism jₐ ∶ A → Aᴿᴿ. Objects keep their dual levels.')+
      '<label for="twistType" class="field">Twist</label><select name="twist" id="twistType">'+
      [['none','No twist'],['balanced','Balanced · natural and compatible with tensor'],['ribbon','Ribbon · balanced and compatible with duals']].map(([key,value])=>'<option value="'+key+'" '+(key===c.twist?'selected':'')+'>'+value+'</option>').join('')+'</select>'+
      item('unitaryTwist','Unitary twist','Optional compatibility θ† = θ⁻¹. Requires dagger and a twist.')+
      '<p>Changing assumptions starts a new calculation. Undo restores the previous theory and its evidence.</p>',
      fd=>{
        M.ensure(s.revision===revision,'The drawing changed. Reopen these choices.');
        const structure={format:c.format,dagger:fd.has('dagger'),pivotal:fd.has('pivotal'),twist:fd.get('twist'),unitaryTwist:fd.has('unitaryTwist')};
        const cmd={type:'set_structures',structure};
        if(M.same(c,structure))return true;
        Rules.apply(d,cmd);return edit(cmd);
      },'Apply to board');
    const update=()=>{
      const b=$('dialog [name=unitaryTwist]');
      b.disabled=!$('dialog [name=dagger]').checked||$('#twistType').value==='none';
      if(b.disabled)b.checked=false;
      b.closest('label').classList.toggle('unavailable',b.disabled);
    };
    $('dialog form').onchange=update;update();
  }
  function demo(b){
    const id=b.dataset.id,d=Structures.demo(id);
    dialog.close();resetTheory();selected=[];drawer=id==='dagger'?'theory':'moves';
    if(id==='dagger')theoremUI.tab='structures';
    loadDocument(d);renderDrawer();fit();
    message(examples.find(x=>x[0]===id)[2],4000);
  }
  function dagger(){
    try{previewBatch('Dagger of the whole diagram','Reverse the arrows and the order of composition. Each crossing is inverted. This constructs a new morphism.',[{type:'dagger'}],[],'Take dagger');}
    catch(e){message(e.message,5000);}
  }
  function define(){
    const d=s.doc,c=Structures.config(d),revision=s.revision;
    const objs=d.math.objects,gens=d.math.generators;
    const options=(a,k)=>a.map(g=>'<option value="'+g.id+'" '+(k===g.id?'selected':'')+'>'+esc(M.label(d,g.id))+'</option>').join('');
    const choices=[];
    if(c.twist!=='none'&&objs.length)choices.push(['twist','Twist and inverse'],['balance','Twist on a pair']);
    if(c.pivotal&&objs.length)choices.push(['pivotal','Pivotal map and inverse']);
    if(c.dagger&&gens.length)choices.push(['adjoint','Adjoint of a morphism']);
    if(c.pivotal&&gens.some(g=>!g.op&&!g.bend&&g.inputs.length===1&&g.outputs.length===1))choices.push(['naturality','Pivotal components around f and fᴿᴿ']);
    if(!choices.length)return message('Define a suitable object or morphism first.');
    const select=(key,title,list,initial)=>'<label class="field mapOption">'+title+'<select name="'+key+'">'+options(list,initial)+'</select></label>';
    modal('Add to the palette','<label class="field mapOption">Map<select name="mapKind">'+choices.map(([key,name])=>'<option value="'+key+'">'+name+'</option>').join('')+'</select></label>'+
      select('first','Object',objs)+select('second','Second object',objs,objs[1]?.id)+select('adj','Morphism',gens)+
      select('natural','Unary morphism',gens.filter(g=>!g.op&&!g.bend&&g.inputs.length===1&&g.outputs.length===1))+
      '<p>Drag the new symbols onto the canvas. Select a strand and choose Maps to insert a component directly.</p>',fd=>{
        M.ensure(s.revision===revision,'The board changed. Reopen this dialog.');
        const k=fd.get('mapKind'),kind=k==='balance'?'twist':k==='naturality'?'pivotal':k;
        const cmd={type:'define_map',kind,...(k==='adjoint'||k==='naturality'?{generator:fd.get(k==='adjoint'?'adj':'natural')}:
          {objects:k==='balance'?[fd.get('first'),fd.get('second')]:[fd.get('first')]})};
        M.ensure(!M.same(d,Rules.apply(d,cmd)),'These maps are already in the palette.');
        const ok=edit(cmd);if(ok&&!smallPanels())togglePalette(true);
        return ok;
      },'Add maps');
    const update=()=>{
      const k=$('dialog [name=mapKind]').value;
      for(const [key,hide] of Object.entries({first:['adjoint','naturality'].includes(k),second:k!=='balance',adj:k!=='adjoint',natural:k!=='naturality'}))
        $('dialog [name='+key+']').closest('label').hidden=hide;
    };
    $('dialog form').onchange=update;update();
  }
  function onStrand(){
    const d=s.doc,c=Structures.config(d),w=M.wire(d,selected[0])||Strands.movingEnd(d,selected[0])?.w;
    if(!w)return;
    const items=[];
    if(c.twist!=='none')items.push(['twist','Twist θ','Inverse θ⁻¹']);
    if(c.pivotal&&M.node(d,w.to[0]).kind==='output')items.push(['pivotal','Forward j','Inverse j⁻¹']);
    if(!items.length)return message('A pivotal component changes the type. Select the last strand leading out of the drawing.');
    modal('Insert a structural map','<p>Choose the direction. The preview shows the new boundary before you insert anything.</p>'+
      items.map(([kind,a,b])=>'<div class="turns">'+[a,b].map((label,i)=>'<button type="button" class="outline" data-act="mapChoice" data-id="'+w.id+'" data-kind="'+kind+'" data-inverse="'+i+'" data-revision="'+s.revision+'">'+label+'</button>').join('')+'</div>').join(''));
  }
  function insert(b){
    try{
      const {id,kind,inverse,revision}=b.dataset;
      M.ensure(s.revision===Number(revision),'The drawing changed. Please reselect the strand.');
      const cmd={type:'decorate',wire:id,kind,inverse:inverse==='1'};
      const after=Rules.apply(s.doc,cmd);
      const keys=after.math.nodes.filter(n=>!M.node(s.doc,n.id)).map(n=>n.id);
      previewBatch(kind==='twist'?'Insert twist':'Insert pivotal component',
        kind==='twist'?'An automorphism on the chosen strand.':'The outgoing object moves two dual levels. Its identity stays distinct.',[cmd],keys,'Insert map');
    }catch(e){$('#error').textContent=e.message;}
  }
  function bind(){Object.assign(actions,{chooseStructure:choose,structureDemo:demo,daggerBoard:dagger,defineMap:define,maps:onStrand,mapChoice:insert});}
  return {tab,summary,bind};
})();
