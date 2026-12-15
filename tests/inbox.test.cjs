'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawn}=require('node:child_process');
const {runDir,root,delay}=require('./browser.cjs'),{launch}=require('../server.cjs');
const {post,access,reply,fixture,hold}=require('./inbox-helper.cjs');
const M=require('../model.js'),Codex=require('../codex-session.cjs');
async function withSession(advisor,run){
  fs.mkdirSync(runDir,{recursive:true});
  const folder=fs.mkdtempSync(path.join(runDir,'codex-test-'));
  const {base,room,close}=await launch({folder,port:0,advisor});
  try{
    const client=M.id('tab'),site={'Sec-Fetch-Site':'same-origin','Origin':base};
    const {key}=await (await fetch(base+'/session',{headers:{...site,'X-Weave-App':'canvas'}})).json();
    const human=async (op,a={})=>{
      const res=await fetch(base+'/command',{method:'POST',headers:{...site,'Content-Type':'application/json','X-Weave-Key':key},
        body:JSON.stringify({op,client,revision:room.revision,...a})});
      const x=await res.json();
      if(!res.ok)throw Error(x.error);
      return x;
    };
    await human('presence',{ids:['F','G']});
    const request={roomId:room.roomId,selection:['F','G']};
    const prepare=async()=> (await human('advice_prepare',request)).id;
    const start=id=>human('advice_start',{id,consent:'ask-once'});
    const done=async id=>{
      for(let i=0;i<250;i++){
        const res=await human('advice_status',{id});
        if(['ready','failed','expired'].includes(res.state))return res;
        await delay(25);
      }
      throw Error('Recommendation did not finish');
    };
    await run({room,human,folder,prepare,start,done,request});
  }finally{
    await close();
    assert.equal(fs.readdirSync(folder).some(k=>/^advice-|^access\.json/.test(k)),false);
  }
}
test('Only the confirming tab can start once. The short-lived credential cannot call edits, read other selections or access new revisions',async()=>{
  let runs=0,cfg,cred;
  await withSession(async c=>{
    runs++;cfg=c;cred=access(c);c.onReady('test');
    return hold(c.signal);
  },async({room,human,folder,request,prepare,start,done})=>{
    const ai=JSON.parse(fs.readFileSync(path.join(folder,'access.json')));
    await assert.rejects(post(ai,{op:'advice_prepare',...request}),/Local Weave/);
    await assert.rejects(human('advice_prepare',{...request,prompt:'ignored'}),/Unexpected/);
    await assert.rejects(human('advice_prepare',{...request,roomId:M.id('room')}),/session/);
    await assert.rejects(human('advice_prepare',{...request,selection:['F']}),/selection/);
    await assert.rejects(human('advice_prepare',{...request,revision:1}),/Stale/);
    const id=await prepare();
    await assert.rejects(human('advice_start',{id}),/Confirm/);
    await assert.rejects(human('advice_start',{id,consent:'ask-once-with-canvas'}),/Enable diagram images/);
    await assert.rejects(human('advice_start',{id,consent:'ask-once',commands:[]}),/Unexpected/);
    await assert.rejects(human('advice_start',{id,client:M.id('tab'),consent:'ask-once'}),/another tab/);
    assert.equal(runs,0);
    await start(id);await assert.rejects(start(id),/already/);
    await assert.rejects(human('advice_status',{id,client:M.id('tab')}),/another tab/);
    await assert.rejects(post(ai,{op:'advice_status',id}),/Local Weave/);
    assert.equal(runs,1);assert.notEqual(cred.key,ai.key);
    for(const op of ['get_canvas','get_verification','highlight_elements','get_history','edit','edit_diagram','apply_rewrite','animate_transformation','undo','advice_start','advice_status']){
      await assert.rejects(post(cred,{op,revision:0,id}),/only three reads/);
    }
    await assert.rejects(post(cred,{op:'get_diagram',geometry:true}),/geometry/);
    await assert.rejects(post(cred,{op:'find_rewrites',ids:[]}),/exact approved/);
    await assert.rejects(post(cred,{op:'get_selection',command:'other'}),/Unsupported/);
    const selection=await post(cred,{op:'get_selection'});
    assert.deepEqual(selection.ids,['F','G']);assert.ok(!selection.cursor&&!selection.agent);
    const d=await post(cred,{op:'get_diagram'});
    assert.equal(d.revision,0);assert.ok(!d.geometry&&!d.document);
    assert.equal(room.revision,0);assert.equal(room.preview,null);assert.equal(room.run,null);
    await human('presence',{ids:['F']});
    await human('presence',{ids:['F','G']});
    assert.equal(cfg.signal.aborted,true);
    assert.equal((await done(id)).state,'expired');
    await assert.rejects(post(cred,{op:'get_diagram'}),/Local Weave/);
    assert.equal(fs.readdirSync(folder).some(k=>k.startsWith('advice-')),false);
    const id2=await prepare();
    await start(id2);
    await human('edit',{request:M.id('r'),action:{type:'edit',commands:[{type:'move',id:'F',x:-125,y:-110}]}});
    assert.equal(room.revision,1);assert.equal(cfg.signal.aborted,true);
    await assert.rejects(post(cred,{op:'get_diagram'}),/Local Weave/);
    assert.equal((await done(id2)).state,'expired');
  });
});

async function stdio(cfg){
  const calls=[{method:'tools/list'},...[
    ['get_diagram',{geometry:false}],['get_selection',{}],['find_rewrites',{ids:['F','G']}],['edit_diagram',{}]
  ].map(([name,args])=>({method:'tools/call',params:{name,arguments:args}}))];
  const cp=spawn(process.execPath,['mcp.cjs'],{cwd:root,env:{...process.env,WEAVE_TEST_PROFILE:path.basename(cfg.folder),WEAVE_ADVICE_SLOT:cfg.slot},
    windowsHide:true,stdio:['pipe','pipe','pipe']});
  let out='';
  cp.stdout.on('data',buf=>{out+=buf;});
  cp.stderr.resume();
  const done=new Promise((resolve,reject)=>{cp.once('error',reject);cp.once('close',resolve);});
  cp.stdin.end(calls.map((c,id)=>JSON.stringify({...c,id,jsonrpc:'2.0'})).join('\n')+'\n');
  assert.equal(await done,0);
  return out.trim().split('\n').map(JSON.parse);
}
test('Real stdio transport uses a scoped credential only and the human edit is bound to the exact reviewed move',async()=>{
  let cfg,cred;
  await withSession(async c=>{
    cfg=c;cred=access(c);c.onReady('test');
    const [catalog,d,s,r,w]=await stdio(c);
    assert.deepEqual(catalog.result.tools.map(t=>t.name),Codex.only);
    assert.equal(w.error.message,'Unknown Weave tool');
    return reply(...[d,s,r].map(x=>x.result.structuredContent));
  },async({room,human,prepare,start,done})=>{
    const id=await prepare();await start(id);
    const result=await done(id);
    assert.equal(result.state,'ready',result.problem);assert.deepEqual(result.reads,Codex.only);
    assert.equal(room.revision,0);
    await assert.rejects(post(cred,{op:'get_diagram'}),/Local Weave/);
    const [,read]=await stdio(cfg);
    assert.match(read.result.content[0].text,/closed/);
    const command={type:'rewrite',id:result.note.rewrite};
    const edit=(commands,other={})=>human('edit',{adviceId:id,request:M.id('r'),action:{type:'edit',commands},...other});
    await assert.rejects(edit([{type:'remove',ids:['F']}]),/differs/);
    await assert.rejects(edit([command,command]),/differs/);
    await assert.rejects(edit([command],{client:M.id('tab')}),/another tab/);
    assert.equal(room.revision,0);
    assert.equal((await edit([command])).revision,1);
    await assert.rejects(edit([command]),/expired/);
    assert.equal(room.s.events.at(-1).actor,'human');
    assert.equal(room.s.events.at(-1).kind,'verified');
    await human('edit',{request:M.id('r'),action:{type:'undo'}});
    await assert.rejects(edit([command]),/expired/);
    assert.equal(room.revision,2);
  });
});
test('Spoofed receipts, stale or ill-formed replies and forged moves fail closed, even after all three reads',async()=>{
  const cases=[
    x=>{x.note.revision++;},x=>{x.note.roomId=M.id('room');},x=>{x.note.selection=['F'];},
    x=>{x.note.commands=[];},x=>{x.note.rewrite='unknown';},x=>{x.seen.pop();}
  ];
  await withSession(async c=>{const result=await fixture(c);cases.shift()(result);return result;},
    async({room,human,prepare,start,done})=>{
      while(cases.length){
        const id=await prepare();await start(id);
        const x=await done(id);
        assert.equal(x.state,'failed');assert.equal(x.note,undefined);
        assert.equal(room.revision,0);await human('advice_dismiss',{id});
      }
    });
  await withSession(async c=>{c.onReady('test');return {seen:Codex.only.map(tool=>({tool,status:'completed'}))};},
    async({prepare,start,done})=>{
      const id=await prepare();await start(id);const x=await done(id);
      assert.match(x.problem,/verify/);assert.equal(x.state,'failed');
    });
});
