/** What a page says about itself in the common vocabulary of the web (https://schema.org). One reader for albums, recipes, products, books and the rest, no rules per site. */
export type List = { name: string; rows: ([string] | [string, string])[]; steps?: boolean };
export type Said = { title: string; author: string; text: string; images: string[]; facts: [string, string][]; lists: List[] };
export const nothing = (): Said => ({ title: '', author: '', text: '', images: [], facts: [], lists: [] });

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', deg: '°', frac12: '½', frac14: '¼', frac34: '¾' };
/** Inside JSON and descriptions many sites still write &amp; and &#39;, some even twice. */
export function plain(s: string) { for (let i = 0; i < 2 && /&(#x?[\da-f]+|\w+);/i.test(s); i++) s = s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, d, h, n) => { if (n) return NAMED[n.toLowerCase()] ?? all; const c = d ? Number(d) : parseInt(h, 16); return c > 31 && c < 0x110000 ? String.fromCodePoint(c) : ' '; }); return s; }
const clean = (s: string) => s.replace(/[\u200b\u200e\u200f\u202a-\u202e\ufeff]/g, '').replace(/[^\S\n]+/g, ' ');
export const str = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? clean(plain(String(v)).replace(/<\/?[a-z][^>]*>/gi, ' ')).replace(/\s+/g, ' ').trim() : '');
/** Longer words keep their lines. */
export const para = (v: unknown, max = 4000) => { if (typeof v !== 'string') return ''; const t = clean(plain(v).replace(/\r\n?/g, '\n').replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, '\n').replace(/<\/?[a-z][^>]*>/gi, ' ')).split('\n').map((x) => x.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim(); return t.length > max ? t.slice(0, max).replace(/\s+\S*$/, '') + '…' : t; };

const list = (v: any): any[] => (v === undefined || v === null || v === '' ? [] : [v].flat(3));
const name = (v: any): string => [...new Set(list(v).map((x) => str(typeof x === 'object' ? x?.name : x)).filter((x) => x && !/^https?:/.test(x)))].slice(0, 3).join(', ');
const type = (x: any) => list(x?.['@type']).map((t) => String(t).replace(/^.*[/#]/, ''));
/** PT1H30M becomes "1 h 30 min", or "3:12" for a song. */
function time(v: unknown, song = false) {
  const m = String(v ?? '').match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)(?:\.\d+)?S)?$/i); if (!m) return ''; const s = (+(m[1] ?? 0) * 24 + +(m[2] ?? 0)) * 3600 + +(m[3] ?? 0) * 60 + +(m[4] ?? 0); if (!s) return '';
  const h = Math.floor(s / 3600), min = Math.floor((s % 3600) / 60), two = (n: number) => String(n).padStart(2, '0'); if (song) return h ? `${h}:${two(min)}:${two(s % 60)}` : `${min}:${two(s % 60)}`;
  return [h && `${h} h`, min && `${min} min`, !h && !min && `${s} s`].filter(Boolean).join(' ');
}
function day(v: unknown) {
  const s = str(list(v)[0]); if (/^\d{4}$/.test(s)) return s; const ms = Date.parse(s); if (!s || Number.isNaN(ms)) return '';
  /* The day as the site wrote it, whatever its time zone. */
  const [, y, m, d] = s.match(/^(\d{4})-(\d\d)-(\d\d)/) ?? []; return new Date(y ? Date.UTC(+y, +m - 1, +d) : ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
function price(v: any) {
  const o = list(v).find((x) => x && typeof x === 'object'); if (!o) return ''; const spec = list(o.priceSpecification)[0] ?? {}, n = str(o.price ?? o.lowPrice ?? spec.price), c = str(o.priceCurrency ?? spec.priceCurrency).toUpperCase(); if (!n || !Number(n.replace(',', '.'))) return '';
  try { return new Intl.NumberFormat('en-GB', { style: 'currency', currency: c, trailingZeroDisplay: 'stripIfInteger' } as Intl.NumberFormatOptions).format(Number(n.replace(',', '.'))); } catch { return [n, c].filter(Boolean).join(' '); }
}
const where = (v: any) => { const x = list(v)[0]; if (!x) return ''; if (typeof x === 'string') return str(x); const a = list(x.address)[0]; return [...new Set([str(x.name), ...(typeof a === 'string' ? [str(a)] : a ? [a.streetAddress, a.addressLocality, a.addressCountry?.name ?? a.addressCountry].map(str) : [])])].filter(Boolean).join(', '); };
const tags = (v: any) => { const t = [...new Set(list(v).flatMap((x) => (typeof x === 'string' ? x.split(/[,;]/) : [x?.name])).map(str).filter((x) => x && x.length < 40))]; return t.length && t.length <= 14 ? t.join(', ') : ''; };
const serves = (v: any) => { const all = list(v).map(str).filter(Boolean); return all.sort((a, b) => b.length - a.length)[0] ?? ''; };

/** Steps come as one text, as a list, or as chapters with lists inside. */
function steps(v: any, deep = 0): string[] {
  if (deep > 4) return []; if (typeof v === 'string') { const p = para(v, 20_000).split('\n').map((x) => x.trim()).filter(Boolean); return p; }
  if (Array.isArray(v)) return v.flatMap((x) => steps(x, deep + 1)); if (!v || typeof v !== 'object') return [];
  const inside = steps(v.itemListElement ?? v.steps, deep + 1), n = str(v.name), t = para(v.text ?? v.description, 4000).replace(/\s*\n\s*/g, ' ');
  if (inside.length) return type(v).includes('HowToSection') && n ? [`# ${n}`, ...inside] : inside; return t || n ? [t || n] : [];
}
/** Some lists arrive with the number or bullet already written. */
const bare = (s: string) => s.replace(/^\s*(?:(?:step\s*)?\d{1,2}[.):]\s+|[-–•*▢☐]\s+)/i, '').trim();
function recipe(ingredients: any[], how: any): List[] {
  const tidy = (x: string) => x.replace(/\(\s*\(/g, '(').replace(/\)\s*\)/g, ')').replace(/\(\s*,\s*/g, '(').replace(/\s+,/g, ','), a = list(ingredients).map(str).map(bare).map(tidy).filter(Boolean).slice(0, 80), b = steps(how).map((x) => (x.startsWith('# ') ? x : bare(x))).filter(Boolean).slice(0, 80), out: List[] = [];
  if (a.length) out.push({ name: 'Ingredients', rows: a.map((x) => [x]) }); if (b.length) out.push({ name: 'Steps', rows: b.map((x) => [x]), steps: true }); return out;
}
function songs(it: any): List[] {
  const t = list(it.track).flatMap((x) => (x?.itemListElement ? list(x.itemListElement) : [x])).map((x) => x?.item ?? x).filter((x) => x && typeof x === 'object' && x.name).slice(0, 200);
  return t.length > 1 ? [{ name: 'Tracks', steps: true, rows: t.map((x) => { const d = time(x.duration, true); return d ? [str(x.name), d] : [str(x.name)]; }) as List['rows'] }] : [];
}
const ABOUT = /^(Product|ProductGroup|IndividualProduct|Book|Audiobook|MusicAlbum|MusicRecording|MusicRelease|Movie|TVSeries|VideoObject|\w*Article|BlogPosting|Recipe|HowTo|Event|\w+Event|Festival|Place|Museum|Restaurant|LocalBusiness|Person|VisualArtwork|Painting|Photograph|ImageObject|CreativeWork|SoftwareApplication|WebApplication|MobileApplication|DiscussionForumPosting|PodcastEpisode|PodcastSeries|Course)$/;
export function described(d: any): Said {
  const all: any[] = [], walk = (x: any, deep = 0) => { if (!x || typeof x !== 'object' || deep > 4) return; if (Array.isArray(x)) return x.forEach((y) => walk(y, deep + 1)); all.push(x); for (const k of ['@graph', 'mainEntity', 'mainEntityOfPage']) walk(x[k], deep + 1); };
  for (const s of d.querySelectorAll('script[type="application/ld+json"]')) { const t = String(s.textContent).replace(/^\s*(<!--|\/\/<!\[CDATA\[)|(-->|\/\/\]\]>)\s*$/g, ''); try { walk(JSON.parse(t)); } catch { try { walk(JSON.parse(t.replace(/[\u0000-\u001f]+/g, ' '))); } catch { /* broken description */ } } }
  const food = all.find((x) => type(x).includes('Recipe') && list(x.recipeIngredient ?? x.ingredients).length), it = food ?? all.find((x) => type(x).some((t) => ABOUT.test(t)));
  /* The older way: the same words as marks on the page itself. */
  const marks = (k: string) => [...d.querySelectorAll(`[itemprop~="${k}"]`)] as any[], texts = (k: string): string[] => marks(k).flatMap((e) => { const li = [...e.querySelectorAll('li')] as any[]; return (li.length ? li : [e]).map((x) => str(x.getAttribute?.('content') || x.textContent)); }).filter(Boolean);
  if (!it) { const a = [...texts('recipeIngredient'), ...texts('ingredients')], b = texts('recipeInstructions'); return a.length > 1 ? { ...nothing(), facts: ([['Time', time(marks('totalTime')[0]?.getAttribute('datetime') ?? marks('totalTime')[0]?.getAttribute('content'))], ['Serves', texts('recipeYield')[0] ?? '']] as [string, string][]).filter(([, v]) => v), lists: recipe(a, b) } : nothing(); }
  const pic = (v: any): string[] => list(v).map((x) => str(typeof x === 'object' ? x?.url ?? x?.contentUrl : x)).filter(Boolean), author = name(it.author ?? it.byArtist ?? it.creator ?? it.director ?? it.brand), t = type(it), event = t.some((x) => /Event$|^Festival$/.test(x)), place = t.some((x) => /^(Place|Museum|Restaurant|LocalBusiness)$/.test(x));
  const facts: [string, string][] = ([['By', author], ['When', event ? day(it.startDate) : ''], ['Where', event ? where(it.location) : place ? where({ address: it.address }) : ''], [t.some((x) => /^Music/.test(x)) ? 'Released' : 'Published', event || place ? '' : day(it.datePublished ?? it.releaseDate)], ['Time', time(it.totalTime ?? it.cookTime ?? it.duration ?? it.timeRequired)], ['Serves', serves(it.recipeYield ?? it.yield)], ['Price', price(it.offers)], ['Pages', str(it.numberOfPages)], ['ISBN', str(it.isbn)], ['Tags', tags(it.keywords)]] as [string, string][]).filter(([, v]) => v && v.length < 300);
  return { title: str(it.name) || str(it.headline), author, text: para(it.description), images: pic(it.image ?? it.thumbnailUrl).slice(0, 6), facts, lists: [...recipe(it.recipeIngredient ?? it.ingredients, food ? it.recipeInstructions : t.includes('HowTo') ? it.step : undefined), ...songs(it)] };
}
