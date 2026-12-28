import { useEffect, useReducer, useRef, useState } from 'preact/hooks';
import { api, buzz, kept, native, ask, offline, onOffline, read, warm, warmUp, type Category, type Current, type Home, type Prefs } from './api.ts';

export let home: Home | null = null;
const watch = new Set<() => void>(); const tell = () => watch.forEach((f) => f());
export const useHome = () => { const [, r] = useReducer((n: number) => n + 1, 0); useEffect(() => { const f = () => r(0); watch.add(f); return () => { watch.delete(f); }; }, []); return home!; };
export async function loadHome() { home = await read<Home>('/api/home'); dress(home.prefs); tell(); return home; }
export const dropHome = () => { home = null; warm.clear(); tell(); };
export const category = (id: string | null) => home?.categories.find((c) => c.id === id) as Category | undefined;
export const current = (id: string) => home?.currents.find((c) => c.id === id) as Current | undefined;
/** Where something lives, without the place you are looking at. */
export const placeOf = (i: { category: string | null; currents: string[] }, here: string[] = []) => [i.category, ...i.currents].filter((x): x is string => !!x && !here.includes(x)).map((x) => (category(x) ?? current(x))?.name).filter(Boolean).join(', ');

/** Screens listen here to refetch after something was saved, moved or deleted. */
let stamp = 0; const changed = new Set<() => void>();
export const touch = () => { stamp++; changed.forEach((f) => f()); void loadHome().catch(() => {}); };
export const useStamp = () => { const [s, set] = useState(stamp); useEffect(() => { const f = () => set(stamp); changed.add(f); return () => { changed.delete(f); }; }, []); return s; };
export const useOffline = () => { const [o, set] = useState(offline); useEffect(() => onOffline(() => set(offline)), []); return o; };
export function useLoad<T>(path: string | null, key?: string) {
  const k = key ?? path ?? '', s = useStamp(), [d, put] = useState<T | null>(() => warm.get(k) ?? null), [err, fail] = useState(''), at = useRef(path), set = (v: T) => { warmUp(k, v); put(v); };
  useEffect(() => { if (!path) return; let on = true; if (at.current !== path) { at.current = path; put(warm.get(k) ?? null); } fail(''); read<T>(path, key).then((v) => on && set(v), (e) => on && fail(e.message)); return () => { on = false; }; }, [path, s]);
  return { d, err, set };
}

// ---------- look
const dark = matchMedia('(prefers-color-scheme: dark)'); let worn: Prefs = { tone: 'dark', font: 'selectric', fontName: '' }; let face: FontFace | null = null, faceOf = '';
export function dress(p: Prefs) {
  worn = p; const r = document.documentElement, light = p.tone === 'light' || (p.tone === 'system' && !dark.matches); r.dataset.tone = light ? 'light' : 'dark'; r.dataset.font = p.font;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', light ? '#efefef' : '#282828'); if (native) void ask('tone', { tone: p.tone }).catch(() => {}); try { localStorage.setItem('tank.look', JSON.stringify(p)); } catch { /* private mode */ }
  if (p.font === 'own' && faceOf !== p.fontName) { faceOf = p.fontName; const f = new FontFace('Own', `url(/api/font?${encodeURIComponent(p.fontName)})`); f.load().then(() => { if (face) document.fonts.delete(face); face = f; document.fonts.add(f); }, () => { faceOf = ''; }); }
}
dark.addEventListener('change', () => dress(worn)); try { const l = localStorage.getItem('tank.look'); if (l) dress(JSON.parse(l)); } catch { /* first visit */ }
export async function setPrefs(p: Partial<Prefs>) { if (home) home.prefs = { ...home.prefs, ...p }; dress(home!.prefs); tell(); await api('PATCH', '/api/prefs', p); }

// ---------- where we are
/* Every page notes how deep it lies, so going back is told apart from going on. */
let deep: number = history.state?.n ?? 0, swap = false, tapped = false; if (history.state?.n === undefined) history.replaceState({ n: 0 }, '');
export const go = (h: string, replace = false) => { if (replace) { swap = true; location.replace('#' + h); } else location.hash = h; };
export const back = (to = '/') => { if (deep > 0) { tapped = true; history.back(); } else go(to, true); };
/** Swiping back shows a picture of the page that is already complete. Only then nothing fades in. */
export let swiped = false;
export function useRoute() { const f = () => decodeURI(location.hash.slice(1)) || '/', [r, set] = useState(f); useEffect(() => { const h = () => { const n = history.state?.n; if (n === undefined) { if (!swap) deep++; history.replaceState({ n: deep }, ''); swiped = false; } else { swiped = !tapped; deep = n; } swap = tapped = false; set(f()); }; addEventListener('hashchange', h); return () => removeEventListener('hashchange', h); }, []); return r; }
/** Notes something about the page you are on, for when you come back to it. */
export const pin = (p: Record<string, unknown>) => { try { history.replaceState({ ...history.state, ...p }, ''); } catch { /* too many in a short time */ } };
export const pinned = <T,>(k: string) => history.state?.[k] as T | undefined;
export const useWide = () => { const q = matchMedia('(min-width: 1080px)'), [w, set] = useState(q.matches); useEffect(() => { const f = () => set(q.matches); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, []); return w; };

// ---------- short messages
type Note = { text: string; act?: { label: string; go: () => void } }; let note: Note | null = null, timer = 0; const noteWatch = new Set<() => void>();
export const say = (text: string, act?: Note['act']) => { note = { text, act }; noteWatch.forEach((f) => f()); clearTimeout(timer); timer = window.setTimeout(() => { note = null; noteWatch.forEach((f) => f()); }, act ? 6000 : 3200); };
export const useNote = () => { const [n, set] = useState(note); useEffect(() => { const f = () => set(note); noteWatch.add(f); return () => { noteWatch.delete(f); }; }, []); return n; };
export const oops = (e: unknown) => { buzz('error'); say((e as Error)?.message ?? 'That did not work'); };

// ---------- keep offline
let syncing = false;
export async function syncOffline(force = false) {
  if (!home || syncing || offline) return; const any = home.categories.some((c) => c.rules.offline) || home.currents.some((c) => c.offline), at = Number(localStorage.getItem('tank.synced') ?? 0); if (!force && (!any || Date.now() - at < 3_600_000)) return;
  syncing = true;
  try {
    const media: string[] = [], texts: { id: string; at: number }[] = []; for (let o = 0, total = 1; o < total; o += 100) { const d = await api<{ total: number; items: any[] }>('GET', `/api/offline?offset=${o}`); total = d.total; await kept.put(d.items.map((i) => [`/api/items/${i.id}`, i])); for (const i of d.items) if (i.article) texts.push({ id: i.id, at: i.article.at }); for (const i of d.items) for (const m of i.media) if (m.ready && m.kind === 'image') media.push(m.id); }
    for (const k of texts) { const path = `/api/items/${k.id}/article`, was = await kept.get(path); const t = was?.at === k.at ? was : await api('GET', path); if (t !== was) await kept.put([[path, t]]); for (const m of t.pics ?? []) media.push(m.id); }
    for (const c of home.categories.filter((x) => x.rules.offline)) for (const p of ['', '&pics=1', '&pics=all']) await read(`/api/items?category=${c.id}${p}&limit=500`); for (const c of home.currents.filter((x) => x.offline)) for (const p of ['', '&pics=1', '&pics=all']) await read(`/api/items?current=${c.id}${p}&limit=500`);
    if (native) await ask('keep', { media });
    else if ('caches' in window) { const c = await caches.open('tank-keep'), want = new Set(media.flatMap((m) => [`/media/${m}?s=s`, `/media/${m}?s=m`])), have = new Set((await c.keys()).map((k) => { const u = new URL(k.url); return u.pathname + u.search; })); for (const k of have) if (!want.has(k)) await c.delete(k); for (const w of want) if (!have.has(w)) await c.add(w).catch(() => {}); }
    localStorage.setItem('tank.synced', String(Date.now()));
  } catch { /* next time */ } finally { syncing = false; }
}

// ---------- words
export const n = (v: number) => v.toLocaleString('en-US');
export const count = (v: number, one: string, many = one + 's') => `${n(v)} ${v === 1 ? one : many}`;
/** How long it takes to read that many words. */
export const minutes = (words: number) => { const m = Math.max(1, Math.round(words / 230)); return m < 90 ? `${m} min` : `${Math.round(m / 30) / 2} h`; };
export const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const names = new Intl.DisplayNames(['en'], { type: 'language' });
/** A language by its name. */
export const spoken = (code: string) => { try { return names.of(code) ?? code; } catch { return code; } };
export const PRIORITY = ['High', 'Middle', 'Low', 'No'];
export const bytes = (b: number) => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b > 1e6 ? `${Math.round(b / 1e6)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
