'use strict';
// The launcher holds our stdin pipe. Losing that pipe also closes the room.
const {launch,PORT}=require('./server.cjs');
let closing=false,instance;
async function stop(){
  if(closing)return;
  closing=true;
  if(!instance)return;
  try{await instance.close();}finally{process.exit(0);}
}
process.stdin.once('end',stop);
process.stdin.once('error',stop);
process.stdin.once('data',stop);
process.stdin.resume();
process.on('SIGINT',stop);
process.on('SIGTERM',stop);
process.stdout.once('error',stop);
(async()=>{
  try{
    instance=await launch({port:PORT});
    if(closing){await instance.close();process.exit(0);}
    process.stdout.write('WEAVE_READY\n');
  }catch(err){
    const reason=err.code==='EADDRINUSE'?'PORT':err.code==='EACCES'||err.code==='EPERM'?'ACCESS':'START';
    process.stdout.write('WEAVE_ERROR '+reason+'\n',()=>process.exit(1));
  }
})();
