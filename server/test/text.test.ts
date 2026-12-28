import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import sharp from 'sharp';

/* What is written: the text of pages, posts in other languages, words about pictures and words in them. */
let origin = '', late = false, door = true, asked: string[] = []; const T0 = Math.floor(Date.now() / 1000) - 86400;
const fill = (n: number, w = 'glass') => Array.from({ length: n }, (_, i) => `${w}${i}`).join(' ');
const photo = (n: string, alt?: string) => ({ type: 'photo', url: `${origin}/pic/${n}.jpg`, width: 60, height: 80, ...(alt !== undefined && { altText: alt }) });
const say = (id: string, lang: string, text: string, o: any = {}) => ({ id, url: `https://x.com/${o.by ?? 'ada'}/status/${id}`, text, lang, author: { name: o.by ?? 'Ada', screen_name: o.by ?? 'ada' }, likes: o.likes ?? 1, reposts: 0, created_timestamp: T0 + (Number(id) % 1000), media: o.media ? { all: o.media } : {}, ...(o.quote && { quote: o.quote }), ...(o.to && { replying_to: { screen_name: 'ada', status: o.to } }) });
const english = (s: any): any => ({ ...s, ...(s.lang !== 'en' && s.id !== '9010' && (late || s.id !== '702') && { translation: { text: `EN(${s.text})`, source_lang: s.lang, target_lang: 'en' } }), ...(s.quote && { quote: english(s.quote) }) });
const posts = () => [say('701', 'tr', 'Bir gemi geldi', { media: [photo('ship', 'A red ship\nin the harbour'), photo('plain', 'Image')], quote: say('60', 'es', 'El mar es grande', { by: 'Eva' }) }), say('702', 'tr', 'Sonra gitti'), say('703', 'en', 'And that was it')];
const replies = () => [...Array.from({ length: 12 }, (_, i) => say(String(9000 + i), 'tr', `yorum ${i}`, { by: 'c' + i, likes: 100 - i, to: '701' })), say('9100', 'en', 'nice', { by: 'dan', likes: 300, to: '701' }), say('9101', 'und', '🚢🚢', { by: 'emo', likes: 200, to: '701' })];
const essay = (more = '') => `<!doctype html><html lang="en"><head><title>On glass | The Paper</title><meta property="og:title" content="On glass"><meta property="og:description" content="Why glass flows"><meta name="author" content="Bo Example"></head><body><nav><a href="/a">Home</a> <a href="/b">Shop</a></nav><article><h1>On glass</h1><p>First words ${fill(60)} end.</p><h2>How it is made</h2><p>It is <strong>melted</strong> sand, see <a href="${origin}/sand?utm_source=x">the sand page</a>. ${fill(50, 'sand')}</p><figure><img src="/pic/oven.jpg" width="800" height="500" alt="An oven"><figcaption>The oven in 1920</figcaption></figure><ul><li>clear</li><li>green</li></ul><table><thead><tr><th>Kind</th><th>Heat</th></tr></thead><tbody><tr><td>Window</td><td>1500</td></tr></tbody></table><h2>Notes</h2><p>${fill(40, 'note')}</p><script>alert(1)</script>${more}</article><footer>Imprint and cookies</footer></body></html>`;
const fake = createServer(async (q, r) => {
  const u = new URL(q.url!, origin), json = (o: unknown) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); }, html = (s: string, c = 200) => { r.writeHead(c, { 'content-type': 'text/html' }); r.end(s); }, en = u.searchParams.get('lang') === 'en'; if (en) asked.push(u.pathname);
  if (u.pathname.startsWith('/pic/')) { const words = /words/.test(u.pathname); r.writeHead(200, { 'content-type': 'image/jpeg' }); return r.end(await (words ? sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="300"><rect width="900" height="300" fill="#fff"/><rect x="30" y="110" width="700" height="60" fill="#a070e0"/><g font-family="DejaVu Sans, Arial, sans-serif" font-size="40"><text x="40" y="80">The first line is plain</text><text x="40" y="155">The second one is marked</text><text x="40" y="240">The third line is plain again</text></g></svg>')).jpeg() : sharp({ create: { width: 60, height: 80, channels: 3, background: `#${[...u.pathname].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7).toString(16).padStart(6, '0').slice(-6)}` } }).jpeg()).toBuffer()); }
  if (u.pathname === '/fx/thread/701') return json({ thread: en ? posts().map(english) : posts() });
  if (u.pathname === '/fx/conversation/701') return json({ replies: replies() });
  const one = u.pathname.match(/^\/fx\/status\/(\d+)$/); if (one) { const s = replies().find((x) => x.id === one[1]); return json({ status: s && (en ? english(s) : s) }); }
  if (u.pathname === '/fx/thread/800') return json({ thread: [say('800', 'en', 'Two sheets', { media: [photo('words-1'), photo('blank')] })] });
  if (u.pathname.startsWith('/fx/conversation/')) return json({ replies: [] });
  if (u.pathname === '/essay') return html(essay()); if (u.pathname === '/short') return html('<title>Short</title><meta property="og:title" content="Short"><p>Only this.</p>');
  if (u.pathname === '/wall') return door ? html('<title>Just a moment...</title>', 403) : html(essay());
  html('', 404);
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r)); origin = `http://127.0.0.1:${(fake.address() as any).port}`;
Object.assign(process.env, { NODE_ENV: 'test', TANK_DATA: mkdtempSync(join(tmpdir(), 'tank-')), TANK_WEB: '/nonexistent', TANK_FX: origin + '/fx', TANK_ALLOW_LOCAL: '1', TANK_SETUP_CODE: '' });
const { build } = await import('../src/app.ts'), { idle, startJobs, stopJobs } = await import('../src/jobs.ts'), D = await import('../src/db.ts'), { quit } = await import('../src/clip.ts'), { joined, sleep } = await import('../src/ocr.ts'), { readText } = await import('../src/sources/article.ts'), { readable } = await import('../src/sources/render.ts');
const app = await build(); let token = '';
const call = async (method: string, url: string, payload?: unknown) => { const r = await app.inject({ method: method as any, url, headers: token ? { authorization: `Bearer ${token}` } : {}, ...(payload !== undefined && { payload: payload as any }) }); return { code: r.statusCode, h: r.headers, raw: r.rawPayload, get json() { return r.json() as any; } }; };
const now = async (id: string) => (await call('GET', `/api/items/${id}`)).json, found = async (q: string) => (await call('GET', `/api/items?q=${encodeURIComponent(q)}`)).json.total, soon = async () => { D.run('UPDATE jobs SET due = 0'); await idle(); };
before(async () => { startJobs(); await call('POST', '/api/setup', { password: 'longenough' }); token = (await call('POST', '/api/login', { password: 'longenough' })).json.token; });
after(async () => { await sleep(); await quit(); await stopJobs(); await app.close(); fake.close(); });

let ship = '';
test('a post in another language brings the English version X has, and keeps its own words', async () => {
  const p = (await call('POST', '/api/preview', { url: 'https://x.com/ada/status/701' })).json; assert.equal(p.foreign, 'tr'); assert.equal(p.clip, false); assert.equal(p.shots[0].alt, 'A red ship\nin the harbour'); assert.equal(p.shots[1].alt, '');
  ship = (await call('POST', '/api/items', { url: 'https://x.com/ada/status/701', draft: p.id })).json.id; await idle(); let i = await now(ship);
  assert.deepEqual([i.data.posts[0].text, i.data.posts[0].tr], ['Bir gemi geldi', { text: 'EN(Bir gemi geldi)', from: 'tr' }]); assert.deepEqual(i.data.posts[0].quote.tr, { text: 'EN(El mar es grande)', from: 'es' }); assert.equal(i.data.posts[1].tr, undefined); assert.equal(i.data.posts[2].tr, undefined);
  assert.equal(i.title, 'EN(Bir gemi geldi)'); assert.equal(i.own, 'Bir gemi geldi'); assert.match(i.text, /^EN\(/); for (const q of ['gemi', 'EN(Bir', 'harbour', 'mar es']) assert.equal(await found(q), 1, q);
  /* The ten best-liked comments in another language, and only those. */
  const c = i.data.comments; assert.deepEqual(c.filter((x: any) => x.tr).map((x: any) => x.id), Array.from({ length: 10 }, (_, k) => String(9000 + k))); assert.equal(c.find((x: any) => x.id === '9100').tr, undefined); assert.ok(!asked.some((a) => /91\d\d|901\d/.test(a)));
  /* What X did not have yet is asked for once more, and then never again. */
  late = true; await soon(); i = await now(ship); assert.equal(i.data.posts[1].tr.text, 'EN(Sonra gitti)'); const n = asked.length; await soon(); assert.equal(asked.length, n);
});
test('languages you read stay as they are, and so does a thread you want in its own words', async () => {
  assert.deepEqual((await call('PATCH', '/api/prefs', { langs: ['tr', 'klingon!'] })).json.langs, []); assert.deepEqual((await call('PATCH', '/api/prefs', { langs: ['tr'] })).json.langs, ['tr']); assert.equal((await now(ship)).title, 'Bir gemi geldi'); await call('PATCH', '/api/prefs', { langs: [] });
  await call('POST', `/api/items/${ship}/plain`, { plain: true }); assert.equal((await now(ship)).title, 'Bir gemi geldi'); await call('POST', `/api/items/${ship}/plain`, { plain: false }); assert.equal((await now(ship)).title, 'EN(Bir gemi geldi)');
  /* Read again, the translations are still there and nothing is asked twice. */
  const n = asked.length; await call('POST', `/api/items/${ship}/reread`, {}); await idle(); const i = await now(ship); assert.equal(i.data.posts[1].tr.text, 'EN(Sonra gitti)'); assert.equal(asked.length, n);
  await call('PATCH', `/api/items/${ship}`, { deleted: true }); await call('DELETE', '/api/trash'); const k = asked.length, r = (await call('POST', '/api/items', { url: 'https://x.com/ada/status/701', plain: true })).json; await idle();
  const j = await now(r.id); assert.equal(j.data.posts[0].tr, undefined); assert.equal(j.data.plain, true); assert.ok(j.data.comments.every((x: any) => !x.tr)); assert.equal(asked.length, k); assert.equal(j.media[0].alt, 'A red ship\nin the harbour');
});
test('the text of a page is measured first, and kept with its pictures when you want it', async () => {
  const p = (await call('POST', '/api/preview', { url: `${origin}/essay` })).json; assert.equal(p.clip, true); assert.equal(p.kept, false); const a = (await call('POST', `/api/preview/${p.id}/article`, {})).json; assert.ok(a.words > 150 && a.words < 190, String(a.words)); assert.equal(a.pics, 1);
  const { id } = (await call('POST', '/api/items', { url: `${origin}/essay`, draft: p.id, article: true, images: [] })).json; await idle(); const i = await now(id), t = (await call('GET', `/api/items/${id}/article`)).json; assert.equal(i.article.words, a.words); assert.equal(i.pics, 0); assert.equal(i.media.length, 0); assert.equal(i.keeping, false);
  assert.match(t.md, /^First words glass0/); assert.match(t.md, /\n## How it is made\n/); assert.match(t.md, /\*\*melted\*\* sand, see \[the sand page\]\(/); assert.match(t.md, /\| Window \| 1500 \|/); assert.doesNotMatch(t.md, /Imprint|alert|Shop/); assert.equal(t.author, 'Bo Example'); assert.equal(t.pics[0].ready, true); assert.equal(t.pics[0].alt, 'An oven');
  assert.match(t.html, new RegExp(`<figure><img[^>]*src="/media/${t.pics[0].id}\\?s=m"[^>]*><figcaption>The oven in 1920</figcaption></figure>`)); assert.match(t.html, /<h2 id="h-how-it-is-made">/); assert.match(t.html, /<div class="tbl"><table>/); assert.doesNotMatch(t.html, /href=|<script/); assert.equal((await call('GET', `/media/${t.pics[0].id}?s=m`)).code, 200); assert.equal(await found('sand33'), 1);
  /* Read again, the entry keeps its text. It leaves only when you say so. */
  await call('POST', `/api/items/${id}/reread`, {}); await idle(); assert.equal((await now(id)).article.words, a.words); assert.equal((await call('POST', '/api/preview', { url: `${origin}/essay` })).json.kept, true);
  const out = (await call('GET', '/api/export')).raw; assert.ok(out.includes('readable/articles/On glass.md')); assert.ok(out.includes('../../media/'));
  const gone = (await call('DELETE', `/api/items/${id}/article`)).json; assert.equal(gone.article, null); assert.equal((await call('GET', `/api/items/${id}/article`)).code, 404); assert.equal(await found('sand33'), 0); assert.equal(D.get<{ n: number }>("SELECT count(*) n FROM media WHERE part = 'text'")!.n, 0);
  const again = (await call('POST', `/api/items/${id}/article`, {})).json; assert.equal(again.kept, true); assert.equal(again.item.article.words, a.words);
});
test('where the server is turned away, the text comes from Safari or the iPhone', async () => {
  const u = `${origin}/wall`, i = (await call('POST', '/api/items', { url: u })).json; await idle(); const no = (await call('POST', `/api/items/${i.id}/article`, {})).json; assert.equal(no.kept, false); assert.match(no.why, /did not let Tank/);
  const yes = (await call('POST', `/api/items/${i.id}/article`, { page: { url: u, html: essay(), how: 'phone', status: 200 } })).json; assert.equal(yes.kept, true); assert.ok(yes.item.article.words > 150);
  /* Safari: first what describes the page, then what stands on it, which must not end up in the preview. */
  const at = `${origin}/wall?2`, page = { url: at, how: 'safari', html: `<html lang="en"><head><meta property="og:title" content="On glass"><meta property="og:description" content="Why glass flows"></head><body></body></html><template data-tank="article" data-words="160"><article><h1>On glass</h1><p>First words ${fill(80)}.</p><h2>More</h2><p>${fill(80, 'sand')}</p><img src="${origin}/pic/never.jpg" width="800"></article></template>` };
  const p = (await call('POST', '/api/preview', { url: at, page })).json; assert.equal(p.title, 'On glass'); assert.equal(p.text, 'Why glass flows'); assert.equal(p.shots.length, 0); assert.ok((await call('POST', `/api/preview/${p.id}/article`, {})).json.words >= 160);
  const s = (await call('POST', '/api/items', { url: at, draft: p.id, article: true })).json; await idle(); assert.match((await call('GET', `/api/items/${s.id}/article`)).json.md, /## More/);
  const none = (await call('POST', '/api/items', { url: `${origin}/short` })).json; await idle(); assert.equal((await call('POST', `/api/items/${none.id}/article`, {})).json.kept, false); assert.equal((await now(none.id)).article, null);
});
test('a wiki article stays whole: facts, formulas, notes, and no spaces where none were', () => {
  const t = readText(`<html lang="en"><head><title>Ada - Wikipedia</title></head><body><div id="mw-content-text"><div class="mw-parser-output"><table class="infobox"><tr><th colspan="2">Ada</th></tr><tr><th>Born</th><td>1815<br>London</td></tr></table><p><b>Ada</b> (<a href="/wiki/IPA"><span>/</span><span>ˈ</span><span>eɪdə</span><span>/</span></a>) worked on "<a href="/wiki/Engine">the engine</a>"<sup class="reference"><a href="#cite_note-1">[1]</a></sup> and wrote <span class="mwe-math-element"><math alttext="{\\displaystyle a|b}"><semantics><annotation encoding="application/x-tex">{\\displaystyle a|b}</annotation></semantics></math></span>, which ${fill(60)}.</p><h2>Life<span class="mw-editsection">[edit]</span></h2><p>She ${fill(40, 'life')}.</p><div class="navbox">Never here</div><h2>References</h2><ol class="references"><li id="cite_note-1"><span class="mw-cite-backlink">^</span> <span class="reference-text">A letter, 1843</span></li></ol></div></div></body></html>`, 'https://en.wikipedia.org/wiki/Ada');
  assert.match(t.md, /\(\[\/ˈeɪdə\/\]\(https:\/\/en\.wikipedia\.org\/wiki\/IPA\)\) worked on "\[the engine\]\([^)]+\)"\[\^1\] and wrote \$a\|b\$, which/); assert.match(t.md, /\| Born \| 1815, London \|/); assert.match(t.md, /^\[\^1\]: .*A letter, 1843/m); assert.doesNotMatch(t.md, /Never here|\[edit\]/);
  const html = readable(t.md, {}); assert.match(html, /<sup class="ref"><a id="r-1" data-to="n-1">1<\/a><\/sup>/); assert.match(html, /<li id="n-1">/); assert.match(html, /<math>/); assert.doesNotMatch(readable('<img src=x onerror=alert(1)> <a href="javascript:x">a</a> [b](javascript:x) <iframe src=x></iframe>', {}), /onerror|javascript|iframe/);
});
test('the words in all pictures of a post are read on request, marked lines included', async () => {
  const { id } = (await call('POST', '/api/items', { url: 'https://x.com/ada/status/800' })).json; await idle(); let i = await now(id); assert.ok(i.media.every((m: any) => m.words === null)); assert.equal(i.reading, null);
  i = (await call('POST', `/api/items/${id}/words`)).json; assert.equal(i.reading, 2); await idle(); i = await now(id); assert.equal(i.reading, null); assert.deepEqual(i.media[0].words.split('\n'), ['The first line is plain', 'The second one is marked', 'The third line is plain again']); assert.equal(i.media[1].words, ''); assert.equal(await found('marked'), 1);
  assert.equal((await call('POST', `/api/items/${ship || 'none'}/words`)).code, 404);
});
test('of two readings of a picture the better line wins, in its place', () => {
  const row = (text: string, y: number, sure = 95) => ({ text, sure, h: 20, box: { x0: 0, y0: y, x1: 300, y1: y + 20 } });
  assert.deepEqual(joined([row('one line', 0), row('br k n', 30, 62), row('last line', 90)], [row('one line', 1), row('broken no more', 31), row('found between', 60), row('noise', 120, 66)]).map((r) => r.text), ['one line', 'broken no more', 'found between', 'last line']);
});
