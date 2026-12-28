import { all, get, json, run, tx } from './db.ts';
import { keepText } from './articles.ts';
import { askMore, attach, cardsLater, draft, dedupeOf, existing, fill, fillCards, index, knownTo, moreSaid, raise, readLater, reread, settle, spokenIn, tongueLater, unread, type Item } from './items.ts';
import { addJob, work } from './jobs.ts';
import { addMedia, download, filePath, sweep, type Media } from './media.ts';
import { headline, readWords } from './ocr.ts';
import { translate } from './tongues.ts';
import { findBook, findCover, findPerson } from './sources/facts.ts';
import { calm } from './words.ts';
import { categoryOf } from './items.ts';

const item = (i: string) => get<Item>('SELECT * FROM items WHERE id = ?', i);
async function pictures({ user, item: i, tries }: { user: string; item: string; tries: number }) {
  /* More can arrive while these are on their way: comments, or the pictures of a text. So it looks again until nothing new is left. */
  const bad: unknown[] = [], seen = new Set<string>(), next = () => all<Media>('SELECT * FROM media WHERE item = ? AND hash IS NULL AND origin IS NOT NULL ORDER BY pos', i).find((m) => !seen.has(m.id));
  for (let m = next(); m; m = next()) {
    seen.add(m.id); const twin = get<Media>('SELECT * FROM media WHERE origin = ? AND hash IS NOT NULL LIMIT 1', m.origin); if (twin) { run('UPDATE media SET hash = ?, mime = ?, w = ?, h = ?, bytes = ?, palette = ? WHERE id = ?', twin.hash, twin.mime, twin.w, twin.h, twin.bytes, twin.palette, m.id); continue; }
    /* A site that hands out many pictures may ask for a slower pace. */
    await download(m).catch(async (e) => { bad.push(e); if (/answered 429/.test(String(e?.message)) && bad.length < 20) await new Promise((r) => setTimeout(r, 2000)); });
  }
  readLater(user, i); if (bad.length && tries < 4) throw bad[0];
}
async function fetchInto(user: string, i: string, data: any, tries: number) {
  const it = item(i); if (!it || !it.url || it.deleted) return;
  try {
    const d = await draft(user, it.url), old = existing(user, d.dedupe), cat = categoryOf(user, it.category);
    /* The link turned out to be something you already have. */
    if (old && old.id !== i) { raise(old, all<{ current: string }>('SELECT current FROM item_currents WHERE item = ?', i).map((c) => c.current)); run("UPDATE jobs SET item = ? WHERE item = ? AND kind = 'article'", old.id, i); run('DELETE FROM search WHERE rowid = ?', it.n); run('DELETE FROM items WHERE id = ?', i); return; }
    tx(() => {
      const kind = ['book', 'person'].includes(it.kind) ? it.kind : d.kind;
      run('UPDATE items SET kind = ?, title = CASE WHEN ? THEN title ELSE ? END, author = ?, body = CASE WHEN ? THEN body ELSE ? END, url = ?, source = ?, dedupe = ?, data = ?, state = ? WHERE id = ?', cat?.type === 'books' && d.kind !== 'post' ? 'book' : cat?.type === 'persons' && d.kind !== 'post' ? 'person' : kind, data.keep && it.title ? 1 : 0, d.title, d.author, data.keep && d.kind !== 'post' && it.body ? 1 : 0, d.body, d.url, d.source, d.dedupe, JSON.stringify({ ...d.data, ...(data.plain && d.kind === 'post' && { plain: true }) }), 'ready', i); if (data.plain && d.kind === 'post') d.data.plain = true;
      run("DELETE FROM media WHERE item = ? AND part <> 'text'", i); attach(i, d, data.images, !!cat?.rules.videos); index(i); addJob(user, data.keep ? 'cover' : 'media', i); cardsLater(user, i); tongueLater(user, i); if (data.many) askMore(user, i, data.many); if (!data.keep) settle(user, i, data.split);
    });
  } catch (e) { if (tries >= 4) run("UPDATE items SET state = 'ready', data = json_set(data, '$.blocked', json('true')) WHERE id = ?", i); throw e; }
}
work('media', pictures); work('cover', pictures);
work('fetch', ({ user, item: i, data, tries }) => fetchInto(user, i, data, tries));
work('xfill', ({ user, item: i, data, tries }) => fetchInto(user, i, { ...data, keep: true }, tries));
work('said', ({ user, item: i }) => moreSaid(user, i));
work('cards', ({ user, item: i }) => fillCards(user, i));
work('tongue', ({ user, item: i }) => translate(user, i, false));
work('tonguelate', ({ user, item: i }) => translate(user, i, true));
work('article', ({ user, item: i, data }) => keepText(user, i, data));
work('sweep', async ({ data }) => sweep(data.files));
/* Nobody waits for this one, so a page that does not answer is simply left as it is. */
work('again', async ({ user, item: i }) => { await reread(user, i, undefined, true).catch(() => {}); });
work('book', async ({ user, item: i }) => {
  const it = item(i); if (!it?.title) return; const f = json<any>(it.fields, {}), b = await findBook(it.title, f.author?.src === 'You' ? f.author.v : it.author); if (!b) return;
  fill(i, 'Open Library', { author: b.author, year: b.year }); const now = json<any>(item(i)!.fields, {});
  run('UPDATE items SET author = ?, updated = ? WHERE id = ?', now.author?.v ?? '', Date.now(), i);
  if (b.cover && !get("SELECT 1 FROM media WHERE item = ? AND part <> 'text'", i)) { addMedia(i, 0, 'image', b.cover, `Cover of ${it.title}`); addJob(user, 'media', i); } index(i);
});
work('person', async ({ user, item: i }) => {
  const it = item(i); if (!it?.title) return; const p = await findPerson(it.title); if (!p) return;
  fill(i, 'Wikipedia', { known: p.known, born: p.born, birthplace: p.birthplace, died: p.died, works: p.works });
  if (!it.body) run('UPDATE items SET body = ? WHERE id = ?', p.about, i); if (!it.url) { const key = dedupeOf(p.url); if (!existing(user, key)) run('UPDATE items SET url = ?, source = ?, dedupe = ? WHERE id = ?', p.url, 'wikipedia.org', key, i); }
  if (p.portrait && !get("SELECT 1 FROM media WHERE item = ? AND part <> 'text'", i)) { addMedia(i, 0, 'image', p.portrait, `Portrait of ${it.title}`); addJob(user, 'media', i); } run('UPDATE items SET updated = ? WHERE id = ?', Date.now(), i); index(i);
});
/** Words printed in the pictures: searchable, and a title where there is none yet. */
work('ocr', async ({ user, item: i, tries }) => {
  const it = item(i), cat = it && categoryOf(user, it.category); if (!it || it.deleted || !cat?.rules.ocr) return;
  const left = all<Media>("SELECT * FROM media WHERE item = ? AND kind = 'image' AND part = '' AND hash IS NOT NULL AND words IS NULL ORDER BY pos", i);
  for (const m of left) {
    const rows = await readWords(filePath(m.hash!, m.mime!)).catch((e) => { if (tries < 2) throw e; return []; }); if (!item(i)) return;
    if (m === left[0] && !item(i)!.title && it.kind !== 'post' && it.kind !== 'person') await name(user, i, cat.rules.lookup !== false, rows, tries);
    run('UPDATE media SET words = ? WHERE id = ?', rows.filter((r) => r.sure >= 70).map((r) => r.text).join('\n').slice(0, 6000), m.id); index(i);
  }
  run('UPDATE items SET updated = ? WHERE id = ?', Date.now(), i);
});
/** You asked for the words in every picture of an entry, line by line. */
work('words', async ({ user, item: i, tries }) => {
  const it = item(i); if (!it || it.deleted) return; const d = json<any>(it.data, {}), langs = [spokenIn(d), ...knownTo(user)];
  for (const m of unread(i).filter((x) => x.words === null)) {
    let row: Media | undefined = m; if (!m.hash) { await download(m).catch(() => {}); row = get<Media>('SELECT * FROM media WHERE id = ?', m.id); }
    const rows = row?.hash ? await readWords(filePath(row.hash, row.mime!), langs, true).catch((e) => { if (tries < 1) throw e; return []; }) : []; if (!item(i)) return;
    run('UPDATE media SET words = ? WHERE id = ?', rows.map((r) => r.text).join('\n').slice(0, 20_000), m.id); run('UPDATE items SET updated = ? WHERE id = ?', Date.now(), i); index(i);
  }
});
const title = (i: string, t: string) => run("UPDATE items SET title = ? WHERE id = ? AND title = ''", t.slice(0, 200), i).changes > 0;
async function name(user: string, i: string, look: boolean, rows: Awaited<ReturnType<typeof readWords>>, tries: number) {
  const head = calm(headline(rows, 90), true), many = head.split(' ').length > 1; if (item(i)!.kind !== 'book') { if (many || head.length > 4) title(i, head); return; }
  /* The largest words on a book are as often the author as the title, so ask who wrote what. */
  const { book, writers } = look ? await findCover(rows, head).catch((e) => { if (tries < 3) throw e; return { book: null, writers: [] }; }) : { book: null, writers: [] as string[] };
  if (book) { if (!title(i, book.title)) return; fill(i, 'Open Library', { author: book.author, year: book.year }); }
  else {
    const by = writers.filter((w) => /^\p{Lu}/u.test(w) && w.split(' ').length < 5).slice(0, 2), low = (s: string) => s.toLowerCase().match(/\p{L}+/gu) ?? [], names = new Set(by.flatMap(low));
    if (by.length) fill(i, 'Cover', { author: by.join(' and ') });
    if (many && !low(head).every((w) => names.has(w)) && title(i, head)) settle(user, i);
  }
  run('UPDATE items SET author = ? WHERE id = ?', json<any>(item(i)!.fields, {}).author?.v ?? '', i);
}
