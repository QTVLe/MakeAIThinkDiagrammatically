'use strict';
// Finite data over literal symbols. No user evaluators, callbacks or implicit rewriting.
var Theory=((M,G)=>{
  const cuts=typeof module==='object'?require('./cuts.js'):Cuts;
  const {ensure,same,clone,node,wire,signature,portType,boundary,label}=M;
  const theoryFormat='weave-theory/1',ruleFormat='weave-rule/1',libraryFormat='weave-library/1';
  const defaults=()=>({format:theoryFormat,name:'My theory',rules:[]});
  const theory=d=>d.theory||defaults();
  const symbol=k=>typeof k==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(k)&&!(k in Object.prototype);
  const properName=x=>typeof x==='string' && x.trim()===x && x.length>0 && x.length<=64 && !/[\x00-\x1f]/.test(x);
  const identity=inputs=>({inputs:[...inputs],steps:[],outputs:[...inputs]});
  const directionOK=x=>x==='forward'||x==='reverse';
  function fields(o,allowed,where){
    ensure(o && Object.getPrototypeOf(o)===Object.prototype,where+' must be a data object.');
    for(const k of Object.keys(o))ensure(allowed.includes(k),'Unsupported field in '+where+' · '+k);
    for(const k of allowed)ensure(Object.hasOwn(o,k),'Missing '+k+' in '+where+'.');
  }
  const checkTypes=(d,ts)=>ensure(Array.isArray(ts)&&ts.every(k=>d.math.objects.some(o=>o.id===k)),'A rule refers to an unknown object.');
  function operation(d,front,step){
    ensure(step&&typeof step==='object','Missing typed step.');
    const isBox=Object.hasOwn(step,'generator');
    fields(step,isBox?['at','generator']:['at','sign'],'rule step');
    const {at}=step;
    ensure(Number.isSafeInteger(at)&&at>=0&&at<=front.length,'Invalid position in a rule.');
    let inputs,outputs;
    if(isBox){
      const gen=M.generator(d,step.generator);ensure(gen,'A rule refers to an unknown generator.');
      ({inputs,outputs}=gen);
    }else{
      ensure(step.sign===1||step.sign===-1,'A braid needs an explicit sign of +1 or −1.');
      inputs=front.slice(at,at+2);outputs=[...inputs].reverse();
      ensure(inputs.length===2,'A braid requires two adjacent strands.');
    }
    ensure(same(front.slice(at,at+inputs.length),inputs),
      `Step at strand ${at+1} needs ${M.nameList(d,inputs)}. Check the port order.`);
    return {inputs,outputs};
  }
  function compile(d,side){
    fields(side,['inputs','steps','outputs'],'rule side');
    checkTypes(d,side.inputs);checkTypes(d,side.outputs);
    ensure(Array.isArray(side.steps)&&side.steps.length<=256,'A rule side can contain up to 256 generating steps.');
    const front=[...side.inputs],ops=[],rows=[];
    let row=null,minimum=0;
    for(const step of side.steps){
      const {inputs,outputs}=operation(d,front,step);
      if(!inputs.length)ensure(!ops.length&&(!front.length||outputs.length),'A source alongside other strands must be a state in the first step. Use one explicit input gap.');
      if(!row || step.at<minimum || !row.ops.at(-1)?.outputs.length){
        row={ops:[],inputs:front.length,outputs:0,height:60};rows.push(row);
      }
      const op={...step,index:ops.length,original:step.at+row.inputs-front.length,inputs,outputs};
      ops.push(op);row.ops.push(op);
      front.splice(step.at,inputs.length,...outputs);
      row.outputs=front.length;row.height=Math.max(row.height,step.generator?60:105);
      minimum=step.at+outputs.length;
    }
    ensure(same(front,side.outputs),'Rule outputs do not follow from the specified operations.');
    return {ops,rows};
  }
  function append(d,side,step){
    const {inputs,outputs}=operation(d,side.outputs,step),t=clone(side);
    t.outputs.splice(step.at,inputs.length,...outputs);t.steps.push(clone(step));compile(d,t);
    return t;
  }
  function checkRule(d,r){
    fields(r,['format','id','name','left','right'],'equation');
    ensure(r.format===ruleFormat,'Unsupported equation version. Expected '+ruleFormat+'.');
    ensure(symbol(r.id)&&properName(r.name),'Use a valid identifier and a name of 1–64 characters.');
    compile(d,r.left);compile(d,r.right);
    for(const side of ['inputs','outputs']){
      const l=r.left[side],q=r.right[side];
      ensure(same(l,q),`Ordered ${side} differ. Left has ${M.nameList(d,l)}. Right has ${M.nameList(d,q)}.`);
    }
    const code=side=>side.steps.map(op=>[op.at,op.generator??op.sign]);
    ensure(!same(code(r.left),code(r.right)),'Both sides have the same steps. Change one side first.');
    for(const side of [r.left,r.right])ensure(side.steps.length||side.inputs.length,'A bare tensor unit has no concrete match. Give both sides a wire or generator.');
    return r;
  }
  function validate(d){
    const t=d.theory;
    if(t===undefined)return d;
    fields(t,['format','name','rules'],'theory');
    ensure(t.format===theoryFormat,'Unsupported theory version. Expected '+theoryFormat+'.');
    ensure(properName(t.name) && Array.isArray(t.rules),'A named theory needs a list of rules.');
    ensure(t.rules.length<=256,'A workspace holds up to 256 equations.');
    const ids=new Set(),names=new Set();
    for(const r of t.rules){
      checkRule(d,r);
      ensure(!ids.has(r.id)&&!names.has(r.name),'Rule names and IDs must be unique.');
      ids.add(r.id);names.add(r.name);
    }
    return d;
  }
  function library(d){
    const t=theory(d);
    return clone({format:libraryFormat,name:t.name,...(d.math.structure?{structure:d.math.structure}:{}),objects:d.math.objects.map(o=>({id:o.id,...(o.dual?{dual:o.dual}:{}),label:label(d,o.id),color:M.color(d,o.id)})),
      generators:d.math.generators.map(g=>({id:g.id,...(g.bend?{bend:g.bend}:{}),...(g.op?{op:g.op}:{}),label:label(d,g.id),inputs:g.inputs,outputs:g.outputs})),rules:t.rules});
  }
  function readLibrary(data){
    fields(data,['format','name','objects','generators','rules',...(Object.hasOwn(data,'structure')?['structure']:[])],'theory library');
    ensure(data.format===libraryFormat,'Expected '+libraryFormat+'.');
    ensure(Array.isArray(data.objects)&&Array.isArray(data.generators),'Invalid signature lists.');
    const cs=[];
    for(const o of data.objects){fields(o,['id','label','color',...(o.dual?['dual']:[])],'object');ensure(typeof o.color==='string','Invalid color');cs.push({type:'object',...o});}
    for(const g of data.generators){fields(g,['id','label','inputs','outputs',...(g.bend?['bend']:[]),...(g.op?['op']:[])],'generator');cs.push({type:'generator',...g});}
    const base=M.blank('Untitled');
    if(Object.hasOwn(data,'structure'))base.math.structure=clone(data.structure);
    const d=M.apply(base,cs);
    d.theory=clone({format:theoryFormat,name:data.name,rules:data.rules});
    return validate(d);
  }
  function blankLike(d,title='Untitled',withTheory=true){
    const t=M.blank(title);
    if(d.math.structure)t.math.structure=clone(d.math.structure);
    t.math.objects=clone(d.math.objects);t.math.generators=clone(d.math.generators);
    t.geometry.labels=clone(d.geometry.labels);
    if(withTheory&&d.theory)t.theory=clone(d.theory);
    return t;
  }
  function mergeLibrary(d,data){
    const source=readLibrary(data),cs=[];
    ensure(!source.math.structure||matchesBasis(source.math.structure,d.math.structure),'Review the different structures by opening this as a new board.');
    for(const [kind,list] of [['object',source.math.objects],['generator',source.math.generators]])for(const def of list){
      const old=d.math[kind+'s'].find(x=>x.id===def.id);
      if(old)ensure(same(old,def)&&label(d,old.id)===label(source,old.id),'A symbol ID means something different in this theory. Open as a new board instead.');
      else cs.push({type:kind,...def,...source.geometry.labels[def.id]});
    }
    const out=M.apply(d,cs);out.theory=out.theory||{...defaults(),name:data.name};
    for(const r of source.theory.rules){
      const old=out.theory.rules.find(q=>q.id===r.id);
      if(old)ensure(same(old,r),'A different equation already uses this ID.');
      else out.theory.rules.push(clone(r));
    }
    return validate(out);
  }
  function indexGraph(d){
    const incoming=new Map(),outgoing=new Map();
    for(const w of d.math.wires){incoming.set(w.to.join(':'),w);outgoing.set(w.from.join(':'),w);}
    const at=(k,i)=>outgoing.get(k+':'+i);
    const source=d.math.nodes.find(n=>n.kind==='box'&&!signature(d,n).inputs.length);
    return {incoming,at,source,initial:d.math.inputs.map(k=>at(k,0)),from:w=>portType(d,'from',w.from)};
  }
  function startsWithSource(d,side){
    const g=side.steps[0]?.generator;
    return !!g && M.generator(d,g).inputs.length===0;
  }
  // A position is relative to the original ordered boundary. For local laws
  // containing a state we only accept contiguous blocks of this boundary.
  function topOffset(idx,front){
    if(!front.length)return idx.initial.length?-1:0;
    const start=idx.initial.indexOf(front[0]);
    return start>=0&&front.every((w,i)=>idx.initial[start+i]===w)?start:-1;
  }
  function sourcePosition(idx,front){
    const base=topOffset(idx,front);
    if(base<0||!idx.source)return -1;
    const pos=(idx.source.sourceAt??0)-base;
    return pos<0||pos>front.length?-1:pos;
  }
  function stepOf(n,at){return n.kind==='box'?{at,generator:n.generator}:{at,sign:n.sign};}
  function fits(front,n,at,count){
    for(let i=0;i<count;i++)if(front[at+i]?.to[0]!==n.id||front[at+i].to[1]!==i)return false;
    return true;
  }
  // Move all necessary ancestors before the cut. Independent boxes stay in their lanes.
  function cutFor(d,idx,inner,entries){
    const needed=new Set(),todo=entries.map(w=>w.from[0]);
    while(todo.length){
      const k=todo.pop(),n=node(d,k);
      ensure(!inner.has(k),'The selection leaves and re-enters itself. Include the intervening boxes.');
      if(boundary(n)||needed.has(k))continue;
      needed.add(k);
      signature(d,n).inputs.forEach((_,i)=>todo.push(idx.incoming.get(k+':'+i).from[0]));
    }
    const front=[...idx.initial],src=idx.source;
    if(src&&src.sourceAt!==undefined&&!inner.has(src.id)){
      // Normal cuts are below a declared source and cannot skip its outputs.
      front.splice(src.sourceAt,0,...signature(d,src).outputs.map((_,i)=>idx.at(src.id,i)));
      needed.delete(src.id);
    }
    while(needed.size){
      let advanced=false;
      for(const k of needed){
        const n=node(d,k),s=signature(d,n),pos=s.inputs.length?front.findIndex(w=>w.to[0]===k&&w.to[1]===0):0;
        if(pos<0||!fits(front,n,pos,s.inputs.length))continue;
        front.splice(pos,s.inputs.length,...s.outputs.map((_,i)=>idx.at(k,i)));
        needed.delete(k);advanced=true;
      }
      ensure(advanced,'The selected region has no ordered input cut.');
    }
    if(!entries.length)return [];
    const keys=new Set(entries.map(w=>w.id));
    const lo=front.findIndex(w=>keys.has(w.id)),block=front.slice(lo,lo+entries.length);
    ensure(lo>=0&&block.length===entries.length&&block.every(w=>keys.has(w.id)),'Selection skips a strand. Include the intervening wire or choose a connected region.');
    return block;
  }
  function capture(d,selection,api){
    const graph=api.sound(d);
    ensure(graph.status==='derived',graph.reason||'Complete and type-check the drawing first.');
    const keys=new Set(selection);
    if(!keys.size){
      ensure(graph.steps.length||graph.domain.length,'Place at least one generator or an identity before capturing.');
      const side={inputs:graph.domain,outputs:graph.codomain,steps:graph.steps.map(s=>stepOf(node(d,s.id),s.offset))};
      compile(d,side);return clone(side);
    }
    for(const k of keys)ensure(node(d,k)||wire(d,k),'The selection has changed. Select again.');
    const inner=new Set(d.math.nodes.filter(n=>!boundary(n)&&keys.has(n.id)).map(n=>n.id)),idx=indexGraph(d);
    const entries=d.math.wires.filter(w=>!inner.has(w.from[0])&&(inner.has(w.to[0])||keys.has(w.id)||keys.has(w.from[0])||keys.has(w.to[0])));
    const front=cutFor(d,idx,inner,entries),side=identity(front.map(idx.from));
    const pending=new Set(inner);
    while(pending.size){
      let advanced=false;
      for(const {id}of graph.steps){
        if(!pending.has(id))continue;
        const n=node(d,id),s=signature(d,n),pos=s.inputs.length?front.findIndex(w=>w.to[0]===id&&w.to[1]===0):sourcePosition(idx,front);
        if(!s.inputs.length)ensure(pos>=0,'Capture the state with the contiguous top inputs around its chosen position.');
        if(pos<0||!fits(front,n,pos,s.inputs.length))continue;
        side.steps.push(stepOf(n,pos));front.splice(pos,s.inputs.length,...s.outputs.map((_,i)=>idx.at(id,i)));
        pending.delete(id);advanced=true;
      }
      ensure(advanced,'Capture a region with every intermediate wire and box.');
    }
    side.outputs=front.map(idx.from);
    ensure(side.inputs.length||side.steps.length,'Select boxes or a wire.');
    compile(d,side);return side;
  }
  function matchBlock(d,idx,side,block,ruleId,direction){
    if(!same(block.map(idx.from),side.inputs))return null;
    const front=[...block],ids=[],wires=new Set(block.map(w=>w.id));
    for(const step of side.steps){
      const f=front[step.at];
      const source=step.generator&&M.generator(d,step.generator).inputs.length===0;
      if(source&&sourcePosition(idx,front)!==step.at)return null;
      const n=source?idx.source:f&&node(d,f.to[0]);
      if(!n||boundary(n)||ids.includes(n.id))return null;
      if(step.generator?n.kind!=='box'||n.generator!==step.generator:n.kind!=='braid'||n.sign!==step.sign)return null;
      const s=signature(d,n);
      if(!fits(front,n,step.at,s.inputs.length))return null;
      const outputs=s.outputs.map((_,i)=>idx.at(n.id,i));
      front.splice(step.at,s.inputs.length,...outputs);
      ids.push(n.id);outputs.forEach(w=>wires.add(w.id));
    }
    if(!same(front.map(idx.from),side.outputs))return null;
    const entries=block.map(w=>w.id),exits=front.map(w=>w.id);
    const key=[ruleId,direction,entries.join(','),ids.join(',')].join('/');
    return {key,ruleId,direction,ids,wires:[...wires],entries,exits};
  }
  function adjointRule(d,rule){
    const K=typeof module==='object'?require('./kernel.js'):Kernel;
    const V=typeof module==='object'?require('./verification.js'):Verification;
    const env=K.signature(V.signature(d.math));
    const left=K.adjoint(env,rule.left),right=K.adjoint(env,rule.right);
    compile(d,left);compile(d,right);
    return {...rule,left,right};
  }
  function find(d,ruleId,direction,selection,api){
    ensure(directionOK(direction),'Choose a direction explicitly.');
    const original=theory(d).rules.find(v=>v.id===ruleId);ensure(original,'Unknown equation.');
    const r=api.adjoint?adjointRule(d,original):original;
    const graph=api.sound(d);ensure(graph.status==='derived',graph.reason);
    const source=direction==='forward'?r.left:r.right;
    const idx=indexGraph(d),keys=new Set(selection||[]),results=[],seen=new Set();
    const sourceFirst=startsWithSource(d,source),otherFirst=startsWithSource(d,direction==='forward'?r.right:r.left);
    if(otherFirst&&!sourceFirst&&idx.source)return [];
    const marked=[...keys].filter(k=>node(d,k)&&!boundary(node(d,k)));
    const inSelection=m=>!keys.size || (marked.length
      ? m.ids.length&&m.ids.every(k=>keys.has(k))
      : m.ids.length?m.wires.some(k=>keys.has(k)):m.wires.every(k=>keys.has(k)));
    const accept=block=>{
      if((sourceFirst||otherFirst)&&topOffset(idx,block)<0)return;
      const key=block.map(w=>w.id).join(',');
      if(seen.has(key))return;
      seen.add(key);
      const m=matchBlock(d,idx,source,block,ruleId,direction);
      if(m && inSelection(m)){
        if(idx.source?.sourceAt!==undefined&&!sourceFirst){
          let cut;
          try{cut=cutFor(d,idx,new Set(m.ids),block);}catch{return;}
          if(!same(cut.map(w=>w.id),m.entries))return;
        }
        ensure(results.length<256,'More than 256 occurrences fit. Select one region and choose Selection only.');
        results.push(api.adjoint?{...m,key:'dagger/'+m.key,adjoint:true}:m);
      }
    };
    if(!source.inputs.length){
      if(!idx.initial.length)accept([]);
    }else{
      const front=[...idx.initial],n=source.inputs.length;
      const scan=()=>{for(let i=0;i<=front.length-n;i++)accept(front.slice(i,i+n));};
      scan();
      if(sourceFirst||otherFirst)return results;
      for(const step of graph.steps){
        front.splice(step.offset,step.inputs.length,...step.outputs.map((_,i)=>idx.at(step.id,i)));scan();
      }
      if(keys.size){
        const inner=new Set([...keys].filter(k=>node(d,k)&&!boundary(node(d,k))));
        const entries=d.math.wires.filter(w=>!inner.has(w.from[0])&&(inner.has(w.to[0])||keys.has(w.id)));
        if(entries.length===n){
          let explicit;
          try{explicit=cutFor(d,idx,inner,entries);}catch{}
          if(explicit)accept(explicit);
        }
      }
      // Also search staggered tensor factors unless the selection already
      // identifies every entering wire of a concrete match.
      const exactSelection=keys.size && results.some(m=>m.ids.length===marked.length&&m.entries.every(k=>keys.has(k)));
      if(!exactSelection)cuts.extra(d,source,idx,cutFor,keys,accept);
    }
    return results;
  }
  function fresh(d){
    const used=new Set([...d.math.objects,...d.math.generators,...d.math.nodes,...d.math.wires].map(x=>x.id));
    let i=0;
    return prefix=>{let k;do k=prefix+(++i);while(used.has(k));used.add(k);return k;};
  }
  const span=(rows,gap)=>rows.reduce((n,r)=>n+r.height,0)+gap*Math.max(0,rows.length-1);
  // Materialize an expression between two cuts. Live occurrences outside this
  // region retain their IDs. New IDs are chosen deterministically for replay.
  function weave(d,rows,inlets,outlets,next,layout){
    const {x,y,pitch,gap}=layout;
    let top=y-span(rows,gap)/2;
    const commands=[],front=inlets.map(w=>({from:w.from,id:w.id})),added=[];
    const claimed=new Set();
    const link=(segment,to,preferred)=>{
      const id=[segment.id,preferred].find(k=>k&&!claimed.has(k))||next('link');
      claimed.add(id);
      const prev=wire(d,id);
      const bends=prev&&same(prev.from,segment.from)&&same(prev.to,to)?d.geometry.wires[id].bends:[];
      commands.push({type:'connect',id,from:segment.from,to,bends});
    };
    for(const row of rows){
      for(const op of row.ops){
        const k=layout.reuseBox&&op.generator?layout.reuseBox:next(op.generator?'box':'cross');
        const pre=op.original+(op.inputs.length-row.inputs)/2;
        const post=op.at+(op.outputs.length-row.outputs)/2;
        const cx=x+(op.outputs.length?op.inputs.length?(pre+post)*.5:post:pre)*pitch;
        commands.push({type:'add',id:k,x:cx,y:top+row.height/2,...(op.generator?
          {kind:'box',generator:op.generator}:{kind:'braid',types:op.inputs,sign:op.sign,width:pitch,height:row.height})});
        if(!op.inputs.length&&inlets.length)commands.push({type:'place_state',id:k,at:(layout.startAt??0)+op.at});
        const consumed=front.splice(op.at,op.inputs.length,...op.outputs.map((_,i)=>({from:[k,i]})));
        consumed.forEach((segment,i)=>link(segment,[k,i]));
        added.push(k);
      }
      top+=row.height+gap;
    }
    ensure(front.length===outlets.length,'The replacement has a different output count.');
    front.forEach((p,i)=>link(p,outlets[i].to,outlets[i].id));
    return {commands,added};
  }
  function drawSide(d,side,title='Rule side',pitch=130){
    const {rows}=compile(d,side),next=fresh(d),gap=64;
    const h=Math.max(76,span(rows,gap)/2+72);
    const body=blankLike(d,title,false);
    const inlets=[],outlets=[],cs=[];
    for(const sideName of ['input','output']){
      const ts=side[sideName+'s'];
      ts.forEach((object,i)=>{
        const id=next(sideName),input=sideName==='input';
        cs.push({type:'add',kind:sideName,id,object,x:(i-(ts.length-1)/2)*pitch,y:input?-h:h});
        if(input)inlets.push({id:next('entry'),from:[id,0]});
        else outlets.push({id:next('exit'),to:[id,0]});
      });
    }
    const layout=weave(body,rows,inlets,outlets,next,{x:0,y:0,pitch,gap});
    return M.apply(body,[...cs,...layout.commands]);
  }
  function resolve(d,c,api){
    const {ruleId,direction,match}=c;
    const original=theory(d).rules.find(a=>a.id===ruleId);
    ensure(original&&directionOK(direction),'Choose a named rule and an explicit direction.');
    ensure(typeof match==='string' && match.length,'Choose a concrete match before applying an equation.');
    const adjoint=match.startsWith('dagger/'),key=adjoint?match.slice(7):match;
    const r=adjoint?adjointRule(d,original):original;
    const parts=key.split('/');
    ensure(parts.length===4 && parts[0]===r.id&&parts[1]===direction,'The selected match belongs to a different rule or direction.');
    const graph=api.sound(d);ensure(graph.status==='derived',graph.reason);
    const entry=parts[2]?parts[2].split(',').map(k=>wire(d,k)):[];
    ensure(entry.every(Boolean),'The selected wires no longer exist. Find matches again.');
    const source=direction==='forward'?r.left:r.right,other=direction==='forward'?r.right:r.left;
    const ids=parts[3]?parts[3].split(','):[],idx=indexGraph(d);
    ensure(entry.length===source.inputs.length&&(!entry.length?!idx.initial.length:true),'Invalid input cut for this equation.');
    const block=cutFor(d,idx,new Set(ids),entry);
    const exact=matchBlock(d,idx,source,block,ruleId,direction);
    ensure(exact&&exact.key===key,'The chosen match has changed. Find matches again.');
    return {r:original,other,exact,adjoint};
  }
  // Resolve a literal region for a built-in law. Inputs must form a simultaneous
  // ordered cut, and the named nodes must exhaust the synthesized source word.
  function exactRegion(d,side,ids){
    try{
      compile(d,side);
      const idx=indexGraph(d),inner=new Set(ids);
      if(inner.size!==ids.length)return null;
      const entries=d.math.wires.filter(w=>!inner.has(w.from[0])&&inner.has(w.to[0]));
      const block=cutFor(d,idx,inner,entries);
      const m=matchBlock(d,idx,side,block,'builtin','forward');
      return m && m.ids.length===inner.size && m.ids.every(k=>inner.has(k))?m:null;
    }catch{return null;}
  }
  function realize(d,other,m,api,reuseBox=null){
    const inlets=m.entries.map(k=>wire(d,k)),outlets=m.exits.map(k=>wire(d,k));
    const sources=inlets.map(w=>G.port(d,'from',w.from)),targets=outlets.map(w=>G.port(d,'to',w.to));
    const {rows}=compile(d,other),geo=d.geometry.nodes;
    let startAt=0;
    if(startsWithSource(d,other)){
      const idx=indexGraph(d);
      startAt=topOffset(idx,inlets);
      ensure(startAt>=0,'A replacement containing a state must start at the input boundary.');
      ensure(!idx.source||m.ids.includes(idx.source.id),'Only one state can have a declared position on this board.');
    }
    const region=m.ids.map(k=>geo[k]),area=region.length?region:[...sources,...targets];
    const mid=axis=>(Math.max(...area.map(b=>b[axis]))+Math.min(...area.map(b=>b[axis])))/2;
    const x=mid('x'),y=mid('y');
    const head=sources.length?Math.max(...sources.map(p=>p.y)):y-300;
    const foot=targets.length?Math.min(...targets.map(p=>p.y)):y+300;
    ensure(foot>head,'The outside ports overlap vertically. Separate the upper and lower context first.');
    const spacing=ps=>ps.length>1?Math.abs(ps.at(-1).x-ps[0].x)/(ps.length-1):0;
    const pitch=Math.max(106,Math.min(205,spacing(sources)||spacing(targets)||128));
    const remove={type:'remove',ids:[...m.ids,...m.wires]};
    let error='';
    function accepts(after){
      const check=api.sound(after);
      if(check.status!=='derived'){error=check.reason;return false;}
      ensure(same(after.math.inputs,d.math.inputs)&&same(after.math.outputs,d.math.outputs),'Boundary ordering would change.');
      ensure(!same(api.sound(d).canonical,check.canonical),'The same ordered diagram would be recreated. No step is needed.');
      return true;
    }
    if(api.fit){
      // Try the local strand layout before allocating whole diagram rows.
      const {commands,added}=weave(d,rows,inlets,outlets,fresh(d),{x,y,pitch,gap:0,reuseBox,startAt});
      const fitted=api.fit(M.apply(d,[remove,...commands]),added);
      if(fitted&&accepts(fitted))return {document:fitted,added,shifted:[]};
    }
    const omit=new Set(m.ids);
    // A checked block slide may need more vertical room. Keep independent
    // tensor factors exactly in place, including manually shaped wires.
    const downstream=new Set(outlets.map(w=>w.to[0]));
    if(reuseBox){
      const next=new Map();
      for(const w of d.math.wires){
        if(!next.has(w.from[0]))next.set(w.from[0],[]);
        next.get(w.from[0]).push(w.to[0]);
      }
      for(const id of downstream)for(const target of next.get(id)||[])downstream.add(target);
    }
    const crossX=[...sources,...targets];
    const outerX=crossX.length?crossX.reduce((s,p)=>s+p.x,0)/crossX.length:x;
    for(const [gap,step,center] of [[52,pitch,x],[28,112,x],[52,146,outerX],[30,188,x]]){
      const length=span(rows,gap),expand=rows.length?Math.max(0,length+64-(foot-head)):0;
      const cy=rows.length?G.clamp(y,head+32+length/2,foot+expand-32-length/2):y;
      const cmds=[remove];
      const shifted=[];
      if(expand>0)for(const n of d.math.nodes){
        const p=geo[n.id];if(omit.has(n.id)||p.y<foot||reuseBox&&!downstream.has(n.id))continue;
        cmds.push({type:'move',id:n.id,x:p.x,y:p.y+expand});shifted.push(n.id);
      }
      const {commands,added}=weave(d,rows,inlets,outlets,fresh(d),{x:center,y:cy,pitch:step,gap,reuseBox,startAt});
      // Preserve a manual exterior bend whenever the new route remains valid.
      const shaped=commands.filter(v=>v.type==='connect' && d.geometry.wires[v.id]?.bends.length);
      for(const keep of shaped.length?[true,false]:[false]){
        for(const v of shaped)v.bends=keep?d.geometry.wires[v.id].bends:[];
        const after=M.apply(d,[...cmds,...commands]);
        if(!accepts(after))continue;
        return {document:after,added,shifted,smoothed:!keep&&shaped.length>0};
      }
    }
    throw Error('The match is exact, but the replacement needs more room. Move neighboring pieces apart. '+error);
  }
  // A rule ID locates an equation. Its exact typed contents are the assumption.
  // Preserve strand order and signs, normalize JSON field and signature order,
  // and leave display names, colors and unrelated symbols out of the comparison.
  const basisFormat='weave-assumption/1';
  function basis(d,r){
    const used=new Set();
    const side=x=>({
      inputs:[...x.inputs],
      steps:x.steps.map(step=>{
        if(Object.hasOwn(step,'generator')){
          used.add(step.generator);
          return {at:step.at,generator:step.generator};
        }
        return {at:step.at,sign:step.sign};
      }),
      outputs:[...x.outputs]
    });
    const left=side(r.left),right=side(r.right);
    const generators=[...used].sort().map(id=>{
      const g=M.generator(d,id);
      return {id,inputs:[...g.inputs],outputs:[...g.outputs],...(g.bend?{bend:g.bend}:{}),...(g.op?{op:g.op}:{})};
    });
    const structured=d.math.generators.some(g=>g.op||g.bend)||d.math.objects.some(o=>o.dual)||d.math.structure;
    const extra=structured?{environment:(typeof module==='object'?require('./verification.js'):Verification).signature(d.math)}:{};
    return {format:basisFormat,ruleFormat:r.format,ruleId:r.id,left,right,generators,...extra};
  }
  // Compare only against a freshly derived, shallow schema. No hash or
  // editable name can confer authority, even if a recording is hand-edited.
  function matchesBasis(value,expected){
    if(typeof expected!=='object'||!expected)return value===expected;
    if(!value||typeof value!=='object'||Array.isArray(value)!==Array.isArray(expected))return false;
    const keys=Object.keys(expected);
    return Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k)&&matchesBasis(value[k],expected[k]));
  }
  // Keep the original full environment for recording validation. For the
  // live status compare exactly the definitions reachable from the axiom,
  // including primal object levels and the source of each derived map.
  function dependencies(d,r){
    const V=typeof module==='object'?require('./verification.js'):Verification;
    const sig=V.signature(d.math),defs=new Map(sig.generators.map(g=>[g.id,g]));
    const objects=new Set([...r.left.inputs,...r.left.outputs]);
    const used=new Set([...r.left.steps,...r.right.steps].flatMap(s=>s.generator?[s.generator]:[]));
    for(const id of used){
      const g=defs.get(id);
      for(const x of [...g.inputs,...g.outputs])objects.add(x);
      if(g.op?.of)used.add(g.op.of);
    }
    for(const o of sig.objects)if(typeof o!=='string'&&objects.has(o.id))objects.add(o.base);
    const K=typeof module==='object'?require('./kernel.js'):Kernel;
    return {equation:V.assumption(r),structure:sig.structure||K.defaults,
      objects:sig.objects.filter(o=>objects.has(o.id??o)),generators:sig.generators.filter(g=>used.has(g.id))};
  }
  function assumption(event,live){
    if(!event.axiom||event.kind!=='user axiom')return null;
    const a=event.axiom,source=event.action==='undo'?event.after:event.before;
    const rule=theory(source).rules.find(r=>r.id===a.ruleId);
    if(!rule)return {status:'invalid'};
    const original=basis(source,rule);
    if(Object.hasOwn(a,'basis')&&!matchesBasis(a.basis,original))return {status:'invalid'};
    const current=live&&theory(live).rules.find(r=>r.id===rule.id);
    const status=!live?'recorded':!current?'missing':same(dependencies(source,rule),dependencies(live,current))?'current':'changed';
    return {status,source,rule,basis:original,current};
  }
  function replace(d,c,api){
    fields(c,['type','ruleId','direction','match'],'rule application');
    const {r,other,exact:m,adjoint}=resolve(d,c,api);
    const {document,added,shifted,smoothed}=realize(d,other,m,api);
    const direction=c.direction==='forward'?'left to right':'right to left';
    const reason=`${adjoint?'Dagger of user axiom':'User axiom'} “${r.name}” · ${direction}. The ordered boundary was checked. This step assumes the equation recorded in ${theory(d).name}.`;
    return {document,axiom:{...clone(c),...(adjoint?{adjoint:true}:{}),name:r.name,basis:basis(d,r),reason,ids:m.ids,entries:m.entries,exits:m.exits,
      added,shifted,smoothed,label:r.name+(adjoint?' †':'')+' · '+(c.direction==='forward'?'L → R':'R → L')}};
  }
  const custom=new Set(['define_rule','remove_rule','apply_rule','rename_theory','merge_theory','edit_generator','delete_symbol']);
  function change(d,c,api){
    if(c.type==='apply_rule')return replace(d,c,api);
    if(c.type==='merge_theory')return mergeLibrary(d,c.library);
    const a=clone(d),m=a.math;
    if(c.type==='edit_generator'){
      let gen=M.generator(a,c.id);
      ensure(gen&&!gen.bend&&!gen.op,'Structural maps have fixed signatures.');
      checkTypes(a,c.inputs);checkTypes(a,c.outputs);
      const changed=!same(gen.inputs,c.inputs)||!same(gen.outputs,c.outputs)||
        ['inputs','outputs'].some(key=>c.slots?.[key]?.some((old,j)=>old!==j));
      if(changed){
        const bound=m.generators.some(g=>g.op?.of===gen.id)||theory(a).rules.some(r=>[r.left,r.right].some(side=>side.steps.some(op=>op.generator===gen.id)));
        const ids=new Set(m.nodes.filter(n=>n.generator===gen.id).map(n=>n.id));
        if(bound){
          // Equations keep their old, literal generator and its stable ID.
          // Every visible occurrence migrates together to the edited symbol.
          ensure(symbol(c.newId)&&!M.generator(a,c.newId),'A referenced equation needs a distinct generator ID for the edited signature.');
          let i=1,name;
          const base=label(a,c.id).slice(0,44);
          do{name=base+' (original'+(i===1?'':' '+i)+')';i++;}while(m.generators.some(x=>label(a,x.id)===name)||name===c.label);
          a.geometry.labels[c.newId]=clone(a.geometry.labels[c.id]);
          a.geometry.labels[c.id].label=name;
          gen={...clone(gen),id:c.newId};m.generators.push(gen);
          for(const id of ids)node(a,id).generator=c.newId;
        }
        const dropped=new Set();
        for(const [side,key] of [['from','outputs'],['to','inputs']]){
          const old=gen[key],next=c[key];
          const slots=c.slots?.[key]??next.map((_,j)=>j<old.length?j:null);
          const used=slots.filter(i=>i!==null);
          ensure(slots.length===next.length&&new Set(used).size===used.length&&used.every(i=>Number.isSafeInteger(i)&&i>=0&&i<old.length),'Bad port correspondence.');
          for(const w of m.wires){
            const [k,i]=w[side];if(!ids.has(k))continue;
            const j=slots.indexOf(i);
            if(j<0)dropped.add(w.id);
            else w[side]=[k,j];
          }
        }
        m.wires=m.wires.filter(w=>{
          if(!dropped.has(w.id))return true;
          delete a.geometry.wires[w.id];return false;
        });
        if(m.initialRow&&ids.size&&(!gen.inputs.length!==!c.inputs.length))M.clearPositions(m);
        gen.inputs=clone(c.inputs);gen.outputs=clone(c.outputs);
        for(const id of ids){
          if(gen.inputs.length||!gen.outputs.length)delete node(a,id).sourceAt;
          if(gen.inputs.length)delete node(a,id).pivot;
        }
      }
      const result=M.apply(a,{type:'style',id:gen.id,label:c.label});
      if(changed)for(const n of result.math.nodes.filter(n=>n.generator===gen.id)){
        for(const port of M.ports(result,n)){
          const t=M.tip(result,port.side,port.p);if(!t)continue;
          const p=G.port(result,port.side,port.p);
          t.n.object=port.type;
          Object.assign(result.geometry.nodes[t.n.id],{x:p.x,y:p.y+(port.side==='to'?-40:40)});
        }
      }
      return result;
    }
    if(c.type==='delete_symbol'){
      const obj=m.objects.find(o=>o.id===c.id),gen=M.generator(a,c.id);
      ensure(obj||gen,'Unknown symbol.');
      ensure(!m.nodes.some(n=>n.object===c.id||n.generator===c.id||n.types?.includes(c.id)),'This symbol is used on the board.');
      if(obj)ensure(!m.generators.some(g=>g.inputs.includes(c.id)||g.outputs.includes(c.id)),'This object is used in a generator.');
      const list=obj?m.objects:m.generators;
      list.splice(list.indexOf(obj||gen),1);delete a.geometry.labels[c.id];
      return M.validate(a);
    }
    a.theory=theory(a);
    if(c.type==='define_rule'){
      const rule=clone(c.rule);checkRule(a,rule);
      const pos=a.theory.rules.findIndex(r=>r.id===rule.id);
      ensure((pos>=0)===(c.replace===true),pos>=0?'Rule already exists. Edit it explicitly.':'Rule was removed.');
      if(pos>=0)a.theory.rules[pos]=rule;else a.theory.rules.push(rule);
    }else if(c.type==='remove_rule'){
      const i=a.theory.rules.findIndex(r=>r.id===c.id);ensure(i>=0,'Unknown equation.');
      a.theory.rules.splice(i,1);
    }else if(c.type==='rename_theory')a.theory.name=c.name;
    else throw Error('Unsupported theory command.');
    return M.validate(a);
  }
  return {ruleFormat,theoryFormat,libraryFormat,basisFormat,basis,matchesBasis,assumption,theory,defaults,identity,append,compile,checkRule,validate,library,readLibrary,mergeLibrary,blankLike,
    capture,find,adjointRule,drawSide,exactRegion,realize,replace,change,isCustom:c=>custom.has(c.type)};
})(typeof module==='object'?require('./model.js'):Model,typeof module==='object'?require('./geometry.js'):Geometry);
if(typeof module==='object')module.exports=Theory;
