import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { buzz, pic, read, warm, type Card } from '../api.ts';
import { count, go, n, oops, touch, useOffline, useStamp, useWide } from '../state.ts';
import { Empty, Ic, Img, Masonry, Se, Tiles, useWidth } from '../ui.tsx';
import { News } from '../news.tsx';
import { seek } from './lists.tsx';
import { add } from './picker.tsx';

type Top = { items: Card[]; total: number; placeless: number; fresh: number; risen: (Card & { reason: string; from: string }) | null };
type Depths = { week: number; months: { key: string; count: number }[]; total: number };
type Block = { key: string; title: string; sub: string; count: number; age: number; cols: number; gap: number; r: number; op: number; text: boolean; years?: { key: string; count: number }[] };
const DAY = 86_400_000, PART = 120;
const find = (v: string) => { seek(v); go('/search'); };
const since = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const ago = (ms: number) => { const d = ms / DAY; return d < 1.5 ? 'Today' : d < 13 ? `${Math.round(d)} days` : d < 56 ? `${Math.round(d / 7)} weeks` : d < 700 ? `${Math.round(d / 30.4)} months` : `${Math.round(d / 365)} years`; };

/** Loads a stretch of the depths only when it comes near. Its height is known before, so nothing jumps. */
function Part({ k, at, size, b, now, width }: { k: string; at: number; size: number; b: Block; now: number; width: number }) {
  const ref = useRef<HTMLDivElement>(null), [items, set] = useState<Card[] | null>(() => warm.get(`depth:${k}:${at}`)?.items ?? null), [near, setNear] = useState(false), rows = Math.ceil(size / b.cols), tile = (width - b.gap * (b.cols - 1)) / b.cols, stamp = useStamp();
  useEffect(() => { const o = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: ref.current!.closest('.screen'), rootMargin: '1400px 0px' }); o.observe(ref.current!); return () => o.disconnect(); }, []);
  useEffect(() => { if (!near) return; let on = true; read<{ items: Card[] }>(`/api/depth?key=${k}&offset=${at}&limit=${size}&now=${now}`, `depth:${k}:${at}`).then((d) => on && set(d.items), () => {}); return () => { on = false; }; }, [near, k, at, size, now, stamp]);
  return <div ref={ref} style={`height:${rows * tile + (rows - 1) * b.gap}px`}>{near && <Tiles items={items ?? Array(size).fill(null)} cols={b.cols} gap={b.gap} r={b.r} text={b.text} />}</div>;
}
const parts = (c: number, cols: number) => { const size = Math.floor(PART / cols) * cols; return Array.from({ length: Math.ceil(c / size) }, (_, i) => ({ at: i * size, size: Math.min(size, c - i * size) })); };

export function Surface({ away, on, picked, first }: { away: boolean; on?: (i: Card) => void; picked?: string; first?: (i: Card) => void }) {
  const stamp = useStamp(), wide = useWide(), off = useOffline(), [now, setNow] = useState(Date.now()), [top, setTop] = useState<Top | null>(null), [d, setD] = useState<Depths | null>(null), [err, fail] = useState(''), [page, width] = useWidth<HTMLDivElement>(), scroll = useRef<HTMLDivElement>(null), more = useRef<HTMLDivElement>(null), busy = useRef(false), held = useRef(0); held.current = top?.items.length ?? 0;
  useEffect(() => {
    const t = Date.now(); let live = true; fail('');
    Promise.all([read<Top>(`/api/surface?now=${t}&since=${since()}&limit=${Math.max(60, Math.min(200, held.current))}`, 'surface'), read<Depths>(`/api/depth?now=${t}`, 'depths')]).then(([a, b]) => { if (!live) return; setNow(t); setTop(a); setD(b); if (a.items[0]) first?.(a.items[0]); }, (e) => live && fail(e.message));
    return () => { live = false; };
  }, [stamp]);
  /* Come back after a while and today's things are there. */
  useEffect(() => { let left = Date.now(); const f = () => { if (document.hidden) left = Date.now(); else if (Date.now() - left > 4000) touch(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  const next = useCallback(async () => { if (busy.current || !top || top.items.length >= top.total) return; busy.current = true; try { const m = await read<Top>(`/api/surface?now=${now}&since=${since()}&offset=${top.items.length}`, `surface:${top.items.length}`); const have = new Set(top.items.map((i) => i.id)); setTop({ ...top, items: [...top.items, ...m.items.filter((i) => !have.has(i.id))], total: m.items.length ? m.total : top.items.length }); } catch (e) { oops(e); } finally { busy.current = false; } }, [top, now]);
  useEffect(() => { const el = more.current; if (!el) return; const o = new IntersectionObserver(([e]) => e.isIntersecting && void next(), { root: el.closest('.screen'), rootMargin: '1600px 0px' }); o.observe(el); return () => o.disconnect(); }, [next]);

  const blocks = useMemo<Block[]>(() => {
    if (!d) return []; const out: Block[] = [], y = new Date(now).getFullYear(), k = wide ? 2 : 1;
    if (d.week) out.push({ key: 'week', title: 'This week', sub: count(d.week, 'item'), count: d.week, age: 4 * DAY, cols: wide ? 5 : 3, gap: 10, r: 12, op: 1, text: true });
    for (const m of d.months.filter((x) => Number(x.key.slice(0, 4)) >= y - 1)) { const t = new Date(`${m.key}-15T12:00:00Z`); out.push({ key: m.key, title: t.toLocaleDateString('en-GB', { month: 'long', ...(t.getFullYear() !== y && { year: 'numeric' }), timeZone: 'UTC' }), sub: count(m.count, 'item'), count: m.count, age: Math.max(5 * DAY, now - t.getTime()), cols: 4 * k, gap: 8, r: 10, op: 0.86, text: true }); }
    const years = new Map<string, number>(); for (const m of d.months.filter((x) => Number(x.key.slice(0, 4)) < y - 1)) years.set(m.key.slice(0, 4), (years.get(m.key.slice(0, 4)) ?? 0) + m.count);
    if (years.size) { const l = [...years].map(([key, c]) => ({ key, count: c })), sum = l.reduce((a, x) => a + x.count, 0); out.push({ key: 'deep', title: 'Depth', sub: `${count(sum, 'item')}, down to ${l.at(-1)!.key}`, count: sum, age: now - new Date(`${l.at(-1)!.key}-07-01`).getTime(), cols: 8 * k, gap: 6, r: 6, op: 0.6, text: false, years: l }); }
    return out;
  }, [d, wide, now]);
  const cols = wide ? Math.max(2, Math.round(width / 280)) : width > 640 ? 3 : 2, r = top?.risen;
  return <div class={`mainpart-in${away ? ' away' : ''}`} style="position:absolute;inset:0" aria-hidden={away}>
    <div ref={scroll} class="screen" style="background:var(--deep)">
      <div style="background:linear-gradient(180deg,var(--top) 0%,var(--mid) min(42%,1400px),var(--deep) max(88%,calc(100% - 900px)));min-height:100%">
        <div ref={page} class="pad wide" style="gap:0">
          <div class="col" style="gap:48px"><div class="col" style="gap:10px">
            {wide && <form style="padding-bottom:14px" onSubmit={(e) => { e.preventDefault(); const i = (e.currentTarget as HTMLFormElement).elements[0] as HTMLInputElement, v = i.value.trim(); if (!v) return; i.value = ''; if (/^https?:\/\//i.test(v)) add({ url: v }); else find(v); }}><label class="field" style="background:var(--panel);border:1px solid var(--line);padding:0 18px"><Ic n="search" s={20} /><span class="hide">Search or paste a link</span><input type="text" placeholder="Search, or paste a link to save it" style="height:46px;font-size:15px" autocomplete="off" onPaste={(e) => { const t = e.clipboardData?.getData('text').trim() ?? ''; if (/^https?:\/\/\S+$/i.test(t)) { e.preventDefault(); add({ url: t }); } }} /></label></form>}
            <div class={wide ? 'row' : 'col'} style={wide ? 'gap:12px;align-items:baseline' : 'gap:10px'}><Se s={38} l={1.03} as="h1">Surface</Se><span class="k2 num">{top ? [top.fresh ? `${n(top.fresh)} new today` : 'Nothing new today', top.placeless && `${n(top.placeless)} without a place`, off && 'offline'].filter(Boolean).join(', ') : err || ' '}</span></div>
            {!off && <News />}
            {r && <a class="card row" href={`#/i/${r.id}`} style="gap:14px;margin-top:6px">{r.media[0] && <Img src={pic(r.media[0].id, 's')} alt="" style="width:60px;height:60px;flex:none;object-fit:cover;border-radius:10px" />}<span class="col" style="gap:3px;min-width:0"><span class="row" style="gap:5px;font-size:12px;font-weight:500"><Ic n="up" s={14} w={2} />Risen from {r.from} down</span><span style="font-size:14px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere">{(r.kind === 'person' || r.kind === 'book' ? r.title : r.text || r.title) || 'A picture without a name'}</span><span class="tiny" style="padding-top:0">{r.reason}</span></span></a>}
            {top && width > 0 && <div style="padding-top:4px"><Masonry items={top.items} cols={cols} width={width - (wide ? 56 : 40)} on={on} picked={picked} /></div>}
            {top && !top.items.length && <Empty a={d?.total ? 'All is calm up here' : 'Nothing saved yet'} b={d?.total ? 'What you saved has sunk. Scroll down to find it.' : 'Tap the plus and paste a link, add pictures or write something down.'} />}
            {err && !top && <Empty a="Tank cannot be reached" b={err} />}<div ref={more} />
          </div>
          {top && top.items.length >= top.total && width > 0 && blocks.map((b) => <section class="col" style="gap:14px" data-age={b.age}><div class="row" style="gap:10px;align-items:baseline"><Se s={22} as="h2">{b.title}</Se><span class="k num">{b.sub}</span></div><div class="col" style={`gap:${b.gap}px;opacity:${b.op}`}>{(b.years ?? [b]).map((y) => <>{b.years && b.years.length > 1 && <span class="tiny num" style="padding:6px 0 2px">{y.key}</span>}{parts(y.count, b.cols).map((x) => <Part key={`${y.key}:${x.at}:${x.size}:${b.cols}`} k={y.key} at={x.at} size={x.size} b={b} now={now} width={width - (wide ? 56 : 40)} />)}</>)}</div></section>)}
          {!!blocks.length && top && top.items.length >= top.total && <p class="k" style="line-height:1.45">Nothing here is gone. Search reaches all of it, and items rise when they become relevant.</p>}
          </div></div></div></div>
    <Gauge of={scroll} now={now} /></div>;
}

function Gauge({ of, now }: { of: { current: HTMLDivElement | null }; now: number }) {
  const [p, set] = useState(0), [on, show] = useState(false), [name, setName] = useState('Today'), [able, setAble] = useState(false), said = useRef(''), drag = useRef(false), hide = useRef(0), notch = useRef(-1), felt = useRef(0);
  const wake = () => { show(true); clearTimeout(hide.current); hide.current = window.setTimeout(() => { if (!drag.current) show(false); }, 1100); };
  useEffect(() => {
    const el = of.current!; const f = (quiet?: boolean) => { const m = el.scrollHeight - el.clientHeight; setAble(m > el.clientHeight * 0.6); set(m > 0 ? Math.min(1, Math.max(0, el.scrollTop / m)) : 0); const mid = el.getBoundingClientRect().top + el.clientHeight * 0.5; let label = 'Today'; if (el.scrollTop > 160) label = 'Surface'; el.querySelectorAll<HTMLElement>('section[data-age]').forEach((s) => { const b = s.getBoundingClientRect(); if (b.top < mid) { const parts = s.dataset.age!; label = ago(Number(parts)); } }); if (drag.current && said.current !== label) buzz('light'); said.current = label; setName(label); if (!quiet) wake(); };
    const h = () => f(), o = new ResizeObserver(() => f(true)); el.addEventListener('scroll', h, { passive: true }); o.observe(el.firstElementChild!); return () => { el.removeEventListener('scroll', h); o.disconnect(); clearTimeout(hide.current); };
  }, [now]);
  /* Every line you pass is felt, like the wheel of a timer. */
  const N = 41, seek = (e: PointerEvent, first?: boolean) => { const el = of.current!, b = (e.currentTarget as HTMLElement).getBoundingClientRect(), u = Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)), at = Math.round(u * (N - 1)); if (at !== notch.current) { notch.current = at; if (!first && e.timeStamp - felt.current > 24) { felt.current = e.timeStamp; buzz('tick'); } } el.scrollTop = u * (el.scrollHeight - el.clientHeight); };
  if (!able) return null;
  return <><div class="thumb" aria-hidden="true" style={`opacity:${on ? 0 : 1}`}><i style={`top:${p * 100}%;margin-top:${-40 * p}px`} /></div>
    <div class={`gauge${on ? ' on' : ''}`}><div>{Array.from({ length: N }, (_, i) => { const u = i / (N - 1), x = u - p; return <i style={`top:${u * 100}%;width:${Math.round(8 + 16 * Math.exp(-x * x * 220))}px;background:var(${Math.abs(x) < 0.03 ? '--tick2' : '--tick'})`} />; })}<span class="num" style={`top:${p * 100}%`}>{name}</span>
      <button type="button" aria-label="Drag to change depth" tabIndex={-1} onPointerDown={(e) => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); buzz('ready'); seek(e, true); wake(); }} onPointerMove={(e) => { if (drag.current) seek(e); }} onPointerUp={() => { drag.current = false; wake(); }} onPointerCancel={() => { drag.current = false; wake(); }} /></div></div></>;
}
