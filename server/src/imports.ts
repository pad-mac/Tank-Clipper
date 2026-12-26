import { addCategory, all, get, id, run, tx } from './db.ts';
import { Bad, dedupeOf, existing, index, insert, readLater } from './items.ts';
import { addJob, work } from './jobs.ts';
import { addMedia, setMedia, type intake } from './media.ts';
import { getJson, Http } from './net.ts';
import { site } from './sources/web.ts';
import { xId } from './sources/x.ts';
import { calm } from './words.ts';

const API = process.env.TANK_RAINDROP || 'https://api.raindrop.io/rest/v1';
export type Folder = { id: string; name: string; count: number; to: 'category' | 'current' };
const ask = <T = any>(token: string, path: string) => getJson<T>(API + path, { headers: { authorization: `Bearer ${token}` }, timeout: 40_000 }).catch((e) => { if (e instanceof Http && (e.status === 401 || e.status === 403)) throw new Bad('Raindrop did not accept that token'); throw e; });
export const token = (user: string) => get<{ value: string }>("SELECT value FROM settings WHERE user = ? AND key = 'secret.raindrop'", user)?.value;

export async function raindropFolders(user: string, t?: string) {
  const tk = t?.trim() || token(user); if (!tk) return null;
  const [root, kids, stats] = await Promise.all([ask(tk, '/collections'), ask(tk, '/collections/childrens'), ask(tk, '/user/stats').catch(() => ({ items: [] }))]);
  if (t) run("INSERT OR REPLACE INTO settings (user, key, value) VALUES (?, 'secret.raindrop', ?)", user, tk);
  const rows = [...(root.items ?? []), ...(kids.items ?? [])], name = new Map(rows.map((c: any) => [c._id, c.title])), loose = stats.items?.find((s: any) => s._id === -1)?.count ?? 0;
  const out = rows.map((c: any) => ({ id: String(c._id), name: c.title as string, inside: c.parent?.$id ? name.get(c.parent.$id) ?? '' : '', count: c.count ?? 0 })).filter((c) => c.count).sort((a, b) => b.count - a.count);
  return loose ? [...out, { id: '-1', name: 'Unsorted', inside: '', count: loose }] : out;
}
/** Where an imported folder lands. Reuses what already carries that name. */
function target(user: string, f: Folder) {
  const name = f.name.trim().slice(0, 80) || 'Imported';
  if (f.to === 'category') return { category: get<{ id: string }>('SELECT id FROM categories WHERE user = ? AND name = ? COLLATE NOCASE', user, name)?.id ?? addCategory(user, name, 'custom'), current: null };
  let c = get<{ id: string }>('SELECT id FROM currents WHERE user = ? AND name = ? COLLATE NOCASE', user, name)?.id; if (!c) { c = id(); run('INSERT INTO currents (id, user, name, created) VALUES (?,?,?,?)', c, user, name, Date.now()); }
  return { category: null, current: c };
}
const first = (user: string, type: string) => get<{ id: string }>('SELECT id FROM categories WHERE user = ? AND type = ? ORDER BY pos LIMIT 1', user, type)?.id ?? null;
export function startImport(user: string, source: string, folders: Folder[]) {
  if (!folders?.length) throw new Bad('Choose a folder first'); const i = id();
  return tx(() => { const t = folders.map((f) => ({ ...f, ...target(user, f) })); run('INSERT INTO imports (id, user, source, total, state, created) VALUES (?,?,?,?,?,?)', i, user, source, folders.reduce((a, f) => a + (Number(f.count) || 0), 0), 'running', Date.now()); if (source === 'raindrop') addJob(user, 'import', i, { folders: t, at: 0, page: 0 }); return { id: i, folders: t }; });
}
const step = (i: string, done: number, skipped: number) => run('UPDATE imports SET done = done + ?, skipped = skipped + ? WHERE id = ?', done, skipped, i);
export const imports = (user: string) => all('SELECT id, source, total, done, skipped, state, error, created FROM imports WHERE user = ? ORDER BY created DESC LIMIT 5', user);
export const finish = (user: string, i: string, error: string | null = null) => run('UPDATE imports SET state = ?, error = ? WHERE id = ? AND user = ?', error ? 'stopped' : 'done', error, i, user);

type In = { url?: string; title: string; text: string; note: string; at: number; cover?: string; image?: boolean; tags: string[]; key?: string };
/** One imported thing. It keeps its own date and sinks straight to where it belongs. */
export function place(user: string, r: In, to: { category: string | null; current: string | null }, file?: Awaited<ReturnType<typeof intake>>, video = false) {
  return tx(() => {
    const key = r.key ?? (r.url ? dedupeOf(r.url) : null), old = key ? existing(user, key) : undefined, join = (i: string) => to.current && run('INSERT OR IGNORE INTO item_currents (item, current) VALUES (?,?)', i, to.current);
    if (old) { join(old.id); if (to.category && !old.category) run('UPDATE items SET category = ? WHERE id = ?', to.category, old.id); return { id: old.id, fresh: false }; }
    const x = r.url && xId(r.url), at = Math.min(Date.now(), r.at || Date.now()), pic = r.image || !!file;
    const i = insert(user, { kind: pic ? 'image' : 'link', title: calm(r.title), mine: '?', body: r.text, note: [r.note, r.tags.length ? r.tags.map((t) => '#' + t).join(' ') : ''].filter(Boolean).join('\n'), url: r.url ?? null, source: r.url ? site(r.url) : 'Import', dedupe: key, category: to.category ?? (x ? first(user, 'posts') : pic ? first(user, 'images') : null), priority: 1, saved: at, surfaced: at });
    join(i); if (file) setMedia(addMedia(i, 0, video ? 'video' : 'image', null, r.title), file); else if (r.cover && !x) addMedia(i, 0, 'image', r.cover, r.title); index(i); readLater(user, i); return { id: i, fresh: true, x: !!x };
  });
}
let slot = 0;
work('import', async ({ user, item: i, data }) => {
  const im = get('SELECT * FROM imports WHERE id = ?', i), t = token(user), f = data.folders[data.at]; if (!im || im.state !== 'running') return; if (!f || !t) return void finish(user, i, t ? null : 'The Raindrop token is gone');
  let d: any; try { d = await ask(t, `/raindrops/${encodeURIComponent(f.id)}?perpage=50&page=${data.page}&sort=-created`); } catch (e) { if (e instanceof Bad) return void finish(user, i, e.message); throw e; }
  const rows = d.items ?? []; let fresh = 0;
  for (const r of rows) {
    if (!r.link) continue; const pic = r.type === 'image';
    const got = place(user, { url: r.link, title: r.title ?? '', text: r.excerpt ?? '', note: r.note ?? '', at: Date.parse(r.created) || 0, cover: (pic ? r.link : '') || r.cover || r.media?.[0]?.link, image: pic, tags: r.tags ?? [] }, f);
    if (!got.fresh) continue; fresh++;
    /* Whole threads come in one after another, so nobody is flooded with requests. */
    if (got.x) { slot = Math.max(Date.now(), slot) + 2500; addJob(user, 'xfill', got.id, {}, slot - Date.now()); } else if (get('SELECT 1 FROM media WHERE item = ?', got.id)) addJob(user, 'cover', got.id);
  }
  step(i, rows.length, rows.length - fresh);
  const more = rows.length === 50; if (!more && !data.folders[data.at + 1]) return void finish(user, i);
  addJob(user, 'import', i, more ? { ...data, page: data.page + 1 } : { ...data, at: data.at + 1, page: 0 }, 600);
});
export const stepped = step;
