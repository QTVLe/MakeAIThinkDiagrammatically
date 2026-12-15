'use strict';
// Local, newline-delimited JSON-RPC over stdio. No network listener of its own.
const fs=require('node:fs'),path=require('node:path'),readline=require('node:readline');
const {runtime}=require('./server.cjs');
const object=(properties={},required=[])=>({type:'object',properties,required,additionalProperties:false});
const str={type:'string'},num={type:'number'},array=items=>({type:'array',items});
const coord={x:num,y:num};
const revision={type:'integer',minimum:0,description:'Exact revision from the current shared drawing. Never guess or retry a stale edit.'};
const mode={type:'string',enum:['preview','direct'],description:'Defaults to preview. Direct edits also require Direct access on the canvas.'};
const message={type:'string',maxLength:500,description:'Plain-language explanation for the human.'};
const editFields={revision,mode,message};
const port={type:'array',prefixItems:[str,{type:'integer',minimum:0}],minItems:2,maxItems:2,description:'[occurrence ID, zero-based port index]'};
const direction={type:'string',enum:['forward','reverse'],description:'forward replaces left with right. reverse replaces right with left.'};
const matchFields={ruleId:str,direction,match:{type:'string',description:'Exact occurrence key from find_rule_matches at this revision.'}};
const at={type:'integer',minimum:0,description:'Zero-based position in the current ordered frontier.'};
const ruleStep={oneOf:[object({at,generator:str},['at','generator']),object({at,sign:{enum:[1,-1]}},['at','sign'])]};
const side=object({inputs:array(str),outputs:array(str),steps:{...array(ruleStep),maxItems:256}},['inputs','steps','outputs']);
const rule=object({format:{const:'weave-rule/1'},id:str,name:str,left:side,right:side},['format','id','name','left','right']);
const commands={
  rewrite:object({id:str,focus:str},['id']),
  object:object({id:str,label:str,color:{type:'string',pattern:'^#[0-9a-fA-F]{6}$'}},['id','label','color']),
  generator:object({id:str,label:str,inputs:array(str),outputs:array(str)},['id','label','inputs','outputs']),
  add:object({id:str,kind:{enum:['input','output','box','braid']},...coord,object:str,generator:str,types:array(str),sign:{enum:[1,-1]},index:{type:'integer'},width:num,height:num,contact:{type:'boolean'},apex:{type:'boolean'}},['id','kind','x','y']),
  connect:object({id:str,from:port,to:port},['id','from','to']),
  move:object({id:str,...coord},['id','x','y']),
  pull:object({id:str,t:{type:'number',exclusiveMinimum:0,exclusiveMaximum:1,description:'Material position from 0 at source to 1 at target.'},dx:num,dy:num,radius:{type:'number',minimum:.05,maximum:1}},['id','t','dx','dy']),
  reshape:object({id:str,bends:{...array(array(num)),description:'Empty for a smooth reset, or 47 [dx,dy] material offsets at i/48.'}},['id','bends']),
  position_state:object({id:str,wire:str,side:{enum:['left','right']},order:{...array(str),description:'Provide either wire and side to place a zero-input box beside a live strand, or a complete initial row including that box.'}},['id']),
  order_sources:object({order:{...array(str),description:'All input boundary IDs in order, interleaved with every zero-input box without a pivot. Explicit initial tensor row for multiple states or scalars.'}},['order']),
  place_state:object({id:str,at:{type:['integer','null'],minimum:0,description:'Number of ordered inputs to the left of a zero-input state on the initial frontier. Null clears placement.'}},['id','at']),
  join_duals:object({ends:{...array(str),minItems:2,maxItems:2,uniqueItems:true,description:'Two adjacent boundary occurrence IDs. Outputs X, Xᴿ give evaluation. Inputs Xᴿ, X give coevaluation.'},apex:{type:'number',description:'Optional y coordinate of the turn.'}},['ends']),
  draw_bends:object({object:str,end:str,tolerance:{type:'number',minimum:1,maximum:48},stroke:{...array(object(coord,['x','y'])),minItems:3,maxItems:1800}},['object','stroke']),
  pull_braid:object({id:str,dx:num,dy:num},['id','dx','dy']),
  shape_turn:object({id:str,apex:{type:'boolean'},x:{type:'number'},y:{type:'number'},width:{type:'number',minimum:56},height:{type:'number',minimum:24}},['id','x','y','width','height']),
  bend_wire:object({wire:str,mode:{enum:['cup','cap','snake']},side:{enum:['left','right']},span:{type:'number',minimum:46,maximum:1800},apex:num,tipX:num,tipY:num,stroke:{...array(object(coord,['x','y'])),minItems:2,maxItems:1800},trace:{...array({...array(num),minItems:2,maxItems:2}),minItems:47,maxItems:47},around:{enum:['outside','over','under'],description:'Rotate a free end around its earlier turn. Outside goes around the component. Over or under inserts an explicit braid with the indicated free leg.'}},['wire','mode','side']),
  set_structures:object({structure:object({format:{const:'weave-structures/1'},dagger:{type:'boolean'},pivotal:{type:'boolean'},twist:{enum:['none','balanced','ribbon']},unitaryTwist:{type:'boolean'}},['format','dagger','pivotal','twist','unitaryTwist'])},['structure']),
  dagger:object({}),
  define_map:object({kind:{enum:['twist','pivotal','adjoint']},objects:array(str),generator:str,ruleId:{type:'string',description:'With kind adjoint, name a rule instead of one generator to prepare both sides.'}},['kind']),
  decorate:object({kind:{enum:['twist','pivotal']},wire:str,inverse:{type:'boolean'}},['kind','wire']),
  flip:object({id:str},['id']),
  types:object({id:str,types:array(str)},['id','types']),
  style:object({id:str,label:str,color:str},['id']),
  remove:object({ids:array(str)},['ids']),
  order:object({inputs:array(str),outputs:array(str)},['inputs','outputs']),
  title:object({title:str},['title'])
};
const commandSchema={oneOf:Object.entries(commands).map(([name,schema])=>object({type:{type:'string',const:name},...schema.properties},['type',...schema.required]))};
const demoCommand={oneOf:[...commandSchema.oneOf,object({type:{const:'apply_rule'},...matchFields},['type','ruleId','direction','match'])]};
const tools=[];
const slot=process.env.WEAVE_ADVICE_SLOT;
const inspectOnly=slot!==undefined||process.env.WEAVE_INSPECT_ONLY==='1';
const visualAdvice=slot!==undefined&&process.env.WEAVE_ADVICE_VIEW==='1';
const adviceTools=['get_diagram','get_selection','find_rewrites',...(visualAdvice?['get_verification','get_canvas']:[])];
function register(name,description,properties={},required=[],readOnly=true){
  if(inspectOnly&&(!readOnly||!adviceTools.includes(name)))return;
  if(visualAdvice&&name==='get_canvas'){
    description='One approved diagram-only image of this exact live revision with its typed term. Request just once.';
    properties={revision,framing:{const:'fit'}};
  }
  if(visualAdvice&&name==='get_verification')required=['revision'];
  tools.push({name,description,inputSchema:object(properties,required),annotations:{readOnlyHint:readOnly,openWorldHint:false}});
}
register('get_diagram','Read current revision, ordered graph, human selection, type and drawing issues. Set geometry to include positions and bends.',{geometry:{type:'boolean'}});
register('get_canvas','Request a PNG plus the typed term and selection at this revision. Requires the human to enable diagram images in the AI panel. Optional proposal ID renders an unapplied preview. The default fits the diagram. No desktop capture.',{revision,framing:{enum:['fit','viewport']},proposal:str},['revision']);
register('get_verification','Read the same revision as the canvas. Returns the independent typed term, signature, drawing warnings, selection, last proof step and any pending proposal. A typed term alone asserts no equality.',{revision});
register('get_proof','Return a replayable certificate and audit for the uninterrupted proof ending at this revision. Optionally specify fromRevision, the revision before the first move. Geometry is allowed. Construction interrupts a proof.',{revision,fromRevision:revision},['revision']);
register('check_proof','Recheck a weave-proof/1, weave-separation/1 or weave-model/1 certificate without editing. Inspect valid, scope, changed assumptions, atStart, atEnd and appliesToDrawing. Pass step for the reconstructed intermediate terms and tensor context in audit.detail. Never treats an assumption as a free theorem.',{revision,proof:{type:'object'},step:{type:'integer',minimum:1,maximum:256,description:'One-based step of an equality proof. The entire proof is checked.'}},['revision','proof']);
register('get_theory','Read object IDs, labels, colors, typed generators, crossing convention and userTheory.rules. Only explicit axiom steps use those assumptions.');
register('get_selection','Read human selection, cursor, viewport, agent highlights and gesture status.');
register('get_geometry','Read centers, dimensions, material offsets and all port positions in canvas coordinates.');
register('get_history','Read recent actors, revision numbers, edit classifications and local justifications.',{limit:{type:'integer',minimum:1,maximum:180}});
register('edit_diagram','Submit ordered atomic commands. Use set_structures separately with human approval, dagger to form the adjoint, define_map to create components or decorate to insert on a wire. A construction starts a new calculation. For add, a box needs generator, boundary needs object and braid needs types [left,right] and sign ±1. Coordinates are centers. New IDs start with a letter, followed by letters, digits, _ or -. Re-read after any stale or busy response.',
  {...editFields,commands:{...array(commandSchema),minItems:1}},['revision','commands'],false);
register('find_rewrites','List checked local transformations. An optional selection of occurrence or wire IDs restricts the results.',{ids:array(str)});
register('apply_rewrite','Apply a current checked rewrite by the exact ID returned from find_rewrites. Optional focus names the cup or cap being pulled in a snake. Always rechecked before committing.',{...editFields,id:str,focus:str},['revision','id'],false);
register('capture_rule_side','Capture a supported region with ordered typed boundary and literal steps. By default uses human selection. Pass ids=[] for the whole diagram.',{ids:array(str)});
register('find_rule_matches','Return exact ordered occurrences of a user axiom in one direction. Use adjoint true for the dagger consequence of that equation. Its original premise stays explicit. Optionally restrict to selected ids. Ask the human to choose if ambiguous.',{ruleId:str,direction,adjoint:{type:'boolean'},ids:array(str)},['ruleId','direction']);
register('define_rule','Propose adding a literal typed user axiom. Requires browser review, including in direct mode. Use capture_rule_side to obtain the two sides.',{revision,rule,message},['revision','rule'],false);
register('apply_rule','Replace one occurrence from find_rule_matches, with user axiom provenance. Re-read after every step. No automatic iteration.',{...editFields,...matchFields},['revision','ruleId','direction','match'],false);
register('compare_in_theory','Check equality under all current user axioms. Uses free proofs, one exact substitution or a separating small scalar model. No successful witness means unknown. Supply full Weave documents.',{revision,source:{type:'object'},target:{type:'object'}},['revision','target']);
register('compare_diagrams','Compare the live drawing or optional source with a target Weave document. Returns equal, disproved with a separating invariant, or unknown. Use full weave/1 documents, e.g. get_diagram(geometry=true).document. Structural laws only. User equations require compare_in_theory. Supply revision when comparing with the live board.',{revision,source:{type:'object'},target:{type:'object'}},['target']);
register('animate_transformation','Prepare a revision-checked sequence. Each step has either a rewrite ID or atomic commands, optional highlights, cursor, message, duration and pause in milliseconds. Human gestures interrupt the sequence.',
  {...editFields,steps:{...array(object({rewrite:str,commands:array(demoCommand),ids:array(str),cursor:object(coord,['x','y']),message,duration:{type:'integer',minimum:100,maximum:6000},pause:{type:'integer',minimum:0,maximum:15000}})),minItems:1,maxItems:40}},['revision','steps'],false);
register('stop_animation','Stop the shared demonstration without undoing any committed step.',{revision},['revision'],false);
register('highlight_elements','Point to elements, set the agent cursor or show destinations without committing. Omit fields to clear them.',{revision,ids:array(str),cursor:object(coord,['x','y']),destinations:array(object({id:str,...coord},['id','x','y'])),message},['revision'],false);
for(const name of ['undo','redo'])register(name,'Request '+name+' on the shared history at an exact revision.',editFields,['revision'],false);
async function request(args,folder=runtime){
  // An in-app request can never fall back to the general agent credential.
  if(slot!==undefined&&!/^[a-f0-9]{32}$/.test(slot))throw Error('Invalid advice slot');
  const file=path.join(folder,slot===undefined?'access.json':'advice-'+slot+'.json');
  if(slot!==undefined&&!fs.existsSync(file))throw Error('This advice request is closed.');
  if(!fs.existsSync(file))throw Error('Open Launch Weave.cmd on this computer first.');
  const {port,key}=JSON.parse(fs.readFileSync(file,'utf8'));
  if(!Number.isInteger(port)||port<=0||port>65535||!/^[a-f0-9]{64}$/.test(key))throw Error('Invalid local session metadata');
  const response=await fetch('http://127.0.0.1:'+port+'/command',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
    headers:{'Content-Type':'application/json','X-Weave-Key':key},body:JSON.stringify(args)});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Local request rejected');
  return data;
}
const versions=['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
async function processMessage(m) {
  const id=m?.id??null;
  const error=(code,message)=>({jsonrpc:'2.0',id,error:{code,message}});
  if(m?.jsonrpc!=='2.0'||typeof m.method!=='string')return error(-32600,'Invalid Request');
  if(!Object.hasOwn(m,'id'))return null;
  let result;
  switch(m.method){
    case 'initialize':
      result={protocolVersion:versions.includes(m.params?.protocolVersion)?m.params.protocolVersion:versions[0],
        capabilities:{tools:{listChanged:false}},serverInfo:{name:'weave',version:'3.0.0'},
        instructions:inspectOnly?'Read-only advice session. Inspect '+adviceTools.join(', ')+'. Return a recommendation to the user. No write or preview tools are available.':'Start with get_diagram and get_verification. If opted in, get_canvas returns an image of that revision. Inspect get_proof for checked chains. Use stable occurrence IDs and explicit signed braids. Check humanGesture and revision. Use previews unless directed to edit. Read get_diagram again after approval.'};break;
    case 'ping':result={};break;
    case 'tools/list':result={tools};break;
    case 'tools/call':{
      const name=m.params?.name,args=m.params?.arguments??{};
      if(!tools.some(t=>t.name===name))return error(-32602,'Unknown Weave tool');
      try{
        const schema=tools.find(t=>t.name===name).inputSchema;
        if(!args || typeof args!=='object'||Array.isArray(args))throw Error('Expected a tool argument object.');
        for(const k of Object.keys(args))if(!Object.hasOwn(schema.properties,k))throw Error('Unsupported argument '+k);
        for(const k of schema.required)if(!Object.hasOwn(args,k))throw Error('Missing '+k);
        const value=await request({...args,op:name});
        const content=[];
        if(name==='get_canvas'){
          const {png}=value;delete value.png;
          content.push({type:'image',mimeType:'image/png',data:png});
        }
        content.push({type:'text',text:JSON.stringify(value)});
        result={content,structuredContent:value,isError:false};
      }catch(e){result={content:[{type:'text',text:e.message}],isError:true};}
      break;
    }
    default:return error(-32601,'Method not found');
  }
  return {jsonrpc:'2.0',id,result};
}
if(require.main===module)(async()=>{
  const lines=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
  for await(const line of lines){
    if(!line.trim())continue;
    let answer;
    try{answer=await processMessage(JSON.parse(line));}
    catch{answer={jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}};}
    if(answer)process.stdout.write(JSON.stringify(answer)+'\n');
  }
})();
module.exports={tools,request,processMessage};
