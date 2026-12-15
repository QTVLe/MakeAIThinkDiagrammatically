'use strict';
var Journal = ((M,G)=>{
  const classify=(before,after)=>{
    if(G.inspect(after).issues.some(i=>!['open'].includes(i.code)))return 'exploratory';
    return M.same(before.math,after.math)&&M.same(before.theory,after.theory)?'geometry':'construction';
  };
  const historyReason=(reason,action)=>reason&&action==='undo'?'Undo restores the earlier drawing. The original justification follows. '+reason:reason;
  const start=doc=>({doc:M.validate(doc),revision:0,past:[],future:[],events:[]});
  const summary=c=>({
    place_state:c.at===null?'Clear state position':'Place state in gap '+(c.at+1),
    define_rule:c.replace?'Edit user axiom':'Define user axiom',remove_rule:'Remove user axiom',rename_theory:'Name theory',merge_theory:'Import theory',edit_generator:'Edit generator',delete_symbol:'Delete symbol',
    object:'Define object',generator:'Define morphism',style:'Edit symbol',add:'Place '+c.kind,
    connect:'Connect wire',move:'Move selection',reshape:'Shape wire',pull:'Pull wire',flip:'Flip crossing',types:'Change crossing types',
    remove:'Delete selection',order:'Reorder boundary',title:'Rename diagram',load:c.source==='history'?'Restore history snapshot':c.source==='tensor'?'Place beside · tensor':c.source==='compose'?'Attach below · composition':'Open diagram'
  }[c.type]||'Edit diagram');
  function batchLabel(commands){
    const added=commands.filter(c=>c.type==='add'),links=commands.filter(c=>c.type==='connect');
    if(added.length===1&&added[0].kind==='braid'&&links.length===4&&commands.some(c=>c.type==='remove'))return added[0].sign===1?'Mark crossing · left over':'Mark crossing · left under';
    if(!added.length&&links.length===1&&commands.some(c=>c.type==='remove'))return 'Reconnect wire';
    if(!added.length&&links.length===1&&commands.some(c=>c.type==='types'))return 'Connect wire to braid';
    if(added.length===1&&added[0].kind==='box'&&links.length===2&&commands.some(c=>c.type==='remove'))return 'Insert morphism on a wire';
    if(added.length===links.length&&added.length&&added.every(c=>['input','output'].includes(c.kind)))return added.length===1?'Connect boundary':'Complete boundaries';
    if(commands.length>1&&commands.every(c=>['move','reshape'].includes(c.type)))return 'Arrange drawing';
    return summary(commands[0]);
  }
  function dispatch(s,action,actor='human',compute=M.apply) {
    M.ensure(action.revision===s.revision,'Stale revision. Read the current diagram before editing.');
    const before=s.doc;
    let after,kind,label,reason,rewrite,axiom,commands=action.commands;
    const history=['undo','redo'].includes(action.type);
    if(history){
      const undo=action.type==='undo',stack=undo?s.past:s.future,entry=stack.at(-1);
      M.ensure(entry,'Nothing to '+action.type);
      after=undo?entry.before:entry.after;
      axiom=entry.axiom;rewrite=entry.rewrite;kind=entry.kind;label=(undo?'Undo · ':'Redo · ')+entry.label;reason=historyReason(entry.reason,action.type);
      (undo?s.future:s.past).push(stack.pop());
    }else{
      M.ensure(action.type==='edit' && Array.isArray(commands) && commands.length>0,'No edit commands');
      const result=compute(before,commands);
      const isDoc=result.format==='weave/1';
      after=isDoc?result:result.document;
      M.validate(after);
      const checked=isDoc?null:result.checked;
      axiom=isDoc?undefined:result.axiom;
      kind=axiom?'user axiom':checked?'verified':classify(before,after);
      reason=axiom?.reason||checked?.reason;
      label=axiom?.label||checked?.label||batchLabel(commands);
      if(M.same(before,after))return s;
    }
    const event={revision:s.revision+1,at:Date.now(),actor,label,kind,reason,before,after,axiom,
      rewrite:history?rewrite:kind==='verified'?commands[0].id:undefined,
      duration:Math.min(30000,Math.max(0,Number(action.duration)||0)),action:action.type};
    if(!history){s.past.push(event);s.future=[];}
    s.doc=after;s.revision++;s.events.push(event);
    if(s.past.length>150)s.past.shift();
    if(s.events.length>180)s.events.shift();
    return s;
  }
  return {start,dispatch,classify,historyReason};
})(typeof module==='object'?require('./model.js'):Model,typeof module==='object'?require('./geometry.js'):Geometry);
if(typeof module==='object')module.exports=Journal;
