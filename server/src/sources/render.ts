import { parseHTML } from 'linkedom';
import { Marked, type TokenizerAndRendererExtension } from 'marked';
import temml from 'temml';

/** Markdown as a page to read. Only what is listed here gets through, whatever the text brought along. */
const TAGS = new Set('h2 h3 h4 h5 p ul ol li blockquote pre code hr br table thead tbody tfoot tr th td caption strong b em i del s sup sub mark small abbr kbd figure figcaption img a div section span math semantics mrow mi mn mo mtext mspace ms msup msub msubsup mfrac msqrt mroot mover munder munderover mtable mtr mtd mpadded mphantom mstyle menclose merror mmultiscripts mprescripts none'.split(' '));
const GONE = 'script, style, iframe, object, embed, form, input, button, select, textarea, link, meta, base, svg, audio, video, template, noscript, annotation, annotation-xml';
const HTML_KEEP: Record<string, string[]> = { td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan'], ol: ['start'], img: ['src', 'alt', 'data-shot', 'loading', 'decoding'], a: ['data-url', 'data-to', 'id'], li: ['id'], h2: ['id'], h3: ['id'], h4: ['id'], h5: ['id'], div: ['class'], section: ['class'], figure: ['class'], sup: ['class'], code: ['class'] };
const MATH_KEEP = ['display', 'mathvariant', 'stretchy', 'fence', 'separator', 'form', 'lspace', 'rspace', 'minsize', 'maxsize', 'movablelimits', 'accent', 'accentunder', 'columnalign', 'rowspacing', 'columnspacing', 'width', 'height', 'depth', 'voffset', 'linethickness', 'displaystyle', 'scriptlevel', 'notation', 'columnspan', 'rowspan', 'largeop', 'symmetric'];
const CLASSES = new Set(['tbl', 'notes', 'eq', 'ref']);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Words a wiki knows and others do not. */
const MACROS = { '\\R': '\\mathbb{R}', '\\N': '\\mathbb{N}', '\\Z': '\\mathbb{Z}', '\\Complex': '\\mathbb{C}', '\\Q': '\\mathbb{Q}', '\\sgn': '\\operatorname{sgn}', '\\AA': '\\text{Å}', '\\part': '\\partial', '\\empty': '\\emptyset', '\\and': '\\land', '\\or': '\\lor', '\\euro': '\\text{€}' };
/* Lines that are lined up only exist on their own; inside a sentence they need another name. */
const inText = (tex: string) => tex.replace(/\\(begin|end)\{(align|alignat|gather|equation|eqnarray|multline)\*?\}/g, (_, w, k) => `\\${w}{${k === 'gather' || k === 'multline' ? 'gathered' : 'aligned'}}`);
const maths = (tex: string, block: boolean) => { tex = tex.replace(/\\frac(\{[^{}]*\})\\sqrt(\{[^{}]*\})/g, '\\frac$1{\\sqrt$2}'); if (!block) tex = inText(tex); try { return temml.renderToString(tex, { displayMode: block, throwOnError: true, macros: { ...MACROS }, annotate: false, trust: false, maxExpand: 500 } as any); } catch { return `<code>${esc(tex)}</code>`; } };
const block: TokenizerAndRendererExtension = { name: 'mathBlock', level: 'block', start: (s) => s.match(/^\$\$/m)?.index, tokenizer(s) { const m = s.match(/^\$\$\s*([\s\S]+?)\s*\$\$(?:\n|$)/); return m ? { type: 'mathBlock', raw: m[0], text: m[1] } : undefined; }, renderer: (t) => `<div class="eq">${maths(t.text, true)}</div>` };
const inline: TokenizerAndRendererExtension = { name: 'mathInline', level: 'inline', start: (s) => { const i = s.search(/\$(?=\S)/); return i < 0 ? undefined : i; }, tokenizer(s) { const m = s.match(/^\$\$(\S[\s\S]*?)\$\$/) ?? s.match(/^\$(?=\S)((?:\\.|[^$\\\n])*?[^\s\\]|\S)\$(?!\d)/); return m ? { type: 'mathInline', raw: m[0], text: m[1] } : undefined; }, renderer: (t) => maths(t.text, false) };

const slug = (s: string) => s.normalize('NFC').toLowerCase().replace(/<[^>]+>/g, '').replace(/&\w+;/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
export function readable(md: string, pics: Record<string, string>) {
  /* Notes are set at the end, and every number in the text leads to its note and back. */
  const notes = new Map<string, string>(), used = new Set<string>(); const text = md.replace(/^\[\^([^\]\s]+)\]:[ \t]*((?:.*)(?:\n(?!\[\^|#|\n).+)*(?:\n\n? {2,}.+)*)\n?/gm, (_, k, t) => { notes.set(k, t.replace(/\n +/g, '\n').trim()); return ''; });
  const ref: TokenizerAndRendererExtension = { name: 'note', level: 'inline', start: (s) => s.match(/\[\^/)?.index, tokenizer(s) { const m = s.match(/^\[\^([^\]\s]+)\]/); return m && notes.has(m[1]) ? { type: 'note', raw: m[0], text: m[1] } : undefined; }, renderer: (t) => { const k = slug(t.text), first = !used.has(k); used.add(k); return `<sup class="ref"><a ${first ? `id="r-${k}" ` : ''}data-to="n-${k}">${esc(t.text)}</a></sup>`; } };
  /* Larger tables arrive as they are on the page, with formulas and numbers of notes in their cells. */
  const cells = text.replace(/<table[\s\S]*?<\/table>/g, (t) => t.replace(/\$([^$<>\n]+)\$/g, (_, x) => maths(x.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'), false)).replace(/<a href="#fn:([^"]+)">/g, (_, k) => `<a data-to="n-${slug(k)}">`).replace(/<sup([^>]*)>(?=<a data-to="n-)/g, '<sup class="ref">'));
  const m = new Marked({ gfm: true, breaks: false }); m.use({ extensions: [block, inline, ref] });
  let html = m.parse(cells) as string; if (notes.size) html += `<section class="notes"><ol>${[...notes].map(([k, t]) => `<li id="n-${slug(k)}">${m.parseInline(t) as string} <a data-to="r-${slug(k)}">↩</a></li>`).join('')}</ol></section>`;
  return safe(html, pics);
}
function safe(html: string, pics: Record<string, string>) {
  const { document: d } = parseHTML(`<html><head></head><body>${html}</body></html>`) as any, all = (q: string): any[] => [...d.body.querySelectorAll(q)]; for (const e of all(GONE)) e.remove();
  for (const e of all('h1')) { const h = d.createElement('h2'); h.append(...e.childNodes); e.replaceWith(h); } for (const e of all('h6')) { const h = d.createElement('h5'); h.append(...e.childNodes); e.replaceWith(h); }
  /* A page that starts its sections at a deeper level is lifted, so its sections look like sections. */
  const least = Math.min(...all('h2, h3, h4, h5').map((h) => Number(h.tagName[1])), 5); if (least > 2) for (const h of all('h3, h4, h5')) { const k = d.createElement(`h${Math.max(2, Number(h.tagName[1]) - least + 2)}`); k.append(...h.childNodes); h.replaceWith(k); }
  const ids = new Set<string>(); for (const h of all('h2, h3, h4, h5')) { const k = `h-${slug(h.textContent ?? '')}`; if (k !== 'h-' && !ids.has(k)) { ids.add(k); h.setAttribute('id', k); } }
  for (const i of all('img')) { const id = pics[(i.getAttribute('src') ?? '').replace(/&amp;/g, '&')]; if (!id) { i.remove(); continue; } for (const a of [...i.attributes]) if (a.name !== 'alt') i.removeAttribute(a.name); i.setAttribute('src', `/media/${id}?s=m`); i.setAttribute('data-shot', id); i.setAttribute('loading', 'lazy'); i.setAttribute('decoding', 'async'); }
  for (const p of all('p')) {
    const kids = [...p.childNodes].filter((x: any) => x.nodeType !== 3 || x.textContent.trim()), i = kids[0]; if (i?.tagName !== 'IMG') continue;
    const rest = kids.slice(1).filter((x: any) => x.tagName !== 'BR'); if (rest.length && !rest.every((x: any) => x.tagName === 'IMG') && !(rest.length === 1 && rest[0].tagName === 'EM')) continue;
    const f = d.createElement('figure'), say = rest.find((x: any) => x.tagName === 'EM'); f.append(i, ...rest.filter((x: any) => x.tagName === 'IMG')); if (say) { const c = d.createElement('figcaption'); c.append(...say.childNodes); f.append(c); } p.replaceWith(f);
  }
  for (const a of all('a')) {
    const h = a.getAttribute('href'), to = a.getAttribute('data-to'); if (to) continue; let u = ''; try { u = h ? decodeURIComponent(h) : ''; } catch { u = h; }
    if (u.startsWith('#')) { const k = `h-${slug(u.slice(1))}`; if (ids.has(k)) a.setAttribute('data-to', k); else { a.replaceWith(...a.childNodes); continue; } } else if (/^(https?|mailto):/i.test(h ?? '')) a.setAttribute('data-url', h); else { a.replaceWith(...a.childNodes); continue; }
  }
  for (const e of all('*').reverse()) {
    const t = e.tagName.toLowerCase(); if (!TAGS.has(t)) { e.replaceWith(...e.childNodes); continue; } const maths = !!e.closest('math'), keep = maths ? MATH_KEEP : HTML_KEEP[t] ?? [];
    for (const a of [...e.attributes]) if (!keep.includes(a.name) || (a.name === 'class' && !CLASSES.has(a.value))) e.removeAttribute(a.name);
  }
  for (const p of all('p, li, td')) if (p.tagName === 'P' && !p.textContent.trim() && !p.querySelector('img, math')) p.remove();
  for (const t of all('table')) { if (t.closest('.tbl')) continue; const b = d.createElement('div'); b.setAttribute('class', 'tbl'); t.replaceWith(b); b.append(t); const h = t.querySelector('thead'); if (h && !h.textContent.trim()) h.remove(); }
  /* A line over both columns. */
  for (const r of all('tr')) { const [a, b, ...more] = r.children; if (b && !more.length && a.textContent.trim() && !b.textContent.trim() && !b.querySelector('img') && !b.getAttribute('rowspan') && !b.getAttribute('colspan')) { b.remove(); const h = d.createElement(a.textContent.length > 60 ? 'td' : 'th'); h.setAttribute('colspan', '2'); h.append(...a.childNodes); a.replaceWith(h); } }
  return d.body.innerHTML as string;
}
