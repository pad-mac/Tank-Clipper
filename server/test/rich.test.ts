import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import sharp from 'sharp';

/* What a page, a recipe or a post holds besides its title: lists, link cards, quoted pictures, videos, icons. */
const pic = (c: string, w = 60, h = 80) => sharp({ create: { width: w, height: h, channels: 3, background: c } }).jpeg().toBuffer();
let origin = '', closed = false, shut = false; const T0 = Math.floor(Date.now() / 1000) - 86400;
const ld = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
const album = { '@type': 'MusicAlbum', name: 'Quiet Loss', byArtist: { name: 'mira' }, datePublished: '25 Dec 2026 00:00:00 GMT', keywords: ['Folk', 'London'], description: 'Quiet Loss, a debut <3\r\n\r\nproduced by Klein &amp; friends, recorded in one room over two winters', track: { '@type': 'ItemList', itemListElement: [{ item: { name: 'one', duration: 'P00H04M05S' } }, { item: { name: 'two', duration: 'PT1H1M1S' } }] } };
const dish = { '@context': 'https://schema.org', '@graph': [{ '@type': 'Article', headline: 'A long story about soup', author: { name: 'Bo' } }, { '@type': ['Recipe', 'NewsArticle'], name: 'Lentil soup', author: [{ name: 'Bo Example' }], recipeYield: ['4', '4 bowls'], totalTime: 'PT1H30M', recipeIngredient: ['1 cup lentils ((red))', '- 2 onions'], recipeInstructions: [{ '@type': 'HowToSection', name: 'Base', itemListElement: [{ '@type': 'HowToStep', text: 'Chop the onions.' }, { '@type': 'HowToStep', text: '<b>Fry</b> them &amp; wait.' }] }, { '@type': 'HowToStep', text: '3. Add lentils.' }] }] };
const video = (n: string) => ({ type: 'video', url: `${origin}/vid-${n}.mp4`, thumbnail_url: `${origin}/pic/still-${n}.jpg`, width: 160, height: 90, formats: [{ container: 'mp4', bitrate: 9e5, url: `${origin}/vid-${n}.mp4?tag=1` }] });
const photo = (n: string) => ({ type: 'photo', url: `${origin}/pic/${n}.jpg`, width: 60, height: 80 });
const say = (id: string, text: string, o: any = {}) => ({ id, url: `https://x.com/${o.by ?? 'ada'}/status/${id}`, text, author: { name: o.by ?? 'Ada', screen_name: o.by ?? 'ada' }, likes: o.likes ?? 1, reposts: 0, created_timestamp: T0 + Number(id), media: { ...(o.media && { all: o.media }), ...(o.ext && { external: { type: 'video', url: 'https://player.example/1', thumbnail_url: `${origin}/pic/thumb.jpg` } }) }, ...(o.quote && { quote: o.quote }), ...(o.to && { replying_to: { screen_name: 'ada', status: o.to } }) });
const fake = createServer(async (q, r) => {
  const u = new URL(q.url!, origin), json = (o: unknown) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); }, html = (s: string) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(`<html><head>${s}</html>`); };
  if (u.pathname.startsWith('/pic/')) { r.writeHead(200, { 'content-type': 'image/jpeg' }); return r.end(await pic(`#${[...u.pathname].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7).toString(16).padStart(6, '0').slice(-6)}`)); }
  if (u.pathname === '/fx/thread/11') return json({ thread: [say('11', 'Look at this', { media: [video('a')], quote: say('5', 'the quoted one', { by: 'Bea', media: [photo('quoted')] }) }), say('12', `${origin}/album?x=1`, { ext: true })] });
  if (u.pathname === '/fx/conversation/11') return json({ replies: [say('21', `@ada see ${origin}/dish and ${origin}/album`, { by: 'cyd', likes: 9, to: '11' }), say('22', '@ada same', { by: 'dee', likes: 5, to: '11', quote: say('6', 'older', { by: 'Eve', media: [photo('deep')] }) }), say('23', '@ada moving', { by: 'fay', likes: 3, to: '11', media: [video('c')] }), say('24', '@ada https://x.com/ada/status/11', { by: 'gus', likes: 2, to: '11' })] });
  if (u.pathname === '/album') return closed ? html('<title>Quiet Loss</title><meta property="og:title" content="Quiet Loss, by mira"><meta property="og:description" content="2 track album"><meta property="og:image" content="/pic/cover.jpg">') : html(`<title>Quiet Loss | mira</title><meta property="og:title" content="Quiet Loss, by mira"><meta property="og:description" content="2 track album"><meta property="og:image" content="/pic/cover.jpg"><meta name="description" content="Quiet Loss by mira, 1. one 2. two and so on">${ld(album)}`);
  if (u.pathname === '/door' && shut) { r.writeHead(403, { 'content-type': 'text/html' }); return r.end('<title>Client Challenge</title>'); }
  if (u.pathname === '/door') return html('<title>Door</title><meta property="og:title" content="Quiet Loss, by mira"><meta property="og:description" content="2 track album"><meta property="og:image" content="/pic/cover.jpg">');
  if (u.pathname === '/dish') return html(`<title>Lentil soup | Bo cooks</title><meta property="og:site_name" content="Bo cooks"><meta property="og:title" content="Lentil soup | Bo cooks"><meta property="og:description" content="A warm soup for cold days"><meta property="og:image" content="/pic/soup.jpg">${ld(dish)}`);
  if (u.pathname === '/old-dish') return html('<title>Pancakes</title></head><body><h1>Pancakes</h1><time itemprop="totalTime" datetime="PT20M">20 minutes</time><ul><li itemprop="recipeIngredient">2 eggs</li><li itemprop="recipeIngredient">flour</li></ul><div itemprop="recipeInstructions"><ol><li>Mix.</li><li>Fry.</li></ol></div>');
  if (u.pathname.startsWith('/EmbeddedPlayer/')) return html(`<title></title></head><body><script data-player-data="{&quot;linkback&quot;:&quot;${origin}/album&quot;}"></script>`);
  r.writeHead(404); r.end();
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r)); origin = `http://127.0.0.1:${(fake.address() as any).port}`;
Object.assign(process.env, { NODE_ENV: 'test', TANK_DATA: mkdtempSync(join(tmpdir(), 'tank-')), TANK_WEB: '/nonexistent', TANK_FX: origin + '/fx', TANK_ALLOW_LOCAL: '1', TANK_SETUP_CODE: '' });
const { build } = await import('../src/app.ts'), { idle, startJobs, stopJobs } = await import('../src/jobs.ts'), D = await import('../src/db.ts'), { filePath } = await import('../src/media.ts'), { fromIco, neat } = await import('../src/icons.ts'), { nameFrom } = await import('../src/sources/web.ts');
const app = await build(); let token = '';
const call = async (method: string, url: string, payload?: unknown) => { const r = await app.inject({ method: method as any, url, headers: token ? { authorization: `Bearer ${token}` } : {}, ...(payload !== undefined && { payload: payload as any }) }); return { code: r.statusCode, h: r.headers, raw: r.rawPayload, get json() { return r.json() as any; } }; };
const save = async (url: string) => { const id = (await call('POST', '/api/items', { url })).json.id; await idle(); return (await call('GET', `/api/items/${id}`)).json; };
before(async () => { startJobs(); await call('POST', '/api/setup', { password: 'longenough' }); token = (await call('POST', '/api/login', { password: 'longenough' })).json.token; });
after(async () => { await stopJobs(); await app.close(); fake.close(); });

test('an album brings its real text, its tags and its tracks', async () => {
  const i = await save(`${origin}/album`); assert.equal(i.title, 'Quiet Loss'); assert.equal(i.author, 'mira'); assert.equal(i.body, 'Quiet Loss, a debut <3\n\nproduced by Klein & friends, recorded in one room over two winters');
  assert.deepEqual(i.data.facts, [['By', 'mira'], ['Released', '25 December 2026'], ['Tags', 'Folk, London']]); assert.deepEqual(i.data.lists, [{ name: 'Tracks', steps: true, rows: [['one', '4:05'], ['two', '1:01:01']] }]); assert.equal((await call('GET', '/api/items?q=london')).json.total, 1);
});
test('a recipe is taken from what the page says about itself', async () => {
  const p = (await call('POST', '/api/preview', { url: `${origin}/dish` })).json; assert.deepEqual(p.has, [{ name: 'Ingredients', n: 2 }, { name: 'Steps', n: 3 }]);
  const i = await save(`${origin}/dish`); assert.equal(i.title, 'Lentil soup'); assert.equal(i.body, 'A warm soup for cold days'); assert.deepEqual(i.data.facts, [['By', 'Bo Example'], ['Time', '1 h 30 min'], ['Serves', '4 bowls']]);
  assert.deepEqual(i.data.lists, [{ name: 'Ingredients', rows: [['1 cup lentils (red)'], ['2 onions']] }, { name: 'Steps', steps: true, rows: [['# Base'], ['Chop the onions.'], ['Fry them & wait.'], ['Add lentils.']] }]); assert.equal((await call('GET', '/api/items?q=onions')).json.total, 1);
  const o = await save(`${origin}/old-dish`); assert.deepEqual(o.data.lists.map((l: any) => l.rows.flat()), [['2 eggs', 'flour'], ['Mix.', 'Fry.']]); assert.deepEqual(o.data.facts, [['Time', '20 min']]);
});
test('an embedded player leads to the page it belongs to', async () => {
  assert.equal(nameFrom('https://bandcamp.com/EmbeddedPlayer/v=2/album=2928244585/size=large/twittercard=true/'), ''); const p = (await call('POST', '/api/preview', { url: `${origin}/EmbeddedPlayer/v=2/album=1/twittercard=true/` })).json; assert.equal(p.title, 'Quiet Loss'); assert.equal(p.url, `${origin}/album`); assert.ok(p.existing);
});
test('an older entry gets richer in the background, and what you typed stays', async () => {
  const u = `${origin}/album?old`; closed = true; const a = await save(u); assert.equal(a.body, '2 track album'); assert.equal(a.title, 'Quiet Loss, by mira'); closed = false;
  const b = await save(`${origin}/dish?mine`); await call('PATCH', `/api/items/${b.id}`, { title: 'Soup for Sunday', body: 'my words' }); D.run("UPDATE items SET data = '{}' WHERE id = ?", b.id);
  const e = await save(`${origin}/old-dish?player`); D.run("UPDATE items SET title = 'Twittercard=true', body = '', data = '{}', url = ? WHERE id = ?", `${origin}/EmbeddedPlayer/album=1/twittercard=true/`, e.id);
  const n = (await call('POST', '/api/again')).json.count; assert.ok(n >= 3); assert.equal((await call('GET', '/api/reads')).json.left, n); assert.equal((await call('POST', '/api/again')).json.count, 0); D.run('UPDATE jobs SET due = 0'); await idle();
  const a2 = (await call('GET', `/api/items/${a.id}`)).json; assert.match(a2.body, /produced by Klein/); assert.equal(a2.title, 'Quiet Loss'); assert.equal(a2.data.lists[0].rows.length, 2); assert.equal(a2.pics, 1);
  assert.equal((await call('GET', `/api/items/${e.id}`)).json.title, 'Quiet Loss');
  const b2 = (await call('GET', `/api/items/${b.id}`)).json; assert.equal(b2.title, 'Soup for Sunday'); assert.equal(b2.body, 'my words'); assert.equal(b2.data.lists.length, 2); assert.equal((await call('GET', '/api/reads')).json.left, 0);
});
test('looking again where the server is turned away is left to the iPhone', async () => {
  const u = `${origin}/door`, a = await save(u), wanted = async () => (await call('GET', '/api/wanted')).json, mine = async () => (await call('GET', `/api/items/${a.id}`)).json; assert.equal(a.body, '2 track album'); assert.ok(!(await wanted()).pages.some((p: any) => p.id === a.id));
  D.run("DELETE FROM settings WHERE key = 'reader'"); assert.ok((await call('GET', '/api/home')).json.older >= 1); shut = true; await call('POST', '/api/again'); assert.equal((await call('GET', '/api/home')).json.older, 0); D.run('UPDATE jobs SET due = 0'); await idle();
  /* Nothing is lost, and the phone is asked. */
  let i = await mine(); assert.deepEqual([i.title, i.body, i.data.blocked, i.data.more], ['Quiet Loss, by mira', '2 track album', undefined, true]); assert.ok((await wanted()).pages.some((p: any) => p.id === a.id)); assert.equal((await call('GET', '/api/reads')).json.waiting, (await wanted()).waiting);
  /* Turned away as well: noted three times, a day apart, then left alone. */
  for (let k = 1; k <= 3; k++) { assert.ok((await wanted()).pages.some((p: any) => p.id === a.id)); assert.equal((await call('POST', `/api/items/${a.id}/reread`, { page: { url: u, html: '<title>Client Challenge</title>', how: 'phone', status: 403 }, quiet: true })).json.read, false); i = await mine(); assert.equal(i.data.help[0], k); assert.equal(i.body, '2 track album'); assert.ok(!(await wanted()).pages.some((p: any) => p.id === a.id)); D.run("UPDATE items SET data = json_set(data, '$.help', json_array(?, 0)) WHERE id = ?", k, a.id); }
  assert.ok(!(await wanted()).pages.some((p: any) => p.id === a.id));
  /* Asking once more gives the phone a fresh try, and this time it gets in. */
  await call('POST', '/api/again'); D.run('UPDATE jobs SET due = 0'); await idle(); assert.ok((await wanted()).pages.some((p: any) => p.id === a.id)); await call('PATCH', `/api/items/${a.id}`, { title: 'My name for it' });
  const r = (await call('POST', `/api/items/${a.id}/reread`, { page: { url: u, html: `<html><head><title>x</title><meta property="og:title" content="Quiet Loss, by mira">${ld(album)}</head></html>`, how: 'phone', status: 200 }, quiet: true })).json; assert.equal(r.read, true);
  i = await mine(); assert.equal(i.title, 'My name for it'); assert.match(i.body, /produced by Klein/); assert.equal(i.data.lists[0].rows.length, 2); assert.equal(i.data.more, undefined); assert.equal(i.data.help, undefined); assert.equal(i.pics, 1); assert.ok(!(await wanted()).pages.some((p: any) => p.id === a.id)); shut = false;
});
test('a new Tank has no older links to speak of', async () => {
  D.run("DELETE FROM settings WHERE key = 'reader'"); assert.ok((await call('GET', '/api/home')).json.older > 0); await call('POST', '/api/again', { no: true }); assert.equal((await call('GET', '/api/home')).json.older, 0); assert.equal((await call('GET', '/api/reads')).json.left, 0);
});
let x: any;
test('a thread keeps quoted pictures, link cards and where its videos play', async () => {
  x = await save('https://x.com/ada/status/11'); const [a, b] = x.data.posts, of = (id: string) => x.media.find((m: any) => m.id === id); assert.ok(x.media.every((m: any) => m.ready));
  assert.equal(a.quote.name, 'Bea'); assert.equal(a.quote.media.length, 1); assert.equal(of(a.quote.media[0]).part, ''); assert.equal(of(a.media[0]).still, true); assert.equal(x.data.clips[a.media[0]].url, `${origin}/vid-a.mp4?tag=1`);
  assert.deepEqual([b.card.title, b.card.domain, b.card.video, b.card.read, b.card.thumb], ['Quiet Loss', '127.0.0.1', true, true, undefined]); assert.equal(of(b.card.media).part, 'card'); assert.equal(x.pics, 2);
  const c = Object.fromEntries(x.data.comments.map((y: any) => [y.id, y])); assert.equal(c['21'].card.title, 'Lentil soup'); assert.equal(c['22'].quote.name, 'Eve'); assert.equal(of(c['22'].quote.media[0]).part, 'comment'); assert.equal(x.data.clips[c['23'].media[0]].url, `${origin}/vid-c.mp4?tag=1`); assert.equal(c['24'].card, undefined);
  D.run("UPDATE items SET data = json_remove(data, '$.clips') WHERE id = ?", x.id); const v = (await call('GET', `/api/items/${x.id}/clip/${a.media[0]}`)).json; assert.equal(v.url, `${origin}/vid-a.mp4?tag=1`); assert.equal((await call('GET', `/api/items/${x.id}/clip/${b.card.media}`)).code, 404);
  await call('POST', `/api/items/${x.id}/reread`); await idle(); const y = (await call('GET', `/api/items/${x.id}`)).json; assert.deepEqual(y.data.posts[1].card, b.card); assert.deepEqual(y.media.map((m: any) => m.id).sort(), x.media.map((m: any) => m.id).sort());
});
test('single pictures can go, come back, and stay away when the post is read again', async () => {
  const quoted = x.data.posts[0].quote.media[0], under = x.data.comments.find((c: any) => c.id === '22').quote.media[0], file = D.get('SELECT hash, mime FROM media WHERE id = ?', quoted)!;
  const r = (await call('POST', `/api/items/${x.id}/drop`, { media: [quoted, under] })).json; assert.ok(!r.item.media.some((m: any) => [quoted, under].includes(m.id))); assert.deepEqual(r.item.data.posts[0].quote.media, []); assert.equal((await call('GET', `/media/${quoted}?s=s`)).code, 404);
  const back = (await call('POST', `/api/items/${x.id}/undrop`, { undo: r.undo })).json; assert.deepEqual(back.data.posts[0].quote.media, [quoted]); assert.equal((await call('GET', `/media/${quoted}?s=s`)).code, 200); assert.equal((await call('POST', `/api/items/${x.id}/undrop`, { undo: r.undo })).code, 410);
  D.run("UPDATE jobs SET due = 0 WHERE kind = 'sweep'"); await idle(); assert.ok(existsSync(filePath(file.hash, file.mime)), 'a picture that came back keeps its file');
  await call('POST', `/api/items/${x.id}/drop`, { media: [quoted, under] }); D.run("UPDATE jobs SET due = 0 WHERE kind = 'sweep'"); await idle(); assert.ok(!existsSync(filePath(file.hash, file.mime)));
  await call('POST', `/api/items/${x.id}/reread`); await idle(); const y = (await call('GET', `/api/items/${x.id}`)).json; assert.deepEqual(y.data.posts[0].quote.media, []); assert.deepEqual(y.data.comments.find((c: any) => c.id === '22').quote.media, []); assert.equal(y.media.length, x.media.length - 2);
  /* The only picture of a page does not return either. */
  const i = await save(`${origin}/dish?one`); await call('POST', `/api/items/${i.id}/drop`, { media: [i.media[0].id] }); await call('POST', `/api/items/${i.id}/reread`); await idle(); assert.equal((await call('GET', `/api/items/${i.id}`)).json.media.length, 0); assert.equal((await call('POST', `/api/items/${i.id}/drop`, { media: ['nope'] })).code, 400);
});
test('pictures you left out while saving stay out', async () => {
  D.run('DELETE FROM items WHERE id = ?', x.id); const d = (await call('POST', '/api/preview', { url: 'https://x.com/ada/status/11' })).json; assert.equal(d.shots.length, 2); const id = (await call('POST', '/api/items', { draft: d.id, images: [0] })).json.id; await idle();
  await call('POST', `/api/items/${id}/reread`); await idle(); const i = (await call('GET', `/api/items/${id}`)).json; assert.deepEqual(i.data.posts[0].quote.media, []); assert.equal(i.data.posts[0].media.length, 1);
  /* An entry from before quoted pictures were noted gets them. */
  const data = JSON.parse(D.get('SELECT data FROM items WHERE id = ?', id)!.data); delete data.out; D.run('UPDATE items SET data = ? WHERE id = ?', JSON.stringify(data), id); await call('POST', `/api/items/${id}/reread`); await idle(); assert.equal((await call('GET', `/api/items/${id}`)).json.data.posts[0].quote.media.length, 1);
});
test('icons: old Windows files, and signs that would vanish on the page', async () => {
  /* 16 pixels, 24 bits, all red, the top row see-through. */
  const w = 16, line = 48, mask = 4, d = Buffer.alloc(40 + line * w + mask * w); d.writeUInt32LE(40, 0); d.writeInt32LE(w, 4); d.writeInt32LE(w * 2, 8); d.writeUInt16LE(1, 12); d.writeUInt16LE(24, 14); for (let k = 0; k < w * w; k++) d[40 + k * 3 + 2] = 200; d.fill(255, 40 + line * w + mask * (w - 1));
  const head = Buffer.alloc(22); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); head[6] = w; head[7] = w; head.writeUInt16LE(24, 12); head.writeUInt32LE(d.length, 14); head.writeUInt32LE(22, 18);
  const png = (await fromIco(Buffer.concat([head, d])))!, raw = await sharp(png).raw().toBuffer(); assert.deepEqual([...raw.subarray(0, 4)], [0, 0, 200, 0].reverse().map((_, k) => [200, 0, 0, 0][k])); assert.deepEqual([...raw.subarray(16 * 4, 16 * 4 + 4)], [200, 0, 0, 255]); assert.equal(await fromIco(Buffer.from('not an icon at all, just words')), null);
  const sign = async (c: string) => [...(await sharp(await neat(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="${c}" d="M6 6h12v12H6z"/></svg>`))).ensureAlpha().raw().toBuffer()).subarray(0, 4)]; assert.ok((await sign('#000')).every((v) => v > 250)); assert.ok((await sign('#fff'))[0] < 60); assert.equal((await sign('#e33'))[3], 0);
  assert.equal((await call('GET', '/icon/localhost')).code, 404); assert.equal((await call('GET', '/icon/..%2F..%2Ftank')).code, 404); const t = token; token = ''; assert.equal((await call('GET', '/icon/example.com')).code, 401); token = t;
});
