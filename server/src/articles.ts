import { clipText, layOut } from './clip.ts';
import { all, get, json, run, tx } from './db.ts';
import { Bad, drafted, index, type Item } from './items.ts';
import { addJob } from './jobs.ts';
import { addMedia, type Media } from './media.ts';
import type { Text } from './sources/article.ts';
import { handed, readPage, wordless, type Given } from './sources/web.ts';
import { xId } from './sources/x.ts';

/** The text of a page, kept here as Markdown with its pictures. Raise LAID when pages should be laid out anew. */
const LAID = 1, LEAST = 40, PICS = 160;
export const mayHave = (url: string) => !xId(url) && !wordless(url);

/* What was read for the share menu, until it is saved. */
const ready = new Map<string, { at: number; text: Promise<Text | null> }>();
const reads = (html: string | undefined, url: string): Promise<Text | null> => (html ? clipText(html, url).catch(() => null) : Promise.resolve(null));
/** How much there is to read behind a link that is about to be saved. The fuller version counts, whoever brought it. */
export async function ahead(id: string, given?: Given) {
  for (const [k, v] of ready) if (v.at < Date.now() - 6 * 3_600_000) ready.delete(k); while (ready.size > 12) ready.delete(ready.keys().next().value!);
  const d = drafted(id), before = ready.get(id); if (!d && !given) throw new Bad('Not found', 404); if (d && (d.kind !== 'link' || !mayHave(d.url))) return { words: 0, pics: 0 };
  const text = (async () => { const old = await (before?.text ?? reads(d?.raw, d?.url ?? given!.url)); if (!given) return old; const mine = await reads(rawOf(given), given.url); return (mine?.words ?? 0) > (old?.words ?? 0) ? mine : old; })();
  ready.set(id, { at: Date.now(), text }); const t = await text; return { words: t?.words ?? 0, pics: t?.pics.length ?? 0 };
}
const rawOf = (g: Given) => { try { return handed(g).raw; } catch { return undefined; } };
/** Saved with its text: kept in the background, so nobody waits. */
export function keepLater(user: string, item: string, draft?: string, given?: Given) {
  const page = given && rawOf(given); if (page) { const key = `item:${item}`, before = draft ? ready.get(draft)?.text : undefined; ready.set(key, { at: Date.now(), text: (async () => { const old = await before, mine = await reads(page, given.url); return (mine?.words ?? 0) > (old?.words ?? 0) ? mine : old ?? null; })() }); draft = key; }
  addJob(user, 'article', item, { draft });
}
export async function keepText(user: string, item: string, data: { draft?: string }) {
  const i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user); if (!i?.url || i.deleted) return; let t = data.draft ? await ready.get(data.draft)?.text : null;
  if (!t || t.words < LEAST) { const p = await readPage(i.url), again = p.blocked ? null : await reads(p.raw, p.url); if ((again?.words ?? 0) > (t?.words ?? 0)) t = again; if (!t && p.why && p.why !== 'refused' && p.why !== 'check') throw new Error('The page could not be read'); }
  if (data.draft) ready.delete(data.draft); if (t && t.words >= LEAST) await store(user, item, t);
}
/** The same for something that is already here. Says so when this server gets no further and one of your own devices should try. */
export async function keepNow(user: string, item: string, given?: Given): Promise<{ kept: boolean; why?: string }> {
  const i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user); if (!i) throw new Bad('Not found', 404); if (!i.url || !mayHave(i.url)) throw new Bad('There is no text behind this');
  let t: Text | null; if (given) t = await reads(rawOf(given), given.url); else { const p = await readPage(i.url).catch(() => null); t = p && !p.blocked ? await reads(p.raw, p.url) : null; if (!p || p.blocked) return { kept: false, why: `${i.source} did not let Tank read this page` }; }
  if (!t || t.words < LEAST) return { kept: false, why: 'There is no text on this page that could be kept' }; await store(user, item, t); return { kept: true };
}
const places = (item: string) => Object.fromEntries(all<Media>("SELECT * FROM media WHERE item = ? AND part = 'text'", item).map((m) => [m.origin!, m.id]));
async function store(user: string, item: string, t: Text) {
  const old = all<Media>("SELECT * FROM media WHERE item = ? AND part = 'text'", item), pics = t.pics.slice(0, PICS), want = new Set(pics.map((p) => p.src)), have = new Set(old.map((m) => m.origin));
  if (!get('SELECT 1 FROM items WHERE id = ? AND user = ?', item, user)) return;
  tx(() => { for (const m of old) if (!want.has(m.origin!)) run('DELETE FROM media WHERE id = ?', m.id); pics.forEach((p, k) => { if (!have.has(p.src)) addMedia(item, 2000 + k, 'image', p.src, p.alt.slice(0, 1000), {}, 'text'); }); });
  const html = await layOut(t.md, places(item));
  tx(() => {
    if (!get('SELECT 1 FROM items WHERE id = ?', item)) return; run('INSERT OR REPLACE INTO articles (item, md, html, laid, words, title, author, lang, at) VALUES (?,?,?,?,?,?,?,?,?)', item, t.md, html, LAID, t.words, t.title, t.author, t.lang, Date.now()); run('UPDATE items SET updated = ? WHERE id = ?', Date.now(), item); index(item);
    addJob(user, 'media', item); const gone = old.filter((m) => m.hash && !want.has(m.origin!)); if (gone.length) addJob(user, 'sweep', null, { files: gone.map((m) => ({ hash: m.hash, mime: m.mime })) }, 600_000);
  });
}
type Article = { md: string; html: string; laid: number; words: number; title: string; author: string; lang: string; at: number };
export async function article(user: string, item: string) {
  const a = get<Article>('SELECT a.* FROM articles a JOIN items i ON i.id = a.item WHERE a.item = ? AND i.user = ?', item, user); if (!a) throw new Bad('Not found', 404);
  if (a.laid < LAID) { a.html = await layOut(a.md, places(item)); run('UPDATE articles SET html = ?, laid = ? WHERE item = ?', a.html, LAID, item); }
  return { id: item, html: a.html, md: a.md, words: a.words, author: a.author, lang: a.lang, at: a.at, pics: all<any>("SELECT id, kind, w, h, alt, part, hash IS NOT NULL ready FROM media WHERE item = ? AND part = 'text' ORDER BY pos", item).map((m) => ({ ...m, ready: !!m.ready })) };
}
export function dropText(user: string, item: string) {
  if (!get('SELECT 1 FROM items WHERE id = ? AND user = ?', item, user)) throw new Bad('Not found', 404);
  tx(() => { const pics = all<Media>("SELECT * FROM media WHERE item = ? AND part = 'text' AND hash IS NOT NULL", item); run("DELETE FROM jobs WHERE item = ? AND kind = 'article'", item); run('DELETE FROM articles WHERE item = ?', item); run("DELETE FROM media WHERE item = ? AND part = 'text'", item); run('UPDATE items SET updated = ? WHERE id = ?', Date.now(), item); index(item); if (pics.length) addJob(user, 'sweep', null, { files: pics.map((m) => ({ hash: m.hash, mime: m.mime })) }, 600_000); });
}
