/* QuizBuilt service worker
   - The app page opens instantly from the saved copy, then refreshes itself in the background.
   - The Supabase library, fonts and icons are cached after the first visit.
   - Database and sign-in requests are never cached.
   Upload this file next to index.html (replace the old sw.js). */
const VER = 'qb-v3';
const SHELL = './index.html';
const PRE = ['./', './index.html', './manifest.webmanifest'];
const CDN = ['cdn.jsdelivr.net', 'unpkg.com', 'fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(VER).then(c => Promise.all(PRE.map(u => c.add(u).catch(() => null)))));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== VER).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

const sig = r => (r.headers.get('etag') || '') + '|' + (r.headers.get('last-modified') || '') + '|' + (r.headers.get('content-length') || '');

async function shell(e) {
  const cache = await caches.open(VER);
  const cached = await cache.match(SHELL);
  const net = fetch(e.request).then(async r => {
    if (r && r.ok) {
      const changed = cached && sig(cached) !== sig(r);
      await cache.put(SHELL, r.clone());
      if (changed) {
        const all = await self.clients.matchAll({ type: 'window' });
        all.forEach(c => c.postMessage({ type: 'qb-update' }));
      }
    }
    return r;
  }).catch(() => null);
  if (cached) { e.waitUntil(net); return cached; }
  return (await net) || new Response('You are offline. Connect to the internet and open QuizBuilt again.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
}

async function swr(req) {
  const cache = await caches.open(VER);
  const hit = await cache.match(req);
  const net = fetch(req).then(r => {
    if (r && (r.ok || r.type === 'opaque')) cache.put(req, r.clone());
    return r;
  }).catch(() => hit);
  return hit || net;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.endsWith('supabase.co') || url.hostname.endsWith('supabase.in')) return;
  if (url.origin === location.origin && url.pathname.endsWith('/sw.js')) return;
  if (req.mode === 'navigate') { e.respondWith(shell(e)); return; }
  if (CDN.includes(url.hostname) || url.origin === location.origin) { e.respondWith(swr(req)); }
});
