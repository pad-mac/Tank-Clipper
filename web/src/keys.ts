import { native } from './api.ts';
/** The keyboard. It lies over the page and never moves it: only a sheet rises with it, and only a covered field scrolls into view.
    The iPhone app says beforehand how much will be covered and how long that takes. A browser only shows it afterwards. */
const root = document.documentElement; let high = 0;
const field = () => { const el = document.activeElement as HTMLElement | null; return el?.matches('textarea, input:not([type=file], [type=checkbox], [type=range]), [contenteditable=plaintext-only]') ? (el as HTMLInputElement | HTMLTextAreaElement) : null; };
export const typing = () => high > 0;
/** Keeps the field you type in above the keyboard. */
function clear(smooth: boolean) {
  const el = field(), s = el?.closest<HTMLElement>('.screen'); if (!el || !s || !high) return; const r = (el.closest('label') ?? el).getBoundingClientRect(), end = el.selectionEnd === (el.value?.length ?? el.selectionEnd), over = r.bottom + 16 - (innerHeight - high);
  if (over > 0) s.scrollBy({ top: end && !smooth ? over : Math.min(over, Math.max(0, r.top - 72)), behavior: smooth ? 'smooth' : 'auto' });
}
let roomy: HTMLElement | null = null;
function set(h: number, s: number) {
  if (h === high) return; high = h; root.style.setProperty('--kb', `${h}px`); root.style.setProperty('--kbt', `${s}s`); root.toggleAttribute('data-keys', h > 0);
  const page = field()?.closest<HTMLElement>('.screen') ?? null; if (h) { if (page) { roomy = page; page.style.paddingBottom = `${h}px`; } clear(true); return; }
  /* Take the extra room away without a jump. */
  const p = roomy; roomy = null; if (!p) return; const max = p.scrollHeight - parseFloat(p.style.paddingBottom || '0') - p.clientHeight, off = () => { if (roomy !== p) p.style.paddingBottom = ''; }; if (p.scrollTop > max) { p.scrollTo({ top: Math.max(0, max), behavior: 'smooth' }); setTimeout(off, 360); } else off();
}
(window as any).tankKeys = set;
if (!native && visualViewport) { const v = visualViewport, f = () => { const h = Math.round(innerHeight - v.height - v.offsetTop); set(h > 80 && v.scale < 1.05 ? h : 0, 0.2); }; v.addEventListener('resize', f); v.addEventListener('scroll', f); }
addEventListener('input', () => { if (high) requestAnimationFrame(() => clear(false)); }, { passive: true, capture: true });

/* Without a bar above the keyboard, it goes the way it does elsewhere on the iPhone: swipe down, scroll a list, or tap beside the field. */
let from: { x: number; y: number; t: number; inside: boolean } | null = null;
addEventListener('touchstart', (e) => { const el = field(); from = el && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: e.timeStamp, inside: (el.closest('label') ?? el).contains(e.target as Node) } : null; }, { passive: true, capture: true });
addEventListener('touchmove', (e) => {
  const el = field(); if (!from || !el || e.touches.length !== 1) return; const x = Math.abs(e.touches[0].clientX - from.x), y = e.touches[0].clientY - from.y; if (Math.abs(y) < x * 1.4) return;
  if (from.inside ? y > 34 && e.timeStamp - from.t < 420 && el.scrollTop <= 0 : y > 14 || (y < -14 && el.tagName === 'INPUT')) { from = null; el.blur(); }
}, { passive: true, capture: true });
addEventListener('click', (e) => { const el = field(), t = e.target as HTMLElement; if (el && high && !t.closest('input, textarea, label, button, a, [role=menu], [contenteditable=plaintext-only]') && !t.classList.contains('veil')) el.blur(); }, { capture: true });
/** A tap beside a sheet first puts the keyboard away when something is written. */
export const calmed = () => { const el = field(); if (!el || !high || !(el.value ?? el.textContent ?? '').trim()) return false; el.blur(); return true; };
