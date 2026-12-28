import { FX } from '../config.ts';
import { getJson, Http } from '../net.ts';

export type Shot = { kind: 'image' | 'video'; url: string; w?: number; h?: number; alt?: string; poster?: string; clip?: string };
/** A link under a post, shown with the picture and title of its page. */
export type Rich = { url: string; title: string; domain: string; video?: boolean; thumb?: string; media?: string; read?: boolean };
export type Post = { id: string; text: string; at: number; url: string; name: string; handle: string; likes: number; reposts: number; media: Shot[]; quote?: Post; card?: Rich; lang?: string };
/** What X makes of a post in another language, and which language that was. */
export type Told = { text: string; from: string };
export type Comment = Post & { reply?: string };
export type Thread = { posts: Post[]; comments: Comment[]; name: string; handle: string; likes: number; reposts: number; replies: number; at: number };
/** How many comments are kept unless you ask for more, and what "all" stops at under a post with tens of thousands. */
export const FEW = 20, MOST = 1500;

export const xId = (url: string) => { try { const u = new URL(url); return /^(www\.|mobile\.|m\.)?(x|twitter|fxtwitter|vxtwitter|fixupx|nitter)\.(com|net)$/.test(u.hostname) ? u.pathname.match(/\/status(?:es)?\/(\d{1,20})/)?.[1] : undefined; } catch { return undefined; } };

/** The language of a post as a plain code. Empty where X says there is none: links, names, a single emoji. */
const OLD: Record<string, string> = { in: 'id', iw: 'he', ji: 'yi', no: 'nb' };
export const tongue = (l: unknown) => { const c = typeof l === 'string' ? l.toLowerCase().split('-')[0] : ''; return /^[a-z]{2,3}$/.test(c) && !/^(und|zxx|mul|q[a-z]{2})$/.test(c) ? OLD[c] ?? c : ''; };
/* "Image" is what X says when nobody described the picture. */
const altOf = (a: any) => { const t = String(a.altText || a.alt_text || '').trim(); return /^(image|video|embedded video)$/i.test(t) ? '' : t; };
const shots = (m: any): Shot[] => (m?.all ?? []).map((a: any): Shot | null => {
  if (a.type === 'photo') return { kind: 'image', url: a.url, w: a.width, h: a.height, alt: altOf(a) };
  if (!a.thumbnail_url) return null;
  const mp4 = (a.formats ?? []).filter((f: any) => f.container === 'mp4').sort((p: any, q: any) => (q.bitrate ?? 0) - (p.bitrate ?? 0));
  /* The largest file up to about 5 Mbit/s: sharp enough on a phone without filling a small disk. */
  const best = mp4.find((f: any) => (f.bitrate ?? 0) <= 5_500_000) ?? mp4.at(-1);
  return { kind: 'video', url: best?.url ?? a.url, poster: a.thumbnail_url, w: a.width, h: a.height, alt: altOf(a) };
}).filter(Boolean) as Shot[];
/** Pictures under a comment: a still for a video, and large instead of original size. */
export const under = (m: Shot[]): Shot[] => m.slice(0, 4).map((s) => ({ kind: 'image', url: (s.kind === 'video' ? s.poster! : s.url).replace(/^(https:\/\/pbs\.twimg\.com\/media\/[^?]+\?(?:.*&)?name=)orig\b/, '$1large'), w: s.w, h: s.h, alt: s.alt, ...(s.kind === 'video' && { clip: s.url }) }));
/** Like X, the first link of a post without pictures gets a card. */
function rich(s: any): Rich | undefined {
  if (s.quote?.id || s.media?.all?.length) return; const url = (s.text ?? '').match(/https?:\/\/[^\s<>"]+/g)?.map((u: string) => u.replace(/[.,;:!?)\]…]+$/, '')).find((u: string) => URL.canParse(u) && !xId(u) && !/^https?:\/\/(t\.co|pic\.twitter\.com|(www\.)?(x|twitter)\.com)\//.test(u)) ?? s.card?.url; if (!url || !URL.canParse(url)) return;
  const e = s.media?.external; return { url, title: s.card?.title ?? '', domain: s.card?.domain || new URL(url).hostname.replace(/^www\./, ''), ...(e?.type === 'video' && { video: true }), ...(e?.thumbnail_url && { thumb: e.thumbnail_url }) };
}
const post = (s: any, deep = true): Post => { const card = deep ? rich(s) : undefined, lang = tongue(s.lang); return {
  id: s.id, text: s.text ?? '', at: (s.created_timestamp ?? 0) * 1000, url: s.url, name: s.author?.name ?? '', handle: s.author?.screen_name ?? '', likes: s.likes ?? 0, reposts: s.reposts ?? 0, media: shots(s.media),
  ...(deep && s.quote?.id && { quote: post(s.quote, false) }), ...(card && { card }), ...(lang && { lang }),
}; };

/** Whole thread: the service returns at most 31 posts a call, so carry on from the last one. */
async function thread(id: string, ask = '') {
  const list: any[] = [], seen = new Set<string>(); let from = id;
  for (let i = 0; i < 12; i++) {
    const d = await getJson(`${FX}/thread/${from}${ask}`);
    const fresh = (d.thread?.length ? d.thread : d.status ? [d.status] : []).filter((s: any) => s?.id && !seen.has(s.id));
    fresh.forEach((s: any) => { seen.add(s.id); list.push(s); });
    if (fresh.length < 25 || !list.length) break;
    from = list.at(-1).id;
  }
  return list.sort((a, b) => a.created_timestamp - b.created_timestamp || (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
}
/** The best-liked replies, and what the author answered to them. X hands them out in pages of about twenty, roughly by likes. */
export async function comments(root: string, own: Set<string>, handle: string, keep = FEW): Promise<Comment[]> {
  const seen = new Map<string, any>(), enough = keep === FEW ? 40 : keep * 1.3; let cursor = '';
  for (let i = 0, pages = keep === FEW ? 4 : Math.ceil(keep / 8); i < pages; i++) {
    if (i > 3) await new Promise((r) => setTimeout(r, 250));
    let d: any; try { d = await getJson(`${FX}/conversation/${root}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`); } catch (e) { if (i) break; throw e; }
    let fresh = 0; for (const r of d.replies ?? []) if (r?.id && !own.has(r.id) && !seen.has(r.id)) { seen.set(r.id, r); fresh++; }
    cursor = d.cursor?.bottom ?? ''; if (!cursor || !fresh || [...seen.values()].filter((r) => r.author?.screen_name !== handle).length >= enough) break;
  }
  const rows = [...seen.values()], up = (r: any) => r.replying_to?.status as string | undefined;
  const top = rows.filter((r) => r.author?.screen_name !== handle && (own.has(up(r) ?? '') || !up(r))).sort((a, b) => (b.likes ?? 0) - (a.likes ?? 0)).slice(0, keep);
  const out: Comment[] = [];
  for (const c of top) { out.push(post(c)); for (const r of rows) if (r.author?.screen_name === handle && up(r) === c.id) out.push({ ...post(r), reply: c.id }); }
  return out;
}
export async function readX(id: string, withComments = true): Promise<Thread> {
  let raw: any[];
  try { raw = await thread(id); } catch (e) { if (e instanceof Http && e.status === 404) throw new Error('X does not show this post. It may be deleted or private.'); throw e; }
  if (!raw.length) throw new Error('X does not show this post. It may be deleted or private.');
  const posts = raw.map((s) => post(s)), first = posts[0];
  const c = withComments ? await comments(first.id, new Set(posts.map((p) => p.id)), first.handle).catch(() => []) : [];
  return { posts, comments: c, name: first.name, handle: first.handle, likes: first.likes, reposts: first.reposts, replies: raw[0].replies ?? 0, at: first.at };
}

/** X translates posts itself. This asks for its English version of a thread in one go, and of single comments two at a time. Whatever X has no translation for is missing here. */
export async function translated(root: string | null, single: string[]): Promise<Map<string, Told>> {
  const out = new Map<string, Told>(), take = (s: any) => { for (const x of [s, s?.quote]) { const t = x?.translation, was = String(x?.text ?? ''); if (!x?.id || typeof t?.text !== 'string') continue; const text = (was.includes('*') ? t.text : t.text.replace(/\*([^*\n]+)\*/g, '$1')).trim(), from = tongue(t.source_lang) || tongue(x.lang); if (text && from && text !== was.trim()) out.set(x.id, { text, from }); } };
  if (root) (await thread(root, '?lang=en')).forEach(take);
  const left = [...single]; await Promise.all([0, 1].map(async () => { for (let i; (i = left.shift()); ) await getJson(`${FX}/status/${i}?lang=en`).then((d) => take(d.status), () => {}); }));
  return out;
}
