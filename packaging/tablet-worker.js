'use strict';
// Only the sealed application assets enter this cache. No room, user
// drawing, arbitrary URL, search string or cross-origin response is cached.
const scope=self.registration.scope;
const table=__WEAVE_ASSET_DIGESTS__;
const prefix='weave-tablet-v1|'+scope+'|';
const cacheName=prefix+'__WEAVE_BUILD__';
const assets=new Map(Object.entries(table).map(([file,sum])=>[new URL(file,scope).href,sum]));
const entry=new URL('index.html',scope).href;

async function sealed(url,expected){
  const result=await fetch(url,{cache:'no-store',redirect:'error',credentials:'same-origin'});
  if(!result.ok||result.url!==url||result.type!=='basic')throw Error('Unavailable application asset');
  const bytes=await result.clone().arrayBuffer();
  const sha=await crypto.subtle.digest('SHA-256',bytes);
  const hex=Array.from(new Uint8Array(sha),x=>x.toString(16).padStart(2,'0')).join('');
  if(hex!==expected)throw Error('Unexpected application bytes');
  return result;
}
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const bodies=await Promise.all([...assets].map(async([url,sum])=>[url,await sealed(url,sum)]));
  const cache=await caches.open(cacheName);
  await Promise.all(bodies.map(([url,response])=>cache.put(url,response)));
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==cacheName)await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const url=e.request.url===scope?entry:e.request.url;
  if(!assets.has(url))return;
  e.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    const hit=await cache.match(url,{ignoreVary:true});
    if(hit)return hit;
    const restored=await sealed(url,assets.get(url));
    await cache.put(url,restored.clone());
    return restored;
  })());
});
self.addEventListener('message',e=>{
  if(e.data!=='weave-tablet-ready'||!e.ports[0])return;
  e.waitUntil((async()=>{
    const cache=await caches.open(cacheName);
    const present=(await cache.keys()).map(r=>r.url);
    e.ports[0].postMessage({ok:[...assets.keys()].every(key=>present.includes(key)),count:present.length});
  })());
});
