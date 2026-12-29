/* Cantinho da Flávia 2.12 — compras limpas/apagadas não voltam (tombstone comprasApagadas) + offline de verdade + avisos com vibração.
   Guarda o app inteiro no aparelho na primeira visita com internet.
   Depois, todas as telas abrem sem internet; só a nuvem espera.
   Avisos: chegam com o app aberto ou em segundo plano; tocar volta pro app.
   Fechado de vez (fora dos recentes), não acorda sozinho sem servidor de push. */
const CACHE='cantinho-da-flavia-v17';
const ARQUIVOS=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png','inicio.jpg','cycle-diary.js'];
self.addEventListener('install',e=>{
  e.waitUntil(caches.open(CACHE).then(c=>Promise.all(
    ARQUIVOS.map(a=>c.add(a).catch(()=>{}))
  )).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys()
    .then(ks=>Promise.all(ks.filter(k=>k.startsWith('cantinho-da-flavia-')&&k!==CACHE).map(k=>caches.delete(k))))
    .then(()=>self.clients.claim()));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(lista=>{
    for(const c of lista){if('focus' in c)return c.focus()}
    if(clients.openWindow)return clients.openWindow('./');
  }));
});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const url=new URL(e.request.url);
  if(url.origin!==self.location.origin&&!(url.hostname==='www.gstatic.com'&&url.pathname.startsWith('/firebasejs/')))return;
  if(e.request.mode==='navigate'){
    e.respondWith(fetch(e.request).then(r=>{
      if(r.ok&&r.headers.get('content-type')?.includes('text/html')){const c=r.clone();caches.open(CACHE).then(cache=>cache.put('index.html',c))}return r;
    }).catch(()=>caches.open(CACHE).then(async c=>(await c.match('index.html'))||c.match('./'))));
    return;
  }
  e.respondWith(caches.open(CACHE).then(c=>c.match(e.request)).then(guardado=>{
    const rede=fetch(e.request).then(r=>{
      if(r&&(r.ok||r.type==='opaque')){
        const c=r.clone();caches.open(CACHE).then(cache=>cache.put(e.request,c));
      }
      return r;
    }).catch(()=>guardado);
    return guardado||rede;
  }));
});
