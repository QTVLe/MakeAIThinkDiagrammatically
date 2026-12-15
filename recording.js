'use strict';
var Recording=((M,G,R,J,T)=>{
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
          if(pinned&&M.same(result.document,reverse?before:after)){
            entry.kind='user axiom';entry.reason=J.historyReason(result.axiom.reason,entry.action);entry.axiom=result.axiom;
            entry.label=(entry.action==='undo'?'Undo · ':entry.action==='redo'?'Redo · ':'')+result.axiom.label;
          }
        }catch{/* A modified file cannot manufacture provenance. */}
      }else if(raw.rewrite){
        entry.kind='exploratory';
        try{
          const reversed=entry.action==='undo';
          const result=R.apply(reversed?after:before,[{type:'rewrite',id:raw.rewrite}]);
          if(M.same(result.document,reversed?before:after)){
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
  return {pack,unpack,audit};
})(typeof module==='object'?require('./model.js'):Model,typeof module==='object'?require('./geometry.js'):Geometry,
  typeof module==='object'?require('./rules.js'):Rules,typeof module==='object'?require('./journal.js'):Journal,
  typeof module==='object'?require('./theory.js'):Theory);
if(typeof module==='object')module.exports=Recording;
