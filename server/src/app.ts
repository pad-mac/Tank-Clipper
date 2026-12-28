import fastifyMultipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyRequest } from 'fastify';
import { randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { ahead, article, dropText, keepLater, keepNow, mayHave } from './articles.ts';
import * as auth from './auth.ts';
import { makeExport, restore } from './backup.ts';
import { DATA, dirs, VERSION, WEB } from './config.ts';
import { addCategory, all, get, id, json, run, TYPES, tx, type CategoryType } from './db.ts';
import { keepFont, ownFont } from './fonts.ts';
import { icon } from './icons.ts';
import * as imp from './imports.ts';
import * as it from './items.ts';
import { MOST, tongue } from './sources/x.ts';
import { download, filePath, intake, mediaRow, setMedia, SIZES, thumb } from './media.ts';
import type { Given } from './sources/web.ts';
import './work.ts';

const { Bad } = it;
const num = (v: unknown, or: number, max = 1e9) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(max, Math.floor(n)) : or; };
const now = (v: unknown) => { const n = Number(v), t = Date.now(); return Number.isFinite(n) && Math.abs(n - t) < 26 * 3_600_000 ? n : t; };
const named = (v: unknown) => { const n = String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, 80); if (!n) throw new Bad('Give it a name'); return n; };
const PREFS: Record<string, (v: any) => boolean> = { tone: (v) => ['dark', 'light', 'system'].includes(v), font: (v) => ['selectric', 'source', 'own'].includes(v), size: (v) => typeof v === 'number' && v >= 80 && v <= 120, fontName: (v) => typeof v === 'string' && v.length < 120, tuck: (v) => typeof v === 'boolean',
  /* Languages you read yourself, so they are never translated. */
  langs: (v) => Array.isArray(v) && v.length <= 60 && v.every((l) => typeof l === 'string' && l !== 'en' && tongue(l) === l) };

/** A page that Safari or the iPhone app read, for a link this server was asked about. */
const given = (g: any): Given | undefined => { if (!g || typeof g.html !== 'string' || !['safari', 'phone'].includes(g.how) || !URL.canParse(String(g.url)) || !/^https?:/.test(g.url)) return undefined; const s = Number(g.status); return { url: String(g.url).slice(0, 4000), html: g.html.slice(0, 4_000_000), how: g.how, ...(s >= 100 && s < 600 && { status: s }) }; };

export async function build() {
  const app = Fastify({ trustProxy: true, bodyLimit: 8_000_000, logger: process.env.NODE_ENV === 'test' ? false : { level: process.env.TANK_LOG || 'warn' } });
  await app.register(fastifyMultipart, { limits: { fileSize: 1_000_000_000, files: 60 } });
  app.addHook('onSend', async (q, r) => {
    r.header('x-content-type-options', 'nosniff'); r.header('referrer-policy', 'no-referrer'); r.header('x-frame-options', 'DENY');
    /* The iPhone app calls from its own address, always with a token and never with cookies. */
    if (q.headers.origin && q.url.startsWith('/api/')) { r.header('access-control-allow-origin', '*'); r.header('access-control-expose-headers', 'content-disposition'); }
  });
  app.options('/api/*', async (_q, r) => r.header('access-control-allow-origin', '*').header('access-control-allow-headers', 'authorization, content-type').header('access-control-allow-methods', 'GET, POST, PATCH, DELETE').header('access-control-max-age', '86400').code(204).send());
  app.setErrorHandler((e: any, _q, r) => { const s = e instanceof Bad ? e.status : e.statusCode && e.statusCode < 500 ? e.statusCode : 500; if (s === 500) app.log.error(e); r.code(s).send({ error: s === 500 ? 'Something went wrong on the server' : e.message }); });
  const me = (q: FastifyRequest) => auth.who(q).user, body = (q: FastifyRequest) => (q.body ?? {}) as any, qs = (q: FastifyRequest) => (q.query ?? {}) as any, p = (q: FastifyRequest) => (q.params as any).id as string;

  app.get('/api/health', async () => ({ ok: true, version: VERSION }));
  app.get('/api/start', async () => ({ app: 'tank', version: VERSION, fresh: auth.fresh(), code: auth.fresh() && !!process.env.TANK_SETUP_CODE, passkeys: !!get('SELECT 1 FROM passkeys') }));
  app.post('/api/setup', async (q, r) => auth.setup(q, r, body(q)));
  app.post('/api/login', async (q, r) => auth.login(q, r, body(q)));
  app.post('/api/logout', async (q, r) => { auth.leave(q, r); return {}; });
  app.post('/api/password', async (q) => { const w = auth.who(q); auth.changePass(w.user, w.session, body(q)); return {}; });
  app.post('/api/passkey/login/ask', async (q) => auth.keyAsk(q));
  app.post('/api/passkey/login', async (q, r) => auth.keyLogin(q, r, body(q)));
  app.post('/api/passkey/ask', async (q) => auth.keyOptions(q, me(q)));
  app.post('/api/passkey', async (q) => { await auth.keyAdd(q, me(q), body(q)); return {}; });
  app.get('/api/devices', async (q) => { const w = auth.who(q); return { sessions: all('SELECT token id, label, created, seen FROM sessions WHERE user = ? ORDER BY seen DESC', w.user).map((s) => ({ ...s, here: s.id === w.session })), passkeys: all('SELECT id, label, created FROM passkeys WHERE user = ? ORDER BY created', w.user) }; });
  app.delete('/api/devices/:id', async (q) => { const u = me(q); run('DELETE FROM sessions WHERE token = ? AND user = ?', p(q), u); run('DELETE FROM passkeys WHERE id = ? AND user = ?', p(q), u); return {}; });

  const prefs = (u: string) => ({ tone: 'dark', font: 'selectric', size: 100, fontName: '', langs: [], ...Object.fromEntries(all("SELECT key, value FROM settings WHERE user = ? AND key NOT LIKE 'secret.%'", u).map((s) => [s.key, json(s.value, null)])) });
  app.get('/api/home', async (q) => { const u = me(q); return { categories: it.categories(u), currents: it.currents(u), prefs: prefs(u), total: get<{ c: number }>('SELECT count(*) c FROM items WHERE user = ? AND deleted IS NULL', u)!.c, trash: get<{ c: number }>('SELECT count(*) c FROM items WHERE user = ? AND deleted IS NOT NULL', u)!.c, older: it.older(u), version: VERSION }; });
  app.patch('/api/prefs', async (q) => { const u = me(q); for (const [k, v] of Object.entries(body(q))) if (PREFS[k]?.(v)) run('INSERT OR REPLACE INTO settings (user, key, value) VALUES (?,?,?)', u, k, JSON.stringify(v)); return prefs(u); });
  app.post('/api/font', async (q) => { const u = me(q), f = await q.file({ limits: { fileSize: 20_000_000 } }); if (!f) throw new Bad('Choose a font file'); await keepFont(u, await f.toBuffer()); const name = f.filename.replace(/\.[^.]+$/, '').slice(0, 100); for (const [k, v] of [['fontName', name], ['font', 'own']]) run('INSERT OR REPLACE INTO settings (user, key, value) VALUES (?,?,?)', u, k, JSON.stringify(v)); return prefs(u); });
  app.get('/api/font', async (q, r) => { const f = ownFont(me(q)); if (!f) throw new Bad('No font added', 404); return r.type('font/ttf').header('cache-control', 'private, no-cache').send(f); });

  // ---------- saving
  const many = (v: unknown) => (v === 'all' ? MOST : [50, 100].includes(Number(v)) ? Number(v) : undefined);
  app.post('/api/preview', async (q) => {
    const u = me(q), url = it.cleanUrl(String(body(q).url ?? '')); const known = it.existing(u, it.dedupeOf(url));
    let d: it.Draft; try { d = await it.draft(u, url, given(body(q).page)); } catch (e: any) { if (e instanceof Bad) throw e; throw new Bad(e?.message && !/fetch failed|abort|ENOTFOUND|EAI/i.test(e.message) ? e.message : 'That page could not be reached. You can still save the link.', 502); }
    const old = known ?? it.existing(u, d.dedupe), extra = old && it.cards([old])[0], site = d.source;
    return { id: d.id, url: d.url, kind: d.kind, title: d.title, author: d.author, text: d.body.slice(0, 600), source: d.source, posts: d.data.posts?.length ?? 0, comments: d.data.comments?.length ?? 0, replies: d.data.replies ?? 0, has: (d.data.lists ?? []).map((l: any) => ({ name: l.name, n: l.rows.filter((r: string[]) => !r[0].startsWith('# ')).length })), blocked: !!d.data.blocked, why: d.data.blocked ? it.why(d.data.why, site) : undefined, foreign: d.kind === 'post' && it.untold(u, d.data).posts.length ? it.spokenIn({ posts: it.untold(u, d.data).posts }) : undefined, plain: old && json<any>(old.data, {}).plain ? true : undefined, clip: d.kind === 'link' && mayHave(d.url), kept: !!old && !!get('SELECT 1 FROM articles WHERE item = ?', old.id), mends: !!old && !d.data.blocked && it.lacking(old), shots: d.shots.map((s) => ({ kind: s.kind, src: s.poster ?? s.url, alt: s.alt ?? '' })), category: extra?.category ?? it.suggest(u, d), currents: extra?.currents ?? [], existing: extra ? { id: extra.id, deleted: !!extra.deleted } : null };
  });
  /* How much there is to read behind the link. Asked once the preview is on screen. */
  app.post('/api/preview/:id/article', async (q) => { me(q); return ahead(p(q), given(body(q).page)); });
  app.post('/api/uploads', async (q) => {
    me(q); const out: any[] = [];
    for await (const f of q.files()) { const kind = f.mimetype.startsWith('video/') ? 'video' : 'image'; let file; try { file = await intake(f.file, kind, f.mimetype); } catch (e: any) { throw new Bad(e?.message?.includes('too large') ? 'That file is too large' : `${f.filename} is not a picture or video Tank can keep`); } const u = id(); it.uploads.set(u, { file, kind, name: f.filename.replace(/\.[^.]+$/, ''), at: Date.now() }); out.push({ id: u, kind, w: file.w, h: file.h, name: f.filename }); }
    if (!out.length) throw new Bad('Choose a file'); return { files: out };
  });
  app.get('/api/uploads/:id', async (q, r) => { me(q); const f = it.uploads.get(p(q)); if (!f) throw new Bad('Not found', 404); return r.type(f.file.mime).send(createReadStream(filePath(f.file.hash, f.file.mime))); });
  app.post('/api/items', async (q) => { const b = body(q), u = me(q), page = given(b.page), g = !b.draft && b.url ? page : undefined, draft = b.draft ?? (g && it.quick(u, String(b.url), g)), r = it.save(u, { url: b.url, draft, text: b.text, title: b.title, uploads: Array.isArray(b.uploads) ? b.uploads.slice(0, 60) : undefined, images: Array.isArray(b.images) ? b.images.map(Number) : undefined, category: b.category, currents: Array.isArray(b.currents) ? b.currents : [], priority: b.priority, split: !!b.split, many: many(b.comments), plain: b.plain === true }); if (b.article === true) keepLater(u, r.id, draft, page); return r; });

  // ---------- reading
  app.get('/api/surface', async (q) => { const o = qs(q); return it.surface(me(q), now(o.now), num(o.since, Date.now() - 86_400_000, 1e15), num(o.offset, 0), num(o.limit, 60, 200)); });
  app.get('/api/depth', async (q) => { const o = qs(q), u = me(q); return o.key ? { items: it.depth(u, now(o.now), String(o.key), num(o.offset, 0), num(o.limit, 200, 500)) } : it.depths(u, now(o.now)); });
  app.get('/api/items', async (q) => { const o = qs(q); return it.find(me(q), String(o.q ?? ''), { category: o.category, current: o.current, pics: o.pics === '1' || o.pics === 'all', every: o.pics === 'all', ids: o.ids === '1', offset: num(o.offset, 0), limit: num(o.limit, 60, 500) }); });
  app.get('/api/items/:id', async (q) => it.detail(me(q), p(q)));
  app.get('/api/items/:id/near', async (q) => ({ items: it.near(me(q), p(q)) }));
  /* The same change for everything that is selected. */
  app.post('/api/items/many', async (q) => {
    const b = body(q), list = (v: unknown) => (Array.isArray(v) ? v.map(String) : undefined), ids = list(b.ids) ?? []; if (!ids.length) throw new Bad('Nothing is selected'); if (ids.length > 50_000) throw new Bad('That is too much at once');
    return it.updateMany(me(q), ids, { ...(b.category !== undefined && { category: b.category === null ? null : String(b.category) }), add: list(b.add), drop: list(b.drop), ...(Number.isInteger(b.priority) && { priority: b.priority }), ...(typeof b.deleted === 'boolean' && { deleted: b.deleted }), raise: b.raise === true });
  });
  app.post('/api/items/links', async (q) => { const u = me(q), b = body(q); return { urls: (Array.isArray(b.ids) ? b.ids.slice(0, 50_000) : []).map((x: unknown) => get<{ url: string | null }>('SELECT url FROM items WHERE id = ? AND user = ?', String(x), u)?.url).filter(Boolean) }; });
  app.post('/api/items/many/undo', async (q) => it.undoMany(me(q), String(body(q).undo ?? '')));
  app.patch('/api/items/:id', async (q) => { const u = me(q); it.update(u, p(q), body(q)); return it.detail(u, p(q)); });
  app.post('/api/items/:id/split', async (q) => ({ books: it.split(me(q), p(q)) }));
  app.post('/api/items/:id/reread', async (q) => { const u = me(q), g = given(body(q).page), r = await it.reread(u, p(q), g, !!g && body(q).quiet === true); if (g && !r.read) it.tried(u, p(q), 'help'); return { ...r, item: it.detail(u, p(q)) }; });
  app.post('/api/items/:id/comments', async (q) => { const u = me(q), n = many(body(q).many); if (n) it.askMore(u, p(q), n); return it.detail(u, p(q)); });
  /* The words in all pictures of an entry, and the text of the page behind it. */
  app.post('/api/items/:id/words', async (q) => { const u = me(q); it.askWords(u, p(q)); return it.detail(u, p(q)); });
  app.get('/api/items/:id/article', async (q) => article(me(q), p(q)));
  app.post('/api/items/:id/article', async (q) => { const u = me(q), r = await keepNow(u, p(q), given(body(q).page)); return { ...r, item: it.detail(u, p(q)) }; });
  app.delete('/api/items/:id/article', async (q) => { const u = me(q); dropText(u, p(q)); return it.detail(u, p(q)); });
  /* A thread stays in its own language, or not. */
  app.post('/api/items/:id/plain', async (q) => { const u = me(q); it.speak(u, p(q), body(q).plain === true); return it.detail(u, p(q)); });
  app.get('/api/items/:id/photos', async (q) => ({ photos: await it.offered(me(q), p(q)) }));
  app.post('/api/items/:id/photo', async (q) => { const u = me(q), b = body(q); await it.face(u, p(q), { ...(typeof b.media === 'string' && { media: b.media }), ...(typeof b.upload === 'string' && { upload: b.upload }), ...(typeof b.src === 'string' && { src: b.src }) }); return it.detail(u, p(q)); });
  /* Your own devices may be let in where this server is not. They ask what is missing and bring it here. */
  app.get('/api/wanted', async (q) => it.wanted(me(q)));
  app.post('/api/wanted/:id/missed', async (q) => { it.tried(me(q), p(q), body(q).k === 'seek' ? 'seek' : 'help'); return {}; });
  app.post('/api/media/:id', async (q) => { const u = me(q), m = mediaRow(u, p(q)); if (!m) throw new Bad('Not found', 404); if (m.hash) return {}; const f = await q.file({ limits: { fileSize: 60_000_000 } }); if (!f) throw new Bad('Choose a file'); try { setMedia(m.id, await intake(f.file, m.kind, f.mimetype)); } catch { it.tried(u, m.item, 'seek'); throw new Bad('That is not a picture Tank can keep'); } it.index(m.item); it.readLater(u, m.item); return {}; });
  app.get('/api/reads', async (q) => ({ reads: it.reads(me(q)), left: it.left(me(q)), waiting: it.wanted(me(q)).waiting }));
  app.post('/api/again', async (q) => { const u = me(q); if (body(q).no) { it.leave(u); return { count: 0 }; } return { count: it.again(u) }; });
  app.post('/api/items/:id/drop', async (q) => { const u = me(q), b = body(q), undo = it.drop(u, p(q), Array.isArray(b.media) ? b.media.map(String) : []); return { undo, item: it.detail(u, p(q)) }; });
  app.post('/api/items/:id/undrop', async (q) => { const u = me(q); it.putBack(u, p(q), String(body(q).undo ?? '')); return it.detail(u, p(q)); });
  app.get('/api/items/:id/clip/:media', async (q) => it.clip(me(q), p(q), (q.params as any).media, qs(q).fresh === '1'));
  app.post('/api/items/:id/raise', async (q) => { const u = me(q), i = get<it.Item>('SELECT * FROM items WHERE id = ? AND user = ?', p(q), u); if (!i) throw new Bad('Not found', 404); it.raise(i); return {}; });
  app.get('/api/trash', async (q) => ({ items: it.cards(all<it.Item>('SELECT * FROM items WHERE user = ? AND deleted IS NOT NULL ORDER BY deleted DESC LIMIT 300', me(q))) }));
  app.delete('/api/trash', async (q) => ({ removed: it.emptyTrash(me(q), true) }));
  /** Everything needed to read a kept-offline category or current without a connection. */
  app.get('/api/offline', async (q) => {
    const u = me(q), ids = all<{ id: string }>(`SELECT i.id FROM items i WHERE i.user = ? AND i.deleted IS NULL AND (i.category IN (SELECT id FROM categories WHERE json_extract(rules, '$.offline')) OR i.id IN (SELECT x.item FROM item_currents x JOIN currents c ON c.id = x.current WHERE c.offline = 1)) ORDER BY i.saved DESC`, u).map((r) => r.id), at = num(qs(q).offset, 0);
    return { total: ids.length, items: ids.slice(at, at + 100).map((i) => it.detail(u, i)) };
  });

  // ---------- categories and currents
  const unique = (f: () => unknown, n: string) => { try { return f(); } catch (e: any) { if (String(e.code).includes('UNIQUE')) throw new Bad(`There is already one called ${n}`, 409); throw e; } };
  app.post('/api/categories', async (q) => { const u = me(q), b = body(q), n = named(b.name), t: CategoryType = b.type in TYPES ? b.type : 'custom'; let c = ''; unique(() => { c = addCategory(u, n, t); }, n); return { id: c }; });
  app.patch('/api/categories/:id', async (q) => {
    const u = me(q), b = body(q), c = it.categoryOf(u, p(q)); if (!c) throw new Bad('Not found', 404);
    tx(() => {
      if (b.name !== undefined) { const n = named(b.name); unique(() => run('UPDATE categories SET name = ? WHERE id = ?', n, c.id), n); }
      if (b.rules) { const r: any = { ...c.rules }; if (['covers', 'images', 'list', 'mixed', 'stream'].includes(b.rules.layout)) r.layout = b.rules.layout; for (const k of ['split', 'lookup', 'videos', 'ocr', 'offline']) if (typeof b.rules[k] === 'boolean') r[k] = b.rules[k]; run('UPDATE categories SET rules = ? WHERE id = ?', JSON.stringify(r), c.id); if (r.ocr && !c.rules.ocr) for (const x of all<{ id: string }>('SELECT id FROM items WHERE category = ? AND deleted IS NULL ORDER BY saved DESC', c.id)) it.readLater(u, x.id); }
      if (Array.isArray(b.fields)) { const seen = new Set<string>(), f = b.fields.slice(0, 30).map((x: any) => { let k = /^\w{1,40}$/.test(x.key ?? '') ? x.key : 'f' + randomBytes(4).toString('hex'); if (seen.has(k)) k = 'f' + randomBytes(4).toString('hex'); seen.add(k); return { key: k, name: named(x.name), type: ['text', 'person', 'number', 'date', 'choice', 'link'].includes(x.type) ? x.type : 'text', ...(x.type === 'choice' && { options: (x.options ?? []).map((o: any) => String(o).trim().slice(0, 60)).filter(Boolean).slice(0, 30) }) }; }); run('UPDATE categories SET fields = ? WHERE id = ?', JSON.stringify(f), c.id); }
    }); return it.categories(u).find((x) => x.id === c.id);
  });
  app.delete('/api/categories/:id', async (q) => { run('DELETE FROM categories WHERE id = ? AND user = ?', p(q), me(q)); return {}; });
  app.post('/api/currents', async (q) => { const u = me(q), n = named(body(q).name), c = id(); unique(() => run('INSERT INTO currents (id, user, name, created) VALUES (?,?,?,?)', c, u, n, Date.now()), n); return { id: c }; });
  app.patch('/api/currents/:id', async (q) => { const u = me(q), b = body(q); if (b.name !== undefined) { const n = named(b.name); unique(() => run('UPDATE currents SET name = ? WHERE id = ? AND user = ?', n, p(q), u), n); } if (typeof b.offline === 'boolean') run('UPDATE currents SET offline = ? WHERE id = ? AND user = ?', +b.offline, p(q), u); return it.currents(u).find((c) => c.id === p(q)); });
  app.delete('/api/currents/:id', async (q) => { run('DELETE FROM currents WHERE id = ? AND user = ?', p(q), me(q)); return {}; });

  // ---------- pictures
  /* A video player cannot send a sign-in along, so it gets a key for one file that ends after six hours. */
  const plays = new Map<string, { media: string; user: string; until: number }>();
  app.get('/api/play/:id', async (q) => { const m = mediaRow(me(q), p(q)); if (!m) throw new Bad('Not found', 404); const t = Date.now(); for (const [k, v] of plays) if (v.until < t) plays.delete(k); const key = randomBytes(24).toString('base64url'); plays.set(key, { media: m.id, user: me(q), until: t + 21_600_000 }); return { key }; });
  app.get('/media/:id', async (q, r) => {
    const k = plays.get(String(qs(q).k ?? '')), u = k && k.media === p(q) && k.until > Date.now() ? k.user : me(q), m = mediaRow(u, p(q)), s = String(qs(q).s ?? 'm'); if (!m) throw new Bad('Not found', 404);
    if (!m.hash) { try { await download(m); } catch { throw new Bad('This picture could not be fetched', 502); } }
    const row = mediaRow(u, p(q))!; r.header('cache-control', 'private, max-age=31536000, immutable').header('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    if (row.kind === 'image' && s in SIZES && row.mime !== 'image/svg+xml' && !(row.mime === 'image/gif' && s === 'm')) return r.type('image/webp').send(createReadStream(await thumb(row, s)));
    const file = filePath(row.hash!, row.mime!), size = statSync(file).size, g = q.headers.range?.match(/^bytes=(\d*)-(\d*)$/); r.type(row.mime!).header('accept-ranges', 'bytes');
    if (g && (g[1] || g[2])) { const a = g[1] ? +g[1] : Math.max(0, size - +g[2]), b = g[1] && g[2] ? Math.min(+g[2], size - 1) : size - 1; if (a > b || a >= size) return r.code(416).header('content-range', `bytes */${size}`).send(); return r.code(206).header('content-range', `bytes ${a}-${b}/${size}`).header('content-length', b - a + 1).send(createReadStream(file, { start: a, end: b })); }
    return r.header('content-length', size).send(createReadStream(file));
  });

  app.get('/icon/:host', async (q, r) => { me(q); const i = await icon(String((q.params as any).host)); if (i.file) return r.type('image/webp').header('cache-control', 'private, max-age=2592000').send(i.file); return r.code(404).header('cache-control', i.sure ? 'private, max-age=86400' : 'no-store').send({ error: 'No icon' }); });

  // ---------- importing
  app.get('/api/import', async (q) => { const u = me(q); return { runs: imp.imports(u), raindrop: !!imp.token(u) }; });
  app.post('/api/import/raindrop/folders', async (q) => { const f = await imp.raindropFolders(me(q), body(q).token); if (!f) throw new Bad('Add your Raindrop token first'); return { folders: f }; });
  app.delete('/api/import/raindrop', async (q) => { run("DELETE FROM settings WHERE user = ? AND key = 'secret.raindrop'", me(q)); return {}; });
  app.post('/api/import', async (q) => { const b = body(q); if (!['raindrop', 'eagle'].includes(b.source)) throw new Bad('Unknown source'); return imp.startImport(me(q), b.source, (b.folders ?? []).filter((f: any) => f?.name && ['category', 'current'].includes(f.to))); });
  app.post('/api/import/:id/eagle', async (q) => {
    const u = me(q); if (!get("SELECT 1 FROM imports WHERE id = ? AND user = ? AND state = 'running'", p(q), u)) throw new Bad('This import is over', 409); let meta: any, fresh = false;
    for await (const part of q.parts({ limits: { fileSize: 1_000_000_000 } })) {
      if (part.type === 'field') { if (part.fieldname === 'meta') meta = json(String(part.value), null); continue; }
      const video = part.mimetype.startsWith('video/'); if (!meta) throw new Bad('The description must come first'); let file; try { file = await intake(part.file, video ? 'video' : 'image', part.mimetype); } catch { part.file.resume(); continue; }
      fresh = imp.place(u, { key: `e:${String(meta.id ?? file.hash).slice(0, 80)}`, url: URL.canParse(meta.url ?? '') && /^https?:/.test(meta.url) ? meta.url : undefined, title: String(meta.name ?? '').slice(0, 300), text: '', note: String(meta.annotation ?? ''), at: Number(meta.at) || 0, tags: (meta.tags ?? []).map(String) }, { category: get<{ id: string }>('SELECT id FROM categories WHERE id = ? AND user = ?', meta.category ?? '', u)?.id ?? null, current: get<{ id: string }>('SELECT id FROM currents WHERE id = ? AND user = ?', meta.current ?? '', u)?.id ?? null }, file, video).fresh;
    }
    imp.stepped(p(q), 1, fresh ? 0 : 1); return { fresh };
  });
  app.post('/api/import/:id/stop', async (q) => { imp.finish(me(q), p(q), body(q).done ? null : 'Stopped'); return {}; });

  // ---------- export and restore
  app.get('/api/export', async (q, r) => { const x = await makeExport(me(q), qs(q).media !== '0'); r.type('application/zip').header('content-disposition', `attachment; filename="${x.name}"`).header('cache-control', 'no-store'); if (x.size) r.header('content-length', x.size); return r.send(x.stream); });
  app.post('/api/restore', async (q) => { const u = me(q), t = join(dirs.tmp, `up-${randomBytes(6).toString('hex')}.zip`); try { const f = await q.file({ limits: { fileSize: 500_000_000_000 } }); if (!f) throw new Bad('Choose an export file'); await pipeline(f.file, createWriteStream(t)); return await restore(t, { user: u }); } finally { rmSync(t, { force: true }); } });
  app.get('/api/space', async (q) => { me(q); return { media: get<{ b: number }>('SELECT coalesce(sum(b), 0) b FROM (SELECT DISTINCT hash, bytes b FROM media WHERE hash IS NOT NULL)')!.b, database: statSync(join(DATA, 'tank.sqlite')).size }; });

  if (existsSync(WEB)) await app.register(fastifyStatic, { root: WEB, cacheControl: false, setHeaders: (r, f) => { r.header('cache-control', /[\\/]assets[\\/]/.test(f) ? 'public, max-age=31536000, immutable' : 'no-cache'); r.header('content-security-policy', "default-src 'self'; img-src 'self' data: blob: https:; media-src 'self' blob: https://video.twimg.com; style-src 'self' 'unsafe-inline'; font-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"); } });
  app.setNotFoundHandler((q, r) => { if (q.url.startsWith('/api/') || q.url.startsWith('/media/') || q.url.startsWith('/icon/') || !existsSync(WEB) || q.method !== 'GET') return r.code(404).send({ error: 'Not found' }); return r.sendFile('index.html'); });
  return app;
}
