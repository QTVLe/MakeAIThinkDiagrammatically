'use strict';
// A small, deterministic MCP client. No model, API key or network account.
// All changes use preview, even in a room allowing direct edits.
const {spawn}=require('node:child_process'),readline=require('node:readline');
const path=require('node:path');
async function demonstrate(){
  const bridge=spawn(process.execPath,[path.join(__dirname,'mcp.cjs')],{cwd:__dirname,windowsHide:true,stdio:['pipe','pipe','inherit']});
  const lines=readline.createInterface({input:bridge.stdout,crlfDelay:Infinity});
  const stream=lines[Symbol.asyncIterator]();
  let id=0;
  async function request(method,params={}){
    const msg={jsonrpc:'2.0',id:++id,method,params};
    bridge.stdin.write(JSON.stringify(msg)+'\n');
    const {value,done}=await stream.next();
    if(done)throw Error('The MCP bridge exited unexpectedly');
    const response=JSON.parse(value);
    if(response.id!==id || response.error)throw Error(response.error?.message||'Unexpected MCP response');
    return response.result;
  }
  async function call(name,args={}){
    const result=await request('tools/call',{name,arguments:args});
    if(result.isError)throw Error(result.content[0].text);
    return result.structuredContent;
  }
  try{
    await request('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'Weave local rehearsal',version:'1.0.0'}});
    bridge.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');
    const tools=await request('tools/list');
    if(!tools.tools.some(t=>t.name==='animate_transformation'))throw Error('This server has no animation tool');
    const d=await call('get_diagram'),rev=d.revision;
    if(d.humanGesture)throw Error('Please finish the current drag, then try again.');
    if(d.access==='paused')throw Error('Agent edits are paused. Change Agent access in the AI panel before running this demo.');
    if(d.preview||d.sequence)throw Error('Finish the existing proposal or demonstration before starting another.');
    const theory=await call('get_theory');
    const choices=[];
    for(const rule of theory.userTheory?.rules||[]){
      const view=await call('find_rule_matches',{ruleId:rule.id,direction:'forward',ids:d.selection});
      for(const m of view.matches)choices.push({rule,m});
    }
    if(choices.length>1)throw Error('Several user axiom matches fit. Select just the boxes of one occurrence and try again.');
    if(choices.length===1){
      const {rule,m}=choices[0],ids=[...m.ids,...m.wires];
      const message='Local MCP demo. Apply “'+rule.name+'” from left to right as a user axiom.';
      const command={type:'apply_rule',ruleId:rule.id,direction:'forward',match:m.key};
      await call('highlight_elements',{revision:rev,ids,message});
      const response=await call('animate_transformation',{revision:rev,mode:'preview',message,
        steps:[{commands:[command],ids,message,duration:1400,pause:650}]});
      console.log('User axiom · '+rule.name+'\nReturn to Weave to inspect the preview or reject it. This is a scripted example.');
      return response;
    }
    const result=await call('find_rewrites',{ids:d.selection});
    const r=result.rewrites[0];
    if(!r)throw Error('No checked move here. Try Naturality or Inverse crossings in the diagram menu, then deselect with Esc.');
    const geometry=(await call('get_geometry')).geometry.nodes;
    const {x,y,width}=geometry[r.ids[0]];
    const cursor={x:x+width/2+25,y};
    const message='Local MCP demo. '+r.reason;
    await call('highlight_elements',{revision:rev,ids:r.ids,cursor,message});
    const response=await call('animate_transformation',{revision:rev,mode:'preview',message,
      steps:[{rewrite:r.id,ids:r.ids,cursor,message,duration:1900,pause:650}]});
    console.log(`Current     ${result.expression.expression}\nProposed    ${r.expression}\n\nReturn to Weave and choose Preview or Apply. This demo has no built-in model.`);
    return response;
  }finally{bridge.stdin.end();lines.close();}
}
if(require.main===module)demonstrate().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={demonstrate};
