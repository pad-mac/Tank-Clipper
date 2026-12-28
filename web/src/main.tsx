import { render } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ask, barred, buzz, connect, Failed, help, native, onSignedOut, server, shared, token, type Card } from './api.ts';
import { Door, onDoor } from './screens/door.tsx';
import { HeldMenu } from './held.tsx';
import { Inspector, Item } from './screens/item.tsx';
import { Categories, Category, Current, Currents, Rules, Search, Trash } from './screens/lists.tsx';
import { Add, EditPlace, onAdd, onEdit, sharedInput } from './screens/picker.tsx';
import { Reading } from './screens/read.tsx';
import { Export, Import, Languages, Look, Reads, Settings } from './screens/settings.tsx';
import { Surface } from './screens/surface.tsx';
import { stop, usePicks } from './select.ts';
import { Selecting } from './selecting.tsx';
import { go, home, loadHome, n, syncOffline, touch, useHome, useRoute, useWide } from './state.ts';
import './style.css';
import { Circ, Empty, Flow, Ic, Se, Toast } from './ui.tsx';

type Given = { url?: string; text?: string; files?: File[] };
const at = (r: string, p: string) => (r === p ? { 'aria-current': 'page' as const } : {});
function Side({ r, open }: { r: string; open: () => void }) {
  const h = useHome(), link = (to: string, name: string, right: preact.ComponentChildren) => <a href={`#${to}`} {...at(r, to)}><span class="cut">{name}</span>{right}</a>;
  return <aside class="side" aria-label="Navigation"><div class="row between" style="padding:4px 0 0 12px"><Se s={29} l={1.03}>Tank</Se><Circ n="plus" label="Add" on={open} /></div><nav>{link('/', 'Surface', <span class="k num">{n(h.total)}</span>)}{link('/search', 'Search', null)}</nav>
    <nav><Se as="h2" s={21}>Categories</Se>{h.categories.map((c) => link(`/c/${c.id}`, c.name, <span class="k num">{n(c.count)}</span>))}</nav>{h.currents.length > 0 && <nav><Se as="h2" s={21}>Currents</Se>{h.currents.map((c) => link(`/u/${c.id}`, c.name, <Flow c={c} w={56} h={24} calm />))}</nav>}<nav style="margin-top:auto">{link('/index', 'Edit categories', null)}{link('/currents', 'Edit currents', null)}{link('/settings', 'Settings', null)}</nav></aside>;
}
/** The bar of iOS lies over the page. It is told what is open, and steps aside for whatever covers the page. */
function useBar(show: boolean, at: string, go: (to: string) => void) {
  const over = document.getElementById('over')!, [covered, cover] = useState(over.childElementCount > 0); (window as any).tankBar = go;
  useEffect(() => { if (!barred) return; const f = () => cover(over.childElementCount > 0), o = new MutationObserver(f); o.observe(over, { childList: true }); f(); return () => { o.disconnect(); void ask('bar', { show: false }).catch(() => {}); }; }, []);
  useEffect(() => { told = { show: show && !covered, at, covered }; tell(); }, [show, covered, at]);
}
let told = {}, low = false; const tell = () => { if (barred) void ask('bar', { ...told, low }).catch(() => {}); };
/** Slides the bottom menu out of the way, and back. */
const tuck = (on: boolean) => { if (on === low) return; low = on; document.documentElement.toggleAttribute('data-low', on); tell(); };
/* Reading on hides it, going back a little brings it. Only what your fingers do counts, not where the app itself scrolls to. */
let roams = false, finger = false, was: number | null = null, run = 0;
const roam = (on: boolean) => { roams = on; finger = false; was = null; tuck(false); };
addEventListener('touchstart', (e) => { finger = e.touches.length === 1 && !!(e.target as HTMLElement).closest?.('.screen, .gauge'); was = null; run = 0; }, { capture: true, passive: true });
addEventListener('wheel', () => { finger = true; }, { capture: true, passive: true });
document.addEventListener('scroll', (e) => {
  const el = e.target as HTMLElement; if (!roams || !el.classList?.contains('screen')) return; const far = el.scrollHeight - el.clientHeight, y = Math.min(far, Math.max(0, el.scrollTop)), by = was === null ? 0 : y - was; was = y;
  if (y < 8) return tuck(false); if (!finger || far < 160 || !by) return; run = by > 0 === run > 0 ? run + by : by; if (run > 28 && y > 60) tuck(true); else if (run < -20) tuck(false);
}, { capture: true, passive: true });
/** Back to the beginning of the page: by tapping its place again, or the clock. */
const rise = () => { const el = [...document.querySelectorAll('.screen')].at(-1); el?.scrollTo({ top: 0, behavior: el.scrollTop < 6000 ? 'smooth' : 'auto' }); return el; };
(window as any).tankTop = () => { if (!document.getElementById('over')!.childElementCount) rise(); };
function App() {
  const came = useRef(false), picking = usePicks().on, r = useRoute(), wide = useWide(), [given, setGiven] = useState<Given | null>(null), [edit, setEdit] = useState(''), [sel, setSel] = useState<Card | null>(null), [, a, b, c] = r.split('?')[0].split('/'), top = !a, find = a === 'search', cats = a === 'index' || a === 'c', curs = a === 'currents' || a === 'u', list = cats || curs;
  onAdd((g?: Given) => setGiven(g ?? {})); onEdit(setEdit); const tucks = !!useHome().prefs.tuck && !wide && (top || a === 'i' || (a === 'c' && !c) || a === 'u'); useLayoutEffect(() => roam(tucks), [r, tucks]);
  useEffect(() => { if (a === 'add') { const q = new URLSearchParams(r.split('?')[1] ?? ''); setGiven({ url: q.get('url') ?? undefined, text: q.get('text') ?? undefined }); came.current = true; go('/', true); } else if (came.current) came.current = false; else { setGiven(null); setEdit(''); } }, [r]);
  /* On a computer: paste or drop anything, anywhere. */
  useEffect(() => { const busy = (t: EventTarget | null) => (t as HTMLElement)?.closest?.('input, textarea, [role=dialog]'), p = (e: ClipboardEvent) => { if (busy(e.target) || document.querySelector('[role=dialog]')) return; const files = [...(e.clipboardData?.files ?? [])], text = e.clipboardData?.getData('text').trim(); if (files.length) setGiven({ files }); else if (text) setGiven({ text }); }, o = (e: DragEvent) => { if (e.dataTransfer?.types.some((t) => t === 'Files' || t === 'text/uri-list')) e.preventDefault(); }, d = (e: DragEvent) => { if (busy(e.target)) return; const files = [...(e.dataTransfer?.files ?? [])], url = e.dataTransfer?.getData('text/uri-list'); if (!files.length && !url) return; e.preventDefault(); setGiven(files.length ? { files } : { url }); }; addEventListener('paste', p); addEventListener('dragover', o); addEventListener('drop', d); return () => { removeEventListener('paste', p); removeEventListener('dragover', o); removeEventListener('drop', d); }; }, []);
  const page = top ? null : a === 'index' ? <Categories /> : a === 'currents' ? <Currents /> : a === 'c' && c === 'rules' ? <Rules key={b} id={b} /> : a === 'c' ? <Category key={b} id={b} /> : a === 'u' ? <Current key={b} id={b} /> : a === 'i' && c === 'text' ? <Reading key={`t:${b}`} id={b} /> : a === 'i' ? <Item key={b} id={b} at={new URLSearchParams(r.split('?')[1] ?? '').get('at') ?? undefined} /> : find ? <Search /> : a === 'settings' ? <Settings /> : a === 'look' ? <Look /> : a === 'languages' ? <Languages /> : a === 'export' ? <Export /> : a === 'import' ? <Import /> : a === 'reads' ? <Reads /> : a === 'trash' ? <Trash /> : null, foot = (top || find || list || a === 'i') && !(a === 'c' && c) && !picking; useLayoutEffect(() => stop, [r]);
  /* Tapping the place you are in leads back to its beginning. */
  useBar(foot && !wide, top ? 'surface' : cats ? 'categories' : curs ? 'currents' : find ? 'search' : '', (to) => { if (to === 'add') return setGiven({}); const hash = { surface: '/', categories: '/index', currents: '/currents', search: '/search' }[to] ?? '/'; if (r !== hash) return go(hash); const el = rise(); if (find) el?.querySelector('input')?.focus({ preventScroll: true }); });
  return <div class="shell">{wide && <Side r={r} open={() => setGiven({})} />}<main class="mainpart"><Surface away={!top} on={wide ? (i) => (sel?.id === i.id ? go(`/i/${i.id}`) : setSel(i)) : undefined} picked={wide ? sel?.id : undefined} first={(i) => setSel((s) => s ?? i)} />{page}<Selecting />
    {foot && !barred && <div class="foot"><nav aria-label="Main"><a href="#/" aria-label="Surface" {...(top && { 'aria-current': 'page' })}><Ic n="surface" /></a><a href="#/index" aria-label="Categories" {...(cats && { 'aria-current': 'page' })}><Ic n="categories" /></a><a href="#/currents" aria-label="Currents" {...(curs && { 'aria-current': 'page' })}><Ic n="currents" /></a><a href="#/search" aria-label="Search" {...(find && { 'aria-current': 'page' })}><Ic n="search" /></a></nav><button type="button" class="add" aria-label="Add" onClick={() => setGiven({})}><Ic n="plus" s={24} /></button></div>}</main>
    {wide && top && sel && <Inspector id={sel.id} />}{given && <Add given={given} close={() => setGiven(null)} />}{edit && <EditPlace id={edit} close={() => setEdit('')} />}</div>;
}
/** What the iPhone share menu shows: only the picker. */
function Share() {
  const [g, set] = useState<Given | null>(null), [err, fail] = useState(''), end = (saved: boolean) => void ask('done', { saved });
  useEffect(() => { document.documentElement.dataset.share = ''; sharedInput().then((x) => set(x ?? {}), () => fail('This could not be read')); }, []);
  return <div style="height:100%">{err ? <Empty a={err} /> : g && <Add given={g} close={() => end(false)} done={() => end(true)} />}</div>;
}
function Root() {
  const [s, set] = useState<'wait' | 'door' | 'in' | string>('wait'), share = !!shared;
  const start = () => { if (native && (!server || !token)) return set('door'); loadHome().then(() => { set('in'); if (!share) { void syncOffline(); setTimeout(() => void help(touch), 4000); } }, (e) => set(e instanceof Failed && e.status === 401 ? 'door' : e.message)); };
  useEffect(() => { onSignedOut(() => set('door')); onDoor(() => set('door')); start(); const f = () => { if (!document.hidden && home) { void syncOffline(); if (!share) void help(touch); } }; document.addEventListener('visibilitychange', f); (window as any).tankOpen = (url: string) => { location.hash = `/add?url=${encodeURIComponent(url)}`; }; return () => document.removeEventListener('visibilitychange', f); }, []);
  const body = s === 'wait' ? null : s === 'door' ? <Door open={start} share={share} /> : s === 'in' && home ? share ? <Share /> : <App /> : s === 'in' ? null : <div class="shell" style="display:flex;align-items:center;justify-content:center"><Empty a="Tank cannot be reached" b={s}><button type="button" class="pill s" style="margin-top:12px" onClick={start}>Try again</button></Empty></div>;
  return <>{body}<HeldMenu /><Toast /></>;
}
if (!native && 'serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('./sw.js').catch(() => {});
/* One place decides which taps are felt: choosing and switching, and buttons that do something. Opening an entry stays silent. */
document.addEventListener('click', (e) => { const el = (e.target as HTMLElement).closest?.<HTMLButtonElement>('button, a'); if (!el || el.disabled) return; if (el.matches('[aria-pressed], [role=switch], [role=tab], .hit, .foot nav a')) buzz('select'); else if (el.matches('.pill, .add, .circ, .ghost, button.line')) buzz('light'); }, true);
connect().catch(() => {}).then(() => render(<Root />, document.getElementById('app')!));
