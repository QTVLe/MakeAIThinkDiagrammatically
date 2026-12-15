'use strict';
var Journal = ((M,G)=>{
  const verify=typeof module==='object'?require('./verification.js'):Verification;
  const classify=(before,after)=>{
    if(G.inspect(after).issues.some(i=>!['open'].includes(i.code)))return 'exploratory';
    return M.same(before.math,after.math)&&M.same(before.theory,after.theory)?'geometry':'construction';
  };
  const historyReason=(reason,action)=>reason&&action==='undo'?'Undo restores the earlier drawing. The original justification follows. '+reason:reason;
  // A document at rest has one left-to-right order. Raw pointer frames and
  // imported evidence stay separate until a construction has been accepted.
  function reconcile(d){
    const change=G.orderChange(d);
    if(!change)return null;
    const {next,ids}=change,m=d.math;
    let drawn=M.apply(d,next);
    const row=M.sourceRow(d);
    if(row&&M.sources(d).length&&!M.same(m.inputs,next.inputs)){
      let i=0;
      M.setRow(drawn,row.map(k=>m.inputs.includes(k)?next.inputs[i++]:k));
    }
    drawn=M.completeRow(M.validate(drawn));
    // The only implicit repair is a complete tensor of parallel identity
    // strands with the SAME object words. A labelled box, braid or scalar
    // can distinguish equal-typed slots. Those always require a choice.
    const links=new Map(m.wires.map(w=>[w.from[0],w.to[0]]));
    const safe=m.nodes.every(M.boundary)&&m.inputs.length===m.outputs.length&&
      m.wires.length===m.inputs.length&&next.inputs.every((k,i)=>links.get(k)===next.outputs[i])&&
      ['inputs','outputs'].every(side=>m[side].every((k,i)=>M.node(d,k).object===M.node(d,next[side][i]).object))&&
      !G.inspect(drawn).issues.length&&verify.inspect(drawn).valid;
    if(safe)return {safe,drawn,next,ids};
    // A legacy file may instead keep its stored mathematics. Permute only
    // endpoint x coordinates. No reconnection, relabelling or hidden braid.
    const kept=M.clone(d);
    for(const side of ['inputs','outputs'])m[side].forEach((k,i)=>{
      kept.geometry.nodes[k].x=d.geometry.nodes[next[side][i]].x;
    });
    return {safe,drawn,next,ids,kept:M.completeRow(kept)};
  }
  function recover(doc,session){
    const d=M.finish(M.validate(doc)),plan=reconcile(d);
    if(!plan)return M.completeRow(d);
    if(plan.safe)return plan.drawn;
    if(session)session.reviewOrder=plan.drawn;
    return plan.kept;
  }
  function start(doc){
    const session={revision:0,past:[],future:[],events:[]};
    session.doc=recover(doc,session);
    return session;
  }
  function prepare(before,result,action){
    if(result.format!=='weave/1'){
      M.ensure(!G.orderChange(result.document),'This move would put the endpoints out of order.');
      return result.document;
    }
    const {commands}=action;
    let after=M.finish(result,before);
    const plan=reconcile(after);
    if(plan){
      M.ensure(!commands.some(c=>c.type==='order'),'The requested order does not match the endpoint positions. Move and order them together.');
      if(!plan.safe&&!M.same(plan.next,action.acceptOrder)){
        const err=Error('These endpoints would trade places. Preview the change on the canvas or include the matching order command in this edit.');
        err.boundary={...plan,original:after};
        throw err;
      }
      after=plan.drawn;
    }
    const placing=commands.some(c=>['place_state','position_state','order_sources'].includes(c.type));
    if(!placing&&(commands.some(c=>c.type==='load')||!M.same(before.math,after.math)))after=M.completeRow(after);
    return after;
  }
  const summary=c=>({
    position_state:c.order?'Place state in initial row':'Place state '+c.side+' of strand',
    order_sources:'Set initial tensor order',place_state:c.at===null?'Clear state position':'Place state in gap '+(c.at+1),
    define_rule:c.replace?'Edit user axiom':'Define user axiom',remove_rule:'Remove user axiom',rename_theory:'Name theory',merge_theory:'Import theory',edit_generator:'Edit generator',delete_symbol:'Delete symbol',
    set_structures:'Choose structures',define_map:'Define structural maps',dagger:'Take dagger',decorate:c.kind==='twist'?'Insert twist':'Insert pivotal map',
    object:'Define object',generator:'Define morphism',style:'Edit symbol',add:'Place '+c.kind,
    draw_bends:'Draw a folded strand',pull_braid:'Shape crossing',shape_turn:'Shape a bend',join_duals:'Join adjacent dual ends',specialize:'Create a typed variant',curve:'Change curve style',bend_wire:c.around?'Continue rotation · '+c.around:'Bend strand · '+c.mode,connect:'Connect wire',move:'Move selection',reshape:'Shape wire',pull:'Pull wire',flip:'Flip crossing',types:'Change crossing types',
    remove:'Delete selection',order:'Reorder boundary',title:'Rename diagram',load:c.source==='history'?'Restore history snapshot':c.source==='tensor'?'Place beside · tensor':c.source==='compose'?'Attach below · composition':'Open diagram'
  }[c.type]||'Edit diagram');
  function batchLabel(commands){
    const added=commands.filter(c=>c.type==='add'),links=commands.filter(c=>c.type==='connect');
    if(added.length>1&&added.every(c=>c.kind==='braid')&&links.length===2+2*added.length)return 'Mark '+added.length+' crossings · '+added.map(c=>c.sign===1?'+':'−').join(' ');
    if(added.length===1&&added[0].kind==='braid'&&links.length===4&&commands.some(c=>c.type==='remove'))return added[0].sign===1?'Mark crossing · left over':'Mark crossing · left under';
    if(!added.length&&links.length===1&&commands.some(c=>c.type==='remove'))return 'Reconnect wire';
    if(!added.length&&links.length===1&&commands.some(c=>c.type==='types'))return 'Connect wire to braid';
    if(added.length===1&&added[0].kind==='box'&&links.length===2&&commands.some(c=>c.type==='remove'))return 'Insert morphism on a wire';
    if(added.length===links.length&&added.length&&added.every(c=>['input','output'].includes(c.kind)))return added.length===1?'Connect boundary':'Complete boundaries';
    if(commands.length>1&&commands.every(c=>['move','reshape','shape_turn'].includes(c.type)))return 'Arrange drawing';
    return summary(commands[0]);
  }
  function dispatch(s,action,actor='human',compute=M.apply) {
    M.ensure(action.revision===s.revision,'Stale revision. Read the current diagram before editing.');
    const before=s.doc;
    let after,kind,label,reason,rewrite,axiom,proof,commands=action.commands;
    const history=['undo','redo'].includes(action.type);
    if(history){
      const undo=action.type==='undo',stack=undo?s.past:s.future,entry=stack.at(-1);
      M.ensure(entry,'Nothing to '+action.type);
      after=undo?entry.before:entry.after;
      M.ensure(!G.orderChange(after),'This older snapshot needs its endpoint order reviewed. Open it from history.');
      axiom=entry.axiom;rewrite=entry.rewrite;kind=entry.kind;label=(undo?'Undo · ':'Redo · ')+entry.label;reason=historyReason(entry.reason,action.type);
      if(entry.proof){
        proof=undo?verify.reverse(entry.proof):entry.proof;
        verify.bind(proof,before,after,kind);
      }else M.ensure(!['verified','user axiom'].includes(kind),'Missing evidence. Reopen the recording to recheck this step.');
      (undo?s.future:s.past).push(stack.pop());
    }else{
      M.ensure(action.type==='edit' && Array.isArray(commands) && commands.length>0,'No edit commands');
      const result=compute(before,commands);
      const isDoc=result.format==='weave/1';
      after=prepare(before,result,action);
      M.validate(after);
      const checked=isDoc?null:result.checked;
      axiom=isDoc?undefined:result.axiom;
      kind=axiom?'user axiom':checked?'verified':classify(before,after);
      if(axiom||checked){
        M.ensure(!axiom!==!checked && result.proof,'A verified edit requires one independent witness.');
        proof=result.proof;
        const resultCheck=verify.bind(proof,before,after,kind);
        M.ensure(resultCheck.trace.length===1,'Expected one certified step.');
        const item=resultCheck.trace[0],law=checked?.rule==='block-naturality'?'naturality':checked?.rule;
        M.ensure(axiom?item.law===(axiom.adjoint?'dagger-axiom':'axiom')&&item.id===axiom.ruleId&&item.reverse===(axiom.direction==='reverse'):item.law===law,'Provenance does not match this proof.');
      }
      reason=axiom?.reason||checked?.reason;
      label=axiom?.label||checked?.label||(action.acceptOrder?'Change endpoint order':batchLabel(commands));
      if(M.same(before,after))return s;
    }
    const event={revision:s.revision+1,at:Date.now(),actor,label,kind,reason,before,after,axiom,proof,
      rewrite:history?rewrite:kind==='verified'?commands[0].id:undefined,
      duration:Math.min(30000,Math.max(0,Number(action.duration)||0)),action:action.type};
    if(!history){s.past.push(event);s.future=[];}
    delete s.reviewOrder;
    s.doc=after;s.revision++;s.events.push(event);
    if(s.past.length>150)s.past.shift();
    if(s.events.length>180)s.events.shift();
    return s;
  }
  return {start,dispatch,classify,historyReason,recover,prepare,reconcile};
})(typeof module==='object'?require('./model.js'):Model,typeof module==='object'?require('./geometry.js'):Geometry);
if(typeof module==='object')module.exports=Journal;
