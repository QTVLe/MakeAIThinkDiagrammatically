'use strict';
var View=((M,G)=>{
  const icons={
    box:'M3 6h18v12H3zM12 3v3m0 12v3',multi:'M3 3h12v12H3zM18 9h3v12H9v-3M6 9h6m-3-3v6',layout:'M3 3h7v6H3zM14 3h7v6h-7zM8 15h8v6H8zM6 9v3h12V9m-6 3v3',
    cut:'M5 5a3 3 0 1 0 0 .01M5 19a3 3 0 1 0 0 .01M7 7l14 14M7 17L21 3',compare:'M3 4h18v16H3zM12 3v18M6 10h3m6 4h3',
    pin:'M10 4h10l-2 2-1 6 2 2-1 1-4-1-6 6-1-1 6-6-4-4 1-1 2 1 1-3z',
    book:'M3 5Q7 3 12 6Q17 3 21 5V20Q17 18 12 21Q7 18 3 20ZM12 6V21',
    down:'M6 9l6 6 6-6',download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    history:'M3 5v6h6M4 10a8.5 8.5 0 1 1 .8 7M12 7v5l3 2',
    stars:'M10 5c1.2 6 2 7 8 8-6 1-7 2-8 8-1-6-2-7-8-8 6-1 7-2 8-8ZM19 2v6m-3-3h6',
    panel:'M3 4h18v16H3zM9 4v16',plus:'M5 12h14M12 5v14',minus:'M5 12h14',
    help:'M12 2a10 10 0 1 0 .01 0M9 9a3 3 0 1 1 5 2.2Q12 12.3 12 14m0 3h.01',
    arrow:'M4 3l6 18 2.6-7.6L21 11 4 3z',hand:'M8 12V5a1.6 1.6 0 0 1 3.2 0v6-8a1.6 1.6 0 0 1 3.2 0v8-6a1.6 1.6 0 0 1 3.2 0v7-4a1.6 1.6 0 0 1 3.2 0v6q0 8-8 8-4 0-6-3l-4-7q1-2 3.2-.5L8 14Z',
    undo:'M9 5 3 11l6 6M4 11h11q6 0 6 6v2',redo:'M15 5l6 6-6 6m5-6H9q-6 0-6 6v2',
    fit:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',close:'M6 6l12 12M6 18 18 6',
    check:'M4 12l5 5 11-11',issue:'M12 3 2 21h20zM12 10v4m0 3h.01',
    copy:'M9 9h11v12H9zM5 15H3V3h12v2',delete:'M4 7h16m-14 0 1 14h10l1-14M9 7V3h6v4M10 11v6m4-6v6',
    edit:'m4 16 12-12 4 4L8 20l-5 1zM14 6l4 4',flip:'M3 5h3q4 0 6 7t6 7h3m-18 0h3q2 0 3.5-3M14 8q1-3 4-3h3m-3-3 3 3-3 3m0 8 3 3-3 3',
    open:'M2 18V5h8l2 3h8v3M2 20l3-9h17l-3 9z',new:'M5 3h10l4 4v14H5zM12 10v7m-3.5-3.5h7',
    more:'M5 12h.1m6.9 0h.1m6.9 0h.1',play:'M6 3v18l15-9z',stop:'M5 5h14v14H5z',pause:'M8 5v14m8-14v14',
    wire:'M4 20C4 9 20 15 20 4',right:'M9 6l6 6-6 6'
  };
  const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=(name,size=18)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="${name==='more'?3.5:1.8}"><path d="${icons[name]||''}"/></svg>`;
  const btn=(act,name,text='',title='',cls='')=>`<button type="button" class="${cls}" data-act="${act}" title="${escape(title||text)}" aria-label="${escape(title||text)}">${name?icon(name):''}${escape(text)}</button>`;
  const sym=(d,k)=>`<em style="color:${M.color(d,k)}">${escape(M.label(d,k))}</em>`;
  const types=(d,ts)=>ts.length?ts.map(k=>sym(d,k)).join('<span class="tensor">⊗</span>'):'<em>I</em>';
  function braidIcon(sign) {
    const a='M7 3C7 17 39 17 39 31',b='M39 3C39 17 7 17 7 31',over=sign===1?a:b;
    return `<svg width="46" height="34" viewBox="0 0 46 34" fill="none" stroke-width="3.6" stroke-linecap="round">
      <path d="${a}" stroke="#3066d9"/><path d="${b}" stroke="#e57035"/><path d="${over}" stroke="var(--tile, white)" stroke-width="9"/><path d="${over}" stroke="${sign===1?'#3066d9':'#e57035'}"/></svg>`;
  }
  function palette(d) {
    document.querySelector('#objects').innerHTML=d.math.objects.map(({id:k})=>
      `<div class="object tile"><button data-place="identity" data-id="${k}" title="Drag an identity wire for ${escape(M.label(d,k))}"><span class="swatch strandSwatch" style="background:${M.color(d,k)}"></span><em>${escape(M.label(d,k))}</em></button>
       <button data-act="editSymbol" data-id="${k}" title="Edit label and strand color" aria-label="Edit ${escape(M.label(d,k))}">${icon('more',15)}</button></div>`).join('')||'<p>Define an object to color your wires.</p>';
    document.querySelector('#morphisms').innerHTML=d.math.generators.filter(a=>!a.bend).map(a=>
      `<div class="morphism tile"><button data-place="box" data-id="${a.id}" title="${escape(M.label(d,a.id))} · ${escape(M.nameList(d,a.inputs))} → ${escape(M.nameList(d,a.outputs))}">
       <em class="miniBox">${escape(M.label(d,a.id))}</em><span class="sig">${types(d,a.inputs)} <span>→</span> ${types(d,a.outputs)}</span></button>
       <button data-act="editSymbol" data-id="${a.id}" aria-label="Edit ${escape(M.label(d,a.id))}" title="Edit morphism">${icon('more',15)}</button></div>`).join('')||'<p>Add your first generator.</p>';
    document.querySelector('#braids').innerHTML=[1,-1].map(sign=>`<button class="tile" data-place="braid" data-sign="${sign}" title="${sign===1?'Left strand over right':'Left strand under right'}">${braidIcon(sign)}<span>${sign===1?'Over':'Under'}</span></button>`).join('');
  }
  function draw(d,selected=[],report=G.inspect(d),ai=[],scale=1) {
    const {math:m,geometry:g}=d,sel=new Set(selected),marked=new Set(ai);
    const wires=[],nodes=[],labels=[],ports=[],warnings=[];
    const open=new Set(report.open.map(p=>M.portKey(p.side,p.p)));
    const stroke=(path,color,width,other='')=>`<path d="${path}" stroke="${color}" stroke-width="${width}" stroke-linecap="${other.includes('class="bridge"')?'butt':'round'}" stroke-linejoin="round" fill="none" ${other}/>`;
    for(const w of m.wires) {
      const ps=G.points(d,w),c=M.color(d,M.portType(d,'from',w.from));
      const path=G.path(ps);
      const bad=report.badWires.has(w.id);
      let gap='';
      const under=(side)=>{
        const [k,i]=w[side];
        if(!g.nodes[k].contact)return false;
        const over=M.node(d,k).sign===1?0:1;
        return i===(side==='from'?over:1-over);
      };
      const start=under('from'),end=under('to');
      if(start||end){
        const length=ps.slice(1).reduce((s,p,i)=>s+G.dist(ps[i],p),0);
        const blank=Math.min(12,.46*length);
        if(length>0)gap='pathLength="'+length+'" stroke-dasharray="'+(length-blank*(Number(start)+Number(end)))+' '+(length+2)+'" stroke-dashoffset="'+(start?-blank:0)+'"';
      }
      wires.push(`<g class="wire ${sel.has(w.id)?'selected':''}" data-key="${w.id}">
        ${marked.has(w.id)?stroke(path,'#b89aff',21,'opacity=".55"'):''}
        ${stroke(path,c,15,'class="halo"')}${stroke(path,c,5.5,gap)}
        ${bad?stroke(path,'#fff6ea',2.4,'stroke-dasharray="4 8"'):''}
        ${stroke(path,'transparent',Math.max(18,16/scale),'class="hit"')}</g>`);
      if(bad){const mid=ps[24];warnings.push(`<g transform="translate(${mid.x},${mid.y})" data-fix-wire="${w.id}" class="strandWarning"><title>Review this strand</title><circle r="10" fill="#c34721" stroke="white" stroke-width="2"/><text text-anchor="middle" y="4" font-size="13" fill="white">!</text></g>`);}
    }
    for(const n of m.nodes) {
      const k=n.id,b=g.nodes[k],w=b.width,h=b.height,isSelected=sel.has(k),accent=marked.has(k)?'#8355d7':'#3662df';
      let body='';
      if(M.boundary(n)){
        const c=M.color(d,n.object),s=n.kind==='input'?-1:1;
        body=`<circle r="13" stroke="${accent}" stroke-width="2" class="boundaryBack" fill="transparent"/><rect x="-22" y="${s<0?-43:1}" width="44" height="42" fill="transparent"/>
          ${b.tip&&!isSelected?'':`<text class="math" x="0" y="${s<0?-16:35}" fill="${c}" text-anchor="middle" font-size="24">${escape(M.label(d,n.object))}</text>`}
          <circle r="4.5" fill="${c}"/>`;
      } else if(b.apex){
        const t=escape(M.label(d,n.generator));
        body='<title>'+t+' · drag to shape the turn</title>'+
          '<circle r="12" fill="'+(isSelected||marked.has(k)?accent:'transparent')+'" opacity=".28"/>';
      } else if(Duals.curve(d,n)){
        const map=M.signature(d,n),cup=Duals.curve(d,n)==='cup',side=cup?1:-1;
        const span=(w-40)/2,edge=side*h/2,top=-side*h*.67;
        const col=M.color(d,(cup?map.outputs:map.inputs)[0]);
        const curve='M'+(-span)+' '+edge+' C'+(-span)+' '+top+' '+span+' '+top+' '+span+' '+edge;
        const t=M.label(d,n.generator);
        body='<title>'+escape(t)+' · '+(map.bend?'structural turn':'ordinary generator')+'</title>'+
          (marked.has(k)?stroke(curve,'#b89aff',21,'opacity=".55"'):'')+
          stroke(curve,col,18,'class="turnHalo" opacity="'+(isSelected?'.25':'0')+'"')+
          stroke(curve,col,5.5,'class="turnStroke"')+stroke(curve,'transparent',19)+
          (map.bend?'':'<text class="math turnLabel" x="0" y="'+(side*9+5)+'" font-size="18" fill="#354355" text-anchor="middle">'+escape(t)+'</text>');
      } else if(n.kind==='box') {
        const t=M.label(d,n.generator);
        body=`<rect class="box" x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" fill="white" rx="13" stroke="${isSelected||marked.has(k)?accent:'#354355'}" stroke-width="${isSelected?2.7:1.8}" filter="url(#shadow)"/>
          <text class="math" x="0" y="10" font-size="34" text-anchor="middle" fill="#17253d">${escape(t)}</text>`;
      } else {
        const curves=[0,1].map(i=>G.path(G.strand(d,n,i)));
        const over=n.sign===1?0:1,under=1-over;
        const rail=i=>stroke(curves[i],M.color(d,n.types[i]),5.5);
        body=`<rect x="${-w/2-11}" y="${-h/2-10}" width="${w+22}" height="${h+20}" fill="transparent" stroke="${accent}" stroke-width="1.5" stroke-dasharray="5 5" class="braidBack" rx="15"/>
          ${b.contact?'':'<g transform="translate('+(-b.x)+' '+(-b.y)+')">'+rail(under)+stroke(curves[over],'#fafbfd',18,'class="bridge" pathLength="100" stroke-dasharray="0 32 36 32"')+rail(over)+'</g>'}
          <circle r="25" fill="transparent"/><g class="sign" transform="translate(${w/2+30},0)"><rect x="-21" y="-14" width="42" height="28" rx="14" fill="white" stroke="#d9dfeb"/><text x="0" y="6" text-anchor="middle" font-family="Cambria Math, Georgia, serif" font-style="italic" font-size="20" fill="#42506a">β${n.sign===1?'':'<tspan dy="-8" font-size="12" font-style="normal">−1</tspan>'}</text></g>`;
      }
      nodes.push(`<g transform="translate(${b.x} ${b.y})" data-key="${k}" class="piece ${n.kind} ${isSelected?'selected':''} ${marked.has(k)?'marked':''}">
        ${!M.boundary(n)&&!Duals.curve(d,n)&&marked.has(k)?`<rect x="${-w/2-12}" y="${-h/2-12}" width="${w+24}" height="${h+24}" fill="#efeaff" fill-opacity=".48" stroke="#9061dd" stroke-width="2" rx="18"/>`:''}${body}</g>`);
      for(const a of M.ports(d,n)){
        const p=G.port(d,a.side,a.p),key=M.portKey(a.side,a.p),free=open.has(key),c=M.color(d,a.type);
        if((b.apex||b.contact)&&!free)continue;
        const hide=!free && (M.boundary(n)||n.kind==='braid'||Duals.curve(d,n)) && !isSelected;
        ports.push(`<g class="port ${n.kind==='box'&&M.signature(d,n).bend&&!free?'curveJoint':''} ${free?'free':''} ${M.tip(d,a.side,a.p)?'magnetic':''} ${hide?'quiet':''}" data-port="${key}" data-owner="${k}" transform="translate(${p.x},${p.y})">
          <title>${escape(M.label(d,a.type))} · ${free?'Tap or drag to connect':M.boundary(n)?'Drag to move':'Drag to reconnect'}</title>
          <circle r="${Math.max(12,10/scale)}" fill="transparent"/><circle class="portHalo" r="11" fill="${c}" opacity="0"/>
          <circle r="${free?6.4:4.8}" fill="${free?'white':c}" stroke="${free?c:'white'}" stroke-width="${free?2.6:1.8}" class="pin"/></g>`);
      }
    }
    report.hits.forEach((p,i)=>warnings.push(`<g class="crossWarning" data-hit="${i}" transform="translate(${p.x} ${p.y})">
      <circle r="13" fill="#fff4d7" stroke="#bb7118" stroke-width="1.8"/><text text-anchor="middle" y="5" font-size="15" fill="#865114" font-weight="700">?</text></g>`));
    return [...wires,...nodes,...labels,...ports,...warnings].join('');
  }
  return {escape,icon,btn,sym,types,braidIcon,palette,draw};
})(Model,Geometry);
