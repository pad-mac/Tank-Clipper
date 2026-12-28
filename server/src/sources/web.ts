import { parseHTML } from 'linkedom';
import { iconsOf } from '../icons.ts';
import { bytes, getJson, grab } from '../net.ts';
import { calm } from '../words.ts';
import { described, nothing, para, str, type List } from './said.ts';
import type { Shot } from './x.ts';

export type Page = { url: string; title: string; text: string; site: string; author: string; images: Shot[]; kind: 'image' | 'link'; facts?: [string, string][]; lists?: List[]; told?: string[]; icons?: string[]; blocked?: boolean; why?: Why; how?: How; raw?: string };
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
export const site = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, '').replace(/^youtu\.be$/, 'youtube.com'); } catch { return ''; } };
/** A title from the address alone: /album/music-has-the-right-to-children becomes "Music has the right to children". */
export function nameFrom(url: string) {
  let parts: string[]; try { parts = new URL(url).pathname.split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } }); } catch { return ''; }
  for (const p of parts.reverse()) { if (/^[\w-]+=/.test(p)) continue; const n = p.replace(/\.\w{2,5}$/, '').replace(/[-_+]+/g, ' ').trim(); if (/\p{L}{3}/u.test(n) && !/[a-f0-9]{12}|\d{6}/i.test(n) && !/^(album|track|article|articles|post|posts|index|blog|news|watch|item|items|product|products|page|dp|en|de|title|comments?|listing|works|gallery|pin|photos?|videos?|shorts|playlist|search|collection|embed|embeddedplayer|player)$/i.test(n)) return n[0].toUpperCase() + n.slice(1); }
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
async function official(url: string): Promise<Told | null> {
  const met = url.match(/^https?:\/\/(www\.)?metmuseum\.org\/art\/collection\/search\/(\d+)/)?.[2], at = OPEN.find(([r]) => r.test(url))?.[1]; if (!met && !at) return null;
  try {
    if (met) { const o = await getJson(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${met}`, { timeout: 10_000 }); return { title: str(o.title), author: str(o.artistDisplayName), text: [o.objectDate, o.medium].map(str).filter(Boolean).join(', '), images: [str(o.primaryImage)].filter(Boolean) }; }
    const o = await getJson(at + encodeURIComponent(url), { timeout: 10_000, max: 1_000_000 }); return { title: str(o.title), author: str(o.author_name).replace(/^by /i, ''), text: str(o.description), images: [str(o.thumbnail_url)].filter(Boolean) };
  } catch { return null; }
}
const shut = (href: string, why: Why): Page => ({ url: href, title: nameFrom(href) || site(href), text: '', site: site(href), author: '', images: [], kind: 'link', blocked: true, why });
/** What a reader would see, without programs and styles. */
const visible = (d: any) => { const b = d.body?.cloneNode(true); if (!b) return ''; for (const x of b.querySelectorAll('script, style, template')) x.remove(); return String(b.textContent ?? '').replace(/\s+/g, ' ').trim(); };
function parse(html: string, at: string, given = false): Page {
  const { document: d } = parseHTML(/<html/i.test(html) ? html : `<html><head></head><body>${html}</body></html>`);
  const meta = (...k: string[]) => { for (const n of k) { const v = d.querySelector(`meta[property="${n}"], meta[name="${n}"]`)?.getAttribute('content')?.trim(); if (v) return v; } return ''; };
  const head = str(d.querySelector('title')?.textContent), words = visible(d); let named = str(meta('og:title', 'twitter:title')); if (isCheck(head, words, !!named)) return shut(at, 'check');
  /* Moving around inside a web app leaves the first page's description behind. Then only what stands in the window title counts. */
  const path = (x: string) => { try { const u = new URL(x, at); return site(u.href) === site(at) ? u.pathname.replace(/\/$/, '') : null; } catch { return null; } }, own = path(at), canon = d.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? '', stale = given && [meta('og:url'), canon].filter(Boolean).some((x) => { const p = path(x); return p !== null && p !== own; }) && !!head && !!named && !head.toLowerCase().includes(named.toLowerCase().slice(0, 40));
  const said = stale ? nothing() : described(d); if (stale) named = '';
  named = shorter(named, said, meta('og:site_name'));
  /* The same picture in another size is still the same picture: a123_10.jpg and a123_16.jpg. */
  /* The same picture in two sizes is one picture. */
  const same = (u: string) => { const x = new URL(u), w = /(^|\.)wikimedia\.org$/.test(x.host) && x.pathname.match(/\/([0-9a-f]\/[0-9a-f]{2}\/[^/]+)/); return w ? w[1] : /_\d{1,2}\.\w+$/.test(x.pathname) && /bcbits\.com$/.test(x.host) ? x.pathname.replace(/_\d+\.\w+$/, '') : u; };
  const seen = new Set<string>(), images: Shot[] = [], add = (src?: string | null, alt = '') => { if (!src || src.startsWith('data:')) return; let u: string; try { u = new URL(src, at).href; } catch { return; } if (!/^https?:/.test(u) || seen.has(same(u)) || /^profile (image|picture|photo)|avatar/i.test(alt) || /\.svg(\?|$)|sprite|avatar|\/icons?\/|logo|pixel|badge/i.test(u)) return; seen.add(same(u)); images.push({ kind: 'image', url: u, alt }); };
  if (!stale) { add(meta('og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src')); if (!images.length) said.images.forEach((x) => add(x)); }
  for (const i of d.querySelectorAll('main img, article img, figure img') as any) {
    if (images.length >= 12) break;
    const w = Number(i.getAttribute('width')), set = (i.getAttribute('srcset') || '').split(',').map((s: string) => s.trim().split(/\s+/)).filter((s: string[]) => s[0]).sort((a: string[], b: string[]) => parseFloat(b[1] || '0') - parseFloat(a[1] || '0'))[0]?.[0];
    if (w && w < 200) continue; add(set || i.getAttribute('data-src') || i.getAttribute('src'), i.getAttribute('alt') || '');
  }
  let href = at; try { if (canon && !stale && site(new URL(canon, at).href) === site(at)) href = new URL(canon, at).href; } catch { /* keep */ }
  const lines = stale ? [] : ['og:description', 'description', 'twitter:description'].map((k) => para(meta(k))), [short] = lines.filter(Boolean), title = named || said.title || head || str(d.querySelector('h1')?.textContent).slice(0, 200);
  /* Many pages keep a few words for link previews and the real text elsewhere. The fuller one wins. */
  let text = short ?? ''; if (said.text.length > text.length + 20) text = said.text; else if (text.length < 80 && lines[1]?.length > text.length + 20 && !said.lists.length) text = lines[1];
  if (!named && !said.title && !text && hollow(title, words, at)) return shut(at, 'empty');
  const author = (stale ? '' : str(meta('author', 'article:author')).replace(/^https?:.*/, '')) || said.author.replace(/^contributors to .*/i, ''), when = !stale && !said.facts.some(([k]) => k !== 'By' && k !== 'Tags') ? meta('article:published_time') : '', wiki = /(^|\.)wikipedia\.org$/.test(site(at)), facts = said.facts.filter(([k]) => k !== 'By' && !(wiki && k === 'Published')); if (!wiki && Date.parse(when)) facts.unshift(['Published', new Date(when).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })]);
  if (author) facts.unshift(['By', author]);
  const icons = iconsOf(d, at);
  /* A wiki signs every title with its own name. */
  const plain = /\bwiki(pedia|source|quote|voyage)\.org$/.test(new URL(at).host) ? title.replace(/\s+[-–—]\s+[^-–—]{4,24}$/, '') : title;
  return { url: href, title: calm(plain) || nameFrom(at) || site(at), text, site: site(at), author, images, kind: 'link', ...(facts.length && { facts }), ...(said.lists.length && { lists: said.lists }), told: [...lines, said.text].filter(Boolean), icons };
}
/** "Name, by someone" and "Name | Site" are just "Name" when the page says so itself. */
function shorter(title: string, said: { title: string; author: string }, name: string) {
  const low = title.toLowerCase(), end = (n: string) => { const m = n && low.endsWith(n.toLowerCase()) ? title.slice(0, -n.length).match(/^(.+?)\s*(?:[|–—·•:]|\s-)\s*$/s) : null; return m?.[1]; };
  if (said.title.length > 1 && low.startsWith(said.title.toLowerCase()) && said.author) { const rest = low.slice(said.title.length); if (/^\s*([,|–—:·•-]|by\b)/.test(rest) && said.author.toLowerCase().split(', ').some((a) => rest.includes(a))) return title.slice(0, said.title.length); }
  return end(name) || title;
}

/** A site that asked for a pause gets one. */
const pause = new Map<string, number>();
async function visit(url: string, deep = 0): Promise<Page> {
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
  let html: string; try { html = new TextDecoder(charset).decode(raw); } catch { html = raw.toString('utf8'); }
  /* A player made for other pages names the page it belongs to. */
  const home = /^\/EmbeddedPlayer\//i.test(new URL(at).pathname) && html.match(/linkback&quot;:&quot;(https?:\/\/[^&"]+)/)?.[1]; if (home && deep < 1) return visit(home, deep + 1);
  return { ...parse(html, at), raw: html };
}
/* Safari sends what describes the page, and after it what stands on it, in a wrapping of its own. */
const WRAP = '<template data-tank="article"';
function unwrap(g: Given) { const i = g.html.indexOf(WRAP); if (i < 0) return { head: g.html, raw: g.how === 'phone' ? g.html : undefined }; const from = g.html.indexOf('>', i) + 1, end = g.html.lastIndexOf('</template>'), lang = g.html.match(/<html[^>]*\slang="?([\w-]+)/i)?.[1] ?? ''; return { head: g.html.slice(0, i), raw: `<html lang="${lang}"><head></head><body>${g.html.slice(from, end > from ? end : undefined)}</body></html>` }; }
/** A page your own device had open. The server does not have to ask the site again. */
export function handed(g: Given): Page { if (g.status === 429) return shut(g.url, 'busy'); if (g.status && g.status >= 400) return shut(g.url, g.status >= 500 ? 'down' : 'refused'); const { head, raw } = unwrap(g); return { ...parse(head, g.url, true), ...(raw && { raw }) }; }

/** Players, shops for pictures and the like: there is no article to keep. */
export const wordless = (url: string) => /^https?:\/\/([\w-]+\.)*(youtube\.com|youtu\.be|vimeo\.com|soundcloud\.com|spotify\.com|tiktok\.com|flickr\.com|flic\.kr|pinterest\.[a-z.]+|behance\.net|instagram\.com|bandcamp\.com|music\.apple\.com|(x|twitter)\.com)(\/|$)/i.test(url);

export async function readPage(url: string, given?: Given): Promise<Page> {
  if (given) { let p: Page | undefined; try { p = handed(given); } catch { /* ask the site instead */ } if (p && !p.blocked) return { ...p, how: given.how }; if (given.how === 'phone') return { ...(p ?? shut(url, 'empty')), how: 'phone' }; }
  const [page, told] = await Promise.all([visit(url).then((p) => ({ p }), (e) => ({ e })), official(url)]);
  if (told && (told.title || told.images.length)) {
    if ('e' in page || page.p.blocked || hollow(page.p.title, '', page.p.url)) return { url: 'e' in page || page.p.why ? url : page.p.url, title: calm(told.title) || nameFrom(url) || site(url), text: told.text, site: site(url), author: told.author, images: told.images.map((u) => ({ kind: 'image', url: u })), kind: 'link', how: 'api' };
    return { ...page.p, author: page.p.author || told.author, images: page.p.images.length ? page.p.images : told.images.map((u) => ({ kind: 'image', url: u })), how: 'server' };
  }
  if ('e' in page) throw page.e; return { ...page.p, how: 'server' };
}
