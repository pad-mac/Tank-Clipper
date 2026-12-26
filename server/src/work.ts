import { all, get, json, run, tx } from './db.ts';
import { attach, draft, dedupeOf, existing, fill, index, raise, settle, type Item } from './items.ts';
import { addJob, work } from './jobs.ts';
import { addMedia, download, type Media } from './media.ts';
import { findBook, findPerson } from './sources/facts.ts';
import { categoryOf } from './items.ts';

const item = (i: string) => get<Item>('SELECT * FROM items WHERE id = ?', i);
async function pictures({ item: i, tries }: { item: string; tries: number }) {
  const left = all<Media>('SELECT * FROM media WHERE item = ? AND hash IS NULL AND origin IS NOT NULL ORDER BY pos', i), bad: unknown[] = [];
  for (const m of left) { const twin = get<Media>('SELECT * FROM media WHERE origin = ? AND hash IS NOT NULL LIMIT 1', m.origin); if (twin) run('UPDATE media SET hash = ?, mime = ?, w = ?, h = ?, bytes = ?, palette = ? WHERE id = ?', twin.hash, twin.mime, twin.w, twin.h, twin.bytes, twin.palette, m.id); else await download(m).catch((e) => bad.push(e)); }
  if (bad.length && tries < 4) throw bad[0];
}
async function fetchInto(user: string, i: string, data: any, tries: number) {
  const it = item(i); if (!it || !it.url || it.deleted) return;
  try {
    const d = await draft(it.url), old = existing(user, d.dedupe), cat = categoryOf(user, it.category);
    /* The link turned out to be something you already have. */
    if (old && old.id !== i) { raise(old, all<{ current: string }>('SELECT current FROM item_currents WHERE item = ?', i).map((c) => c.current)); run('DELETE FROM search WHERE rowid = ?', it.n); run('DELETE FROM items WHERE id = ?', i); return; }
    tx(() => {
      const kind = ['book', 'person'].includes(it.kind) ? it.kind : d.kind;
      run('UPDATE items SET kind = ?, title = CASE WHEN ? THEN title ELSE ? END, author = ?, body = CASE WHEN ? THEN body ELSE ? END, url = ?, source = ?, dedupe = ?, data = ?, state = ? WHERE id = ?', cat?.type === 'books' && d.kind !== 'post' ? 'book' : cat?.type === 'persons' && d.kind !== 'post' ? 'person' : kind, data.keep && it.title ? 1 : 0, d.title, d.author, data.keep && d.kind !== 'post' && it.body ? 1 : 0, d.body, d.url, d.source, d.dedupe, JSON.stringify(d.data), 'ready', i);
      run('DELETE FROM media WHERE item = ?', i); attach(i, d, data.images, !!cat?.rules.videos); index(i); addJob(user, data.keep ? 'cover' : 'media', i); if (!data.keep) settle(user, i, data.split);
    });
  } catch (e) { if (tries >= 4) run("UPDATE items SET state = 'ready' WHERE id = ?", i); throw e; }
}
work('media', pictures); work('cover', pictures);
work('fetch', ({ user, item: i, data, tries }) => fetchInto(user, i, data, tries));
work('xfill', ({ user, item: i, data, tries }) => fetchInto(user, i, { ...data, keep: true }, tries));
work('book', async ({ user, item: i }) => {
  const it = item(i); if (!it?.title) return; const f = json<any>(it.fields, {}), b = await findBook(it.title, f.author?.src === 'You' ? f.author.v : it.author); if (!b) return;
  fill(i, 'Open Library', { author: b.author, year: b.year }); const now = json<any>(item(i)!.fields, {});
  run('UPDATE items SET author = ?, updated = ? WHERE id = ?', now.author?.v ?? '', Date.now(), i);
  if (b.cover && !get('SELECT 1 FROM media WHERE item = ?', i)) { addMedia(i, 0, 'image', b.cover, `Cover of ${it.title}`); addJob(user, 'media', i); } index(i);
});
work('person', async ({ user, item: i }) => {
  const it = item(i); if (!it?.title) return; const p = await findPerson(it.title); if (!p) return;
  fill(i, 'Wikipedia', { known: p.known, born: p.born, birthplace: p.birthplace, died: p.died, works: p.works });
  if (!it.body) run('UPDATE items SET body = ? WHERE id = ?', p.about, i); if (!it.url) { const key = dedupeOf(p.url); if (!existing(user, key)) run('UPDATE items SET url = ?, source = ?, dedupe = ? WHERE id = ?', p.url, 'wikipedia.org', key, i); }
  if (p.portrait && !get('SELECT 1 FROM media WHERE item = ?', i)) { addMedia(i, 0, 'image', p.portrait, `Portrait of ${it.title}`); addJob(user, 'media', i); } run('UPDATE items SET updated = ? WHERE id = ?', Date.now(), i); index(i);
});
