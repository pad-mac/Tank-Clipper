import { getJson, Http } from '../net.ts';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Wikipedia asks busy addresses to slow down; do so instead of giving up. */
async function polite<T>(url: string): Promise<T> { for (let i = 0; ; i++) { try { return await getJson<T>(url); } catch (e) { if (i < 2 && e instanceof Http && (e.status === 429 || e.status >= 500)) await wait(1500 * (i + 1)); else throw e; } } }

export type Book = { title: string; author: string; year?: number; cover?: string; url: string };
const words = (s: string): string[] => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]{2,}/g) ?? [];
export async function findBook(title: string, author = ''): Promise<Book | null> {
  const ask = async (q: string) => (await polite<any>(`https://openlibrary.org/search.json?${q}&limit=8&fields=title,author_name,first_publish_year,cover_i,key,edition_count,editions,editions.title`)).docs ?? [];
  let docs: any[] = author ? await ask(new URLSearchParams({ title, author }).toString()) : [];
  if (!docs.length) docs = await ask(new URLSearchParams({ q: `${title} ${author}`.trim() }).toString());
  const core = (t: string) => [...new Set(words(t).filter((w) => !['the', 'of', 'and', 'an', 'to', 'in', 'or', 'for', 'on'].includes(w)))];
  const typed = core(title), want = new Set(words(`${title} ${author}`)), names = (d: any) => words((d.author_name ?? []).join(' '));
  /* The title has to be this book's, under any of its editions. A book about the book does not count. */
  const fit = (t: string, by: string[]) => { const w = core(t), rest = typed.filter((x) => !by.includes(x)); if (!w.length || !rest.length) return 0; const extra = w.filter((x) => !want.has(x)).length, left = rest.filter((x) => !w.includes(x)).length; return Math.max(0, 1.2 - (1.6 * extra) / w.length - (1.6 * left) / rest.length); };
  const score = (d: any) => { const by = names(d), said = by.some((w) => want.has(w)), t = Math.max(fit(d.title, by), ...(d.editions?.docs ?? []).map((e: any) => fit(e.title, by))); return t * 4 + (said ? 1.5 : author ? -2 : 0) + (d.cover_i ? 0.5 : 0) + Math.min(1, (d.edition_count ?? 0) / 20); };
  const b = docs.map((d) => ({ d, s: score(d) })).filter((x) => x.s >= 3).sort((p, q) => q.s - p.s)[0]?.d;
  return b ? { title: b.title, author: (b.author_name ?? []).slice(0, 2).join(' and '), year: b.first_publish_year, cover: b.cover_i ? `https://covers.openlibrary.org/b/id/${b.cover_i}-L.jpg` : undefined, url: `https://openlibrary.org${b.key}` } : null;
}

export type Person = { name: string; known: string; about: string; url: string; portrait?: string; born?: string; died?: string; birthplace?: string; works?: string };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function wikiDate(v: any) { const m = String(v?.time ?? '').match(/^([+-])0*(\d+)-(\d\d)-(\d\d)/); if (!m) return undefined; const y = m[2] + (m[1] === '-' ? ' BC' : ''); return v.precision >= 11 ? `${+m[4]} ${MONTHS[+m[3] - 1]} ${y}` : v.precision === 10 ? `${MONTHS[+m[3] - 1]} ${y}` : v.precision === 9 ? y : undefined; }
export async function findPerson(name: string): Promise<Person | null> {
  const s = await polite<any>(`https://en.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', list: 'search', srsearch: name, srlimit: '3' })}`);
  const want = words(name), hit = (s.query?.search ?? []).find((h: any) => { const t = words(h.title); return want.every((w) => t.includes(w)); });
  if (!hit) return null;
  const p = await polite<any>(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`);
  const out: Person = { name: p.title, known: p.description ?? '', about: p.extract ?? '', url: p.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(hit.title)}`, portrait: p.originalimage?.source ?? p.thumbnail?.source };
  if (!p.wikibase_item) return out;
  const ent = async (ids: string[], props: string) => (await polite<any>(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: 'wbgetentities', format: 'json', languages: 'en', props, ids: ids.join('|') })}`)).entities ?? {};
  try {
    const c = (await ent([p.wikibase_item], 'claims'))[p.wikibase_item]?.claims ?? {}, vals = (k: string) => (c[k] ?? []).filter((x: any) => x.rank !== 'deprecated').map((x: any) => x.mainsnak?.datavalue?.value).filter(Boolean);
    /* P31 instance of, Q5 human: a band or a book with the same name is not a person. */
    if (vals('P31').length && !vals('P31').some((v: any) => v.id === 'Q5')) return null;
    out.born = wikiDate(vals('P569')[0]); out.died = wikiDate(vals('P570')[0]);
    const place = vals('P19')[0]?.id, works = vals('P800').slice(0, 3).map((v: any) => v.id), ids = [place, ...works].filter(Boolean);
    if (ids.length) { const l = await ent(ids, 'labels'), n = (i: string) => l[i]?.labels?.en?.value; out.birthplace = place && n(place); out.works = works.map(n).filter(Boolean).join(', ') || undefined; }
  } catch { /* the summary alone is still worth keeping */ }
  return out;
}
