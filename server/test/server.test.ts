import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import sharp from 'sharp';

const pic = (c: string) => sharp({ create: { width: 60, height: 80, channels: 3, background: c } }).jpeg().toBuffer();
const COLORS = ['#a02020', '#20a020', '#2020a0', '#a0a020', '#303030'];
let origin = '', hits: string[] = [];
const T0 = Math.floor(Date.now() / 1000) - 86400;
const status = (id: string, text: string, o: any = {}) => ({ type: 'status', id, url: `https://x.com/${o.by ?? 'ada'}/status/${id}`, text, author: { name: o.name ?? 'Ada Example', screen_name: o.by ?? 'ada' }, likes: o.likes ?? 1, reposts: 2, created_timestamp: T0 + Number(id) % 1000, media: o.media ? { all: o.media } : {}, ...(o.to && { replying_to: { screen_name: 'ada', status: o.to } }) });
const long = Array.from({ length: 57 }, (_, i) => status(String(5000 + i), `Part ${i + 1}`));
const fake = createServer(async (q, r) => {
  const u = new URL(q.url!, origin), send = (o: unknown, c = 200) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); }; hits.push(u.pathname);
  const photo = (i: number) => ({ type: 'photo', url: `${origin}/pic/${i}.jpg`, width: 60, height: 80 });
  if (u.pathname.startsWith('/pic/')) { r.writeHead(200, { 'content-type': 'image/jpeg' }); return r.end(await pic(COLORS[parseInt(u.pathname.slice(5)) % 5])); }
  if (u.pathname.startsWith('/vid')) { r.writeHead(200, { 'content-type': 'video/mp4' }); return r.end(Buffer.alloc(5000, 7)); }
  if (u.pathname === '/fx/thread/100') return send({ code: 200, thread: [status('100', 'Reading list on machines\nFour covers', { media: [0, 1, 2, 3].map(photo), likes: 560 })] });
  if (u.pathname === '/fx/thread/300') return send({ code: 200, thread: [status('300', 'A film', { media: [{ type: 'video', url: `${origin}/vid.mp4`, thumbnail_url: `${origin}/pic/4.jpg`, width: 60, height: 80, formats: [{ container: 'mp4', bitrate: 9e6, url: `${origin}/vid-big.mp4` }, { container: 'mp4', bitrate: 2e6, url: `${origin}/vid.mp4` }] }] })] });
  const m = u.pathname.match(/^\/fx\/thread\/(50\d\d)$/); if (m) { const i = Number(m[1]) - 5000; return send({ code: 200, thread: long.slice(i, i + 31) }); }
  if (u.pathname === '/fx/conversation/100') { const p2 = u.searchParams.get('cursor'); return send({ code: 200, replies: p2 ? Array.from({ length: 10 }, (_, i) => status(String(250 + i), `late ${i}`, { by: 'l' + i, name: 'Late', likes: 1000 + i, to: '100' })) : [...Array.from({ length: 30 }, (_, i) => status(String(200 + i), `reply ${i}`, { by: 'b' + i, name: 'Bo ' + i, likes: i, to: '100' })), status('290', 'the author answers', { to: '259' }), status('291', 'stray author reply', { to: '200' })], cursor: p2 ? null : { bottom: 'next' } }); }
  if (u.pathname.startsWith('/fx/conversation/')) return send({ code: 200, replies: [] });
  if (u.pathname === '/page') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(`<title>x</title><meta property="og:title" content="A quiet page &amp; more"><meta property="og:description" content="About glass"><meta property="og:image" content="/pic/2.jpg"><article><img src="/pic/3.jpg" width="900"></article>`); }
  if (q.headers.authorization !== 'Bearer rd') return send({}, 401);
  if (u.pathname === '/rd/collections') return send({ items: [{ _id: 7, title: 'Perfumes', count: 51 }, { _id: 8, title: 'Typefaces', count: 2 }] });
  if (u.pathname === '/rd/collections/childrens') return send({ items: [] });
  if (u.pathname === '/rd/user/stats') return send({ items: [{ _id: -1, count: 3 }] });
  if (u.pathname === '/rd/raindrops/7') { const n = Number(u.searchParams.get('page')); return send({ items: Array.from({ length: n ? 1 : 50 }, (_, i) => ({ link: `${origin}/r/${n}-${i}`, title: `Scent ${n}-${i}`, excerpt: 'smoke and iris', created: '2021-03-04T05:06:07.000Z', cover: i === 0 ? `${origin}/pic/1.jpg` : '', type: 'link', tags: i ? [] : ['niche'] })) }); }
  if (u.pathname === '/rd/raindrops/8') return send({ items: [{ link: 'https://x.com/ada/status/5003', title: 'old thread', created: '2020-01-02T00:00:00.000Z', type: 'link' }, { link: `${origin}/r/0-3`, title: 'again', created: '2020-01-02T00:00:00.000Z', type: 'link' }] });
  send({}, 404);
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r)); origin = `http://127.0.0.1:${(fake.address() as any).port}`;
Object.assign(process.env, { NODE_ENV: 'test', TANK_DATA: mkdtempSync(join(tmpdir(), 'tank-')), TANK_WEB: '/nonexistent', TANK_FX: origin + '/fx', TANK_RAINDROP: origin + '/rd', TANK_ALLOW_LOCAL: '1', TANK_SETUP_CODE: 'abcd-efgh' });
const { build } = await import('../src/app.ts'), { idle, startJobs, stopJobs } = await import('../src/jobs.ts'), D = await import('../src/db.ts'), I = await import('../src/items.ts'), C = await import('../src/config.ts');
/* Lookups on the public web are not part of these tests. */
const app = await build(); let token = '', cats: Record<string, string> = {};
const call = async (method: string, url: string, payload?: unknown, headers: Record<string, string> = {}) => { const r = await app.inject({ method: method as any, url, headers: { ...(token && { authorization: `Bearer ${token}` }), ...headers }, ...(payload !== undefined && { payload: payload as any }) }); return { code: r.statusCode, h: r.headers, raw: r.rawPayload, get json() { return r.json() as any; } }; };
before(() => startJobs());
after(async () => { await stopJobs(); await app.close(); fake.close(); });

test('a fresh server needs the setup code', async () => {
  assert.equal((await call('GET', '/api/home')).code, 401);
  assert.equal((await call('GET', '/api/start')).json.fresh, true);
  assert.equal((await call('POST', '/api/setup', { code: 'nope', password: 'longenough' })).code, 401);
  assert.equal((await call('POST', '/api/setup', { code: 'abcd-efgh', password: 'short' })).code, 400);
  const r = await call('POST', '/api/setup', { code: 'ABCD-EFGH', password: 'longenough' }); assert.equal(r.code, 200); assert.match(String(r.h['set-cookie']), /HttpOnly; SameSite=Lax/);
  assert.equal((await call('POST', '/api/setup', { code: 'abcd-efgh', password: 'longenough' })).code, 409);
  assert.equal((await call('POST', '/api/login', { password: 'wrongwrong' })).code, 401);
  token = (await call('POST', '/api/login', { password: 'longenough' })).json.token;
  const h = (await call('GET', '/api/home')).json; cats = Object.fromEntries(h.categories.map((c: any) => [c.name, c.id])); assert.deepEqual(Object.keys(cats), ['Books', 'Persons', 'Images', 'Posts', 'Objects', 'Places']);
});
test('a cookie cannot be used from another site', async () => {
  const t = token; token = '';
  assert.equal((await call('POST', '/api/currents', { name: 'x' }, { cookie: `tank=${t}`, origin: 'https://evil.example' })).code, 403);
  assert.equal((await call('POST', '/api/currents', { name: 'x' }, { cookie: `tank=${t}` })).code, 403);
  assert.equal((await call('POST', '/api/currents', { name: 'Machines' }, { cookie: `tank=${t}`, origin: 'http://localhost', host: 'localhost' })).code, 200); token = t;
});
let post = '', current = '';
test('a post is previewed with its top comments and the author replies', async () => {
  const d = (await call('POST', '/api/preview', { url: 'look https://x.com/ada/status/100?s=20' })).json;
  assert.equal(d.shots.length, 4); assert.equal(d.author, 'Ada Example'); assert.equal(d.title, 'Reading list on machines'); assert.equal(d.category, cats.Posts); assert.equal(d.comments, 21);
  current = (await call('GET', '/api/home')).json.currents[0].id;
  const s = (await call('POST', '/api/items', { draft: d.id, images: [0, 2], category: cats.Posts, currents: [current], priority: 0 })).json; assert.equal(s.raised, false); post = s.id; await idle();
  const i = (await call('GET', `/api/items/${post}`)).json; assert.equal(i.media.length, 2); assert.ok(i.media.every((m: any) => m.ready && m.palette.length === 7)); assert.deepEqual(i.data.posts[0].media, i.media.map((m: any) => m.id));
  assert.equal(i.data.comments[0].likes, 1009); assert.equal(i.data.comments[1].text, 'the author answers'); assert.equal(i.data.comments[1].reply, '259'); assert.ok(!i.data.comments.some((c: any) => c.text.startsWith('stray')));
  const m = await call('GET', `/media/${i.media[0].id}?s=s`); assert.equal(m.h['content-type'], 'image/webp'); const part = await call('GET', `/media/${i.media[0].id}?s=o`, undefined, { range: 'bytes=0-9' }); assert.equal(part.code, 206); assert.equal(part.raw.length, 10);
});
test('saving it again raises it instead of copying it', async () => {
  D.run('UPDATE items SET surfaced = ? WHERE id = ?', Date.now() - 200 * C.DAY, post); const n = D.get('SELECT count(*) c FROM items')!.c;
  const r = (await call('POST', '/api/items', { url: 'https://twitter.com/ada/status/100', category: cats.Posts })).json; assert.deepEqual(r, { id: post, raised: true }); assert.equal(D.get('SELECT count(*) c FROM items')!.c, n);
  assert.ok((await call('GET', '/api/surface')).json.items.some((i: any) => i.id === post));
});
test('a 57 post thread comes in whole and in order', async () => {
  const s = (await call('POST', '/api/items', { url: 'https://x.com/ada/status/5000' })).json; await idle(); const i = (await call('GET', `/api/items/${s.id}`)).json;
  assert.equal(i.data.posts.length, 57); assert.equal(i.data.posts[56].text, 'Part 57'); assert.equal(i.state, 'ready'); assert.equal(i.category, null);
});
test('covers become books and the post moves to Posts', async () => {
  D.run('DELETE FROM items WHERE id = ?', post); const d = (await call('POST', '/api/preview', { url: 'https://x.com/ada/status/100' })).json;
  const s = (await call('POST', '/api/items', { draft: d.id, category: cats.Books, currents: [current], split: true })).json; await idle();
  const i = (await call('GET', `/api/items/${s.id}`)).json; assert.equal(i.category, cats.Posts); assert.equal(i.linked.length, 4); assert.ok(i.linked.every((b: any) => b.kind === 'book' && b.category === cats.Books && b.media.length === 1 && b.currents[0] === current));
  assert.equal((await call('GET', `/api/items/${i.linked[0].id}`)).json.linked[0].id, s.id); post = s.id; assert.equal(D.get('SELECT count(DISTINCT hash) c FROM media WHERE hash IS NOT NULL')!.c, 4);
});
test('videos stay a still image unless the category asks for them', async () => {
  const a = (await call('POST', '/api/items', { draft: (await call('POST', '/api/preview', { url: 'https://x.com/ada/status/300' })).json.id, category: cats.Images })).json; await idle();
  let i = (await call('GET', `/api/items/${a.id}`)).json; assert.deepEqual(i.media.map((m: any) => m.kind), ['image']); assert.equal(i.video, true);
  D.run('DELETE FROM items WHERE id = ?', a.id); assert.equal((await call('PATCH', `/api/categories/${cats.Images}`, { rules: { videos: true } })).json.rules.videos, true);
  const b = (await call('POST', '/api/items', { draft: (await call('POST', '/api/preview', { url: 'https://x.com/ada/status/300' })).json.id, category: cats.Images })).json; await idle();
  i = (await call('GET', `/api/items/${b.id}`)).json; assert.deepEqual(i.media.map((m: any) => m.kind), ['image', 'video']); assert.equal(i.media[1].bytes, 5000);
});
test('pages, own text and own files', async () => {
  const d = (await call('POST', '/api/preview', { url: `${origin}/page?utm_source=x` })).json; assert.equal(d.title, 'A quiet page & more'); assert.equal(d.shots.length, 2);
  await call('POST', '/api/items', { draft: d.id, category: cats.Objects });
  const t = (await call('POST', '/api/items', { text: 'Merry Christmas from Zürich', currents: [current] })).json; assert.ok(t.id);
  const b = '----x', img = await pic('#ff0000'), form = Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="f"; filename="Red card.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`), img, Buffer.from(`\r\n--${b}--\r\n`)]);
  const up = (await call('POST', '/api/uploads', form, { 'content-type': `multipart/form-data; boundary=${b}` })).json.files[0]; assert.equal(up.w, 60);
  const s = (await call('POST', '/api/items', { uploads: [up.id], category: cats.Images })).json, i = (await call('GET', `/api/items/${s.id}`)).json; assert.equal(i.kind, 'image'); assert.equal(i.media[0].ready, true);
  assert.equal((await call('POST', '/api/items', {})).code, 400); await idle();
});
test('search finds words, accents, comments and notes', async () => {
  const q = async (s: string) => (await call('GET', `/api/items?q=${encodeURIComponent(s)}`)).json.total;
  assert.equal(await q('zurich'), 1); assert.equal(await q('machi'), 1); assert.equal(await q('author answers'), 1); assert.equal(await q('nothinglikethis'), 0); assert.equal(await q('"* OR ('), 0);
  await call('PATCH', `/api/items/${post}`, { note: 'ask Mira about this' }); assert.equal(await q('mira'), 1);
  await call('PATCH', `/api/items/${post}`, { deleted: true }); assert.equal(await q('mira'), 0); assert.equal((await call('GET', '/api/trash')).json.items.length, 1); await call('PATCH', `/api/items/${post}`, { deleted: false }); assert.equal(await q('mira'), 1);
});
test('what you typed is never overwritten by a lookup', async () => {
  const b = (await call('GET', `/api/items/${post}`)).json.linked[0].id; await call('PATCH', `/api/items/${b}`, { fields: { author: 'Mine', year: '' } }); I.fill(b, 'Open Library', { author: 'Theirs', year: 1999 });
  const f = (await call('GET', `/api/items/${b}`)).json.fields; assert.deepEqual(f, { author: { v: 'Mine', src: 'You' }, year: { v: '1999', src: 'Open Library' } });
});
test('priority decides how long something stays on Surface', () => {
  const u = D.get('SELECT id FROM users')!.id, now = Date.now(), made: Record<string, string> = {};
  [[0, 119], [0, 121], [1, 29], [1, 31], [2, 13], [2, 15], [3, 3], [3, 5]].forEach(([p, d]) => { made[`${p}:${d}`] = I.insert(u, { kind: 'text', title: `p${p} d${d}`, priority: p, saved: now - d * C.DAY }); });
  const up = new Set(I.surface(u, now, now, 0, 200).items.map((i: any) => i.id)); assert.deepEqual(Object.keys(made).filter((k) => up.has(made[k])), ['0:119', '1:29', '2:13', '3:3']);
  const order = I.surface(u, now, now, 0, 200).items.map((i: any) => i.title), hi = I.insert(u, { kind: 'text', title: 'high, 10 days', priority: 0, saved: now - 10 * C.DAY }), no = I.insert(u, { kind: 'text', title: 'no, 1 day', priority: 3, saved: now - C.DAY }); assert.ok(order.length);
  const o = I.surface(u, now, now, 0, 200).items.map((i: any) => i.id); assert.ok(o.indexOf(hi) < o.indexOf(no));
  const d = I.depths(u, now); assert.equal(d.week, 1); assert.equal(d.week + d.months.reduce((a, m) => a + m.count, 0) + I.surface(u, now, now).total, d.total);
  for (const m of d.months) assert.equal(I.depth(u, now, m.key, 0, 500).length, m.count); for (const i of [...Object.values(made), hi, no]) D.run('DELETE FROM items WHERE id = ?', i);
});
test('one old thing rises a day, and says why', () => {
  const u = D.get('SELECT id FROM users')!.id, now = Date.now(); D.run('DELETE FROM rises');
  const old = ['cathedral masonry geometry', 'perfume from grasse', 'volcano photographs'].map((t, k) => { const i = I.insert(u, { kind: 'text', title: t, saved: now - (240 + k) * C.DAY }); I.index(i); return i; });
  const f = I.insert(u, { kind: 'text', title: 'Gothic cathedral and its geometry' }); I.index(f);
  const r = I.surface(u, now, now).risen!; assert.equal(r.id, old[0]); assert.equal(r.reason, 'Shares a subject with something you saved today'); assert.equal(r.from, '8 months');
  assert.equal(I.surface(u, now, now).risen!.id, old[0]); const next = I.surface(u, now + C.DAY, now).risen; assert.notEqual(next?.id, old[0]);
  for (const i of [...old, f]) D.run('DELETE FROM items WHERE id = ?', i);
});
test('raindrop folders keep their dates and sink there', async () => {
  assert.equal((await call('POST', '/api/import/raindrop/folders', { token: 'bad' })).code, 400);
  const f = (await call('POST', '/api/import/raindrop/folders', { token: 'rd' })).json.folders; assert.deepEqual(f.map((x: any) => [x.name, x.count]), [['Perfumes', 51], ['Typefaces', 2], ['Unsorted', 3]]);
  D.run("DELETE FROM items WHERE dedupe = 'x:5000'");
  await call('POST', '/api/import', { source: 'raindrop', folders: [{ ...f[0], to: 'current' }, { ...f[1], to: 'category' }] });
  for (let k = 0; k < 400 && (await call('GET', '/api/import')).json.runs[0].state === 'running'; k++) await new Promise((r) => setTimeout(r, 25));
  const run = (await call('GET', '/api/import')).json.runs[0]; assert.deepEqual([run.state, run.total, run.done, run.skipped], ['done', 53, 53, 1]);
  D.run('UPDATE jobs SET due = 0'); await idle(); const h = (await call('GET', '/api/home')).json, c = h.currents.find((x: any) => x.name === 'Perfumes'), t = h.categories.find((x: any) => x.name === 'Typefaces'); assert.equal(c.count, 51); assert.equal(t.count, 2);
  const got = (await call('GET', `/api/items?current=${c.id}&limit=100`)).json.items; assert.ok(got.every((i: any) => i.saved === Date.parse('2021-03-04T05:06:07Z'))); assert.equal(got.filter((i: any) => i.pics).length, 2);
  assert.equal((await call('GET', '/api/depth')).json.months.find((m: any) => m.key === '2021-03').count, 51);
  const x = (await call('GET', `/api/items?category=${t.id}`)).json.items.find((i: any) => i.source === 'x.com'); assert.equal(x.saved, Date.parse('2020-01-02')); const full = (await call('GET', `/api/items/${x.id}`)).json; assert.equal(full.data.posts.length, 54); assert.equal(full.title, 'old thread');
});
test('export holds everything, leaves secrets out, and comes back', async () => {
  const before = { items: D.get('SELECT count(*) c FROM items')!.c, media: D.get('SELECT count(DISTINCT hash) c FROM media WHERE hash IS NOT NULL')!.c }, r = await call('GET', '/api/export'); assert.equal(r.code, 200); assert.equal(Number(r.h['content-length']), r.raw.length); assert.match(String(r.h['content-disposition']), /tank-\d{4}-\d\d-\d\d\.zip/);
  assert.ok(!r.raw.includes('s2:')); assert.ok(!r.raw.includes('secret.raindrop')); const txt = r.raw.toString('latin1'); assert.ok(txt.includes('README.txt')); assert.ok(txt.includes('NETSCAPE-Bookmark-file-1'));
  D.run('DELETE FROM items'); D.run('DELETE FROM currents'); rmSync(C.dirs.media, { recursive: true }); mkdirSync(C.dirs.media); const b = '----y', form = Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="f"; filename="t.zip"\r\nContent-Type: application/zip\r\n\r\n`), r.raw, Buffer.from(`\r\n--${b}--\r\n`)]), back = await call('POST', '/api/restore', form, { 'content-type': `multipart/form-data; boundary=${b}` });
  assert.deepEqual(back.json, before); assert.equal((await call('GET', `/media/${D.get("SELECT id FROM media WHERE hash IS NOT NULL AND kind = 'image'")!.id}?s=o`)).code, 200); assert.equal(D.get('SELECT count(*) c FROM items')!.c, before.items); assert.equal((await call('GET', '/api/home')).code, 200); assert.equal((await call('GET', '/api/items?q=mira')).json.total, 1); assert.equal((await call('POST', '/api/login', { password: 'longenough' })).code, 200); assert.ok((await call('GET', '/api/import')).json.raindrop);
  const bad = Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="f"; filename="t.zip"\r\n\r\n`), Buffer.from('not a zip'), Buffer.from(`\r\n--${b}--\r\n`)]); assert.equal((await call('POST', '/api/restore', bad, { 'content-type': `multipart/form-data; boundary=${b}` })).code, 400); assert.equal(D.get('SELECT count(*) c FROM items')!.c, before.items);
});
test('trash empties after 60 days, files included', async () => {
  const i = (await call('GET', `/api/items/${post}`)).json.linked[0].id; D.run('UPDATE items SET deleted = ? WHERE id = ?', Date.now() - 59 * C.DAY, i); assert.equal(I.emptyTrash(), 0); D.run('UPDATE items SET deleted = ? WHERE id = ?', Date.now() - 61 * C.DAY, i); assert.equal(I.emptyTrash(), 1); assert.equal(D.get('SELECT 1 FROM items WHERE id = ?', i), undefined);
});
test('the private network is out of reach', async () => {
  const { spawnSync } = await import('node:child_process'); const o = spawnSync(process.execPath, ['--input-type=module', '-e', `const {grab}=await import('${join(import.meta.dirname, '../src/net.ts')}');for(const u of ['http://127.0.0.1/','http://localhost/','http://169.254.169.254/','http://[::1]/','http://[::ffff:10.0.0.1]/','file:///etc/passwd']){try{await grab(u);console.log('OPEN '+u)}catch(e){console.log('ok')}}`], { env: { ...process.env, TANK_ALLOW_LOCAL: '' }, encoding: 'utf8' }); assert.equal(o.stdout.trim(), Array(6).fill('ok').join('\n'), o.stderr);
});
