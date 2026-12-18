const CACHE = 'acting-arcade-shell-v44';
const SHELL = [
  './index.html', './landing/start.css?v=20261216footer1', './landing/logo-composite.js?v=20261211r', './landing/start.js?v=20261216footer1',
  './hub/index.html', './hub/hub.css?v=20261211i', './hub/hub-flow.css?v=20261211v', './hub/hub-flow.js?v=20261218signup2',
  './shared/css/arcade-ui.css?v=20261209', './shared/js/arcade-api.js?v=20261215remember2',
  './shared/css/studio-characters.css?v=20261211f', './shared/js/studio-characters.js?v=20261211i',
  './shared/js/score-manager.js?v=20261215load1', './manifest.json?v=20261211i',
  './assets/arcade-favicon-48.png', './assets/arcade-icon-180.png', './assets/hub/logo.webp', './assets/hub/sfondostart.webp',
  './assets/hub/characters/front/tommi.webp', './assets/hub/characters/walk/tommi.webp'
];
const PAGE_PATH = /^(?:(?:hub|games\/(?:deadline-drive|feedback-invaders|file-bomber|pixel-punch))\/)?(?:index\.html)?$/;
const CODE_PATH = /^(?:landing|shared|hub|games)\/.*\.(?:css|js)$/i;
const MEDIA_PATH = /^(?:assets\/|games\/[^/]+\/assets\/).*\.(?:aac|gif|ico|jpe?g|m4a|mov|mp3|mp4|ogg|png|svg|wav|webm|webp|woff2?)$/i;

self.addEventListener('install', event => {
  const freshShell = SHELL.map(path => new Request(new URL(path, self.registration.scope), { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(freshShell)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('acting-arcade-shell-') && key !== CACHE)
      .map(key => caches.delete(key)));
    const cache = await caches.open(CACHE);
    for (const file of ['avatar-art.js', 'avatar-editor.js', 'avatar-editor.css']) {
      await cache.delete(new URL('hub/' + file, self.registration.scope), { ignoreSearch: true });
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type !== 'ARCADE_REFRESH_SHELL') return;
  const reply = event.ports?.[0];
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE);
      const freshShell = SHELL.map(path => new Request(new URL(path, self.registration.scope), { cache: 'reload' }));
      await cache.addAll(freshShell);
      reply?.postMessage({ ok: true, cache: CACHE });
    } catch {
      reply?.postMessage({ ok: false });
    }
  })());
});

function offlinePage() {
  const home = new URL('index.html', self.registration.scope).href;
  return new Response(`<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Acting Arcade</title><style>body{margin:0;display:grid;min-height:100vh;place-items:center;background:#090918;color:white;font:16px system-ui}main{max-width:28rem;padding:1.5rem}a{color:#00f3ff;margin-right:1rem}</style><main><h1>Arcade non disponibile</h1><p>Questa pagina non è disponibile sul dispositivo. Riprova quando torna la connessione.</p><a href="">Riprova</a><a href="${home}">Torna alla home</a></main></html>`, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  if (request.headers.has('Range')) return;

  const relativePath = url.pathname.slice(new URL(self.registration.scope).pathname.length);
  const navigation = request.mode === 'navigate' && PAGE_PATH.test(relativePath);
  if (!navigation && !CODE_PATH.test(relativePath) && !MEDIA_PATH.test(relativePath) && relativePath !== 'manifest.json') return;

  const pagePath = relativePath === '' || relativePath.endsWith('/') ? `${relativePath}index.html` : relativePath;
  const cacheKey = navigation ? new URL(pagePath, self.registration.scope).href : request;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE).catch(() => null);
    let response;
    try {
      response = navigation ? await fetch(request, { cache: 'no-cache' }) : await fetch(request);
      if (response.status < 500) {
        if (cache && response.status === 200 && response.type === 'basic') {
          event.waitUntil(cache.put(cacheKey, response.clone()).catch(() => {}));
        }
        return response;
      }
    } catch { /* La pagina o la risorsa potrebbe essere già in cache. */ }

    const cached = await cache?.match(cacheKey).catch(() => null);
    return cached || (navigation ? offlinePage() : response || new Response('', { status: 503 }));
  })());
});
