import { parseHTML } from 'linkedom';
import { bytes, getJson, grab } from '../net.ts';
import { calm } from '../words.ts';
import type { Shot } from './x.ts';

export type Page = { url: string; title: string; text: string; site: string; author: string; images: Shot[]; kind: 'image' | 'link'; blocked?: boolean; why?: Why; how?: How };
/** refused: turned away. check: it wants to know whether a person is reading. busy: too many visits. down: the site has trouble. empty: a page without its content. */
export type Why = 'refused' | 'check' | 'busy' | 'down' | 'empty';
/** Who read the page: this server, the site's official way for other programs, Safari through the share menu, or the iPhone app. */
export type How = 'server' | 'api' | 'safari' | 'phone';
export type Given = { url: string; html: string; how: 'safari' | 'phone'; status?: number };
const DROP = /^(utm_\w+|fbclid|gclid|igshid|igsh|mc_[ce]id|ref_src|ref_url|si|_hsenc|_hsmi|vero_id)$/i;
/** One address per page, so saving it twice is noticed. */
export function tidy(url: string) {
  const u = new URL(url); u.hash = ''; u.hostname = u.hostname.replace(/^www\./, ''); if (u.protocol === 'http:') u.protocol = 'https:';
  for (const k of [...u.searchParams.keys()]) if (DROP.test(k)) u.searchParams.delete(k);
  u.searchParams.sort(); return u.href.replace(/\/(\?|$)/, '$1');
}
export const site = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
/** A title from the address alone: /album/music-has-the-right-to-children becomes "Music has the right to children". */
export function nameFrom(url: string) {
  let parts: string[]; try { parts = new URL(url).pathname.split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } }); } catch { return ''; }
  for (const p of parts.reverse()) { const n = p.replace(/\.\w{2,5}$/, '').replace(/[-_+]+/g, ' ').trim(); if (/\p{L}{3}/u.test(n) && !/[a-f0-9]{12}|\d{6}/i.test(n) && !/^(album|track|article|articles|post|posts|index|blog|news|watch|item|items|product|products|page|dp|en|de|title|comments?|listing|works|gallery|pin|photos?|videos?|shorts|playlist|search|collection)$/i.test(n)) return n[0].toUpperCase() + n.slice(1); }
  return '';
}
const CHECK = /^(client challenge|just a moment\W*|attention required\W.*|access (to this page has been )?denied\W*|are you (a )?(robot|human)\W*|robot or human\W*|(vercel )?security check(point)?|verif(y|ying) (that )?you are (a )?human.*|human verification|bot verification|checking your browser.*|pardon our interruption\W*|ddos-guard|one moment, please\W*|performing security verification|403 forbidden|request blocked|captcha\b.*)$/i;
const EXCUSE = /(enable|turn on|requires?) javascript|javascript is (disabled|required)|verify(ing)? (that )?you are (a )?human|review the security of your connection|checking your browser/i;
/** The site wants to know whether a person is reading and sent that question instead of the page. */
export const isCheck = (title: string, text: string, named: boolean) => !named && (CHECK.test(title.trim()) || (!title.trim() && text.length < 1500 && EXCUSE.test(text)));

/** Some sites answer with their own name and nothing else, for example "Reddit" or "TikTok - Make Your Day". */
export function hollow(title: string, text: string, url: string) {
  let u: URL; try { u = new URL(url); } catch { return false; } if (u.pathname.length < 2) return false;
  const label = u.hostname.replace(/^www\./, '').split('.').at(-2) ?? '', w = title.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [], rest = w.filter((x) => x !== label && !u.hostname.split('.').includes(x));
  if (!w.length) return text.length < 200; return rest.length < w.length && (!rest.length || (rest.length < 6 && w[0] === label && text.length < 2000));
}

/** Official addresses where a site tells other programs about a page: https://oembed.com */
const OPEN: [RegExp, string][] = [
  [/^https?:\/\/((www|m|music)\.)?(youtube\.com\/(watch|shorts|playlist|live)|youtu\.be\/)/, 'https://www.youtube.com/oembed?format=json&url='],
  [/^https?:\/\/(www\.)?vimeo\.com\/.*\d/, 'https://vimeo.com/api/oembed.json?url='],
  [/^https?:\/\/((www|m|on)\.)?soundcloud\.com\/./, 'https://soundcloud.com/oembed?format=json&url='],
  [/^https?:\/\/open\.spotify\.com\/./, 'https://open.spotify.com/oembed?url='],
  [/^https?:\/\/((www|vm)\.)?tiktok\.com\/./, 'https://www.tiktok.com/oembed?url='],
  [/^https?:\/\/(www\.)?(flickr\.com\/photos\/|flic\.kr\/)/, 'https://www.flickr.com/services/oembed/?format=json&url='],
  [/^https?:\/\/(\w+\.)?pinterest\.[a-z.]+\/pin\//, 'https://www.pinterest.com/oembed.json?url='],
  [/^https?:\/\/(www\.)?behance\.net\/gallery\//, 'https://www.behance.net/services/oembed?format=json&url='],
  [/^https?:\/\/(\w+\.)?reddit\.com\/r\/\w+\/(comments|s)\//, 'https://www.reddit.com/oembed?url='],
  [/^https?:\/\/(www\.)?nytimes\.com\/\d{4}\//, 'https://www.nytimes.com/svc/oembed/json/?url='],
];
type Told = { title: string; author: string; text: string; images: string[] };
const str = (v: unknown) => (typeof v === 'string' ? v.replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/\s+/g, ' ').trim() : '');
async function official(url: string): Promise<Told | null> {
  const met = url.match(/^https?:\/\/(www\.)?metmuseum\.org\/art\/collection\/search\/(\d+)/)?.[2], at = OPEN.find(([r]) => r.test(url))?.[1]; if (!met && !at) return null;
  try {
    if (met) { const o = await getJson(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${met}`, { timeout: 10_000 }); return { title: str(o.title), author: str(o.artistDisplayName), text: [o.objectDate, o.medium].map(str).filter(Boolean).join(', '), images: [str(o.primaryImage)].filter(Boolean) }; }
    const o = await getJson(at + encodeURIComponent(url), { timeout: 10_000, max: 1_000_000 }); return { title: str(o.title), author: str(o.author_name).replace(/^by /i, ''), text: str(o.description), images: [str(o.thumbnail_url)].filter(Boolean) };
  } catch { return null; }
}
/* Inside JSON some sites still write &amp; and &nbsp; */
const plain = (s: string) => s.replace(/&(amp|lt|gt|quot|apos|nbsp|#0?39);/g, (_, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' })[k as string] ?? "'");
/** Descriptions for search engines, inside the page as JSON-LD. */
function described(d: any): Told {
  const all: any[] = [], out: Told = { title: '', author: '', text: '', images: [] }, walk = (x: any, deep = 0) => { if (!x || typeof x !== 'object' || deep > 4) return; if (Array.isArray(x)) return x.forEach((y) => walk(y, deep + 1)); all.push(x); for (const k of ['@graph', 'mainEntity', 'mainEntityOfPage']) walk(x[k], deep + 1); };
  for (const s of d.querySelectorAll('script[type="application/ld+json"]')) { try { walk(JSON.parse(String(s.textContent).replace(/^\s*<!--|-->\s*$/g, ''))); } catch { /* broken description */ } }
  const it = all.find((x) => /^(Product|ProductGroup|Book|MusicAlbum|MusicRecording|MusicRelease|Movie|TVSeries|VideoObject|\w*Article|BlogPosting|Recipe|Event|Place|Museum|Restaurant|LocalBusiness|Person|VisualArtwork|Painting|Photograph|ImageObject|CreativeWork|SoftwareApplication|DiscussionForumPosting)$/.test(String([x['@type']].flat()[0] ?? ''))); if (!it) return out;
  const name = (v: any): string => [v].flat().map((x) => str(typeof x === 'object' ? x?.name : x)).filter((x) => x && !/^https?:/.test(x)).slice(0, 3).join(', '), pic = (v: any): string[] => [v].flat().map((x) => str(typeof x === 'object' ? x?.url ?? x?.contentUrl : x)).filter(Boolean);
  return { title: plain(str(it.name) || str(it.headline)), author: name(it.author ?? it.byArtist ?? it.creator ?? it.brand), text: str(plain(str(it.description)).replace(/<[^>]+>/g, ' ')).slice(0, 2000), images: pic(it.image ?? it.thumbnailUrl).slice(0, 6) };
}

const shut = (href: string, why: Why): Page => ({ url: href, title: nameFrom(href) || site(href), text: '', site: site(href), author: '', images: [], kind: 'link', blocked: true, why });
/** What a reader would see, without programs and styles. */
const visible = (d: any) => { const b = d.body?.cloneNode(true); if (!b) return ''; for (const x of b.querySelectorAll('script, style, template')) x.remove(); return String(b.textContent ?? '').replace(/\s+/g, ' ').trim(); };
function parse(html: string, at: string, given = false): Page {
  const { document: d } = parseHTML(/<html/i.test(html) ? html : `<html><head></head><body>${html}</body></html>`);
  const meta = (...k: string[]) => { for (const n of k) { const v = d.querySelector(`meta[property="${n}"], meta[name="${n}"]`)?.getAttribute('content')?.trim(); if (v) return v; } return ''; };
  const head = str(d.querySelector('title')?.textContent), words = visible(d); let named = meta('og:title', 'twitter:title'); if (isCheck(head, words, !!named)) return shut(at, 'check');
  /* Moving around inside a web app leaves the first page's description behind. Then only what stands in the window title counts. */
  const path = (x: string) => { try { const u = new URL(x, at); return site(u.href) === site(at) ? u.pathname.replace(/\/$/, '') : null; } catch { return null; } }, own = path(at), canon = d.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? '', stale = given && [meta('og:url'), canon].filter(Boolean).some((x) => { const p = path(x); return p !== null && p !== own; }) && !!head && !!named && !head.toLowerCase().includes(named.toLowerCase().slice(0, 40));
  const said = stale ? { title: '', author: '', text: '', images: [] } : described(d); if (stale) named = '';
  /* The same picture in another size is still the same picture: a123_10.jpg and a123_16.jpg. */
  const same = (u: string) => { const x = new URL(u); return /_\d{1,2}\.\w+$/.test(x.pathname) && /bcbits\.com$/.test(x.host) ? x.pathname.replace(/_\d+\.\w+$/, '') : u; };
  const seen = new Set<string>(), images: Shot[] = [], add = (src?: string | null, alt = '') => { if (!src || src.startsWith('data:')) return; let u: string; try { u = new URL(src, at).href; } catch { return; } if (!/^https?:/.test(u) || seen.has(same(u)) || /\.svg(\?|$)|sprite|avatar|\/icons?\/|logo|pixel|badge/i.test(u)) return; seen.add(same(u)); images.push({ kind: 'image', url: u, alt }); };
  if (!stale) { add(meta('og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src')); if (!images.length) said.images.forEach((x) => add(x)); }
  for (const i of d.querySelectorAll('main img, article img, figure img') as any) {
    if (images.length >= 12) break;
    const w = Number(i.getAttribute('width')), set = (i.getAttribute('srcset') || '').split(',').map((s: string) => s.trim().split(/\s+/)).filter((s: string[]) => s[0]).sort((a: string[], b: string[]) => parseFloat(b[1] || '0') - parseFloat(a[1] || '0'))[0]?.[0];
    if (w && w < 200) continue; add(set || i.getAttribute('data-src') || i.getAttribute('src'), i.getAttribute('alt') || '');
  }
  let href = at; try { if (canon && !stale && site(new URL(canon, at).href) === site(at)) href = new URL(canon, at).href; } catch { /* keep */ }
  const text = stale ? '' : meta('og:description', 'description', 'twitter:description') || said.text, title = named || said.title || head || str(d.querySelector('h1')?.textContent).slice(0, 200);
  if (!named && !said.title && !text && hollow(title, words, at)) return shut(at, 'empty');
  return { url: href, title: calm(title) || nameFrom(at) || site(at), text, site: site(at), author: (stale ? '' : meta('author', 'article:author').replace(/^https?:.*/, '')) || said.author.replace(/^contributors to .*/i, ''), images, kind: 'link' };
}

/** A site that asked for a pause gets one. */
const pause = new Map<string, number>();
async function visit(url: string): Promise<Page> {
  const wait = pause.get(new URL(url).host); if (wait && wait > Date.now()) return shut(url, 'busy');
  const { r, url: at } = await grab(url, { accept: 'text/html,application/xhtml+xml,image/*;q=0.9,*/*;q=0.5' });
  const type = (r.headers.get('content-type') || '').split(';')[0], stop = async (why: Why) => { await r.body?.cancel(); return shut(at, why); };
  if (type.startsWith('image/') && r.ok) { await r.body?.cancel(); return { url: at, title: nameFrom(at), text: '', site: site(at), author: '', images: [{ kind: 'image', url: at }], kind: 'image' }; }
  if (r.headers.get('cf-mitigated') || r.headers.get('x-vercel-mitigated')) return stop('check');
  if (r.status === 429) { const s = Number(r.headers.get('retry-after')); pause.set(new URL(at).host, Date.now() + Math.min(3600, s > 0 ? s : 60) * 1000); return stop('busy'); }
  if ([401, 402, 403, 406, 451].includes(r.status)) return stop('refused');
  if (r.status >= 500) { const t = (await bytes(r, 2_000_000).catch(() => Buffer.alloc(0))).toString('utf8'); return shut(at, /<title[^>]*>([^<]*)/i.test(t) && CHECK.test(t.match(/<title[^>]*>([^<]*)/i)![1].trim()) ? 'check' : 'down'); }
  if (!r.ok) { await r.body?.cancel(); throw new Error(`${site(at)} answered ${r.status}`); }
  if (!/html|xml/.test(type)) { await r.body?.cancel(); return type || !(r.status === 202) ? { url: at, title: nameFrom(at) || site(at), text: '', site: site(at), author: '', images: [], kind: 'link' } : shut(at, 'check'); }
  const raw = await bytes(r, 8_000_000), charset = (r.headers.get('content-type') || '').match(/charset=["']?([\w-]+)/i)?.[1] || raw.subarray(0, 2048).toString('latin1').match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] || 'utf-8';
  let html: string; try { html = new TextDecoder(charset).decode(raw); } catch { html = raw.toString('utf8'); } return parse(html, at);
}
/** A page your own device had open. The server does not have to ask the site again. */
export function handed(g: Given): Page { if (g.status === 429) return shut(g.url, 'busy'); if (g.status && g.status >= 400) return shut(g.url, g.status >= 500 ? 'down' : 'refused'); return parse(g.html, g.url, true); }

export async function readPage(url: string, given?: Given): Promise<Page> {
  if (given) { let p: Page | undefined; try { p = handed(given); } catch { /* ask the site instead */ } if (p && !p.blocked) return { ...p, how: given.how }; if (given.how === 'phone') return { ...(p ?? shut(url, 'empty')), how: 'phone' }; }
  const [page, told] = await Promise.all([visit(url).then((p) => ({ p }), (e) => ({ e })), official(url)]);
  if (told && (told.title || told.images.length)) {
    if ('e' in page || page.p.blocked || hollow(page.p.title, '', page.p.url)) return { url: 'e' in page || page.p.why ? url : page.p.url, title: calm(told.title) || nameFrom(url) || site(url), text: told.text, site: site(url), author: told.author, images: told.images.map((u) => ({ kind: 'image', url: u })), kind: 'link', how: 'api' };
    return { ...page.p, author: page.p.author || told.author, images: page.p.images.length ? page.p.images : told.images.map((u) => ({ kind: 'image', url: u })), how: 'server' };
  }
  if ('e' in page) throw page.e; return { ...page.p, how: 'server' };
}
