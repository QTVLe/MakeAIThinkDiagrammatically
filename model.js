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
      if(Object.hasOwn(n,'sourceAt')){
        ensure(n.kind==='box'&&!signature(d,n).inputs.length&&signature(d,n).outputs.length,
          'Only a zero-input state with an output has an input gap.');
        ensure(m.inputs.length>0&&Number.isSafeInteger(n.sourceAt)&&n.sourceAt>=0&&n.sourceAt<=m.inputs.length,'Invalid state position.');
      }
      const b=g.nodes[n.id];
      ensure(b && [b.x,b.y,b.width,b.height].every(validNum) && b.width>=0 && b.height>=0,'Bad node geometry');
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
    if(d.theory!==undefined)(typeof module==='object'?require('./theory.js'):Theory).validate(d);
    return d;
  }

  function dimensions(d,n) {
    if (n.kind==='braid') return {width:160,height:130};
    if (boundary(n)) return {width:0,height:0};
    const s=signature(d,n);
    return {width:Math.max(90, 22+30*Math.max(s.inputs.length,s.outputs.length),36+label(d,n.generator).length*17),height:60};
  }
  function clearPositions(m){
    for(const n of m.nodes)delete n.sourceAt;
  }
  function add(d,n,x,y,size={},index) {
    ensure(validId(n.id),'Invalid occurrence ID');
    d.math.nodes.push(n);
    const b=d.geometry.nodes[n.id]={x,y,...dimensions(d,n)};
    if(size.width!=null)b.width=size.width;
    if(size.height!=null)b.height=size.height;
    if(boundary(n)){
      if(n.kind==='input')clearPositions(d.math);
      const list=d.math[n.kind+'s'];
      if(index==null)index=list.findIndex(k=>d.geometry.nodes[k].x>x);
      list.splice(index<0?list.length:index,0,n.id);
    }
  }
  function connect(d,k,from,to,bends=[]) {
    ensure(validId(k),'Invalid wire ID');
    d.math.wires.push({id:k,from,to});d.geometry.wires[k]={bends};
  }
  function remove(d,keys) {
    const set=new Set(keys),m=d.math;
    m.nodes=m.nodes.filter(n=>!set.has(n.id));
    if(m.inputs.some(k=>set.has(k)))clearPositions(m);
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
        if(isObject)m.objects.push({id:c.id});
        else m.generators.push({id:c.id,inputs:c.inputs,outputs:c.outputs});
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
        if(c.kind==='box')a.generator=c.generator;
        else if(c.kind==='braid'){a.types=c.types;a.sign=c.sign;}
        else a.object=c.object;
        add(d,a,c.x,c.y,c,c.index);break;
      }
      case 'connect': connect(d,c.id,c.from,c.to,c.bends);break;
      case 'move':
        ensure(n,'Select a node to move');Object.assign(g.nodes[c.id],{x:c.x,y:c.y});break;
      case 'reshape':
        ensure(wire(d,c.id),'Select a wire to bend');g.wires[c.id]={bends:c.bends};break;
      case 'flip':
        ensure(n?.kind==='braid','Select a crossing');n.sign*=-1;break;
      case 'types':
        ensure(n?.kind==='braid','Select a crossing');n.types=c.types;break;
      case 'remove':remove(d,c.ids);break;
      case 'order':
        if(!same(m.inputs,c.inputs))clearPositions(m);
        m.inputs=c.inputs;m.outputs=c.outputs;break;
      case 'place_state': {
        ensure(n?.kind==='box'&&!signature(d,n).inputs.length&&signature(d,n).outputs.length,'Choose a state with no inputs and at least one output.');
        ensure(c.at===null||Number.isSafeInteger(c.at)&&c.at>=0&&c.at<=m.inputs.length&&m.inputs.length,'Choose a gap among the ordered inputs.');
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
  return {id,clone,ensure,same,node,wire,generator,signature,portKey,portType,ports,boundary,
    label,color,nameList,blank,validate,dimensions,apply,sample};
})();
if (typeof module==='object')module.exports=Model;
