import { useEffect, useReducer, useState } from 'preact/hooks';
import { buzz } from './api.ts';

/** Selecting several entries at once, wherever entries are shown. */
let on = false, chosen = new Set<string>(), here = '', wheres: string[] = []; const watch = new Set<() => void>(), tell = () => watch.forEach((f) => f());
export const picks = { get on() { return on; }, get ids() { return chosen; }, /** What "Select all" asks the server for. */ get here() { return here; }, /** The category and current you are in. */ get inside() { return wheres; } };
export const onPicks = (f: () => void) => { watch.add(f); return () => { watch.delete(f); }; };
export const usePicks = () => { const [, r] = useReducer((n: number) => n + 1, 0); useEffect(() => onPicks(() => r(0)), []); return picks; };
/** Whether something is selected. Only what changes is drawn again. */
export function useChosen(id: string) { const [v, set] = useState(() => on && chosen.has(id)); useEffect(() => { const f = () => set(on && chosen.has(id)); f(); return onPicks(f); }, [id]); return v; }

/** Every list notes what it shows, so all of it can be selected, also what is not loaded yet. */
export function useListed(path: string, inside: string[]) { useEffect(() => { here = path; wheres = inside; return () => { here = ''; wheres = []; }; }, [path, inside.join()]); }

const idOf = (t: EventTarget | null) => { const a = (t as HTMLElement | null)?.closest?.<HTMLAnchorElement>('.screen a[href^="#/i/"]'); return a?.getAttribute('href')!.slice(4).split('?')[0]; };
const put = (id: string, yes: boolean) => { if (chosen.has(id) === yes) return; if (yes) chosen.add(id); else chosen.delete(id); buzz('select'); tell(); };
export const setPicks = (ids: Iterable<string>) => { chosen = new Set(ids); tell(); };

/* A tap selects instead of opening. */
const tap = (e: MouseEvent) => { const id = idOf(e.target); if (!id) return; e.preventDefault(); e.stopPropagation(); put(id, !chosen.has(id)); };
/* Moving sideways over things selects all you touch. Near the ends of the screen the page moves along. */
let s: { id: string; x: number; y: number; go: boolean; yes: boolean; px: number; py: number; fy: number; page: HTMLElement } | null = null, roll = 0;
/* Your finger may lie on the bars at the ends: what counts is what lies just before them. What is passed quickly counts too. */
const under = (x: number, y: number) => { if (!s) return; const to = Math.min(Math.max(y, 118), innerHeight - 122), n = Math.max(1, Math.ceil(Math.hypot(x - s.px, to - s.py) / 24)), a = s.px, b = s.py; for (let i = 1; i <= n; i++) { const id = idOf(document.elementFromPoint(a + ((x - a) * i) / n, b + ((to - b) * i) / n)); if (id) put(id, s.yes); } s.px = x; s.py = to; };
const edge = () => { roll = 0; if (!s?.go) return; const top = 130 - s.fy, low = s.fy - (innerHeight - 150), by = top > 0 ? -top : low > 0 ? low : 0; if (by) { s.page.scrollTop += by / 9; under(s.px, s.py); } roll = requestAnimationFrame(edge); };
const down = (e: TouchEvent) => { const id = e.touches.length === 1 ? idOf(e.target) : undefined, t = e.touches[0]; s = id && t.clientX > 24 ? { id, x: t.clientX, y: t.clientY, go: false, yes: !chosen.has(id), px: t.clientX, py: t.clientY, fy: t.clientY, page: (e.target as HTMLElement).closest<HTMLElement>('.screen')! } : null; };
const move = (e: TouchEvent) => {
  if (!s) return; if (e.touches.length > 1) return void (s = null); const t = e.touches[0], dx = Math.abs(t.clientX - s.x), dy = Math.abs(t.clientY - s.y);
  if (!s.go) { if (Math.max(dx, dy) < 9) return; if (dy > dx) return void (s = null); s.go = true; put(s.id, s.yes); roll ||= requestAnimationFrame(edge); }
  if (e.cancelable) e.preventDefault(); s.fy = t.clientY; under(t.clientX, t.clientY);
};
const up = () => { s = null; }, key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.getElementById('over')!.childElementCount) stop(); };

export function start(first?: string) {
  if (!on) { on = true; document.documentElement.toggleAttribute('data-picking', true); document.addEventListener('click', tap, true); document.addEventListener('touchstart', down, { capture: true, passive: true }); document.addEventListener('touchmove', move, { capture: true, passive: false }); for (const k of ['touchend', 'touchcancel']) document.addEventListener(k, up, true); addEventListener('keydown', key); }
  chosen = new Set(first ? [first] : []); tell();
}
export function stop() {
  if (!on) return; on = false; s = null; chosen = new Set(); document.documentElement.toggleAttribute('data-picking', false); document.removeEventListener('click', tap, true); document.removeEventListener('touchstart', down, true); document.removeEventListener('touchmove', move, true); for (const k of ['touchend', 'touchcancel']) document.removeEventListener(k, up, true); removeEventListener('keydown', key); tell();
}
