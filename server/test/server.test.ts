import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import sharp from 'sharp';

const pic = (c: string) => sharp({ create: { width: 60, height: 80, channels: 3, background: c } }).jpeg().toBuffer();
const COLORS = ['#a02020', '#20a020', '#2020a0', '#a0a020', '#303030'];
let origin = '', hits: string[] = [], names = new Set<string>(), closed = true;
const T0 = Math.floor(Date.now() / 1000) - 86400;
const status = (id: string, text: string, o: any = {}) => ({ type: 'status', id, url: `https://x.com/${o.by ?? 'ada'}/status/${id}`, text, author: { name: o.name ?? 'Ada Example', screen_name: o.by ?? 'ada' }, likes: o.likes ?? 1, reposts: 2, created_timestamp: T0 + Number(id) % 1000, media: o.media ? { all: o.media } : {}, ...(o.to && { replying_to: { screen_name: 'ada', status: o.to } }) });
const long = Array.from({ length: 57 }, (_, i) => status(String(5000 + i), `Part ${i + 1}`));
const fake = createServer(async (q, r) => {
  const u = new URL(q.url!, origin), send = (o: unknown, c = 200) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); }; hits.push(u.pathname); names.add(q.headers['user-agent'] ?? '');
  const photo = (i: number) => ({ type: 'photo', url: `${origin}/pic/${i}.jpg`, width: 60, height: 80 });
  if (u.pathname.startsWith('/pic/')) { r.writeHead(200, { 'content-type': 'image/jpeg' }); return r.end(await pic(COLORS[parseInt(u.pathname.slice(5)) % 5])); }
  if (u.pathname.startsWith('/vid')) { r.writeHead(200, { 'content-type': 'video/mp4' }); return r.end(Buffer.alloc(5000, 7)); }
  if (u.pathname === '/fx/thread/100') return send({ code: 200, thread: [status('100', 'Reading list on machines\nFour covers', { media: [0, 1, 2, 3].map(photo), likes: 560 })] });
  if (u.pathname === '/fx/thread/300') return send({ code: 200, thread: [status('300', 'A film', { media: [{ type: 'video', url: `${origin}/vid.mp4`, thumbnail_url: `${origin}/pic/4.jpg`, width: 60, height: 80, formats: [{ container: 'mp4', bitrate: 9e6, url: `${origin}/vid-big.mp4` }, { container: 'mp4', bitrate: 2e6, url: `${origin}/vid.mp4` }] }] })] });
  const m = u.pathname.match(/^\/fx\/thread\/(50\d\d)$/); if (m) { const i = Number(m[1]) - 5000; return send({ code: 200, thread: long.slice(i, i + 31) }); }
  if (u.pathname === '/fx/conversation/100') { const p2 = u.searchParams.get('cursor'); return send({ code: 200, replies: p2 ? Array.from({ length: 10 }, (_, i) => status(String(250 + i), `late ${i}`, { by: 'l' + i, name: 'Late', likes: 1000 + i, to: '100' })) : [...Array.from({ length: 30 }, (_, i) => status(String(200 + i), `reply ${i}`, { by: 'b' + i, name: 'Bo ' + i, likes: i, to: '100', ...(i === 28 && { media: [photo(3)] }), ...(i === 29 && { media: [{ type: 'video', url: `${origin}/vid.mp4`, thumbnail_url: `${origin}/pic/4.jpg`, width: 60, height: 80 }] }) })), status('290', 'the author answers', { to: '259' }), status('291', 'stray author reply', { to: '200' })], cursor: p2 ? null : { bottom: 'next' } }); }
  if (u.pathname === '/fx/thread/400') return send({ code: 200, thread: [{ ...status('400', 'Much talked about'), replies: 131 }] });
  if (u.pathname === '/fx/conversation/400') { const k = Number(u.searchParams.get('cursor') ?? 0); return send({ code: 200, replies: [...Array.from({ length: k < 6 ? 20 : 10 }, (_, i) => { const n = k * 20 + i; return status(String(40000 + n), `said ${n}`, { by: 'c' + n, name: 'Cy ' + n, likes: 500 - n, to: '400', ...(n === 125 && { media: [photo(2)] }) }); }), ...(k === 5 ? [status('49000', 'answered late', { to: '40101' })] : [])], cursor: k < 6 ? { bottom: String(k + 1) } : null }); }
  if (u.pathname.startsWith('/fx/conversation/')) return send({ code: 200, replies: [] });
  if (u.pathname === '/wiki') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end('<title>Ada</title><meta property="og:title" content="Ada"><meta property="og:description" content="Mathematician"><article><img src="/pic/1.jpg" width="900" alt="One"><img src="/pic/2.jpg" width="900" alt="Two"><img src="/pic/3.jpg" width="900" alt="Three"></article>'); }
  if (u.pathname === '/page') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(`<title>x</title><meta property="og:title" content="A quiet page &amp; more"><meta property="og:description" content="About glass"><meta property="og:image" content="/pic/2.jpg"><article><img src="/pic/3.jpg" width="900"></article>`); }
  if (u.pathname === '/cover.png') { r.writeHead(200, { 'content-type': 'image/png' }); return r.end(readFileSync(join(import.meta.dirname, 'cover.png'))); }
  if (u.pathname === '/album/music-has-the-right-to-children') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(closed ? '<html><head><title>Client Challenge</title></head><body>JavaScript is disabled in your browser.</body></html>' : '<title>Music</title><meta property="og:title" content="MUSIC HAS THE RIGHT TO CHILDREN"><meta property="og:description" content="17 track album"><meta property="og:image" content="/pic/1.jpg">'); }
  if (u.pathname === '/shut') { r.writeHead(403, { 'content-type': 'text/html' }); return r.end('<title>Just a moment...</title>'); }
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
const { build } = await import('../src/app.ts'), { idle, startJobs, stopJobs } = await import('../src/jobs.ts'), D = await import('../src/db.ts'), I = await import('../src/items.ts'), C = await import('../src/config.ts'), { calm } = await import('../src/words.ts'), { sleep } = await import('../src/ocr.ts'), { hollow } = await import('../src/sources/web.ts'), { local } = await import('../src/net.ts');
/* Lookups on the public web are not part of these tests. */
const app = await build(); let token = '', cats: Record<string, string> = {};
const call = async (method: string, url: string, payload?: unknown, headers: Record<string, string> = {}) => { const r = await app.inject({ method: method as any, url, headers: { ...(token && { authorization: `Bearer ${token}` }), ...headers }, ...(payload !== undefined && { payload: payload as any }) }); return { code: r.statusCode, h: r.headers, raw: r.rawPayload, get json() { return r.json() as any; } }; };
before(() => startJobs());
after(async () => { await sleep(); await stopJobs(); await app.close(); fake.close(); });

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
  const i = (await call('GET', `/api/items/${post}`)).json; const own = i.media.filter((m: any) => !m.part); assert.equal(own.length, 2); assert.ok(i.media.every((m: any) => m.ready && m.palette.length === 7)); assert.deepEqual(i.data.posts[0].media, own.map((m: any) => m.id));
  const said = i.data.comments.filter((c: any) => c.media), under = i.media.filter((m: any) => m.part === 'comment'); assert.deepEqual(said.map((c: any) => c.text), ['reply 29', 'reply 28']); assert.deepEqual(said.flatMap((c: any) => c.media), under.map((m: any) => m.id)); assert.ok(under.every((m: any) => m.kind === 'image')); assert.equal(i.pics, 2);
  /* The image layout shows one picture for each entry, or all of them. Pictures under comments belong to neither. */
  const all = (await call('GET', '/api/items?pics=all&q=machines')).json, one = (await call('GET', '/api/items?pics=1&q=machines')).json; assert.equal(all.total, 1); assert.equal(all.pictures, 2); assert.deepEqual(all.items[0].media.map((m: any) => m.id), own.map((m: any) => m.id)); assert.equal(one.total, 1); assert.equal(one.pictures, undefined);
  assert.equal((await call('PATCH', `/api/categories/${cats.Posts}`, { rules: { layout: 'stream' } })).json.rules.layout, 'stream'); assert.equal((await call('PATCH', `/api/categories/${cats.Posts}`, { rules: { layout: 'nonsense' } })).json.rules.layout, 'stream'); await call('PATCH', `/api/categories/${cats.Posts}`, { rules: { layout: 'mixed' } });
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
test('more comments come in after saving, up to all of them', async () => {
  const d = (await call('POST', '/api/preview', { url: 'https://x.com/ada/status/400' })).json; assert.equal(d.replies, 131); assert.equal(d.comments, 20);
  const s = (await call('POST', '/api/items', { draft: d.id, comments: 50 })).json; await idle(); const get = async () => (await call('GET', `/api/items/${s.id}`)).json; let i = await get(); assert.equal(i.data.comments.length, 50); assert.equal(i.data.comments[49].text, 'said 49'); assert.equal(i.more, false);
  /* Saving it again with a larger choice adds to it, and pictures under the new ones come along. */
  assert.equal((await call('POST', '/api/items', { url: 'https://x.com/ada/status/400', comments: 'all' })).json.raised, true); await idle(); i = await get(); assert.equal(i.data.comments.length, 131); assert.equal(new Set(i.data.comments.map((c: any) => c.id)).size, 131);
  const late = i.data.comments.findIndex((c: any) => c.text === 'answered late'); assert.equal(i.data.comments[late - 1].text, 'said 101'); assert.equal(i.data.comments.at(-1).text, 'said 129'); assert.equal(i.media.filter((m: any) => m.part === 'comment' && m.ready).length, 1);
  assert.equal((await call('POST', `/api/items/${s.id}/reread`)).json.read, true); await idle(); assert.equal((await get()).data.comments.length, 131); assert.equal((await call('GET', '/api/items?q=said%20129')).json.total, 1); D.run('DELETE FROM items WHERE id = ?', s.id);
});
test('a person can get another photo, and the old one stays', async () => {
  const s = (await call('POST', '/api/items', { url: `${origin}/wiki`, category: cats.Persons })).json; await idle(); const one = (await call('GET', `/api/items/${s.id}`)).json; assert.equal(one.kind, 'person'); assert.equal(one.media.length, 3);
  const two = (await call('POST', `/api/items/${s.id}/photo`, { media: one.media[2].id })).json; assert.deepEqual(two.media.map((m: any) => m.id), [one.media[2].id, one.media[0].id, one.media[1].id]);
  await call('POST', `/api/items/${s.id}/drop`, { media: [one.media[1].id] }); const more = (await call('GET', `/api/items/${s.id}/photos`)).json.photos; assert.deepEqual(more.map((m: any) => m.alt), ['Two']);
  const back = (await call('POST', `/api/items/${s.id}/photo`, { src: more[0].src })).json; assert.equal(back.media.length, 3); assert.equal(back.media[0].alt, 'Two'); assert.ok(back.media[0].ready); assert.equal((await call('GET', '/api/items?category=' + cats.Persons)).json.items.find((i: any) => i.id === s.id).media[0].id, back.media[0].id);
  assert.equal((await call('POST', `/api/items/${s.id}/photo`, { src: `${origin}/pic/4.jpg` })).code, 400); D.run('DELETE FROM items WHERE id = ?', s.id);
});
test('covers become books and the post moves to Posts', async () => {
  D.run('DELETE FROM items WHERE id = ?', post); const d = (await call('POST', '/api/preview', { url: 'https://x.com/ada/status/100' })).json;
  const s = (await call('POST', '/api/items', { draft: d.id, category: cats.Books, currents: [current], split: true })).json; await idle();
  const i = (await call('GET', `/api/items/${s.id}`)).json; assert.equal(i.category, cats.Posts); assert.equal(i.linked.length, 4); assert.ok(i.linked.every((b: any) => b.kind === 'book' && b.category === cats.Books && b.media.length === 1 && b.currents[0] === current));
  assert.equal((await call('GET', `/api/items/${i.linked[0].id}`)).json.linked[0].id, s.id); post = s.id; assert.equal(D.get('SELECT count(DISTINCT hash) c FROM media WHERE hash IS NOT NULL')!.c, 5);
});
test('reading a post again keeps its place, its words and its pictures', async () => {
  await call('PATCH', `/api/items/${post}`, { note: 'mine', priority: 2 }); const a = (await call('GET', `/api/items/${post}`)).json, gone = a.media.at(-1).id;
  /* A comment that X no longer shows stays, and one saved without its picture gets it. */
  const data = JSON.parse(D.get('SELECT data FROM items WHERE id = ?', post)!.data); delete data.comments.find((c: any) => c.media?.[0] === gone).media; data.comments.push({ id: '9999', name: 'Old', handle: 'old', text: 'since deleted', likes: 3 }); D.run('UPDATE items SET data = ? WHERE id = ?', JSON.stringify(data), post); D.run('DELETE FROM media WHERE id = ?', gone);
  const r = (await call('POST', `/api/items/${post}/reread`)).json; assert.equal(r.read, true); await idle(); const b = (await call('GET', `/api/items/${post}`)).json;
  assert.deepEqual([b.category, b.priority, b.note, b.saved, b.surfaced, b.title], [a.category, 2, 'mine', a.saved, a.surfaced, a.title]); assert.equal(b.media.length, a.media.length); assert.ok(b.media.every((m: any) => m.ready)); assert.deepEqual(b.media.slice(0, -1).map((m: any) => m.id), a.media.slice(0, -1).map((m: any) => m.id));
  assert.equal(b.data.comments.at(-1).text, 'since deleted'); assert.equal(b.linked.length, 4); assert.equal(b.data.comments.filter((c: any) => c.media).length, 2); await call('PATCH', `/api/items/${post}`, { note: '', priority: 1 });
});
test('a page that wants a person is never saved as its content, and can be read again', async () => {
  const url = `${origin}/album/music-has-the-right-to-children`, d = (await call('POST', '/api/preview', { url })).json; assert.equal(d.blocked, true); assert.equal(d.title, 'Music has the right to children'); assert.equal(d.text, '');
  assert.equal((await call('POST', '/api/preview', { url: `${origin}/shut` })).json.blocked, true);
  const s = (await call('POST', '/api/items', { draft: d.id, category: cats.Objects, currents: [current], priority: 0 })).json; D.run("UPDATE items SET title = 'Client Challenge', mine = '?' WHERE id = ?", s.id);
  let r = (await call('POST', `/api/items/${s.id}/reread`)).json; assert.equal(r.read, false); assert.equal(r.item.title, 'Music has the right to children'); assert.equal(r.item.data.blocked, true);
  closed = false; r = (await call('POST', `/api/items/${s.id}/reread`)).json; assert.equal(r.read, true); await idle(); let i = (await call('GET', `/api/items/${s.id}`)).json;
  assert.deepEqual([i.title, i.text, i.media.length, i.category, i.priority, i.currents.length, i.data.blocked], ['Music Has the Right to Children', '17 track album', 1, cats.Objects, 0, 1, undefined]);
  await call('PATCH', `/api/items/${s.id}`, { title: 'My own name' }); closed = true; await call('POST', `/api/items/${s.id}/reread`); closed = false; await call('POST', `/api/items/${s.id}/reread`); i = (await call('GET', `/api/items/${s.id}`)).json; assert.equal(i.title, 'My own name'); assert.equal(i.media.length, 1);
  assert.deepEqual([...names], [C.AGENT]); D.run('DELETE FROM items WHERE id = ?', s.id);
});
test('a page that Safari or the iPhone read fills in what the server could not', async () => {
  const url = `${origin}/shut?album=1`, html = '<html><head><title>Geogaddi | Boards</title><meta property="og:title" content="Geogaddi"><meta property="og:description" content="23 track album"><meta property="og:image" content="/pic/3.jpg"><script type="application/ld+json">{"@type":"MusicAlbum","name":"Geogaddi","byArtist":{"@type":"MusicGroup","name":"Boards of Canada"}}</script></head><body><main></main></body></html>';
  const p = (await call('POST', '/api/preview', { url })).json; assert.equal(p.blocked, true); assert.match(p.why, /turned Tank away/); const s = (await call('POST', '/api/items', { draft: p.id, category: cats.Objects })).json;
  assert.ok((await call('GET', '/api/wanted')).json.pages.some((x: any) => x.id === s.id));
  /* The phone was turned away too: noted, and not asked again today. */
  let r = (await call('POST', `/api/items/${s.id}/reread`, { page: { url, html: '<title>Just a moment...</title>', how: 'phone', status: 403 } })).json; assert.equal(r.read, false); assert.ok(!(await call('GET', '/api/wanted')).json.pages.some((x: any) => x.id === s.id));
  /* Sharing it from Safari repairs the entry that is there. */
  const before = hits.length, q = (await call('POST', '/api/preview', { url, page: { url, html, how: 'safari' } })).json; assert.equal(hits.length, before); assert.deepEqual([q.blocked, q.mends, q.title, q.author], [false, true, 'Geogaddi', 'Boards of Canada']);
  const again = (await call('POST', '/api/items', { draft: q.id })).json; assert.deepEqual(again, { id: s.id, raised: true }); await idle();
  const i = (await call('GET', `/api/items/${s.id}`)).json; assert.deepEqual([i.title, i.author, i.text, i.media.length, i.media[0].ready, i.category, i.data.blocked, i.data.why], ['Geogaddi', 'Boards of Canada', '23 track album', 1, true, cats.Objects, undefined, undefined]);
  const log = (await call('GET', '/api/reads')).json.reads; assert.deepEqual(log.slice(0, 3).map((x: any) => [x.how, x.result]), [['safari', 'read'], ['phone', 'refused'], ['server', 'refused']]);
  /* Saved faster than the preview: the page still counts. */
  const url2 = `${origin}/shut?quick=1`, n2 = hits.length, fast = (await call('POST', '/api/items', { url: url2, page: { url: url2, html, how: 'safari' } })).json; await idle();
  const f = (await call('GET', `/api/items/${fast.id}`)).json; assert.deepEqual([f.title, f.author, f.state, f.data.blocked], ['Geogaddi', 'Boards of Canada', 'ready', undefined]); assert.ok(!hits.slice(n2).includes('/shut')); D.run('DELETE FROM items WHERE id = ?', fast.id);
  /* A page that is a check itself does not count, and the server is asked instead. */
  assert.equal((await call('POST', '/api/preview', { url: `${origin}/page`, page: { url: `${origin}/page`, html: '<title>Client Challenge</title>', how: 'safari' } })).json.title, 'A quiet page & more');
  assert.equal((await call('POST', '/api/preview', { url, page: { url: 'file:///etc/passwd', html, how: 'safari' } })).json.blocked, true); D.run('DELETE FROM items WHERE id = ?', s.id);
});
test('a picture the server cannot fetch can come from another device', async () => {
  const url = `${origin}/shut?pic=1`, html = `<title>A vase</title><meta property="og:title" content="A vase"><meta property="og:image" content="/shut?image">`, p = (await call('POST', '/api/preview', { url, page: { url, html, how: 'safari' } })).json, s = (await call('POST', '/api/items', { draft: p.id })).json;
  await new Promise((r) => setTimeout(r, 300)); D.run('UPDATE jobs SET tries = 5 WHERE item = ?', s.id); const w = (await call('GET', '/api/wanted')).json.pics.find((x: any) => x.item === s.id); assert.ok(w);
  const b = '----p', r = await call('POST', `/api/media/${w.id}`, Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="p.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`), await pic('#123456'), Buffer.from(`\r\n--${b}--\r\n`)]), { 'content-type': `multipart/form-data; boundary=${b}` }); assert.equal(r.code, 200);
  assert.equal((await call('GET', `/api/items/${s.id}`)).json.media[0].ready, true); assert.ok(!(await call('GET', '/api/wanted')).json.pics.some((x: any) => x.item === s.id)); D.run('DELETE FROM jobs WHERE item = ?', s.id); D.run('DELETE FROM items WHERE id = ?', s.id);
});
test('empty shells and addresses inside the server are recognised', () => {
  for (const [t, u] of [['Reddit', 'https://www.reddit.com/r/books/comments/1'], ['Amazon.de', 'https://www.amazon.de/dp/3518295519'], ['- YouTube', 'https://www.youtube.com/watch?v=1'], ['TikTok - Make Your Day', 'https://www.tiktok.com/@a/video/1']]) assert.equal(hollow(t, 'x'.repeat(300), u), true, t);
  for (const [t, u] of [['Apple', 'https://www.apple.com/'], ['Stalker (1979)', 'https://letterboxd.com/film/stalker/'], ['Medium rare steak', 'https://food.example/medium-rare'], ['The amazon river', 'https://www.amazon.de/dp/1']]) assert.equal(hollow(t, 'x'.repeat(300), u), false, t);
  for (const a of ['127.0.0.1', '10.0.0.1', '169.254.169.254', '::1', '::ffff:7f00:1', '::ffff:127.0.0.1', '64:ff9b::7f00:1', 'fd00::1', 'fe80::1', '2002:7f00:1::']) assert.equal(local(a), true, a); for (const a of ['8.8.8.8', '151.101.1.91', '2606:4700::1111']) assert.equal(local(a), false, a);
});
test('words in pictures are read where a category asks for it', async () => {
  const at = `${origin}/cover.png`, d = (await call('POST', '/api/preview', { url: at })).json, s = (await call('POST', '/api/items', { draft: d.id, category: cats.Images })).json; await idle(); D.run("UPDATE items SET title = '' WHERE id = ?", s.id);
  assert.equal((await call('GET', '/api/items?q=glass')).json.total, 0); await call('PATCH', `/api/categories/${cats.Images}`, { rules: { ocr: true } }); await idle(60_000);
  let i = (await call('GET', `/api/items/${s.id}`)).json; assert.equal(i.title, 'The Quiet River'); assert.match(i.media[0].words, /THE QUIET\nRIVER\na novel about glass/); assert.equal((await call('GET', '/api/items?q=glass')).json.total, 1);
  /* A title you typed stays, and other categories are left alone. */
  await call('PATCH', `/api/categories/${cats.Books}`, { rules: { ocr: true, lookup: false } }); const b = '----o', img = readFileSync(join(import.meta.dirname, 'cover.png')), up = async () => (await call('POST', '/api/uploads', Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="f"; filename="c.png"\r\nContent-Type: image/png\r\n\r\n`), img, Buffer.from(`\r\n--${b}--\r\n`)]), { 'content-type': `multipart/form-data; boundary=${b}` })).json.files[0].id;
  const k = (await call('POST', '/api/items', { uploads: [await up()], category: cats.Books })).json.id, t = (await call('POST', '/api/items', { uploads: [await up()], title: 'Mine', category: cats.Books })).json.id, o = (await call('POST', '/api/items', { uploads: [await up()], category: cats.Places })).json.id; await idle(60_000);
  assert.deepEqual([k, t, o].map((x) => D.get('SELECT title FROM items WHERE id = ?', x)!.title), ['The Quiet River', 'Mine', '']); assert.equal(D.get('SELECT words FROM media WHERE item = ?', o)!.words, null);
  await call('PATCH', `/api/categories/${cats.Books}`, { rules: { ocr: false, lookup: true } }); await call('PATCH', `/api/categories/${cats.Images}`, { rules: { ocr: false } }); for (const x of [s.id, k, t, o]) D.run('DELETE FROM items WHERE id = ?', x); D.run("DELETE FROM search WHERE rowid NOT IN (SELECT n FROM items)");
});
test('titles in capitals calm down, short names do not', () => {
  for (const [a, b] of [['THE EYE OF THE MASTER', 'The Eye of the Master'], ['HISTORY OF AI: A STORY OF US', 'History of AI: A Story of Us'], ["DON'T LOOK BACK", "Don't Look Back"], ["L'ÉTRANGER DE CAMUS", "L'Étranger de Camus"], ['WORLD WAR II', 'World War II'], ['IKEA', 'IKEA'], ['Left as it IS', 'Left as it IS'], ['ÜBER DIE GEWISSHEIT', 'Über die Gewissheit']]) assert.equal(calm(a), b);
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
test('many entries change at once, and it can be undone', async () => {
  const mine: string[] = []; for (const t of ['one of many', 'two of many', 'three of many']) mine.push((await call('POST', '/api/items', { text: t, priority: 1 })).json.id);
  const all = (await call('GET', '/api/items?q=many&ids=1')).json; assert.deepEqual([...all.ids].sort(), [...mine].sort()); assert.equal(all.items.length, 0);
  const cur = (await call('POST', '/api/currents', { name: 'Many' })).json.id, r = (await call('POST', '/api/items/many', { ids: [...mine, 'unknown'], category: cats.Images, add: [cur], priority: 3 })).json; assert.equal(r.count, 3);
  const at = async (i: number) => (await call('GET', `/api/items/${mine[i]}`)).json; let a = await at(1); assert.equal(a.category, cats.Images); assert.deepEqual(a.currents, [cur]); assert.equal(a.priority, 3);
  await call('POST', '/api/items/many/undo', { undo: r.undo }); a = await at(1); assert.equal(a.category, null); assert.deepEqual(a.currents, []); assert.equal(a.priority, 1); assert.equal((await call('POST', '/api/items/many/undo', { undo: r.undo })).code, 410);
  const t = (await call('POST', '/api/items/many', { ids: mine, deleted: true })).json; assert.equal((await call('GET', '/api/items?q=many')).json.total, 0); await call('POST', '/api/items/many/undo', { undo: t.undo }); assert.equal((await call('GET', '/api/items?q=many')).json.total, 3);
  assert.equal((await call('POST', '/api/items/many', { ids: mine, category: 'nope' })).code, 400); assert.equal((await at(0)).category, null); assert.equal((await call('POST', '/api/items/many', { ids: [] })).code, 400);
  assert.deepEqual((await call('POST', '/api/items/links', { ids: [post, ...mine, 'unknown'] })).json.urls, ['https://x.com/ada/status/100']);
  await call('POST', '/api/items/many', { ids: mine, deleted: true }); await call('DELETE', '/api/trash'); await call('DELETE', `/api/currents/${cur}`);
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
