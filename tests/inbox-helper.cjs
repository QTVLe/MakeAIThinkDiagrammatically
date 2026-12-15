'use strict';
// Test-only advisor fixtures. No account access. Use the exact scoped
// credential and HTTP path consumed by the real stdio bridge.
const fs=require('node:fs'),path=require('node:path');
const {only}=require('../codex-session.cjs');
const access=({folder,slot})=>JSON.parse(fs.readFileSync(path.join(folder,'advice-'+slot+'.json'),'utf8'));
async function post({key,port},body){
  const r=await fetch(`http://127.0.0.1:${port}/command`,{method:'POST',headers:{'Content-Type':'application/json','X-Weave-Key':key},
    body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(4000)});
  const json=await r.json();
  if(!r.ok)throw Error(json.error);
  return json;
}
function reply(board,selection,moves){
  const move=moves.rewrites.find(x=>x.rule==='naturality'&&x.boxes.length===2);
  return {note:{format:'weave-advice/1',roomId:board.roomId,revision:board.revision,selection:selection.ids,
    rewrite:move?.id||'',note:'Offline fixture <b>data</b>. The two boxes follow their own strands.'},
    seen:only.map(tool=>({tool,status:'completed',error:false}))};
}
async function fixture(config){
  const cred=access(config);
  config.onReady('offline fixture');
  const board=await post(cred,{op:'get_diagram',geometry:false});
  const selection=await post(cred,{op:'get_selection'});
  const moves=await post(cred,{op:'find_rewrites',ids:selection.ids});
  return reply(board,selection,moves);
}
const hold=signal=>new Promise((resolve,reject)=>{
  if(signal.aborted)return reject(signal.reason);
  signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
});
module.exports={post,access,reply,fixture,hold};
