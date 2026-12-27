/* Keeps the app itself and what you marked "Keep offline" available without a connection. */
const SHELL = 'tank-shell', KEEP = 'tank-keep', SEEN = 'tank-seen', LIMIT = 1500;
/** Stores the page with everything it needs, and drops what belonged to an older version. */
async function shell(res) {
  const c = await caches.open(SHELL), html = await res.clone().text(), old = await c.match('./'); if (old && (await old.text()) === html) return;
  const list = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => new URL(m[1], self.registration.scope).href);
  for (const u of [...list]) { if (!(await c.match(u))) { const r = await fetch(u); if (!r.ok) return; await c.put(u, r); } if (u.endsWith('.css')) for (const m of (await (await c.match(u)).text()).matchAll(/url\((?!data:)["']?([^"')]+)/g)) { const f = new URL(m[1], u).href; list.push(f); if (!(await c.match(f))) await c.put(f, await fetch(f)); } }
  await c.put('./', res); for (const k of await c.keys()) if (k.url !== self.registration.scope && !list.includes(k.url)) await c.delete(k);
}
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(fetch('./').then((r) => (r.ok ? shell(r) : undefined))); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (u.pathname.startsWith('/media/') || u.pathname.startsWith('/icon/')) { if (e.request.headers.has('range') || u.search === '?s=o') return; return e.respondWith((async () => { const hit = (await (await caches.open(KEEP)).match(e.request)) || (await (await caches.open(SEEN)).match(e.request)); if (hit) return hit; const r = await fetch(e.request); if (r.status === 200) { const c = r.clone(); e.waitUntil(caches.open(SEEN).then(async (s) => { await s.put(e.request, c); const k = await s.keys(); for (const old of k.slice(0, Math.max(0, k.length - LIMIT))) await s.delete(old); }).catch(() => {})); } return r; })()); }
  const page = e.request.mode === 'navigate';
  if (u.pathname.includes('/assets/')) return e.respondWith(caches.open(SHELL).then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; })));
  e.respondWith(fetch(e.request).then((r) => { if (r.ok && page) e.waitUntil(shell(r.clone()).catch(() => {})); return r; }).catch(async () => (await (await caches.open(SHELL)).match(page ? './' : e.request)) || Response.error()));
});
