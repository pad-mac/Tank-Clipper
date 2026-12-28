import { randomUUID } from 'node:crypto';
import { DAY, LIFE, READER, TRASH_DAYS } from './config.ts';
import { all, get, id, json, run, tx, type CategoryType, type Rules } from './db.ts';
import { addJob } from './jobs.ts';
import { addMedia, download, setMedia, sweep, type intake, type Media } from './media.ts';
import { seek as seekIcon } from './icons.ts';
import { comments as readSaid, FEW, MOST, readX, tongue, under, xId, type Comment, type Post, type Rich, type Shot } from './sources/x.ts';
import { handed, isCheck, nameFrom, readPage, site, tidy, wordless, type Given, type Page, type Why } from './sources/web.ts';
import { calm } from './words.ts';

export type Item = { n: number; id: string; user: string; kind: string; title: string; author: string; body: string; url: string | null; source: string; dedupe: string | null; category: string | null; priority: number; data: string; fields: string; note: string; state: string; saved: number; surfaced: number; updated: number; deleted: number | null; mine: string };
export class Bad extends Error { status: number; constructor(m: string, status = 400) { super(m); this.status = status; } }

export type Draft = { id: string; url: string; kind: 'post' | 'image' | 'link'; title: string; author: string; body: string; source: string; dedupe: string; asked: string; shots: Shot[]; data: any; at: number; told?: string[]; raw?: string };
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
const paged = (p: Page, url: string): Draft => { if (p.icons?.length) void seekIcon(p.site, p.icons); return { id: randomUUID(), url: p.url, kind: p.kind, title: p.title, author: p.author, body: p.text, source: p.site, dedupe: 'u:' + tidy(p.url), asked: dedupeOf(url), shots: p.images, data: { site: p.site, how: p.how, ...(p.facts && { facts: p.facts }), ...(p.lists && { lists: p.lists }), ...(p.blocked && { blocked: true, why: p.why }) }, told: p.told, at: Date.now(), raw: p.raw }; };
/** A draft that is still open, for whoever reads its page once more. */
export const drafted = (id: string) => drafts.get(id);
/* Whole pages are large, so only the latest few are held on to. */
const remember = (d: Draft) => { drafts.set(d.id, d); [...drafts.values()].filter((x) => x.raw).slice(0, -6).forEach((x) => { delete x.raw; }); };
/** Saved before the preview was ready: the page that came along is used right away, without asking the site. */
export function quick(user: string, raw: string, given: Given): string | undefined {
  const url = cleanUrl(raw), from = Date.now(); if (xId(url)) return; let p: Page; try { p = handed(given); } catch { return; } if (p.blocked) return;
  const d = paged(p, url); delete d.data.how; noted(user, url, given.how, 'read', d.title, from); remember(d); return d.id;
}
const slimSaid = (c: Comment) => ({ id: c.id, name: c.name, handle: c.handle, text: c.text, likes: c.likes, at: c.at, ...(c.lang && { lang: c.lang }), ...(c.reply && { reply: c.reply }), ...(c.media.length && { shots: under(c.media) }), ...(c.card && { card: c.card }), ...(c.quote && { quote: { name: c.quote.name, handle: c.quote.handle, text: c.quote.text, url: c.quote.url, ...(c.quote.lang && { lang: c.quote.lang }), ...(c.quote.media.length && { shots: under(c.quote.media) }) } }) });
async function look(url: string, given?: Given): Promise<Draft> {
  const x = xId(url); let d: Draft;
  if (x) {
    const t = await readX(x), slim = (p: Post) => ({ id: p.id, text: p.text, at: p.at, likes: p.likes, n: p.media.length, ...(p.lang && { lang: p.lang }), ...(p.quote && { quote: { name: p.quote.name, handle: p.quote.handle, text: p.quote.text, url: p.quote.url, ...(p.quote.lang && { lang: p.quote.lang }) } }), ...(p.card && { card: p.card }) });
    const shots: Shot[] = [], posts = t.posts.map((p) => { const s = slim(p) as any; s.shots = p.media.map((m) => shots.push(m) - 1); if (p.quote?.media.length) s.quote.shots = p.quote.media.map((m) => shots.push(m) - 1); delete s.n; return s; });
    d = { id: randomUUID(), url: t.posts[0].url, kind: 'post', title: calm(firstLine(t.posts[0].text)) || `Post by ${t.name}`, author: t.name, body: t.posts.map((p) => p.text).join('\n\n'), source: 'x.com', dedupe: 'x:' + t.posts[0].id, asked: dedupeOf(url), shots, at: Date.now(),
      data: { handle: t.handle, likes: t.likes, reposts: t.reposts, replies: t.replies, at: t.at, posts, comments: t.comments.map(slimSaid) } };
  } else {
    d = paged(await readPage(url, given), url);
  }
  remember(d); return d;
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
/** Every post and comment of a saved thread. Each may hold pictures, a quoted post and a link card. */
const parts = (d: any): any[] => [...(d?.posts ?? []), ...(d?.comments ?? [])];
/** Everyone who says something in a thread: posts, comments and those they quote. */
export const voices = (d: any): any[] => parts(d).flatMap((p) => [p, ...(p.quote ? [p.quote] : [])]);
/** The words of a Markdown text without its addresses. */
const spoken = (md: string) => md.replace(/\]\([^)\s]*\)/g, ' ').replace(/<[^>]*>|https?:\/\/\S+|[|*_#`$\\[\]]+/g, ' ').replace(/\s+/g, ' ').slice(0, 600_000);
/** Every place in an entry that lists pictures by id. */
const holders = (d: any): any[] => [d, ...parts(d).flatMap((p) => [p, ...(p.quote ? [p.quote] : [])])];
export function index(item: string) {
  const i = get<Item>('SELECT * FROM items WHERE id = ?', item); if (!i) return;
  run('DELETE FROM search WHERE rowid = ?', i.n); if (i.deleted) return;
  const d = json<any>(i.data, {}), f = json<Record<string, { v: string }>>(i.fields, {});
  const seen = i.kind === 'post' ? all<{ alt: string }>("SELECT alt FROM media WHERE item = ? AND part IN ('', 'comment') AND kind = 'image' AND alt NOT IN ('', 'Still from a video')", item).map((m) => m.alt) : [], md = get<{ md: string }>('SELECT md FROM articles WHERE item = ?', item)?.md;
  const extra = [i.note, d.handle, i.source, ...voices(d).map((x) => x.tr?.text), ...seen, md && spoken(md), ...Object.values(f).map((x) => x?.v ?? ''), ...parts(d).map((p) => [p.quote && `${p.quote.name} ${p.quote.text}`, p.card?.title].filter(Boolean).join(' ')), ...(d.comments ?? []).map((c: any) => `${c.name} ${c.text}`), ...(d.facts ?? []).map((f: string[]) => f[1]), ...(d.lists ?? []).flatMap((l: any) => l.rows.map((r: string[]) => r[0])), ...all<{ words: string }>("SELECT words FROM media WHERE item = ? AND part IN ('', 'comment') AND words <> ''", item).map((m) => m.words)].filter(Boolean).join('\n');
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
// ---------- languages
/** English, and every language you said you read yourself. */
export const knownTo = (user: string) => new Set<string>(['en', ...json<string[]>(get<{ value: string }>("SELECT value FROM settings WHERE user = ? AND key = 'langs'", user)?.value, [])]);
const titled = (t: string) => calm(firstLine(t));
/** The language a thread is written in, by how much of it is. */
export function spokenIn(d: any): string { const by = new Map<string, number>(); for (const p of d?.posts ?? []) if (p.lang) by.set(p.lang, (by.get(p.lang) ?? 0) + p.text.length); return [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''; }
/** What is still to be translated: every post with what it quotes, and the ten best-liked comments in another language. */
export function untold(user: string, d: any) {
  const known = knownTo(user); if (d.plain) for (const p of d.posts ?? []) for (const x of [p, p.quote]) if (x?.lang) known.add(x.lang);
  const far = (x: any) => !!x?.lang && !known.has(x.lang) && /\p{L}{2}/u.test(x.text.replace(/https?:\/\/\S+|@\w+/g, ''));
  return { posts: (d.posts ?? []).flatMap((p: any) => [p, p.quote]).filter((x: any) => far(x) && !x.tr) as any[], comments: (d.comments ?? []).filter(far).sort((a: any, b: any) => b.likes - a.likes).slice(0, 10).filter((c: any) => !c.tr) as any[] };
}
export function tongueLater(user: string, item: string, kind = 'tongue', delay = 0) { const d = json<any>(get<Item>("SELECT data FROM items WHERE id = ? AND kind = 'post'", item)?.data, null), left = d && untold(user, d); if (left && (left.posts.length || left.comments.length)) addJob(user, kind, item, {}, delay); }

export function speak(user: string, item: string, plain: boolean) { const i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user); if (!i) throw new Bad('Not found', 404); run('UPDATE items SET data = ?, updated = ? WHERE id = ?', JSON.stringify({ ...json<any>(i.data, {}), plain: plain || undefined }), Date.now(), item); if (!plain) tongueLater(user, item); }

/** Pictures of an entry that may hold words: its own and those under comments, but no stills and no link cards. */
export const unread = (item: string) => all<Media>("SELECT * FROM media WHERE item = ? AND kind = 'image' AND part IN ('', 'comment') ORDER BY part, pos", item).filter((m) => !isStill(m));
/** You asked for the words in all pictures. Once everything was read, asking again starts over. */
export function askWords(user: string, item: string) {
  if (!get('SELECT 1 FROM items WHERE id = ? AND user = ?', item, user)) throw new Bad('Not found', 404); const list = unread(item); if (!list.length) throw new Bad('There is no picture to read');
  if (get("SELECT 1 FROM jobs WHERE item = ? AND kind = 'words' AND tries < 3", item)) return; run("DELETE FROM jobs WHERE item = ? AND kind = 'words'", item);
  if (list.every((m) => m.words !== null)) for (const m of list) run('UPDATE media SET words = NULL WHERE id = ?', m.id); addJob(user, 'words', item);
}
/** Put a draft's pictures on an item and point the thread at them. Unpicked ones are left out and stay out. Pictures that are already there stay. */
export function attach(item: string, d: Draft, picked: number[] | undefined, videos: boolean) {
  const want = new Set(picked ?? d.shots.map((_, i) => i)), map = new Map<number, string[]>(), old = all<Media>("SELECT * FROM media WHERE item = ? AND origin IS NOT NULL AND part <> 'text' ORDER BY pos", item), out = new Set<string>(json<any>(get<Item>('SELECT data FROM items WHERE id = ?', item)?.data, {}).out ?? []), clips: Record<string, { url: string; w?: number; h?: number }> = {}; let pos = 0;
  const lay = (kind: 'image' | 'video', url: string, alt: string | undefined, s: Shot, part = '') => { const k = old.findIndex((m) => m.origin === url && m.kind === kind && m.part === part); if (k < 0) return addMedia(item, pos++, kind, url, alt, s, part); const [m] = old.splice(k, 1); run('UPDATE media SET pos = ?, alt = coalesce(nullif(?, \'\'), alt) WHERE id = ?', pos++, alt ?? '', m.id); return m.id; };
  d.shots.forEach((s, i) => {
    if (!want.has(i) || out.has(s.poster ?? s.url)) { out.add(s.poster ?? s.url); return; } const ids: string[] = [];
    if (s.kind === 'image') ids.push(lay('image', s.url, s.alt, s));
    else { if (s.poster) { const m = lay('image', s.poster, s.alt || 'Still from a video', s); ids.push(m); if (!videos) clips[m] = { url: s.url, w: s.w, h: s.h }; } if (videos) ids.push(lay('video', s.url, s.alt, s)); }
    map.set(i, ids);
  });
  const put = (n?: number[]) => (n ?? []).flatMap((i) => map.get(i) ?? []), data = structuredClone(d.data), small = (l: Shot[]) => l.filter((s) => !out.has(s.url)).map((s) => { const m = lay('image', s.url, s.alt, s, 'comment'); if (s.clip) clips[m] = { url: s.clip, w: s.w, h: s.h }; return m; });
  for (const p of data.posts ?? []) { p.media = put(p.shots); p.video = (p.shots ?? []).some((i: number) => d.shots[i].kind === 'video'); delete p.shots; if (p.quote) { p.quote.media = put(p.quote.shots); delete p.quote.shots; } }
  if (!data.posts) data.media = [...map.values()].flat();
  for (const c of data.comments ?? []) for (const h of [c, c.quote]) if (h?.shots) { h.media = small(h.shots); delete h.shots; }
  old.forEach((m) => run('UPDATE media SET pos = ? WHERE id = ?', pos++, m.id)); if (Object.keys(clips).length) data.clips = clips; if (out.size) data.out = [...out];
  run('UPDATE items SET data = ? WHERE id = ?', JSON.stringify(data), item);
}
/** Best liked first, each followed by what was answered to it. */
function ranked(list: any[]): any[] { const under = new Map<string, any[]>(), ids = new Set(list.map((c) => c.id)), tops: any[] = []; for (const c of list) if (c.reply && ids.has(c.reply)) (under.get(c.reply) ?? under.set(c.reply, []).get(c.reply)!).push(c); else tops.push(c); return tops.sort((a, b) => b.likes - a.likes).flatMap((c) => [c, ...(under.get(c.id) ?? [])]); }
/** You asked for more comments than the usual ones. They are fetched after saving, so nobody waits for them. */
export function askMore(user: string, item: string, many: number) {
  const i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user), d = json<any>(i?.data, {}); if (!i || !i.url || !xId(i.url) || many <= FEW) return;
  run('UPDATE items SET data = ? WHERE id = ?', JSON.stringify({ ...d, many: Math.min(MOST, Math.max(many, d.many ?? 0)) }), item); addJob(user, 'said', item);
}
export async function moreSaid(user: string, item: string) {
  const at = get<Item>('SELECT * FROM items WHERE id = ?', item), was = json<any>(at?.data, {}); if (!at || at.deleted || !was.many || !was.posts?.length) return;
  const got = await readSaid(was.posts[0].id, new Set(was.posts.map((p: any) => p.id)), was.handle, was.many);
  tx(() => {
    const d = json<any>(get<Item>('SELECT data FROM items WHERE id = ?', item)?.data, null); if (!d) return; const list: any[] = d.comments ?? [], have = new Map(list.map((c) => [c.id, c])), out = new Set<string>(d.out ?? []); let pos = get<{ p: number }>("SELECT coalesce(max(pos), 0) p FROM media WHERE item = ? AND part NOT IN ('card', 'text')", item)!.p + 1;
    const lay = (l: Shot[]) => l.filter((s) => !out.has(s.url)).map((s) => { const m = addMedia(item, pos++, 'image', s.url, s.alt, s, 'comment'); if (s.clip) (d.clips ??= {})[m] = { url: s.clip, w: s.w, h: s.h }; return m; });
    for (const c of got) { const old = have.get(c.id); if (old) { old.likes = c.likes; continue; } const s: any = slimSaid(c); for (const h of [s, s.quote]) if (h?.shots) { h.media = lay(h.shots); delete h.shots; } list.push(s); }
    d.comments = ranked(list); run('UPDATE items SET data = ?, updated = ? WHERE id = ?', JSON.stringify(d), Date.now(), item); index(item); addJob(user, 'media', item); cardsLater(user, item); tongueLater(user, item);
  });
}
/** The pictures on the page of an entry, to choose another one from. */
const offers = new Map<string, { at: number; list: { src: string; alt: string }[] }>();
export async function offered(user: string, item: string) {
  const i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user); if (!i) throw new Bad('Not found', 404); if (!i.url || xId(i.url)) return [];
  for (const [k, v] of offers) if (v.at < Date.now() - 3_600_000) offers.delete(k); const known = offers.get(item); if (known) return known.list;
  const p = await readPage(i.url).catch(() => null), have = new Set(all<{ origin: string }>("SELECT origin FROM media WHERE item = ? AND part <> 'text'", item).map((m) => m.origin)), list = (p?.blocked ? [] : p?.images ?? []).filter((s) => s.kind === 'image' && !have.has(s.url)).map((s) => ({ src: s.url, alt: s.alt ?? '' }));
  if (p) offers.set(item, { at: Date.now(), list }); return list;
}
/** Puts another picture first: one the entry has, one from its page, or one of yours. The old one stays behind it. */
export async function face(user: string, item: string, w: { media?: string; upload?: string; src?: string }) {
  const i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user), up = w.upload ? uploads.get(w.upload) : undefined; if (!i) throw new Bad('Not found', 404); let m = '';
  if (w.media) m = get<{ id: string }>("SELECT id FROM media WHERE id = ? AND item = ? AND kind = 'image'", w.media, item)?.id ?? '';
  else if (up?.kind === 'image') { m = addMedia(item, 0, 'image', null, up.name); setMedia(m, up.file); uploads.delete(w.upload!); }
  else if (w.src && offers.get(item)?.list.some((o) => o.src === w.src)) { m = addMedia(item, 900, 'image', w.src, offers.get(item)!.list.find((o) => o.src === w.src)!.alt); try { await download(get<Media>('SELECT * FROM media WHERE id = ?', m)!); } catch { run('DELETE FROM media WHERE id = ?', m); throw new Bad('This picture could not be fetched', 502); } offers.delete(item); }
  if (!m) throw new Bad('Choose a picture first');
  tx(() => {
    const d = json<any>(get<Item>('SELECT data FROM items WHERE id = ?', item)?.data, {}); all<{ id: string }>("SELECT id FROM media WHERE item = ? AND id <> ? AND part <> 'text' ORDER BY pos", item, m).forEach((x, k) => run('UPDATE media SET pos = ? WHERE id = ?', k + 1, x.id)); run("UPDATE media SET pos = 0, part = '' WHERE id = ?", m);
    run('UPDATE items SET data = ?, updated = ? WHERE id = ?', JSON.stringify({ ...d, media: [m, ...(d.media ?? []).filter((x: string) => x !== m)] }), Date.now(), item); index(item);
  });
  readLater(user, item);
}
export const isStill = (m: { origin: string | null; alt: string }) => /twimg\.com\/\w*video_thumb\//.test(m.origin ?? '') || (!!m.origin && m.alt === 'Still from a video');
/** A picture taken out can be put back until its file is swept, ten minutes later. */
const gone = new Map<string, { item: string; rows: Media[]; data: string; at: number }>();
export function drop(user: string, item: string, ids: string[]) {
  const i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user); if (!i) throw new Bad('Not found', 404);
  const rows = all<Media>("SELECT * FROM media WHERE item = ? AND part NOT IN ('card', 'text') ORDER BY pos", item), chosen = new Set(ids);
  /* A saved video and its still belong together. */
  rows.forEach((m, k) => { if (m.kind === 'video' && chosen.has(m.id) && rows[k - 1]?.kind === 'image' && isStill(rows[k - 1])) chosen.add(rows[k - 1].id); });
  const off = rows.filter((m) => chosen.has(m.id)); if (!off.length) throw new Bad('Choose a picture first'); const undo = randomUUID();
  tx(() => {
    const d = json<any>(i.data, {}), out = new Set<string>([...(d.out ?? []), ...off.flatMap((m) => (m.origin && m.kind === 'image' ? [m.origin] : []))]);
    for (const h of holders(d)) if (Array.isArray(h.media)) h.media = h.media.filter((m: string) => !chosen.has(m)); for (const m of chosen) if (d.clips) delete d.clips[m]; if (out.size) d.out = [...out];
    for (const m of off) run('DELETE FROM media WHERE id = ?', m.id); run('UPDATE items SET data = ?, updated = ? WHERE id = ?', JSON.stringify(d), Date.now(), item); index(item);
    addJob(user, 'sweep', null, { files: off.map((m) => ({ hash: m.hash, mime: m.mime })) }, 600_000);
  });
  for (const [k, v] of gone) if (v.at < Date.now() - 540_000) gone.delete(k); gone.set(undo, { item, rows: off, data: i.data, at: Date.now() }); return undo;
}
export function putBack(user: string, item: string, undo: string) {
  const g = gone.get(undo), i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user); if (!i || !g || g.item !== item || g.at < Date.now() - 540_000) throw new Bad('That was too long ago', 410); gone.delete(undo);
  tx(() => { for (const m of g.rows) run('INSERT OR IGNORE INTO media (id, item, pos, kind, hash, mime, w, h, bytes, palette, alt, origin, part, words) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)', m.id, m.item, m.pos, m.kind, m.hash, m.mime, m.w, m.h, m.bytes, m.palette, m.alt, m.origin, m.part, m.words); run('UPDATE items SET data = ?, updated = ? WHERE id = ?', g.data, Date.now(), item); index(item); });
}
/** Link cards of a thread: title and picture come from the page behind the link. */
export async function fillCards(user: string, item: string) {
  const open = () => { const i = get<Item>('SELECT * FROM items WHERE id = ?', item); return i && !i.deleted ? json<any>(i.data, {}) : null; }, todo = parts(open()).filter((p) => p.card && !p.card.read).map((p) => p.card.url as string).slice(0, 30);
  for (const url of new Set(todo)) {
    const p = await readPage(url).catch(() => null), good = p && !p.blocked ? p : null; if (good?.icons?.length) void seekIcon(good.site, good.icons);
    tx(() => {
      const d = open(); if (!d) return; let media: string | undefined;
      for (const x of parts(d)) if (x.card?.url === url) { const c = x.card as Rich, src = good?.images[0]?.url ?? c.thumb; if (src && !media) media = get<{ id: string }>("SELECT id FROM media WHERE item = ? AND part = 'card' AND origin = ?", item, src)?.id ?? addMedia(item, 900, 'image', src, '', {}, 'card'); c.title = good?.title || c.title || nameFrom(url); if (good) c.domain = good.site; if (media) c.media = media; c.read = true; delete c.thumb; }
      run('UPDATE items SET data = ?, updated = ? WHERE id = ?', JSON.stringify(d), Date.now(), item); index(item);
    });
  }
  for (const m of all<Media>("SELECT * FROM media WHERE item = ? AND part = 'card' AND hash IS NULL", item)) await download(m).catch(() => {});
}
export const cardsLater = (user: string, item: string) => { if (parts(json<any>(get<Item>('SELECT data FROM items WHERE id = ?', item)?.data, {})).some((p) => p.card && !p.card.read)) addJob(user, 'cards', item); };
/** Where a video on X plays from, for one that was not saved. Asks X when the address is missing or has stopped working. */
export async function clip(user: string, item: string, media: string, fresh: boolean) {
  const i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user), m = get<Media>('SELECT * FROM media WHERE id = ? AND item = ?', media, item), x = i?.url && xId(i.url); if (!i || !m || !x) throw new Bad('Not found', 404);
  const known = json<any>(i.data, {}).clips?.[media]; if (known && !fresh) return known;
  const t = await readX(x).catch((e) => { throw new Bad(e.message, 502); }), key = (u?: string) => (u ?? '').split('?')[0], found = [...t.posts, ...t.comments].flatMap((p) => [...p.media, ...(p.quote?.media ?? [])]).find((s) => s.kind === 'video' && key(s.poster) === key(m.origin ?? '')); if (!found) throw new Bad('X does not show this video any more', 404);
  const c = { url: found.url, w: found.w, h: found.h }, d = json<any>(get<Item>('SELECT data FROM items WHERE id = ?', item)?.data, {}); run('UPDATE items SET data = ? WHERE id = ?', JSON.stringify({ ...d, clips: { ...d.clips, [media]: c } }), item); return c;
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
export type Save = { url?: string; draft?: string; text?: string; title?: string; uploads?: string[]; images?: number[]; category?: string | null; currents?: string[]; priority?: number; split?: boolean; saved?: number; many?: number; plain?: boolean };
export function save(user: string, s: Save) {
  const cat = categoryOf(user, s.category), currents = s.currents ?? [], priority = Math.min(3, Math.max(0, s.priority ?? 1)), base = { category: cat?.id ?? null, priority, saved: s.saved };
  return tx(() => {
    let item: string;
    const d = s.draft ? drafts.get(s.draft) : undefined, files = (s.uploads ?? []).map((u) => uploads.get(u)).filter((u) => !!u);
    if (d || s.url) {
      const url = d?.url ?? cleanUrl(s.url!), key = d?.dedupe ?? dedupeOf(url), old = existing(user, key) ?? (d && existing(user, d.asked));
      if (old) { raise(old, currents); if (cat && !old.category) run('UPDATE items SET category = ? WHERE id = ?', cat.id, old.id); if (d && !d.data.blocked && lacking(old)) { drafts.delete(d.id); mend(user, old.id, d, s.images); }
        /* Saved once more, a thread brings what has been added to it since. */
        else if (d?.kind === 'post' && old.kind === 'post') { drafts.delete(d.id); const was = json<any>(old.data, {}); if (!!was.plain !== !!s.plain) run('UPDATE items SET data = ? WHERE id = ?', JSON.stringify({ ...was, plain: s.plain || undefined }), old.id); mend(user, old.id, d, undefined, true); }
        if (s.many) askMore(user, old.id, s.many); return { id: old.id, raised: true }; }
      if (d) {
        item = insert(user, { ...base, kind: shape(d.kind, cat?.type), title: s.title || (d.kind === 'post' && cat?.type === 'persons' ? d.author : d.title), author: d.author, body: d.body, url, source: d.source, dedupe: key, data: d.data, mine: s.title ? 'title' : '' });
        d.data.plain = (s.plain && d.kind === 'post') || undefined; attach(item, d, s.images, !!cat?.rules.videos); drafts.delete(d.id); if (get('SELECT 1 FROM media WHERE item = ?', item)) addJob(user, 'media', item); cardsLater(user, item); tongueLater(user, item); if (s.many) askMore(user, item, s.many);
      } else { item = insert(user, { ...base, kind: 'link', title: s.title || nameFrom(url) || site(url), url, source: site(url), dedupe: key, state: 'fetching', mine: s.title ? 'title' : '' }); addJob(user, 'fetch', item, { split: !!s.split, images: s.images, many: s.many, plain: s.plain }); }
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
export async function reread(user: string, item: string, given?: Given, gentle = false): Promise<{ read: boolean; why?: string }> {
  const at = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user); if (!at) throw new Bad('Not found', 404);
  if (!at.url || !at.dedupe) throw new Bad('There is no page behind this'); if (at.state === 'fetching') throw new Bad('Tank is still fetching this page');
  if (given && lacking(at)) gentle = false;
  /* Turned away while looking again: the iPhone app gets a fresh try at it. */
  const phone = () => { if (gentle && !given) run("UPDATE items SET data = json_set(json_remove(data, '$.help'), '$.more', json('true')) WHERE id = ? AND kind <> 'post'", item); };
  let d: Draft; try { d = await draft(user, at.url, given); } catch (e: any) { if (!/answered/.test(e?.message)) phone(); return { read: false, why: /answered|X does not/.test(e?.message) ? e.message : `${site(at.url)} could not be reached` }; } drafts.delete(d.id);
  const r = mend(user, item, d, undefined, gentle); if (!r.read) phone(); return r;
}
/** Fills an entry with what was found just now. Gently: nobody is watching, so only what makes it richer is taken. */
function mend(user: string, item: string, d: Draft, picked?: number[], gentle = false): { read: boolean; why?: string } {
  const find = () => { const i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user); if (!i) throw new Bad('Not found', 404); return i; };
  return tx(() => {
    const i = find(), was = json<any>(i.data, {}), mine = new Set(i.mine.split(',')), post = d.kind === 'post', check = isCheck(i.title, i.body, false), poor = !i.title || check || !!was.blocked || i.title === i.source || /^\w+=\S*$/.test(i.title);
    /* What the page itself says was not typed by anyone. */
    const said = d.told?.some((t) => t.replace(/\s+/g, ' ').startsWith(i.body.replace(/\s+/g, ' ').replace(/(…|\.\.\.)$/, '').trim())), own = (k: 'title' | 'body') => mine.has(k) || (mine.has('?') && !!i[k] && !poor && !(k === 'body' && said)), named = ['book', 'person'].includes(i.kind) && !poor;
    if (d.data.blocked) { if (gentle) return { read: false }; if (check && !mine.has('title')) run("UPDATE items SET title = ?, body = '', data = ?, updated = ? WHERE id = ?", d.title, JSON.stringify({ ...was, blocked: true, why: d.data.why }), Date.now(), item); else if (was.blocked) run('UPDATE items SET data = ? WHERE id = ?', JSON.stringify({ ...was, why: d.data.why }), item); index(item); return { read: false, why: why(d.data.why, site(i.url!)) }; }
    delete was.help; delete was.more;
    const old = all<Media>("SELECT * FROM media WHERE item = ? AND part NOT IN ('card', 'text')", item), had = new Set(old.map((m) => m.origin)), keep = own('title') || named || (gentle && !poor && !i.title.toLowerCase().startsWith(d.title.toLowerCase())), title = keep ? i.title : d.title || i.title, body = !post && (own('body') || (gentle && d.body.length < i.body.length)) ? i.body : d.body || i.body;
    run("UPDATE items SET kind = ?, title = ?, body = ?, author = ?, state = 'ready', updated = ? WHERE id = ?", ['book', 'person'].includes(i.kind) ? i.kind : d.kind, title, body, named ? i.author || d.author : d.author || i.author, Date.now(), item);
    const cat = categoryOf(user, i.category);
    if (post) {
      /* Pictures you left out stay out, unless their part of the thread is new. Older entries do not say what was left out, so what is missing stays missing there, but a quoted post without any picture is filled. */
      const known = new Set((was.posts ?? []).map((p: any) => p.id)), bare = new Set((was.posts ?? []).filter((p: any) => p.quote && !p.quote.media?.length).map((p: any) => p.id)), pick = new Set<number>(); d.shots.forEach((s, k) => { if (had.has(s.poster ?? s.url) || had.has(s.url)) pick.add(k); }); if (was.out) d.shots.forEach((_, k) => pick.add(k));
      for (const p of d.data.posts) if (bare.has(p.id)) for (const k of p.quote?.shots ?? []) pick.add(k);
      for (const p of d.data.posts) if (!known.has(p.id)) for (const k of [...(p.shots ?? []), ...(p.quote?.shots ?? [])]) pick.add(k);
      attach(item, d, [...pick], !!cat?.rules.videos); const data = json<any>(find().data, {}), ids = new Set(data.posts.map((p: any) => p.id)); data.posts = [...data.posts, ...(was.posts ?? []).filter((p: any) => !ids.has(p.id))].sort((a: any, b: any) => a.at - b.at);
      const c: any[] = data.comments ?? [], have = new Set(c.map((x) => x.id)); for (const x of was.comments ?? []) { if (have.has(x.id)) continue; let k = x.reply ? c.findIndex((y) => y.id === x.reply) : -1; if (k < 0) c.push(x); else { while (c[k + 1]?.reply === x.reply) k++; c.splice(k + 1, 0, x); } } data.comments = c; if (was.many) { data.many = was.many; data.comments = ranked(c); if (!gentle) addJob(user, 'said', item); }
      const rich = new Map(parts(was).filter((p) => p.card?.read && p.card.media).map((p) => [p.card.url, p.card])); for (const p of parts(data)) if (p.card && rich.has(p.card.url)) p.card = rich.get(p.card.url); if (was.clips) data.clips = { ...was.clips, ...data.clips };
      const told = new Map(voices(was).filter((p) => p.tr).map((p) => [p.text, p.tr])); for (const p of voices(data)) if (!p.tr && told.has(p.text)) p.tr = told.get(p.text); if (was.plain) data.plain = true;
      run('UPDATE items SET data = ? WHERE id = ?', JSON.stringify(data), item);
    } else if (old.some((m) => m.hash) || was.out?.length) run('UPDATE items SET data = ? WHERE id = ?', JSON.stringify({ ...was, ...d.data, media: was.media, blocked: undefined, why: undefined }), item);
    else { run("DELETE FROM media WHERE item = ? AND part <> 'text'", item); attach(item, d, picked, !!cat?.rules.videos); }
    /* The link led to a player, not to the page about it. */
    if (/\/EmbeddedPlayer\//i.test(i.url!) && d.url !== i.url && !existing(user, d.dedupe)) run('UPDATE items SET url = ?, source = ?, dedupe = ? WHERE id = ?', d.url, d.source, d.dedupe, item);
    index(item); addJob(user, 'media', item); cardsLater(user, item); tongueLater(user, item); if (title !== i.title && !gentle) settle(user, item); return { read: true };
  });
}
/** What this server could not fetch itself, for a device of yours that may get further. Each is tried three times at most, a day apart. */
export function wanted(user: string) {
  const day = Date.now() - 20 * 3_600_000, open = (h: any) => !h || (h[0] < 3 && h[1] < day);
  const per = new Map<string, number>(), few = (s: string) => { const c = (per.get(s) ?? 0) + 1; per.set(s, c); return c <= 4; };
  const shut = all<Item>("SELECT * FROM items WHERE user = ? AND deleted IS NULL AND url IS NOT NULL AND dedupe IS NOT NULL AND kind <> 'post' AND state = 'ready' AND (json_extract(data, '$.blocked') OR json_extract(data, '$.more')) ORDER BY saved DESC LIMIT 1000", user).filter((i) => open(json<any>(i.data, {}).help)), pages = shut.filter((i) => few(i.source)).slice(0, 12).map((i) => ({ id: i.id, url: i.url! }));
  const pics = all<Media & { data: string }>("SELECT m.*, i.data FROM media m JOIN items i ON i.id = m.item WHERE i.user = ? AND i.deleted IS NULL AND m.kind = 'image' AND m.hash IS NULL AND m.origin LIKE 'http%' AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.item = i.id AND j.kind IN ('media', 'cover', 'fetch') AND j.tries < 2) ORDER BY i.saved DESC LIMIT 200", user).filter((m) => open(json<any>(m.data, {}).seek)).slice(0, 12).map((m) => ({ id: m.id, item: m.item, url: m.origin! }));
  return { pages, pics, waiting: shut.length };
}
/** Notes that a device tried, whatever came of it. */
export function tried(user: string, item: string, k: 'help' | 'seek') { const i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user); if (!i) return; const d = json<any>(i.data, {}); run('UPDATE items SET data = ? WHERE id = ?', JSON.stringify({ ...d, [k]: [(d[k]?.[0] ?? 0) + 1, Date.now()] }), item); }
const OLDER = "FROM items i WHERE user = ? AND deleted IS NULL AND url IS NOT NULL AND dedupe IS NOT NULL AND state = 'ready' AND kind IN ('link', 'post')", learned = (user: string) => run("INSERT OR REPLACE INTO settings (user, key, value) VALUES (?, 'reader', ?)", user, String(READER));
/** How many links were read before Tank learned to read more. Nothing once you have answered. */
export function older(user: string) {
  if (Number(get<{ value: string }>("SELECT value FROM settings WHERE user = ? AND key = 'reader'", user)?.value ?? 0) >= READER) return 0;
  const n = get<{ c: number }>(`SELECT count(*) c ${OLDER}`, user)!.c; if (!n) learned(user); return n;
}
export const leave = (user: string) => { learned(user); };
/** Looks at everything saved from the web once more, slowly and in the background, for what Tank did not know how to read then. */
export function again(user: string) {
  const rows = all<{ id: string; source: string }>(`SELECT id, source ${OLDER} AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.item = i.id AND j.kind = 'again') ORDER BY saved DESC`, user); learned(user); let at = 0; const site = new Map<string, number>();
  /* One every second and a half, and never the same site twice within ten seconds. X answers through a service made for it. */
  tx(() => { for (const r of rows) { at += 1500; const t = Math.max(at, (site.get(r.source) ?? -1e9) + (r.source === 'x.com' ? 2500 : 10_000)); site.set(r.source, t); addJob(user, 'again', r.id, {}, t); } }); return rows.length;
}
export const left = (user: string) => get<{ c: number }>("SELECT count(*) c FROM jobs WHERE user = ? AND kind = 'again' AND tries < 5", user)!.c;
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
type Was = { id: string; category: string | null; kind: string; priority: number; deleted: number | null; surfaced: number; currents: string[] };
const changes = new Map<string, { user: string; at: number; rows: Was[] }>();
/** The same change for many entries at once: all of them or none. How they were before is kept for a few minutes, so it can be undone. */
export function updateMany(user: string, ids: string[], p: { category?: string | null; add?: string[]; drop?: string[]; priority?: number; deleted?: boolean; raise?: boolean }) {
  const rows: Was[] = [], only: Patch = { ...(p.category !== undefined && { category: p.category }), ...(p.priority !== undefined && { priority: p.priority }), ...(p.deleted !== undefined && { deleted: p.deleted }) };
  tx(() => {
    for (const item of new Set(ids)) {
      const i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user); if (!i) continue; const currents = all<{ current: string }>('SELECT current FROM item_currents WHERE item = ?', item).map((r) => r.current);
      rows.push({ id: item, category: i.category, kind: i.kind, priority: i.priority, deleted: i.deleted, surfaced: i.surfaced, currents }); if (p.raise) raise(i);
      const next = [...new Set([...currents, ...(p.add ?? [])])].filter((c) => !p.drop?.includes(c)); if (Object.keys(only).length || p.add?.length || p.drop?.length) update(user, item, { ...only, ...((p.add?.length || p.drop?.length) && { currents: next }) });
    }
  });
  const undo = id(); for (const [k, v] of changes) if (v.at < Date.now() - 540_000 || changes.size > 20) changes.delete(k); changes.set(undo, { user, at: Date.now(), rows }); return { count: rows.length, undo };
}
export function undoMany(user: string, undo: string) {
  const c = changes.get(undo); if (!c || c.user !== user || c.at < Date.now() - 540_000) throw new Bad('That was too long ago', 410); changes.delete(undo);
  tx(() => { for (const w of c.rows) { run('UPDATE items SET category = (SELECT id FROM categories WHERE id = ?), kind = ?, priority = ?, deleted = ?, surfaced = ?, updated = ? WHERE id = ? AND user = ?', w.category, w.kind, w.priority, w.deleted, w.surfaced, Date.now(), w.id, user); setCurrents(user, w.id, w.currents); index(w.id); } }); return { count: c.rows.length };
}
export function cards(rows: Item[], every = false) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id), q = ids.map(() => '?').join(','), known = knownTo(rows[0].user);
  const pics = new Map<string, Shown[]>(), cur = new Map<string, string[]>();
  for (const m of all<Shown & { item: string }>(`SELECT id, item, kind, w, h, alt FROM media WHERE item IN (${q}) AND part = '' ORDER BY item, pos`, ...ids)) { const { item, ...x } = m; (pics.get(item) ?? pics.set(item, []).get(item)!).push(x); }
  for (const c of all(`SELECT item, current FROM item_currents WHERE item IN (${q})`, ...ids)) (cur.get(c.item) ?? cur.set(c.item, []).get(c.item)!).push(c.current);
  return rows.map((r) => { const d = json<any>(r.data, {}), f = json<any>(r.fields, {}), m = (pics.get(r.id) ?? []).filter((x) => x.kind === 'image'), p = d.posts?.[0], tr = p?.tr && !d.plain && !known.has(p.tr.from) ? p.tr.text as string : ''; return {
    id: r.id, kind: r.kind, title: tr && r.title === titled(p.text) ? titled(tr) : r.title, author: r.author, url: r.url, text: (tr || (p?.text ?? r.body)).slice(0, 420), source: r.source, category: r.category, currents: cur.get(r.id) ?? [], priority: r.priority, state: r.state, saved: r.saved, ...(r.deleted && { deleted: r.deleted }),
    media: every ? m : m.slice(0, 4), pics: m.length, video: (pics.get(r.id) ?? []).some((x) => x.kind === 'video') || !!d.posts?.some((p: any) => p.video), comments: d.comments?.length ?? 0, posts: d.posts?.length ?? 0, sub: f.author?.v ?? f.known?.v ?? '', year: f.year?.v ?? '', born: f.born?.v ?? '' }; });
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
export function find(user: string, q: string, o: { category?: string; current?: string; pics?: boolean; every?: boolean; ids?: boolean; offset?: number; limit?: number }) {
  const f = phrase(q), a: unknown[] = [user]; let w = 'i.user = ? AND i.deleted IS NULL';
  if (o.category === 'none') w += ' AND i.category IS NULL'; else if (o.category) { w += ' AND i.category = ?'; a.push(o.category); }
  if (o.current) { w += ' AND i.id IN (SELECT item FROM item_currents WHERE current = ?)'; a.push(o.current); }
  if (o.pics) w += " AND EXISTS (SELECT 1 FROM media m WHERE m.item = i.id AND m.kind = 'image' AND m.part = '')";
  if (q.trim() && !f) return { items: [], ids: [], total: 0 };
  const from = f ? 'search s JOIN items i ON i.n = s.rowid' : 'items i'; if (f) { w += ' AND search MATCH ?'; a.push(f); }
  if (o.ids) { const ids = all<{ id: string }>(`SELECT i.id FROM ${from} WHERE ${w}`, ...a).map((r) => r.id); return { ids, items: [], total: ids.length }; }
  return { total: get<{ c: number }>(`SELECT count(*) c FROM ${from} WHERE ${w}`, ...a)!.c, ...(o.every && { pictures: get<{ c: number }>(`SELECT count(*) c FROM media m WHERE m.kind = 'image' AND m.part = '' AND m.item IN (SELECT i.id FROM ${from} WHERE ${w})`, ...a)!.c }), items: cards(all<Item>(`SELECT i.* FROM ${from} WHERE ${w} ORDER BY ${f ? 'bm25(search, 8, 6, 2, 1), ' : ''}i.saved DESC, i.n DESC LIMIT ? OFFSET ?`, ...a, o.limit ?? 60, o.offset ?? 0), o.every) };
}
export function detail(user: string, item: string) {
  const i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user); if (!i) throw new Bad('Not found', 404);
  const media = all('SELECT id, kind, w, h, mime, bytes, palette, alt, part, words, origin, hash IS NOT NULL ready FROM media WHERE item = ? AND part <> \'text\' ORDER BY pos', item).map(({ origin, ...m }) => ({ ...m, ready: !!m.ready, ...(isStill({ origin, alt: m.alt }) && { still: true }), palette: json<string[]>(m.palette, []) }));
  const linked = all<Item>('SELECT i.* FROM items i WHERE i.deleted IS NULL AND i.id IN (SELECT b FROM links WHERE a = ? UNION SELECT a FROM links WHERE b = ?) ORDER BY i.saved', item, item);
  const by = i.kind === 'person' && i.title ? all<Item>("SELECT * FROM items WHERE user = ? AND deleted IS NULL AND kind = 'book' AND author LIKE ? ESCAPE '\\' ORDER BY saved DESC LIMIT 40", user, `%${i.title.replace(/[\\%_]/g, '\\$&')}%`) : [];
  const said = i.kind === 'person' && i.title.trim().includes(' ') ? all<Item>("SELECT i.* FROM search s JOIN items i ON i.n = s.rowid WHERE search MATCH ? AND i.user = ? AND i.id <> ? AND i.kind <> 'book' ORDER BY i.saved DESC LIMIT 20", `"${i.title.replace(/"/g, ' ')}"`, user, item) : [];
  const writer = i.author ? get<{ id: string }>("SELECT id FROM items WHERE user = ? AND kind = 'person' AND deleted IS NULL AND title = ? COLLATE NOCASE LIMIT 1", user, i.author)?.id : undefined;
  return { ...cards([i])[0], body: i.body, url: i.url, note: i.note, data: json(i.data, {}), fields: json(i.fields, {}), media, linked: cards(linked), books: cards(by.filter((b) => !linked.some((l) => l.id === b.id))), mentions: cards(said), writer, surfaced: i.surfaced, updated: i.updated, page: !!i.url && !!i.dedupe, lines: i.title || i.kind === 'post' ? [] : [...new Set(String(media.find((m) => m.words)?.words ?? '').split('\n').map((x) => calm(x.trim(), true)).filter((x) => x.length > 2 && x.length < 70))].slice(0, 6), own: i.title, clip: !!i.url && !!i.dedupe && !xId(i.url) && !wordless(i.url), article: get('SELECT words, at FROM articles WHERE item = ?', item) ?? null, keeping: !!get("SELECT 1 FROM jobs WHERE item = ? AND kind = 'article' AND tries < 3", item), reading: get("SELECT 1 FROM jobs WHERE item = ? AND kind = 'words' AND tries < 3", item) ? unread(item).filter((m) => m.words === null).length : null, busy: !!get('SELECT 1 FROM jobs WHERE item = ? AND tries < 2 AND due < ?', item, Date.now() + 60_000), more: !!get("SELECT 1 FROM jobs WHERE item = ? AND kind = 'said' AND tries < 5", item) };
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
