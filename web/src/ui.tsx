import type { ComponentChildren, JSX } from 'preact';
import { createPortal } from 'preact/compat';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { pic, type Card, type Current, type Pic } from './api.ts';
import { draw, wave } from './flow.ts';
import { ICONS, type Icon } from './icons.ts';
import { back, category, placeOf, useNote } from './state.ts';

export function Ic({ n, s = 22, w = 1.7 }: { n: Icon; s?: number; w?: number }) { const [k, x, y, p] = ICONS[n]; return <svg aria-hidden="true" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={(w / k).toFixed(3)} stroke-linecap="round" stroke-linejoin="round" style="display:block;flex:none"><g transform={`translate(12 12) scale(${k}) translate(${x} ${y})`} dangerouslySetInnerHTML={{ __html: p }} /></svg>; }
type SeProps = { s?: number; l?: number; as?: 'h1' | 'h2' | 'div' | 'span'; class?: string; children: ComponentChildren; style?: string };
/** A title. Always the title font; everything else in the app is Intern. */
export const Se = ({ s = 20, l = 1.23, as: T = 'div', class: c = '', children, style = '' }: SeProps) => <T class={`se ${c}`} style={`--s:${s};--l:${l};${style}`}>{children}</T>;
export const Circ = ({ n, label, on, href }: { n: Icon; label: string; on?: () => void; href?: string }) => href ? <a class="circ" href={href} aria-label={label} title={label}><Ic n={n} /></a> : <button type="button" class="circ" onClick={on} aria-label={label} title={label}><Ic n={n} /></button>;
export const Bar = ({ to = '/', children }: { to?: string; children?: ComponentChildren }) => <div class="row between"><Circ n="back" label="Back" on={() => back(to)} /><div class="row" style="gap:8px">{children}</div></div>;
export const Head = ({ a, b, on }: { a: string; b?: string; on?: () => void }) => <div class="row between" style="align-items:baseline"><Se as="h2">{a}</Se>{on ? <button type="button" class="k" style="height:24px" onClick={on}>{b}</button> : b && <span class="k num">{b}</span>}</div>;
export const Toggle = ({ a, b, on, set }: { a: string; b?: string; on: boolean; set: (v: boolean) => void }) => <button type="button" role="switch" aria-checked={on} class="line tall" onClick={() => set(!on)}><span class="col grow" style="gap:2px"><b>{a}</b>{b && <span class="k">{b}</span>}</span><span class="switch"><i /></span></button>;
export const Trio = <T extends string>({ v, set, of, label }: { v: T; set: (v: T) => void; of: [T, string][]; label: string }) => <div class="trio" role="group" aria-label={label}>{of.map(([k, n]) => <button type="button" aria-pressed={v === k} onClick={() => set(k)}>{n}</button>)}</div>;
export const Avatar = ({ name, s = 36 }: { name: string; s?: number }) => <div aria-hidden="true" class="av" style={`width:${s}px;height:${s}px;font-size:${Math.round(s * 0.4)}px`}>{[...name.trim()][0]?.toUpperCase() ?? '·'}</div>;
export const Empty = ({ a, b, children }: { a: string; b?: string; children?: ComponentChildren }) => <div class="empty"><Se s={22}>{a}</Se>{b && <p class="k" style="max-width:300px;line-height:1.45">{b}</p>}{children}</div>;
/** A picture that does not arrive leaves a quiet empty place. */
export const Img = (p: JSX.IntrinsicElements['img']) => <img loading="lazy" decoding="async" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} onLoad={(e) => { e.currentTarget.style.visibility = ''; }} {...p} />;

/** Above everything, wherever it is called from. Inside a scrolling page, iOS would put it under the navigation.
    No aria-modal inside: after it is gone, iOS keeps the rest of the page hidden from VoiceOver. */
export const Over = ({ children }: { children: ComponentChildren }) => createPortal(<>{children}</>, document.getElementById('over')!);
export function Sheet({ close, children, title, full }: { close: () => void; children: ComponentChildren; title?: ComponentChildren; full?: boolean }) {
  const ref = useRef<HTMLDivElement>(null), from = useRef(document.activeElement as HTMLElement | null);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }; addEventListener('keydown', k); if (!ref.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true }); return () => { removeEventListener('keydown', k); from.current?.focus?.({ preventScroll: true }); }; }, []);
  /* The keyboard covers the lower part of the page: lift the sheet above it. */
  const [kb, setKb] = useState(0); useEffect(() => { const v = visualViewport; if (!v) return; const f = () => setKb(Math.max(0, innerHeight - v.height - v.offsetTop)); v.addEventListener('resize', f); v.addEventListener('scroll', f); return () => { v.removeEventListener('resize', f); v.removeEventListener('scroll', f); }; }, []);
  return <Over><div class="veil" style={kb > 80 ? `bottom:${kb}px` : ''} onClick={(e) => e.target === e.currentTarget && close()}><div ref={ref} tabIndex={-1} role="dialog" class={`sheet${full ? ' full' : ''}${kb > 80 ? ' typing' : ''}`} style="outline:0">{title && <div class="row between" style="gap:12px"><div class="grow">{typeof title === 'string' ? <Se s={24} as="h1">{title}</Se> : title}</div><Circ n="close" label="Close" on={close} /></div>}{children}</div></div></Over>;
}
export type Act = { label: string; sub?: string; go: () => void };
export const Menu = ({ acts, close, title }: { acts: (Act | false | null | undefined)[]; close: () => void; title: string }) => <Sheet close={close} title={title}><div class="box">{acts.filter((a): a is Act => !!a).map((a) => <button type="button" class="line" onClick={() => { close(); a.go(); }}><span class="col" style="gap:2px"><b>{a.label}</b>{a.sub && <span class="k">{a.sub}</span>}</span><span style="color:var(--ink3)"><Ic n="chev" s={18} /></span></button>)}</div></Sheet>;
export const Sure = ({ title, text, act, go: f, close }: { title: string; text: string; act: string; go: () => void; close: () => void }) => <Sheet close={close} title={title}><p class="k2" style="line-height:1.5">{text}</p><button type="button" class="pill" onClick={() => { close(); f(); }}>{act}</button></Sheet>;
export function Ask({ title, value = '', hint, act = 'Save', done, close, type = 'text' }: { title: string; value?: string; hint: string; act?: string; done: (v: string) => void; close: () => void; type?: 'text' | 'password' }) { const [v, set] = useState(value), ref = useRef<HTMLInputElement>(null); useEffect(() => { ref.current?.focus(); }, []); return <Sheet close={close} title={title}><form class="col" style="gap:14px" onSubmit={(e) => { e.preventDefault(); if (v.trim()) { done(v.trim()); close(); } }}><label class="field"><span class="hide">{hint}</span><input ref={ref} type={type as 'text'} value={v} placeholder={hint} onInput={(e) => set(e.currentTarget.value)} autocomplete="off" /></label><button class="pill" disabled={!v.trim()}>{act}</button></form></Sheet>; }
export function Toast() { const n = useNote(); return n ? <div class="note" role="status"><span>{n.text}</span>{n.act && <button type="button" onClick={n.act.go}>{n.act.label}</button>}</div> : null; }

/* One slow clock for every swirl on screen. It stands still while nothing is in view, and for whoever asked their device for less motion. */
const still = matchMedia('(prefers-reduced-motion: reduce)'), moving = new Set<(t: number) => void>(), inked = new Set<() => void>(); let beat = 0;
/* It moves so slowly that fifteen steps a second are smooth. In between, the device sleeps. */
const wake = () => { beat ||= window.setTimeout(() => requestAnimationFrame((now) => { beat = 0; moving.forEach((f) => f(now / 1000)); if (moving.size) wake(); }), 60); };
new MutationObserver(() => inked.forEach((f) => f())).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tone'] });
/** A current's own line pattern, see flow.ts. */
export function Flow({ c, w, h, sw = 1.2, color = 'var(--ink2)', calm }: { c: Pick<Current, 'id' | 'count' | 'acts'>; w?: number; h: number; sw?: number; color?: string; calm?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!, x = el.getContext('2d')!, o = wave(c, h); let width = 0, ink = '';
    const paint = (t: number) => { if (!width) return; x.strokeStyle = ink; x.lineWidth = sw; draw(x, o, width, h, t); }, once = () => paint(still.matches ? 0 : performance.now() / 1000), colour = () => { ink = getComputedStyle(el).color; once(); };
    const size = new ResizeObserver(() => { const n = el.clientWidth, d = Math.min(3, devicePixelRatio || 1); if (!n || n === width) return; width = n; el.width = Math.round(n * d); el.height = Math.round(h * d); x.setTransform(d, 0, 0, d, 0, 0); colour(); }); size.observe(el);
    const seen = new IntersectionObserver(([e]) => { if (calm || still.matches || !e.isIntersecting) return void moving.delete(paint); moving.add(paint); wake(); }); seen.observe(el); inked.add(colour);
    return () => { size.disconnect(); seen.disconnect(); inked.delete(colour); moving.delete(paint); };
  }, [c.id, c.count, c.acts.join(), h, sw, calm]);
  return <canvas aria-hidden="true" ref={ref} style={`display:block;flex:none;width:${w ? `${w}px` : '100%'};height:${h}px;color:${color}`} />;
}

/** A site by its name, with the small picture it shows in the browser tab. Your server fetches it from the site and keeps it. */
const iconless = new Set<string>();
export function Site({ s, size = 14, children }: { s: string; size?: number; children?: ComponentChildren }) {
  const host = /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}$/i.test(s) ? s.toLowerCase() : '', [bad, set] = useState(''), none = bad === host || iconless.has(host);
  return <span class="site">{host && (none ? <Ic n="globe" s={size} w={1.5} /> : <img key={host} src={`/icon/${host}`} alt="" width={size} height={size} loading="lazy" decoding="async" onError={() => { iconless.add(host); set(host); }} />)}<span class="cut">{s}{children}</span></span>;
}

const words = (i: Card) => i.text || i.title;
/** What one saved thing looks like in a flowing layout: one bubble, its pictures on top, a quiet line, and its words below. The name is a title, its content is always Intern. Big is the same with more room. */
export function Piece({ i, on, picked, here, big }: { i: Card; on?: (i: Card) => void; picked?: boolean; here?: string[]; big?: boolean }) {
  const open = (e: Event) => { if (on) { e.preventDefault(); on(i); } }, at = `#/i/${i.id}`, m = i.media, name = i.kind === 'person' ? i.title : i.kind === 'book' ? i.title || 'Untitled book' : i.kind === 'post' ? i.author : i.kind === 'link' ? i.title : ''; let body: ComponentChildren;
  const bare = i.kind === 'person' || i.kind === 'book', text = bare ? '' : i.kind === 'link' ? i.text : words(i), sub = i.kind === 'person' ? i.sub : i.kind === 'book' ? [i.sub || i.author, i.year].filter(Boolean).join(', ') : i.source === 'You' || i.source === 'Import' ? '' : i.source, place = placeOf(i, here);
  const lead = (big || !m.length || i.kind === 'post' || i.kind === 'link' || i.kind === 'person') && (name || text) && !(!big && m.length && i.kind === 'post' && ['books', 'images', 'objects', 'places'].includes(category(i.category)?.type ?? '')), label = lead ? { 'aria-hidden': true, tabIndex: -1 } : {};
  if (m.length > 1) body = <a class={`four${m.length === 3 && big ? ' three' : ''}`} href={at} onClick={open} {...label}>{(m.length === 3 && !big ? m.slice(0, 2) : m.slice(0, 4)).map((p) => <Img src={pic(p.id, big ? 'm' : 's')} alt={p.alt || i.title} />)}</a>;
  else if (m.length) { const r = m[0].w && m[0].h ? Math.min(1.9, Math.max(0.56, m[0].w / m[0].h)) : 1; body = <a class="shot" style={`aspect-ratio:${r}`} href={at} onClick={open} {...label}><Img src={pic(m[0].id)} alt={m[0].alt || i.title || 'Saved picture'} />{i.video && <span class="play" />}</a>; }
  return <div class={`piece${picked ? ' picked' : ''}${big ? ' big' : ''}`}><div class={`bub${lead || !body ? ' full' : ''}`}>{body}{lead && <a class="card" href={at} onClick={open}>{name && <Se {...(big && { s: 27, l: 1.16 })}>{name}</Se>}{text && <div class="say words" style={name ? '' : 'padding-top:0;color:var(--ink)'}>{i.state === 'fetching' ? 'Being fetched' : text}</div>}{sub && <div class="tiny">{bare ? sub : <Site s={sub} />}</div>}</a>}{!body && !lead && <a class="card" href={at} onClick={open}><div class="say" style="padding-top:0">Untitled</div></a>}</div>{place && <div class="at">{place}</div>}</div>;
}
const tall = (i: Card, w: number) => { const m = i.media; let h = 40; if (m.length > 1) return w + 40; if (m.length) { h += w / (m[0].w && m[0].h ? Math.min(1.9, Math.max(0.56, m[0].w / m[0].h)) : 1); if (i.kind !== 'post' && i.kind !== 'link' && i.kind !== 'person') return h; } return h + 70 + Math.min(9, Math.ceil(((i.kind === 'person' || i.kind === 'book' ? '' : words(i)).length * 6.7) / (w - 30))) * 20; };
export function Masonry({ items, cols, width, on, picked, here }: { items: Card[]; cols: number; width: number; here?: string[]; on?: (i: Card) => void; picked?: string }) {
  const lanes = useMemo(() => { const l = Array.from({ length: cols }, () => ({ h: 0, items: [] as Card[] })), w = (width - 12 * (cols - 1)) / cols; for (const i of items) { const s = l.reduce((a, b) => (b.h < a.h - 1 ? b : a)); s.items.push(i); s.h += tall(i, w) + 16; } return l; }, [items, cols, width]);
  return <div class="cols">{lanes.map((l) => <div>{l.items.map((i) => <Piece key={i.id} i={i} on={on} picked={picked === i.id} here={here} />)}</div>)}</div>;
}
/** One big card after the other. */
export const Stream = ({ items, here }: { items: Card[]; here?: string[] }) => <div class="stream">{items.map((i) => <Piece key={i.id} i={i} here={here} big />)}</div>;
/** Pictures only, edge to edge: every row is filled to the full width and keeps the shape of each picture. One picture stands for its entry, or every picture is shown. */
export function Rows({ items, every }: { items: Card[]; every?: boolean }) {
  type Cell = { i: Card; m: Pic; r: number };
  const [ref, w] = useWidth<HTMLDivElement>(), gap = 2, rows = useMemo(() => {
    const goal = w < 700 ? w * 0.31 : Math.min(250, Math.max(200, w * 0.2)), out: { h: number; full: boolean; items: Cell[] }[] = []; let row: Cell[] = [], sum = 0; if (!w) return out;
    const high = (n: number, s: number) => (w - gap * (n - 1)) / s;
    for (const i of items) for (const m of every ? i.media : i.media.slice(0, 1)) {
      const r = m.w && m.h ? Math.min(2.6, Math.max(0.45, m.w / m.h)) : 1;
      /* Break the row where its height comes closest to the goal. */
      if (row.length && high(row.length + 1, sum + r) < goal && high(row.length, sum) - goal < goal - high(row.length + 1, sum + r)) { out.push({ h: high(row.length, sum), full: true, items: row }); row = []; sum = 0; }
      row.push({ i, m, r }); sum += r; if (high(row.length, sum) <= goal) { out.push({ h: high(row.length, sum), full: true, items: row }); row = []; sum = 0; }
    }
    if (row.length) { const h = high(row.length, sum), full = h < goal * 1.35; out.push({ h: full ? h : goal, full, items: row }); } return out;
  }, [items, w, every]);
  return <div ref={ref} class="rows">{rows.map((l) => <div key={l.items[0].m.id} style={`height:${l.h.toFixed(2)}px;contain-intrinsic-size:auto ${l.h.toFixed(0)}px`}>{l.items.map(({ i, m, r }) => <a key={m.id} href={`#/i/${i.id}${m === i.media[0] ? '' : `?at=${m.id}`}`} aria-label={i.title || i.author || 'Saved picture'} style={l.full ? `flex:${r.toFixed(4)} 1 0` : `flex:none;width:${(l.h * r).toFixed(2)}px`}><Img src={pic(m.id, l.h * r * Math.min(3, devicePixelRatio) > 400 ? 'm' : 's')} alt={m.alt || i.title} />{i.video && m === i.media[0] && <span class="play" />}</a>)}</div>)}</div>;
}
export const Tiles = ({ items, cols, gap, r, text }: { items: (Card | null)[]; cols: number; gap: number; r: number; text: boolean }) => <div class="tiles" style={`grid-template-columns:repeat(${cols},minmax(0,1fr));gap:${gap}px`}>{items.map((i) => !i ? <a style={`border-radius:${r}px`} /> : <a key={i.id} href={`#/i/${i.id}`} aria-label={i.title || i.author || 'Saved thing'} style={`border-radius:${r}px`}>{i.media[0] ? <Img src={pic(i.media[0].id, 's')} alt="" /> : text ? <p>{i.kind === 'person' || i.kind === 'book' ? i.title : words(i)}</p> : <span class="bars"><i style="width:90%" /><i style="width:70%" /><i style="width:80%" /></span>}</a>)}</div>;
export const Cover = ({ i }: { i: Card }) => i.media[0] ? <Img class="cover" src={pic(i.media[0].id, 'm')} alt={`Cover of ${i.title || 'an untitled book'}`} /> : i.kind === 'post' || i.kind === 'text' ? <div class="cover blank"><span class="tiny" style="color:var(--ink2);line-height:1.45">{i.text}</span></div> : <div class="cover blank"><Se s={15} l={1.23}>{i.title || 'Untitled'}</Se><span class="tiny" style="color:var(--ink2)">{i.sub || i.author}</span></div>;
export const Book = ({ i }: { i: Card }) => <a class="col" style="gap:8px" href={`#/i/${i.id}`}><Cover i={i} />{!(i.kind === 'image' && !i.title) && <span class="col" style="gap:2px"><Se s={15.5}>{(i.kind === 'post' ? i.author : i.title) || 'Untitled'}</Se>{i.kind !== 'post' && (i.sub || i.author) && <span class="tiny">{i.sub || i.author}</span>}</span>}</a>;
export const Line = ({ i, right }: { i: Card; right?: ComponentChildren }) => { const book = i.kind === 'book' || category(i.category)?.type === 'books', at = `width:${book ? 36 : 54}px;height:54px;flex:none;border-radius:${book ? 5 : 10}px;background:var(--panel2);`; return <a class="row" href={`#/i/${i.id}`} style="gap:14px;min-height:72px;padding:9px 0;border-top:1px solid var(--line)">{i.media[0] ? <Img src={pic(i.media[0].id, 's')} alt="" style={`${at}object-fit:cover`} /> : <span class="bars" style={`${at}justify-content:center`}><i style="width:90%" /><i style="width:70%" /><i style="width:80%" /></span>}<span class="col grow" style="gap:2px"><Se s={18} class="cut">{(i.kind === 'post' ? i.author : i.title) || 'Untitled'}</Se><span class="k cut">{i.kind === 'post' || i.kind === 'text' ? i.text : i.kind === 'link' ? <Site s={i.source} /> : i.sub || i.author || i.source}</span></span>{right ?? <span class="k num">{i.year}</span>}</a>; };
export function useWidth<T extends HTMLElement>() { const ref = useRef<T>(null), [w, set] = useState(0); useEffect(() => { const el = ref.current; if (!el) return; const o = new ResizeObserver(() => { if (el.clientWidth) set(el.clientWidth); }); o.observe(el); set(el.clientWidth); return () => o.disconnect(); }, []); return [ref, w] as const; }
/** Remembers how far a screen was scrolled, so going back lands where you left. */
const spots = new Map<string, number>(); export const useSpot = (key: string, ready: boolean) => { const ref = useRef<HTMLDivElement>(null); useEffect(() => { const el = ref.current; if (!el || !ready) return; el.scrollTop = spots.get(key) ?? 0; const f = () => spots.set(key, el.scrollTop); el.addEventListener('scroll', f, { passive: true }); return () => el.removeEventListener('scroll', f); }, [key, ready]); return ref; };
