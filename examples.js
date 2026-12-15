'use strict';
var Examples=((M,T)=>{
  const object=(id,color)=>({id,label:id,color});
  const gen=(id,label,inputs,outputs)=>({id,label,inputs,outputs});
  const op=(generator,at=0)=>({generator,at});
  const braid=(at=0,sign=1)=>({at,sign});
  const side=(inputs,steps,outputs=inputs)=>({inputs,steps,outputs});
  const rule=(id,name,left,right)=>({format:T.ruleFormat,id,name,left,right});
  const X=object('X','#315ed2'),Y=object('Y','#d16a30'),P=gen('P','p',['X'],['X']),Q=gen('Q','q',['Y'],['Y']);
  const p=op('P'),q=op('Q',1);
  const project=rule('idempotent','Idempotence',side(['X'],[p,p]),side(['X'],[p]));
  const A=object('A','#0a8b7e'),mul=gen('mul','μ',['A','A'],['A']),copy=gen('copy','Δ',['A'],['A','A']);
  const triple=['A','A','A'];
  const assoc=rule('assoc','Associativity',side(triple,[op('mul'),op('mul')],['A']),side(triple,[op('mul',1),op('mul')],['A']));
  const coassoc=rule('coassoc','Coassociativity',side(['A'],[op('copy'),op('copy')],triple),side(['A'],[op('copy'),op('copy',1)],triple));
  const sym=rule('sym','Symmetry on X and Y',side(['X','Y'],[braid(),braid()]),T.identity(['X','Y']));
  const split=rule('splitMerge','Split then merge',side(['A'],[op('copy'),op('mul')]),T.identity(['A']));
  const mixed=rule('mixed','Merge through a split',side(['A','A'],[op('mul'),op('copy')]),side(['A','A'],[op('copy',1),op('mul')]));
  const unit=gen('unit','η',[],['A']);
  const unitRule=(id,name,at)=>rule(id,name,side(['A'],[op('unit',at),op('mul')]),T.identity(['A']));
  const unitL=unitRule('leftUnit','Left unit',0),unitR=unitRule('rightUnit','Right unit',1);
  const prepare=gen('eta','η',[],['X']),fixed=rule('fixed','A fixed state',side([],[op('eta'),p],['X']),side([],[op('eta')],['X']));
  const entries=[
    {id:'workshop',title:'Make your first rule',name:'Projector workshop',subtitle:'Three p boxes and a spectator. Capture p ∘ p = p.',objects:[X,Y],generators:[P,Q],rules:[],drawing:side(['X','Y'],[p,q,p,p])},
    {id:'projectors',title:'Projectors',name:'Idempotent processes',subtitle:'Choose either pair of adjacent p boxes.',objects:[X,Y],generators:[P,Q],rules:[project],drawing:side(['X','Y'],[p,q,p,p])},
    {id:'monoid',title:'Associative product',name:'Semigroup',subtitle:'Move the grouping of a three-input product.',objects:[A],generators:[mul],rules:[assoc],drawing:assoc.left},
    {id:'copy',title:'Copying',name:'Cosemigroup',subtitle:'Change which output gets copied first.',objects:[A],generators:[copy],rules:[coassoc],drawing:coassoc.left},
    {id:'split',title:'Split and merge',name:'Split and merge processes',subtitle:'Two assumed laws for one split and one merge.',objects:[A],generators:[copy,mul],rules:[mixed,split],drawing:mixed.left},
    {id:'fixed',title:'A fixed state',name:'State preparation',subtitle:'A zero-input preparation η followed by p leaves the state unchanged by assumption.',objects:[X],generators:[P,prepare],rules:[fixed],drawing:fixed.left},
    {id:'unital',title:'Unit laws',name:'Monoid',subtitle:'Compare η on the left and right of the input. Both unit laws are assumptions.',objects:[A],generators:[unit,mul],rules:[unitL,unitR,assoc],drawing:unitL.left},
    {id:'symmetry',title:'Symmetric pair',name:'Symmetry on a pair',subtitle:'Remove two positive crossings only by assuming this axiom.',objects:[X,Y],generators:[],rules:[sym],drawing:sym.left}
  ];
  function open(id){
    const entry=entries.find(e=>e.id===id);M.ensure(entry,'Unknown theory example.');
    const {name,objects,generators,rules,drawing,title}=entry;
    const template=T.readLibrary({format:T.libraryFormat,name,objects,generators,rules});
    const d=T.drawSide(template,drawing,title,174);
    d.theory=template.theory;return M.validate(d);
  }
  function block(){
    const template=T.readLibrary({format:T.libraryFormat,name:'Free braided theory',objects:[A,Y],generators:[mul],rules:[]});
    return T.drawSide(template,side(['A','A','Y'],[op('mul'),braid()],['Y','A']),'Block naturality',166);
  }
  return {entries,open,block};
})(typeof module==='object'?require('./model.js'):Model,typeof module==='object'?require('./theory.js'):Theory);
if(typeof module==='object')module.exports=Examples;
