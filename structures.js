'use strict';
// Concrete operations and local pattern suggestions. These producers carry
// no proof authority. Kernel.check reconstructs every certified pair.
var Structures=((M,G,D,K,V,T)=>{
  const {ensure,same,node,wire,label,generator,signature,clone}=M;
  const config=d=>K.structures(d.math.structure??K.defaults);
  function configure(d,choice){
    const s=K.structures(choice),out=clone(d);
    // Existing symbols, rules and occurrences never silently change meaning.
    if(same(s,K.defaults))delete out.math.structure;
    else out.math.structure=s;
    try{return M.validate(out);}catch(e){
      throw Error(e.message+' Keep the original options or remove the dependent maps first.');
    }
  }
  function supply(d){
    const used=new Set([...d.math.objects,...d.math.generators,...d.math.nodes,...d.math.wires].map(x=>x.id));
    return prefix=>{
      let j=1;while(used.has(prefix+j))j++;
      used.add(prefix+j);return prefix+j;
    };
  }
  function factory(input){
    let d=input;
    const fresh=supply(d);
    const add=commands=>{d=M.apply(d,commands);};
    function make(prefix,name,inputs,outputs,op){
      const existing=d.math.generators.find(g=>g.op?.kind===op.kind&&g.op.inverse===op.inverse&&g.op.of===op.of&&same(g.inputs,inputs)&&same(g.outputs,outputs));
      if(existing)return existing.id;
      const id=fresh(prefix);
      const base=name.slice(0,52);let caption=base,i=1;
      while(d.math.generators.some(g=>label(d,g.id)===caption))caption=base+'·'+ ++i;
      add({type:'generator',id,label:caption,inputs,outputs,op});return id;
    }
    function dual(id,side='right'){
      const v=D.dual(d,id,side,fresh);add(v.commands);return v.id;
    }
    const rr=id=>dual(dual(id));
    function iso(kind,word,inverse=false){
      const twist=kind==='twist';
      ensure(twist||kind==='pivotal'&&word.length===1,'Choose a twist or pivotal component.');
      const a=word,b=twist?a:[rr(a[0])];
      const desc=(twist?'θ':'j')+'('+word.map(id=>label(d,id)).join(' ⊗ ')+')';
      const maps=[false,true].map(inv=>make(kind,desc+(inv?'⁻¹':''),inv?b:a,inv?a:b,{kind,inverse:inv}));
      if(twist&&word.length===2)for(const x of word)iso('twist',[x]);
      return maps[+inverse];
    }
    function natural(kind,id){
      const f=generator(d,id);
      if(!f||!f.inputs.length||!f.outputs.length||f.op?.kind===kind)return;
      if(kind==='pivotal'&&(f.inputs.length!==1||f.outputs.length!==1))return;
      iso(kind,f.inputs);iso(kind,f.outputs);
      if(kind==='pivotal')make('rr',label(d,id)+'ᴿᴿ',[rr(f.inputs[0])],[rr(f.outputs[0])],{kind:'double-dual',of:id});
    }
    function adjoint(id){
      const f=generator(d,id);ensure(f,'Unknown morphism.');
      if(f.op?.kind==='adjoint')return f.op.of;
      if(f.op?.kind==='twist'&&config(d).unitaryTwist)return iso('twist',f.inputs,!f.op.inverse);
      return make('adj',label(d,id)+'†',f.outputs,f.inputs,{kind:'adjoint',of:id});
    }
    return {get doc(){return d;},fresh,add,dual,iso,natural,adjoint};
  }
  function dagger(d){
    ensure(config(d).dagger,'Enable dagger in Theory first.');
    const {term:start,events}=V.ordered(d),f=factory(d),refs=new Map();
    for(const n of d.math.nodes)if(n.kind==='box')refs.set(n.id,f.adjoint(n.generator));
    // Check the formal result before reflecting any graphics.
    const env=K.signature(V.signature(f.doc.math)),target=K.adjoint(env,start);
    const out=clone(f.doc),m=out.math,geo=out.geometry;
    [m.inputs,m.outputs]=[m.outputs,m.inputs];
    const bounds=G.bounds(d);
    const reflect=bounds?2*bounds.y:0;
    M.clearPositions(m);
    for(const n of m.nodes){
      const b=geo.nodes[n.id];b.y=reflect-b.y;
      if(M.boundary(n))n.kind=n.kind==='input'?'output':'input';
      else if(n.kind==='braid'){n.sign*=-1;n.types.reverse();}
      else{
        n.generator=refs.get(n.id);delete n.pivot;
      }
    }
    for(const w of m.wires){
      [w.from,w.to]=[w.to,w.from];
      const g=geo.wires[w.id];
      g.bends=g.bends.slice().reverse().map(([x,y])=>[x,-y]);
    }
    // A reflected effect becomes a state. The port graph by itself does
    // not locate a state. Recover its cut from the actual adjoint term.
    const links=new Map(m.wires.map(w=>[M.portKey('from',w.from),w.id]));
    const edge=(id,i)=>links.get(M.portKey('from',[id,i]));
    const row=[],front=m.inputs.map(id=>edge(id,0));
    let next=0,inserted=0,initial=true;
    for(const [at,,tag] of K.schedule(env,target)){
      const n=node(out,events[events.length-1-tag].id);
      const {inputs,outputs}=signature(out,n);
      if(inputs.length)initial=false;
      else if(initial){
        const gap=at-inserted;
        ensure(gap>=next&&gap<=m.inputs.length,'Cannot place this state on a common initial row.');
        row.push(...m.inputs.slice(next,gap),n.id);
        next=gap;inserted+=outputs.length;
      }else{
        ensure(front.length,'No wire locates this internal state.');
        n.pivot=front[at]?[front[at],0]:[front[at-1],1];
      }
      front.splice(at,inputs.length,...outputs.map((_,i)=>edge(n.id,i)));
    }
    if(row.length)M.setRow(out,row.concat(m.inputs.slice(next)));
    M.validate(out);
    ensure(K.identical(env,target,V.read(out).term),'The reflected sources need an unsupported order. No change was made.');
    return out;
  }
  function define(d,c){
    const f=factory(d);
    if(c.kind==='adjoint'&&c.ruleId!==undefined){
      ensure(config(d).dagger&&c.generator===undefined,'Use one equation in a dagger theory.');
      const law=T.theory(d).rules.find(r=>r.id===c.ruleId);
      ensure(law,'Choose an existing user equation.');
      const ids=new Set([...law.left.steps,...law.right.steps].filter(op=>op.generator).map(op=>op.generator));
      for(const id of ids)f.adjoint(id);
    }else if(c.kind==='adjoint')f.adjoint(c.generator);
    else if(c.generator)f.natural(c.kind,c.generator);
    else{
      ensure(Array.isArray(c.objects)&&c.objects.length>=1&&c.objects.length<=16,'Choose one to sixteen objects.');
      f.iso(c.kind,c.objects);
    }
    return f.doc;
  }
  function decorate(d,c){
    const {kind,inverse=false}=c;
    ensure(typeof inverse==='boolean'&&['pivotal','twist'].includes(kind),'Choose a component and direction.');
    const w=wire(d,c.wire);ensure(w,'Select one strand.');
    const object=M.portType(d,'from',w.from);
    ensure(object===M.portType(d,'to',w.to),'Resolve the strand type first.');
    const f=factory(d),src=node(d,w.from[0]),dst=node(d,w.to[0]);
    const a=G.port(d,'from',w.from),b=G.port(d,'to',w.to);
    const root=kind==='pivotal'&&inverse?f.dual(f.dual(object,'left'),'left'):object;
    const id=f.iso(kind,[root],inverse),out=generator(f.doc,id).outputs[0];
    if(kind==='pivotal')ensure(dst.kind==='output','A pivotal map changes the output type. Insert it on an outgoing end or use the palette.');
    for(const n of [src,dst]){
      if(n.kind!=='box')continue;
      const g=signature(d,n);
      if(g.bend&&kind==='twist'&&config(d).twist==='ribbon'){
        for(const t of [...g.inputs,...g.outputs])f.iso('twist',[t]);
      }else if(!g.op&&!g.bend)f.natural(kind,g.id);
    }
    const doc=clone(f.doc),moves=[];
    const shortage=128-(b.y-a.y);
    if(shortage>0){
      if(dst.kind==='output'){b.y+=shortage;moves.push({type:'move',id:dst.id,...b});}
      else if(src.kind==='input'){a.y-=shortage;moves.push({type:'move',id:src.id,...a});}
      else throw Error('Separate the two boxes vertically before inserting this map.');
    }
    if(out!==object)node(doc,dst.id).object=out;
    const box=f.fresh('component');
    return M.apply(doc,[...moves,{type:'remove',ids:[w.id]},
      {type:'add',kind:'box',id:box,generator:id,x:(a.x+b.x)/2,y:(a.y+b.y)/2},
      {type:'connect',id:w.id,from:w.from,to:[box,0]},
      {type:'connect',id:f.fresh('link'),from:[box,0],to:w.to}]);
  }
  const handlers={set_structures:(d,c)=>configure(d,c.structure),dagger,define_map:define,decorate};
  function change(d,c,api){
    const out=handlers[c.type](d,c);
    if(['dagger','decorate'].includes(c.type)&&api.sound(d).status==='derived'){
      const check=api.sound(out);ensure(check.status==='derived',check.reason);
    }
    return out;
  }
  const titles={
    'map-inverse':'Cancel inverse components',
    'twist-naturality':'Slide twist through map',
    'pivotal-naturality':'Slide pivotal map',
    balance:'Expand balanced twist',
    ribbon:'Pass twist through bend'
  };
  const reasons={
    'map-inverse':'A component followed by its own inverse is the identity.',
    'twist-naturality':'Naturality of the twist gives θ_Y ∘ f = f ∘ θ_X, also for inverse twists.',
    'pivotal-naturality':'Naturality of j gives j_Y ∘ f = fᴿᴿ ∘ j_X. The object Xᴿᴿ remains distinct from X.',
    balance:'The twist on a tensor is the two individual twists followed by the double braiding. Inverse twists use the inverse crossings.',
    ribbon:'A ribbon twist commutes with duality. Move it to the other leg of this structural turn without changing its sign.'
  };
  function candidates(d){
    if(!d.math.structure)return [];
    const env=K.signature(V.signature(d.math)),all=[],seen=new Set();
    const gens=d.math.generators;
    const find=(kind,inputs,inverse=false)=>gens.find(g=>g.op?.kind===kind&&g.op.inverse===inverse&&same(g.inputs,inputs));
    const rr=f=>gens.find(g=>g.op?.kind==='double-dual'&&g.op.of===f.id);
    function offer(w,ids,xs,reverse=false){
      const id=w.law+':'+ids.join(':')+(reverse?':rev':'');
      if(seen.has(id))return;
      try{
        const pair=K.structural(env,{...w,inputs:xs},xs),m=T.exactRegion(d,pair[+reverse],ids);
        if(!m)return;
        all.push({rule:w.law,id,ids,component:w,direction:reverse?'reverse':'forward',entries:m.entries,
          label:reverse&&w.law==='balance'?'Collect balanced twist':titles[w.law],reason:reasons[w.law]});
        seen.add(id);
      }catch{/* Component absent or local cut unsupported. */}
    }
    const boxes=d.math.nodes.filter(n=>n.kind==='box');
    const from=(n,i=0)=>node(d,d.math.wires.find(w=>w.from[0]===n.id&&w.from[1]===i)?.to[0]);
    const into=(n,i=0)=>node(d,d.math.wires.find(w=>w.to[0]===n.id&&w.to[1]===i)?.from[0]);
    for(const box of boxes){
      const f=signature(d,box),op=f.op;
      if(op?.kind==='twist'&&f.inputs.length===2){
        const l=find('twist',f.inputs.slice(0,1),op.inverse),r=find('twist',f.inputs.slice(1),op.inverse);
        if(l&&r)offer({law:'balance',tensor:f.id,left:l.id,right:r.id},[box.id],f.inputs);
      }
      if(op?.kind==='twist'&&f.inputs.length===1){
        const u=from(box),v=u?.kind==='braid'&&from(u),y=u?.kind==='braid'&&into(u,1);
        if(v?.kind==='braid'&&y?.kind==='box'&&y.id!==box.id&&into(u,0)?.id===box.id&&from(u,1)?.id===v.id){
          const r=signature(d,y),xs=[...f.inputs,...r.inputs],t=find('twist',xs,op.inverse);
          if(t)offer({law:'balance',tensor:t.id,left:f.id,right:r.id},[box.id,y.id,u.id,v.id],xs,true);
        }
      }
      if(f.bend&&env.structure.twist==='ribbon'){
        const cup=f.bend==='cup',xs=cup?f.outputs:f.inputs;
        for(let i=0;i<2;i++){
          const n=cup?from(box,i):into(box,i);
          if(n?.kind!=='box')continue;
          const t=signature(d,n);
          if(t.op?.kind!=='twist')continue;
          const [l,r]=xs.map(x=>find('twist',[x],t.op.inverse));
          if(l&&r)offer({law:'ribbon',turn:f.id,left:l.id,right:r.id},cup?[box.id,n.id]:[n.id,box.id],f.inputs,!!i);
        }
      }
      if(!f.outputs.length)continue;
      const n=from(box);
      if(n?.kind!=='box'||!f.outputs.every((_,i)=>from(box,i)?.id===n.id))continue;
      const g=signature(d,n),ids=[box.id,n.id];
      if(op&&g.op?.kind===op.kind&&['pivotal','twist'].includes(op.kind)&&op.inverse!==g.op.inverse)
        offer({law:'map-inverse',first:f.id,second:g.id},ids,f.inputs);
      if(g.op?.kind==='twist'&&op?.kind!=='twist'){
        const s=find('twist',f.inputs,g.op.inverse);
        if(s)offer({law:'twist-naturality',f:f.id,source:s.id,target:g.id},ids,f.inputs);
      }
      if(op?.kind==='twist'&&g.op?.kind!=='twist'){
        const t=find('twist',g.outputs,op.inverse);
        if(t)offer({law:'twist-naturality',f:g.id,source:f.id,target:t.id},ids,f.inputs,true);
      }
      if(g.op?.kind==='pivotal'&&!g.op.inverse){
        const s=find('pivotal',f.inputs),r=rr(f);
        if(s&&r)offer({law:'pivotal-naturality',f:f.id,source:s.id,target:g.id,rr:r.id},ids,f.inputs);
      }
      if(op?.kind==='pivotal'&&!op.inverse&&g.op?.kind==='double-dual'){
        const h=generator(d,g.op.of),t=find('pivotal',h.outputs);
        if(t)offer({law:'pivotal-naturality',f:h.id,source:f.id,target:t.id,rr:g.id},ids,f.inputs,true);
      }
    }
    return all;
  }
  function replace(d,r,api){
    const env=K.signature(V.signature(d.math)),w=r.component,reverse=r.direction==='reverse';
    const inputs=r.entries.map(id=>M.portType(d,'from',wire(d,id).from));
    const pair=K.structural(env,{...w,inputs},inputs),m=T.exactRegion(d,pair[+reverse],r.ids);
    ensure(m,'The structural match has changed.');
    return T.realize(d,pair[+!reverse],m,api).document;
  }
  function demo(which){
    const base=M.blank('Structures');
    let x=M.apply(base,[
      {type:'object',id:'A',label:'A',color:'#1d9d9d'},
      {type:'object',id:'B',label:'B',color:'#b874e2'},
      {type:'generator',id:'f',label:'f',inputs:['A'],outputs:['B']}]);
    const chosen={...K.defaults};
    if(which==='dagger')chosen.dagger=true;
    else if(which==='pivotal')chosen.pivotal=true;
    else chosen.twist=which==='ribbon'?'ribbon':'balanced';
    x=configure(x,chosen);
    const f=factory(x),op=(generator,at=0)=>({at,generator});
    let side,title;
    if(which==='ribbon'){
      const turn=D.structure(f.doc,'A','right');f.add(turn.commands);
      const left=f.iso('twist',['A']);f.iso('twist',[turn.other]);
      side={inputs:['A',turn.other],steps:[op(left),op(turn.cap)],outputs:[]};title='Ribbon duality';
    }else if(which==='balance'){
      const t=f.iso('twist',['A','B']);
      side={inputs:['A','B'],steps:[op(t)],outputs:['A','B']};title='Balanced tensor twist';
    }else if(which==='dagger'){
      side={inputs:['A','B'],steps:[op('f'),{at:0,sign:1}],outputs:['B','B']};title='Dagger and unitary braiding';
    }else if(which==='inverse'){
      const t=f.iso('twist',['A']),u=f.iso('twist',['A'],true);
      side={inputs:['A'],steps:[op(t),op(u)],outputs:['A']};title='Twist and inverse';
    }else{
      ensure(['pivotal','twist'].includes(which),'Unknown example.');
      f.natural(which,'f');
      const t=f.iso(which,['B']);
      side={inputs:['A'],steps:[op('f'),op(t)],outputs:generator(f.doc,t).outputs};
      title=which==='pivotal'?'Pivotal naturality':'Twist naturality';
    }
    return T.drawSide(f.doc,side,title,160);
  }
  return Object.freeze({config,configure,define,decorate,dagger,candidates,replace,demo,change,titles,reasons,handles:c=>Object.hasOwn(handlers,c.type)});
})(...(typeof module==='object'?[require('./model.js'),require('./geometry.js'),require('./duals.js'),require('./kernel.js'),require('./verification.js'),require('./theory.js')]:[Model,Geometry,Duals,Kernel,Verification,Theory]));
if(typeof module==='object')module.exports=Structures;
