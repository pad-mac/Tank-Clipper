/** Talks to the server. Inside the iPhone app it uses a stored address and token, in the browser the cookie. */
export type Pic = { id: string; w: number | null; h: number | null; kind: string; alt: string; part?: string; still?: boolean };
export type Card = { id: string; kind: string; title: string; author: string; url: string | null; text: string; source: string; category: string | null; currents: string[]; priority: number; state: string; saved: number; deleted?: number; media: Pic[]; pics: number; video: boolean; comments: number; posts: number; sub: string; year: string; born: string };
export type Field = { key: string; name: string; type: 'text' | 'person' | 'number' | 'date' | 'choice' | 'link'; options?: string[] };
export type Rules = { layout: 'covers' | 'images' | 'list' | 'mixed' | 'stream'; split?: boolean; ocr?: boolean; lookup?: boolean; videos?: boolean; offline?: boolean };
export type Category = { id: string; name: string; type: string; fields: Field[]; rules: Rules; count: number; cover: string | null; latest: string };
export type Current = { id: string; name: string; offline: boolean; count: number; first: number; last: number; acts: number[] };
export type Prefs = { tone: 'dark' | 'light' | 'system'; font: 'selectric' | 'source' | 'own'; fontName: string; tuck?: boolean; langs?: string[] };
export type Home = { categories: Category[]; currents: Current[]; prefs: Prefs; total: number; trash: number; older?: number; version: string };
/** The English version X offers, beside the original. */
export type Told = { text: string; from: string };
export type XQuote = { tr?: Told; name: string; handle: string; text: string; url: string; media?: string[] };
export type XCard = { url: string; title: string; domain: string; video?: boolean; media?: string; read?: boolean };
export type XPost = { tr?: Told; lang?: string; id: string; text: string; at: number; likes: number; media?: string[]; video?: boolean; quote?: XQuote; card?: XCard };
export type Clip = { url: string; w?: number; h?: number };
export type List = { name: string; rows: string[][]; steps?: boolean };
export type Detail = Omit<Card, 'media'> & { updated: number; body: string; note: string; fields: Record<string, { v: string; src: string }>; media: (Pic & { ready: boolean; palette: string[]; mime: string | null; bytes: number | null; words: string | null })[]; page: boolean; busy: boolean; more?: boolean; guess?: boolean; own?: string; clip?: boolean; article?: { words: number; at: number } | null; keeping?: boolean; reading?: number | null; lines: string[]; linked: Card[]; books: Card[]; mentions: Card[]; writer?: string; data: { handle?: string; likes?: number; reposts?: number; replies?: number; many?: number; at?: number; posts?: XPost[]; plain?: boolean; comments?: { tr?: Told; lang?: string; id: string; name: string; handle: string; text: string; likes: number; reply?: string; pics?: number; media?: string[]; quote?: XQuote; card?: XCard }[]; media?: string[]; facts?: [string, string][]; lists?: List[]; clips?: Record<string, Clip>; blocked?: boolean; why?: string } };
export type Preview = { id: string; url: string; kind: string; title: string; author: string; text: string; source: string; posts: number; comments: number; replies?: number; has?: { name: string; n: number }[]; blocked?: boolean; why?: string; mends?: boolean; foreign?: string; plain?: boolean; clip?: boolean; kept?: boolean; shots: { kind: string; src: string; alt: string }[]; category: string | null; currents: string[]; existing: { id: string; deleted: boolean } | null };

type Shared = { url?: string; page?: string; text?: string; files?: { name: string; type: string; path: string }[] };
type Bridge = { postMessage: (m: unknown) => Promise<any> };
const bridge = (window as any).webkit?.messageHandlers?.tank as Bridge | undefined;
/** Running inside the iPhone app or its share menu. */
export const native = !!bridge;
export const ask = <T = any>(cmd: string, o: object = {}): Promise<T> => (bridge ? bridge.postMessage({ cmd, ...o }) : Promise.reject(new Error('Only in the app')));
/** A light tap you feel: when something is chosen or switched, a button does something, or something went well or wrong. */
export const buzz = (kind: 'select' | 'light' | 'tick' | 'ready' | 'success' | 'warning' | 'error') => { if (native) void ask('tap', { kind }).catch(() => {}); else if (kind !== 'ready') try { navigator.vibrate?.(kind === 'tick' ? 3 : kind === 'select' ? 6 : 12); } catch { /* not allowed yet */ } };
/** The app brings the bar of iOS along, so the interface draws none. */
export let server = '', token = '', shared: Shared | null = null, barred = false;
export async function connect() { if (!native) return; const c = await ask<{ server?: string; token?: string; shared?: Shared; bar?: boolean }>('config'); server = c.server ?? ''; token = c.token ?? ''; shared = c.shared ?? null; barred = !!c.bar; }
export async function remember(s: string, t: string) { server = s; token = t; if (native) await ask('remember', { server: s, token: t }); }

export class Failed extends Error { status: number; constructor(m: string, status = 0) { super(m); this.status = status; } }
declare const __APP__: string;
/** The version of this app, which can differ from the server's. Empty in a browser, where both are the same. */
export const APP = bridge ? __APP__ : '';
const num = (v: string) => { const m = v.match(/^v?(\d+)\.(\d+)\.(\d+)$/); return m ? Number(m[1]) * 1e10 + Number(m[2]) * 1e5 + Number(m[3]) : 0; };
/** Which side still has to be updated. */
export const behind = (theirs: string): '' | 'server' | 'app' => { const a = num(APP), b = num(theirs); return !a || !b || a === b ? '' : a > b ? 'server' : 'app'; };
const open = () => new Promise<IDBDatabase>((r, x) => { const q = indexedDB.open('tank', 1); q.onupgradeneeded = () => q.result.createObjectStore('get'); q.onsuccess = () => r(q.result); q.onerror = () => x(q.error); });
let base: Promise<IDBDatabase> | undefined;
const store = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void) => { const d = await (base ??= open()), t = d.transaction('get', mode), q = f(t.objectStore('get')); return new Promise<T | undefined>((r, x) => { t.oncomplete = () => r(q ? q.result : undefined); t.onerror = () => x(t.error); }); };
export const kept = { get: (k: string) => store<any>('readonly', (s) => s.get(k)).catch(() => undefined), put: (rows: [string, unknown][]) => store('readwrite', (s) => { for (const [k, v] of rows) s.put(v, k); }).catch(() => undefined), clear: () => store('readwrite', (s) => { s.clear(); }).catch(() => undefined) };

/** The last state of every entry this device was shown, for the menu that opens when you hold one. */
export const known = new Map<string, Card>();
const learn = (d: any) => { for (const l of [d?.items, d?.linked, d?.books, d?.mentions, [d?.risen], [d]]) if (Array.isArray(l)) for (const i of l) if (i?.id && typeof i.priority === 'number') known.set(i.id, i); return d; };
const hear = new Set<() => void>(); export let offline = false; export const onOffline = (f: () => void) => { hear.add(f); return () => { hear.delete(f); }; };
const setOffline = (v: boolean) => { if (v !== offline) { offline = v; hear.forEach((f) => f()); } };
export let signedOut: () => void = () => {}; export const onSignedOut = (f: () => void) => { signedOut = f; };

export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData, headers: Record<string, string> = {}; if (body !== undefined && !form) headers['content-type'] = 'application/json'; if (native && token) headers.authorization = `Bearer ${token}`;
  let r: Response;
  try { r = await fetch((native ? server : '') + path, { method, headers, body: body === undefined ? undefined : form ? body : JSON.stringify(body), credentials: native ? 'omit' : 'same-origin' }); }
  catch { setOffline(true); throw new Failed('No connection to your server'); }
  if ([502, 503, 504].includes(r.status) && !(r.headers.get('content-type') ?? '').includes('json')) { setOffline(true); throw new Failed('Your server is not answering'); }
  setOffline(false); const d = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401 && !/^\/api\/(login|setup|passkey\/login)/.test(path)) signedOut(); throw new Failed(d.error ?? `The server answered ${r.status}`, r.status); }
  return learn(d) as T;
}
/** What was shown a moment ago, so a page you come back to is there at once and is renewed quietly. */
export const warm = new Map<string, any>(); export const warmUp = (k: string, d: unknown) => { warm.delete(k); warm.set(k, d); if (warm.size > 60) warm.delete(warm.keys().next().value!); };
/** Reads fall back to the last copy on this device when there is no connection. */
export async function read<T = any>(path: string, key = path): Promise<T> {
  try { const d = await api<T>('GET', path); warmUp(key, d); void kept.put([[key, d]]); return d; }
  catch (e) { if (e instanceof Failed && !e.status) { const c = await kept.get(key); if (c) return learn(c) as T; } throw e; }
}
/** A page as this device got to see it, for when the site turns the server away. */
export type Page = { url: string; html: string; how: 'safari' | 'phone'; status?: number };
/** Lets the iPhone read a page. Only what describes it is sent on. */
export async function phone(url: string): Promise<Page | null> {
  if (!native) return null; const r = await ask<{ url: string; html: string; status: number }>('fetch', { url }).catch(() => null); if (!r) return null;
  const d = new DOMParser().parseFromString(r.html, 'text/html'); for (const x of d.querySelectorAll('script:not([type="application/ld+json"]), style, svg, iframe, template, link:not([rel=canonical], [rel~=icon], [rel^=apple-touch-icon])')) x.remove();
  return { url: r.url, status: r.status, how: 'phone', html: d.documentElement.outerHTML.slice(0, 1_500_000) };
}
/** The text of a page, as it was kept. */
export type Article = { id: string; html: string; md: string; words: number; author: string; lang: string; at: number };
/** Safari hands over a copy of the whole page behind what describes it. That part is large and only sent when the server got less. */
const COPY = /<template data-tank="article" data-words="(\d+)">/;
export const copied = (p?: Page) => Number(p?.html.match(COPY)?.[1] ?? 0);
export const brief = (p?: Page): Page | undefined => { const at = p?.html.search(COPY) ?? -1; return p && at >= 0 ? { ...p, html: p.html.slice(0, at) } : p; };
/** Keeps the text of an entry: the server first, then this iPhone. */
export async function keepText(id: string, url: string) {
  type R = { kept: boolean; why?: string; item: Detail }; const a = await api<R>('POST', `/api/items/${id}/article`); if (a.kept) return a;
  const page = await phone(url); return page ? await api<R>('POST', `/api/items/${id}/article`, { page }) : a;
}
/** Reads the page of an entry again: the server first, then this iPhone. */
export async function again(id: string, url: string | null) {
  type R = { read: boolean; why?: string; item: Detail }; const a = await api<R>('POST', `/api/items/${id}/reread`); if (a.read || !url) return a;
  const page = await phone(url); return page ? await api<R>('POST', `/api/items/${id}/reread`, { page }) : a;
}
let helping = false;
/** Brings the server what it could not get itself. Runs quietly while the app is open, a few at a time. */
export async function help(changed: () => void) {
  if (!native || helping) return; helping = true; let n = 0, last = ''; const rest = (ms = 1500) => new Promise((r) => setTimeout(r, ms));
  try {
    for (let round = 0; round < 10; round++) {
      const w = await api<{ pages: { id: string; url: string }[]; pics: { id: string; item: string; url: string }[] }>('GET', '/api/wanted');
      for (const p of w.pages) { const host = new URL(p.url).host; if (host === last) await rest(4500); last = host; const page = await phone(p.url); if (page) { if ((await api<{ read: boolean }>('POST', `/api/items/${p.id}/reread`, { page, quiet: true })).read) n++; } else await api('POST', `/api/wanted/${p.id}/missed`, { k: 'help' }); await rest(); }
      for (const p of w.pics) {
        const r = await ask<{ data: string; type: string }>('fetch', { url: p.url, picture: true }).catch(() => null);
        if (r) { const f = new FormData(); f.append('file', new File([Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0))], 'picture', { type: r.type })); await api('POST', `/api/media/${p.id}`, f).then(() => n++, () => {}); } else await api('POST', `/api/wanted/${p.item}/missed`, { k: 'seek' });
        await rest();
      }
      if (n) { n = 0; changed(); } if (!w.pages.length || document.hidden) break;
    }
  } catch { /* next time */ } finally { helping = false; if (n) changed(); }
}
export const pic = (id: string, s: 's' | 'm' | 'o' = 'm') => `/media/${id}?s=${s}`;
export const small = (u: string) => u.replace(/(pbs\.twimg\.com\/[^?]+)\?.*$/, '$1?name=small');
/** Pictures shown while choosing: files from this device, or the original address. */
export async function upload(files: File[]) { const f = new FormData(); files.forEach((x) => f.append('file', x, x.name || 'Picture')); return (await api<{ files: { id: string; kind: string; name: string }[] }>('POST', '/api/uploads', f)).files; }
export const label = () => { const u = navigator.userAgent; return native ? 'iPhone app' : `${/Firefox/.test(u) ? 'Firefox' : /Edg/.test(u) ? 'Edge' : /Chrome/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : 'Browser'} on ${/iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Mac/.test(u) ? 'Mac' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : 'Linux'}`; };
