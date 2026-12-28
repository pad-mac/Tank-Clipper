import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { api, ask, buzz, known, native, pic, read, warm, type Card } from './api.ts';
import { edit } from './screens/picker.tsx';
import { category, current, home, oops, PRIORITY, say, touch } from './state.ts';
import { picks, start } from './select.ts';
import { Ic, Over } from './ui.tsx';

/** What opens when you hold something: the real iOS menu in the app, the same choices in a small box in a browser. */
export type Choice = { id?: string; label?: string; sub?: string; icon?: string; on?: boolean; bad?: boolean; items?: Choice[]; group?: boolean; side?: boolean; stay?: boolean };
type Held = { box: HTMLElement; menu: Choice[]; run: (id: string) => void };
export const group = (...items: (Choice | false | '' | 0 | null | undefined)[]): Choice => ({ group: true, items: items.filter((x): x is Choice => !!x) });
/** The entry that is open lends its pictures here. */
export const pictures: { on: { remove: (id: string) => void; choose: (id: string) => void; face?: () => void } | null } = { on: null };

export const visit = (u: string) => { if (native) void ask('open', { url: u }); else window.open(u, '_blank', 'noopener'); };
const copy = (t: string, done = 'Link copied') => void (native ? ask('copy', { text: t }) : navigator.clipboard.writeText(t)).then(() => say(done), oops);
export async function share(o: { url?: string; text?: string; media?: string }) {
  try {
    if (native) return void (await ask('share', o));
    if (o.media) { const b = await (await fetch(pic(o.media, 'o'))).blob(), f = new File([b], `picture.${b.type.split('/')[1]?.replace('jpeg', 'jpg') ?? 'jpg'}`, { type: b.type }); if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }); else window.open(pic(o.media, 'o'), '_blank', 'noopener'); }
    else if (navigator.share) await navigator.share(o); else copy(o.url ?? o.text ?? '', 'Copied');
  } catch (e) { if ((e as Error).name !== 'AbortError') oops(e); }
}
/** Changes an entry from anywhere, and offers the way back. */
function change(i: Card, p: { category?: string | null; currents?: string[]; priority?: number; deleted?: boolean }, text: string) {
  const was = Object.fromEntries(Object.keys(p).map((k) => [k, k === 'deleted' ? !!i.deleted : i[k as keyof Card]])), put = (x: object) => api('PATCH', `/api/items/${i.id}`, x).then(() => { touch(); });
  put(p).then(() => { buzz(p.deleted ? 'warning' : 'success'); say(text, { label: 'Undo', go: () => void put(was).then(() => say('Undone'), oops) }); }, oops);
}
export function entry(i: Card, among = false): Omit<Held, 'box'> {
  const h = home!, cur = [...h.currents].sort((a, b) => Number(i.currents.includes(b.id)) - Number(i.currents.includes(a.id)) || b.last - a.last).slice(0, 30), more = group({ id: 'edit', label: 'Find or create', icon: 'magnifyingglass' }), x = i.source === 'x.com';
  const menu = i.deleted ? [{ id: 'back', label: 'Put back', icon: 'arrow.uturn.backward' }] : [
    group({ label: 'Category', sub: category(i.category)?.name ?? 'None yet', icon: 'rectangle.grid.1x2', items: [...h.categories.map((c) => ({ id: `c:${c.id}`, label: c.name, on: c.id === i.category })), more] },
      { label: 'Currents', sub: i.currents.map((c) => current(c)?.name).filter(Boolean).join(', ') || 'None', icon: 'water.waves', items: [...cur.map((c) => ({ id: `u:${c.id}`, label: c.name, on: i.currents.includes(c.id) })), more] },
      { label: 'Priority', sub: PRIORITY[i.priority], icon: 'arrow.up.and.down', items: PRIORITY.map((p, k) => ({ id: `p:${k}`, label: p, on: k === i.priority })) }),
    group({ id: 'raise', label: 'Bring to Surface', icon: 'arrow.up.to.line' }, !!i.url && { id: 'open', label: x ? 'Open on X' : 'Open source page', icon: 'safari' }, !!i.url && { id: 'copy', label: 'Copy link', icon: 'link' }, (i.url || i.text || i.media.length) && { id: 'share', label: 'Share', icon: 'square.and.arrow.up' }, among && { id: 'pick', label: 'Select', icon: 'checkmark.circle' }),
    group({ id: 'trash', label: 'Move to trash', icon: 'trash', bad: true })];
  const run = (id: string) => {
    const [k, v] = [id.slice(0, 2), id.slice(2)];
    if (k === 'c:') { const off = v === i.category; change(i, { category: off ? null : v }, off ? 'Taken out of its category' : `Moved to ${category(v)?.name}`); }
    else if (k === 'u:') { const off = i.currents.includes(v), n = current(v)?.name; change(i, { currents: off ? i.currents.filter((c) => c !== v) : [...i.currents, v] }, off ? `Taken out of ${n}` : `Added to ${n}`); }
    else if (k === 'p:') { if (Number(v) !== i.priority) change(i, { priority: Number(v) }, `Priority is ${PRIORITY[Number(v)]}`); }
    else if (id === 'edit') edit(i.id); else if (id === 'pick') start(i.id); else if (id === 'open') visit(i.url!); else if (id === 'copy') copy(i.url!);
    else if (id === 'share') void share(i.url ? { url: i.url } : i.media.length && i.kind !== 'text' ? { media: i.media[0].id } : { text: i.text });
    else if (id === 'raise') void api('POST', `/api/items/${i.id}/raise`).then(() => { touch(); buzz('success'); say('Back on Surface'); }, oops);
    else if (id === 'trash') change(i, { deleted: true }, 'Moved to the trash'); else if (id === 'back') change(i, { deleted: false }, 'Put back');
  };
  return { menu, run };
}
const picture = (id: string): Omit<Held, 'box'> => { const on = pictures.on; return { menu: [group(on?.face && { id: 'face', label: 'Change photo', icon: 'person.crop.rectangle' }, { id: 'share', label: 'Share picture', icon: 'square.and.arrow.up' }), on && group({ id: 'many', label: 'Choose several', icon: 'checkmark.circle' }, { id: 'remove', label: 'Remove picture', icon: 'trash', bad: true })].filter((x): x is Choice => !!x), run: (k) => (k === 'face' ? on?.face?.() : k === 'share' ? void share({ media: id }) : k === 'many' ? on?.choose(id) : on?.remove(id)) }; };
function find(t: EventTarget | null): Held | null {
  const el = t as HTMLElement | null; if (!el?.closest || !home || picks.on || el.closest('[role=dialog], button.ghost')) return null;
  const p = el.closest<HTMLElement>('[data-pic]'); if (p) return { box: p, ...picture(p.dataset.pic!) };
  const a = el.closest<HTMLElement>('a[href^="#/i/"]'), i = a && known.get(a.getAttribute('href')!.slice(4).split('?')[0]); return i ? { box: a.closest<HTMLElement>('.bub') ?? a, ...entry(i, !a.closest('.entry')) } : null;
}

// ---------- holding
let early = false, now: Held | null = null, timer = 0, from = [0, 0], swallow = false, show: (h: Held | null, x?: number, y?: number) => void = () => {};
const drop = () => { clearTimeout(timer); if (now && native) void ask('release').catch(() => {}); now = null; };
/** iOS lifts a picture of what you hold. It needs to know where that is before the press is long enough. */
function place(h: Held) {
  const r = h.box.getBoundingClientRect(), foot = document.querySelector('.foot nav')?.getBoundingClientRect(), alone = h.box.closest('.gal:not(.snug)'), round = parseFloat(getComputedStyle(alone?.childElementCount === 1 ? alone : h.box).borderTopLeftRadius) || 0, loose = !round && !h.box.closest('.wall, .gal') ? 8 : 0;
  const x = Math.max(0, r.left - loose), y = Math.max(0, r.top - loose), end = foot && !h.box.closest('#over') && from[1] < foot.top ? foot.top - 8 : innerHeight;
  return { x, y, w: Math.min(innerWidth, r.right + loose) - x, h: Math.min(end, r.bottom + loose) - y, r: round || (loose ? 12 : 4) };
}
let last: Held | null = null; const lift = (on: boolean) => last?.box.classList.toggle('held', on);
addEventListener('touchstart', (e) => {
  swallow = false; loose(); lift(false); drop(); if (e.touches.length !== 1) return; const h = find(e.target); if (!h) return; now = last = h; from = [e.touches[0].clientX, e.touches[0].clientY];
  /* What you are about to open is already on its way. */
  const open = h.box.closest('[data-pic]') ? '' : (e.target as HTMLElement).closest('a[href^="#/i/"]')?.getAttribute('href')?.slice(4).split('?')[0]; if (open && !early && !warm.has(`/api/items/${open}`) && !h.box.closest('.wall')) { early = true; void read(`/api/items/${open}`).catch(() => {}).finally(() => { early = false; }); }
  if (native) void ask('press', { ...place(h), menu: h.menu }).catch(() => {}); else timer = window.setTimeout(() => { if (now !== h) return; swallow = true; buzz('light'); show(h, ...(from as [number, number])); }, 480);
}, { passive: true, capture: true });
addEventListener('touchmove', (e) => { if (now && Math.hypot(e.touches[0].clientX - from[0], e.touches[0].clientY - from[1]) > 10) drop(); }, { passive: true, capture: true });
for (const k of ['touchend', 'touchcancel']) addEventListener(k, drop, { passive: true, capture: true });
/* The finger that held something does not also open it. */
addEventListener('click', (e) => { if (!swallow) return; swallow = false; e.preventDefault(); e.stopPropagation(); }, true);
if (!native) addEventListener('contextmenu', (e) => { const h = find(e.target); if (!h) return; e.preventDefault(); if (swallow) return; clearTimeout(timer); if ((e as PointerEvent).pointerType === 'touch') swallow = true; show(h, e.clientX, e.clientY); });
/* When the menu closes, the picture travels back. The real thing appears just before it lands, so there are never two of them, nor none. Touch the page or scroll before that, and it is there at once and the picture lets go. */
let landing = 0, there: (() => void) | null = null; const drawn = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))), landed = () => { clearTimeout(landing); landing = 0; last?.box.classList.remove('lands'); there?.(); there = null; }, loose = () => { if (!landing) return; const b = last!.box; b.style.transition = 'none'; landed(); requestAnimationFrame(() => { b.style.transition = ''; }); void drawn().then(() => ask('loose')).catch(() => {}); };
if (native) document.addEventListener('scroll', loose, { capture: true, passive: true });
Object.assign(window, { tankHeld: (stage: number) => { const was = last?.box.classList.contains('held'); swallow = stage > 0; landed(); if (!stage && was) { last!.box.classList.add('lands'); landing = window.setTimeout(landed, 340); } lift(stage === 2); return stage ? undefined : new Promise<void>((r) => { if (landing) there = r; else r(); }).then(drawn); }, tankChose: (id: string) => last?.run(id) });

/** The menu behind a button. */
export async function openMenu(el: HTMLElement, menu: Choice[], run: (id: string) => void) {
  const r = el.getBoundingClientRect(), h = { box: el, menu, run }; last = h;
  if (native && await ask<boolean>('menu', { x: r.left, y: r.top, w: r.width, h: r.height, menu }).catch(() => false)) return; show(h, r.right - 264, r.bottom + 4);
}
/** The same menu for browsers. */
export function HeldMenu() {
  const [m, set] = useState<{ h: Held; x: number; y: number } | null>(null), [into, go] = useState<Choice | null>(null), ref = useRef<HTMLDivElement>(null), close = () => { set(null); go(null); };
  show = (h, x = 0, y = 0) => { go(null); set(h && { h, x, y }); };
  useLayoutEffect(() => { const el = ref.current; if (!el || !m) return; const w = el.offsetWidth, h = el.offsetHeight; el.style.left = `${Math.max(12, Math.min(innerWidth - w - 12, m.x))}px`; el.style.top = `${Math.max(12, Math.min(innerHeight - h - 12, m.y + 4))}px`; }, [m, into]);
  useEffect(() => { if (!m) return; ref.current?.focus({ preventScroll: true }); const k = (e: KeyboardEvent) => e.key === 'Escape' && close(); addEventListener('keydown', k); addEventListener('resize', close); return () => { removeEventListener('keydown', k); removeEventListener('resize', close); }; }, [m]); if (!m) return null;
  const line = (c: Choice) => <button type="button" role={c.on === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={c.on} onClick={() => { if (c.items) return go(c); if (!c.stay) close(); m.h.run(c.id!); }}><span class="cut">{c.label}</span>{c.sub && <span class="k cut">{c.sub}</span>}{c.on && <Ic n="check" s={18} w={2} />}{c.items && <Ic n="chev" s={16} />}</button>;
  const block = (l: Choice[]) => l.some((c) => c.group) ? l.reduce<Choice[][]>((a, c) => { if (c.group) a.push(c.items!, []); else (a.at(-1) ?? a[a.push([]) - 1]).push(c); return a; }, []).filter((x) => x.length) : [l], beside = (g: Choice[]) => m.h.menu.some((c) => c.side && c.items === g);
  return <Over><div class="held-veil" onPointerDown={(e) => e.target === e.currentTarget && close()} onContextMenu={(e) => { e.preventDefault(); close(); }}><div class="pop" role="menu" tabIndex={-1} ref={ref}>{into && <button type="button" class="top" onClick={() => go(null)}><Ic n="back" s={16} /><span class="cut">{into.label}</span></button>}{block(into?.items ?? m.h.menu).map((g) => <div class={beside(g) ? 'side' : ''}>{g.map(line)}</div>)}</div></div></Over>;
}
