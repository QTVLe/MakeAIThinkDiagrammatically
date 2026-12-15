'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const T=require('../theory.js'),R=require('../rules.js'),M=require('../model.js'),J=require('../journal.js'),Recording=require('../recording.js');
function pair(m,n,left,sign){
  const ins=Array.from({length:m},(_,i)=>'A'+i),outs=Array.from({length:n},(_,i)=>'B'+i);
  const types=[...ins,...outs,'Z'];
  const signature=M.apply(M.blank(),[...types.map(id=>({type:'object',id,label:id,color:'#3954c1'})),
    {type:'generator',id:'h',label:'h',inputs:ins,outputs:outs}]);
  const inputs=left?[...ins,'Z']:['Z',...ins],outputs=left?['Z',...outs]:[...outs,'Z'];
  const a=[{generator:'h',at:left?0:1}],b=[];
  if(left){
    for(let i=n;i>0;i--)a.push({sign,at:i-1});
    for(let i=m;i>0;i--)b.push({sign,at:i-1});
  }else{
    for(let i=0;i<n;i++)a.push({sign,at:i});
    for(let i=0;i<m;i++)b.push({sign,at:i});
  }
  b.push({generator:'h',at:left?1:0});
  const board=steps=>T.drawSide(signature,{inputs,outputs,steps},'Test board',147);
  return [board(a),board(b)];
}
const blocks=d=>R.find(d).filter(r=>r.rule==='block-naturality');
test('checked block naturality for ordered, distinctly typed arities, both signs, both sides and both directions',()=>{
  let count=0;
  for(const [m,n] of [[2,1],[1,2],[2,2],[1,3],[3,1],[2,3],[3,2],[3,3]])for(const left of [true,false])for(const sign of [1,-1]){
    const pairOfBoards=pair(m,n,left,sign);
    for(let i=0;i<=1;i++){
      const before=pairOfBoards[i],target=pairOfBoards[1-i],dir=i?'up':'down',box=before.math.nodes.find(n=>n.kind==='box');
      const where=JSON.stringify({m,n,left,sign,dir});
      assert.equal(R.sound(before).status,'derived',where);
      const rule=blocks(before).find(r=>r.direction===dir&&r.left===left);
      assert.ok(rule,'Expected move '+where);
      const after=R.apply(before,{type:'rewrite',id:rule.id}).document;
      assert.equal(R.sound(after).status,'derived',where);
      assert.deepEqual(R.derive(after).canonical,R.derive(target).canonical,where);
      assert.equal(M.node(after,box.id).generator,'h');
      assert.deepEqual(after.math.inputs,before.math.inputs);
      assert.deepEqual(after.math.outputs,before.math.outputs);
      assert.ok(after.math.nodes.filter(n=>n.kind==='braid').every(n=>n.sign===sign));
      assert.equal(R.compare(before,target).status,'equal',where);
      assert.equal(after.theory,undefined);
      count++;
    }
  }
  assert.equal(count,64);
});
test('sliding a merge in either direction fits movable crossings without shifting boundaries',()=>{
  const G=require('../geometry'),K=require('../kernel'),start=require('../examples').block();
  for(let d of [start,R.apply(start,{type:'pull_braid',id:'cross12',dx:5,dy:-7})]){
    for(const count of [2,1]){
      const [r]=blocks(d),{document,proof}=R.apply(d,{type:'rewrite',id:r.id});
      assert.ok(K.check(proof).valid);
      assert.deepEqual(G.inspect(document).issues,[]);
      for(const k of [...start.math.inputs,...start.math.outputs])
        assert.deepEqual(document.geometry.nodes[k],start.geometry.nodes[k]);
      const crossings=document.math.nodes.filter(n=>n.kind==='braid');
      assert.equal(crossings.length,count);
      for(const n of crossings){
        assert.ok(document.geometry.nodes[n.id].contact);
        assert.ok(G.braidGrip(document,n.id));
      }
      d=document;
    }
    assert.deepEqual(R.derive(d).canonical,R.derive(start).canonical);
  }
});
test('recordings with full-row block slides still verify against their exact snapshots',()=>{
  const old=require('../examples/Merge-naturality.weave-recording.json');
  assert.deepEqual(Recording.unpack(old).map(e=>e.kind),['verified','verified']);
});
test('mixed signs, altered crossing provenance and missing slots never trigger a block law',()=>{
  const [start]=pair(1,2,true,1),[r]=blocks(start);
  const braids=start.math.nodes.filter(n=>n.kind==='braid');
  const mixed=M.apply(start,{type:'flip',id:braids[0].id});
  assert.equal(blocks(mixed).length,0);
  assert.throws(()=>R.apply(mixed,{type:'rewrite',id:r.id}),/No such/);
  const both=M.apply(start,braids.map(b=>({type:'flip',id:b.id})));
  assert.equal(blocks(both).length,1);
  assert.throws(()=>R.apply(both,{type:'rewrite',id:r.id}),/No such/);
  const incomplete=M.apply(start,{type:'remove',ids:[start.math.wires[0].id]});
  assert.equal(blocks(incomplete).length,0);
  const s=J.start(start);
  J.dispatch(s,{type:'edit',commands:[{type:'rewrite',id:r.id}],revision:0},'human',R.apply);
  assert.equal(s.events[0].kind,'verified');
  const recording=Recording.pack(s.events);assert.equal(Recording.unpack(recording)[0].kind,'verified');
  recording.steps[0].after=mixed;
  assert.equal(Recording.unpack(recording)[0].kind,'exploratory');
});
test('expansion keeps an independent identity and its hand-shaped wire exactly in place',()=>{
  const [source]=pair(3,1,true,1);
  const withSide=M.apply(source,[
    {type:'add',kind:'input',object:'Z',id:'extraIn',x:635,y:-455},
    {type:'add',kind:'output',object:'Z',id:'extraOut',x:635,y:455},
    {type:'connect',id:'extraWire',from:['extraIn',0],to:['extraOut',0]}
  ]);
  const d=R.apply(withSide,{type:'pull',id:'extraWire',t:.4,dx:-32,dy:0});
  const [move]=blocks(d);assert.ok(move,R.sound(d).reason);
  const out=R.apply(d,{type:'rewrite',id:move.id}).document;
  for(const id of ['extraIn','extraOut'])assert.deepEqual(out.geometry.nodes[id],d.geometry.nodes[id]);
  assert.deepEqual(out.geometry.wires.extraWire,d.geometry.wires.extraWire);
  assert.deepEqual(M.wire(out,'extraWire'),M.wire(d,'extraWire'));
  assert.equal(out.math.nodes.filter(n=>n.kind==='braid').length,3);
  assert.equal(R.compare(out,d).status,'equal');
});
