'use strict';
const assert=require('node:assert/strict'),{startBrowser,delay}=require('./browser.cjs');
const M=require('../model'),V=require('../verification'),G=require('../geometry'),R=require('../rules');
const D=require('../duals'),T=require('../theory'),K=require('../kernel'),S=require('../strands');
const base=T.drawSide(M.sample('empty'),T.identity(['A']),'Turns',165);
function command(d,id,side,span){
  const src=S.movingEnd(d,id);
  return D.gestureCommand(d,{type:'bend_wire',wire:src.w.id,side,span,mode:src.side==='to'?'cap':'cup'});
}
function check(){
  for(const group of ['inputs','outputs'])for(const hand of [1,-1]){
    const id=base.math[group][0],lead=group==='outputs'?hand:-hand;
    let d=base;
    for(let j=0;j<8;j++){
      const side=(j%2?-lead:lead)===1?'right':'left';
      const cmd=command(d,id,side,[133,182,212,192][j%4]);
      if(j%2===1){
        assert.equal(cmd.around,'over');
        const rev=R.apply(d,{...cmd,around:'under'});
        assert.equal(rev.math.nodes.filter(n=>n.kind==='braid').at(-1).sign,-hand);
        assert.throws(()=>R.apply(d,{...cmd,around:'outside'}),/explicit crossing/);
      }else if(j)assert.equal(cmd.around,'outside');
      d=R.apply(d,cmd);
      assert.equal(R.sound(d).status,'derived');assert.equal(V.inspect(d).valid,true);
      assert.deepEqual(G.inspect(d).issues,[]);
      const o=M.node(d,id).object;
      assert.equal(D.level(d,o).power,hand*(j+1));
      const braids=d.math.nodes.filter(n=>n.kind==='braid');
      assert.equal(braids.length,Math.floor((j+1)/2));
      assert.ok(braids.every(n=>n.sign===hand));
      assert.equal(K.compare(V.read(d).signature,V.read(base).term,V.read(d).term).status,'unknown');
      assert.equal(R.find(d).some(r=>r.rule==='snake'||r.rule==='cancel'),false);
    }
  }
  console.log('PASS Eight successive left or right duals from either end, explicit braid parity, opposite undercrossing and no free reduction to identity.');
}
async function browser(){
  const b=await startBrowser(process.argv[2],1380,880);
  const {click,drag,world,key,evaluate:ev,waitFor,screenshot}=b;
  const read=()=>ev('s.doc');
  try{
    for(const hand of [-1,1]){
      await click('#document');await click('[data-act=new]');await delay(130);await key('f');await delay(95);
      await drag('[data-place=identity][data-id=A]',world(0,0));await delay(95);
      let d=await read();const id=d.math.outputs[0];
      await click(world(0,0));await click('#context [data-act=selectionMenu]');await waitFor('dialog.open&&!!$("dialog [data-act=bend]")');
      await key('Escape');await key('Escape');
      for(let j=0;j<5;j++){
        await key('f');await delay(80);
        const src=S.movingEnd(d,id),pos=d.geometry.nodes[id],root=G.port(d,src.side==='from'?'to':'from',src.peer);
        const sign=j%2?-hand:hand,step=j===0?112:j===1?219:j===2?267:318;
        const target={x:root.x+step*sign,y:root.y+(j%2?50:-50)};
        await drag(world(pos.x,pos.y),world(target.x,target.y),0,14);await delay(115);
        const next=await read();
        assert.equal(D.level(next,M.node(next,id).object).power,hand*(j+1));
        assert.equal(await ev('s.events.at(-1).kind'),'construction');
        assert.equal(R.sound(next).status,'derived');
        if(j===3){
          await key('f');await delay(175);await screenshot('rotate-'+(hand>0?'right':'left'));
          await key('z',2);assert.deepEqual(await read(),d);
          await key('y',2);assert.deepEqual(await read(),next);
        }
        d=next;
      }
    }
    assert.deepEqual(b.errors,[]);
    console.log('PASS Starting with an identity, five physical rotations in both directions, Undo and Redo including dual and crossing data. Bend options remain under More.');
  }catch(e){
    console.error(e.message.slice(0,320),e.stack?.split('\n').slice(-4),b.errors,await ev('({r:s.revision,view,notice:$("#message").textContent,dialog:dialog.open,issues:report.issues.map(i=>i.code)})'));
    await screenshot('rotate-error');process.exitCode=1;
  }finally{await b.close();}
}
check();if(!process.argv.includes('--check-only'))browser().catch(e=>{console.error(e);process.exitCode=1;});
