import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { api, brief, buzz, copied, native, phone, read, shared, small, upload, type Detail, type Page, type Preview } from '../api.ts';
import { count, go, home, n, oops, PRIORITY, say, spoken, touch, useHome } from '../state.ts';
import { Circ, Ic, Se, Sheet, Site } from '../ui.tsx';

/** Opens the picker for something that is already saved. */
let opener: (i: string) => void = () => {}; export const edit = (i: string) => opener(i); export const onEdit = (f: typeof opener) => { opener = f; };
type Given = { url?: string; page?: Page; text?: string; files?: File[] };
let adder: (g?: Given) => void = () => {}; export const add = (g?: Given) => adder(g); export const onAdd = (f: typeof adder) => { adder = f; };

export type Place = { category: string | null; currents: string[]; priority: number; split: boolean; images: number[]; comments?: number | 'all'; plain?: boolean; article?: boolean };
type Shot = { src: string; alt: string; video?: boolean };
type Option = { id: string; name: string; k: 'cat' | 'cur' };
const NEW = 'new:'; const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** New names are only created once you save. */
async function settle(p: Place): Promise<Place> {
  const make = async (kind: string, id: string) => (id.startsWith(NEW) ? (await api<{ id: string }>('POST', `/api/${kind}`, { name: id.slice(4) })).id : id);
  const category = p.category && (await make('categories', p.category)), currents: string[] = []; for (const c of p.currents) currents.push(await make('currents', c)); return { ...p, category, currents };
}

/** The mark of a priority: a dot above, on or below the surface, or sunk without weight. */
const Level = ({ i }: { i: number }) => <svg aria-hidden="true" width="16" height="20" viewBox="0 0 16 20"><rect x="1" y="9.5" width="14" height="1" rx=".5" fill="currentColor" />{i < 3 ? <circle cx="8" cy={[4.5, 10, 15.5][i]} r="3" fill="currentColor" /> : <circle cx="8" cy="15.5" r="2.4" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".55" />}</svg>;
/** One thing to switch on or off, no larger than its words. */
const Opt = ({ on, set, children, label }: { on: boolean; set: (v: boolean) => void; children: preact.ComponentChildren; label?: string }) => <button type="button" class="opt" aria-pressed={on} aria-label={label} onClick={() => set(!on)}>{children}</button>;
/** Less than this is not worth calling a text. */
const SHORT = 120;

/* Some sites hand out only a few pictures at once. One more try, then the place stays empty. */
const again = (i: HTMLImageElement) => { if (i.dataset.again) { i.style.visibility = 'hidden'; return; } i.dataset.again = '1'; const u = i.src; setTimeout(() => { if (i.src === u) i.src = u; }, 1500); };
export function Picker({ title, source, shots, loading, start, saving, save, close, isPost, note, replies = 0, foreign, plain: asIs, words }: { title: string; source: string; shots: Shot[]; loading?: boolean; start: { category: string | null; currents: string[]; priority: number }; saving: string; save: (p: Place) => Promise<void>; close: () => void; isPost?: boolean; note?: string; replies?: number; foreign?: string; plain?: boolean; words?: number | null }) {
  const h = useHome(), [cat, setCat] = useState(start.category), [curs, setCurs] = useState(start.currents), [open, setOpen] = useState<'cat' | 'cur'>(start.category ? 'cur' : 'cat'), [q, setQ] = useState(''), [pr, setPr] = useState(start.priority), [off, setOff] = useState<Set<number>>(new Set()), [split, setSplit] = useState(true), [many, setMany] = useState<number | 'all'>(20), [tr, setTr] = useState<boolean>(), [text, setText] = useState(false), [more, setMore] = useState<'' | 'said' | 'prio'>(''), [busy, setBusy] = useState(false), touched = useRef(false), list = useRef<HTMLDivElement>(null);
  /* The suggestion arrives a moment later. Never move a choice that was already made. */
  useEffect(() => { if (touched.current) return; setCat(start.category); setCurs(start.currents); setOpen(start.category ? 'cur' : 'cat'); }, [start.category, start.currents.join()]);
  /* What was unfolded folds again with the next tap anywhere else. */
  useEffect(() => { if (!more) return; const f = (e: Event) => { if (!(e.target as HTMLElement).closest('[data-more]')) setMore(''); }; addEventListener('pointerdown', f, true); return () => removeEventListener('pointerdown', f, true); }, [more]);
  const all = useMemo<Option[]>(() => { const c: Option[] = h.categories.map((x) => ({ id: x.id, name: x.name, k: 'cat' })), u: Option[] = [...h.currents].sort((a, b) => b.last - a.last).map((x) => ({ id: x.id, name: x.name, k: 'cur' })); if (cat?.startsWith(NEW)) c.unshift({ id: cat, name: cat.slice(4), k: 'cat' }); for (const x of curs) if (x.startsWith(NEW)) u.unshift({ id: x, name: x.slice(4), k: 'cur' }); return [...c, ...u]; }, [h, cat, curs]);
  const type = h.categories.find((c) => c.id === cat)?.type, rules = h.categories.find((c) => c.id === cat)?.rules, name = (id: string) => all.find((o) => o.id === id)?.name ?? '', picked = shots.map((_, i) => i).filter((i) => !off.has(i));
  useEffect(() => { if (type === 'books') setSplit(rules?.split !== false); }, [type]);
  const has = (o: Option) => (o.k === 'cat' ? cat === o.id : curs.includes(o.id)), needle = plain(q.trim()), at = (o: Option) => plain(o.name).indexOf(needle);
  const pick = (o: Option) => { touched.current = true; setQ(''); if (o.k === 'cat') { setCat(cat === o.id ? null : o.id); setOpen(cat === o.id ? 'cat' : 'cur'); } else { setCurs(has(o) ? curs.filter((x) => x !== o.id) : [...curs, o.id]); setOpen('cur'); } list.current?.scrollTo(0, 0); };
  const hits = needle ? all.filter((o) => at(o) >= 0).sort((a, b) => at(a) - at(b) || Number(b.k === open) - Number(a.k === open)) : all.filter((o) => o.k === open).sort((a, b) => Number(has(b)) - Number(has(a)));
  const fresh = needle && !all.some((o) => o.k === open && plain(o.name) === needle) ? { id: NEW + q.trim(), name: q.trim(), k: open } as Option : null, first = hits[0] ?? fresh, canSplit = type === 'books' && picked.length > 0 && !!isPost && saving !== 'Move', readable = words !== undefined && !(words !== null && words < SHORT), translate = tr ?? !asIs;
  const slot = (k: 'cat' | 'cur', label: string, vals: string[], none: string) => <button type="button" role="tab" aria-selected={open === k} onClick={() => { setOpen(k); setQ(''); }}><span style="font-size:12px;line-height:16px;color:var(--ink3)">{label}</span><span class="row" style="gap:8px;max-width:100%"><Se class="cut" style={vals.length ? '' : 'color:var(--ink3)'}>{vals[0] ?? none}</Se>{vals.length > 1 && <span class="k2 num" style="flex:none;font-size:13px">+{vals.length - 1}</span>}</span></button>;
  const submit = async () => { setBusy(true); try { await save(await settle({ category: cat, currents: curs, priority: pr, split: canSplit && split, images: picked, ...(many !== 20 && { comments: many }), ...(foreign && !translate && { plain: true }), ...(readable && text && { article: true }) })); } catch (e) { oops(e); setBusy(false); } };
  const whole = picked.length === shots.length, opts = [
    canSplit && <Opt key="split" on={split} set={setSplit}>Split into {count(picked.length, 'book')}</Opt>,
    shots.length > 1 && <Opt key="pics" on={whole} label={whole ? 'Leave out all images' : 'Take all images'} set={(v) => setOff(v ? new Set() : new Set(shots.map((_, i) => i)))}>{whole ? count(shots.length, 'image') : `${picked.length || 'None'} of ${count(shots.length, 'image')}`}</Opt>,
    replies > 20 && <button key="said" type="button" class="opt set" data-more aria-expanded="false" onClick={() => setMore('said')}>{many === 'all' ? `${n(Math.min(1500, replies))} comments` : `${many} comments`}</button>,
    foreign && <Opt key="tr" on={translate} set={setTr}>Translate {spoken(foreign)}</Opt>,
    readable && <Opt key="text" on={text} set={setText}>Full text{!!words && <i>{Math.max(1, Math.round(words / 230))} min</i>}</Opt>,
  ].filter(Boolean), brisk = !!note && note.length < 60;
  return <Sheet close={close} full>
    <div class="row" style="gap:12px;flex:none;padding-bottom:4px"><div class="col grow" style="gap:4px"><Se s={19} l={1.21} as="h1"><span style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">{title}</span></Se>{source && <span class="k"><Site s={source.split(', ')[0]}>{source.slice(source.split(', ')[0].length)}</Site></span>}{brisk && <span class="k calm" style="line-height:1.35">{note}</span>}</div><Circ n="close" label="Close" on={close} /></div>
    {(shots.length > 0 || loading) && <div class={`shots calm${shots.length > 4 ? ' reel' : ''}`}>{loading && !shots.length ? [0, 1, 2, 3].map(() => <i class="wait" style="aspect-ratio:1;border-radius:14px;background:var(--panel2)" />) : shots.map((s, i) => <button type="button" aria-pressed={!off.has(i)} aria-label={s.alt || `Picture ${i + 1}`} onClick={() => { const o = new Set(off); o.has(i) ? o.delete(i) : o.add(i); setOff(o); }}><img src={s.src} alt="" referrerpolicy="no-referrer" onError={(e) => again(e.currentTarget)} />{s.video && <i class="play" />}<span><Ic n="check" s={16} w={2.4} /></span></button>)}</div>}
    {more === 'said' ? <div class="opts calm" data-more><div class="few" role="group" aria-label="Comments to save"><span class="k">Comments</span>{[20, 50, 100, 'all' as const].filter((v) => v === 'all' || v < replies).map((v) => <button type="button" class="num" aria-pressed={many === v} onClick={() => { setMany(v); setMore(''); }}>{v === 'all' ? `All ${n(Math.min(1500, replies))}` : v}</button>)}</div></div>
      : loading && !opts.length ? <div class="opts calm">{[96, 132].map((w) => <i class="wait" style={`flex:none;width:${w}px;height:36px;border-radius:18px;background:var(--panel)`} />)}</div> : opts.length > 0 && <div class="opts calm">{opts}</div>}
    {note && !brisk && <p class="k calm" style="flex:none;line-height:1.45">{note}</p>}
    <div class="place" role="tablist" aria-label="Where to save">{slot('cat', 'Category', cat ? [name(cat)] : [], 'None yet')}<div class="mid" />{slot('cur', 'Currents', curs.map(name), 'None')}</div>
    <label class="field" style="flex:none"><Ic n="search" s={20} /><span class="hide">Find or create a category or current</span><input type="text" value={q} placeholder="Find or create" autocomplete="off" autocapitalize="sentences" enterkeyhint="done" onInput={(e) => setQ(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (needle && first) pick(first); else if (!needle) (e.currentTarget as HTMLElement).blur(); } }} /></label>
    <div ref={list} class="col grow hits">{hits.map((o) => { const i = needle ? at(o) : 0, on = has(o); return <button type="button" key={o.id} class={`hit${needle && o === first ? ' first' : ''}`} aria-pressed={on} onClick={() => pick(o)}><span class="cut" style="white-space:pre">{o.name.slice(0, i)}<em>{o.name.slice(i, i + needle.length)}</em>{o.name.slice(i + needle.length)}</span><span class="row tiny" style="gap:8px;flex:none">{needle ? (o.k === 'cat' ? 'Category' : 'Current') : ''}{on && <span style="color:var(--ink)"><Ic n="check" s={20} w={2} /></span>}</span></button>; })}
      {fresh && <button type="button" class={`hit${fresh === first ? ' first' : ''}`} onClick={() => pick(fresh)}><span class="cut">Create <em>{fresh.name}</em></span><span class="tiny" style="flex:none">{open === 'cat' ? 'New category' : 'New current'}</span></button>}
      {!hits.length && !fresh && <p class="k" style="padding:12px 16px;line-height:1.45">Type a name to create your first {open === 'cat' ? 'category' : 'current'}.</p>}</div>
    <div class="end"><div class={`prio${more === 'prio' ? ' open' : ''}`} role="group" aria-label="Priority" data-more>{PRIORITY.map((p, i) => <button type="button" aria-pressed={pr === i} tabIndex={more === 'prio' || pr === i ? 0 : -1} aria-label={more === 'prio' ? p : `Priority: ${p}`} onClick={() => { if (more !== 'prio') return setMore('prio'); touched.current = true; setPr(i); setMore(''); }}><Level i={i} /><span>{p}</span></button>)}</div>
      <button type="button" class="pill" disabled={busy} onClick={() => void submit()}><span class="cut">{busy ? 'Saving' : saving === 'Move' ? 'Done' : cat ? `Save to ${name(cat)}` : 'Save to Surface'}</span></button></div>
  </Sheet>;
}

export function EditPlace({ id, close }: { id: string; close: () => void }) {
  const [d, set] = useState<Detail | null>(null); useEffect(() => { read<Detail>(`/api/items/${id}`).then(set, (e) => { oops(e); close(); }); }, [id]); if (!d) return null;
  return <Picker title={(d.kind === 'post' ? d.author : d.title) || d.text.slice(0, 60) || 'Untitled'} source={d.source || 'You'} shots={[]} start={d} saving="Move" close={close} save={async (p) => { await api('PATCH', `/api/items/${id}`, { category: p.category, currents: p.currents, priority: p.priority }); touch(); close(); }} />;
}

/** The same for many at once. What they do not share starts empty, and only what you change is changed. */
export function EditMany({ title, start, save, close }: { title: string; start: Pick<Place, 'category' | 'currents' | 'priority'>; save: (was: Pick<Place, 'category' | 'currents' | 'priority'>, now: Place) => Promise<void>; close: () => void }) {
  const [was] = useState(start); return <Picker title={title} source="" shots={[]} start={was} saving="Move" close={close} save={(p) => save(was, p)} />;
}

/** What comes from the share menu starts without a priority, everything else in the middle. */
const usual = () => (shared ? 3 : 1);
const LINK = /https?:\/\/[^\s<>"']+/i, one = (t: string) => { const m = t.trim().match(LINK)?.[0]; return m && t.trim().length < m.length + 220 ? m : /^[\w-]+(\.[\w-]+)+\/\S+$/.test(t.trim()) ? t.trim() : ''; };
/** Everything new starts here: a link, words, or files. Also what the iPhone share menu shows. */
export function Add({ close, given, done }: { close: () => void; given?: Given; done?: (raised: boolean) => void }) {
  const [text, setText] = useState(''), [url, setUrl] = useState(''), [words, setWords] = useState(''), [files, setFiles] = useState<File[]>([]), [pre, setPre] = useState<Preview | null>(null), [load, setLoad] = useState(false), [long, setLong] = useState<number | null>(), [err, fail] = useState(''), box = useRef<HTMLTextAreaElement>(null), up = useRef<Promise<{ id: string }[]> | null>(null), thumbs = useMemo(() => files.map((f) => ({ src: URL.createObjectURL(f), alt: f.name, video: f.type.startsWith('video/') })), [files]);
  useEffect(() => () => thumbs.forEach((t) => URL.revokeObjectURL(t.src)), [thumbs]);
  /* The server reads the link. Where it is turned away, the iPhone tries. */
  const link = async (u: string, page?: Page) => {
    setUrl(u); setLoad(true); fail(''); const look = (page?: Page) => api<Preview>('POST', '/api/preview', { url: u, page }); let p: Preview | undefined, bad = '';
    try { p = await look(brief(page)); if (!p.blocked) setPre(p); } catch (e) { bad = (e as Error).message; }
    if (!p || p.blocked) { const mine = await phone(u), q = mine && await look(mine).catch(() => undefined); if (q && !q.blocked) p = q; if (p) setPre(p); else fail(bad); }
    setLoad(false); if (p?.clip && !p.kept) void measure(p.id, page);
  };
  /* How long the text behind the link is. What Safari saw is only sent along when the server got clearly less of it. */
  const measure = async (id: string, page?: Page) => { setLong(null); try { const ahead = (page?: Page) => api<{ words: number }>('POST', `/api/preview/${id}/article`, page ? { page } : {}), a = await ahead(), mine = copied(page); setLong(mine > SHORT && a.words < mine * 0.6 ? (await ahead(page)).words : a.words); } catch { /* it is looked for once more when saving */ } };
  const take = (t: string) => { const u = one(t); if (u) void link(u); else if (t.trim()) setWords(t.trim()); };
  const pickFiles = (f: File[]) => { const ok = f.filter((x) => /^(image|video)\//.test(x.type) || /\.(heic|heif|jpe?g|png|webp|gif|avif|mp4|mov)$/i.test(x.name)); if (!ok.length) return; setFiles(ok); up.current = upload(ok); up.current.catch((e) => { oops(e); setFiles([]); }); };
  useEffect(() => { if (given?.files?.length) pickFiles(given.files); else if (given?.url) void link(given.url, given.page); else if (given?.text) take(given.text); else box.current?.focus({ preventScroll: true }); }, []);
  const finish = (r: { id: string; raised: boolean }) => { touch(); if (done) return done(r.raised); buzz('success'); close(); say(r.raised ? 'You had this already. It is back on Surface.' : 'Saved', { label: 'Open', go: () => go(`/i/${r.id}`) }); };
  const by = (t: string) => home?.categories.find((c) => c.type === t)?.id ?? null, common = { close };
  if (url) return <Picker {...common} title={pre?.title || (load ? 'Reading the link' : url.replace(/^https?:\/\/(www\.)?/, ''))} source={pre ? [pre.source, pre.posts > 1 && `${pre.posts} posts`, !!pre.comments && !((pre.replies ?? 0) > 20) && count(pre.comments, 'comment'), ...(pre.has ?? []).map((x) => count(x.n, x.name.toLowerCase().replace(/s$/, '')))].filter(Boolean).join(', ') : url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]} shots={(pre?.shots ?? []).map((s) => ({ src: small(s.src), alt: s.alt, video: s.kind === 'video' }))} loading={load} isPost={!pre || pre.kind === 'post'} replies={pre?.kind === 'post' ? pre.replies : 0} foreign={pre?.foreign} plain={pre?.plain} words={long} start={{ category: pre?.category ?? null, currents: pre?.currents ?? [], priority: usual() }} note={pre?.mends ? 'You have this. Saving adds what was missing.' : pre?.existing ? 'You have this. It comes back to Surface.' : pre?.blocked ? `${pre.why ?? `${pre.source} did not let Tank read this page`}. The link is saved. To get the rest, open it in Safari and share it to Tank.`.replace(/\.\./g, '.') : err} saving="Save"
    save={async (p) => finish(await api('POST', '/api/items', { url, draft: pre?.id, page: !pre ? brief(given?.page) : p.article && long === null && copied(given?.page) ? given!.page : undefined, article: p.article, plain: p.plain, images: pre ? p.images : undefined, category: p.category, currents: p.currents, priority: p.priority, split: p.split, comments: p.comments }))} />;
  if (files.length) return <Picker {...common} title={files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '') || 'Picture' : count(files.length, 'picture')} source="From this device" shots={thumbs} isPost={files.length > 1} start={{ category: by('images'), currents: [], priority: usual() }} saving="Save" save={async (p) => { const ids = (await up.current!).map((u) => u.id).filter((_, i) => p.images.includes(i)); finish(await api('POST', '/api/items', { uploads: ids, category: p.category, currents: p.currents, priority: p.priority, split: p.split })); }} />;
  if (words) return <Picker {...common} title={words.split('\n')[0].slice(0, 90)} source="Written by you" shots={[]} start={{ category: null, currents: [], priority: usual() }} saving="Save" save={async (p) => finish(await api('POST', '/api/items', { text: words, category: p.category, currents: p.currents, priority: p.priority }))} />;
  return <Sheet close={close} title="Add"><textarea ref={box} class="area" rows={4} aria-label="A link or some words" placeholder="Paste a link, or write something down" value={text} onInput={(e) => setText(e.currentTarget.value)} onPaste={(e) => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length) { e.preventDefault(); return pickFiles(f); } const t = e.clipboardData?.getData('text') ?? ''; if (!text.trim() && one(t)) { e.preventDefault(); void link(one(t)); } }} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || one(text))) { e.preventDefault(); take(text); } }} />
    <div class="row" style="gap:8px"><label class="ghost" style="height:52px;border-radius:26px;font-size:16px;font-weight:600;flex:1 1 0;padding:0;cursor:pointer">Choose pictures<input class="hide" type="file" accept="image/*,video/*" multiple onChange={(e) => pickFiles([...(e.currentTarget.files ?? [])])} /></label><button type="button" class="pill" style="flex:1 1 0;padding:0" disabled={!text.trim()} onClick={() => take(text)}>Continue</button></div></Sheet>;
}
/** Files handed over by the iPhone share menu live behind the app's own address. */
export async function sharedInput() { if (!native || !shared) return undefined; const files = await Promise.all((shared.files ?? []).map(async (f) => new File([await (await fetch(f.path)).blob()], f.name, { type: f.type }))); return { url: shared.url, page: shared.url && shared.page ? { url: shared.url, html: shared.page, how: 'safari' as const } : undefined, text: shared.text, files }; }
