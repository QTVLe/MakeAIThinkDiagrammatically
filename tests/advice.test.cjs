'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {Room}=require('../room.cjs'),{launch}=require('../server.cjs');
const M=require('../model.js'),R=require('../rules.js'),Advice=require('../advice.js'),Codex=require('../codex-session.cjs');
const {root,runDir}=require('./browser.cjs');
test('A read-only bridge offers exactly three inspections and rejects mutation names at dispatch',()=>{
  const calls=['initialize','tools/list','tools/call','tools/call'].map((method,i)=>JSON.stringify({jsonrpc:'2.0',id:i,method,
    params:i<2?{}:{name:i===2?'edit_diagram':'undo',arguments:{revision:0}}}));
  const r=spawnSync(process.execPath,['mcp.cjs'],{cwd:root,windowsHide:true,env:{...process.env,WEAVE_INSPECT_ONLY:'1'},
    input:calls.join('\n')+'\n',encoding:'utf8',timeout:8000});
  assert.equal(r.status,0);
  const [init,catalog,edit,undo]=r.stdout.trim().split('\n').map(JSON.parse);
  assert.match(init.result.instructions,/Read-only/);
  assert.deepEqual(catalog.result.tools.map(t=>t.name),Codex.only);
  assert.ok(catalog.result.tools.every(t=>t.annotations.readOnlyHint));
  for(const x of [edit,undo])assert.equal(x.error.message,'Unknown Weave tool');
});
test('Advice cannot supply commands, forge a law, switch selection, advance revisions or cross sessions',()=>{
  const room=new Room(),r=room.handle({op:'get_diagram'},'ai');
  const note={format:Advice.format,roomId:r.roomId,revision:r.revision,selection:['F','G'],rewrite:'slide:down:beta:01',note:'A plain text note'};
  assert.equal(room.snapshot().roomId,note.roomId);
  Advice.check(note,r.roomId,0,['G','F']);
  assert.equal(Advice.find({...note,rewrite:''},room.doc,R),null);
  const after=Advice.find(note,room.doc,R).after;
  assert.equal(R.compare(room.doc,after).status,'equal');
  assert.equal(room.revision,0);
  for(const invalid of [{commands:[]},{note:'x'.repeat(1001)},{format:'weave-advice/4'},{selection:['F','F']},
    {rewrite:{}},{selection:['F','__proto__']},{roomId:null},{revision:.2},{kind:'verified'},{note:''}])
    assert.throws(()=>Advice.validate({...note,...invalid}));
  assert.throws(()=>Advice.check(note,new Room().roomId,0,note.selection),/different session/);
  assert.throws(()=>Advice.check(note,r.roomId,1,note.selection),/expired/);
  assert.throws(()=>Advice.check(note,r.roomId,0,['F']),/selection has changed/);
  assert.throws(()=>Advice.find({...note,rewrite:'cancel:F:G'},room.doc,R),/cannot reproduce/);
  assert.throws(()=>Advice.find(note,M.apply(room.doc,{type:'remove',ids:['F']}),R),/cannot reproduce/);
});
test('Preflight checks a live Weave instance over loopback, with no diagram read or agent activity',async()=>{
  fs.mkdirSync(runDir,{recursive:true});const folder=fs.mkdtempSync(path.join(runDir,'codex-'));
  const a=await launch({folder,port:0});
  try{
    const id=await Codex.activeSession(folder);
    assert.match(id,/^local_/);assert.equal(a.room.agent.active,false);
    const fake=fs.mkdtempSync(path.join(runDir,'codex-'));
    const sample=path.join(fake,'access.json');
    fs.writeFileSync(sample,JSON.stringify({port:a.server.address().port,instance:'expired'}),{flag:'wx'});
    try{await assert.rejects(()=>Codex.activeSession(fake),/Launch Weave/);}
    finally{fs.unlinkSync(sample);fs.rmdirSync(fake);}
  }finally{await a.close();}
  await assert.rejects(()=>Codex.activeSession(folder),/Launch Weave/);
});
