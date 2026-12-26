/* Cantinho da Flávia 2.11 — compras limpas/apagadas não voltam (tombstone comprasApagadas) + offline de verdade + avisos com vibração.
   Guarda o app inteiro no aparelho na primeira visita com internet.
   Depois, todas as telas abrem sem internet; só a nuvem espera.
   Avisos: chegam com o app aberto ou em segundo plano; tocar volta pro app.
   Fechado de vez (fora dos recentes), não acorda sozinho sem servidor de push. */
const CACHE='cantinho-da-flavia-v16';
const ARQUIVOS=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png','inicio.jpg','cycle-diary.js'];
self.addEventListener('install',e=>{
  e.waitUntil(caches.open(CACHE).then(c=>Promise.all(
    ARQUIVOS.map(a=>c.add(a).catch(()=>{}))
  )).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys()
    .then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k))))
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
  if(e.request.mode==='navigate'){
    e.respondWith(fetch(e.request).then(r=>{
      const c=r.clone();caches.open(CACHE).then(cache=>cache.put('index.html',c));return r;
    }).catch(()=>caches.match('index.html').then(r=>r||caches.match('./'))));
    return;
  }
  e.respondWith(caches.match(e.request).then(guardado=>{
    const rede=fetch(e.request).then(r=>{
      if(r&&(r.ok||r.type==='opaque')){
        const c=r.clone();caches.open(CACHE).then(cache=>cache.put(e.request,c));
      }
      return r;
    }).catch(()=>guardado);
    return guardado||rede;
  }));
});
