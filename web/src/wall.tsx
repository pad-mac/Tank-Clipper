import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { buzz, pic, type Card, type Pic } from './api.ts';
import { group, openMenu } from './held.tsx';
import { had, Circ } from './ui.tsx';
import { Viewer, type Shown } from './viewer.tsx';

/** Pictures edge to edge, each in its own shape. Pinch to make them larger or smaller: they move to their new places instead of being drawn anew.
    A row ends as soon as it is low enough, and is then stretched to the full width. That is why rows differ a little in height, and why nothing is cut off. */
type Cell = { i: Card; m: Pic; r: number };
type Plan = { x: Float32Array; y: Float32Array; w: Float32Array; h: Float32Array; high: number };
type Way = 'adaptive' | 'waterfall';
type El = { a: HTMLAnchorElement; img: HTMLImageElement; w: number; h: number; at: string; big: boolean };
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
class Pictures {
  cells: Cell[] = []; way: Way; level: number; private at = new Map<string, number>(); private w = 0; private plans = new Map<string, Plan>(); private els = new Map<string, El>(); private hidden = ''; private frame = 0; private stopped = false;
  private hold: { k: number; v: number; sy: number } | null = null; private z = 0; private pinch: { d: number; z: number; y: number } | null = null; private calm = matchMedia('(prefers-reduced-motion: reduce)'); private undo: (() => void)[] = [];
  constructor(private box: HTMLElement, private page: HTMLElement, private head: HTMLElement | null, private open: (k: number) => void) {
    const k = kept(); this.way = k.way; this.level = k.level; this.w = box.clientWidth;
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement, n: K, f: (e: HTMLElementEventMap[K]) => void, passive = true) => { el.addEventListener(n, f as EventListener, { passive }); this.undo.push(() => el.removeEventListener(n, f as EventListener)); };
    on(page, 'scroll', () => { if (!this.moving) this.rest(); });
    on(page, 'touchstart', (e) => { if (e.touches.length !== 2 || !this.cells.length) return; if (e.cancelable) e.preventDefault(); this.finish(); const [a, b] = [e.touches[0], e.touches[1]], y = (a.clientY + b.clientY) / 2; this.grab((a.clientX + b.clientX) / 2, y); this.z = this.level; this.pinch = { d: Math.max(24, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)), z: this.level, y }; buzz('ready'); }, false);
    on(page, 'touchmove', (e) => { const p = this.pinch; if (!p || e.touches.length < 2) return; if (e.cancelable) e.preventDefault(); const [a, b] = [e.touches[0], e.touches[1]], was = Math.round(this.z), to = size(p.z) + Math.log(Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / p.d); this.z = level(to); this.hold!.sy = (a.clientY + b.clientY) / 2; if (Math.round(this.z) !== was) buzz('select'); this.show(); }, false);
    const end = (e: TouchEvent) => { const p = this.pinch; if (!p || e.touches.length > 1) return; this.pinch = null; const d = this.z - p.z, to = clamp(Math.abs(d) > 0.18 && Math.round(this.z) === p.z ? p.z + Math.sign(d) : Math.round(this.z), 0, LAST); this.settle(to, 300); };
    on(page, 'touchend', end); on(page, 'touchcancel', end);
    let turned = 0; on(page, 'wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); turned -= e.deltaY; if (Math.abs(turned) > 40 && !this.moving) { this.step(Math.sign(turned), e.clientX, e.clientY); turned = 0; } }, false);
    on(box, 'click', (e) => { const a = (e.target as HTMLElement).closest('a'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); const k = this.at.get(a.dataset.m!); if (k !== undefined) this.open(k); });
    const o = new ResizeObserver(() => { const w = box.clientWidth; if (!w || w === this.w) return; this.finish(); this.grab(w / 2, page.clientHeight / 2); const h = this.hold!; this.w = w; this.plans.clear(); this.land(this.goal(this.plan(), h)); }); o.observe(box); this.undo.push(() => o.disconnect());
  }
  stop() { this.stopped = true; cancelAnimationFrame(this.frame); this.undo.forEach((f) => f()); }
  private get moving() { return !!this.pinch || !!this.frame; }
  private plan(way = this.way, level = this.level) { const k = `${way}:${level}`; let p = this.plans.get(k); if (!p) this.plans.set(k, (p = way === 'adaptive' && level < LAST ? rows(this.cells, this.w, level) : lanes(this.cells, this.w, level))); return p; }
  private keep() { try { localStorage.setItem(KEY, JSON.stringify({ way: this.way, level: this.level })); } catch { /* private mode */ } }
  private get top() { return this.box.getBoundingClientRect().top; }

  /** Other pictures, or more of them. Those that stay move over. */
  set(cells: Cell[]) {
    const was = this.at, old = this.cells.length ? this.plan() : null, same = !old || this.cells.every((c, k) => cells[k]?.m.id === c.m.id && cells[k].r === c.r); this.finish(); if (!same) this.grab(this.w / 2, this.page.clientHeight / 2); const held = this.hold && this.cells[this.hold.k]?.m.id;
    this.cells = cells; this.at = new Map(cells.map((c, k) => [c.m.id, k])); this.plans.clear(); for (const [id, e] of this.els) if (!this.at.has(id)) { e.a.remove(); this.els.delete(id); } if (same || !old) return this.rest();
    const p = this.plan(), k = held ? this.at.get(held) : undefined, from = Int32Array.from(cells, (c) => was.get(c.m.id) ?? -1);
    if (k === undefined || this.calm.matches) return this.land(clamp(this.page.scrollTop, 0, this.far(p)));
    const s0 = this.page.scrollTop, h = { ...this.hold!, k }, s1 = this.goal(p, h); this.box.style.height = `${Math.max(old.high, p.high)}px`; this.run(MOVE, (t) => this.mix(old, 0, p, s0 - s1, t, from), () => this.land(s1));
  }
  /** One step larger or smaller, around the middle of what you see or the point you are at. */
  step(by: number, x = this.w / 2, y = this.page.clientHeight / 2) { this.finish(); const to = clamp(this.level + by, 0, LAST); if (to === this.level || !this.cells.length) return; this.grab(x, y); this.z = this.level; this.settle(to, MOVE); }
  arrange(way: Way) { this.finish(); if (way === this.way) return; const old = this.plan(); this.grab(this.w / 2, this.page.clientHeight / 2); this.way = way; this.keep(); const p = this.plan(), s0 = this.page.scrollTop, s1 = this.goal(p, this.hold!); this.box.style.height = `${Math.max(old.high, p.high)}px`; if (this.calm.matches) return this.land(s1); this.run(MOVE + 80, (t) => this.mix(old, 0, p, s0 - s1, t), () => this.land(s1)); }

  /** The picture under a point, and where in it. It stays there while all others move. */
  private grab(x: number, y: number) { const p = this.plan(), t = y - this.top; let k = 0, best = Infinity; for (let j = 0; j < this.cells.length; j++) { const dy = Math.max(p.y[j] - t, 0, t - p.y[j] - p.h[j]), dx = Math.max(p.x[j] - x, 0, x - p.x[j] - p.w[j]), d = dy * 4 + dx; if (d < best) { best = d; k = j; if (!d) break; } } this.hold = { k, v: p.h[k] ? clamp((t - p.y[k]) / p.h[k], 0, 1) : 0, sy: y }; }
  private tail() { return this.page.scrollHeight - this.box.offsetTop - this.box.offsetHeight; }
  private far(p: Plan) { return Math.max(0, this.box.offsetTop + p.high + this.tail() - this.page.clientHeight); }
  /** How far the page has to be scrolled for the held picture to stay where it is. */
  private goal(p: Plan, h: { k: number; v: number; sy: number }) { return clamp(this.box.offsetTop + p.y[h.k] + h.v * p.h[h.k] - (h.sy - this.page.getBoundingClientRect().top), 0, this.far(p)); }
  private show(shift = 0) {
    const h = this.hold!, a = Math.min(LAST - 1, Math.floor(this.z)), t = this.z - a, A = this.plan(this.way, a), B = this.plan(this.way, a + 1), s = h.sy - this.top, soft = t * t * (3 - 2 * t);
    let ya = s - A.y[h.k] - h.v * A.h[h.k], yb = s - B.y[h.k] - h.v * B.h[h.k]; const y = ya + (yb - ya) * soft, over = Math.max(0, y - this.page.scrollTop) - shift; ya -= over; yb -= over; this.mix(A, ya, B, yb, soft);
  }
  private settle(to: number, ms: number) {
    const z0 = this.z, h = this.hold!, p = this.plan(this.way, to), s0 = this.page.scrollTop, s1 = this.goal(p, h), s = h.sy - this.top, end = Math.min(s - p.y[h.k] - h.v * p.h[h.k], s0), shift = s0 - s1 - end;
    const done = () => { this.level = to; this.keep(); this.land(s1); }; if (this.calm.matches) return done(); this.run(ms, (t) => { this.z = z0 + (to - z0) * t; this.show(shift * t); }, done);
  }
  private last: (() => void) | null = null;
  private run(ms: number, f: (t: number) => void, done: () => void) {
    const t0 = performance.now(), end = () => { cancelAnimationFrame(this.frame); this.frame = 0; this.last = null; done(); }; this.last = end;
    const go = (now: number) => { if (this.stopped) return; const p = clamp((now - t0) / ms, 0, 1); if (p >= 1) return end(); f(out(p)); this.frame = requestAnimationFrame(go); }; this.frame = requestAnimationFrame(go); f(0);
  }
  private finish() { this.last?.(); }
  /** Everything stands still again: real sizes, real scroll position, in one go. */
  private land(scroll: number) { this.hold = null; this.box.classList.remove('moving'); if (this.head) this.head.style.transform = ''; this.box.style.height = `${this.plan().high}px`; if (Math.abs(this.page.scrollTop - scroll) > 0.5) this.page.scrollTop = scroll; this.rest(); }
  rest() {
    if (!this.w) return; const p = this.plan(), y0 = -this.top - OVER, y1 = y0 + this.page.clientHeight + 2 * OVER, seen = new Set<string>(); this.box.style.height = `${p.high}px`;
    for (let k = 0; k < this.cells.length; k++) { if (p.y[k] > y1 || p.y[k] + p.h[k] < y0) continue; const id = this.cells[k].m.id, e = this.el(k); seen.add(id); if (e.w !== p.w[k] || e.h !== p.h[k]) { e.w = p.w[k]; e.h = p.h[k]; e.a.style.width = `${p.w[k]}px`; e.a.style.height = `${p.h[k]}px`; } this.put(e, `translate(${p.x[k]}px, ${p.y[k]}px)`); e.a.style.opacity = id === this.hidden ? '0' : ''; this.sharpen(e, id, p.w[k]); }
    for (const [id, e] of this.els) if (!seen.has(id)) { e.a.remove(); this.els.delete(id); }
  }
  private put(e: El, at: string) { if (e.at !== at) { e.at = at; e.a.style.transform = at; } if (e.a.className) e.a.className = ''; }
  /** Between two arrangements. What is far away in one of them comes from just outside the screen. */
  private mix(A: Plan, ya: number, B: Plan, yb: number, t: number, from?: Int32Array) {
    this.box.classList.add('moving'); const high = this.page.clientHeight, y0 = -this.top, y1 = y0 + high; if (this.head) this.head.style.transform = `translateY(${(ya + (yb - ya) * t).toFixed(2)}px)`;
    for (let k = 0; k < this.cells.length; k++) {
      const j = from ? from[k] : k, id = this.cells[k].m.id, bh = B.h[k]; let b = B.y[k] + yb, a = j < 0 ? b : A.y[j] + ya; const ah = j < 0 ? bh : A.h[j];
      if (Math.abs(a - b) > high) { if (a + ah < y0 || a > y1) a = b + Math.sign(a - b) * high; else if (b + bh < y0 || b > y1) b = a + Math.sign(b - a) * high; }
      const y = a + (b - a) * t, h = ah + (bh - ah) * t; if (y > y1 + 160 || y + h < y0 - 160) { const e = this.els.get(id); if (e && !e.a.className) e.a.className = 'out'; continue; }
      const e = this.el(k), ax = j < 0 ? B.x[k] : A.x[j], aw = j < 0 ? B.w[k] : A.w[j]; if (!e.w) { e.w = B.w[k]; e.h = bh; e.a.style.width = `${B.w[k]}px`; e.a.style.height = `${bh}px`; }
      this.put(e, `translate(${(ax + (B.x[k] - ax) * t).toFixed(2)}px, ${y.toFixed(2)}px) scale(${((aw + (B.w[k] - aw) * t) / e.w).toFixed(4)})`); if (from) e.a.style.opacity = j < 0 ? t.toFixed(2) : '';
    }
  }
  private el(k: number): El {
    const c = this.cells[k], id = c.m.id; let e = this.els.get(id); if (e) return e; const a = document.createElement('a'), img = document.createElement('img'), s = pic(id, 's'), m = pic(id), src = had.has(m) ? m : s;
    a.href = `#/i/${c.i.id}${c.m === c.i.media[0] ? '' : `?at=${id}`}`; a.dataset.m = id; a.draggable = false; a.setAttribute('aria-label', c.i.title || c.i.author || 'Saved picture'); img.alt = c.m.alt || c.i.title; e = { a, img, w: 0, h: 0, at: '', big: src === m };
    if (had.has(src)) { img.decoding = 'sync'; img.className = 'on at-once'; } else { img.decoding = 'async'; img.onload = () => { had.add(src); img.className = 'on'; }; } img.src = src; a.append(img); if (c.i.video && c.m === c.i.media[0]) { const p = document.createElement('span'); p.className = 'play'; a.append(p); }
    if (id === this.hidden) a.style.opacity = '0'; this.els.set(id, e); this.box.append(a); return e;
  }
  /** A small picture that became large gets its better version, once that is complete. */
  private sharpen(e: El, id: string, w: number) { if (e.big || w * Math.min(3, devicePixelRatio || 1) <= 480) return; e.big = true; const src = pic(id), i = new Image(); i.src = src; i.decode().then(() => { had.add(src); e.img.onload = null; e.img.decoding = 'sync'; e.img.className = 'on at-once'; e.img.src = src; }, () => {}); }
  /** Brings a picture into view, says where it is, and keeps its place empty while it is shown large. */
  find(id: string, bring: boolean) { const k = this.at.get(id); if (k === undefined) return null; this.finish(); const p = this.plan(), high = this.page.clientHeight, y = this.top + p.y[k]; if (bring && (y < 90 || y + p.h[k] > high - 100)) { this.page.scrollTop = clamp(this.box.offsetTop + p.y[k] + p.h[k] / 2 - high / 2, 0, this.far(p)); this.rest(); } return this.els.get(id)?.a.getBoundingClientRect() ?? null; }
  hide(id: string) { const was = this.hidden; this.hidden = id; for (const x of [was, id]) { const e = x && this.els.get(x); if (e) e.a.style.opacity = x === id ? '0' : ''; } }
}
const size = (z: number) => { const a = Math.min(LAST - 1, Math.floor(z)); return Math.log(TALL[a]) + (z - a) * Math.log(TALL[a + 1] / TALL[a]); };
const level = (s: number) => { for (let a = 0; a < LAST; a++) if (s < Math.log(TALL[a + 1])) return Math.max(0, a + (s - Math.log(TALL[a])) / Math.log(TALL[a + 1] / TALL[a])); return LAST; };

let open: Pictures | null = null;
/** How the pictures are shown, behind one button. */
export const Ways = ({ every, set }: { every: boolean; set: (v: boolean) => void }) => <Circ n="view" label="How pictures are shown" at={(el) => {
  const way = open?.way ?? kept().way;
  void openMenu(el, [{ ...group({ id: 'out', label: 'Zoom out', icon: 'minus.magnifyingglass', stay: true }, { id: 'in', label: 'Zoom in', icon: 'plus.magnifyingglass', stay: true }), side: true },
    group({ id: 'adaptive', label: 'Adaptive', icon: 'rectangle.3.group', on: way === 'adaptive' }, { id: 'waterfall', label: 'Waterfall', icon: 'rectangle.split.3x1', on: way === 'waterfall' }),
    group({ id: 'grouped', label: 'One picture each', icon: 'square.stack', on: !every }, { id: 'all', label: 'All pictures', icon: 'square.grid.3x3', on: every })],
  (id) => { if (id === 'out' || id === 'in') open?.step(id === 'in' ? 1 : -1); else if (id === 'adaptive' || id === 'waterfall') open?.arrange(id); else set(id === 'all'); buzz('select'); });
}} />;

export function Wall({ items, every, more }: { items: Card[]; every: boolean; more?: () => void }) {
  const ref = useRef<HTMLDivElement>(null), wall = useRef<Pictures | null>(null), cells = useMemo(() => cellsOf(items, every), [items, every]), [shown, show] = useState('');
  useLayoutEffect(() => { const el = ref.current!, page = el.closest<HTMLElement>('.screen')!, w = new Pictures(el, page, page.querySelector<HTMLElement>('.pad.top'), (k) => show(w.cells[k].m.id)); wall.current = open = w; return () => { w.stop(); if (open === w) open = null; }; }, []);
  useLayoutEffect(() => wall.current!.set(cells), [cells]);
  const list = useMemo<Shown[]>(() => cells.map(({ i, m }) => ({ m, i, video: i.video && m === i.media[0] })), [cells]);
  useEffect(() => { if (shown && !cells.length) show(''); }, [cells]);
  return <><div ref={ref} class="wall" />{shown && <Viewer list={list} at={shown} more={more} place={(id, bring) => wall.current?.find(id, bring) ?? null} hide={(id) => wall.current?.hide(id)} close={() => show('')} />}</>;
}
