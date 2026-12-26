import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { ask, connect, Failed, native, onSignedOut, server, shared, token, type Card } from './api.ts';
import { Door, onDoor } from './screens/door.tsx';
import { Inspector, Item } from './screens/item.tsx';
import { Category, Current, Index, Rules, Search, Trash } from './screens/lists.tsx';
import { Add, EditPlace, onAdd, onEdit, sharedInput } from './screens/picker.tsx';
import { Export, Import, Look, Settings } from './screens/settings.tsx';
import { Surface } from './screens/surface.tsx';
import { go, home, loadHome, n, syncOffline, touch, useHome, useRoute, useWide } from './state.ts';
import './style.css';
import { Circ, Empty, Flow, Ic, Se, Toast } from './ui.tsx';

type Given = { url?: string; text?: string; files?: File[] };
const at = (r: string, p: string) => (r === p ? { 'aria-current': 'page' as const } : {});
function Side({ r, open }: { r: string; open: () => void }) {
  const h = useHome(), link = (to: string, name: string, right: preact.ComponentChildren) => <a href={`#${to}`} {...at(r, to)}><span class="cut">{name}</span>{right}</a>;
  return <aside class="side" aria-label="Navigation"><div class="row between" style="padding:4px 0 0 12px"><Se s={29} l={1.03}>Tank</Se><Circ n="plus" label="Add" on={open} /></div><nav>{link('/', 'Surface', <span class="k num">{n(h.total)}</span>)}{link('/search', 'Search', null)}</nav>
    <nav><Se as="h2" s={21}>Categories</Se>{h.categories.map((c) => link(`/c/${c.id}`, c.name, <span class="k num">{n(c.count)}</span>))}</nav>{h.currents.length > 0 && <nav><Se as="h2" s={21}>Currents</Se>{h.currents.map((c) => link(`/u/${c.id}`, c.name, <Flow c={c} w={56} h={24} sw={1} color="var(--ink3)" />))}</nav>}<nav style="margin-top:auto">{link('/index', 'Edit categories', null)}{link('/settings', 'Settings', null)}</nav></aside>;
}
function App() {
  const r = useRoute(), wide = useWide(), [given, setGiven] = useState<Given | null>(null), [edit, setEdit] = useState(''), [sel, setSel] = useState<Card | null>(null), [, a, b, c] = r.split('?')[0].split('/'), top = !a, find = a === 'search', list = ['index', 'c', 'u'].includes(a);
  onAdd((g?: Given) => setGiven(g ?? {})); onEdit(setEdit); useHome();
  useEffect(() => { if (a === 'add') { const q = new URLSearchParams(r.split('?')[1] ?? ''); setGiven({ url: q.get('url') ?? undefined, text: q.get('text') ?? undefined }); go('/', true); } }, [r]);
  /* On a computer: paste or drop anything, anywhere. */
  useEffect(() => { const busy = (t: EventTarget | null) => (t as HTMLElement)?.closest?.('input, textarea, [role=dialog]'), p = (e: ClipboardEvent) => { if (busy(e.target) || document.querySelector('[role=dialog]')) return; const files = [...(e.clipboardData?.files ?? [])], text = e.clipboardData?.getData('text').trim(); if (files.length) setGiven({ files }); else if (text) setGiven({ text }); }, o = (e: DragEvent) => { if (e.dataTransfer?.types.some((t) => t === 'Files' || t === 'text/uri-list')) e.preventDefault(); }, d = (e: DragEvent) => { if (busy(e.target)) return; const files = [...(e.dataTransfer?.files ?? [])], url = e.dataTransfer?.getData('text/uri-list'); if (!files.length && !url) return; e.preventDefault(); setGiven(files.length ? { files } : { url }); }; addEventListener('paste', p); addEventListener('dragover', o); addEventListener('drop', d); return () => { removeEventListener('paste', p); removeEventListener('dragover', o); removeEventListener('drop', d); }; }, []);
  const page = top ? null : a === 'index' ? <Index /> : a === 'c' && c === 'rules' ? <Rules key={b} id={b} /> : a === 'c' ? <Category key={b} id={b} /> : a === 'u' ? <Current key={b} id={b} /> : a === 'i' ? <Item key={b} id={b} /> : find ? <Search /> : a === 'settings' ? <Settings /> : a === 'look' ? <Look /> : a === 'export' ? <Export /> : a === 'import' ? <Import /> : a === 'trash' ? <Trash /> : null, foot = top || find || list || a === 'i';
  return <div class="shell">{wide && <Side r={r} open={() => setGiven({})} />}<main class="mainpart"><Surface away={!top} on={wide ? (i) => (sel?.id === i.id ? go(`/i/${i.id}`) : setSel(i)) : undefined} picked={wide ? sel?.id : undefined} first={(i) => setSel((s) => s ?? i)} />{page}
    {foot && !(a === 'c' && c) && <div class="foot"><nav aria-label="Main"><a href="#/" aria-label="Surface" {...(top && { 'aria-current': 'page' })}><Ic n="surface" /></a><a href="#/index" aria-label="Categories and currents" {...(list && { 'aria-current': 'page' })}><Ic n="index" /></a><a href="#/search" aria-label="Search" {...(find && { 'aria-current': 'page' })}><Ic n="search" /></a></nav><button type="button" class="add" aria-label="Add" onClick={() => setGiven({})}><Ic n="plus" s={24} /></button></div>}</main>
    {wide && top && sel && <Inspector id={sel.id} />}{given && <Add given={given} close={() => setGiven(null)} />}{edit && <EditPlace id={edit} close={() => setEdit('')} />}</div>;
}
/** What the iPhone share menu shows: only the picker. */
function Share() {
  const [g, set] = useState<Given | null>(null), [err, fail] = useState(''), end = (saved: boolean) => void ask('done', { saved });
  useEffect(() => { sharedInput().then((x) => set(x ?? {}), () => fail('This could not be read')); }, []);
  return <div class="plain" style="height:100%">{err ? <Empty a={err} /> : g && <Add given={g} close={() => end(false)} done={() => end(true)} />}</div>;
}
function Root() {
  const [s, set] = useState<'wait' | 'door' | 'in' | string>('wait'), share = !!shared;
  const start = () => { if (native && (!server || !token)) return set(share ? 'Open Tank and sign in first. Then share again.' : 'door'); loadHome().then(() => { set('in'); if (!share) void syncOffline(); }, (e) => set(e instanceof Failed && e.status === 401 ? (share ? 'Open Tank and sign in first. Then share again.' : 'door') : e.message)); };
  useEffect(() => { onSignedOut(() => set('door')); onDoor(() => set('door')); start(); const f = () => { if (!document.hidden && home) void syncOffline(); }; document.addEventListener('visibilitychange', f); (window as any).tankOpen = (url: string) => { location.hash = `/add?url=${encodeURIComponent(url)}`; }; (window as any).tankWake = () => touch(); return () => document.removeEventListener('visibilitychange', f); }, []);
  const body = s === 'wait' ? null : s === 'door' ? <Door open={start} /> : s === 'in' && home ? share ? <Share /> : <App /> : s === 'in' ? null : <div class="shell" style="display:flex;align-items:center;justify-content:center"><Empty a={share ? 'Not signed in' : 'Tank cannot be reached'} b={s}><button type="button" class="pill s" style="margin-top:12px" onClick={() => (share ? void ask('done', { saved: false }) : start())}>{share ? 'Close' : 'Try again'}</button></Empty></div>;
  return <>{body}<Toast /></>;
}
if (!native && 'serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('./sw.js').catch(() => {});
connect().catch(() => {}).then(() => render(<Root />, document.getElementById('app')!));
