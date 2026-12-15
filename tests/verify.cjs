'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=path.join(root,'.test-run','verification.txt');
fs.mkdirSync(path.dirname(out),{recursive:true});
fs.writeFileSync(out,`Weave local checks · ${new Date().toISOString()}\nNode ${process.version} on ${process.platform}\n`,'utf8');
const log=line=>{console.log(line);fs.appendFileSync(out,line+'\n','utf8');};
let failed=0;
function run(args,env={}){
  log('\nnode '+args.join(' '));
  const result=spawnSync(process.execPath,args,{cwd:root,env:{...process.env,...env},windowsHide:true,encoding:'utf8',timeout:140000});
  if(result.stdout)log(result.stdout.trim());
  if(result.stderr)log(result.stderr.trim());
  if(result.error)log(result.error.message);
  if(result.status!==0){failed++;log('Failed command · node '+args.join(' '));}
}
run(['--test','tests/kernel.test.cjs','tests/structures.test.cjs','tests/dagger.test.cjs','tests/model.test.cjs','tests/theory.test.cjs','tests/block.test.cjs','tests/state.test.cjs','tests/assembly.test.cjs','tests/advice.test.cjs','tests/inbox.test.cjs','tests/provenance.test.cjs']);
run(['tests/certificates.cjs']);
for(const name of ['playtest','playground','boundary','strands','structures','dagger','pen','pencil','waves','fluid','eraser','join','enclose','turns','rotate','flex','crossing-repair','layout','studio','slide','touch','contact','lessons','theory','library','reference','block','state','anchor','equations','axiom-motion','collaboration','canvas','models','inferences','contrast','vision','axioms','review','proofs','replay','timeline','presentation','examples','sketchbook','workshop','advice','inbox','provenance'])run([`tests/${name}.cjs`]);
if(process.platform==='win32'){
  run(['tests/launch.cjs',...(process.argv.includes('--bundled')?['--bundled']:[])]);
  const edge=path.join(process.env['ProgramFiles(x86)']||process.env.ProgramFiles,'Microsoft','Edge','Application','msedge.exe');
  if(fs.existsSync(edge)){
    log('\nEdge · second browser');
    run(['tests/layout.cjs'],{WEAVE_BROWSER:edge});
    run(['tests/studio.cjs'],{WEAVE_BROWSER:edge});
    run(['tests/equations.cjs'],{WEAVE_BROWSER:edge});
    run(['tests/sketchbook.cjs'],{WEAVE_BROWSER:edge});
    run(['tests/advice.cjs'],{WEAVE_BROWSER:edge});
    run(['tests/inbox.cjs'],{WEAVE_BROWSER:edge});
    run(['tests/provenance.cjs'],{WEAVE_BROWSER:edge});
  }
}
log(failed?`Failed suites: ${failed}`:'All suites passed.');
if(failed)process.exitCode=1;
