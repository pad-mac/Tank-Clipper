import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { buzz, pic, type Card, type Pic } from './api.ts';
import { group, type Choice } from './held.tsx';
import { onPicks, picks } from './select.ts';
import { pin, pinned } from './state.ts';
import { had } from './ui.tsx';
import { Viewer, type Shown } from './viewer.tsx';

/** Pictures edge to edge, each in its own shape. Pinch to make them larger or smaller: they move to their new places instead of being drawn anew.
    A row ends as soon as it is low enough, and is then stretched to the full width. That is why rows differ a little in height, and why nothing is cut off. */
type Cell = { i: Card; m: Pic; r: number };
type Plan = { x: Float32Array; y: Float32Array; w: Float32Array; h: Float32Array; high: number };
type Way = 'adaptive' | 'waterfall';
type El = { a: HTMLAnchorElement; img: HTMLImageElement; i: string; mark?: HTMLElement; w: number; h: number; at: string; big: boolean };
const GAP = 2, OVER = 700, LAST = 5, USUAL = 3, MOVE = 380;
/* Six steps, from many small ones to one across the full width: how tall a row may be at most on an iPhone, and how many columns stand side by side. */
const TALL = [65, 87, 110, 139, 196, 402], LANES = [6, 5, 4, 3, 2, 1];
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), grow = (w: number) => clamp(Math.sqrt(w / 402), 1, 1.7), out = (p: number) => 1 - (1 - p) ** 3.4;
const cellsOf = (items: Card[], every: boolean): Cell[] => items.flatMap((i) => (every ? i.media : i.media.slice(0, 1)).map((m) => ({ i, m, r: m.w && m.h ? clamp(m.w / m.h, 0.4, 3) : 1 })));
const plan = (n: number): Plan => ({ x: new Float32Array(n), y: new Float32Array(n), w: new Float32Array(n), h: new Float32Array(n), high: 0 });

function rows(c: Cell[], w: number, level: number): Plan {
  const p = plan(c.length), top = TALL[level] * grow(w), goal = w / top, px = devicePixelRatio || 1, snap = (v: number) => Math.round(v * px) / px; let y = 0, from = 0, sum = 0;
  const close = (to: number, s: number, full: boolean) => { const h = full ? (w - GAP * (to - from - 1)) / s : top * 0.92, y0 = snap(y), y1 = snap(y + h); let x = 0; for (let k = from; k < to; k++) { const e = x + h * c[k].r, x0 = snap(x), x1 = full && k === to - 1 ? w : snap(e); p.x[k] = x0; p.y[k] = y0; p.w[k] = x1 - x0; p.h[k] = y1 - y0; x = e + GAP; } y = y1 + GAP; from = to; };
  for (let k = 0; k < c.length; k++) {
    /* A very wide picture would squeeze a row that is almost full. It starts the next one. */
    if (sum > goal * 0.72 && sum + c[k].r > goal * 1.42) { close(k, sum, true); sum = 0; }
    sum += c[k].r; if (sum >= goal) { close(k + 1, sum, true); sum = 0; }
  }
  if (from < c.length) close(c.length, sum, sum > goal * 0.8); p.high = Math.max(0, y - GAP); return p;
}
function lanes(c: Cell[], full: number, level: number): Plan {
  const one = level === LAST, w = one ? Math.min(full, 760) : full, off = (full - w) / 2, n = one ? 1 : Math.max(LANES[level], Math.round(w / ((402 / LANES[level]) * grow(w)))), p = plan(c.length), cw = (w - GAP * (n - 1)) / n, px = devicePixelRatio || 1, snap = (v: number) => Math.round(v * px) / px, ends = new Array<number>(n).fill(0);
  for (let k = 0; k < c.length; k++) { let l = 0; for (let j = 1; j < n; j++) if (ends[j] < ends[l] - 1) l = j; const x0 = snap(off + l * (cw + GAP)), y0 = snap(ends[l]), y1 = snap(ends[l] + cw / c[k].r); p.x[k] = x0; p.y[k] = y0; p.w[k] = snap(off + l * (cw + GAP) + cw) - x0; p.h[k] = y1 - y0; ends[l] = y1 + GAP; }
  p.high = Math.max(0, Math.max(0, ...ends) - GAP); return p;
}

const KEY = 'tank.wall', kept = (): { way: Way; level: number } => { try { const k = JSON.parse(localStorage.getItem(KEY) ?? ''); return { way: k.way === 'waterfall' ? 'waterfall' : 'adaptive', level: clamp(Math.round(k.level), 0, LAST) || 0 }; } catch { return { way: 'adaptive', level: USUAL }; } };
/** Where a picture that is held lies on the screen, and which one it is. */
type Hold = { k: number; v: number; sx: number; sy: number };
class Pictures {
  cells: Cell[] = []; way: Way; level: number; private at = new Map<string, number>(); private w = 0; private plans = new Map<string, Plan>(); private els = new Map<string, El>(); private hidden = ''; private frame = 0; private stopped = false;
  private calm = matchMedia('(prefers-reduced-motion: reduce)'); private undo: (() => void)[] = [];
  /* While something moves: from how it lay to how it will lie, both measured from the held picture, and how much larger all of it is drawn. */
  private hold: Hold | null = null; private A!: Plan; private B!: Plan; private bs = 0; private as = 0; private map: Int32Array | null = null; private t0 = 0; private ms = 1; private zoom = 1; private shift = 0;
  private pinch: { d: number; s: number; to: number } | null = null; private last: (() => void) | null = null;
  constructor(private box: HTMLElement, private page: HTMLElement, private head: HTMLElement | null, private open: (k: number) => void) {
    const k = kept(); this.way = k.way; this.level = k.level; this.w = box.clientWidth;
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement, n: K, f: (e: HTMLElementEventMap[K]) => void, passive = true) => { el.addEventListener(n, f as EventListener, { passive }); this.undo.push(() => el.removeEventListener(n, f as EventListener)); };
    const two = (e: TouchEvent) => { const [a, b] = [e.touches[0], e.touches[1]]; return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, d: Math.max(24, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) }; };
    on(page, 'scroll', () => { if (!this.moving) this.rest(); });
    on(page, 'touchstart', (e) => { if (e.touches.length !== 2 || !this.cells.length) return; if (e.cancelable) e.preventDefault(); this.finish(); const m = two(e); this.grab(m.x, m.y); this.pinch = { d: m.d, s: this.size(this.level), to: this.level }; buzz('ready'); this.loop(); }, false);
    on(page, 'touchmove', (e) => {
      const p = this.pinch; if (!p || e.touches.length < 2) return; if (e.cancelable) e.preventDefault(); const m = two(e), lo = this.size(0), hi = this.size(LAST); let s = p.s + Math.log(m.d / p.d);
      /* All of it grows with your fingers. Past the middle to the next step, the pictures move over to how they lie there. Beyond the last step it only gives a little. */
      if (s < lo) s = lo + (s - lo) * 0.3; if (s > hi) s = hi + (s - hi) * 0.3; let to = p.to; while (to < LAST && s > this.size(to) + 0.54 * (this.size(to + 1) - this.size(to))) to++; while (to > 0 && s < this.size(to) - 0.54 * (this.size(to) - this.size(to - 1))) to--;
      if (to !== p.to) { p.to = to; buzz('select'); this.aim(this.plan(this.way, to), this.size(to), 300); } this.hold!.sy = m.y; this.zoom = s;
    }, false);
    const end = (e: TouchEvent) => { const p = this.pinch; if (!p || e.touches.length > 1) return; this.pinch = null; const d = this.zoom - p.s, near = p.to === this.level && Math.abs(d) > 0.1 ? clamp(p.to + Math.sign(d), 0, LAST) : p.to; if (near !== p.to) buzz('select'); this.settle(near, 340); };
    on(page, 'touchend', end); on(page, 'touchcancel', end);
    let turned = 0; on(page, 'wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); turned -= e.deltaY; if (Math.abs(turned) > 40 && !this.moving) { this.step(Math.sign(turned), e.clientX, e.clientY); turned = 0; } }, false);
    on(box, 'click', (e) => { const a = (e.target as HTMLElement).closest('a'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); const k = this.at.get(a.dataset.m!); if (k !== undefined) this.open(k); }, false);
    const o = new ResizeObserver(() => { const w = box.clientWidth; if (!w || w === this.w) return; this.finish(); if (!this.cells.length) { this.w = w; return; } this.grab(w / 2, page.clientHeight / 2); const h = this.hold!; this.w = w; this.plans.clear(); this.land(this.goal(this.plan(), h)); }); o.observe(box); this.undo.push(() => o.disconnect());
  }
  stop() { this.stopped = true; cancelAnimationFrame(this.frame); this.undo.forEach((f) => f()); }
  private get moving() { return !!this.pinch || !!this.last; }
  /** How large pictures are at a step, as a logarithm: what fingers do is a factor. */
  private size(l: number) { return Math.log(this.way === 'adaptive' ? TALL[l] : 402 / LANES[l]); }
  private plan(way = this.way, level = this.level) { const k = `${way}:${level}`; let p = this.plans.get(k); if (!p) this.plans.set(k, (p = way === 'adaptive' && level < LAST ? rows(this.cells, this.w, level) : lanes(this.cells, this.w, level))); return p; }
  private keep() { try { localStorage.setItem(KEY, JSON.stringify({ way: this.way, level: this.level })); } catch { /* private mode */ } }
  private get top() { return this.box.getBoundingClientRect().top; }

  /** Other pictures, or more of them. Those that stay move over. */
  set(cells: Cell[]) {
    const was = this.at, old = this.cells.length ? this.plan() : null, same = !old || this.cells.every((c, k) => cells[k]?.m.id === c.m.id && cells[k].r === c.r); this.finish(); if (!same) this.grab(this.w / 2, this.page.clientHeight / 2); const h = this.hold, held = h && this.cells[h.k]?.m.id;
    this.cells = cells; this.at = new Map(cells.map((c, k) => [c.m.id, k])); this.plans.clear(); for (const [id, e] of this.els) if (!this.at.has(id)) { e.a.remove(); this.els.delete(id); } if (same || !old || !h) return this.rest();
    const k = held ? this.at.get(held) : undefined; if (k === undefined || this.calm.matches) return this.land(clamp(this.page.scrollTop, 0, this.far(this.plan()))); h.k = k; this.map = Int32Array.from(cells, (c) => was.get(c.m.id) ?? -1); this.settle(this.level, MOVE);
  }
  /** One step larger or smaller, around the middle of what you see or the point you are at. */
  step(by: number, x = this.w / 2, y = this.page.clientHeight / 2) { this.finish(); const to = clamp(this.level + by, 0, LAST); if (to === this.level || !this.cells.length) return; this.grab(x, y); this.settle(to, MOVE); }
  arrange(way: Way) { this.finish(); if (way === this.way) return; if (this.cells.length) this.grab(this.w / 2, this.page.clientHeight / 2); this.way = way; this.zoom = this.as = this.bs = this.size(this.level); this.keep(); if (this.cells.length) this.settle(this.level, MOVE + 60); }

  /** Takes hold of the picture under a point. It stays there while all others move. */
  private grab(x: number, y: number) {
    const p = this.plan(), t = y - this.top; let k = 0, best = Infinity; for (let j = 0; j < this.cells.length; j++) { const dy = Math.max(p.y[j] - t, 0, t - p.y[j] - p.h[j]), dx = Math.max(p.x[j] - x, 0, x - p.x[j] - p.w[j]), d = dy * 4 + dx; if (d < best) { best = d; k = j; if (!d) break; } }
    const v = p.h[k] ? clamp((t - p.y[k]) / p.h[k], 0, 1) : 0; this.hold = { k, v, sx: x, sy: this.top + p.y[k] + v * p.h[k] }; this.map = null; this.A = this.B = this.lying(p); this.as = this.bs = this.zoom = this.size(this.level); this.t0 = 0; this.shift = 0;
  }
  /** An arrangement as seen from the held picture. */
  private lying(p: Plan): Plan { const h = this.hold!, o = p.y[h.k] + h.v * p.h[h.k]; return { ...p, y: p.y.map((y) => y - o), high: -o }; }
  private get part() { return out(clamp((performance.now() - this.t0) / this.ms, 0, 1)); }
  /** From wherever everything is right now to another arrangement. */
  private aim(p: Plan, size: number, ms: number) {
    const t = this.part, { A, B, map } = this, n = p.x.length, now = { x: new Float32Array(n), y: new Float32Array(n), w: new Float32Array(n), h: new Float32Array(n), high: A.high + (B.high - A.high) * t };
    for (const f of ['x', 'y', 'w', 'h'] as const) for (let k = 0; k < n; k++) { const j = map ? map[k] : k; now[f][k] = j < 0 ? NaN : A[f][j] + (B[f][j] - A[f][j]) * t; } this.map = null; this.as += (this.bs - this.as) * t; this.A = now; this.B = this.lying(p); this.bs = size; this.ms = ms; this.t0 = performance.now();
  }
  private tail() { return this.page.scrollHeight - this.box.offsetTop - this.box.offsetHeight; }
  private far(p: Plan) { return Math.max(0, this.box.offsetTop + p.high + this.tail() - this.page.clientHeight); }
  /** How far the page has to be scrolled for the held picture to stay where it is. */
  private goal(p: Plan, h: Hold) { return clamp(this.box.offsetTop + p.y[h.k] + h.v * p.h[h.k] - (h.sy - this.page.getBoundingClientRect().top), 0, this.far(p)); }
  private loop() { cancelAnimationFrame(this.frame); const f = () => { if (this.stopped || !this.pinch) return; this.draw(); this.frame = requestAnimationFrame(f); }; f(); }
  private settle(to: number, ms: number) {
    const p = this.plan(this.way, to), s0 = this.page.scrollTop, s1 = this.goal(p, this.hold!), done = () => { this.level = to; this.keep(); this.land(s1); }; if (this.calm.matches) return done();
    /* Near the ends of the page the picture cannot stay exactly where it is. */
    const z0 = this.zoom, z1 = this.size(to), top = this.top; this.aim(p, z1, ms); const end = Math.min(this.hold!.sy + this.B.high - top, s0), miss = s0 - s1 - end; cancelAnimationFrame(this.frame);
    const stop = () => { cancelAnimationFrame(this.frame); this.last = null; done(); }, f = () => { if (this.stopped) return; const t = this.part; if (t >= 1) return stop(); this.zoom = z0 + (z1 - z0) * t; this.shift = miss * t; this.draw(); this.frame = requestAnimationFrame(f); }; this.last = stop; f();
  }
  private finish() { this.pinch = null; if (this.last) this.last(); else if (this.hold) this.land(this.page.scrollTop); }
  /** Everything stands still again: real sizes, real scroll position, in one go. */
  private land(scroll: number) { this.hold = this.map = null; this.box.classList.remove('moving'); if (this.head) this.head.style.transform = ''; this.box.style.height = `${this.plan().high}px`; if (Math.abs(this.page.scrollTop - scroll) > 0.5) this.page.scrollTop = scroll; this.rest(); }
  rest() {
    if (!this.w) return; const p = this.plan(), y0 = -this.top - OVER, y1 = y0 + this.page.clientHeight + 2 * OVER, seen = new Set<string>(); this.box.style.height = `${p.high}px`;
    for (let k = 0; k < this.cells.length; k++) { if (p.y[k] > y1 || p.y[k] + p.h[k] < y0) continue; const id = this.cells[k].m.id, e = this.el(k); seen.add(id); if (e.w !== p.w[k] || e.h !== p.h[k]) { e.w = p.w[k]; e.h = p.h[k]; e.a.style.width = `${p.w[k]}px`; e.a.style.height = `${p.h[k]}px`; } this.put(e, `translate(${p.x[k]}px, ${p.y[k]}px)`); e.a.style.opacity = id === this.hidden ? '0' : ''; this.sharpen(e, id, p.w[k]); }
    for (const [id, e] of this.els) if (!seen.has(id)) { e.a.remove(); this.els.delete(id); }
  }
  private put(e: El, at: string) { if (e.at !== at) { e.at = at; e.a.style.transform = at; } if (e.a.className) e.a.className = ''; }
  /** One moment of a movement. What is far away in one of the two arrangements comes from just outside the screen. */
  private draw() {
    const { A, B } = this, h = this.hold!, t = this.part, q = Math.exp(this.zoom - (this.as + (this.bs - this.as) * t)), high = this.page.clientHeight, top = this.top; this.box.classList.add('moving');
    let o = h.sy; const start = o + (A.high + (B.high - A.high) * t) * q - top; o += this.shift - Math.max(0, start - this.page.scrollTop); if (this.head) this.head.style.transform = `translateY(${(o + (A.high + (B.high - A.high) * t) * q - top).toFixed(2)}px)`;
    for (let k = 0; k < this.cells.length; k++) {
      const id = this.cells[k].m.id, bh = B.h[k], fresh = Number.isNaN(A.y[k]); let b = B.y[k], a = fresh ? b : A.y[k]; const ah = fresh ? bh : A.h[k];
      if (Math.abs(a - b) > high) { const far = (v: number, x: number) => o + (v + x) * q < 0 || o + v * q > high; if (far(a, ah)) a = b + Math.sign(a - b) * high; else if (far(b, bh)) b = a + Math.sign(b - a) * high; }
      const y = o + (a + (b - a) * t) * q, x = (ah + (bh - ah) * t) * q; if (y > high + 160 || y + x < -160) { const e = this.els.get(id); if (e && !e.a.className) e.a.className = 'out'; continue; }
      const e = this.el(k), ax = fresh ? B.x[k] : A.x[k], aw = fresh ? B.w[k] : A.w[k]; if (!e.w) { e.w = B.w[k]; e.h = bh; e.a.style.width = `${B.w[k]}px`; e.a.style.height = `${bh}px`; }
      this.put(e, `translate(${(h.sx + (ax + (B.x[k] - ax) * t - h.sx) * q).toFixed(2)}px, ${(y - top).toFixed(2)}px) scale(${(((aw + (B.w[k] - aw) * t) * q) / e.w).toFixed(4)})`); if (id !== this.hidden) e.a.style.opacity = fresh ? t.toFixed(2) : '';
    }
  }
  private el(k: number): El {
    const c = this.cells[k], id = c.m.id; let e = this.els.get(id); if (e) return e; const a = document.createElement('a'), img = document.createElement('img'), s = pic(id, 's'), m = pic(id), src = had.has(m) ? m : s;
    a.href = `#/i/${c.i.id}${c.m === c.i.media[0] ? '' : `?at=${id}`}`; a.dataset.m = id; a.draggable = false; a.setAttribute('aria-label', c.i.title || c.i.author || 'Saved picture'); img.alt = c.m.alt || c.i.title; e = { a, img, i: c.i.id, w: 0, h: 0, at: '', big: src === m };
    if (had.has(src)) { img.decoding = 'sync'; img.className = 'on at-once'; } else { img.decoding = 'async'; img.onload = () => { had.add(src); img.className = 'on'; }; } img.src = src; a.append(img); if (c.i.video && c.m === c.i.media[0]) { const p = document.createElement('span'); p.className = 'play'; a.append(p); }
    if (id === this.hidden) a.style.opacity = '0'; this.els.set(id, e); if (picks.on) this.ticked(e); this.box.append(a); return e;
  }
  /** Shows which entries are selected. All pictures of an entry go together. */
  mark() { for (const e of this.els.values()) this.ticked(e); }
  private ticked(e: El) { const yes = picks.on && picks.ids.has(e.i); if (yes === !!e.mark) return; if (!yes) { e.mark!.remove(); e.mark = undefined; return; } const m = (e.mark = document.createElement('span')); m.className = 'mark'; m.setAttribute('role', 'img'); m.setAttribute('aria-label', 'Selected'); m.innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 12.5 4 4 8-9"/></svg>'; e.a.append(m); }
  /** A small picture that became large gets its better version, once that is complete. */
  private sharpen(e: El, id: string, w: number) { if (e.big || w * Math.min(3, devicePixelRatio || 1) <= 480) return; e.big = true; const src = pic(id), i = new Image(); i.src = src; i.decode().then(() => { had.add(src); e.img.onload = null; e.img.decoding = 'sync'; e.img.className = 'on at-once'; e.img.src = src; }, () => {}); }
  /** Says where a picture is, and brings it into view if asked to. Its place stays empty while it is shown large. */
  find(id: string, bring: boolean) { const k = this.at.get(id); if (k === undefined) return null; this.finish(); const p = this.plan(), high = this.page.clientHeight, y = this.top + p.y[k]; if (bring && (y < 90 || y + p.h[k] > high - 100)) { this.page.scrollTop = clamp(this.box.offsetTop + p.y[k] + p.h[k] / 2 - high / 2, 0, this.far(p)); this.rest(); } return this.els.get(id)?.a.getBoundingClientRect() ?? null; }
  hide(id: string) { const was = this.hidden; this.hidden = id; for (const x of [was, id]) { const e = x && this.els.get(x); if (e) e.a.style.opacity = x === id ? '0' : ''; } }
}

let open: Pictures | null = null;
/** What the view menu offers on top while you look at pictures only. */
export const wallMenu = (every: boolean): Choice[] => { const way = open?.way ?? kept().way; return [{ ...group({ id: 'out', label: 'Zoom out', icon: 'minus.magnifyingglass', stay: true }, { id: 'in', label: 'Zoom in', icon: 'plus.magnifyingglass', stay: true }), side: true },
  group({ id: 'adaptive', label: 'Adaptive', icon: 'rectangle.3.group', on: way === 'adaptive' }, { id: 'waterfall', label: 'Waterfall', icon: 'rectangle.split.3x1', on: way === 'waterfall' }),
  group({ id: 'grouped', label: 'One picture each', icon: 'square.stack', on: !every }, { id: 'all', label: 'All pictures', icon: 'square.grid.3x3', on: every })]; };
export const wallChose = (id: string, set: (every: boolean) => void) => { if (id === 'out' || id === 'in') open?.step(id === 'in' ? 1 : -1); else if (id === 'adaptive' || id === 'waterfall') open?.arrange(id); else set(id === 'all'); };

export function Wall({ items, every, more }: { items: Card[]; every: boolean; more?: () => void }) {
  const ref = useRef<HTMLDivElement>(null), wall = useRef<Pictures | null>(null), cells = useMemo(() => cellsOf(items, every), [items, every]), [shown, show] = useState(() => pinned<string>('pic') ?? ''), again = useRef(shown), there = useRef(false); if (shown && !there.current) there.current = cells.some((c) => c.m.id === shown);
  useLayoutEffect(() => { const el = ref.current!, page = el.closest<HTMLElement>('.screen')!, w = new Pictures(el, page, page.querySelector<HTMLElement>('.pad.top'), (k) => show(w.cells[k].m.id)); wall.current = open = w; return () => { w.stop(); if (open === w) open = null; }; }, []);
  useLayoutEffect(() => wall.current!.set(cells), [cells]); useEffect(() => { const f = () => wall.current?.mark(); f(); return onPicks(f); }, []);
  const list = useMemo<Shown[]>(() => cells.map(({ i, m }) => ({ m, i, video: i.video && m === i.media[0] })), [cells]);
  useEffect(() => { if (shown && there.current && !cells.length) show(''); }, [cells]);
  /* Opening the entry of a picture and going back leads to that picture again. */
  return <><div ref={ref} class="wall" />{shown && there.current && <Viewer again={again.current === shown} off={(pic) => pin({ pic })} list={list} at={shown} more={more} place={(id, bring) => wall.current?.find(id, bring) ?? null} hide={(id) => wall.current?.hide(id)} close={() => { again.current = ''; pin({ pic: undefined }); show(''); }} />}</>;
}
