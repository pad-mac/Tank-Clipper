import type { ComponentChildren, JSX } from 'preact';
import { createPortal } from 'preact/compat';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { pic, type Card, type Current } from './api.ts';
import { draw, wave } from './flow.ts';
import { ICONS, type Icon } from './icons.ts';
import { useChosen } from './select.ts';
import { calmed, typing } from './keys.ts';
import { back, category, placeOf, swiped, useNote } from './state.ts';

export function Ic({ n, s = 22, w = 1.7 }: { n: Icon; s?: number; w?: number }) { const [k, x, y, p] = ICONS[n]; return <svg aria-hidden="true" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={(w / k).toFixed(3)} stroke-linecap="round" stroke-linejoin="round" style="display:block;flex:none"><g transform={`translate(12 12) scale(${k}) translate(${x} ${y})`} dangerouslySetInnerHTML={{ __html: p }} /></svg>; }
type SeProps = { s?: number; l?: number; as?: 'h1' | 'h2' | 'div' | 'span'; class?: string; children: ComponentChildren; style?: string };
/** A title. Always the title font; everything else in the app is Intern. */
export const Se = ({ s = 20, l = 1.23, as: T = 'div', class: c = '', children, style = '' }: SeProps) => <T class={`se ${c}`} style={`--s:${s};--l:${l};${style}`}>{children}</T>;
export const Circ = ({ n, label, on, href, at, glass }: { n: Icon; label: string; on?: () => void; href?: string; at?: (el: HTMLElement) => void; glass?: boolean }) => href ? <a class="circ" href={href} aria-label={label} title={label}><Ic n={n} /></a> : <button type="button" class={`circ${glass ? ' glass clear' : ''}`} onClick={(e) => (at ? at(e.currentTarget) : on?.())} aria-label={label} title={label}><Ic n={n} /></button>;
export const Bar = ({ to = '/', children }: { to?: string; children?: ComponentChildren }) => <div class="row between bar"><Circ n="back" label="Back" on={() => back(to)} /><div class="row" style="gap:8px">{children}</div></div>;
export const Head = ({ a, b, on }: { a: string; b?: string; on?: () => void }) => <div class="row between" style="align-items:baseline"><Se as="h2">{a}</Se>{on ? <button type="button" class="k" style="height:24px" onClick={on}>{b}</button> : b && <span class="k num">{b}</span>}</div>;
export const Toggle = ({ a, b, on, set }: { a: string; b?: string; on: boolean; set: (v: boolean) => void }) => <button type="button" role="switch" aria-checked={on} class="line tall" onClick={() => set(!on)}><span class="col grow" style="gap:2px"><b>{a}</b>{b && <span class="k">{b}</span>}</span><span class="switch"><i /></span></button>;
export const Trio = <T extends string>({ v, set, of, label }: { v: T; set: (v: T) => void; of: [T, string][]; label: string }) => <div class="trio" role="group" aria-label={label}>{of.map(([k, n]) => <button type="button" aria-pressed={v === k} onClick={() => set(k)}>{n}</button>)}</div>;
export const Avatar = ({ name, s = 36 }: { name: string; s?: number }) => <div aria-hidden="true" class="av" style={`width:${s}px;height:${s}px;font-size:${Math.round(s * 0.4)}px`}>{[...name.trim()][0]?.toUpperCase() ?? '·'}</div>;
export const Empty = ({ a, b, children }: { a: string; b?: string; children?: ComponentChildren }) => <div class="empty"><Se s={22}>{a}</Se>{b && <p class="k" style="max-width:300px;line-height:1.45">{b}</p>}{children}</div>;
/** Pictures this device has shown since it was opened. They are there at once, all others when they arrive. */
export const had = new Set<string>();
/** A picture that does not arrive leaves a quiet empty place. */
export const Img = (p: JSX.IntrinsicElements['img']) => { const was = had.has(p.src as string); return <img loading={was ? 'eager' : 'lazy'} decoding={was ? 'sync' : 'async'} onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} onLoad={(e) => { e.currentTarget.style.visibility = ''; had.add(p.src as string); }} {...p} />; };
/** Fades in what was not there when a page opened, and what replaces it. A page you come back to stands still. */
export function useSoft(ready: boolean, kind = '') { const first = useRef({ still: ready || swiped, kind, moved: false }), f = first.current; if (f.kind !== kind) f.moved = true; return ready && (f.moved || !f.still) ? ' soft' : ''; }

/** A name that is changed where it stands: the chip beside it puts the cursor right into it. */
export function Rename({ v, save, s, l = 1.08 }: { v: string; save: (v: string) => Promise<unknown>; s: number; l?: number }) {
  const ref = useRef<HTMLHeadingElement>(null), [on, set] = useState(false), [mine, keep] = useState(''), shown = mine || v;
  useEffect(() => keep(''), [v]); useLayoutEffect(() => { if (!on && ref.current) ref.current.textContent = shown; }, [shown, on]);
  const start = () => { const el = ref.current!; el.contentEditable = 'plaintext-only'; el.focus({ preventScroll: true }); const c = getSelection(); c?.selectAllChildren(el); c?.collapseToEnd(); set(true); };
  const end = (yes: boolean) => { const el = ref.current!; if (el.contentEditable !== 'plaintext-only') return; el.contentEditable = 'false'; const t = (el.textContent ?? '').replace(/\s+/g, ' ').trim(); if (yes && t && t !== shown) { keep(t); save(t).catch(() => keep('')); } el.textContent = yes && t ? t : shown; el.scrollLeft = 0; getSelection()?.removeAllRanges(); set(false); el.blur(); };
  return <div class="row between" style="gap:14px"><h1 ref={ref} class="se grow name-of" style={`--s:${s};--l:${l}`} spellcheck={false} autocapitalize="sentences" enterkeyhint="done" aria-label={on ? 'Name' : undefined} onBlur={() => end(true)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); end(true); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); } }} /><button type="button" class="chip" onMouseDown={(e) => e.preventDefault()} onClick={() => (on ? end(true) : start())}>{on ? 'Done' : 'Rename'}</button></div>;
}
/** What cannot be taken back lightly. */
export const Danger = ({ children, on }: { children: ComponentChildren; on: () => void }) => <button type="button" class="pill bad" onClick={on}><Ic n="trash" s={20} />{children}</button>;
/** The mark on what is selected. What it lies on steps back behind it. */
export const Mark = ({ id }: { id: string }) => (useChosen(id) ? <span class="mark" role="img" aria-label="Selected"><Ic n="check" s={16} w={2.4} /></span> : null);

/** Above everything, wherever it is called from. Inside a scrolling page, iOS would put it under the navigation.
    No aria-modal inside: after it is gone, iOS keeps the rest of the page hidden from VoiceOver. */
export const Over = ({ children }: { children: ComponentChildren }) => createPortal(<>{children}</>, document.getElementById('over')!);
const low = () => innerWidth < 1080 && document.documentElement.dataset.share === undefined, EASE = 'cubic-bezier(.32, .72, 0, 1)';
/** A sheet leaves the page at once. A copy of it slides away, so whatever closed it need not wait. */
function farewell(el: HTMLElement) {
  if (still.matches || document.documentElement.dataset.share !== undefined) return;
  const veil = el.parentElement!, shade = getComputedStyle(veil).backgroundColor, from = getComputedStyle(el).transform, copy = veil.cloneNode(true) as HTMLElement, s = copy.firstElementChild as HTMLElement, far = innerHeight - el.getBoundingClientRect().top + 8 + (from === 'none' ? 0 : new DOMMatrix(from).m42);
  s.removeAttribute('role'); copy.inert = true; copy.style.cssText += ';animation:none;pointer-events:none;background:transparent'; s.style.animation = 'none'; s.style.transform = ''; document.body.append(copy); s.scrollTop = el.scrollTop; const a = el.querySelectorAll('.grow'), b = s.querySelectorAll('.grow'); a.forEach((x, i) => { if (x.scrollTop) b[i].scrollTop = x.scrollTop; });
  copy.animate([{ backgroundColor: shade }, { backgroundColor: 'transparent' }], { duration: 260, easing: 'ease-out' }); s.animate(low() ? [{ transform: from }, { transform: `translateY(${far}px)` }] : [{ opacity: 1 }, { opacity: 0, transform: 'translateY(10px)' }], { duration: low() ? 340 : 160, easing: EASE, fill: 'forwards' }).onfinish = () => copy.remove(); setTimeout(() => copy.remove(), 600);
}
/** Swiping a sheet down closes it. What scrolls inside scrolls back to its beginning first, and an open keyboard goes first. */
function pull(el: HTMLElement, done: () => void) {
  const veil = el.parentElement!; let on: boolean | null = false, x = 0, y = 0, by = 0, was = 0, at = 0, v = 0;
  const start = (e: TouchEvent) => { on = e.touches.length === 1 && low() && !typing() && !(e.target as HTMLElement).closest('input[type=range]') ? null : false; x = e.touches[0].clientX; y = e.touches[0].clientY; by = was = v = 0; for (let n = e.target as HTMLElement | null; n && n !== veil; n = n.parentElement) if (n.scrollTop > 0) on = false; };
  const move = (e: TouchEvent) => {
    if (on === false) return; const dx = e.touches[0].clientX - x, dy = e.touches[0].clientY - y;
    if (on === null) { if (dy < 0 || Math.abs(dx) > dy) { if (Math.hypot(dx, dy) > 1) on = false; return; } if (e.cancelable) e.preventDefault(); if (dy < 6) return; on = true; el.style.animation = 'none'; veil.style.animation = 'none'; y += 6; return; }
    if (e.cancelable) e.preventDefault(); by = Math.max(0, dy); const t = e.timeStamp; if (t > at) v = 0.6 * v + 0.4 * ((by - was) / Math.min(64, t - at)); was = by; at = t; el.style.transform = `translateY(${by}px)`; veil.style.backgroundColor = `rgba(0, 0, 0, ${(0.55 * (1 - Math.min(1, by / el.offsetHeight) * 0.8)).toFixed(3)})`;
  };
  const end = () => { if (on !== true) return void (on = false); on = false; if (by > Math.min(130, el.offsetHeight * 0.3) || v > 0.6) return done(); if (by) el.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 320, easing: EASE }); el.style.transform = ''; veil.style.backgroundColor = ''; };
  el.addEventListener('touchstart', start, { passive: true }); el.addEventListener('touchmove', move, { passive: false }); el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
}
export function Sheet({ close, children, title, full, glass }: { close: () => void; children: ComponentChildren; title?: ComponentChildren; full?: boolean; glass?: boolean }) {
  const ref = useRef<HTMLDivElement>(null), from = useRef(document.activeElement as HTMLElement | null), done = useRef(close); done.current = close;
  useLayoutEffect(() => { const el = ref.current!; pull(el, () => done.current()); return () => farewell(el); }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }; addEventListener('keydown', k); if (!ref.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true }); return () => { removeEventListener('keydown', k); if (!from.current?.matches?.('input, textarea')) from.current?.focus?.({ preventScroll: true }); }; }, []);
  return <Over><div class={`veil${glass ? ' thin' : ''}`} onClick={(e) => e.target === e.currentTarget && !calmed() && close()}><div ref={ref} tabIndex={-1} role="dialog" class={`sheet${full ? ' full' : ''}${glass ? ' glass' : ''}`} style="outline:0">{title && <div class="row between" style="gap:12px"><div class="grow">{typeof title === 'string' ? <Se s={24} as="h1">{title}</Se> : title}</div><Circ n="close" label="Close" on={close} /></div>}{children}</div></div></Over>;
}
export type Act = { label: string; sub?: string; go: () => void };
export const Menu = ({ acts, close, title }: { acts: (Act | false | null | undefined)[]; close: () => void; title: string }) => <Sheet close={close} title={title}><div class="box">{acts.filter((a): a is Act => !!a).map((a) => <button type="button" class="line" onClick={() => { close(); a.go(); }}><span class="col" style="gap:2px"><b>{a.label}</b>{a.sub && <span class="k">{a.sub}</span>}</span><span style="color:var(--ink3)"><Ic n="chev" s={18} /></span></button>)}</div></Sheet>;
export const Sure = ({ title, text, act, go: f, close, bad }: { title: string; text: string; act: string; go: () => void; close: () => void; bad?: boolean }) => <Sheet close={close} title={title}><p class="k2" style="line-height:1.5">{text}</p>{bad ? <Danger on={() => { close(); f(); }}>{act}</Danger> : <button type="button" class="pill" onClick={() => { close(); f(); }}>{act}</button>}</Sheet>;
export function Ask({ title, value = '', hint, act = 'Save', done, close, type = 'text' }: { title: string; value?: string; hint: string; act?: string; done: (v: string) => void; close: () => void; type?: 'text' | 'password' }) { const [v, set] = useState(value), ref = useRef<HTMLInputElement>(null); useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []); return <Sheet close={close} title={title}><form class="col" style="gap:14px" onSubmit={(e) => { e.preventDefault(); if (v.trim()) { done(v.trim()); close(); } }}><label class="field"><span class="hide">{hint}</span><input ref={ref} type={type as 'text'} value={v} placeholder={hint} onInput={(e) => set(e.currentTarget.value)} autocomplete="off" enterkeyhint="done" /></label><button class="pill" disabled={!v.trim()}>{act}</button></form></Sheet>; }
export function Toast() { const n = useNote(); return n ? <div class="note" role="status"><span>{n.text}</span>{n.act && <button type="button" onClick={n.act.go}>{n.act.label}</button>}</div> : null; }

/* One slow clock for every swirl on screen. It stands still while nothing is in view, and for whoever asked their device for less motion. */
const still = matchMedia('(prefers-reduced-motion: reduce)'), moving = new Set<{ of: string; paint: (t: number) => void }>(), inked = new Set<() => void>(); let beat = 0, last = 0;
/* Each page has a time of its own, which only passes while you look at it. Coming back, everything is exactly as you left it. */
const times = new Map<string, number>(), time = (of: string) => times.get(of) ?? times.set(of, performance.now() / 1000).get(of)!;
/* It moves so slowly that fifteen steps a second are smooth. In between, the device sleeps. */
const wake = () => { beat ||= window.setTimeout(() => requestAnimationFrame((now) => { beat = 0; const by = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now; for (const of of new Set([...moving].map((m) => m.of))) times.set(of, time(of) + by); moving.forEach((m) => m.paint(time(m.of))); if (moving.size) wake(); }), 60); };
new MutationObserver(() => inked.forEach((f) => f())).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tone'] });
/** A current's own line pattern, see flow.ts. */
export function Flow({ c, w, h, sw = 1, color = 'var(--thread)', calm, of = c.id }: { c: Pick<Current, 'id' | 'count' | 'acts'>; w?: number; h: number; sw?: number; color?: string; calm?: boolean; of?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!, x = el.getContext('2d')!, o = wave(c, h); let width = 0, ink = '';
    const paint = (t: number) => { if (!width) return; x.strokeStyle = ink; x.lineWidth = sw; draw(x, o, width, h, t); }, once = () => paint(still.matches || calm ? 0 : time(of)), me = { of, paint }, colour = () => { ink = getComputedStyle(el).color; once(); };
    const size = new ResizeObserver(() => { const n = el.clientWidth, d = Math.min(3, devicePixelRatio || 1); if (!n || n === width) return; width = n; el.width = Math.round(n * d); el.height = Math.round(h * d); x.setTransform(d, 0, 0, d, 0, 0); colour(); }); size.observe(el);
    const seen = new IntersectionObserver(([e]) => { if (calm || still.matches || !e.isIntersecting) return void moving.delete(me); moving.add(me); wake(); }); seen.observe(el); inked.add(colour);
    return () => { size.disconnect(); seen.disconnect(); inked.delete(colour); moving.delete(me); };
  }, [c.id, c.count, c.acts.join(), h, sw, calm, of]);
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
  return <div class={`piece${picked ? ' picked' : ''}${big ? ' big' : ''}`}><div class={`bub${lead || !body ? ' full' : ''}`}>{body}{lead && <a class="card" href={at} onClick={open}>{name && <Se {...(big && { s: 27, l: 1.16 })}>{name}</Se>}{text && <div class="say words" style={name ? '' : 'padding-top:0;color:var(--ink)'}>{i.state === 'fetching' ? 'Being fetched' : text}</div>}{sub && <div class="tiny">{bare ? sub : <Site s={sub} />}</div>}</a>}{!body && !lead && <a class="card" href={at} onClick={open}><div class="say" style="padding-top:0">Untitled</div></a>}<Mark id={i.id} /></div>{place && <div class="at">{place}</div>}</div>;
}
const tall = (i: Card, w: number) => { const m = i.media; let h = 40; if (m.length > 1) return w + 40; if (m.length) { h += w / (m[0].w && m[0].h ? Math.min(1.9, Math.max(0.56, m[0].w / m[0].h)) : 1); if (i.kind !== 'post' && i.kind !== 'link' && i.kind !== 'person') return h; } return h + 70 + Math.min(9, Math.ceil(((i.kind === 'person' || i.kind === 'book' ? '' : words(i)).length * 6.7) / (w - 30))) * 20; };
export function Masonry({ items, cols, width, on, picked, here }: { items: Card[]; cols: number; width: number; here?: string[]; on?: (i: Card) => void; picked?: string }) {
  const lanes = useMemo(() => { const l = Array.from({ length: cols }, () => ({ h: 0, items: [] as Card[] })), w = (width - 12 * (cols - 1)) / cols; for (const i of items) { const s = l.reduce((a, b) => (b.h < a.h - 1 ? b : a)); s.items.push(i); s.h += tall(i, w) + 16; } return l; }, [items, cols, width]);
  return <div class="cols">{lanes.map((l) => <div>{l.items.map((i) => <Piece key={i.id} i={i} on={on} picked={picked === i.id} here={here} />)}</div>)}</div>;
}
/** One big card after the other. */
export const Stream = ({ items, here }: { items: Card[]; here?: string[] }) => <div class="stream">{items.map((i) => <Piece key={i.id} i={i} here={here} big />)}</div>;
export const Tiles = ({ items, cols, gap, r, text }: { items: (Card | null)[]; cols: number; gap: number; r: number; text: boolean }) => <div class="tiles" style={`grid-template-columns:repeat(${cols},minmax(0,1fr));gap:${gap}px`}>{items.map((i) => !i ? <a style={`border-radius:${r}px`} /> : <a key={i.id} href={`#/i/${i.id}`} aria-label={i.title || i.author || 'Saved thing'} style={`border-radius:${r}px`}>{i.media[0] ? <Img src={pic(i.media[0].id, 's')} alt="" /> : text ? <p>{i.kind === 'person' || i.kind === 'book' ? i.title : words(i)}</p> : <span class="bars"><i style="width:90%" /><i style="width:70%" /><i style="width:80%" /></span>}<Mark id={i.id} /></a>)}</div>;
export const Cover = ({ i }: { i: Card }) => i.media[0] ? <Img class="cover" src={pic(i.media[0].id, 'm')} alt={`Cover of ${i.title || 'an untitled book'}`} /> : i.kind === 'post' || i.kind === 'text' ? <div class="cover blank"><span class="tiny" style="color:var(--ink2);line-height:1.45">{i.text}</span></div> : <div class="cover blank"><Se s={15} l={1.23}>{i.title || 'Untitled'}</Se><span class="tiny" style="color:var(--ink2)">{i.sub || i.author}</span></div>;
export const Book = ({ i }: { i: Card }) => <a class="col" style="gap:8px" href={`#/i/${i.id}`}><span class="marked"><Cover i={i} /><Mark id={i.id} /></span>{!(i.kind === 'image' && !i.title) && <span class="col" style="gap:2px"><Se s={15.5}>{(i.kind === 'post' ? i.author : i.title) || 'Untitled'}</Se>{i.kind !== 'post' && (i.sub || i.author) && <span class="tiny">{i.sub || i.author}</span>}</span>}</a>;
export const Line = ({ i, right }: { i: Card; right?: ComponentChildren }) => { const on = useChosen(i.id), book = i.kind === 'book' || category(i.category)?.type === 'books', at = `width:${book ? 36 : 54}px;height:54px;flex:none;border-radius:${book ? 5 : 10}px;background:var(--panel2);`; return <a class="row lined" href={`#/i/${i.id}`} style="gap:14px;min-height:72px;padding:9px 0;border-top:1px solid var(--line)">{i.media[0] ? <Img src={pic(i.media[0].id, 's')} alt="" style={`${at}object-fit:cover`} /> : <span class="bars" style={`${at}justify-content:center`}><i style="width:90%" /><i style="width:70%" /><i style="width:80%" /></span>}<span class="col grow" style="gap:2px"><Se s={18} class="cut">{(i.kind === 'post' ? i.author : i.title) || 'Untitled'}</Se><span class="k cut">{i.kind === 'post' || i.kind === 'text' ? i.text : i.kind === 'link' ? <Site s={i.source} /> : i.sub || i.author || i.source}</span></span>{on ? <Mark id={i.id} /> : right ?? <span class="k num">{i.year}</span>}</a>; };
/* The width a list had last time is almost always its width now, so its first picture is already the right one. */
const widths = new Map<string, number>();
export function useWidth<T extends HTMLElement>(kind = '') { const ref = useRef<T>(null), k = `${kind}:${innerWidth}`, [w, set] = useState(kind ? widths.get(k) ?? 0 : 0); useLayoutEffect(() => { const el = ref.current; if (!el) return; const f = () => { if (el.clientWidth) { if (kind) widths.set(`${kind}:${innerWidth}`, el.clientWidth); set(el.clientWidth); } }, o = new ResizeObserver(f); o.observe(el); f(); return () => o.disconnect(); }, []); return [ref, w] as const; }
/** Remembers how far a screen was scrolled, so going back lands where you left, before anything is drawn. */
const spots = new Map<string, number>(); export const useSpot = (key: string, ready: boolean) => { const ref = useRef<HTMLDivElement>(null); useLayoutEffect(() => { const el = ref.current; if (!el || !ready) return; const to = spots.get(key) ?? 0; let left = 6, live = true; const put = () => { if (!live) return; el.scrollTop = to; if (el.scrollTop < to - 1 && left--) requestAnimationFrame(put); }; put(); if (el.scrollTop < to - 1) void Promise.resolve().then(put); const f = () => spots.set(key, el.scrollTop), stop = () => { live = false; }; el.addEventListener('scroll', f, { passive: true }); el.addEventListener('touchstart', stop, { passive: true }); return () => { live = false; el.removeEventListener('scroll', f); el.removeEventListener('touchstart', stop); }; }, [key, ready]); return ref; };
