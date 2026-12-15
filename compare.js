'use strict';
// A reference is local to this tab. It never travels through MCP or a file.
let referenceBoard=null;
function pinTools(){
  return `<div class="pinActions">${referenceBoard?btn('reference','compare','Compare with pin','Compare with the pinned drawing (R)')+btn('pin','pin','','Replace the pinned drawing'):btn('pin','pin','Pin for comparison','Keep a reference in this tab (R)')}</div>`;
}
function pinBoard(){
  if(preview||gesture||dialog.open)return;
  referenceBoard={doc:M.clone(s.doc),rev:s.revision};
  message('Pinned revision '+s.revision+' in this tab · R to compare');
  if(drawer==='moves')renderDrawer();
}
function compareReference(ref=referenceBoard){
  if(preview||gesture||dialog.open)return;
  if(!ref)return pinBoard();
  const left=ref.doc,right=s.doc,revision=s.revision;
  const raw=Rules.decide(left,right),trail=ref.source?null:Recording.between(s.events,left,right,ref.rev,revision);
  const conditional=trail?.audit.scope==='conditional';
  const reason=trail?trail.revisions.length+' recorded move'+(trail.revisions.length===1?'':'s')+' checked at r'+trail.revisions.join(', r')+'. '+(conditional?'The proof cites '+trail.audit.assumptions.map(k=>Theory.theory(right).rules.find(v=>v.id===k)?.name||k).join(', ')+'.':raw.status==='equal'?raw.reason:'The chain proves the equality.'):'';
  const result=trail?{status:'equal',proof:trail.proof,reason}:raw;
  const equal=result.status==='equal',negative=result.status==='disproved';
  const checkTheory=!equal&&Theory.theory(right).rules.length>0;
  let draft=null,explanation='';
  if(!equal){
    try{
      M.ensure(!theoremUI.draft,'Finish the current equation draft before starting another.');
      M.ensure(M.same(left.math.structure,right.math.structure),'Use the same category structures on both sides of the new equation.');
      const lhs=Rules.capture(left),rhs=Rules.capture(right);
      for(const op of lhs.steps)if(op.generator){
        const a=M.generator(left,op.generator),b=M.generator(right,op.generator);
        M.ensure(b&&M.same(a.inputs,b.inputs)&&M.same(a.outputs,b.outputs)&&M.same(a.op,b.op)&&a.bend===b.bend,'The pinned generators must have the same IDs and signatures here.');
      }
      const id=M.id('rule');
      Theory.checkRule(right,{format:Theory.ruleFormat,id,name:'Reference',left:lhs,right:rhs});
      draft={id,name:'',left:lhs,right:rhs};
    }catch(e){explanation=e.message;}
  }
  theoremUI.expected=revision;
  modal('Compare drawings',`<div class="row"><span class="changeKind">${conditional?'User axiom':right.math.structure?esc(StructureUI.summary(right)):'Free braided theory'}</span>
    <strong class="compareResult ${equal?'witness':negative?'separated':'unresolved'}">${conditional?'Equal under assumptions':equal?'Equal':negative?'Disproved':'Unknown'}</strong></div>
    <div class="compareRule"><div><h3>${esc(ref.source||'Pinned')} · r${ref.rev}</h3>${theoryThumb(left)}<small>${esc(left.title)}</small></div>
      <div><h3>Current · r${revision}</h3>${theoryThumb(right)}<small>${esc(right.title)}</small></div></div>
    <p>${esc(result.reason)}</p>
    ${conditional?'<p class="proofPremise">Free theory · '+(raw.status==='disproved'?'Disproved':raw.status==='equal'?'Equal':'Unknown')+'. '+esc(raw.reason)+'</p>':''}
    <p>${conditional?'Inspect the exact equations used in the proof.':negative?'This conclusion holds in the free theory. An explicit user equation may still identify these drawings.':equal?'No user equations were used.':'Unknown leaves equality open. The check does not use user axioms.'}</p>
    ${result.proof?'<button type="button" id="checkWitness" class="outline full">'+icon('check',16)+'Inspect certificate</button>':''}
    ${checkTheory?'<div class="compareTheory"><button type="button" id="checkPresentation" class="primary full">'+icon('book',16)+'Check with current equations</button><p id="presentationResult" role="status">Try one exact substitution or a small scalar counterexample. This leaves both drawings intact.</p></div>':''}
    ${draft?'<p>Both drawings have the same ordered boundary. You can take them into a new equation draft. Saving would add an assumption.</p>':
      explanation?`<p class="repair">${esc(explanation)}</p>`:''}
    <div class="actions referenceButtons">${ref.source?btn('close','','Done'):btn('clearPin','','Clear pin')+btn('replacePin','pin','Pin current','','outline')}
    ${draft?btn('useReference','book','Draft equation','','primary'):ref.source?'':btn('close','','Done','','primary')}</div>`);
  dialog.classList.add('rulePreview');
  function current(){
    if(s.revision===revision)return true;
    $('#error').textContent='The live board changed. Reopen the comparison.';return false;
  }
  if(result.proof)$('#checkWitness').onclick=()=>{if(current())ProofUI.audit(result.proof,{before:left,after:right,revisions:trail?.revisions});};
  if(checkTheory)$('#checkPresentation').onclick=()=>{
    if(!current())return;
    const under=Rules.inTheory(left,right,right);
    if(under.proof)ProofUI.audit(under.proof,{before:left,after:right});
    else $('#presentationResult').textContent='Unknown · '+under.reason;
  };
  const use=$('dialog [data-act=useReference]');
  if(use)use.onclick=()=>{
    if(!current())return;
    dialog.close();resetTheory();theoremUI.draft=draft;
    if(drawer!=='theory')toggleDrawer('theory');else renderDrawer();
  };
  if(ref.source)return;
  $('dialog [data-act=replacePin]').onclick=()=>{if(current()){dialog.close();pinBoard();}};
  $('dialog [data-act=clearPin]').onclick=()=>{referenceBoard=null;dialog.close();if(drawer==='moves')renderDrawer();message('Reference cleared.');};
}
function wireComparison(){
  actions.pin=pinBoard;actions.reference=()=>compareReference();
}
