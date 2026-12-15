'use strict';
// A quiet status on the board. Details, assumptions and transferable evidence
// are available on demand. The dialog never applies a transformation.
var ProofUI=(()=>{
  let transient=null,timer=0,visibleRevision=null;
  const names={...Structures.titles,snake:'Snake identity',naturality:'Naturality',cancel:'Inverse cancellation','yang-baxter':'Yang–Baxter',
    interchange:'Tensor interchange',artin:'Artin action',axiom:'User axiom','dagger-axiom':'Dagger of user axiom'};
  function summary(events=s.events){
    let count=0,conditional=false;
    for(let i=events.length-1;i>=0;i--){
      const e=events[i];
      if(e.kind==='geometry')continue;
      if(!e.proof||!['verified','user axiom'].includes(e.kind))break;
      count++;conditional||=e.kind==='user axiom';
    }
    return {count,conditional};
  }
  function badge(d,info,need,unclear){
    clearTimeout(timer);timer=0;transient=null;
    const el=$('#status'),ok=!report.issues.length;
    const term=ok?Verification.inspect(d):null;
    const blocked=!ok||!!need||!!unclear||!term.valid;
    const evidence=(!blocked&&!preview&&s.doc===d)?summary():{count:0};
    const mode=blocked?'attention':evidence.count?evidence.conditional?'conditional':'free':'typed';
    const label=needsInitialRow(d)&&!d.math.initialRow?'Set initial row':need?'Choose state gap':unclear?'Check state gap':!ok?report.status:!term.valid?'Needs review':
      mode==='free'?'Verified · '+evidence.count:mode==='conditional'?'By axiom · '+evidence.count:report.status;
    el.dataset.proof=mode;
    el.innerHTML=icon(blocked?'issue':'check')+'<span>'+esc(label)+'</span>'+info;
    el.classList.toggle('warn',blocked);
    el.title=!ok?report.issues.map(i=>i.message).join('\n'):!term.valid?term.reason:evidence.count?
      'Inspect the checked calculation and assumptions (K)':'Inspect the typed expression and drawing';
  }
  // Coalesce the live geometry screen. Pointer frames remain local. A held
  // gesture is provisional and never retains a green proof from a prior edit.
  function moving(d){
    transient=d;
    if(timer)return;
    const el=$('#status');
    function update(label,warn){
      el.dataset.proof='draft';
      el.classList.toggle('warn',warn);
      el.innerHTML=icon(warn?'issue':'arrow')+'<span>'+esc(label)+'</span>';
      el.title='A gesture is in progress. Release to record the edit.';
    }
    if(el.dataset.proof!=='draft')update('Shaping…',false);
    timer=setTimeout(()=>{
      timer=0;
      if(!gesture||!transient)return;
      if(transient.math.nodes.length>80)return;
      const v=Verification.inspect(transient),issues=G.inspect(transient);
      update(issues.issues.length?issues.status:v.valid?'Shaping · typed':'Needs review',!!issues.issues.length||!v.valid);
    },72);
  }
  function summaryCard(events=s.events){
    const {count,conditional}=summary(events);
    if(!count)return '';
    return '<button class="certificateCard '+(conditional?'condition':'')+'" data-act="proof">'+icon('check',18)+
      '<span><strong>'+(conditional?'Uses user axioms':doc().math.structure?'Checked calculation':'Free braided calculation')+'</strong><small>'+
      count+' checked '+(count===1?'move':'moves')+' · Inspect proof</small></span>'+icon('right',15)+'</button>';
  }
  function detail(){
    const report=Verification.inspect(doc());
    const card=!preview?summaryCard():'';
    const explanation=report.valid?'Each move is checked against the ordered ports. Drawing a curve alone makes no equality claim.':report.reason;
    return card+'<details class="kernelInfo"><summary>How verification works</summary><p>'+esc(explanation)+'</p>'+
      '<p>Use R to pin a diagram, change it and press R again to compare. Open a certificate through Open JSON file. K inspects the latest calculation.</p>'+
      btn('proof','book','Inspect calculation','','outline full')+'</details>';
  }
  function formula(term){
    const inputs=term.inputs.join(' ⊗ ')||'I',outputs=term.outputs.join(' ⊗ ')||'I';
    const show=term.steps.map(op=>(op.generator||(op.sign===1?'β':'β⁻¹'))+'['+(op.at+1)+']').join(' → ')||'identity';
    return '<div class="proofTerm"><small>'+esc(inputs)+' → '+esc(outputs)+'</small><span>'+esc(show)+'</span></div>';
  }
  function assumption(r,title){
    return '<div class="proofPremise"><b>Assume '+esc(title||r.id)+'</b>'+(title?'<small> · '+esc(r.id)+'</small>':'')+formula(r.left)+'<div> = </div>'+formula(r.right)+'</div>';
  }
  function modelEvidence(v,proof){
    const residue=n=>n+' '+(v.prime>2&&n===v.prime-1?'(−1)':'');
    const rows=v.values.map(({id,value})=>{
      const label=v.signatureMatches?s.doc.geometry.labels[id]?.label:null;
      return '<span>'+esc(label&&label!==id?label+' ['+id+']':id)+' = '+residue(value)+'</span>';
    }).join('');
    const rules=proof.assumptions.map(r=>{
      const entry=v.verified.find(a=>a.id===r.id),n=entry.value;
      return '<div class="proofPremise"><strong>'+esc(r.id)+' · '+n+' = '+n+'</strong>'+formula(r.left)+'<div> = </div>'+formula(r.right)+'</div>';
    }).join('');
    return '<div class="separation modelEvidence"><strong>Arithmetic modulo '+v.prime+' · '+v.left+' ≠ '+v.right+'</strong>'+
      '<p>Map every object to the unit. Tensor and composition both multiply. Braids, turns, twists and pivotal maps act by 1. Taking daggers or duals preserves each scalar.</p>'+
      '<div class="scalarValues">'+rows+'</div><p>The first side evaluates to '+v.left+' and the other side to '+v.right+'. A single model with different values rules out equality.</p></div>'+
      '<details class="proofData" open><summary>Equations satisfied · '+v.verified.length+'</summary>'+rules+'</details>';
  }
  function evidence(v){
    if(!v.invariant)return '';
    const word=w=>w.map(i=>'x'+Math.abs(i)+(i<0?'⁻¹':'')).join(' ')||'1';
    const show=x=>v.invariant==='artin'?'x'+x.basis+' ↦ '+word(x.image):
      v.invariant==='generator-count'?x.id+' × '+x.count:
      v.invariant==='strand-labels'?'Input '+(x.input+1)+' · '+(x.labels.join(' → ')||'identity'):
      x.map(i=>i+1).join(' · ');
    return '<div class="separation"><b>'+esc(v.reason)+'</b><p>'+esc(show(v.left))+'</p><p>'+esc(show(v.right))+'</p></div>';
  }
  const motivations={
    naturality:'Slide the indicated maps through the signed crossing. Their input and output labels travel with their strands.',
    cancel:'These two crossings interchange the same pair with opposite signs. Their composite is the identity.',
    'yang-baxter':'The braid relation exchanges two orders of crossing these three strands.',
    snake:'This coevaluation and evaluation are the matched structural pair. One of the two triangle identities straightens the surviving strand.',
    interchange:'Independent maps on disjoint blocks commute with the corresponding shift of tensor positions.',
    artin:'The decorations of each input strand agree. The signed crossings induce the same automorphism of the free group.',
    'dagger-axiom':'Take the adjoint of both sides of the original equation. Composition reverses and each braiding inverts. This step depends on the recorded axiom.',
    axiom:'This step uses the recorded equation in the displayed direction. The proof depends on that assumption.',
    'map-inverse':'These are opposite components of the same isomorphism.',
    'pivotal-naturality':'Moving the chosen pivotal component past the map replaces the map by its double right dual.',
    'twist-naturality':'Naturality takes the input twist of a map to its output twist.',
    balance:'The twist of the tensor is the pair of twists and the double braiding, with direction fixed by the component.',
    ribbon:'Dual compatibility of the ribbon twist lets it pass to the other leg of the same evaluation or coevaluation.'
  };
  // A preview is optional and subordinate to the reconstructed terms. Only
  // show it after re-reading the generated graph and checking the layout.
  function inferencePicture(proof,terms,labels){
    try{
      const sig=proof.signature;
      if(sig.objects.length+sig.generators.length>200||terms.some(t=>t.steps.length>12||t.inputs.length+t.outputs.length>14))return '';
      const env=Kernel.signature(sig),source=M.blank('Step');
      if(sig.structure)source.math.structure=sig.structure;
      const colors=['#3066d9','#e57035','#098d83','#9258ce','#ba427b','#2887ad'];
      source.math.objects=sig.objects.map((x,i)=>{
        const id=x.id??x;
        source.geometry.labels[id]=labels?.[id]||{label:id,color:colors[i%colors.length]};
        return typeof x==='string'?{id}:{id,dual:{base:x.base,power:x.power}};
      });
      source.math.generators=sig.generators;
      for(const g of sig.generators)source.geometry.labels[g.id]=labels?.[g.id]||{label:g.id};
      const views=terms.map(t=>{
        const board=Theory.drawSide(source,t,'Step',180);
        M.ensure(Kernel.identical(env,t,Verification.read(board).term)&&!G.inspect(board).issues.length);
        return theoryThumb(board);
      });
      return '<div class="proofFigures">'+views.join('<b>=</b>')+'</div>';
    }catch{return '';}
  }
  function stepViewer(proof,labels,titles){
    const box=$('#proofInference'),rows=$$('dialog [data-inference]');
    const word=a=>a.join(' ⊗ ')||'I';
    const ops=s=>s.map(x=>(x.generator??(x.sign>0?'β':'β⁻¹'))+'['+(x.at+1)+']').join(' → ')||'identity';
    function open(index){
      const report=Kernel.explain(proof,index);
      M.ensure(report.valid,report.reason);
      const d=report.detail,step=report.trace[index-1],ctx=d.context;
      const terms=d.local||d;
      const local=ctx?'<h3>Local equation</h3>':'<h3>Whole diagram</h3>';
      const context=ctx?'<h3>Surrounding diagram</h3><dl>'+
        '<dt>First</dt><dd>'+esc(ops(ctx.prefix))+'</dd>'+
        '<dt>On the left</dt><dd>'+esc(word(ctx.left))+'</dd>'+
        '<dt>On the right</dt><dd>'+esc(word(ctx.right))+'</dd>'+
        '<dt>Finally</dt><dd>'+esc(ops(ctx.suffix))+'</dd></dl>':'';
      const full=ctx?'<details class="proofData"><summary>Full intermediate terms</summary><h3>Before</h3>'+formula(d.before)+
        (d.reordered?'<h3>Expose the context by interchange</h3>'+formula(d.reordered):'')+
        '<h3>After</h3>'+formula(d.after)+(d.conclusion?'<h3>Conclude by interchange</h3>'+formula(d.conclusion):'')+'</details>':'';
      box.hidden=false;
      box.innerHTML='<div class="inferenceNav"><button type="button" id="stepPrev" title="Previous step" aria-label="Previous step" '+(index===1?'disabled':'')+'>←</button>'+
        '<strong>Step '+index+' of '+report.trace.length+'</strong><button type="button" id="stepNext" title="Next step" aria-label="Next step" '+
        (index===report.trace.length?'disabled':'')+'>→</button></div><b>'+esc(names[d.law])+(step.id?' · '+esc(titles.get(step.id)||step.id):'')+
        '</b><p>'+esc(motivations[d.law])+'</p>'+local+inferencePicture(proof,[terms.before,terms.after],labels)+
        formula(terms.before)+'<div> = </div>'+formula(terms.after)+context+full+
        '<p>Brackets count from the first strand. I denotes the empty tensor word. Each term uses stable symbol IDs.</p>';
      for(const row of rows)row.setAttribute('aria-expanded',String(+row.dataset.inference===index));
      $('#stepPrev').onclick=()=>open(index-1);
      $('#stepNext').onclick=()=>open(index+1);
      box.focus({preventScroll:true});box.scrollIntoView({block:'start'});
    }
    for(const row of rows)row.onclick=()=>{
      if(row.getAttribute('aria-expanded')==='true'){
        row.setAttribute('aria-expanded','false');box.hidden=true;box.replaceChildren();
      }else open(+row.dataset.inference);
    };
  }
  function audit(proof,context={}){
    const result=Verification.against(proof,s.doc),valid=result.valid;
    visibleRevision=s.revision;
    if(!valid){
      modal('Certificate rejected','<div class="proofNotice warn" role="alert"><strong>Unknown</strong><p>'+
        esc((result.step?'Step '+result.step+' · ':'')+result.reason)+'</p></div><p>The live drawing is unchanged.</p>');
      return;
    }
    const conditional=result.scope==='conditional',different=result.status==='disproved',model=result.scope==='presentation';
    const title=model?'Counterexample under recorded equations':different?'Disproved in the free theory':conditional?'Checked under assumptions':result.category==='rigid braided'?'Verified with duality':result.category==='braided'?'Verified in the free theory':'Verified with chosen structures';
    const clear=G.inspect(s.doc).issues.length===0;
    const relates=result.changed?.length?'Historical assumption · '+result.changed.join(', ')+' differs from the live theory.':
      result.signatureMatches===false?'This certificate uses a different signature.':
      !clear?'The live drawing has unresolved issues.':
      result.freeOnly?result.bindingReason:
      result.current?'The conclusion matches the live term.':result.atStart?'The live term is the starting side.':'This statement concerns another term.';
    const pictures=context.before&&context.after?
      '<div class="proofFigures">'+theoryThumb(context.before)+'<b>'+(different?'≠':'=')+'</b>'+theoryThumb(context.after)+'</div>':'';
    const titles=new Map(result.signatureMatches?Theory.theory(s.doc).rules.filter(r=>!result.changed?.includes(r.id)).map(r=>[r.id,r.name]):[]);
    const trace=(result.trace||[]).map((step,i)=>{
      const item=proof.steps[i],w=item.rule;
      const ids=[w.f,w.g].filter(Boolean).join(' ⊗ ');
      const focus=w.inputs?(w.inputs.length?'Position '+(item.offset+1)+' · '+w.inputs.join(' ⊗ '):'Tensor unit'):'Whole diagram';
      return '<li><button type="button" data-inference="'+step.step+'" aria-expanded="false" aria-controls="proofInference"><span>'+step.step+'</span><span><strong>'+esc(names[step.law])+
        (step.id?' · '+esc(titles.get(step.id)||step.id):'')+(ids?' · '+esc(ids):'')+'</strong><small>'+esc(focus)+
        (w.sign?' · '+(w.sign>0?'positive':'inverse'):'')+(step.id?(step.reverse?' · right to left':' · left to right'):step.reverse?' · reverse':'')+
        (context.revisions?' · r'+context.revisions[i]:'')+'</small></span>'+icon('right',15)+'</button></li>';
    }).join('');
    const html='<div class="proofNotice '+(conditional?'condition':different?'warn':'')+'"><strong>'+title+'</strong>'+
      '<p>'+esc(result.category)+' · r'+s.revision+'</p><p id="proofRelation">'+esc(relates)+'</p></div>'+pictures+
      (conditional?'<p>Each substitution cites an equation below. A dagger step also takes the adjoint of both sides.</p>'+proof.assumptions.map(r=>assumption(r,titles.get(r.id))).join(''):'')+
      (model?modelEvidence(result,proof):different?evidence(result)+'<p>User equations may identify these terms in a quotient.</p>':'')+
      (trace?'<h3>Inspect a step</h3><ol class="proofTrace">'+trace+'</ol><section id="proofInference" tabindex="-1" aria-label="Checked inference" hidden></section>':'')+
      '<details class="proofData" '+(!pictures?'open':'')+'><summary>Ordered terms</summary><p>Read from left to right. Brackets give the first strand, counting from 1. Symbols use stable IDs.</p>'+
      formula(proof.start)+'<div>'+(different?' ≠ ':' = ')+'</div>'+formula(proof.end)+'</details>'+
      '<details class="proofData"><summary>Certificate data</summary><pre>'+esc(JSON.stringify(proof,null,2))+'</pre></details>'+
      '<div class="actions">'+btn('close','','Done')+'<button type="button" id="exportCertificate" class="primary">'+icon('download',16)+'Save certificate</button></div>';
    modal('Check the calculation',html);
    if(trace)stepViewer(proof,result.signatureMatches?s.doc.geometry.labels:null,titles);
    $('#exportCertificate').onclick=()=>download(JSON.stringify(proof,null,2),'Weave - '+(model?'counterexample':different?'separation':'proof')+'.weave-proof.json');
  }
  function inspect(){
    if(playing)pauseReplay();
    try{
      const events=playing?playing.events.slice(0,playing.index):s.events;
      if(!summary(events).count){
        const term=Verification.inspect(doc());
        modal('Check the calculation','<p>This position has no uninterrupted sequence of checked moves. Construction or an exploratory edit begins a new calculation.</p>'+
          (term.valid?formula(term.term):'<p class="repair">'+esc(term.reason)+'</p>')+
          '<p>Start with Naturality, choose Moves and apply a slide. Press K again to inspect and save its proof.</p>'+
          '<div class="actions">'+btn('close','','Done','','primary')+'</div>');
        return;
      }
      const interval=Recording.chain(events,s.doc);
      audit(interval.proof,{...interval,before:events.find(e=>e.revision===interval.from+1).before,after:events.at(-1).after});
    }catch(e){message('Could not verify this interval · '+e.message,6000);}
  }
  function revision(){
    const el=$('#proofRelation');
    if(el&&dialog.open&&visibleRevision!==s.revision){
      el.textContent='The live board changed. This result concerns the snapshot at revision '+visibleRevision+'.';
      el.parentElement.classList.add('warn');
    }
  }
  return {badge,moving,summaryCard,detail,audit,inspect,revision};
})();
