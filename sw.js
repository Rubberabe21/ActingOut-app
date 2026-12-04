const CACHE = 'acting-arcade-shell-v5';
const SHELL = ['./index.html', './landing/start.css', './landing/start.js', './shared/js/arcade-api.js', './manifest.json', './assets/icon.png', './assets/hub/logo.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('acting-arcade-shell-') && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  const relativePath = url.pathname.slice(new URL(self.registration.scope).pathname.length);
  if (relativePath.startsWith('api/') || relativePath.startsWith('arcade-ws')) return;
  const staticFile = /^(?:(?:landing|shared|hub|games)\/.*\.(?:html|css|js)|index\.html|manifest\.json|assets\/(?:icon\.png|hub\/(?:logo|sfondostart)\.png))$/.test(relativePath);
  if (!staticFile && request.mode !== 'navigate') return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request);
      if (response.ok && response.type === 'basic') await cache.put(request, response.clone()).catch(() => {});
      return response;
    } catch (error) {
      return (await cache.match(request)) || new Response('Arcade non disponibile. Riprova con una connessione.', { status: 503 });
    }
  })());
});
