import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { api, ask, buzz, known, native, pic, read, server, type Card, type Clip, type Detail, type Pic } from './api.ts';
import { entry, openMenu, share, visit } from './held.tsx';
import { count, oops, say } from './state.ts';
import { Circ, had, Ic, Over, Se } from './ui.tsx';

/** In the app a video plays straight from the server, with a key that only opens this one file for a while. */
export function Video({ id, ...p }: { id: string } & Omit<preact.JSX.IntrinsicElements['video'], 'id' | 'src' | 'ref'>) {
  const [src, set] = useState(native ? '' : pic(id, 'o')); useEffect(() => { if (native) api<{ key: string }>('GET', `/api/play/${id}`).then((k) => set(`${server}${pic(id, 'o')}&k=${k.key}`), oops); }, [id]);
  return <video {...(p as object)} src={src || undefined} />;
}
/** A picture among others. With its entry it comes from many, without it belongs to the entry that is open. */
export type Shown = { m: Pic; i?: Card; video?: boolean };
type Play = { id: string; file?: string; url?: string };
const GAP = 24, THUMB = 34, EASE = 'cubic-bezier(.32, .72, 0, 1)', clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), out = (p: number) => 1 - (1 - p) ** 3.2, calm = matchMedia('(prefers-reduced-motion: reduce)');
/* Beyond an end it only gives a little. */
const give = (v: number, a: number, b: number) => (v < a ? a - (a - v) * 0.3 : v > b ? b + (v - b) * 0.3 : v);

/** One picture at a time over the whole screen. It grows out of where you tapped it, and goes back there. A second tap leaves nothing but the picture on black. */
export function Viewer({ list, at, close, more, place, hide, round, off, again }: { list: Shown[]; at: string; close: () => void; more?: () => void; place?: (id: string, bring: boolean) => DOMRect | null; hide?: (id: string) => void; round?: (id: string) => number; off?: (id: string) => void; again?: boolean }) {
  const [id, setId] = useState(at), [bare, setBare] = useState(false), [play, setPlay] = useState<Play | null>(null), [sizes, learn] = useState<Record<string, number>>({}), [size, turned] = useState(0), last = useRef(0), found = list.findIndex((x) => x.m.id === id), k = found >= 0 ? found : clamp(last.current, 0, list.length - 1), now = list[k];
  const box = useRef<HTMLDivElement>(null), reel = useRef<HTMLDivElement>(null), ground = useRef<HTMLDivElement>(null), strip = useRef<HTMLDivElement>(null), cur = useRef<HTMLDivElement>(null), W = innerWidth, H = innerHeight, many = list.length > 1;
  const g = useRef({ mode: '' as '' | 'pinch' | 'slide' | 'drop' | 'pan' | 'none', x: 0, y: 0, t: 0, dx: 0, dy: 0, v: 0, s: 1, tx: 0, ty: 0, d0: 1, s0: 1, x0: 0, y0: 0, tap: 0, tapAt: 0, glide: 0, land: null as null | (() => void), scrub: 0, leaving: false }).current; last.current = k;
  const fit = (x: Shown) => { const r = sizes[x.m.id] ?? (x.m.w && x.m.h ? x.m.w / x.m.h : 1), wide = W >= 1080, mw = wide ? W - 160 : W, mh = wide ? H - (x.i ? 268 : 190) : H, w = Math.min(mw, mh * r); return { w, h: w / r }; }, step = W + GAP;
  const state = useRef({ k, list, bare, play }); state.current = { k, list, bare, play };

  // ---------- moving
  const pose = () => { if (!cur.current) return; if (g.mode) cur.current.style.willChange = 'transform'; cur.current.style.transform = g.s === 1 && !g.tx && !g.ty ? '' : `translate(${g.tx.toFixed(2)}px, ${g.ty.toFixed(2)}px) scale(${g.s.toFixed(4)})`; };
  const still = () => { g.s = 1; g.tx = g.ty = 0; };
  const ends = (s: number) => { const f = fit(state.current.list[state.current.k]); return { x: Math.max(0, (f.w * s - W) / 2), y: Math.max(0, (f.h * s - H) / 2) }; };
  /** Eases the picture to a place and size. */
  const ease = (s: number, x: number, y: number, ms = 280) => { const el = cur.current, from = el && getComputedStyle(el).transform; g.s = s; g.tx = x; g.ty = y; pose(); const a = el?.animate([{ transform: from === 'none' ? 'translate(0px, 0px) scale(1)' : from! }, { transform: el.style.transform || 'translate(0px, 0px) scale(1)' }], { duration: calm.matches ? 0 : ms, easing: EASE }); if (a) a.onfinish = () => { if (!g.mode) el!.style.willChange = ''; }; if (s > 1.5) sharpen(); };
  const slide = (dx: number) => { if (reel.current) reel.current.style.transform = dx ? `translateX(${dx.toFixed(2)}px)` : ''; if (!g.scrub) film(state.current.k - dx / step); };
  /** The strip follows, and makes a little room around the picture you see. */
  const film = (p: number, move = true) => { const el = strip.current; if (!el) return; if (move) el.scrollLeft = p * THUMB; el.querySelectorAll<HTMLElement>('button').forEach((b) => { const d = Number(b.dataset.n) - p; b.style.transform = `translateX(${(clamp(d, -1, 1) * 7).toFixed(1)}px) scale(${(1 + 0.2 * Math.max(0, 1 - Math.abs(d))).toFixed(3)})`; }); };
  const show = (j: number) => { const x = state.current.list[j]; if (!x) return; still(); setPlay(null); setId(x.m.id); };
  /** Lets the reel run to the next picture, or back. */
  const run = (from: number, to: number, land: () => void) => { cancelAnimationFrame(g.glide); const t0 = performance.now(), end = () => { cancelAnimationFrame(g.glide); g.land = null; land(); }, ms = calm.matches ? 0 : 340; g.land = end; const f = (t: number) => { const p = ms ? clamp((t - t0) / ms, 0, 1) : 1; slide(from + (to - from) * out(p)); if (p < 1) g.glide = requestAnimationFrame(f); else end(); }; g.glide = requestAnimationFrame(f); };
  const turn = (by: number, dx = 0) => { g.land?.(); const j = state.current.k + by; if (!state.current.list[j]) return run(dx, 0, () => slide(0)); buzz('select'); g.scrub = 0; run(dx, -by * step, () => show(j)); };
  /* The reel starts from its middle again as soon as the next picture is the current one. */
  useLayoutEffect(() => { if (reel.current) reel.current.style.transform = ''; if (cur.current) cur.current.style.transform = ''; hide?.(id); }, [id]); useLayoutEffect(() => { film(k, !g.scrub); if (k > list.length - 14) more?.(); }, [k, list.length]);
  useEffect(() => () => { hide?.(''); cancelAnimationFrame(g.glide); clearTimeout(g.tap); clearTimeout(g.scrub); }, []);
  useEffect(() => { if (!list.length) close(); else if (found < 0) setId(now.m.id); }, [list]);
  useEffect(() => { const f = () => { still(); turned((n) => n + 1); requestAnimationFrame(() => slide(0)); }; addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  useEffect(() => { if (native) void ask('quiet', { on: bare }).catch(() => {}); return () => { if (native && bare) void ask('quiet', { on: false }).catch(() => {}); }; }, [bare]);

  // ---------- coming and going
  /** What the picture has to look like to lie exactly on the place it came from. */
  const onto = (r: DOMRect) => { const f = fit(state.current.list[state.current.k]), s = Math.max(r.width / f.w, r.height / f.h), cx = (f.w - r.width / s) / 2, cy = (f.h - r.height / s) / 2; const c = round?.(state.current.list[state.current.k].m.id) ?? 0, cut = cx > 1 || cy > 1 || c > 0; return [{ transform: `translate(${r.left + r.width / 2 - W / 2}px, ${r.top + r.height / 2 - H / 2}px) scale(${s})`, ...(cut && { clipPath: `inset(${cy}px ${cx}px round ${c / s}px)` }) }, { transform: 'translate(0px, 0px) scale(1)', ...(cut && { clipPath: 'inset(0px 0px round 0px)' }) }]; };
  const controls = () => box.current!.querySelectorAll<HTMLElement>('.ctl');
  useLayoutEffect(() => {
    box.current?.focus({ preventScroll: true }); if (calm.matches || again) return; const r = place?.(at, false), el = cur.current!; [ground.current!, ...controls()].forEach((x) => x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' }));
    if (r) { const over = el.parentElement!; over.classList.add('over'); el.animate(onto(r), { duration: 380, easing: EASE }).onfinish = () => over.classList.remove('over'); } else el.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE });
  }, []);
  const leave = () => {
    if (g.leaving) return; g.land?.(); g.leaving = true; const x = state.current.list[state.current.k], el = cur.current, end = () => { if (gone) return; gone = true; hide?.(''); close(); }; let gone = false; if (calm.matches || !el || !x) return end();
    const r = state.current.play ? null : place?.(x.m.id, true) ?? null, was = getComputedStyle(el).transform, dim = (y: HTMLElement) => y.animate([{ opacity: getComputedStyle(y).opacity }, { opacity: 0 }], { duration: 240, easing: 'ease-out', fill: 'forwards' }); hide?.(x.m.id); dim(ground.current!); controls().forEach(dim); el.parentElement!.classList.add('over');
    const [far, near] = r ? onto(r) : [{ transform: `translate(${g.tx}px, ${g.ty + 40}px) scale(${g.s * 0.9})`, opacity: 0 }, { opacity: 1 }];
    el.animate([{ ...near, transform: was === 'none' ? 'translate(0px, 0px) scale(1)' : was }, far], { duration: r ? 340 : 220, easing: EASE, fill: 'forwards' }).onfinish = end; setTimeout(end, 500);
  };
  useEffect(() => { const f = (e: KeyboardEvent) => { if (document.getElementById('over')!.lastElementChild !== box.current) return; if (e.key === 'Escape') leave(); else if (e.key === 'ArrowRight') turn(1); else if (e.key === 'ArrowLeft') turn(-1); else if (e.key === ' ') setBare((b) => !b); else return; e.preventDefault(); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [size]);

  // ---------- video
  const start = async () => {
    const x = now; try {
      const d = await read<Detail>(`/api/items/${x.i?.id}`), n = d.media.findIndex((y) => y.id === x.m.id), film = d.media[n + 1]; if (film?.kind === 'video') return setPlay({ id: x.m.id, file: film.id });
      const c = d.data.clips?.[x.m.id] ?? (await api<Clip>('GET', `/api/items/${d.id}/clip/${x.m.id}?fresh=1`)); setPlay({ id: x.m.id, url: c.url });
    } catch { say('This video does not play here', x.i?.url ? { label: 'Open source page', go: () => visit(x.i!.url!) } : undefined); }
  };

  // ---------- fingers
  const sharpen = () => { const el = cur.current?.querySelector<HTMLImageElement>('img.hi'), m = state.current.list[state.current.k]?.m; if (!el || !m || el.dataset.o || (m.w ?? 0) <= 1000) return; el.dataset.o = '1'; const i = new Image(); i.src = pic(m.id, 'o'); i.decode().then(() => { if (el.isConnected) el.src = i.src; }, () => {}); };
  useEffect(() => {
    const el = box.current!, mid = (t: TouchList) => ({ x: (t[0].clientX + t[1].clientX) / 2 - W / 2, y: (t[0].clientY + t[1].clientY) / 2 - H / 2, d: Math.max(20, Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)) }), ctl = (e: Event) => !!(e.target as HTMLElement).closest?.('.ctl, .go');
    const down = (e: TouchEvent) => {
      if (ctl(e) || g.leaving) { g.mode = 'none'; return; } g.land?.(); if (g.scrub) { clearTimeout(g.scrub); g.scrub = 0; }
      if (e.touches.length === 2) { const m = mid(e.touches); g.mode = 'pinch'; g.d0 = m.d; g.s0 = g.s; g.x0 = m.x - g.tx; g.y0 = m.y - g.ty; if (g.dx) slide(0); g.dx = g.dy = 0; return; }
      const t = e.touches[0]; g.mode = ''; g.x = t.clientX; g.y = t.clientY; g.t = e.timeStamp; g.dx = g.dy = g.v = 0; g.x0 = g.tx; g.y0 = g.ty; g.d0 = 0;
    };
    const move = (e: TouchEvent) => {
      if (g.mode === 'none') return; if (e.cancelable) e.preventDefault();
      if (g.mode === 'pinch') { if (e.touches.length < 2) return; const m = mid(e.touches), raw = g.s0 * (m.d / g.d0); g.s = raw < 1 ? 1 - (1 - raw) * 0.45 : raw > 6 ? 6 + (raw - 6) * 0.2 : raw; g.tx = m.x - g.x0 * (g.s / g.s0); g.ty = m.y - g.y0 * (g.s / g.s0); pose(); return; }
      const t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y; if (!g.mode) { if (Math.hypot(dx, dy) < 7) return; g.mode = g.s > 1.02 ? 'pan' : Math.abs(dx) > Math.abs(dy) ? 'slide' : dy > 0 ? 'drop' : 'none'; if (g.mode === 'none') return; clearTimeout(g.tap); g.tapAt = 0; }
      const dt = Math.max(1, e.timeStamp - g.t), axis = g.mode === 'drop' ? dy - g.dy : dx - g.dx; g.v = 0.55 * g.v + 0.45 * (axis / Math.min(64, dt)); g.t = e.timeStamp; g.dx = dx; g.dy = dy;
      if (g.mode === 'slide') { const { k, list } = state.current, edge = (dx > 0 && k === 0) || (dx < 0 && k === list.length - 1); slide(edge ? dx * 0.3 : dx); }
      else if (g.mode === 'pan') { const m = ends(g.s); g.tx = give(g.x0 + dx, -m.x, m.x); g.ty = give(g.y0 + dy, -m.y, m.y); pose(); }
      else { const p = clamp(dy / H, 0, 1); g.s = 1 - p * 0.45; g.tx = dx * 0.9; g.ty = dy; pose(); const o = String(clamp(1 - p * 1.7, 0, 1)); ground.current!.style.opacity = o; controls().forEach((x) => { x.style.opacity = state.current.bare ? '' : String(clamp(1 - p * 6, 0, 1)); }); }
    };
    const up = (e: TouchEvent) => {
      const m = g.mode; if (m === 'none') { if (!e.touches.length) g.mode = ''; return; }
      if (m === 'pinch') { if (e.touches.length > 1) return; const s = clamp(g.s, 1, 5), b = ends(s); if (s === 1) ease(1, 0, 0); else ease(s, clamp(g.tx * (s / g.s), -b.x, b.x), clamp(g.ty * (s / g.s), -b.y, b.y)); g.mode = 'none'; if (!e.touches.length) g.mode = ''; return; }
      g.mode = ''; if (m === 'slide') { const far = g.dx + g.v * 160, by = far < -W * 0.42 ? 1 : far > W * 0.42 ? -1 : 0, { k, list } = state.current, edge = !list[k + by]; return by && !edge ? turn(by, g.dx) : run((g.dx > 0 && k === 0) || (g.dx < 0 && k === list.length - 1) ? g.dx * 0.3 : g.dx, 0, () => slide(0)); }
      if (m === 'pan') { const b = ends(g.s); return ease(g.s, clamp(g.tx + g.v * 90, -b.x, b.x), clamp(g.ty, -b.y, b.y), 360); }
      if (m === 'drop') { if (g.dy > 110 || g.v > 0.55) return leave(); ground.current!.style.opacity = ''; controls().forEach((x) => { x.style.opacity = ''; }); return ease(1, 0, 0); }
      /* A tap. Two of them make it larger, so one waits for a moment. */
      if (state.current.play) return; if (e.cancelable) e.preventDefault(); const t = e.changedTouches[0], px = t.clientX - W / 2, py = t.clientY - H / 2;
      if (g.tapAt && e.timeStamp - g.tapAt < 280) { clearTimeout(g.tap); g.tapAt = 0; if (g.s > 1.02) return ease(1, 0, 0, 340); const f = fit(state.current.list[state.current.k]), s = clamp(Math.max(W / f.w, H / f.h), 2.2, 3.4), b = ends(s); return ease(s, clamp(px - px * s, -b.x, b.x), clamp(py - py * s, -b.y, b.y), 340); }
      g.tapAt = e.timeStamp; g.tap = window.setTimeout(() => { g.tapAt = 0; setBare((b) => !b); }, 250);
    };
    el.addEventListener('touchstart', down, { passive: true }); el.addEventListener('touchmove', move, { passive: false }); el.addEventListener('touchend', up, { passive: false }); el.addEventListener('touchcancel', up);
    return () => { el.removeEventListener('touchstart', down); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', up); el.removeEventListener('touchcancel', up); };
  }, [size]);

  // ---------- the strip
  const half = Math.ceil(W / THUMB / 2) + 6, [mid, setMid] = useState(k), from = Math.max(0, mid - half), thumbs = many ? list.slice(from, mid + half) : [];
  useEffect(() => { if (Math.abs(k - mid) > 3) setMid(k); }, [k]); useLayoutEffect(() => { if (strip.current) film(strip.current.scrollLeft / THUMB, false); }, [mid]);
  const scrub = () => { clearTimeout(g.scrub); g.scrub = window.setTimeout(() => { const el = strip.current; if (!el || g.mode === 'none') return scrub(); const p = state.current.k * THUMB; if (Math.abs(el.scrollLeft - p) > 1) el.scrollTo({ left: p, behavior: 'smooth' }); g.scrub = window.setTimeout(() => { g.scrub = 0; }, 350); }, 140); };
  const rolled = () => { const el = strip.current!, p = el.scrollLeft / THUMB; if (!g.scrub) return; film(p, false); const j = clamp(Math.round(p), 0, list.length - 1); if (Math.abs(j - mid) > 3) setMid(j); if (j !== state.current.k) { show(j); state.current.k = j; buzz('tick'); } scrub(); };
  const jump = (j: number) => { const d = j - state.current.k; g.scrub = 0; if (!d) return; if (Math.abs(d) === 1) return turn(d); buzz('select'); show(j); };

  if (!now) return null; const i = now.i && (known.get(now.i.id) ?? now.i), name = i && (i.title || i.author || 'Open entry');
  return <Over><div ref={box} class={`viewer${bare ? ' bare' : ''}`} role="dialog" aria-label="Picture" tabIndex={-1}><div class="ground" ref={ground} />
    <div class="reel" ref={reel}>{[k - 1, k, k + 1].map((j) => { const x = list[j]; if (!x) return null; const f = fit(x), on = j === k, p = on && play?.id === x.m.id ? play : null, m = pic(x.m.id);
      return <div key={x.m.id} style={`left:${(j - k) * step}px;right:${-(j - k) * step}px`} aria-hidden={!on} onClick={(e) => { if (e.target === e.currentTarget) leave(); }}><div class="pic" ref={on ? cur : undefined} style={`width:${f.w.toFixed(2)}px;height:${f.h.toFixed(2)}px`} onClick={() => { if (!p) setBare(!bare); }}>
        {x.m.kind === 'video' ? <Video id={x.m.id} controls playsinline autoplay={on} preload="metadata" /> : p ? p.file ? <Video id={p.file} controls autoplay playsinline poster={m} /> : <video src={p.url} controls autoplay playsinline poster={m} /> : <><Still m={x.m} learn={(v) => { if (!(x.m.w && x.m.h) && !sizes[x.m.id]) learn({ ...sizes, [x.m.id]: v }); }} />
          {x.video && <button type="button" class="go" aria-label="Play the video" onClick={(e) => { e.stopPropagation(); void start(); }}><span class="play" /></button>}</>}</div></div>; })}</div>
    <div class="ctl t">{!i && many ? <span class="name num" style="padding:0 18px;font-size:14px">{k + 1} of {count(list.length, 'picture')}</span> : null}<span class="grow" />
      <Circ n="share" label="Share picture" on={() => void share({ media: now.m.id })} />{i && <Circ n="more" label="More" at={(el) => { const e = entry(i); void openMenu(el, e.menu, e.run); }} />}<Circ n="close" label="Close" on={leave} /></div>
    {(i || many) && <div class="ctl b">{i && <a class="name" href={`#/i/${i.id}${now.m === now.i!.media[0] ? '' : `?at=${now.m.id}`}`} aria-label={`Open ${name}`} onClick={() => off?.(now.m.id)}><span class="fades">{name}</span><Ic n="chev" s={16} /></a>}
      {many && <div class="strip"><div ref={strip} onScroll={rolled} onTouchStart={() => { g.land?.(); clearTimeout(g.scrub); g.scrub = 1; buzz('ready'); }} onTouchEnd={scrub} onWheel={() => { g.scrub ||= 1; }}><Film n={list.length}>{thumbs.map((x, n) => <button type="button" key={x.m.id} data-n={from + n} aria-label={`Picture ${from + n + 1}`} style={`left:calc((100% - ${(list.length - 1) * THUMB}px) / 2 + ${(from + n) * THUMB - 15}px)`} onClick={() => jump(from + n)}><img src={pic(x.m.kind === 'video' ? list[from + n - 1]?.m.id ?? x.m.id : x.m.id, 's')} alt="" decoding="async" draggable={false} onError={(e) => { e.currentTarget.style.opacity = '0'; }} /></button>)}</Film></div></div>}</div>}</div></Over>;
}
/** The small one is there already. The better one takes its place once it is complete. */
function Still({ m, learn }: { m: Pic; learn: (r: number) => void }) {
  const big = pic(m.id), [small] = useState(() => (had.has(big) ? '' : pic(m.id, 's'))), size = (e: { currentTarget: HTMLImageElement }) => { const y = e.currentTarget; if (y.naturalWidth) learn(y.naturalWidth / y.naturalHeight); };
  return <>{small && <img src={small} alt="" decoding="sync" draggable={false} onLoad={size} />}<img class="hi" src={big} alt={m.alt} decoding={small ? 'async' : 'sync'} draggable={false} style={small ? 'opacity:0' : ''} onLoad={(e) => { had.add(big); size(e); e.currentTarget.style.opacity = '1'; }} /></>;
}
/** As wide as all of them, with the middle of the first and the last in the middle of the strip. */
const Film = ({ n, children }: { n: number; children: preact.ComponentChildren }) => <div style={`width:calc(100% + ${(n - 1) * THUMB}px)`}>{children}</div>;
