'use strict';
// No DOM dependencies. The browser, local server and tests use this exact port graph.
var Model = (() => {
  const clone = d => structuredClone(d);
  const id = (prefix='n') => prefix + '_' + crypto.randomUUID().replaceAll('-','').slice(0,13);
  const ensure = (ok, reason='Invalid diagram') => { if (!ok) throw new Error(reason); };
  const validId = x => typeof x==='string' && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(x) && !(x in Object.prototype);
  const labelOK = s => typeof s==='string' && s.trim().length>0 && s.length<=64 && !/[\u0000-\u001f]/.test(s);
  const validNum = x => Number.isFinite(x) && Math.abs(x)<=1e6;
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const label = (d,k) => d.geometry.labels[k]?.label ?? k;
  const validColor = s => typeof s==='string'&&/^#[0-9a-f]{6}$/i.test(s);
  const color = (d,k) => validColor(d.geometry.labels[k]?.color)?d.geometry.labels[k].color:'#596376';
  const nameList = (d,ids) => ids.map(k=>label(d,k)).join(' ⊗ ') || 'I';
  const node = (d,k) => d.math.nodes.find(n=>n.id===k);
  const wire = (d,k) => d.math.wires.find(w=>w.id===k);
  const generator = (d,k) => d.math.generators.find(g=>g.id===k);
  function signature(d,n) {
    switch(n.kind) {
      case 'input': return {inputs:[],outputs:[n.object]};
      case 'output': return {inputs:[n.object],outputs:[]};
      case 'box': return generator(d,n.generator);
      case 'braid': return {inputs:n.types,outputs:[...n.types].reverse()};
      default: throw new Error('Unknown node kind');
    }
  }
  const portKey = (side,p) => `${side}:${p[0]}:${p[1]}`;
  const portType = (d,side,p) => signature(d,node(d,p[0]))[side==='from'?'outputs':'inputs'][p[1]];
  const boundary = n => n.kind==='input' || n.kind==='output';
  const ports = (d,n) => {
    const s=signature(d,n);
    return [...s.inputs.map((t,i)=>({side:'to',p:[n.id,i],type:t})), ...s.outputs.map((t,i)=>({side:'from',p:[n.id,i],type:t}))];
  };
  function blank(title='Untitled') {
    return {format:'weave/1',title,math:{objects:[],generators:[],nodes:[],wires:[],inputs:[],outputs:[]},
      geometry:{labels:{},nodes:{},wires:{}}};
  }
  function validate(d) {
    ensure(d?.format==='weave/1' && labelOK(d.title),'Expected a Weave v1 drawing with a title');
    const m=d.math, g=d.geometry, ids=new Set(), types=new Set(), taken=new Set();
    ensure(m && g && ['objects','generators','nodes','wires','inputs','outputs'].every(k=>Array.isArray(m[k])),'Missing graph lists');
    ensure(['labels','nodes','wires'].every(k=>g[k] && Object.getPrototypeOf(g[k])===Object.prototype),'Missing geometry');
    function claim(k) {
      ensure(validId(k) && !ids.has(k),'Invalid or duplicate identifier');
      ids.add(k);
    }
    function checkLabel(k) {
      ensure(labelOK(g.labels[k]?.label),'Missing or invalid label');
      if(Object.hasOwn(g.labels[k],'color'))ensure(validColor(g.labels[k].color),'Use a six-digit hex color');
    }
    const checkTypes = ts => ensure(Array.isArray(ts) && ts.every(t=>types.has(t)),'Unknown object in a signature');
    for (const o of m.objects) {
      claim(o.id);checkLabel(o.id);types.add(o.id);
      ensure(validColor(g.labels[o.id].color),'Use a six-digit hex color');
    }
    for (const a of m.generators) {
      claim(a.id);checkLabel(a.id);checkTypes(a.inputs);checkTypes(a.outputs);
    }
    for (const n of m.nodes) {
      claim(n.id);
      if (boundary(n)) ensure(types.has(n.object),'Unknown boundary object');
      else if(n.kind==='braid') {
        checkTypes(n.types);
        ensure(n.types.length===2 && [1,-1].includes(n.sign),'A crossing needs two objects and a sign');
      } else ensure(n.kind==='box' && generator(d,n.generator),'Unknown generating morphism');
      if(Object.hasOwn(n,'pivot')){
        ensure(n.kind==='box'&&!signature(d,n).inputs.length&&!Object.hasOwn(n,'sourceAt')&&
          Array.isArray(n.pivot)&&n.pivot.length===2&&validId(n.pivot[0])&&[0,1].includes(n.pivot[1]),'A placed state needs a wire and a side.');
      }
      if(Object.hasOwn(n,'sourceAt')){
        ensure(n.kind==='box'&&!signature(d,n).inputs.length&&signature(d,n).outputs.length,
          'Only a zero-input state with an output has an input gap.');
        ensure(m.inputs.length>0&&Number.isSafeInteger(n.sourceAt)&&n.sourceAt>=0&&n.sourceAt<=m.inputs.length,'Invalid state position.');
      }
      const b=g.nodes[n.id];
      ensure(b && [b.x,b.y,b.width,b.height].every(validNum) && b.width>=0 && b.height>=0,'Bad node geometry');
      if(Object.hasOwn(b,'tip'))ensure(boundary(n)&&b.tip===true,'Only a boundary may be a short end.');
      if(Object.hasOwn(b,'contact'))ensure(n.kind==='braid'&&b.contact===true,'A point crossing requires an explicit braid.');
      if(Object.hasOwn(b,'apex'))ensure(n.kind==='box'&&signature(d,n).bend&&b.apex===true,'Only a structural turn can join two legs at an extremum.');
      if (!boundary(n)) ensure(b.width>=32 && b.height>=24,'Box or crossing is too small');
    }
    for (const side of ['input','output']) {
      const list=m[side+'s'];
      ensure(new Set(list).size===list.length && list.length===m.nodes.filter(n=>n.kind===side).length &&
        list.every(k=>node(d,k)?.kind===side),'Bad boundary order');
    }
    for (const w of m.wires) {
      claim(w.id);
      for (const s of ['from','to']) {
        const p=w[s];
        ensure(Array.isArray(p) && p.length===2 && node(d,p[0]) && Number.isInteger(p[1]) &&
          p[1]>=0 && portType(d,s,p),'Unknown port');
        const key=portKey(s,p);
        ensure(!taken.has(key),'Port already connected. Disconnect the wire first.');
        taken.add(key);
      }
      const bends=g.wires[w.id]?.bends;
      ensure(Array.isArray(bends) && (bends.length===0 || bends.length===47) &&
        bends.every(b=>Array.isArray(b) && b.length===2 && b.every(validNum)),'Bad bend data');
    }
    // Reject dangling geometry too, so a later insert cannot revive stale offsets.
    for (const [k,list] of Object.entries({nodes:m.nodes,wires:m.wires,labels:[...m.objects,...m.generators]})) {
      ensure(Object.keys(g[k]).length===list.length,'Orphaned '+k);
    }
    if(Object.hasOwn(m,'initialRow'))checkRow(d,m.initialRow);
    if(Object.hasOwn(m,'structure')||m.objects.some(o=>Object.hasOwn(o,'dual'))||m.generators.some(g=>Object.hasOwn(g,'bend')||Object.hasOwn(g,'op'))){
      for(const o of m.objects)if(Object.hasOwn(o,'dual')){
        ensure(o.dual&&Object.keys(o.dual).length===2&&validId(o.dual.base)&&Number.isInteger(o.dual.power),'Malformed dual object.');
      }
      const K=typeof module==='object'?require('./kernel.js'):Kernel;
      const V=typeof module==='object'?require('./verification.js'):Verification;
      K.signature(V.signature(m));
    }
    for(const a of m.generators)if(Object.hasOwn(g.labels[a.id],'curve'))ensure(typeof g.labels[a.id].curve==='boolean','Invalid curve style.');
    if(d.theory!==undefined)(typeof module==='object'?require('./theory.js'):Theory).validate(d);
    return d;
  }

  function dimensions(d,n) {
    if (n.kind==='braid') return {width:160,height:130};
    if (boundary(n)) return {width:0,height:0};
    const s=signature(d,n);
    if(s.bend)return {width:152,height:60};
    return {width:Math.max(90, 22+30*Math.max(s.inputs.length,s.outputs.length),36+label(d,n.generator).length*17),height:60};
  }
  const sources=d=>d.math.nodes.filter(n=>n.kind==='box'&&!n.pivot&&!signature(d,n).inputs.length);
  function checkRow(d,row){
    const m=d.math,list=sources(d),allowed=new Set([...m.inputs,...list.map(n=>n.id)]);
    ensure(Array.isArray(row)&&list.length>0&&row.length===allowed.size&&row.every(id=>allowed.delete(id))&&
      same(row.filter(k=>m.inputs.includes(k)),m.inputs),'The initial row must contain every input and source once, in input order.');
    ensure(list.every(n=>!Object.hasOwn(n,'sourceAt')),'Use either an initial row or a state gap.');
  }
  function sourceRow(d){
    if(d.math.initialRow)return [...d.math.initialRow];
    const row=[...d.math.inputs],list=sources(d);
    if(!list.length)return row;
    if(list.length!==1||row.length&&!Number.isInteger(list[0].sourceAt))return null;
    row.splice(list[0].sourceAt??0,0,list[0].id);
    return row;
  }
  // Look for a unique explicit order using connectivity alone. This is
  // a bounded construction aid. The checker still requires a stored row.
  // Never guess when two orders work, a scalar is free, or a limit is hit.
  function sourceOrders(d,maximum=24){
    const src=sources(d),m=d.math,rows=[];
    if(!src.length)return {rows,complete:true};
    const V=typeof module==='object'?require('./verification.js'):Verification;
    const pool=src.map(n=>n.id),length=pool.length+m.inputs.length;
    const budget=Math.min(2048,Math.floor(50000/Math.max(1,m.nodes.length+m.wires.length)));
    const partial=Object.freeze({rows,complete:false});
    if(length>80||pool.length>9||!budget)return partial;
    // Output wires never permute by themselves. Pairs that go directly
    // to the boundary therefore supply necessary ordering constraints.
    const inputs=new Set(m.inputs),initial=new Set([...pool,...inputs]);
    const positions=new Map();
    for(const w of m.wires)if(initial.has(w.from[0])){
      const at=m.outputs.indexOf(w.to[0]);
      if(at<0)continue;
      const k=w.from[0],existing=positions.get(k);
      positions.set(k,existing?[Math.min(existing[0],at),Math.max(existing[1],at)]:[at,at]);
    }
    const row=[],used=new Set(),board=clone(d);
    clearPositions(board.math);
    let attempts=0,work=0;
    function visit(index,last){
      if(++work>Math.max(1000,budget*12))return false;
      if(row.length===length){
        if(++attempts>budget)return false;
        board.math.initialRow=row;
        if(V.inspect(board).valid)rows.push([...row]);
        return rows.length<maximum;
      }
      const options=index<m.inputs.length?[m.inputs[index],...pool]:pool;
      for(const k of options){
        if(used.has(k))continue;
        const span=positions.get(k);
        if(span&&span[0]<=last)continue;
        // Don't schedule an item ahead of a required earlier output lane.
        if(span&&[...positions].some(([id,other])=>id!==k&&!used.has(id)&&other[0]<span[1]))continue;
        used.add(k);row.push(k);
        if(!visit(index+(inputs.has(k)?1:0),span?span[1]:last))return false;
        row.pop();used.delete(k);
      }
      return true;
    }
    const complete=visit(0,-1);
    return {rows,complete};
  }
  function completeRow(d){
    if(sourceRow(d))return d;
    // Explicitly leaving a source unplaced is supported by the edit API.
    const src=sources(d);
    if(!src.length||src.some(n=>!signature(d,n).outputs.length))return d;
    const {rows,complete}=sourceOrders(d,2);
    if(!complete||rows.length!==1)return d;
    const out=apply(d,{type:'order_sources',order:rows[0]});
    return out;
  }
  function setRow(d,order){
    const m=d.math,list=sources(d);
    clearPositions(m);checkRow(d,order);
    if(list.length===1&&(!m.inputs.length||signature(d,list[0]).outputs.length)){
      if(m.inputs.length)list[0].sourceAt=order.indexOf(list[0].id);
    }else m.initialRow=[...order];
  }
  function clearPositions(m){
    delete m.initialRow;
    for(const n of m.nodes)delete n.sourceAt;
  }
  function add(d,n,x,y,size={},index) {
    ensure(validId(n.id),'Invalid occurrence ID');
    if(d.math.initialRow&&n.kind==='box'&&!n.pivot&&!signature(d,n)?.inputs.length)clearPositions(d.math);
    d.math.nodes.push(n);
    const b=d.geometry.nodes[n.id]={x,y,...dimensions(d,n)};
    if(size.tip===true&&boundary(n))b.tip=true;
    if(size.apex===true)b.apex=true;
    if(size.contact===true)b.contact=true;
    if(size.width!=null)b.width=size.width;
    if(size.height!=null)b.height=size.height;
    if(boundary(n)){
      if(n.kind==='input')clearPositions(d.math);
      const list=d.math[n.kind+'s'];
      if(index==null)index=list.findIndex(k=>d.geometry.nodes[k].x>x);
      list.splice(index<0?list.length:index,0,n.id);
    }
  }
  // Short ends are real identity wires terminating at typed boundaries.
  // A geometric tip is magnetic until someone extends it. Never silently
  // replace a connection to a process or a hand-placed boundary.
  function tip(d,side,p){
    if(!p||!node(d,p[0])||boundary(node(d,p[0])))return null;
    const other=side==='from'?'to':'from';
    const w=d.math.wires.find(w=>same(w[side],p));
    if(!w)return null;
    const a=node(d,w[other][0]);
    return a&&boundary(a)&&d.geometry.nodes[a.id]?.tip===true?{n:a,w}:null;
  }
  function finish(d,previous){
    const G=typeof module==='object'?require('./geometry.js'):Geometry;
    const touched=new Set(),occupied=new Set(),cs=[];
    for(const w of d.math.wires)for(const side of ['from','to']){
      touched.add(w[side][0]);occupied.add(portKey(side,w[side]));
    }
    const wasLinked=new Set((previous?.math.wires||[]).flatMap(w=>[w.from[0],w.to[0]]));
    const orphans=d.math.nodes.filter(n=>boundary(n)&&!touched.has(n.id)&&(d.geometry.nodes[n.id].tip||wasLinked.has(n.id)));
    if(orphans.length)cs.push({type:'remove',ids:orphans.map(n=>n.id)});
    const ids=new Set([...d.math.nodes,...d.math.wires,...d.math.objects,...d.math.generators].map(x=>x.id));
    // A snapped-off reference must not bind accidentally to a new short end.
    for(const n of d.math.nodes)if(n.pivot)ids.add(n.pivot[0]);
    function fresh(base){
      let k=base,i=1;while(ids.has(k))k=base+'_'+i++;
      ids.add(k);return k;
    }
    const tips=new Set();
    for(const n of d.math.nodes){
      if(boundary(n))continue;
      for(const a of ports(d,n)){
        if(occupied.has(portKey(a.side,a.p)))continue;
        const above=a.side==='to',p=G.port(d,a.side,a.p);
        const name=n.id.slice(0,32)+'_'+a.side+'_'+a.p[1],end=fresh('tip_'+name);
        tips.add(end);
        if(d.geometry.nodes[n.id].apex||d.geometry.nodes[n.id].contact)p.x+=a.p[1]?28:-28;
        const len=n.kind==='braid'?43:40;
        cs.push({type:'add',id:end,kind:above?'input':'output',object:a.type,tip:true,x:p.x,y:p.y+(above?-len:len)},
          {type:'connect',id:fresh('tail_'+name),from:above?[end,0]:a.p,to:above?a.p:[end,0]});
      }
    }
    if(!cs.length)return d;
    const out=apply(d,cs);
    // Preserve which process was just placed for keyboard focus and selection.
    out.math.nodes.sort((a,b)=>Number(tips.has(b.id))-Number(tips.has(a.id)));
    return validate(out);
  }
  function connect(d,k,from,to,bends=[]) {
    for(const [side,p] of [['from',from],['to',to]]){
      if(!p||!node(d,p[0]))continue;
      const old=tip(d,side,p);
      if(old&&old.n.id!==from[0]&&old.n.id!==to[0])remove(d,[old.n.id]);
    }
    ensure(validId(k),'Invalid wire ID');
    d.math.wires.push({id:k,from,to});d.geometry.wires[k]={bends};
  }
  function remove(d,keys) {
    const set=new Set(keys),m=d.math;
    m.nodes=m.nodes.filter(n=>!set.has(n.id));
    if(m.inputs.some(k=>set.has(k))||m.initialRow?.some(k=>set.has(k)))clearPositions(m);
    m.inputs=m.inputs.filter(k=>!set.has(k));
    m.outputs=m.outputs.filter(k=>!set.has(k));
    m.wires=m.wires.filter(w=>{
      if (![w.id,w.from[0],w.to[0]].some(k=>set.has(k)))return true;
      delete d.geometry.wires[w.id];return false;
    });
    for (const k of set)delete d.geometry.nodes[k];
  }
  function change(d,c) {
    const m=d.math,g=d.geometry;
    const n=node(d,c.id);
    switch(c.type) {
      case 'object':
      case 'generator': {
        ensure(validId(c.id),'Invalid signature ID');
        const isObject=c.type==='object';
        ensure(!m[c.type+'s'].some(v=>label(d,v.id)===c.label),'This name is already in use');
        if(isObject)m.objects.push({id:c.id,...(Object.hasOwn(c,'dual')?{dual:c.dual}:{})});
        else m.generators.push({id:c.id,inputs:c.inputs,outputs:c.outputs,...(Object.hasOwn(c,'bend')?{bend:c.bend}:{}),...(Object.hasOwn(c,'op')?{op:c.op}:{})});
        g.labels[c.id]=isObject?{label:c.label,color:c.color}:{label:c.label};
        break;
      }
      case 'style': {
        ensure(validId(c.id) && g.labels[c.id],'Unknown symbol');
        const isObject=m.objects.some(o=>o.id===c.id);
        if(c.label!=null){
          ensure(!(isObject?m.objects:m.generators).some(v=>v.id!==c.id && label(d,v.id)===c.label),'Name already in use');
          g.labels[c.id].label=c.label;
        }
        if(c.color!=null && isObject)g.labels[c.id].color=c.color;
        if(!isObject)for(const a of m.nodes.filter(a=>a.generator===c.id))g.nodes[a.id].width=dimensions(d,a).width;
        break;
      }
      case 'add': {
        const a={id:c.id,kind:c.kind};
        if(c.kind==='box'){
          a.generator=c.generator;
          if(c.pivot!==undefined)a.pivot=c.pivot;
        }
        else if(c.kind==='braid'){a.types=c.types;a.sign=c.sign;}
        else a.object=c.object;
        add(d,a,c.x,c.y,c,c.index);break;
      }
      case 'curve':{
        const def=generator(d,c.id);
        ensure(def&&!def.bend&&(def.inputs.length===2&&!def.outputs.length||def.outputs.length===2&&!def.inputs.length)&&typeof c.curve==='boolean','Only paired states or effects have a curve style.');
        g.labels[c.id].curve=c.curve;break;
      }
      case 'specialize': {
        ensure(n?.kind==='box'&&['to','from'].includes(c.side)&&Number.isInteger(c.index)&&c.index>=0,'Choose an occurrence and an ordered port.');
        const old=signature(d,n),fresh=generator(d,c.generator),key=c.side==='to'?'inputs':'outputs';
        ensure(fresh&&!old.bend&&!old.op&&!fresh.bend&&!fresh.op&&typeof c.insert==='boolean'&&c.index<fresh[key].length,'Invalid morphism variant.');
        for(const side of ['inputs','outputs']){
          const expected=[...old[side]];
          if(side===key)expected.splice(c.index,c.insert?0:1,fresh[key][c.index]);
          ensure(same(expected,fresh[side]),'Only the chosen port may change.');
        }
        if(c.insert)for(const w of m.wires){
          const p=w[c.side];if(p[0]===n.id&&p[1]>=c.index)p[1]++;
        }
        n.generator=c.generator;
        if(fresh.inputs.length||!fresh.outputs.length)delete n.sourceAt;
        g.nodes[n.id].width=dimensions(d,n).width;
        break;
      }
      case 'connect': connect(d,c.id,c.from,c.to,c.bends);break;
      case 'move':{
        ensure(n,'Select a node to move');
        const b=g.nodes[c.id];
        if(boundary(n))delete b.tip;
        else for(const a of ports(d,n)){
          const tail=tip(d,a.side,a.p);
          if(tail){
            const q=g.nodes[tail.n.id];
            q.x+=c.x-b.x;q.y+=c.y-b.y;
          }
        }
        Object.assign(b,{x:c.x,y:c.y});break;
      }
      case 'shape_turn': {
        ensure(n?.kind==='box'&&signature(d,n).bend,'Choose a structural cup or cap.');
        const {x,y,width,height}=c;
        ensure([x,y,width,height].every(validNum)&&width>=56&&height>=24,'Keep a positive span and height for the turn.');
        if(c.apex===true)g.nodes[n.id].apex=true;
        else if(c.apex===false)delete g.nodes[n.id].apex;
        Object.assign(g.nodes[n.id],{x,y,width,height});break;
      }
      case 'reshape':
        ensure(wire(d,c.id),'Select a wire to bend');g.wires[c.id]={bends:c.bends};break;
      case 'flip':
        ensure(n?.kind==='braid','Select a crossing');n.sign*=-1;break;
      case 'types':
        ensure(n?.kind==='braid','Select a crossing');n.types=c.types;
        for(const p of ports(d,n)){
          const a=tip(d,p.side,p.p);if(a)a.n.object=p.type;
        }
        break;
      case 'remove':remove(d,c.ids);break;
      case 'order':
        if(!same(m.inputs,c.inputs))clearPositions(m);
        m.inputs=c.inputs;m.outputs=c.outputs;break;
      case 'order_sources':setRow(d,c.order);break;
      case 'position_state': {
        ensure(n?.kind==='box'&&!signature(d,n).inputs.length,'Select a state or scalar.');
        if(Object.hasOwn(c,'order')){
          ensure(!Object.hasOwn(c,'wire')&&!Object.hasOwn(c,'side'),'Choose the initial row or a live strand.');
          delete n.pivot;
          setRow(d,c.order);
        }else{
          const w=wire(d,c.wire);
          ensure(w&&w.from[0]!==c.id&&['left','right'].includes(c.side),'Choose another live strand and a side.');
          const wasInRow=m.initialRow?.includes(c.id);
          delete n.sourceAt;
          n.pivot=[w.id,c.side==='left'?0:1];
          if(wasInRow){
            if(sources(d).length)setRow(d,m.initialRow.filter(k=>k!==c.id));
            else clearPositions(m);
          }
        }
        break;
      }
      case 'place_state': {
        ensure(!m.initialRow,'Use the full initial row to position multiple states.');
        ensure(n?.kind==='box'&&!signature(d,n).inputs.length&&signature(d,n).outputs.length,'Choose a state with no inputs and at least one output.');
        ensure(c.at===null||Number.isSafeInteger(c.at)&&c.at>=0&&c.at<=m.inputs.length&&m.inputs.length,'Choose a gap among the ordered inputs.');
        delete n.pivot;
        if(c.at===null)delete n.sourceAt;else n.sourceAt=c.at;
        break;
      }
      case 'title':d.title=c.title;break;
      default:throw new Error('Unsupported command '+c.type);
    }
    return d;
  }
  function apply(doc,commands) {
    let d=clone(doc);
    for(const c of clone(Array.isArray(commands)?commands:[commands])) {
      if(c.type==='load') d=validate(c.document);
      else change(d,c);
    }
    return validate(d);
  }
  function sample(which='naturality') {
    let d=blank(({naturality:'Naturality',inverse:'Inverse crossings',double:'Two positive crossings',yb:'Yang–Baxter',empty:'Untitled'})[which]||'Untitled');
    const sign = [['A','A','#3066d9'],['B','B','#e57035'],['Ap','A′','#098d83'],['Bp','B′','#9258ce']];
    for(const [k,l,c]of sign)change(d,{type:'object',id:k,label:l,color:c});
    change(d,{type:'generator',id:'f',label:'f',inputs:['A'],outputs:['Ap']});
    change(d,{type:'generator',id:'g',label:'g',inputs:['B'],outputs:['Bp']});
    if(which==='empty')return validate(d);
    const nat=which==='naturality';
    const at=(k,kind,x,y,opts={},size)=>add(d,{id:k,kind,...opts},x,y,size);
    const link=(k,a,b,i=0,j=0)=>connect(d,k,[a,i],[b,j]);
    if(which==='yb'){
      const kinds=['A','B','Ap'],xs=[-168,0,168];
      kinds.forEach((object,i)=>at('in'+i,'input',xs[i],-262,{object}));
      [...kinds].reverse().forEach((object,i)=>at('out'+i,'output',xs[i],262,{object}));
      const frontier=kinds.map((object,i)=>({id:'in'+i,port:0,object}));
      [0,1,0].forEach((off,t)=>{
        const k='cross'+t,types=frontier.slice(off,off+2).map(a=>a.object);
        at(k,'braid',off?84:-84,(t-1)*146,{types,sign:1},{width:168,height:110});
        for(let i=0;i<2;i++){
          const old=frontier[off+i];
          link('edge'+t+i,old.id,k,old.port,i);
          frontier[off+i]={id:k,port:i,object:types[1-i]};
        }
      });
      frontier.forEach((v,i)=>link('end'+i,v.id,'out'+i,v.port));
      return validate(d);
    }
    at('a','input',-168,-247,{object:'A'});at('b','input',168,-247,{object:'B'});
    at('outL','output',-164,245,{object:nat?'Bp':'A'});at('outR','output',164,245,{object:nat?'Ap':'B'});
    if(nat){
      at('F','box',-124,-116,{generator:'f'});at('G','box',124,-116,{generator:'g'});
      at('beta','braid',0,78,{types:['Ap','Bp'],sign:1},{width:198,height:158});
      link('wa','a','F');link('wb','b','G');link('wf','F','beta');link('wg','G','beta',0,1);
    }else{
      at('top','braid',0,-94,{types:['A','B'],sign:1},{width:186,height:148});
      at('beta','braid',0,94,{types:['B','A'],sign:which==='inverse'?-1:1},{width:186,height:148});
      link('wa','a','top');link('wb','b','top',0,1);link('wf','top','beta');link('wg','top','beta',1,1);
    }
    link('wl','beta','outL');link('wr','beta','outR',1);
    return validate(d);
  }
  return {sources,sourceRow,sourceOrders,completeRow,setRow,clearPositions,tip,finish,id,clone,ensure,same,node,wire,generator,signature,portKey,portType,ports,boundary,
    label,color,nameList,blank,validate,dimensions,apply,sample};
})();
if (typeof module==='object')module.exports=Model;
