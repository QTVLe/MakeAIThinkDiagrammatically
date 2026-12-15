#!/usr/bin/env node
'use strict';
// Offline certificate checker. With one file its only mathematical dependency
// is kernel.js. With --against it also reads the ordered Weave port graph.
const fs=require('node:fs');
const K=require('./kernel.js');
const args=process.argv.slice(2);
const usage='Usage: node verify.cjs proof.weave-proof.json [--against board.weave.json] [--step N]';
function read(file){
  const stat=fs.statSync(file);
  if(!stat.isFile()||stat.size>8*1024*1024)throw Error('Expected a JSON file up to 8 MiB.');
  return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
}
try{
  if(args.length%2!==1)throw Error(usage);
  let step,board;
  for(let i=1;i<args.length;i+=2){
    if(args[i]==='--against'&&board===undefined)board=args[i+1];
    else if(args[i]==='--step'&&step===undefined&&/^[1-9][0-9]*$/.test(args[i+1]))step=Number(args[i+1]);
    else throw Error(usage);
  }
  const proof=read(args[0]);
  const result=board!==undefined?require('./verification.js').against(proof,read(board),step):
    step===undefined?K.check(proof):K.explain(proof,step);
  if(result.valid&&['conditional','presentation'].includes(result.scope))result.assumedEquations=proof.assumptions;
  if(board!==undefined)result.targetScope='Ordered mathematical graph only. Geometry is not certified.';
  console.log(JSON.stringify(result,null,2));
  if(!result.valid)process.exitCode=1;
  else if(board!==undefined&&!result.current)process.exitCode=2;
}catch(error){
  console.error(error.message);
  process.exitCode=1;
}
