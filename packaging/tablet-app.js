'use strict';
// This helper is included only in the tablet shell. A shared HTML drawing
// is built from the independent, network-disabled editor template.
var WeaveTablet=(()=>{
  let state='Preparing offline use';
  let info='Keep this tab open until Weave has checked the application files.';
  const entry=new URL('./weave-worker.js',location.href);
  const scope=new URL('./',location.href).href;
  const getLabel=()=>state==='Offline ready'?'Tablet · Offline ready':'Tablet · Install and offline use';
  function setState(name,detail,ok=false){
    state=name;info=detail;
    document.documentElement.dataset.tablet=ok?'ready':'check';
    const badge=$('#labAbout');
    badge.title='Weave 3.0 · '+state;
    const status=$('#tabletStatus');
    if(status){status.textContent=name;$('#tabletInfo').textContent=detail;}
    const item=$('[data-act="tabletGuide"]');
    if(item)item.innerHTML=icon('help')+esc(getLabel());
  }
  function guide(){
    modal('Weave on a tablet','<div class="proofNotice"><strong id="tabletStatus">'+esc(state)+'</strong><p id="tabletInfo">'+esc(info)+'</p></div>'+
      '<h3>Install on iPad</h3><p>In Safari use the browser’s Share menu, then Add to Home Screen. Choose Open as Web App if offered. Open the new icon while online and check for Offline ready here before disconnecting.</p>'+
      '<h3>Use a pen</h3><p>Tap the pen tool, then choose a strand color. Draw a line, turn back for a bend, or outline a box. Draw from an end to extend it. A finger pans and a pinch zooms. Switch to the arrow to reshape or connect.</p>'+
      '<h3>Keep your work</h3><p>Save a JSON copy to Files before changing browsers, switching to the home screen or clearing storage. The home screen can have separate storage. Use Open JSON file to continue in any Weave edition.</p>'+
      '<div class="actions">'+btn('close','','Done','','primary')+'</div>');
  }
  actions.tabletGuide=guide;
  function receipt(worker){
    return new Promise((resolve,reject)=>{
      const ch=new MessageChannel();
      const timer=setTimeout(()=>{ch.port1.close();reject(Error('Timeout'));},5000);
      ch.port1.onmessage=e=>{clearTimeout(timer);ch.port1.close();resolve(!!e.data?.ok);};
      worker.postMessage('weave-tablet-ready',[ch.port2]);
    });
  }
  async function install(){
    if(!window.isSecureContext||!('serviceWorker' in navigator)||location.protocol==='file:'){
      setState('Open in a secure browser','For installation use a private HTTPS address or localhost on this device. You can still edit and save in this tab.');return;
    }
    const sw=navigator.serviceWorker;
    const describe=async()=>{
      const worker=sw.controller;
      if(!worker||worker.scriptURL!==entry.href)return false;
      if(!await receipt(worker))return false;
      setState('Offline ready','This device has cached the editor and the checker. Save your own work separately. The tablet edition has no live AI connection.',true);return true;
    };
    try{
      const registered=await sw.getRegistration(scope);
      if(registered?.scope===scope&&[registered.installing,registered.waiting,registered.active].some(w=>w&&w.scriptURL!==entry.href)){
        setState('Use a separate folder','An existing application controls this location. Open Weave from a dedicated folder.');return;
      }
      sw.addEventListener('controllerchange',()=>describe().catch(()=>{}));
      const cached=await describe();
      const registration=await sw.register(entry.href,{scope,updateViaCache:'none'});
      if(cached)return;
      const installing=registration.installing;
      if(installing){
        const check=()=>{
          if(installing.state==='redundant'&&!registration.active)setState('Offline setup incomplete','Check your connection and the application files, then reopen the page. Save your work before leaving.');
        };
        installing.addEventListener('statechange',check);check();
      }
      await sw.ready;
      if(!await describe()&&!sw.controller)setState('Reload to finish','Save a JSON copy first. Reopen this page to use the cached application.');
    }catch{
      if(state!=='Offline ready')setState('Offline setup incomplete','Check the address and the browser’s site storage permission. Reopen while connected and save any work before leaving.');
    }
  }
  install();
  return {getLabel,guide};
})();