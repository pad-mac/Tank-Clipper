/* Keeps the app itself and what you marked "Keep offline" available without a connection. */
const SHELL = 'tank-shell', KEEP = 'tank-keep', SEEN = 'tank-seen', LIMIT = 1500;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (u.pathname.startsWith('/media/')) { if (e.request.headers.has('range') || u.search === '?s=o') return; return e.respondWith((async () => { const hit = (await (await caches.open(KEEP)).match(e.request)) || (await (await caches.open(SEEN)).match(e.request)); if (hit) return hit; const r = await fetch(e.request); if (r.status === 200) { const c = r.clone(); e.waitUntil(caches.open(SEEN).then(async (s) => { await s.put(e.request, c); const k = await s.keys(); for (const old of k.slice(0, Math.max(0, k.length - LIMIT))) await s.delete(old); }).catch(() => {})); } return r; })()); }
  const page = e.request.mode === 'navigate';
  if (u.pathname.includes('/assets/')) return e.respondWith(caches.open(SHELL).then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; })));
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(SHELL).then((s) => s.put(page ? './' : e.request, c))); } return r; }).catch(async () => (await (await caches.open(SHELL)).match(page ? './' : e.request)) || Response.error()));
});
