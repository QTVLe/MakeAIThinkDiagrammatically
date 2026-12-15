'use strict';
// Read-only local re-execution of the exact proposed commands. Nothing is
// committed until the human accepts the same proposal at the same revision.
function inspectProposal(){
  const proposal=live?.proposal;
  if(!proposal||playing||gesture)return;
  if(proposal.changesAssumptions)return live.reviewAssumption();
  try{
    M.ensure(proposal.revision===s.revision,'The proposal has expired.');
    const events=[];
    if(proposal.steps){
      const journal=J.start(s.doc);journal.revision=s.revision;
      for(const [i,step] of proposal.steps.entries()){
        const old=journal.revision;
        J.dispatch(journal,step.action,'ai',Rules.apply);
        const event=journal.events.at(-1);
        M.ensure(journal.revision===old+1&&event.kind===step.kind,'Could not reproduce step '+(i+1)+'.');
        events.push({...event,message:step.message,duration:step.duration,pause:step.pause,focus:step.ids});
      }
      M.ensure(M.same(journal.doc,proposal.doc),'The proposed endpoint changed.');
    }else{
      events.push({...proposal,before:s.doc,after:proposal.doc});
    }
    const n=events.length;
    const counts=new Map();
    for(const {kind}of events)counts.set(kind,1+(counts.get(kind)||0));
    let index=0;
    live.reviewDialog=proposal.id;
    const current=()=>live?.proposal?.id===proposal.id&&live.reviewDialog===proposal.id&&s.revision===proposal.revision;
    modal('Review proposal',`<div data-review-plan>
      <div class="proposalCounts">${[...counts].map(([kind,count])=>`<span class="${esc(kind)}">${count} ${esc(kind)} step${count===1?'':'s'}</span>`).join('')}</div>
      <div class="reviewNav">
        <button type="button" class="outline" id="prevProposed" aria-label="Previous proposed step">${icon('undo')}</button>
        <label for="selectProposed" class="sr">Choose a proposed step</label>
        <select id="selectProposed">${events.map((e,i)=>`<option value="${i}">${i+1} / ${n} · ${esc(e.label)}</option>`).join('')}</select>
        <button type="button" class="outline" id="nextProposed" aria-label="Next proposed step">${icon('redo')}</button>
      </div>
      <div id="proposedStep" aria-live="polite"></div>
      <div class="actions">${btn('close','','Later')}${btn('reject','close','Reject','','danger')}
        <button type="button" class="primary" id="approvePlan">${icon('check')}Apply ${n===1?'change':'all '+n+' steps'}</button>
      </div></div>`);
    dialog.classList.add('rulePreview');
    const draw=()=>{
      const e=events[index];
      const label=e.kind==='verified'?'Verified in the free braided theory':e.kind==='user axiom'?'User axiom':
        e.kind==='geometry'?'Geometry':e.kind==='construction'?'Construction':'Exploratory';
      const why=e.reason||({
        geometry:'The ordered diagram and user axioms stay unchanged.',
        construction:'This changes the board or its definitions. No equality is asserted.',
        exploratory:'This operation leaves a drawing issue. No equality is asserted.'
      })[e.kind]||'';
      const touched=(a,b)=>allKeys(a).filter(k=>!M.same(isKey(a,k),isKey(b,k))||
        !M.same(a.geometry.nodes[k]||a.geometry.wires[k],b.geometry.nodes[k]||b.geometry.wires[k]));
      const before=e.axiom?.ids||e.focus||touched(e.before,e.after);
      const after=e.axiom?.added||touched(e.after,e.before);
      const warnings=G.inspect(e.after).issues;
      $('#prevProposed').disabled=index===0;$('#nextProposed').disabled=index===n-1;
      $('#selectProposed').value=String(index);
      $('#proposedStep').innerHTML=`<div class="row"><div class="meta"><span class="${esc(e.kind)}">${label}</span></div>
        <small>${e.duration?((e.duration/1000)+' s · '+(e.pause||0)/1000+' s pause'):'Proposed edit'}</small></div>
        <div class="compareRule"><div><h3>${index?'After step '+index:'Current drawing'}</h3>${theoryThumb(e.before,before)}</div>
          <div><h3>After step ${index+1}</h3>${theoryThumb(e.after,after)}</div></div>
        ${why?`<p>${esc(why)}</p>`:''}
        ${warnings.length?`<p class="repair">${esc(warnings[0].message)}</p>`:''}
        ${e.message&&e.message!==why?`<p class="agentNote"><strong>Agent note</strong> · ${esc(e.message)}</p>`:''}`;
    };
    $('#selectProposed').onchange=e=>{index=+e.target.value;draw();};
    $('#prevProposed').onclick=()=>{if(index>0){index--;draw();}};
    $('#nextProposed').onclick=()=>{if(index<n-1){index++;draw();}};
    $('#approvePlan').onclick=()=>{
      if(!current()){$('#error').textContent='Proposal expired. Check the current drawing.';return;}
      live.acceptProposal();
    };
    draw();
  }catch(e){message('Could not inspect this proposal. '+e.message,5000);}
}
