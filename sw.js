const C='cats-v11-hide';
const SHELL=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png','apple-touch-icon.png','favicon-32.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('cats-')&&n!==C).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
// Network first, so updates show up; cached copy when offline. Media from other sites is left alone.
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin) return;
  e.respondWith(fetch(e.request).then(r=>{ if(r.ok){const x=r.clone();caches.open(C).then(c=>c.put(e.request,x))} return r })
    .catch(()=>caches.match(e.request,{ignoreSearch:true})));
});
