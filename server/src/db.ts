import Database from 'better-sqlite3';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { DATA, makeDirs } from './config.ts';
import { calm } from './words.ts';
import { hollow, isCheck, nameFrom } from './sources/web.ts';

export const id = () => randomBytes(9).toString('base64url').replace(/[-_]/g, 'x');

export type Field = { key: string; name: string; type: 'text' | 'person' | 'number' | 'date' | 'choice' | 'link'; options?: string[] };
export type Rules = { layout: 'covers' | 'images' | 'list' | 'mixed' | 'stream'; split?: boolean; ocr?: boolean; lookup?: boolean; videos?: boolean; offline?: boolean };
export type CategoryType = 'books' | 'persons' | 'images' | 'posts' | 'objects' | 'places' | 'custom';

const STEPS: (string | ((d: Database.Database) => void))[] = [`
CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, pass TEXT, created INTEGER NOT NULL);
CREATE TABLE sessions (token TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, label TEXT, created INTEGER NOT NULL, seen INTEGER NOT NULL);
CREATE TABLE passkeys (id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, key BLOB NOT NULL, counter INTEGER NOT NULL, label TEXT, created INTEGER NOT NULL);
CREATE TABLE settings (user TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (user, key));
CREATE TABLE categories (id TEXT PRIMARY KEY, user TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, fields TEXT NOT NULL, rules TEXT NOT NULL, pos INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE UNIQUE INDEX categories_name ON categories(user, name COLLATE NOCASE);
CREATE TABLE currents (id TEXT PRIMARY KEY, user TEXT NOT NULL, name TEXT NOT NULL, offline INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE UNIQUE INDEX currents_name ON currents(user, name COLLATE NOCASE);
CREATE TABLE items (
  n INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, user TEXT NOT NULL,
  kind TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', author TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '',
  url TEXT, source TEXT NOT NULL DEFAULT '', dedupe TEXT,
  category TEXT REFERENCES categories(id) ON DELETE SET NULL, priority INTEGER NOT NULL DEFAULT 1,
  data TEXT NOT NULL DEFAULT '{}', fields TEXT NOT NULL DEFAULT '{}', note TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'ready',
  saved INTEGER NOT NULL, surfaced INTEGER NOT NULL, updated INTEGER NOT NULL, deleted INTEGER
);
CREATE INDEX items_saved ON items(user, saved DESC);
CREATE INDEX items_surfaced ON items(user, surfaced DESC);
CREATE INDEX items_category ON items(category);
CREATE UNIQUE INDEX items_dedupe ON items(user, dedupe) WHERE dedupe IS NOT NULL;
CREATE TABLE item_currents (item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE, current TEXT NOT NULL REFERENCES currents(id) ON DELETE CASCADE, PRIMARY KEY (item, current));
CREATE INDEX item_currents_current ON item_currents(current);
CREATE TABLE media (
  id TEXT PRIMARY KEY, item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE, pos INTEGER NOT NULL,
  kind TEXT NOT NULL, hash TEXT, mime TEXT, w INTEGER, h INTEGER, bytes INTEGER, palette TEXT, alt TEXT NOT NULL DEFAULT '', origin TEXT
);
CREATE INDEX media_item ON media(item, pos);
CREATE INDEX media_hash ON media(hash);
CREATE TABLE links (a TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE, b TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE, kind TEXT NOT NULL, PRIMARY KEY (a, b, kind));
CREATE INDEX links_b ON links(b);
CREATE TABLE rises (user TEXT NOT NULL, day TEXT NOT NULL, item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE, reason TEXT NOT NULL, depth INTEGER NOT NULL, PRIMARY KEY (user, day));
CREATE TABLE jobs (id INTEGER PRIMARY KEY, user TEXT NOT NULL, kind TEXT NOT NULL, item TEXT, data TEXT NOT NULL DEFAULT '{}', tries INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL, error TEXT);
CREATE INDEX jobs_due ON jobs(due);
CREATE TABLE imports (id TEXT PRIMARY KEY, user TEXT NOT NULL, source TEXT NOT NULL, total INTEGER NOT NULL DEFAULT 0, done INTEGER NOT NULL DEFAULT 0, skipped INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL, error TEXT, created INTEGER NOT NULL);
CREATE VIRTUAL TABLE search USING fts5(title, author, body, extra, tokenize = "unicode61 remove_diacritics 2", prefix = '2 3');
`, (d) => {
  /* media.part: 'comment' for pictures under someone's reply. media.words: what was read in a picture, null until it was looked at.
     items.mine: what you typed yourself, so nothing Tank finds replaces it. '?' means saved before this was noted. */
  d.exec("ALTER TABLE media ADD COLUMN part TEXT NOT NULL DEFAULT ''; ALTER TABLE media ADD COLUMN words TEXT; ALTER TABLE items ADD COLUMN mine TEXT NOT NULL DEFAULT '?'");
  const put = d.prepare('UPDATE items SET title = ? WHERE id = ?'); for (const i of d.prepare("SELECT id, title FROM items WHERE source <> 'You' AND title <> '' AND title = upper(title)").all() as { id: string; title: string }[]) { const t = calm(i.title); if (t !== i.title) put.run(t, i.id); }
}, (d) => {
  /* How reading each link went, newest 500. Earlier entries that only hold a bot check are marked, so they can be read again. */
  d.exec("CREATE TABLE reads (id INTEGER PRIMARY KEY, user TEXT NOT NULL, at INTEGER NOT NULL, url TEXT NOT NULL, how TEXT NOT NULL, result TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', ms INTEGER NOT NULL)");
  const put = d.prepare("UPDATE items SET title = ?, body = '', data = json_set(CASE WHEN json_valid(data) THEN data ELSE '{}' END, '$.blocked', json('true')) WHERE id = ?");
  for (const i of d.prepare("SELECT id, title, body, url, source, mine FROM items WHERE kind = 'link' AND url IS NOT NULL AND note = '' AND NOT EXISTS (SELECT 1 FROM media WHERE item = items.id AND hash IS NOT NULL)").all() as any[]) if (!i.mine.split(',').includes('title') && (isCheck(i.title, i.body, false) || (!i.body && hollow(i.title, '', i.url)))) put.run(nameFrom(i.url) || i.source, i.id);
}, `
/* The text of a page as Markdown, and the same laid out for reading. Its pictures are media with part 'text'. laid: which version of the layout made it. */
CREATE TABLE articles (item TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE, md TEXT NOT NULL, html TEXT NOT NULL, laid INTEGER NOT NULL, words INTEGER NOT NULL, title TEXT NOT NULL DEFAULT '', author TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
`];

export function open(file: string) {
  const d = new Database(file);
  d.pragma('journal_mode = WAL'); d.pragma('synchronous = NORMAL'); d.pragma('foreign_keys = ON'); d.pragma('busy_timeout = 5000');
  migrate(d);
  return d;
}
export function migrate(d: Database.Database) {
  const at = d.pragma('user_version', { simple: true }) as number;
  if (at > STEPS.length) throw new Error(`This data was written by a newer Tank (${at}). Update the server first.`);
  for (let i = at; i < STEPS.length; i++) d.transaction(() => { const s = STEPS[i]; if (typeof s === 'string') d.exec(s); else s(d); d.pragma(`user_version = ${i + 1}`); })();
}
export const SCHEMA = STEPS.length;

makeDirs();
export let db = open(join(DATA, 'tank.sqlite'));
/** Used by restore: swap the file under a running server. */
export function reopen(swap: () => void) { db.close(); try { swap(); } finally { db = open(join(DATA, 'tank.sqlite')); } }

export const all = <T = any>(sql: string, ...a: unknown[]) => db.prepare(sql).all(...a) as T[];
export const get = <T = any>(sql: string, ...a: unknown[]) => db.prepare(sql).get(...a) as T | undefined;
export const run = (sql: string, ...a: unknown[]) => db.prepare(sql).run(...a);
export const tx = <T>(f: () => T): T => db.transaction(f)();
export const json = <T = any>(s: string | null | undefined, or: T): T => { if (!s) return or; try { return JSON.parse(s); } catch { return or; } };

const F = (key: string, name: string, type: Field['type'], options?: string[]): Field => ({ key, name, type, ...(options && { options }) });
export const TYPES: Record<CategoryType, { name: string; fields: Field[]; rules: Rules }> = {
  books: { name: 'Books', fields: [F('author', 'Author', 'person'), F('year', 'Year', 'number'), F('status', 'Status', 'choice', ['To read', 'Reading', 'Read'])], rules: { layout: 'covers', split: true, lookup: true, videos: false, offline: false } },
  persons: { name: 'Persons', fields: [F('known', 'Description', 'text'), F('born', 'Born', 'date'), F('birthplace', 'Birthplace', 'text'), F('died', 'Died', 'date'), F('works', 'Known for', 'text')], rules: { layout: 'mixed', lookup: true, videos: false, offline: false } },
  images: { name: 'Images', fields: [F('artist', 'Made by', 'person')], rules: { layout: 'mixed', videos: false, offline: false } },
  posts: { name: 'Posts', fields: [], rules: { layout: 'mixed', videos: false, offline: false } },
  objects: { name: 'Objects', fields: [F('maker', 'Maker', 'person'), F('year', 'Year', 'number'), F('price', 'Price', 'text')], rules: { layout: 'mixed', videos: false, offline: false } },
  places: { name: 'Places', fields: [F('where', 'Where', 'text')], rules: { layout: 'mixed', videos: false, offline: false } },
  custom: { name: 'New category', fields: [], rules: { layout: 'mixed', videos: false, offline: false } },
};
export function addCategory(user: string, name: string, type: CategoryType) {
  const t = TYPES[type], c = id();
  const pos = (get<{ p: number }>('SELECT coalesce(max(pos), -1) + 1 p FROM categories WHERE user = ?', user)!).p;
  run('INSERT INTO categories (id, user, name, type, fields, rules, pos, created) VALUES (?,?,?,?,?,?,?,?)', c, user, name, type, JSON.stringify(t.fields), JSON.stringify(t.rules), pos, Date.now());
  return c;
}
export function seed(user: string) { for (const t of ['books', 'persons', 'images', 'posts', 'objects', 'places'] as CategoryType[]) addCategory(user, TYPES[t].name, t); }
