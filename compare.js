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
  const result=Rules.compare(left,right),equal=result.status==='equal';
  let draft=null,explanation='';
  if(!equal){
    try{
      M.ensure(!theoremUI.draft,'Finish the current equation draft before starting another.');
      const lhs=Rules.capture(left),rhs=Rules.capture(right);
      for(const op of lhs.steps)if(op.generator){
        const a=M.generator(left,op.generator),b=M.generator(right,op.generator);
        M.ensure(b&&M.same(a.inputs,b.inputs)&&M.same(a.outputs,b.outputs),'The pinned generators must have the same IDs and signatures here.');
      }
      const id=M.id('rule');
      Theory.checkRule(right,{format:Theory.ruleFormat,id,name:'Reference',left:lhs,right:rhs});
      draft={id,name:'',left:lhs,right:rhs};
    }catch(e){explanation=e.message;}
  }
  theoremUI.expected=revision;
  modal('Compare drawings',`<div class="row"><span class="changeKind">Free braided theory</span>
    <strong class="compareResult ${equal?'witness':'unresolved'}">${equal?'Equal':'Unknown'}</strong></div>
    <div class="compareRule"><div><h3>${esc(ref.source||'Pinned')} · r${ref.rev}</h3>${theoryThumb(left)}<small>${esc(left.title)}</small></div>
      <div><h3>Current · r${revision}</h3>${theoryThumb(right)}<small>${esc(right.title)}</small></div></div>
    <p>${esc(result.reason)}</p>
    <p>${equal?'This check uses ordered layers or one supported move.':'Unknown leaves equality open. The check does not use user axioms.'}</p>
    ${draft?'<p>Both drawings have the same ordered boundary. You can take them into a new equation draft. Saving would add an assumption.</p>':
      explanation?`<p class="repair">${esc(explanation)}</p>`:''}
    <div class="actions referenceButtons">${ref.source?btn('close','','Done'):btn('clearPin','','Clear pin')+btn('replacePin','pin','Pin current','','outline')}
    ${draft?btn('useReference','book','Draft equation','','primary'):ref.source?'':btn('close','','Done','','primary')}</div>`);
  dialog.classList.add('rulePreview');
  function current(){
    if(s.revision===revision)return true;
    $('#error').textContent='The live board changed. Reopen the comparison.';return false;
  }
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
