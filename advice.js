'use strict';
// A note with a reference to a built-in move. The author supplies no commands,
// geometry, calculated endpoint, classification or proof.
var Advice=(()=>{
  const format='weave-advice/1';
  const assert=(ok,text)=>{if(!ok)throw Error(text);};
  function validate(x){
    const keys=['format','roomId','revision','selection','rewrite','note'];
    assert(x&&Object.getPrototypeOf(x)===Object.prototype&&x.format===format&&Object.keys(x).length===keys.length&&
      keys.every(k=>Object.hasOwn(x,k)),'Expected a weave-advice/1 note with no extra fields.');
    assert(typeof x.roomId==='string'&&/^room_[a-f0-9]{13}$/.test(x.roomId)&&Number.isSafeInteger(x.revision)&&x.revision>=0,
      'The recommendation needs an exact local session and revision.');
    assert(Array.isArray(x.selection)&&x.selection.length<=1024&&new Set(x.selection).size===x.selection.length&&
      x.selection.every(id=>typeof id==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(id)),'The recommendation contains an invalid selection.');
    assert(typeof x.rewrite==='string'&&x.rewrite.length<=4096&&!/[\x00-\x1f]/.test(x.rewrite),'Invalid move ID.');
    assert(typeof x.note==='string'&&x.note.trim()&&x.note.length<=1000,'Expected a short explanation.');
    return x;
  }
  function check(x,roomId,revision,selection){
    validate(x);
    assert(roomId&&x.roomId===roomId,'This advice belongs to a different session. Ask again in the current session.');
    assert(x.revision===revision,`Advice expired. It refers to revision ${x.revision} and you are at ${revision}. Ask again on the current drawing.`);
    assert(selection.length===x.selection.length&&selection.every(k=>x.selection.includes(k)),
      'Your selection has changed. Select the original pieces again or ask about the current selection.');
  }
  function find(x,board,rules){
    if(!x.rewrite)return null;
    const candidate=rules.find(board,x.selection).find(move=>move.id===x.rewrite);
    assert(candidate,'Weave cannot reproduce that move for this selection. No changes were made.');
    const after=rules.apply(board,{type:'rewrite',id:candidate.id}).document;
    return {candidate,after};
  }
  return {format,validate,check,find};
})();
if(typeof module==='object')module.exports=Advice;
