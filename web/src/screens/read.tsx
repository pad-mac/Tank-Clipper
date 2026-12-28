import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { api, ask, buzz, keepText, native, type Article, type Detail, type Pic } from '../api.ts';
import { visit } from '../held.tsx';
import { back, n, oops, say, touch, useHome, useLoad } from '../state.ts';
import { Bar, Circ, Menu, Se, Sheet, Site, useSoft, useSpot } from '../ui.tsx';
import { Viewer } from '../viewer.tsx';

export const minutes = (words: number) => `${Math.max(1, Math.round(words / 230))} min`;
/** Reads the text behind an entry and keeps it. */
export const keep = (id: string, url: string, done: (d: Detail) => void, then?: () => void) => { say('Reading the whole page'); keepText(id, url).then((r) => { done(r.item); touch(); buzz(r.kept ? 'success' : 'warning'); say(r.kept ? 'Full text kept' : r.why ?? 'There is no text to keep', r.kept && then ? { label: 'Read', go: then } : undefined); }, oops); };

/** The text of a page, quietly set, with its pictures, tables, formulas and notes. */
export function Reading({ id }: { id: string }) {
  useHome(); const { d, set } = useLoad<Detail>(`/api/items/${id}`), a = useLoad<Article & { pics: Pic[] }>(`/api/items/${id}/article`), t = a.d, ref = useSpot(`text:${id}`, !!t), soft = useSoft(!!t), body = useRef<HTMLDivElement>(null), [open, show] = useState<'' | 'menu' | 'parts'>(''), [note, tell] = useState<{ k: string; html: string } | null>(null), [look, setLook] = useState('');
  /* The size of a picture is known before it arrives, so nothing moves while you read. */
  const html = useMemo(() => { if (!t) return ''; const by = new Map(t.pics.map((p) => [p.id, p])); return t.html.replace(/ data-shot="([\w-]+)"/g, (x, k) => { const p = by.get(k); return `${x} data-pic="${k}"${p?.w && p.h ? ` width="${p.w}" height="${p.h}"` : ''}`; }); }, [t?.html, t?.pics.length]);
  const shown = useMemo(() => { const by = new Map(t?.pics.map((p) => [p.id, p])); return [...html.matchAll(/ data-shot="([\w-]+)"/g)].map((m) => by.get(m[1])).filter((p, i, l): p is Pic => !!p && l.indexOf(p) === i).map((m) => ({ m })); }, [html]);
  useEffect(() => {
    const el = body.current; if (!el) return;
    /* A picture that does not come is asked for twice more. Then its place closes. */
    const late = (e: Event) => { const i = e.target as HTMLImageElement; if (i.tagName !== 'IMG') return; const k = Number(i.dataset.again ?? 0); if (k > 1) return void ((i.closest('figure') ?? i) as HTMLElement).style.setProperty('display', 'none'); i.dataset.again = String(k + 1); setTimeout(() => { i.src = `${i.src.replace(/&t=\d$/, '')}&t=${k + 1}`; }, 2500 * (k + 1)); }, here = (e: Event) => { const i = e.target as HTMLImageElement; if (i.tagName === 'IMG') i.classList.add('in'); };
    el.addEventListener('error', late, true); el.addEventListener('load', here, true); for (const i of el.querySelectorAll('img')) if (i.complete && i.naturalWidth) i.classList.add('in'); return () => { el.removeEventListener('error', late, true); el.removeEventListener('load', here, true); };
  }, [html]);
  const jump = (k: string) => { const to = body.current?.querySelector<HTMLElement>(`#${CSS.escape(k)}`), s = ref.current; if (to && s) s.scrollTo({ top: s.scrollTop + to.getBoundingClientRect().top - 88, behavior: Math.abs(to.getBoundingClientRect().top) < 4000 ? 'smooth' : 'auto' }); };
  /* Links lead out, notes come to you, and pictures open. */
  const tap = (e: Event) => {
    const el = e.target as HTMLElement, l = el.closest<HTMLElement>('[data-url], [data-to]'), i = el.closest<HTMLElement>('[data-shot]'); if (i && !el.closest('[data-to]')) { e.preventDefault(); return setLook(i.dataset.shot!); } if (!l) return; e.preventDefault(); if (l.dataset.url) return visit(l.dataset.url);
    const k = l.dataset.to!, li = k.startsWith('n-') && body.current!.querySelector(`#${CSS.escape(k)}`); if (!li) return jump(k); const copy = li.cloneNode(true) as HTMLElement; copy.querySelector('a[data-to^="r-"]')?.remove(); tell({ k: l.textContent ?? '', html: copy.innerHTML });
  };
  const parts = () => [...(body.current?.querySelectorAll<HTMLElement>('h2[id], h3[id]') ?? [])], spot = (m: string) => body.current?.querySelector<HTMLElement>(`[data-shot="${CSS.escape(m)}"]`), copy = (x: string, done: string) => void (native ? ask('copy', { text: x }) : navigator.clipboard.writeText(x)).then(() => say(done), oops);
  if (!t || !d) return <div class="screen"><div class="pad"><Bar to={`/i/${id}`} />{a.err && <p class="k2">{a.err === 'Not found' ? 'No text is kept here' : a.err}</p>}</div></div>;
  return <div class="screen entry" ref={ref}><div class={`pad${soft}`}><Bar to={`/i/${id}`}>{(html.match(/<h[23] /g) ?? []).length > 2 && <Circ n="list" label="Contents" on={() => show('parts')} />}{d.url && <Circ n="link" label="Open source page" on={() => visit(d.url!)} />}<Circ n="more" label="More" on={() => show('menu')} /></Bar>
    <div class="col" style="gap:8px"><Se s={34} l={1.12} as="h1">{d.title || 'Untitled'}</Se><span class="k row" style="flex-wrap:wrap;line-height:1.45"><Site s={d.source} /><span style="flex:none">, {minutes(t.words)}{t.words > 999 ? `, ${n(t.words)} words` : ''}</span></span>{t.author && !d.source.includes(t.author.toLowerCase().replace(/\s/g, '')) && <span class="k">{t.author}</span>}</div>
    <div ref={body} class="read" lang={t.lang || undefined} onClick={tap} dangerouslySetInnerHTML={{ __html: html }} /></div>
    {open === 'parts' && <Sheet close={() => show('')} title="Contents"><div class="col parts">{parts().map((h) => <button type="button" class={h.tagName === 'H3' ? 'sub' : ''} onClick={() => { show(''); setTimeout(() => jump(h.id)); }}><span class="cut">{h.textContent}</span></button>)}</div></Sheet>}
    {note && <Sheet close={() => tell(null)} title={`Note ${note.k}`}><div class="read small" onClick={(e) => { const l = (e.target as HTMLElement).closest<HTMLElement>('[data-url], [data-to]'); if (!l) return; e.preventDefault(); if (l.dataset.url) visit(l.dataset.url); else { tell(null); setTimeout(() => jump(l.dataset.to!)); } }} dangerouslySetInnerHTML={{ __html: note.html }} /></Sheet>}
    {open === 'menu' && <Menu title="Full text" close={() => show('')} acts={[{ label: 'Copy as Markdown', go: () => copy(t.md, 'Copied') }, !!d.url && !d.deleted && { label: 'Read the page again', sub: 'Replaces this text with what the page says now', go: () => keep(id, d.url!, set) }, !d.deleted && { label: 'Remove the full text', sub: 'The entry itself stays', go: () => void api<Detail>('DELETE', `/api/items/${id}/article`).then((x) => { set(x); touch(); buzz('warning'); back(`/i/${id}`); say('Full text removed'); }, oops) }]} />}
    {look && <Viewer list={shown} at={look} close={() => setLook('')} hide={(m) => { body.current?.querySelectorAll('.gone').forEach((x) => x.classList.remove('gone')); if (m) spot(m)?.classList.add('gone'); }} place={(m, bring) => { const el = spot(m); if (!el) return null; const r = el.getBoundingClientRect(); if (bring && (r.top < 60 || r.bottom > innerHeight - 60)) el.scrollIntoView({ block: 'center' }); return el.getBoundingClientRect(); }} round={(m) => parseFloat(getComputedStyle(spot(m) ?? document.body).borderTopLeftRadius) || 0} />}</div>;
}
