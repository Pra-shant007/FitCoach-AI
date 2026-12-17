const offlineCache = 'fitcoach-offline-v1';
self.addEventListener('install',event => {
  event.waitUntil(caches.open(offlineCache).then(cache => cache.add('/offline.html')));
});
self.addEventListener('activate',event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('fitcoach-offline-') && name !== offlineCache) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event => {
  const {request} = event;
  const url = new URL(request.url);
  if (request.method === 'GET' && request.mode === 'navigate' && url.origin === self.location.origin && ['/', '/recovery'].includes(url.pathname)) {
    event.respondWith(fetch(request).catch(async () => (await caches.open(offlineCache)).match('/offline.html')));
  }
});
