'use strict';
// Short hands-on exercises use the same commands as the rest of the editor.
// Nothing is scored as a checked move without an actual journal witness.
let lesson=null;
const courses=[
  {id:'naturality',name:'Slide through a crossing',description:'Shape a wire and move two morphisms through a positive braid.',doc:()=>M.sample()},
  {id:'double',name:'Find an inverse',description:'See why two positive crossings stay, then turn one into the inverse.',doc:()=>M.sample('double')},
  {id:'workshop',name:'Write your first equation',description:'Capture a projector law and try it on one of two overlapping pairs.',doc:()=>Examples.open('workshop')}
];
function lessonsDialog(){
  modal('Learn by doing',`<p>Choose a short exercise on the canvas. Starting a lesson opens its example. Undo returns to your previous board.</p>
    <div class="exampleList">${courses.map(c=>`<button type="button" data-act="startLesson" data-id="${c.id}">
      ${theoryThumb(c.doc())}<span><strong>${esc(c.name)}</strong><small>${esc(c.description)}</small></span>${icon('right',15)}</button>`).join('')}</div>
    <hr>${btn('help','help','All gestures and shortcuts','','menuItem')}`);
}
function launchLesson(id){
  if(preview||gesture||live?.pending||live&&!live.ready)return;
  const course=courses.find(c=>c.id===id);if(!course)return;
  dialog.close();resetTheory();cancel();setTool('select');selected=[];
  if(id==='workshop'){lesson=null;openExample(id);return;}
  const sample=course.doc();
  lesson={course,sample,start:s.revision};
  if(drawer!=='learn')toggleDrawer('learn');
  if(M.same(sample,s.doc)){refresh();fit();live?.selection([]);}
  else loadDocument(sample);
}
function lessonStage(){
  if(!lesson||drawer!=='learn')return null;
  const d=s.doc,slide=lesson.course.id==='naturality';
  const event=s.events.at(-1);
  const witness=event && event.revision>lesson.start && event.action!=='undo' && event.kind==='verified' &&
    (slide?event.rewrite==='slide:down:beta:01':event.rewrite==='cancel:top:beta');
  if(witness)return {done:true,title:slide?'Naturality in action':'The pair cancels',description:event.reason,
    formula:slide?'(g ⊗ f) ∘ β(A, B)':'1(A ⊗ B)',focus:[]};
  const required=slide?['F','G','beta']:['top','beta'];
  if(!required.every(k=>M.node(d,k))||!M.wire(d,'wa')||d.title!==lesson.sample.title)
    return {restart:true,title:'Return to the exercise',description:'This exercise uses a particular example. Restart it or keep your current drawing.',focus:[]};
  if(slide){
    if(!d.geometry.wires.wa.bends.some(([x,y])=>Math.hypot(x,y)>3))
      return {step:1,title:'Bend the blue input',description:'Pull the wire above f a little to the left. Its endpoints stay attached. This changes the drawing only.',focus:['wa'],help:'Bend it for me'};
    if(!['F','G'].every(k=>selected.includes(k))||selected.some(k=>M.node(d,k)&&!['F','G'].includes(k)))
      return {step:2,title:'Select f and g together',description:'Drag a rectangle around the two boxes. You can also select f, then Shift-click g or use the multi-select button.',focus:['F','G'],help:'Select both boxes'};
    return {step:3,title:'Slide through the braid',description:'Drag the two boxes down onto the crossing. Release when the slide cue appears. Each label follows its own strand.',focus:['beta'],help:'Show the slide',formula:'β(A′, B′) ∘ (f ⊗ g)'};
  }
  const first=M.node(d,'top'),second=M.node(d,'beta');
  if(first.sign===second.sign)return {step:1,title:'Make the lower crossing inverse',description:'Their signs agree, so cancellation is unavailable. Double-click the lower crossing, or select it and press X. Flipping it changes the morphism.',focus:['beta'],help:'Flip the lower braid'};
  return {step:2,title:'Bring the crossings together',description:'Drag one crossing onto the center of the other. Opposite signs and matching intermediate types now allow a checked cancellation.',focus:['top','beta'],help:'Show cancellation'};
}
function lessonBody(){
  const a=lessonStage();
  if(!a)return btn('lessons','book','Choose an exercise');
  const n=lesson.course.id==='naturality'?3:2;
  const step=a.done?n:a.step||0;
  const reason=report.issues[0]?.message;
  return `<div class="lessonTitle">${esc(lesson.course.name)}<span>${a.done?'Complete':`${step} / ${n}`}</span></div>
    <div class="lessonProgress">${Array.from({length:n},(_,i)=>`<span class="${i<step?'on':''}"></span>`).join('')}</div>
    <article class="lessonStep">${a.done?`<div class="verifiedStamp">${icon('check',15)}Verified move</div>`:''}
      <h2>${esc(a.title)}</h2><p>${esc(a.description)}</p>
      ${a.formula?`<div class="formula">${esc(a.formula)}</div>`:''}
      ${reason&&!a.restart?`<p class="repair">${esc(reason)}</p>${btn('undo','undo','Undo last edit','','outline full')}`:''}
      ${a.help?btn('lessonHelp',a.help.startsWith('Select')?'multi':'play',a.help,'','outline full'):''}
      ${a.done?btn('lessonReplay','play','Replay this move','','primary wide full'):''}
    </article><div class="lessonLinks">${btn('lessonReset','undo','Restart')}${btn('lessons','book','Exercises')}</div>
    <hr>${btn('finishLesson','check','Keep drawing','','menuItem')}<p>Each edit is undoable. You can leave the exercise any time.</p>`;
}
function wireLessons(){
  Object.assign(actions,{
    lessons:lessonsDialog,startLesson:b=>launchLesson(b.dataset.id),
    lessonReset:()=>launchLesson(lesson.course.id),
    finishLesson:()=>{lesson=null;toggleDrawer('');paint();},
    lessonReplay:()=>startReplay([s.events.at(-1)]),
    lessonHelp:()=>{
      const a=lessonStage();if(!a||!a.help)return;
      if(lesson.course.id==='naturality'){
        if(a.step===1)return edit({type:'pull',id:'wa',t:.52,dx:-37,dy:0},[],350);
        if(a.step===2){select(['F','G']);return;}
        return applyMove('slide:down:beta:01');
      }
      if(a.step===1)return flip('beta');
      applyMove('cancel:top:beta');
    }
  });
}
