'use strict';
var Recording=((M,G,R,J,T)=>{
  const verify=typeof module==='object'?require('./verification.js'):Verification;
  const number=(n,fallback=0,max=30000)=>Number.isFinite(n)?Math.min(max,Math.max(0,n)):fallback;
  const text=x=>typeof x==='string'?x.slice(0,700):'';
  function recordedAxiom(e){
    const a=e.axiom;
    // Older journals have the full source snapshot but no separate basis.
    // Keep an existing claim intact so re-export cannot repair a forged one.
    if(!a||Object.hasOwn(a,'basis'))return a;
    const recorded=T.assumption(e);
    return recorded?.basis?{...a,basis:recorded.basis}:a;
  }
  function audit(events,live){
    const steps=[];
    events.forEach((event,index)=>{
      const witness=T.assumption(event,live);
      if(witness)steps.push({index,...witness});
    });
    return {steps,historical:steps.filter(x=>x.status!=='current')};
  }
  function pack(events) {
    M.ensure(events.length,'No recorded steps');
    return {format:'weave-recording/1',initial:events[0].before,
      steps:events.map(e=>{
        const {after,actor,label,kind,revision,action,at,duration,rewrite,reason,animation,caption}=e;
        return {revision,actor,label,kind,action,at,duration,rewrite,reason,animation,axiom:recordedAxiom(e),caption,after};
      })};
  }
  function unpack(data){
    M.ensure(data?.format==='weave-recording/1' && Array.isArray(data.steps) && data.steps.length>0 && data.steps.length<=1000,'Expected a Weave recording of 1 to 1000 steps');
    let before=M.validate(data.initial);
    return data.steps.map((raw,i)=>{
      const after=M.validate(raw.after);
      const entry={revision:number(raw.revision,i+1,Number.MAX_SAFE_INTEGER),before,after,actor:raw.actor==='ai'?'ai':'human',
        at:number(raw.at,0,Number.MAX_SAFE_INTEGER),duration:number(raw.duration),action:['undo','redo'].includes(raw.action)?raw.action:'edit',
        label:text(raw.label)||'Recorded step',kind:J.classify(before,after)};
      if(typeof raw.caption==='string'&&raw.caption.trim())entry.caption=text(raw.caption).trim();
      if(raw.animation)entry.animation={duration:number(raw.animation.duration,500,6000),pause:number(raw.animation.pause,500,15000),message:text(raw.animation.message)};
      // Files carry snapshots, never authority to certify a transformation.
      // Keep downgraded steps exploratory on re-export. One move can
      // have one witness, never a mixture of assumption and free law.
      if(raw.kind==='exploratory'||raw.axiom&&raw.rewrite)entry.kind='exploratory';
      else if(raw.axiom){
        entry.kind='exploratory';
        try{
          const {ruleId,direction,match}=raw.axiom,reverse=entry.action==='undo';
          const result=R.apply(reverse?after:before,{type:'apply_rule',ruleId,direction,match});
          const pinned=!Object.hasOwn(raw.axiom,'basis')||T.matchesBasis(raw.axiom.basis,result.axiom.basis);
          if(pinned&&raw.axiom.adjoint===result.axiom.adjoint&&M.same(result.document,reverse?before:after)){
            entry.proof=reverse?verify.reverse(result.proof):result.proof;
            verify.bind(entry.proof,before,after,'user axiom');
            entry.kind='user axiom';entry.reason=J.historyReason(result.axiom.reason,entry.action);entry.axiom=result.axiom;
            entry.label=(entry.action==='undo'?'Undo · ':entry.action==='redo'?'Redo · ':'')+result.axiom.label;
          }
        }catch{/* A modified file cannot manufacture provenance. */}
      }else if(raw.rewrite){
        entry.kind='exploratory';
        try{
          const reversed=entry.action==='undo';
          const source=reversed?after:before,target=reversed?before:after;
          const command={type:'rewrite',id:raw.rewrite};
          let result=R.apply(source,command);
          // Older block slides used full rows for braids. Reconstruct that
          // exact placement too, with the same graph and certificate checks.
          if(result.checked.rule==='block-naturality'&&!M.same(result.document,target)){
            result=R.apply(source,{...command,layout:'rows'});
          }
          if(M.same(result.document,target)){
            entry.proof=reversed?verify.reverse(result.proof):result.proof;
            verify.bind(entry.proof,before,after,'verified');
            entry.kind='verified';entry.reason=J.historyReason(result.checked.reason,entry.action);entry.rewrite=raw.rewrite;
            entry.label=(entry.action==='undo'?'Undo · ':entry.action==='redo'?'Redo · ':'')+result.checked.label;
          }
        }catch{/* The snapshots can still be viewed as an exploratory step. */}
      }
      if(entry.kind==='exploratory'&&(raw.axiom||raw.rewrite))entry.label='Unconfirmed recorded move';
      before=after;
      return entry;
    });
  }
  // Read local session snapshots with the same scepticism as dropped files.
  // Old sessions have no proof field. Regenerate it from the actual edit.
  function restore(s){
    // Earlier editions allowed bare ports. Upgrade only live snapshots.
    // Imported recordings are still audited against the original raw data.
    delete s.reviewOrder;
    s.doc=J.recover(s.doc,s);
    for(const name of ['past','future','events']){
      s[name]=s[name].map(e=>{
        const changed=G.orderChange(M.validate(e.before))||G.orderChange(M.validate(e.after));
        const clean=unpack(pack([{...e,before:J.recover(e.before),after:J.recover(e.after),
          ...(changed?{kind:'exploratory',rewrite:undefined,axiom:undefined,label:'Recovered endpoint order'}:{})}]))[0];
        if(['verified','user axiom'].includes(e.kind)&&!clean.proof){
          clean.kind='exploratory';clean.label='Unconfirmed recorded move';
        }
        return clean;
      });
    }
    return s;
  }
  function chain(events,live,from){
    M.ensure(events.length,'There are no recorded moves yet.');
    let first=events.length;
    while(first>0){
      const e=events[first-1];
      if(from!==undefined&&e.revision<=from)break;
      if(!['geometry','verified','user axiom'].includes(e.kind))break;
      first--;
    }
    const slice=events.slice(first);
    M.ensure(slice.length,'Apply a checked move first. Construction starts a fresh calculation.');
    M.ensure(from===undefined||slice[0].revision===from+1,'This interval crosses an unverified edit or lost history.');
    const proofs=[],revisions=[];
    let previous=null;
    for(const e of slice){
      if(previous)M.ensure(e.revision===previous.revision+1&&M.same(previous.after,e.before),'Discontinuous history.');
      previous=e;
      if(e.kind==='geometry'){
        M.ensure(M.same(e.before.math,e.after.math)&&M.same(e.before.theory,e.after.theory)&&!G.inspect(e.after).issues.length,'Geometry changed the graph or drawing status.');
        continue;
      }
      M.ensure(e.proof,'A recorded step has no evidence.');
      verify.bind(e.proof,e.before,e.after,e.kind);
      proofs.push(e.proof);revisions.push(e.revision);
    }
    const proof=verify.join(proofs);
    const audit=verify.against(proof,live);
    return {proof,audit,revisions,from:slice[0].revision-1,to:slice.at(-1).revision};
  }
  // A reference must be exactly the stored left endpoint. Matching a
  // revision number from a different room or replay is insufficient.
  function between(events,left,right,from,to){
    try{
      if(!Number.isInteger(from)||from<0||from>=to)return null;
      const start=events.find(e=>e.revision===from+1);
      if(!start||!M.same(start.before,left)||!M.same(events.at(-1).after,right))return null;
      if(G.inspect(left).issues.length||G.inspect(right).issues.length)return null;
      const seq=chain(events,right,from);
      if(seq.to!==to||!seq.audit.current||!verify.against(seq.proof,left).atStart)return null;
      return seq;
    }catch{return null;}
  }
  return {pack,unpack,audit,restore,chain,between};
})(typeof module==='object'?require('./model.js'):Model,typeof module==='object'?require('./geometry.js'):Geometry,
  typeof module==='object'?require('./rules.js'):Rules,typeof module==='object'?require('./journal.js'):Journal,
  typeof module==='object'?require('./theory.js'):Theory);
if(typeof module==='object')module.exports=Recording;
