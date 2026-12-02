const CACHE='vybe-music-nexus-6-0-compact-premium-r1';
const CORE=['./','./index.html','./style.css','./app.js','./supabase-config.js','./manifest.json','./vybe-icon.svg','./cover-placeholder.svg','./badges/insignia-creador.svg','./badges/insignia-moderador.svg','./icons/vybe-192.png','./icons/vybe-512.png'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(CORE)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const url=new URL(event.request.url);if(url.origin!==self.location.origin)return;
 const path=url.pathname;
 if(event.request.mode==='navigate'){
  event.respondWith(fetch(event.request).then(response=>{if(response.ok){const clone=response.clone();caches.open(CACHE).then(cache=>cache.put('./index.html',clone));}return response;}).catch(()=>caches.match('./index.html')));return;
 }
 const isAppAsset=/\.(css|js|json|svg|png|webp)$/i.test(path);
 if(!isAppAsset)return; // No almacenar audio ni video: evita llenar el cache del telefono.
 event.respondWith(fetch(event.request).then(response=>{if(response.ok)caches.open(CACHE).then(cache=>cache.put(event.request,response.clone()));return response;}).catch(()=>caches.match(event.request)));
});
