'use strict';
// All examples derive from the public fixtures in this checkout.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const K=require('../kernel'),V=require('../verification'),M=require('../model'),S=require('../structures');
const C=require('../recording'),R=require('../rules');
const root=path.resolve(__dirname,'..'),dir=path.join(root,'certificates');
const sample=k=>JSON.parse(fs.readFileSync(path.join(root,'examples',k+'.json'),'utf8'));
const naturality=R.apply(M.sample(),{type:'rewrite',id:'slide:down:beta:01'});
const braid=R.decide(M.sample('double'),R.apply(M.sample('inverse'),{type:'rewrite',id:R.find(M.sample('inverse'))[0].id}).document);
const ribbon=S.demo('ribbon');
const compat=R.apply(ribbon,{type:'rewrite',id:R.find(ribbon).find(r=>r.rule==='ribbon').id});
const {before,after}=C.unpack(sample('Recorded-idempotence.weave-recording'))[0];
const revised=structuredClone(after);revised.theory=sample('Changed-idempotence.weave').theory;
const examples={
  'naturality.json':naturality.proof,'naturality-end.json':naturality.document,
  'ribbon.json':compat.proof,'two-positive.json':braid.proof,
  'assumed.json':R.inTheory(before,after).proof,
  'countermodel.json':R.inTheory(before,revised).proof,
  'square.json':before,'map.json':after,'map-revised.json':revised
};
if(process.argv.includes('--write'))fs.mkdirSync(dir,{recursive:true});
for(const [name,value] of Object.entries(examples)){
  assert.ok(value);
  if(value.format==='weave/1'){
    assert.ok(V.inspect(value).valid);
    assert.equal(R.sound(value).status,'derived');
  }else assert.equal(K.check(value).valid,true);
  const data=JSON.stringify(value,null,2)+'\n';
  if(process.argv.includes('--write'))fs.writeFileSync(path.join(dir,name),data);
  else assert.equal(fs.readFileSync(path.join(dir,name),'utf8').replace(/\r/g,''),data,name);
}
for(const [name,board,code,status] of [
  ['naturality','naturality-end',0,'equal'],['assumed','map',0,'equal'],
  ['assumed','map-revised',2,'equal'],['countermodel','map',2,'disproved'],
  ['countermodel','map-revised',0,'disproved'],['two-positive',null,0,'disproved'],
  ['ribbon',null,0,'equal'],['map',null,1,'unknown']
]){
  const cli=['verify.cjs','certificates/'+name+'.json'];
  if(board)cli.push('--against','certificates/'+board+'.json');
  const r=spawnSync(process.execPath,cli,{encoding:'utf8',windowsHide:true,cwd:root});
  assert.equal(r.status,code);assert.equal(JSON.parse(r.stdout).status,status);
}
console.log('PASS Nine public examples regenerated. Offline CLI agreed on equality, inequality, changed assumptions and invalid input.');
