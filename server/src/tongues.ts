import { get, json, run, tx } from './db.ts';
import { index, tongueLater, untold, voices, type Item } from './items.ts';
import { translated, xId, type Told } from './sources/x.ts';

/** Brings the English version of a saved thread, as X offers it, and of its best-liked comments. Both texts are kept. Nothing is translated here and nothing is sent anywhere but the number of the post. */
export async function translate(user: string, item: string, last: boolean) {
  const open = () => { const i = get<Item>('SELECT * FROM items WHERE id = ? AND user = ?', item, user); return i && !i.deleted && i.kind === 'post' ? json<any>(i.data, null) : null; }, was = open(); if (!was?.posts?.length) return;
  const want = untold(user, was); if (!want.posts.length && !want.comments.length) return;
  const got: Map<string, Told> = await translated(want.posts.length ? was.posts[0].id : null, want.comments.map((c) => c.id));
  tx(() => {
    const d = open(); if (!d) return; let some = false;
    for (const x of voices(d)) { const t = got.get(x.id ?? xId(x.url ?? '') ?? ''); if (t && !x.tr) { x.tr = t; x.lang = t.from; some = true; } }
    if (some) { run('UPDATE items SET data = ?, updated = ? WHERE id = ?', JSON.stringify(d), Date.now(), item); index(item); }
  });
  /* X sometimes needs a moment for a post nobody has translated yet. One more try, then it stays as it is. */
  if (!last) tongueLater(user, item, 'tonguelate', 600_000);
}
