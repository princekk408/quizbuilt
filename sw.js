/* QuizBuilt offline shell + lightweight static asset cache. Supabase API data is never cached. */
const QB_CACHE = 'quizbuilt-shell-v6';
const QB_SHELL = ['./', './index.html', './manifest.webmanifest'];
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(QB_CACHE);
    // Cache each shell file independently so a missing optional manifest cannot block installation.
    for (const url of QB_SHELL) {
      try { await cache.add(new Request(url, { cache: 'reload' })); } catch (_) {}
    }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('quizbuilt-') && k !== QB_CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Never cache Supabase data, auth, RPC calls, or storage responses.
  if (url.hostname.endsWith('.supabase.co')) return;
  // Cache-first for same-origin app shell and static files; refresh cache in background.
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(QB_CACHE);
      const cached = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
      const network = fetch(req).then(response => {
        if (response && response.ok && (response.type === 'basic' || response.type === 'default')) cache.put(req, response.clone()).catch(() => {});
        return response;
      }).catch(() => null);
      if (cached) { event.waitUntil(network); return cached; }
      const fresh = await network;
      if (fresh) return fresh;
      if (req.mode === 'navigate') return (await cache.match('./index.html')) || Response.error();
      return Response.error();
    })());
    return;
  }
  // Cache CDN scripts and fonts after first successful use for more resilient repeat visits.
  if (['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname)) {
    event.respondWith((async () => {
      const cache = await caches.open(QB_CACHE + '-cdn');
      const cached = await cache.match(req);
      const fresh = fetch(req).then(response => { if (response && response.ok) cache.put(req, response.clone()).catch(() => {}); return response; }).catch(() => null);
      if (cached) { event.waitUntil(fresh); return cached; }
      return (await fresh) || Response.error();
    })());
  }
});
