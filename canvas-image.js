'use strict';
// Generate from the diagram renderer only. Never read other windows, the
// desktop, the user's files, the clipboard, the surrounding UI or a webcam.
var CanvasImage=(()=>{
  function framing(d,mode){
    if(mode==='viewport')return {x:-view.x/view.z,y:-view.y/view.z,width:canvas.clientWidth/view.z,height:canvas.clientHeight/view.z};
    const r=G.bounds(d);
    if(!r)return {x:-300,y:-200,width:600,height:400};
    const padding=58,width=Math.max(330,r.width+padding*2),height=Math.max(245,r.height+padding*2);
    return {x:r.x-width/2,y:r.y-height/2,width,height};
  }
  async function render(d,p){
    const frame=framing(d,p.framing),dark=document.documentElement.dataset.theme==='dark';
    const scale=Math.min(2.25,1440/frame.width,1200/frame.height);
    const width=Math.max(1,Math.round(frame.width*scale)),height=Math.max(1,Math.round(frame.height*scale));
    const bg=dark?'#111925':'#fafbfd',fg=dark?'#eef4ff':'#17253d',plate=dark?'#243247':'#ffffff',edge=dark?'#97acd0':'#354355';
    const body=V.draw(d,p.selection,G.inspect(d),p.highlights,scale);
    const css='.math{font-family:Georgia,serif;font-style:italic}.turnLabel{fill:'+fg+'}'+
      '.box rect.box{fill:'+plate+';stroke:'+edge+';filter:none}.piece.box text{fill:'+fg+'}'+
      '.halo,.hit,.boundaryBack,.braidBack,.quiet,.portHalo{display:none}.bridge{stroke:'+bg+'}'+
      '.selected .halo{display:block;opacity:.27}.selected .boundaryBack,.selected .braidBack{display:block}'+
      '.selected rect.box{stroke:#699efa;stroke-width:3}.marked rect.box{stroke:#ac83ff;stroke-width:3}'+
      '.port .pin{stroke:'+bg+'}.turnLabel{font-size:17px}.wire path:not(.bridge),.turnStroke,.braid path:not(.bridge),.input text,.output text{'+
      (dark?'filter:brightness(1.34)':'')+'}';
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="'+[frame.x,frame.y,frame.width,frame.height].join(' ')+'" preserveAspectRatio="none"><style>'+css+'</style>'+body+'</svg>';
    const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
    try{
      const img=new Image();img.src=url;await img.decode();
      const c=document.createElement('canvas');c.width=width;c.height=height;
      const ctx=c.getContext('2d');ctx.fillStyle=bg;ctx.fillRect(0,0,width,height);ctx.drawImage(img,0,0);
      const png=c.toDataURL('image/png').split(',')[1];
      M.ensure(png?.length<4000000,'Large image.');
      return {frame,width,height,png};
    }finally{URL.revokeObjectURL(url);}
  }
  async function respond(l,p){
    if(!l.sharing)return;
    const pick=()=>p.proposal?l.proposal?.id===p.proposal&&l.proposal.doc:s.doc;
    const ok=()=>l.sharing&&l.ready&&!l.pending&&!gesture&&!playing&&p.revision===s.revision;
    let image={declined:true};
    try{
      const d=pick();
      if(ok()&&d){
        const result=await render(d,p);
        if(ok()&&d===pick())image=result;
      }
    }catch{/* A render failure never falls back to desktop capture. */}
    try{
      await l.post('canvas_frame',{...image,revision:p.revision,request:p.request});
      if(image.png){
        l.lastImage=p.revision;
        if(drawer==='ai')renderDrawer();
      }
    }catch{/* Stale, expired or revoked frame. */}
  }
  function panel(l){
    return '<div class="imageAccess"><button class="outline full" type="button" data-act="shareImages" aria-pressed="'+!!l.sharing+'">'+
      (l.sharing?'Stop sharing diagram images':'Share diagram images')+'</button><small>'+
      (l.sharing?'Enabled for this tab until it disconnects.'+(l.lastImage!=null?' Last sent at r'+l.lastImage+'.':''):
        'Off in this tab. A connected MCP client can already read the graph and verification data.')+'</small></div>';
  }
  async function toggle(){
    if(live.sharing){
      live.sharing=false;
      try{await live.post('share_canvas',{enabled:false});}catch(e){message(e.message);}
      renderDrawer();return;
    }
    const revision=s.revision;
    modal('Share diagram images?','<p>A connected MCP client may request a PNG of the committed drawing or a pending proposal, including the diagram labels, selection and highlights.</p>'+
      '<p>Only the diagram layer is rendered. There is no desktop capture. A client may send an image to its model provider.</p>'+
      '<p>Sharing ends when this tab disconnects. You can stop it in the AI panel. Edit approval settings stay the same.</p>',()=>{
        M.ensure(live?.ready&&revision===s.revision,'The session changed. Review again.');
        live.post('share_canvas',{enabled:true}).catch(e=>message(e.message,4000));return true;
      },'Allow in this tab');
  }
  return {respond,panel,toggle,render};
})();
