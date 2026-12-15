'use strict';
// Strict autonomous convention. Right raises the level, left lowers it.
// ε_k : A^k A^(k+1) → I, η_k : I → A^(k+1) A^k.
// Levels are signed integers. No identification modulo two.
var Duals=((M,G)=>{
  const {ensure,same,node,wire,signature,portType,label}=M;
  function supply(d){
    const used=new Set([...d.math.objects,...d.math.generators,...d.math.nodes,...d.math.wires].map(x=>x.id));
    return prefix=>{
      let a=1;
      while(used.has(prefix+a))a++;
      const id=prefix+a;used.add(id);return id;
    };
  }
  function unique(d,kind,text){
    let n=2,value=[...text].slice(0,55).join('');
    const names=d.math[kind].map(v=>label(d,v.id)),base=value;
    while(names.includes(value))value=base+'·'+n++;
    return value;
  }
  function level(d,id){
    const o=d.math.objects.find(o=>o.id===id);
    ensure(o,'Unknown object for dualization.');
    return o.dual||{base:id,power:0};
  }
  function dual(d,id,direction,fresh=supply(d)){
    ensure(['left','right'].includes(direction),'Choose a left or right dual.');
    const a=level(d,id),base=a.base,power=a.power+(direction==='right'?1:-1);
    if(!power)return {id:base,commands:[]};
    const existing=d.math.objects.find(o=>o.dual?.base===base&&o.dual.power===power);
    if(existing)return {id:existing.id,commands:[]};
    const magnitude=Math.abs(power),mark=power>0?'ᴿ':'ᴸ';
    const name=label(d,base)+(magnitude<4?mark.repeat(magnitude):mark+'('+magnitude+')');
    const k=fresh('dual'),cmd={type:'object',id:k,dual:{base,power},color:M.color(d,base),label:unique(d,'objects',name)};
    return {id:k,commands:[cmd]};
  }
  function structure(d,id,direction,fresh=supply(d)){
    const object=dual(d,id,direction,fresh),other=object.id;
    const pair=direction==='right'?[id,other]:[other,id],commands=object.commands.slice();
    const board=M.apply(d,commands);
    function turn(cup){
      const bend=cup?'cup':'cap',inputs=cup?[]:pair,outputs=cup?[...pair].reverse():[];
      const old=d.math.generators.find(g=>g.bend===bend&&same(g.inputs,inputs)&&same(g.outputs,outputs));
      if(old)return old.id;
      const k=fresh(bend);
      commands.push({type:'generator',id:k,bend,inputs,outputs,
        label:unique(board,'generators',(cup?'η':'ε')+'('+label(board,pair[0])+')')});
      return k;
    }
    return {commands,other,cup:turn(true),cap:turn(false)};
  }
  const connected=(d,k,side,i)=>d.math.wires.find(w=>same(w[side],[k,i]));
  function snakes(d){
    const result=[];
    for(const n of d.math.nodes){
      if(n.kind!=='box'||signature(d,n).bend!=='cup')continue;
      for(const i of [0,1]){
        const link=connected(d,n.id,'from',i);
        if(!link||link.to[1]!==1-i)continue;
        const cap=node(d,link.to[0]);
        if(cap?.kind!=='box'||signature(d,cap).bend!=='cap')continue;
        if(!same(signature(d,n).outputs,[...signature(d,cap).inputs].reverse()))continue;
        const inlet=connected(d,cap.id,'to',i),outlet=connected(d,n.id,'from',1-i);
        if(!inlet||!outlet||inlet.from[0]===n.id||outlet.to[0]===cap.id)continue;
        const side=i===0?'right':'left';
        result.push({id:'snake:'+n.id+':'+cap.id,rule:'snake',side,ids:[n.id,cap.id],cup:n.id,cap:cap.id,
          entry:inlet.id,exit:outlet.id,middle:link.id,label:'Straighten the '+side+' bend',
          reason:'Snake identity. The structural coevaluation and evaluation match in reverse order. The remaining strand is the identity on '+label(d,portType(d,'from',inlet.from))+'.'});
      }
    }
    return result;
  }
  function contract(d,r){
    const a=wire(d,r.entry),b=wire(d,r.exit);
    return M.apply(d,[{type:'remove',ids:r.ids},{type:'connect',id:a.id,from:a.from,to:b.to}]);
  }
  function plan(d,c){
    const {side,mode}=c;
    ensure(['left','right'].includes(side)&&['cup','cap','snake'].includes(mode),'Choose a bend and side.');
    const w=wire(d,c.wire);ensure(w,'Select one connected wire.');
    const object=portType(d,'from',w.from);
    ensure(object===portType(d,'to',w.to),'Resolve the type mismatch before bending this wire.');
    const sign=side==='right'?1:-1,i=sign===1?0:1;
    const fresh=supply(d);
    const dir=mode==='cup'?(side==='right'?'left':'right'):side;
    const {commands,other,cup,cap}=structure(d,object,dir,fresh);
    const a=G.port(d,'from',w.from),b=G.port(d,'to',w.to);
    const pitch=G.clamp(Math.abs(c.span??105),60,240);
    const keys=[];
    function turn(generator,x,y,height,pivot){
      const id=fresh('turn');
      commands.push({type:'add',kind:'box',generator,id,x,y,width:pitch+40,height,...(pivot?{pivot}:{})});
      keys.push(id);return id;
    }
    const link=(from,to,id=fresh('link'))=>commands.push({type:'connect',id,from,to});
    if(mode==='snake'){
      // A reverse run in the middle of one strand has *two* extrema.
      // Anchor the coevaluation beside the incoming material wire.
      const left=!!M.boundary(node(d,w.from[0])),right=!!M.boundary(node(d,w.to[0]));
      if(b.y-a.y<150){
        if(right)b.y=a.y+150;
        else if(left)a.y=b.y-150;
      }
      const h=b.y-a.y;
      ensure(h>=94,'Move the lower box down to make room for the double bend.');
      const height=G.clamp((h-36)*.32,24,66),padding=G.clamp(h*.12,11,36);
      const x=!left?a.x:!right?b.x-2*sign*pitch:(a.x+b.x)/2-sign*pitch;
      if(left)commands.push({type:'move',id:w.from[0],x,y:a.y});
      if(right)commands.push({type:'move',id:w.to[0],x:x+2*sign*pitch,y:b.y});
      commands.push({type:'remove',ids:[w.id]});
      const u=turn(cup,x+sign*pitch*1.5,a.y+height/2+padding,height,[w.id,1-i]);
      const v=turn(cap,x+sign*pitch*.5,b.y-height/2-padding,height);
      link(w.from,[v,i],w.id);link([u,i],[v,1-i]);link([u,1-i],w.to);
      // Route fixed ports around the two turns without clipping the arcs.
      const staged=M.apply(d,commands);
      for(const [fixed,cmd] of [[!left,commands.at(-3)],[!right,commands.at(-1)]]){
        if(!fixed)continue;
        const ps=G.points(staged,wire(staged,cmd.id)),first=cmd.id===w.id;
        const curve=ps.map(p=>{
          const dist=first?p.y-a.y:b.y-p.y;
          const u=G.clamp(dist/padding,0,1),t=u*u*(3-2*u);
          return {x:first?G.mix(a.x,x,t):G.mix(b.x,x+2*sign*pitch,t),y:p.y};
        });
        cmd.bends=G.offsets(curve);
      }
    }else{
      const up=mode==='cap',oldEnd=node(d,up?w.to[0]:w.from[0]);
      ensure(oldEnd?.kind===(up?'output':'input'),'Bend a free end, or use a double bend between two ports.');
      const root=up?a:b,dirY=up?1:-1,geo=d.geometry.nodes;
      const all=d.math.nodes.filter(n=>n.id!==oldEnd.id).map(n=>geo[n.id]);
      const placed=all.filter(b=>b.width);
      const far=dirY*Math.max(dirY*root.y+116,...placed.map(p=>dirY*p.y+p.height/2+83),dirY*(up?b:a).y-32);
      const near=dirY*Math.min(dirY*root.y,...all.map(p=>p.y*dirY-p.height/2-(p.width?65:0)));
      const q={x:root.x+sign*pitch,y:near};
      commands.push({type:'remove',ids:[oldEnd.id]});
      const v=turn(up?cap:cup,root.x+sign*pitch/2,far,58);
      commands.push({type:'add',kind:up?'input':'output',object:other,id:oldEnd.id,...q});
      if(up){
        link(w.from,[v,i],w.id);link([oldEnd.id,0],[v,1-i]);
      }else{
        link([v,i],w.to,w.id);link([v,1-i],[oldEnd.id,0]);
        const rest=d.math.inputs.filter(k=>k!==oldEnd.id);
        if(rest.length){
          const gap=rest.filter(k=>geo[k].x<root.x).length;
          commands.push({type:'place_state',id:v,at:gap});
        }
      }
    }
    const after=M.apply(d,commands);
    return {commands,keys,after,other,mode,side,title:(mode==='snake'?'Double bend':mode==='cap'?'Evaluation':'Coevaluation')+' · '+label(after,other)};
  }
  function curve(d,n){
    if(n.kind!=='box')return null;
    const def=signature(d,n);
    if(def.bend)return def.bend;
    if(d.geometry.labels[n.generator].curve===false)return null;
    if(!def.inputs.length&&def.outputs.length===2)return 'cup';
    if(!def.outputs.length&&def.inputs.length===2)return 'cap';
    return null;
  }
  return {level,dual,structure,snakes,contract,plan,curve};
})(typeof module==='object'?require('./model'):Model,typeof module==='object'?require('./geometry'):Geometry);
if(typeof module==='object')module.exports=Duals;
