const prefix = 'caja-clara-shell-';
const release = '{{release}}';
const cacheName = prefix + release;
const assets = ['./manifest.webmanifest',
  ...'{{versioned_assets}}'.split(' ').map((file) => `./assets/${release}/${file}`)];

self.addEventListener('install', (event) => {
  const shell = ['./', ...assets].map((url) => new Request(new URL(url, self.registration.scope), { cache: 'reload' }));
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(shell)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith(prefix) && key !== cacheName).map((key) => caches.delete(key))
  )).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const path = url.pathname.slice(scope.pathname.length);
  if (path.startsWith('api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request, { cache: 'no-store' }).then((response) => {
      if (response.status >= 500) throw new Error('Caja Clara no está disponible');
      return response;
    }).catch(async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(scope.href)) || Response.error();
    }));
    return;
  }
  if (assets.includes('./' + path)) {
    event.respondWith(caches.open(cacheName).then(async (cache) =>
      (await cache.match(request)) || fetch(request)));
  }
});
