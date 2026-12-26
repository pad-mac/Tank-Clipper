import { randomUUID } from 'node:crypto';
import { DAY, LIFE, TRASH_DAYS } from './config.ts';
import { all, get, id, json, run, tx, type CategoryType, type Rules } from './db.ts';
import { addJob } from './jobs.ts';
import { addMedia, setMedia, sweep, type intake, type Media } from './media.ts';
import { readX, under, xId, type Comment, type Post, type Shot } from './sources/x.ts';
import { handed, isCheck, nameFrom, readPage, site, tidy, type Given, type Page, type Why } from './sources/web.ts';
import { calm } from './words.ts';

export type Item = { n: number; id: string; user: string; kind: string; title: string; author: string; body: string; url: string | null; source: string; dedupe: string | null; category: string | null; priority: number; data: string; fields: string; note: string; state: string; saved: number; surfaced: number; updated: number; deleted: number | null; mine: string };
export class Bad extends Error { status: number; constructor(m: string, status = 400) { super(m); this.status = status; } }

export type Draft = { id: string; url: string; kind: 'post' | 'image' | 'link'; title: string; author: string; body: string; source: string; dedupe: string; asked: string; shots: Shot[]; data: any; at: number };
const drafts = new Map<string, Draft>();
export const uploads = new Map<string, { file: Awaited<ReturnType<typeof intake>>; kind: 'image' | 'video'; name: string; at: number }>();
setInterval(() => { const old = Date.now() - 6 * 3_600_000; for (const m of [drafts, uploads]) for (const [k, v] of m) if (v.at < old) m.delete(k); }, 600_000).unref();

const firstLine = (s: string) => { const l = s.replace(/https?:\/\/\S+/g, '').split('\n').map((x) => x.trim()).find(Boolean) ?? ''; return l.length > 90 ? l.slice(0, 88).replace(/\s+\S*$/, '') + '…' : l; };
export function cleanUrl(raw: string) {
  const m = raw.trim().match(/https?:\/\/[^\s<>"']+/i)?.[0] ?? (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(raw.trim()) ? 'https://' + raw.trim() : '');
  if (!m) throw new Bad('That does not look like a link'); return m.replace(/[).,;]+$/, '');
}
export const dedupeOf = (url: string) => { const x = xId(url); return x ? 'x:' + x : 'u:' + tidy(url); };

/** Keeps how it went, so a failure can be explained later. */
function noted(user: string, url: string, how: string, result: string, detail: string, from: number) { run('INSERT INTO reads (user, at, url, how, result, detail, ms) VALUES (?,?,?,?,?,?,?)', user, Date.now(), url.slice(0, 2000), how, result, detail.slice(0, 300), Date.now() - from); run('DELETE FROM reads WHERE id <= (SELECT max(id) FROM reads) - 500'); }
export const reads = (user: string) => all<{ at: number; url: string; how: string; result: string; detail: string; ms: number }>('SELECT at, url, how, result, detail, ms FROM reads WHERE user = ? ORDER BY id DESC LIMIT 60', user).map((r) => ({ ...r, site: site(r.url) }));
/** In words, why a page could not be read. */
export const why = (w: Why | undefined, at: string) => ({ busy: `${at} asked Tank to slow down. Try again later.`, down: `${at} has trouble answering right now`, empty: `${at} showed Tank an empty page`, check: `${at} only lets people in, not Tank`, refused: `${at} turned Tank away` })[w ?? 'refused'];

export async function draft(user: string, raw: string, given?: Given): Promise<Draft> {
  const from = Date.now(), url = cleanUrl(raw);
  try { const d = await look(url, given); noted(user, url, d.data.how ?? 'api', d.data.why ?? 'read', d.data.why ? '' : d.title, from); delete d.data.how; return d; }
  catch (e: any) { noted(user, url, given?.how ?? (xId(url) ? 'api' : 'server'), 'failed', [e?.message, e?.cause?.code ?? e?.cause?.message].filter(Boolean).join(', '), from); throw e; }
}
const paged = (p: Page, url: string): Draft => ({ id: randomUUID(), url: p.url, kind: p.kind, title: p.title, author: p.author, body: p.text, source: p.site, dedupe: 'u:' + tidy(p.url), asked: dedupeOf(url), shots: p.images, data: { site: p.site, how: p.how, ...(p.blocked && { blocked: true, why: p.why }) }, at: Date.now() });
/** Saved before the preview was ready: the page that came along is used right away, without asking the site. */
export function quick(user: string, raw: string, given: Given): string | undefined {
  const url = cleanUrl(raw), from = Date.now(); if (xId(url)) return; let p: Page; try { p = handed(given); } catch { return; } if (p.blocked) return;
  const d = paged(p, url); delete d.data.how; noted(user, url, given.how, 'read', d.title, from); drafts.set(d.id, d); return d.id;
}
async function look(url: string, given?: Given): Promise<Draft> {
  const x = xId(url); let d: Draft;
  if (x) {
    const t = await readX(x), slim = (p: Post) => ({ id: p.id, text: p.text, at: p.at, likes: p.likes, n: p.media.length, ...(p.quote && { quote: { name: p.quote.name, handle: p.quote.handle, text: p.quote.text, url: p.quote.url } }), ...(p.card && { card: p.card }) });
    const shots: Shot[] = [], posts = t.posts.map((p) => { const s = slim(p) as any; s.shots = p.media.map((m) => shots.push(m) - 1); if (p.quote?.media.length) s.quote.shots = p.quote.media.map((m) => shots.push(m) - 1); delete s.n; return s; });
    d = { id: randomUUID(), url: t.posts[0].url, kind: 'post', title: calm(firstLine(t.posts[0].text)) || `Post by ${t.name}`, author: t.name, body: t.posts.map((p) => p.text).join('\n\n'), source: 'x.com', dedupe: 'x:' + t.posts[0].id, asked: dedupeOf(url), shots, at: Date.now(),
      data: { handle: t.handle, likes: t.likes, reposts: t.reposts, at: t.at, posts, comments: t.comments.map((c: Comment) => ({ id: c.id, name: c.name, handle: c.handle, text: c.text, likes: c.likes, at: c.at, ...(c.reply && { reply: c.reply }), ...(c.media.length && { shots: under(c.media) }) })) } };
  } else {
    d = paged(await readPage(url, given), url);
  }
  drafts.set(d.id, d); return d;
}

export const categoryOf = (user: string, c: string | null | undefined) => { const r = c ? get('SELECT * FROM categories WHERE id = ? AND user = ?', c, user) : undefined; return r ? { ...r, rules: json<Rules>(r.rules, { layout: 'mixed' }), fields: json<any[]>(r.fields, []) } as { id: string; name: string; type: CategoryType; rules: Rules; fields: any[] } : null; };
const firstOf = (user: string, type: CategoryType) => get<{ id: string }>('SELECT id FROM categories WHERE user = ? AND type = ? ORDER BY pos LIMIT 1', user, type)?.id ?? null;

/** Where you put things like this before; otherwise the obvious category. No AI involved. */
export function suggest(user: string, d: Draft) {
  const same = d.author && get<{ category: string }>('SELECT category FROM items WHERE user = ? AND source = ? AND author = ? AND category IS NOT NULL AND deleted IS NULL ORDER BY saved DESC LIMIT 1', user, d.source, d.author);
  const from = !same && d.kind === 'link' && get<{ category: string }>('SELECT category FROM items WHERE user = ? AND source = ? AND category IS NOT NULL AND deleted IS NULL ORDER BY saved DESC LIMIT 1', user, d.source);
  return (same || from || { category: d.kind === 'post' ? firstOf(user, 'posts') : d.kind === 'image' ? firstOf(user, 'images') : null }).category;
}
export const existing = (user: string, dedupe: string) => get<Item>('SELECT * FROM items WHERE user = ? AND dedupe = ?', user, dedupe);

const shape = (kind: string, type?: CategoryType, url?: string | null) => {
  if (type === 'books' && ['link', 'text', 'image', 'person'].includes(kind)) return 'book';
  if (type === 'persons' && ['link', 'text', 'image', 'book'].includes(kind)) return 'person';
  if ((kind === 'book' && type !== 'books') || (kind === 'person' && type !== 'persons')) return url ? 'link' : 'image';
  return kind;
};
export function index(item: string) {
  const i = get<Item>('SELECT * FROM items WHERE id = ?', item); if (!i) return;
  run('DELETE FROM search WHERE rowid = ?', i.n); if (i.deleted) return;
  const d = json<any>(i.data, {}), f = json<Record<string, { v: string }>>(i.fields, {});
  const extra = [i.note, d.handle, i.source, ...Object.values(f).map((x) => x?.v ?? ''), ...(d.posts ?? []).map((p: any) => p.quote ? `${p.quote.name} ${p.quote.text}` : ''), ...(d.comments ?? []).map((c: any) => `${c.name} ${c.text}`), ...all<{ words: string }>("SELECT words FROM media WHERE item = ? AND part = '' AND words <> ''", item).map((m) => m.words)].filter(Boolean).join('\n');
  run('INSERT INTO search (rowid, title, author, body, extra) VALUES (?,?,?,?,?)', i.n, i.title, i.author, i.body, extra);
}
export function setCurrents(user: string, item: string, ids: string[]) {
  run('DELETE FROM item_currents WHERE item = ?', item);
  for (const c of new Set(ids)) if (get('SELECT 1 FROM currents WHERE id = ? AND user = ?', c, user)) run('INSERT INTO item_currents (item, current) VALUES (?,?)', item, c);
}
type Row = Partial<Omit<Item, 'data' | 'fields'>> & { kind: string; data?: any; fields?: any };
export function insert(user: string, r: Row) {
  const i = id(), now = Date.now(), saved = r.saved ?? now;
  run('INSERT INTO items (id, user, kind, title, author, body, url, source, dedupe, category, priority, data, fields, note, state, saved, surfaced, updated, mine) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    i, user, r.kind, r.title ?? '', r.author ?? '', r.body ?? '', r.url ?? null, r.source ?? '', r.dedupe ?? null, r.category ?? null, r.priority ?? 1, JSON.stringify(r.data ?? {}), JSON.stringify(r.fields ?? {}), r.note ?? '', r.state ?? 'ready', saved, r.surfaced ?? saved, now, r.mine ?? '');
  return i;
}
/** Put a draft's pictures on an item and point the thread at them. Unpicked ones are left out. Pictures that are already there stay. */
export function attach(item: string, d: Draft, picked: number[] | undefined, videos: boolean) {
  const want = new Set(picked ?? d.shots.map((_, i) => i)), map = new Map<number, string[]>(), old = all<Media>('SELECT * FROM media WHERE item = ? AND origin IS NOT NULL ORDER BY pos', item); let pos = 0;
  const lay = (kind: 'image' | 'video', url: string, alt: string | undefined, s: Shot, part = '') => { const k = old.findIndex((m) => m.origin === url && m.kind === kind && m.part === part); if (k < 0) return addMedia(item, pos++, kind, url, alt, s, part); const [m] = old.splice(k, 1); run('UPDATE media SET pos = ? WHERE id = ?', pos++, m.id); return m.id; };
  d.shots.forEach((s, i) => {
    if (!want.has(i)) return; const ids: string[] = [];
    if (s.kind === 'image') ids.push(lay('image', s.url, s.alt, s));
    else { if (s.poster) ids.push(lay('image', s.poster, s.alt || 'Still from a video', s)); if (videos) ids.push(lay('video', s.url, s.alt, s)); }
    map.set(i, ids);
  });
  const put = (n?: number[]) => (n ?? []).flatMap((i) => map.get(i) ?? []), data = structuredClone(d.data);
  for (const p of data.posts ?? []) { p.media = put(p.shots); p.video = (p.shots ?? []).some((i: number) => d.shots[i].kind === 'video'); delete p.shots; if (p.quote) { p.quote.media = put(p.quote.shots); delete p.quote.shots; } }
  if (!data.posts) data.media = [...map.values()].flat();
  for (const c of data.comments ?? []) if (c.shots) { c.media = c.shots.map((s: Shot) => lay('image', s.url, s.alt, s, 'comment')); delete c.shots; }
  old.forEach((m) => run('UPDATE media SET pos = ? WHERE id = ?', pos++, m.id));
  run('UPDATE items SET data = ? WHERE id = ?', JSON.stringify(data), item);
}
export function raise(i: Item, currents: string[] = []) {
  const now = Date.now(); run('UPDATE items SET surfaced = ?, updated = ?, deleted = NULL WHERE id = ?', now, now, i.id);
  for (const c of currents) if (get('SELECT 1 FROM currents WHERE id = ? AND user = ?', c, i.user)) run('INSERT OR IGNORE INTO item_currents (item, current) VALUES (?,?)', i.id, c);
  index(i.id);
}
/** One book per cover. The post itself moves to Posts and both sides stay linked. */
export function split(user: string, item: string, category?: string | null) {
  const i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user); if (!i) throw new Bad('Not found', 404);
  const pics = all<Media>("SELECT * FROM media WHERE item = ? AND kind = 'image' AND part = '' ORDER BY pos", item); if (!pics.length) throw new Bad('There is no cover to split');
  const cur = all<{ current: string }>('SELECT current FROM item_currents WHERE item = ?', item).map((c) => c.current), cat = category ?? i.category, made: string[] = [];
  tx(() => {
    pics.forEach((m, k) => {
      const b = insert(user, { kind: 'book', title: '', url: i.url, source: i.source, category: cat, priority: i.priority, saved: i.saved + k, surfaced: i.surfaced });
      const c = addMedia(b, 0, 'image', m.origin, m.alt, { w: m.w ?? undefined, h: m.h ?? undefined });
      if (m.hash) run('UPDATE media SET hash = ?, mime = ?, bytes = ?, palette = ? WHERE id = ?', m.hash, m.mime, m.bytes, m.palette, c); else addJob(user, 'media', b);
      run('INSERT INTO links (a, b, kind) VALUES (?,?,?)', item, b, 'split'); setCurrents(user, b, cur); index(b); readLater(user, b); made.push(b);
    });
    run('UPDATE items SET category = ?, updated = ? WHERE id = ?', firstOf(user, 'posts'), Date.now(), item);
  });
  return made;
}
export type Save = { url?: string; draft?: string; text?: string; title?: string; uploads?: string[]; images?: number[]; category?: string | null; currents?: string[]; priority?: number; split?: boolean; saved?: number };
export function save(user: string, s: Save) {
  const cat = categoryOf(user, s.category), currents = s.currents ?? [], priority = Math.min(3, Math.max(0, s.priority ?? 1)), base = { category: cat?.id ?? null, priority, saved: s.saved };
  return tx(() => {
    let item: string;
    const d = s.draft ? drafts.get(s.draft) : undefined, files = (s.uploads ?? []).map((u) => uploads.get(u)).filter((u) => !!u);
    if (d || s.url) {
      const url = d?.url ?? cleanUrl(s.url!), key = d?.dedupe ?? dedupeOf(url), old = existing(user, key) ?? (d && existing(user, d.asked));
      if (old) { raise(old, currents); if (cat && !old.category) run('UPDATE items SET category = ? WHERE id = ?', cat.id, old.id); if (d && !d.data.blocked && lacking(old)) { drafts.delete(d.id); mend(user, old.id, d, s.images); } return { id: old.id, raised: true }; }
      if (d) {
        item = insert(user, { ...base, kind: shape(d.kind, cat?.type), title: s.title || (d.kind === 'post' && cat?.type === 'persons' ? d.author : d.title), author: d.author, body: d.body, url, source: d.source, dedupe: key, data: d.data, mine: s.title ? 'title' : '' });
        attach(item, d, s.images, !!cat?.rules.videos); drafts.delete(d.id); if (get('SELECT 1 FROM media WHERE item = ?', item)) addJob(user, 'media', item);
      } else { item = insert(user, { ...base, kind: 'link', title: s.title || nameFrom(url) || site(url), url, source: site(url), dedupe: key, state: 'fetching', mine: s.title ? 'title' : '' }); addJob(user, 'fetch', item, { split: !!s.split, images: s.images }); }
    } else {
      const text = (s.text ?? '').trim(); if (!text && !files.length) throw new Bad('There is nothing to save');
      const known = cat?.type === 'books' || cat?.type === 'persons';
      item = insert(user, { ...base, kind: shape(files.length ? 'image' : 'text', cat?.type), title: s.title || (known ? firstLine(text) : ''), body: known ? text.split('\n').slice(1).join('\n').trim() : text, source: 'You', mine: [(s.title || (known && text)) && 'title', text && 'body'].filter(Boolean).join() });
      files.forEach((f, k) => setMedia(addMedia(item, k, f.kind, null, f.name), f.file)); for (const u of s.uploads ?? []) uploads.delete(u);
      run('UPDATE items SET data = ? WHERE id = ?', JSON.stringify({ media: all<{ id: string }>('SELECT id FROM media WHERE item = ? ORDER BY pos', item).map((m) => m.id) }), item);
    }
    setCurrents(user, item, currents); index(item); settle(user, item, s.split); readLater(user, item);
    return { id: item, raised: false };
  });
}
/** The category wants the words in its pictures read. Happens later, one picture after another. */
export function readLater(user: string, item: string) {
  const c = get<{ category: string | null }>('SELECT category FROM items WHERE id = ?', item)?.category;
  if (categoryOf(user, c)?.rules.ocr && get("SELECT 1 FROM media WHERE item = ? AND kind = 'image' AND part = '' AND hash IS NOT NULL AND words IS NULL", item)) addJob(user, 'ocr', item);
}
/** What a category's rules do with a new arrival. */
export function settle(user: string, item: string, doSplit?: boolean) {
  const i = get<Item>('SELECT * FROM items WHERE id = ?', item); if (!i || i.state === 'fetching') return; const cat = categoryOf(user, i.category); if (!cat) return;
  if (cat.type === 'books' && doSplit && get("SELECT 1 FROM media WHERE item = ? AND kind = 'image' AND part = ''", item)) {
    if (i.kind === 'post') { split(user, item, cat.id); return; }
    if ((get<{ c: number }>("SELECT count(*) c FROM media WHERE item = ? AND kind = 'image'", item)!).c > 1 && i.source === 'You') { split(user, item, cat.id); run('UPDATE items SET kind = ? WHERE id = ?', 'image', item); return; }
  }
  if (cat.rules.lookup && i.title && (i.kind === 'book' || i.kind === 'person')) addJob(user, i.kind, item);
}
/** Saved while the page could not be read. */
export const lacking = (i: Item) => !!json<any>(i.data, {}).blocked || (i.kind !== 'post' && isCheck(i.title, i.body, false));
/** Look at the page again. Place, notes, dates and whatever you typed stay as they are, and nothing saved is lost when it has gone from the web. */
export async function reread(user: string, item: string, given?: Given): Promise<{ read: boolean; why?: string }> {
  const at = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user); if (!at) throw new Bad('Not found', 404);
  if (!at.url || !at.dedupe) throw new Bad('There is no page behind this'); if (at.state === 'fetching') throw new Bad('Tank is still fetching this page');
  let d: Draft; try { d = await draft(user, at.url, given); } catch (e: any) { return { read: false, why: /answered|X does not/.test(e?.message) ? e.message : `${site(at.url)} could not be reached` }; } drafts.delete(d.id);
  return mend(user, item, d);
}
/** Fills an entry with what was found just now. */
function mend(user: string, item: string, d: Draft, picked?: number[]): { read: boolean; why?: string } {
  const find = () => { const i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user); if (!i) throw new Bad('Not found', 404); return i; };
  return tx(() => {
    const i = find(), was = json<any>(i.data, {}), mine = new Set(i.mine.split(',')), post = d.kind === 'post', check = isCheck(i.title, i.body, false), poor = !i.title || check || !!was.blocked || i.title === i.source; delete was.help;
    const own = (k: 'title' | 'body') => mine.has(k) || (mine.has('?') && !!i[k] && !poor), named = ['book', 'person'].includes(i.kind) && !poor;
    if (d.data.blocked) { if (check && !mine.has('title')) run("UPDATE items SET title = ?, body = '', data = ?, updated = ? WHERE id = ?", d.title, JSON.stringify({ ...was, blocked: true, why: d.data.why }), Date.now(), item); else if (was.blocked) run('UPDATE items SET data = ? WHERE id = ?', JSON.stringify({ ...was, why: d.data.why }), item); index(item); return { read: false, why: why(d.data.why, site(i.url!)) }; }
    const old = all<Media>('SELECT * FROM media WHERE item = ?', item), had = new Set(old.map((m) => m.origin)), title = own('title') || named ? i.title : d.title || i.title, body = !post && own('body') ? i.body : d.body || i.body;
    run("UPDATE items SET kind = ?, title = ?, body = ?, author = ?, state = 'ready', updated = ? WHERE id = ?", ['book', 'person'].includes(i.kind) ? i.kind : d.kind, title, body, named ? i.author || d.author : d.author || i.author, Date.now(), item);
    const cat = categoryOf(user, i.category);
    if (post) {
      /* Pictures you left out stay out, unless their part of the thread is new. */
      const known = new Set((was.posts ?? []).map((p: any) => p.id)), pick = new Set<number>(); d.shots.forEach((s, k) => { if (had.has(s.poster ?? s.url) || had.has(s.url)) pick.add(k); });
      for (const p of d.data.posts) if (!known.has(p.id)) for (const k of [...(p.shots ?? []), ...(p.quote?.shots ?? [])]) pick.add(k);
      attach(item, d, [...pick], !!cat?.rules.videos); const data = json<any>(find().data, {}), ids = new Set(data.posts.map((p: any) => p.id)); data.posts = [...data.posts, ...(was.posts ?? []).filter((p: any) => !ids.has(p.id))].sort((a: any, b: any) => a.at - b.at);
      const c: any[] = data.comments ?? [], have = new Set(c.map((x) => x.id)); for (const x of was.comments ?? []) { if (have.has(x.id)) continue; let k = x.reply ? c.findIndex((y) => y.id === x.reply) : -1; if (k < 0) c.push(x); else { while (c[k + 1]?.reply === x.reply) k++; c.splice(k + 1, 0, x); } } data.comments = c;
      run('UPDATE items SET data = ? WHERE id = ?', JSON.stringify(data), item);
    } else if (old.some((m) => m.hash)) run('UPDATE items SET data = ? WHERE id = ?', JSON.stringify({ ...d.data, ...was, blocked: undefined, why: undefined }), item);
    else { run('DELETE FROM media WHERE item = ?', item); attach(item, d, picked, !!cat?.rules.videos); }
    index(item); addJob(user, 'media', item); if (title !== i.title) settle(user, item); return { read: true };
  });
}
/** What this server could not fetch itself, for a device of yours that may get further. Each is tried three times at most, a day apart. */
export function wanted(user: string) {
  const day = Date.now() - 20 * 3_600_000, open = (h: any) => !h || (h[0] < 3 && h[1] < day);
  const pages = all<Item>("SELECT * FROM items WHERE user = ? AND deleted IS NULL AND url IS NOT NULL AND dedupe IS NOT NULL AND kind <> 'post' AND state = 'ready' AND json_extract(data, '$.blocked') ORDER BY saved DESC LIMIT 200", user).filter((i) => open(json<any>(i.data, {}).help)).slice(0, 12).map((i) => ({ id: i.id, url: i.url! }));
  const pics = all<Media & { data: string }>("SELECT m.*, i.data FROM media m JOIN items i ON i.id = m.item WHERE i.user = ? AND i.deleted IS NULL AND m.kind = 'image' AND m.hash IS NULL AND m.origin LIKE 'http%' AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.item = i.id AND j.kind IN ('media', 'cover', 'fetch') AND j.tries < 2) ORDER BY i.saved DESC LIMIT 200", user).filter((m) => open(json<any>(m.data, {}).seek)).slice(0, 12).map((m) => ({ id: m.id, item: m.item, url: m.origin! }));
  return { pages, pics };
}
/** Notes that a device tried, whatever came of it. */
export function tried(user: string, item: string, k: 'help' | 'seek') { const i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user); if (!i) return; const d = json<any>(i.data, {}); run('UPDATE items SET data = ? WHERE id = ?', JSON.stringify({ ...d, [k]: [(d[k]?.[0] ?? 0) + 1, Date.now()] }), item); }
export type Patch = { title?: string; author?: string; body?: string; note?: string; category?: string | null; priority?: number; currents?: string[]; fields?: Record<string, string>; deleted?: boolean };
export function update(user: string, item: string, p: Patch) {
  const i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user); if (!i) throw new Bad('Not found', 404);
  tx(() => {
    const set = (k: string, v: unknown) => run(`UPDATE items SET ${k} = ? WHERE id = ?`, v, item);
    for (const k of ['title', 'author', 'body', 'note'] as const) if (typeof p[k] === 'string') set(k, p[k]!.trim());
    /* Emptying a field hands it back to Tank. */
    const mine = new Set(i.mine.split(',').filter(Boolean)); for (const k of ['title', 'body'] as const) { const v = p[k]?.trim(); if (v === undefined || v === i[k]) continue; if (v) mine.add(k); else mine.delete(k); } set('mine', [...mine].join());
    if (p.category !== undefined) { const c = categoryOf(user, p.category); if (p.category && !c) throw new Bad('That category does not exist'); set('category', c?.id ?? null); set('kind', shape(i.kind, c?.type, i.url)); }
    if (p.priority !== undefined && [0, 1, 2, 3].includes(p.priority)) set('priority', p.priority);
    if (p.currents) setCurrents(user, item, p.currents);
    if (p.fields) { const f = json<any>(i.fields, {}); for (const [k, v] of Object.entries(p.fields)) { if (!/^\w{1,40}$/.test(k)) continue; if (v?.trim()) { if (f[k]?.v !== v.trim()) f[k] = { v: v.trim(), src: 'You' }; } else delete f[k]; } set('fields', JSON.stringify(f)); if ('author' in p.fields) set('author', p.fields.author.trim()); }
    if (p.deleted !== undefined) set('deleted', p.deleted ? Date.now() : null);
    set('updated', Date.now()); index(item);
    const now = get<Item>('SELECT * FROM items WHERE id = ?', item)!, cat = categoryOf(user, now.category);
    if (cat?.rules.lookup && now.title && (now.kind === 'book' || now.kind === 'person') && (now.title !== i.title || now.kind !== i.kind)) addJob(user, now.kind, item);
    if (now.category !== i.category) readLater(user, item);
  });
}
/** Fields found somewhere never overwrite what you typed. */
export function fill(item: string, src: string, facts: Record<string, string | number | undefined>) {
  const f = json<any>(get<Item>('SELECT * FROM items WHERE id = ?', item)?.fields, {});
  for (const [k, v] of Object.entries(facts)) if (v && f[k]?.src !== 'You') f[k] = { v: String(v), src };
  run('UPDATE items SET fields = ? WHERE id = ?', JSON.stringify(f), item);
}
export function emptyTrash(user?: string, everything = false) {
  const rows = all<{ id: string; n: number }>(`SELECT id, n FROM items WHERE deleted IS NOT NULL AND deleted < ? ${user ? 'AND user = ?' : ''}`, everything ? Date.now() + 1 : Date.now() - TRASH_DAYS * DAY, ...(user ? [user] : []));
  const files = rows.flatMap((r) => all<{ hash: string; mime: string }>('SELECT hash, mime FROM media WHERE item = ?', r.id));
  tx(() => { for (const r of rows) { run('DELETE FROM items WHERE id = ?', r.id); run('DELETE FROM search WHERE rowid = ?', r.n); } }); sweep(files); return rows.length;
}

// ---------- reading
type Shown = { id: string; w: number | null; h: number | null; kind: string; alt: string };
export function cards(rows: Item[]) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id), q = ids.map(() => '?').join(',');
  const pics = new Map<string, Shown[]>(), cur = new Map<string, string[]>();
  for (const m of all<Shown & { item: string }>(`SELECT id, item, kind, w, h, alt FROM media WHERE item IN (${q}) AND part = '' ORDER BY item, pos`, ...ids)) { const { item, ...x } = m; (pics.get(item) ?? pics.set(item, []).get(item)!).push(x); }
  for (const c of all(`SELECT item, current FROM item_currents WHERE item IN (${q})`, ...ids)) (cur.get(c.item) ?? cur.set(c.item, []).get(c.item)!).push(c.current);
  return rows.map((r) => { const d = json<any>(r.data, {}), f = json<any>(r.fields, {}), m = (pics.get(r.id) ?? []).filter((x) => x.kind === 'image'); return {
    id: r.id, kind: r.kind, title: r.title, author: r.author, text: (d.posts?.[0]?.text ?? r.body).slice(0, 420), source: r.source, category: r.category, currents: cur.get(r.id) ?? [], priority: r.priority, state: r.state, saved: r.saved, ...(r.deleted && { deleted: r.deleted }),
    media: m.slice(0, 4), pics: m.length, video: (pics.get(r.id) ?? []).some((x) => x.kind === 'video') || !!d.posts?.some((p: any) => p.video), comments: d.comments?.length ?? 0, posts: d.posts?.length ?? 0, sub: f.author?.v ?? f.known?.v ?? '', year: f.year?.v ?? '', born: f.born?.v ?? '' }; });
}
const life = `CASE priority WHEN 0 THEN ${LIFE[0]} WHEN 1 THEN ${LIFE[1]} WHEN 2 THEN ${LIFE[2]} ELSE ${LIFE[3]} END`;
export function surface(user: string, now: number, since: number, offset = 0, limit = 60) {
  const on = `user = ? AND deleted IS NULL AND (? - surfaced) < ${life}`;
  const rows = all<Item>(`SELECT * FROM items WHERE ${on} ORDER BY max(0, ? - surfaced) * 1.0 / ${life}, surfaced DESC, n DESC LIMIT ? OFFSET ?`, user, now, now, limit, offset);
  const c = get<{ t: number; p: number }>(`SELECT count(*) t, sum(category IS NULL) p FROM items WHERE ${on}`, user, now)!;
  return { items: cards(rows), total: c.t, placeless: c.p ?? 0, fresh: get<{ c: number }>('SELECT count(*) c FROM items WHERE user = ? AND deleted IS NULL AND saved >= ?', user, since)!.c, risen: offset ? null : risen(user, now) };
}
const sunk = `user = ? AND deleted IS NULL AND (? - surfaced) >= ${life}`;
export function depths(user: string, now: number) {
  const week = now - 7 * DAY;
  return { week: get<{ c: number }>(`SELECT count(*) c FROM items WHERE ${sunk} AND saved >= ?`, user, now, week)!.c,
    months: all<{ key: string; count: number }>(`SELECT strftime('%Y-%m', saved / 1000, 'unixepoch') key, count(*) count FROM items WHERE ${sunk} AND saved < ? GROUP BY key ORDER BY key DESC`, user, now, week),
    total: get<{ c: number }>('SELECT count(*) c FROM items WHERE user = ? AND deleted IS NULL', user)!.c };
}
export function depth(user: string, now: number, key: string, offset: number, limit: number) {
  const week = now - 7 * DAY, a: unknown[] = [user, now, week]; let w = 'saved >= ?';
  if (key !== 'week') { if (!/^\d{4}(-\d\d)?$/.test(key)) throw new Bad('Unknown depth'); w = `saved < ? AND strftime('${key.length === 4 ? '%Y' : '%Y-%m'}', saved / 1000, 'unixepoch') = ?`; a.push(key); }
  return cards(all<Item>(`SELECT * FROM items WHERE ${sunk} AND ${w} ORDER BY saved DESC, n DESC LIMIT ? OFFSET ?`, ...a, limit, offset));
}
export const phrase = (q: string) => (q.normalize('NFC').match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 12).map((w) => `"${w}"*`).join(' ');
export function find(user: string, q: string, o: { category?: string; current?: string; pics?: boolean; offset?: number; limit?: number }) {
  const f = phrase(q), a: unknown[] = [user]; let w = 'i.user = ? AND i.deleted IS NULL';
  if (o.category === 'none') w += ' AND i.category IS NULL'; else if (o.category) { w += ' AND i.category = ?'; a.push(o.category); }
  if (o.current) { w += ' AND i.id IN (SELECT item FROM item_currents WHERE current = ?)'; a.push(o.current); }
  if (o.pics) w += " AND EXISTS (SELECT 1 FROM media m WHERE m.item = i.id AND m.kind = 'image' AND m.part = '')";
  if (q.trim() && !f) return { items: [], total: 0 };
  const from = f ? 'search s JOIN items i ON i.n = s.rowid' : 'items i'; if (f) { w += ' AND search MATCH ?'; a.push(f); }
  return { total: get<{ c: number }>(`SELECT count(*) c FROM ${from} WHERE ${w}`, ...a)!.c, items: cards(all<Item>(`SELECT i.* FROM ${from} WHERE ${w} ORDER BY ${f ? 'bm25(search, 8, 6, 2, 1), ' : ''}i.saved DESC, i.n DESC LIMIT ? OFFSET ?`, ...a, o.limit ?? 60, o.offset ?? 0)) };
}
export function detail(user: string, item: string) {
  const i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user); if (!i) throw new Bad('Not found', 404);
  const media = all('SELECT id, kind, w, h, mime, bytes, palette, alt, part, words, hash IS NOT NULL ready FROM media WHERE item = ? ORDER BY pos', item).map((m) => ({ ...m, ready: !!m.ready, palette: json<string[]>(m.palette, []) }));
  const linked = all<Item>('SELECT i.* FROM items i WHERE i.deleted IS NULL AND i.id IN (SELECT b FROM links WHERE a = ? UNION SELECT a FROM links WHERE b = ?) ORDER BY i.saved', item, item);
  const by = i.kind === 'person' && i.title ? all<Item>("SELECT * FROM items WHERE user = ? AND deleted IS NULL AND kind = 'book' AND author LIKE ? ESCAPE '\\' ORDER BY saved DESC LIMIT 40", user, `%${i.title.replace(/[\\%_]/g, '\\$&')}%`) : [];
  const said = i.kind === 'person' && i.title.trim().includes(' ') ? all<Item>("SELECT i.* FROM search s JOIN items i ON i.n = s.rowid WHERE search MATCH ? AND i.user = ? AND i.id <> ? AND i.kind <> 'book' ORDER BY i.saved DESC LIMIT 20", `"${i.title.replace(/"/g, ' ')}"`, user, item) : [];
  const writer = i.author ? get<{ id: string }>("SELECT id FROM items WHERE user = ? AND kind = 'person' AND deleted IS NULL AND title = ? COLLATE NOCASE LIMIT 1", user, i.author)?.id : undefined;
  return { ...cards([i])[0], body: i.body, url: i.url, note: i.note, data: json(i.data, {}), fields: json(i.fields, {}), media, linked: cards(linked), books: cards(by.filter((b) => !linked.some((l) => l.id === b.id))), mentions: cards(said), writer, surfaced: i.surfaced, updated: i.updated, page: !!i.url && !!i.dedupe, lines: i.title || i.kind === 'post' ? [] : [...new Set(String(media.find((m) => m.words)?.words ?? '').split('\n').map((x) => calm(x.trim(), true)).filter((x) => x.length > 2 && x.length < 70))].slice(0, 6), busy: !!get('SELECT 1 FROM jobs WHERE item = ? AND tries < 2', item) };
}
const rgb = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
export function near(user: string, item: string) {
  const mine = json<string[]>(get<{ palette: string }>("SELECT palette FROM media WHERE item = ? AND part = '' AND palette IS NOT NULL ORDER BY pos LIMIT 1", item)?.palette, []).map(rgb); if (!mine.length) return [];
  const best = all<{ item: string; palette: string }>("SELECT m.item, m.palette FROM media m JOIN items i ON i.id = m.item WHERE i.user = ? AND i.deleted IS NULL AND m.item <> ? AND m.pos = 0 AND m.part = '' AND m.palette IS NOT NULL ORDER BY m.rowid DESC LIMIT 6000", user, item)
    .map((m) => { const p = json<string[]>(m.palette, []).map(rgb); return { item: m.item, d: mine.reduce((s, c, k) => s + Math.hypot(...c.map((v, j) => v - (p[k]?.[j] ?? 0))), 0) }; }).sort((a, b) => a.d - b.d).slice(0, 3);
  const rows = best.map((b) => get<Item>('SELECT * FROM items WHERE id = ?', b.item)!); return cards(rows);
}
/** The shape of a current: how much was saved in each seventh of its life. */
export function currents(user: string) {
  const now = Date.now(), rows = all('SELECT * FROM currents WHERE user = ? ORDER BY created', user), at = new Map<string, number[]>();
  for (const r of all<{ c: string; s: number }>('SELECT x.current c, i.saved s FROM item_currents x JOIN items i ON i.id = x.item WHERE i.user = ? AND i.deleted IS NULL', user)) (at.get(r.c) ?? at.set(r.c, []).get(r.c)!).push(r.s);
  return rows.map((r) => { const t = at.get(r.id) ?? [], first = t.length ? Math.min(...t) : r.created, span = Math.max(1, now - first), b = Array(7).fill(0); for (const s of t) b[Math.min(6, Math.max(0, Math.floor(((s - first) / span) * 7)))]++; const m = Math.max(1, ...b);
    return { id: r.id, name: r.name, offline: !!r.offline, count: t.length, first, last: t.length ? Math.max(...t) : r.created, acts: b.map((v) => Math.round((v / m) * 100) / 100) }; });
}
export function categories(user: string) {
  return all('SELECT c.*, (SELECT count(*) FROM items i WHERE i.category = c.id AND i.deleted IS NULL) count, (SELECT m.id FROM media m JOIN items i ON i.id = m.item WHERE i.category = c.id AND i.deleted IS NULL AND m.kind = \'image\' AND m.part = \'\' ORDER BY i.saved DESC, m.pos LIMIT 1) cover, (SELECT i.title FROM items i WHERE i.category = c.id AND i.deleted IS NULL ORDER BY i.saved DESC LIMIT 1) latest FROM categories c WHERE user = ? ORDER BY pos', user)
    .map((c) => ({ id: c.id, name: c.name, type: c.type, fields: json(c.fields, []), rules: json(c.rules, {}), count: c.count, cover: c.cover, latest: c.latest ?? '' }));
}

// ---------- rising
const STOP = new Set('about after again against because before being between could doing during every everyone first from great having their there these thing things think those through under where which while would people really should still today just like that this with what when your have been they them then than into over only also very much more most some such https twitter'.split(' '));
const span = (ms: number) => { const d = ms / DAY; return d < 60 ? `${Math.round(d / 7)} weeks` : d < 700 ? `${Math.round(d / 30.4)} months` : `${Math.round(d / 365)} years`; };
export function rise(user: string, now: number) {
  const day = new Date(now).toISOString().slice(0, 10); if (get('SELECT 1 FROM rises WHERE user = ? AND day = ?', user, day)) return;
  const pool = `i.user = ? AND i.deleted IS NULL AND i.state = 'ready' AND (? - i.surfaced) >= ${life.replaceAll('priority', 'i.priority')} AND i.saved < ? AND i.id NOT IN (SELECT item FROM rises WHERE user = ? AND day > ?)`;
  const args = [user, now, now - 21 * DAY, user, new Date(now - 120 * DAY).toISOString().slice(0, 10)];
  if (get<{ c: number }>(`SELECT count(*) c FROM items i WHERE ${pool}`, ...args)!.c < 3) return;
  const put = (i: { id: string; saved: number }, reason: string) => run('INSERT INTO rises (user, day, item, reason, depth) VALUES (?,?,?,?,?)', user, day, i.id, reason, now - i.saved);
  for (const r of all<Item>('SELECT * FROM items WHERE user = ? AND deleted IS NULL AND saved > ? ORDER BY saved DESC LIMIT 12', user, now - 3 * DAY)) {
    const when = now - r.saved < DAY ? 'today' : 'this week';
    if (r.author) { const h = get<Item>(`SELECT i.* FROM items i WHERE ${pool} AND i.author = ? ORDER BY random() LIMIT 1`, ...args, r.author); if (h) return void put(h, `Same author as something you saved ${when}`); }
    const words = [...new Set((`${r.title} ${r.body}`.toLowerCase().match(/\p{L}{5,}/gu) ?? []))].filter((w) => !STOP.has(w)).sort((a, b) => b.length - a.length).slice(0, 14);
    if (words.length) { const h = all<Item & { hit: number }>(`SELECT i.* FROM search s JOIN items i ON i.n = s.rowid WHERE search MATCH ? AND ${pool} ORDER BY bm25(search, 4, 4, 2, 1) LIMIT 5`, words.map((w) => `"${w}"`).join(' OR '), ...args).find((i) => { const t = `${i.title} ${i.body}`.toLowerCase(); return words.filter((w) => t.includes(w)).length >= 2; }); if (h) return void put(h, `Shares a subject with something you saved ${when}`); }
    const c = get<Item>(`SELECT i.* FROM items i WHERE ${pool} AND i.id IN (SELECT y.item FROM item_currents x JOIN item_currents y ON y.current = x.current WHERE x.item = ?) ORDER BY random() LIMIT 1`, ...args, r.id); if (c) return void put(c, `In the same current as something you saved ${when}`);
  }
  const back = get<Item>(`SELECT i.* FROM items i WHERE ${pool} AND strftime('%m-%d', i.saved / 1000, 'unixepoch') = ? ORDER BY random() LIMIT 1`, ...args, day.slice(5)); if (back) { const y = Math.round((now - back.saved) / (365 * DAY)); return void put(back, y === 1 ? 'You saved this a year ago today' : `You saved this ${y} years ago today`); }
  const any = get<Item>(`SELECT i.* FROM items i WHERE ${pool} AND i.priority < 3 ORDER BY random() LIMIT 1`, ...args); if (any) put(any, 'You have not seen this for a while');
}
function risen(user: string, now: number) {
  rise(user, now); const r = get('SELECT * FROM rises WHERE user = ? AND day = ?', user, new Date(now).toISOString().slice(0, 10)); if (!r) return null;
  const i = get<Item>('SELECT * FROM items WHERE id = ? AND deleted IS NULL', r.item); return i ? { ...cards([i])[0], reason: r.reason, from: span(r.depth) } : null;
}
