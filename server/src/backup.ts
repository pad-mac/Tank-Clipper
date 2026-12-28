import Database from 'better-sqlite3';
import { createHash, randomBytes } from 'node:crypto';
import { copyFileSync, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import yauzl from 'yauzl';
import yazl from 'yazl';
import { DATA, dirs, PRIORITIES, VERSION } from './config.ts';
import { db, json, migrate, reopen, SCHEMA } from './db.ts';
import { ownFont } from './fonts.ts';
import { Bad } from './items.ts';
import { startJobs, stopJobs } from './jobs.ts';
import { filePath } from './media.ts';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const README = `TANK EXPORT

Everything you saved, in one file. Keep it anywhere.

tank.sqlite              The full database. Opens with any SQLite program.
media/                   Every original picture and video, unchanged.
readable/items.jsonl     One saved thing per line, with text, comments, fields, notes and dates.
readable/articles/        The text of every page you kept, as Markdown with its pictures.
                         Copy it into Obsidian or any other notes app, together with media/.
readable/bookmarks.html  All links, in the format every browser and bookmark app can import.
readable/categories.json, currents.json
fonts/                   Your own title font, if you added one.
manifest.json            Counts, and which files belong to this export.

To bring it back: Settings, Export and restore, Restore. It works on a new server too.
Your password, passkeys, signed-in devices and access tokens are left out on purpose.
`;
/** A complete, consistent copy, streamed: nothing has to fit on the disk twice except the small database. */
export async function makeExport(user: string, withMedia = true) {
  const stamp = new Date().toISOString().slice(0, 10), tmp = join(dirs.tmp, `export-${randomBytes(6).toString('hex')}`), snap = tmp + '.sqlite', lines = tmp + '.jsonl';
  const clean = () => { for (const f of [snap, snap + '-wal', snap + '-shm', snap + '-journal', lines]) rmSync(f, { force: true }); };
  try {
    await db.backup(snap); const s = new Database(snap); let manifest: any; const files: { hash: string; mime: string; bytes: number }[] = [], missing: string[] = []; let marks: string[] = [];
    try {
      s.pragma('journal_mode = DELETE'); s.pragma('secure_delete = ON');
      s.exec("DELETE FROM sessions; DELETE FROM passkeys; DELETE FROM jobs; DELETE FROM reads; UPDATE users SET pass = NULL; DELETE FROM settings WHERE key LIKE 'secret.%'"); s.exec('VACUUM');
      if (withMedia) for (const m of s.prepare('SELECT DISTINCT hash, mime, bytes FROM media WHERE hash IS NOT NULL').all() as any[]) (existsSync(filePath(m.hash, m.mime)) ? files.push(m) : missing.push(m.hash));
      const cats = s.prepare('SELECT * FROM categories').all() as any[], curs = s.prepare('SELECT * FROM currents').all() as any[], cat = new Map(cats.map((c) => [c.id, c.name])), cur = new Map(curs.map((c) => [c.id, c.name]));
      const of = s.prepare('SELECT current FROM item_currents WHERE item = ?'), pics = s.prepare('SELECT kind, hash, mime, w, h, alt, origin, part, words FROM media WHERE item = ? ORDER BY pos'); let n = 0; marks = [];
      const out = createWriteStream(lines);
      for (const i of s.prepare('SELECT * FROM items ORDER BY saved').iterate() as Iterable<any>) {
        const media = (pics.all(i.id) as any[]).map((m) => ({ kind: m.kind, file: m.hash ? `media/${m.hash.slice(0, 2)}/${filePath(m.hash, m.mime).split('/').pop()}` : null, width: m.w, height: m.h, alt: m.alt, origin: m.origin, ...(m.part && { part: m.part }), ...(m.words && { words: m.words }) })), currents = (of.all(i.id) as any[]).map((c) => cur.get(c.current));
        const line = JSON.stringify({ id: i.id, kind: i.kind, title: i.title, author: i.author, text: i.body, url: i.url, source: i.source, category: i.category ? cat.get(i.category) : null, currents, priority: PRIORITIES[i.priority], fields: json(i.fields, {}), note: i.note, saved: new Date(i.saved).toISOString(), ...(i.deleted && { inTrashSince: new Date(i.deleted).toISOString() }), media, data: json(i.data, {}) }) + '\n';
        if (!out.write(line)) await new Promise<void>((r) => out.once('drain', () => r()));
        if (i.url && !i.deleted) marks.push(`<DT><A HREF="${esc(i.url)}" ADD_DATE="${Math.floor(i.saved / 1000)}" TAGS="${esc([i.category ? cat.get(i.category) : '', ...currents].filter(Boolean).join(','))}">${esc(i.title || i.author || i.url)}</A>${i.note ? `\n<DD>${esc(i.note)}` : ''}`); n++;
      }
      await new Promise<void>((r, x) => { out.on('error', x); out.end(() => r()); });
      manifest = { app: 'Tank', version: VERSION, schema: SCHEMA, made: new Date().toISOString(), items: n, categories: cats.length, currents: curs.length, media: files.length, withMedia, missing };
      const zip = new yazl.ZipFile(), o = { compress: false }, text = (t: string, name: string) => zip.addBuffer(Buffer.from(t), name, o);
      text(README, 'README.txt'); text(JSON.stringify(manifest, null, 2), 'manifest.json'); zip.addFile(snap, 'tank.sqlite', o); zip.addFile(lines, 'readable/items.jsonl', o);
      text(JSON.stringify(cats.map((c) => ({ ...c, fields: json(c.fields, []), rules: json(c.rules, {}) })), null, 2), 'readable/categories.json'); text(JSON.stringify(curs, null, 2), 'readable/currents.json');
      text(`<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Tank</TITLE>\n<H1>Tank</H1>\n<DL><p>\n${marks.join('\n')}\n</DL><p>\n`, 'readable/bookmarks.html');
      const names = new Set<string>(), quoted = (s: string) => JSON.stringify(s.replace(/\s+/g, ' ').trim()), held = s.prepare("SELECT origin, hash, mime FROM media WHERE item = ? AND part = 'text' AND hash IS NOT NULL");
      for (const a of s.prepare('SELECT a.md, a.title head, a.author by, a.at, i.id, i.title, i.author, i.url, i.source, i.saved, i.category FROM articles a JOIN items i ON i.id = a.item WHERE i.deleted IS NULL').iterate() as Iterable<any>) {
        const base = (a.title || a.head || a.source || 'Text').replace(/[\\/:*?"<>|#^[\]\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Text'; let name = base; for (let k = 2; names.has(name.toLowerCase()); k++) name = `${base} ${k}`; names.add(name.toLowerCase());
        const files = new Map(withMedia ? (held.all(a.id) as any[]).map((m) => [m.origin, `../../media/${m.hash.slice(0, 2)}/${filePath(m.hash, m.mime).split('/').pop()}`]) : []), md = a.md.replace(/(!\[(?:[^\]\\]|\\.)*\]\(|<img[^>]+src=")([^)\s"]+)/g, (x: string, pre: string, src: string) => { const f = files.get(src.replace(/&amp;/g, '&')); return f ? pre + f : x; });
        const flows = (of.all(a.id) as any[]).map((c) => cur.get(c.current)).filter(Boolean) as string[], place = a.category ? cat.get(a.category) : ''; text(`---\ntitle: ${quoted(a.title || a.head)}\nsource: ${quoted(a.url ?? '')}\nauthor: ${quoted(a.author || a.by)}\nsaved: ${new Date(a.saved).toISOString().slice(0, 10)}\n${place ? `category: ${quoted(place)}\n` : ''}${flows.length ? `currents:\n${flows.map((c) => `  - ${quoted(c)}`).join('\n')}\n` : ''}---\n\n${md}\n`, `readable/articles/${name}.md`);
      }
      const font = ownFont(user); if (font) zip.addBuffer(font, 'fonts/title.ttf', o);
      for (const m of files) { const p = filePath(m.hash, m.mime); zip.addFile(p, `media/${m.hash.slice(0, 2)}/${p.split('/').pop()}`, o); }
      const size = await new Promise<number>((r) => (zip.end as any)(undefined, (n: number) => r(n)));
      zip.outputStream.once('close', clean); (zip as any).on('error', (e: Error) => { (zip.outputStream as any).destroy(e); clean(); }); setTimeout(clean, 6 * 3_600_000).unref();
      return { name: `tank-${stamp}${withMedia ? '' : '-no-media'}.zip`, size: size > 0 ? size : undefined, stream: zip.outputStream as NodeJS.ReadableStream, manifest };
    } finally { s.close(); }
  } catch (e) { clean(); throw e; }
}

const openZip = (f: string) => new Promise<yauzl.ZipFile>((r, x) => yauzl.open(f, { lazyEntries: true, autoClose: false }, (e, z) => (e || !z ? x(new Bad('That file is not a Tank export')) : r(z))));
async function each(z: yauzl.ZipFile, f: (e: yauzl.Entry, read: () => Promise<NodeJS.ReadableStream>) => Promise<void>) {
  await new Promise<void>((done, x) => { z.on('error', x); z.on('end', () => done()); z.on('entry', (e: yauzl.Entry) => { f(e, () => new Promise((r, no) => z.openReadStream(e, (er, s) => (er || !s ? no(er) : r(s))))).then(() => z.readEntry(), x); }); z.readEntry(); });
}
const MEDIA = /^media\/[0-9a-f]{2}\/([0-9a-f]{64})\.[a-z0-9]{2,4}$/;
/** Replace everything here with an export. What was here stays next to it as before-restore.sqlite. */
export async function restore(file: string, keep: { user?: string } = {}) {
  const work = join(dirs.tmp, `restore-${randomBytes(6).toString('hex')}`); mkdirSync(work, { recursive: true }); const next = join(work, 'tank.sqlite'), font = join(work, 'title.ttf'); let media = 0;
  try {
    const z = await openZip(file);
    try {
      await each(z, async (e, read) => {
        const m = e.fileName.match(MEDIA);
        if (e.fileName === 'tank.sqlite') await pipeline(await read(), createWriteStream(next));
        else if (e.fileName === 'fonts/title.ttf' && e.uncompressedSize < 40_000_000) await pipeline(await read(), createWriteStream(font));
        else if (m) {
          const to = join(dirs.media, ...e.fileName.split('/').slice(1)); if (existsSync(to) && statSync(to).size === e.uncompressedSize) { media++; return; }
          const t = join(work, m[1]), sum = createHash('sha256'); await pipeline(await read(), new Transform({ transform(c, _x, cb) { sum.update(c); cb(null, c); } }), createWriteStream(t));
          if (sum.digest('hex') !== m[1]) throw new Bad('A picture in this export is damaged. Nothing was changed.'); mkdirSync(dirname(to), { recursive: true }); renameSync(t, to); media++;
        }
      });
    } finally { z.close(); }
    if (!existsSync(next)) throw new Bad('That file is not a Tank export');
    let n: Database.Database; try { n = new Database(next); if (n.pragma('integrity_check', { simple: true }) !== 'ok') throw 0; } catch { throw new Bad('The database in this export is damaged. Nothing was changed.'); }
    let items = 0;
    try {
      n.pragma('foreign_keys = OFF'); try { migrate(n); } catch (e: any) { throw new Bad(e.message); }
      const u = (n.prepare('SELECT id FROM users LIMIT 1').get() as any)?.id; if (!u) throw new Bad('That file is not a Tank export');
      items = (n.prepare('SELECT count(*) c FROM items').get() as any).c;
      /* You stay signed in, with the password you use on this server. */
      const me = keep.user ?? (db.prepare('SELECT id FROM users LIMIT 1').get() as any)?.id;
      if (me) {
        const here = db.prepare('SELECT pass FROM users WHERE id = ?').get(me) as any; n.prepare('UPDATE users SET pass = ? WHERE id = ?').run(here?.pass ?? null, u);
        for (const s of db.prepare('SELECT * FROM sessions WHERE user = ?').all(me) as any[]) n.prepare('INSERT OR REPLACE INTO sessions (token, user, label, created, seen) VALUES (?,?,?,?,?)').run(s.token, u, s.label, s.created, s.seen);
        for (const k of db.prepare('SELECT * FROM passkeys WHERE user = ?').all(me) as any[]) n.prepare('INSERT OR REPLACE INTO passkeys (id, user, key, counter, label, created) VALUES (?,?,?,?,?,?)').run(k.id, u, k.key, k.counter, k.label, k.created);
        for (const s of db.prepare("SELECT * FROM settings WHERE user = ? AND key LIKE 'secret.%'").all(me) as any[]) n.prepare('INSERT OR REPLACE INTO settings (user, key, value) VALUES (?,?,?)').run(u, s.key, s.value);
      }
      n.pragma('journal_mode = DELETE'); if (existsSync(font)) copyFileSync(font, join(dirs.fonts, `${u}.ttf`));
    } finally { n.close(); }
    const live = join(DATA, 'tank.sqlite'), old = join(DATA, 'before-restore.sqlite');
    await stopJobs();
    try { reopen(() => { for (const x of ['-wal', '-shm']) rmSync(live + x, { force: true }); renameSync(live, old); try { renameSync(next, live); } catch (e) { renameSync(old, live); throw e; } }); } finally { startJobs(); }
    return { items, media };
  } finally { rmSync(work, { recursive: true, force: true }); }
}
