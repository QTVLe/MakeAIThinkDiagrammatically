'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),assert=require('node:assert/strict'),readline=require('node:readline');
const {startBrowser,root,runDir,delay}=require('./browser.cjs');
const {launch}=require('../server.cjs');
function client(profile,options={}){
  const cp=spawn(process.execPath,['mcp.cjs'],{cwd:root,env:{...process.env,WEAVE_TEST_PROFILE:profile,...options},stdio:['pipe','pipe','pipe'],windowsHide:true});
  const pending=new Map();let i=0;
  cp.stderr.on('data',b=>console.error(b.toString()));
  const lines=readline.createInterface({input:cp.stdout});
  lines.on('line',line=>{
    const msg=JSON.parse(line);
    if(!pending.has(msg.id))throw Error('Unmatched JSON-RPC id');
    pending.get(msg.id)(msg);pending.delete(msg.id);
  });
  function rpc(method,params={}){
    return new Promise((resolve,reject)=>{
      const id=++i,t=setTimeout(()=>reject(Error('MCP timeout '+method)),10000);
      pending.set(id,m=>{clearTimeout(t);m.error?reject(Error(m.error.message)):resolve(m.result);});
      cp.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
    });
  }
  const raw=(name,args={})=>rpc('tools/call',{name,arguments:args});
  async function call(name,args){
    const r=await raw(name,args);
    if(r.isError)throw Error(r.content[0].text);
    return r.structuredContent;
  }
  async function init(){
    const r=await rpc('initialize',{protocolVersion:'2025-11-25',clientInfo:{name:'Weave test',version:'1'},capabilities:{}});
    assert.equal(r.protocolVersion,'2025-11-25');
    cp.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');
    return (await rpc('tools/list')).tools;
  }
  return {rpc,raw,call,init,close:()=>cp.stdin.end()};
}
const log=(...s)=>console.log('PASS',...s);
async function testRoom(){
  fs.mkdirSync(runDir,{recursive:true});
  const folder=fs.mkdtempSync(path.join(runDir,'room-')),profile=path.basename(folder);
  const app=await launch({port:0,folder});
  const url=app.base+'/';
  const cli=client(profile);
  let b;
  try{
    const tools=await cli.init();assert.ok(tools.some(t=>t.name==='edit_diagram'));
    assert.equal(app.server.address().address,'127.0.0.1');
    assert.equal((await fetch(url+'session')).status,403);
    assert.equal((await fetch(url+'command',{method:'POST',headers:{Origin:'https://example.org','Content-Type':'application/json'},body:'{}'})).status,403);
    assert.equal((await fetch(url+'.runtime/access.json')).status,403);
    log('External stdio MCP initialize, discovery and loopback access controls',tools.length,'tools');
    b=await startBrowser(url,1440,900);
    const {evaluate:ev,waitFor,click,drag,key,mouse,world,screenshot}=b;
    await waitFor('live?.ready');
    const d=await cli.call('get_diagram',{geometry:true});
    assert.deepEqual(d.math,await ev('s.doc.math'));assert.equal(d.revision,0);
    assert.equal(d.access,'review');
    await click('[data-key="F"]');await delay(170);
    assert.deepEqual((await cli.call('get_selection')).ids,['F']);
    await cli.call('highlight_elements',{ids:['F','wf','beta'],cursor:{x:-27,y:-110},destinations:[{id:'F',x:118,y:114}],message:'The top-left wire will pass over the other strand.',revision:0});
    await waitFor('document.querySelector(".marked") && document.querySelector("#presence text")');
    await click('#ai');await screenshot('agent');
    log('Human selection visible via MCP and an agent cursor, highlight and destination visible in Chrome');
    await delay(110);
    const camera=await ev('view'),selected=await ev('selected');
    await cli.call('edit_diagram',{revision:0,commands:[{type:'remove',ids:['F']},{type:'move',id:'G',x:890,y:-170}]});
    await waitFor('live.proposal');await click('#review [data-act="preview"]');
    assert.equal(await ev('!!M.node(doc(),"F")'),false);
    assert.deepEqual(await ev('selected'),[]);
    assert.ok(await ev('view.x+view.z*890<canvas.clientWidth'));
    await click('#review [data-act="reject"]');await waitFor('!preview&&!live.proposal');
    assert.deepEqual(await ev('view'),camera);assert.deepEqual(await ev('selected'),selected);
    assert.deepEqual((await cli.call('get_selection')).ids,['F']);
    log('Rejecting a large preview restores the exact camera and the original selection, even when the proposed edit removed it');
    const c={type:'move',id:'F',x:-166,y:-121};

    const proposal=await cli.call('edit_diagram',{mode:'direct',revision:0,commands:[c],message:'Move f slightly to the left.'});
    assert.ok(proposal.preview);await waitFor('live.proposal && !document.querySelector("#review").hidden');
    assert.equal(await ev('s.doc.geometry.nodes.F.x'),-124);
    await click('#review [data-act="preview"]');
    assert.equal(await ev('doc().geometry.nodes.F.x'),-166);assert.equal(app.room.doc.geometry.nodes.F.x,-124);
    await screenshot('approval');
    await click('#review [data-act="accept"]');await waitFor('s.revision===1 && !preview');
    assert.equal((await cli.call('get_geometry')).geometry.nodes.F.x,-166);
    await click('#access');
    for(const [key,code] of [['ArrowDown',40],['Enter',13]])for(const type of ['keyDown','keyUp'])
      await b.send('Input.dispatchKeyEvent',{type,key,windowsVirtualKeyCode:code});
    await waitFor('live.access==="direct"');
    log('Review-first fallback, temporary preview, human approval, opt in to direct access');
    const start=await b.at('[data-key="G"]'),end=await world(160,-100);
    await mouse('mousePressed',start,1);await mouse('mouseMoved',end,1);
    await delay(120);
    assert.equal((await cli.call('get_diagram')).humanGesture,true);
    await assert.rejects(()=>cli.call('edit_diagram',{revision:1,mode:'direct',commands:[{type:'flip',id:'beta'}]}),/gesture/);
    assert.equal(app.room.revision,1);
    await mouse('mouseReleased',end);await waitFor('s.revision===2');
    await assert.rejects(()=>cli.call('edit_diagram',{revision:1,mode:'direct',commands:[{type:'flip',id:'beta'}]}),/Stale revision/);
    assert.ok(Math.abs((await cli.call('get_geometry')).geometry.nodes.G.x-160)<1);
    log('A real human drag blocks agent writes and stale commands cannot overwrite the result');
    const before=await ev('s.doc');
    await assert.rejects(()=>cli.call('edit_diagram',{revision:2,mode:'direct',commands:[c,{type:'connect',id:'bad',from:['a',0],to:['G',0]}]}),/already connected/);
    assert.deepEqual(app.room.doc,before);
    const r=await cli.call('edit_diagram',{revision:2,mode:'direct',commands:[
      {type:'object',id:'C',label:'C',color:'#992277'},
      {type:'generator',id:'u',label:'u',inputs:[],outputs:['C']},
      {type:'add',id:'U',kind:'box',generator:'u',x:280,y:-100},
      {type:'add',id:'c',kind:'output',object:'C',x:280,y:245},
      {type:'connect',id:'wc',from:['U',0],to:['c',0]}
    ]});
    assert.equal(r.revision,3);await waitFor('s.revision===3 && document.querySelector("[data-key=wc]")');
    await screenshot('coediting');
    await key('z',2);await waitFor('s.revision===4');assert.deepEqual(await ev('s.doc'),before);
    await cli.call('redo',{mode:'direct',revision:4});await waitFor('s.revision===5');
    const history=await cli.call('get_history');
    assert.deepEqual(history.events.map(e=>e.actor),['ai','human','ai','human','ai']);
    log('Atomic failure, successful direct construction, human undo, agent redo and actor history');
    await cli.call('edit_diagram',{mode:'preview',revision:5,commands:[{type:'flip',id:'beta'}]});
    await waitFor('live.proposal!==null');await click('#review [data-act="reject"]');await waitFor('live.proposal===null');
    assert.equal(app.room.revision,5);
    await b.navigate(url);await waitFor('live?.ready && s.revision===5');assert.deepEqual(await ev('s.doc'),app.room.doc);
    assert.deepEqual(b.errors,[]);
    log('Reject leaves state unchanged, reload restores shared state with no page exceptions');
    const math=await ev('s.doc.math');
    await cli.call('edit_diagram',{mode:'direct',revision:5,commands:[{type:'pull',id:'wa',t:.48,dx:-42,dy:0}]});
    await waitFor('s.revision===6 && !Motion.active');assert.equal(await ev('s.doc.geometry.wires.wa.bends.length'),47);
    assert.deepEqual(await ev('s.doc.math'),math);
    log('An external client can pull a wire at an arbitrary point without changing the graph');
  }catch(e){
    if(b){console.error(await b.evaluate('({ready:live?.ready,rev:s.revision,notice:document.querySelector("#message").textContent,selected,mode:live?.access,err:document.querySelector("#sync").textContent})'),b.errors);await b.screenshot('live-failure');}
    throw e;
  }finally{
    cli.close();if(b)await b.close();await app.close();
  }
  const restarted=await launch({port:0,folder});
  try{assert.equal(restarted.room.revision,6);assert.equal(restarted.room.access,'review');log('Restart preserves edits and resets agent permission to review');}
  finally{await restarted.close();}
}
module.exports={client};
if(require.main===module)testRoom().catch(e=>{console.error(e);process.exitCode=1;});
