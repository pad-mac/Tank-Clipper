import { Readability } from '@mozilla/readability';
import { DefuddleClass as Defuddle, type DefuddleOptions } from 'defuddle/node';
import { parseHTML } from 'linkedom';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/* The part that writes Markdown is not handed out on its own, so it is taken from the same folder. */
const here = createRequire(import.meta.url), { createMarkdownContent } = here(join(dirname(here.resolve('defuddle')), 'markdown.js')) as { createMarkdownContent: (html: string, url: string) => string };

/** The text of a page as Markdown: headings, lists, tables, formulas, footnotes and pictures, without what surrounds them. */
export type Text = { md: string; words: number; title: string; author: string; lang: string; pics: { src: string; alt: string }[] };

const dom = (html: string) => parseHTML(/<html/i.test(html) ? html : `<html><head></head><body>${html}</body></html>`).document as any;
export const counted = (s: string) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’-]*/gu) ?? []).reduce((n, w) => n + (/[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}]/u.test(w) ? Math.ceil(w.length / 2) : 1), 0);
const all = (d: any, q: string): any[] => [...d.querySelectorAll(q)];
const swap = (e: any, html: string) => { const t = e.ownerDocument.createElement('div'); t.innerHTML = html; e.replaceWith(...t.childNodes); };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* Formulas travel through the parser as single words and are put back at the end, exactly as their author wrote them. */
type Formula = { tex: string; block: boolean };
const KEY = (n: number) => `zqmath${n}qz`;
function formulas(d: any) {
  const kept: Formula[] = [];
  const hold = (e: any, tex: string, block: boolean) => { const p = d.createElement(block && !e.closest('td, th, p, li, dd') ? 'p' : 'span'); p.textContent = ` ${KEY(kept.length)} `; kept.push({ tex: tex.trim(), block }); e.replaceWith(p); };
  const plain = (t: string) => t.trim().replace(/^\{\\(displaystyle|textstyle)\s?([\s\S]*)\}$/, '$2').trim();
  for (const m of all(d, 'span.mwe-math-element')) { const i = m.querySelector('annotation[encoding="application/x-tex"]')?.textContent || m.querySelector('math[alttext]')?.getAttribute('alttext') || m.querySelector('img[alt]')?.getAttribute('alt'); if (i) hold(m, plain(i), /mwe-math-element-block/.test(m.className) || !!m.querySelector('.mwe-math-fallback-image-display')); }
  for (const m of all(d, 'math')) {
    let tex = ''; try { tex = JSON.parse(m.getAttribute('data-mw') || '{}').body?.extsrc ?? ''; } catch { /* no source here */ }
    tex ||= m.querySelector('annotation[encoding="application/x-tex"]')?.textContent || m.getAttribute('alttext') || ''; if (!tex.trim()) continue;
    const outer = m.closest('.katex-display, .MathJax_Display, mjx-container[display="true"]') ?? m.closest('.katex, mjx-container') ?? m;
    hold(outer, plain(tex), /mwe-math-element-block/.test(m.className) || m.getAttribute('display') === 'block' || /katex-display|MathJax_Display/.test(outer.className) || outer.getAttribute('display') === 'true');
  }
  return kept;
}
const setBack = (md: string, kept: Formula[]) => md.replace(/[ \t]*zqmath(\d+)qz[ \t]*/g, (all, n, at: number) => {
  const f = kept[Number(n)]; if (!f) return ''; const line = md.slice(md.lastIndexOf('\n', at) + 1).split('\n')[0], cell = /^\s*\||<t[dh]/.test(line), tex = f.tex.replace(/\n\s*\n+/g, '\n'), before = /^[ \t]/.test(all) ? ' ' : '', after = /[ \t]$/.test(all) ? ' ' : '', next = md[at + all.length];
  /* Alone in its line, or made to stand on its own: then it gets a line of its own. */
  if (!cell && line.replace(/zqmath\d+qz/, '').trim() === '') return `$$\n${tex}\n$$`; if (f.block && !cell && !/^\s*([-*+>]|\d+[.)]|#|\[\^)/.test(line)) return `\n\n$$\n${tex}\n$$\n\n`;
  return `${before}$${tex.replace(/\s+/g, ' ').replace(/\|/g, cell ? '\\vert ' : '|')}$${after && !/[.,;:!?)]/.test(next ?? '') ? after : ''}`;
});

/** The sharpest version of a picture that is still sensible to keep. */
function sharpest(i: any, at: string) {
  const list = [i.getAttribute('srcset'), i.getAttribute('data-srcset'), ...all(i.closest('picture') ?? i, 'source').filter((s) => !/avif/.test(s.getAttribute('type') ?? '')).map((s) => s.getAttribute('srcset') || s.getAttribute('data-srcset'))].filter(Boolean).flatMap((s: string) => s.split(/,\s+/)).map((s) => s.trim().split(/\s+/)).filter((s) => s[0] && !s[0].startsWith('data:'));
  const own = Number(i.getAttribute('width')) || 0, wide = list.map(([u, w]) => ({ u, w: /w$/.test(w ?? '') ? parseInt(w) : /x$/.test(w ?? '') ? parseFloat(w) * (own || 600) : own || 1 })).sort((a, b) => a.w - b.w), lazy = ['data-src', 'data-original', 'data-lazy-src', 'data-lazy', 'data-image', 'data-full'].map((k) => i.getAttribute(k)).find((x) => x && !x.startsWith('data:') && /[/.]/.test(x)), src = i.getAttribute('src');
  const best = [...wide].reverse().find((x) => x.w <= 2000) ?? wide[0], pick = best && best.w > (own || 0) ? best.u : lazy || (src && !src.startsWith('data:') ? src : '') || best?.u || '';
  let u: URL; try { u = new URL(pick, at); } catch { return ''; } if (!/^https?:$/.test(u.protocol)) return ''; for (const k of [...u.searchParams.keys()]) if (/^utm_/.test(k)) u.searchParams.delete(k);
  /* Wikimedia hands out a few fixed widths. */
  const real = Number(i.getAttribute('data-file-width')) || 0; if (/(^|\.)wikimedia\.org$/.test(u.hostname) && /\/thumb\//.test(u.pathname) && own >= 100) u.pathname = u.pathname.replace(/\/((?:(?:lossy|lossless)-)?(?:page\d+-)?)(\d+)px-([^/]+)$/, (m, a, w, n) => (Number(w) < 960 && (real > 960 || /\.svg\.png$/.test(n)) ? `/${a}960px-${n}` : m));
  return u.href;
}
const FAIR = 'img[src], img[data-src], img[srcset], img[data-srcset], img[data-original], img[data-lazy-src]';
function pictures(d: any, at: string) { for (const i of all(d, FAIR)) { const u = sharpest(i, at); if (!u) { i.remove(); continue; } i.setAttribute('src', u); for (const k of ['srcset', 'data-src', 'data-srcset', 'sizes', 'loading']) i.removeAttribute(k); const p = i.closest('picture'); if (p) p.replaceWith(i); } }

/* An equation with its number stands in a table of its own. */
function numbered(d: any, kept: Formula[]) {
  for (const t of all(d, '.numblk, table[role="presentation"], table.ltx_equation')) { const say = t.textContent as string, k = say.match(/zqmath(\d+)qz/g); if (k?.length !== 1 || say.length > 90) continue; const f = kept[Number(k[0].match(/\d+/)![0])], no = say.replace(/zqmath\d+qz/, '').replace(/[()\s]+/g, ' ').trim(); f.block = true; if (no && no.length < 24) f.tex += ` \\tag{${no}}`; swap(t, `<p>${k[0]}</p>`); }
}

/* The parser puts a space around links, numbers of notes and slanted words even where none was written: “ cultural Zionism ”. What touches is marked beforehand, and brought together again at the end. */
const TOUCH = '\ue03f', CLOSE = new RegExp(`[ \\t]*${TOUCH}[ \\t]*`, 'g');
function touching(d: any) {
  const edge = (n: any, end: boolean): string => { const t = (n?.textContent ?? '').replaceAll(TOUCH, ''); return (end ? t.at(-1) : t[0]) ?? ''; }, inner = (e: any, end: boolean) => { const k = end ? e.lastChild : e.firstChild; return k?.nodeType === 3 ? edge(k, end) : '('; }, letter = (c: string) => /[\p{L}\p{N}]/u.test(c);
  for (const e of all(d, 'a, sup, sub, span, abbr, cite, i, em, b, strong')) {
    if (e.closest('pre, code, math') || e.querySelector('p, div, br, img, ul, ol, table')) continue; const slant = /^(I|EM|B|STRONG)$/.test(e.tagName);
    for (const end of [false, true]) { const by = end ? e.nextSibling : e.previousSibling, out = by && (by.nodeType === 3 || by.nodeType === 1) ? edge(by, !end) : '', own = edge(e, end); if (!out || !own || /\s/.test(out + own) || (slant && letter(out) && !letter(inner(e, end)))) continue; const m = d.createTextNode(TOUCH); if (end) e.after(m); else e.before(m); }
  }
}

/** Everything of a wiki article, which the usual guessing about what matters would thin out: its box of facts, tables, galleries and notes. */
function wiki(d: any) {
  const c = d.querySelector('#mw-content-text'); if (!c) return false;
  const lead = c.querySelector('h2'); for (const h of all(c, '.hatnote')) if (lead && !(lead.compareDocumentPosition(h) & 4)) h.remove();
  for (const e of all(c, 'style, script, link, .mw-editsection, .navbox, .navbox-styles, .sidebar, .metadata, .ambox, .side-box, .sistersitebox, .noprint, .portalbox, .portal-bar, .authority-control, #toc, .toc, .mw-jump-link, .shortdescription, .mw-empty-elt, .catlinks, .printfooter, .mw-indicators, .mw-cite-backlink, .navigation-not-searchable:not(.hatnote), .NavFrame, .mw-kartographer-container, .Inline-Template, .mw-references-columns > .mw-empty-elt, [role="navigation"], #normdaten, .NavContent, .geo-nondefault, .geo-multi-punct, .noexcerpt.navbox')) e.remove();
  for (const e of all(c, '[style*="display:none"], [style*="display: none"]')) e.remove();
  for (const e of all(c, '.mw-collapsed, .mw-collapsible')) { e.classList.remove('mw-collapsed'); e.classList.remove('mw-collapsible'); }
  /* Small flags and signs say nothing without their page. */
  for (const i of all(c, 'img')) if ((Number(i.getAttribute('width')) || 999) < 48) (i.closest('a.mw-file-description, a.image') ?? i).remove();
  for (const b of all(c, 'table.infobox, table.infobox_v2, table[class*="infobox"], table.toptextcells.float-right')) {
    const rows: string[] = [], shots: string[] = []; let head = '';
    for (const r of all(b, 'tr')) {
      if (r.closest('table') !== b) continue; const cells = [...r.children].filter((x: any) => /^T[HD]$/.test(x.tagName)); if (!cells.length) continue;
      const i = r.querySelector('img'); if (i && (Number(i.getAttribute('width')) || 200) >= 100) { const say = [...cells].map((x: any) => x.textContent).join(' ').replace(/\s+/g, ' ').trim(); const over = rows.at(-1)?.match(/^<tr><td><b>([\s\S]*)<\/b><\/td><td><\/td><\/tr>$/)?.[1]; if (over) rows.pop(); shots.push(figure(i.outerHTML, esc(say) || (over ?? ''))); continue; }
      const tell = (x: any) => { for (const l of all(x, 'li')) l.append(l.nextElementSibling ? ', ' : ''); for (const l of all(x, 'br')) l.replaceWith(', '); for (const l of all(x, 'ul, ol, li, div, p')) l.replaceWith(...l.childNodes, ' '); return x.innerHTML.replace(/\s+/g, ' ').replace(/(,\s*)+,/g, ',').replace(/^[\s,]+|[\s,]+$/g, '').replace(/,\s*(?=\()/g, ' ').replace(/\s+,/g, ','); };
      if (cells.length === 1) { const t = tell(cells[0]); if (!t.replace(/<[^>]*>/g, '').trim()) continue; if (!head && !rows.length) head = cells[0].textContent.replace(/\s+/g, ' ').trim(); else rows.push(cells[0].textContent.trim().length > 60 ? `<tr><td>${t}</td><td></td></tr>` : `<tr><td><b>${t.replace(/<\/?(b|strong)>/g, '')}</b></td><td></td></tr>`); }
      else rows.push(`<tr><td>${tell(cells[0]).replace(/:$/, '')}</td><td>${cells.slice(1).map(tell).join(' ')}</td></tr>`);
    }
    const box = `${shots.join('')}${rows.length ? `<table><thead><tr><th>${esc(head) || 'Facts'}</th><th></th></tr></thead><tbody>${rows.join('')}</tbody></table>` : ''}`;
    /* Read the first lines first, then the facts, like on a phone. */
    let p = b.nextElementSibling; while (p && !(p.tagName === 'P' && p.textContent.trim().length > 60)) p = p.nextElementSibling; p ??= all(c, 'p').find((x) => x.textContent.trim().length > 60 && !b.contains(x));
    if (p) { const t = d.createElement('div'); t.innerHTML = box; p.after(...t.childNodes); b.remove(); } else swap(b, box);
  }
  for (const g of all(c, '.gallerybox')) { const i = g.querySelector('img'), t = g.querySelector('.gallerytext'); if (i) { const f = d.createElement('div'); f.innerHTML = figure(i.outerHTML, t?.innerHTML ?? ''); const list = g.closest('ul.gallery'); (list ?? g).before(...f.childNodes); } g.remove(); }
  for (const g of all(c, 'ul.gallery')) if (!g.textContent.trim()) g.remove();
  for (const m of all(c, '.tmulti, .thumb.tmulti')) { const say = m.querySelector('.thumbcaption:not(.tsingle .thumbcaption)'); swap(m, all(m, '.tsingle').map((s) => { const i = s.querySelector('img'); return i ? figure(i.outerHTML, s.querySelector('.thumbcaption')?.innerHTML ?? '') : ''; }).join('') + (say && !all(m, '.tsingle').some((s) => s.contains(say)) ? `<p>${say.innerHTML}</p>` : '')); }
  for (const f of all(c, 'figure, .thumb')) { const i = f.querySelector('img'); if (i) swap(f, figure(i.outerHTML, (f.querySelector('figcaption, .thumbcaption')?.innerHTML ?? '').replace(/<div class="magnify">.*?<\/div>/s, ''))); else if (f.querySelector('audio, video')) f.remove(); }
  for (const h of all(c, '.hatnote')) swap(h, `<p><i>${h.innerHTML}</i></p>`);
  /* What stands indented under a term, or on its own. */
  for (const l of all(c, 'dl')) if (![...l.children].some((x: any) => x.tagName === 'DT')) swap(l, [...l.children].map((x: any) => `<p>${x.innerHTML}</p>`).join('')); else swap(l, [...l.children].map((x: any) => (x.tagName === 'DT' ? `<p><b>${x.innerHTML}</b></p>` : `<p>${x.innerHTML}</p>`)).join(''));
  return true;
}
/* A picture and what stands under it stay together: the words follow in italics, right below. */
const figure = (img: string, say: string) => { const t = say.replace(/<(div|p|figcaption|center)[^>]*>|<\/(div|p|figcaption|center)>/g, ' ').replace(/<br\s*\/?>/g, ' ').replace(/<\/?(i|em)(\s[^>]*)?>/g, '').replace(/\s+/g, ' ').trim(); return `<p>${img}${t ? `<br>zqcap ${t} zqend` : ''}</p>`; };

function tidyHtml(html: string, at: string) {
  const d = dom(html), base = at.split('#')[0]; for (const e of all(d, '[title]')) e.removeAttribute('title'); for (const e of all(d, 'iframe, object, embed, audio, video')) e.remove();
  for (const f of all(d, 'figure')) { const i = all(f, 'img'); if (!i.length || all(f, 'p').some((p) => !p.closest('figcaption'))) continue; const say = f.querySelector('figcaption')?.innerHTML ?? ''; swap(f, i.map((x, k) => figure(x.outerHTML, k === i.length - 1 ? say : '')).join('')); }
  for (const a of all(d, 'a')) {
    const i = a.querySelector('img'); if (i && !a.textContent.trim()) { a.replaceWith(i); continue; }
    const h = a.getAttribute('href') ?? ''; if (/^(javascript|data):/i.test(h) || !h) { a.replaceWith(...a.childNodes); continue; } if (h.startsWith(base + '#')) a.setAttribute('href', h.slice(base.length));
  }
  for (const i of all(d, 'img')) { const alt = (i.getAttribute('alt') ?? '').replace(/\s+/g, ' ').trim(); i.setAttribute('alt', /^(refer to caption|image|photo|picture|img)$/i.test(alt) ? '' : alt); }
  return d.body.innerHTML as string;
}
const written = (html: string, at: string) => createMarkdownContent(tidyHtml(html, at), at);
const cleaned = (md: string) => md.replace(/ ?zqcap\s+/g, '*').replace(/\s*zqend/g, '*').replace(/\*\*(\s*)\*(?=\S)/g, '**$1*').replace(/^\*\*$/gm, '').replace(/(?<!!)\[\]\([^)]*\)/g, '').replace(/[ \t]+$/gm, (s, at: number, a: string) => (s.length >= 2 && a[at - 1] !== '\n' && a[at + s.length] === '\n' && a[at + s.length + 1] !== '\n' ? '  ' : '')).replace(/\n{3,}/g, '\n\n').trim();

/** What a page says, whoever made it. */
export function readText(html: string, url: string): Text {
  const d = dom(html), kept = formulas(d); for (const n of all(d, 'noscript')) if (!/<img/i.test(n.innerHTML)) n.remove(); numbered(d, kept); pictures(d, url);
  /* The picture for link previews is often the first one of the text as well, and would be taken out of it. */
  for (const m of all(d, 'meta[property^="og:image"], meta[name^="twitter:image"], meta[property^="twitter:image"], link[rel="image_src"]')) m.remove();
  const lang = (d.documentElement?.getAttribute('lang') ?? '').split('-')[0].toLowerCase(), isWiki = wiki(d); touching(d); const source = d.documentElement.outerHTML as string;
  const run = (doc: any, o: DefuddleOptions = {}) => new Defuddle(doc, { url, useAsync: false, includeReplies: false, ...o }).parse();
  let r = run(d, isWiki ? { contentSelector: '#mw-content-text', removePartialSelectors: false, removeLowScoring: false, removeContentPatterns: false, removeSmallImages: false, removeExactSelectors: false } : {}), body = r.content;
  const size = (h: string) => counted((dom(h).body.textContent ?? '').replaceAll(TOUCH, ''));
  if (!isWiki) {
    /* A second reader checks the first. Where one of them only found the notes or the first lines, the fuller text wins. */
    let other = ''; try { other = new Readability(dom(source) as any, { charThreshold: 200 }).parse()?.content ?? ''; } catch { /* then there is one opinion */ }
    const a = size(body), b = size(other); if (b > 80 && a < b * 0.6) { const again = run(dom(`<html lang="${lang}"><head></head><body><article>${other}</article></body></html>`), { contentSelector: 'article', removeLowScoring: false, removePartialSelectors: false, removeContentPatterns: false }).content; body = size(again) > b * 0.8 ? again : other; }
  }
  const md = cleaned(setBack(written(body, url).replace(/[\u2060\u200b\ufeff]/g, '').replace(CLOSE, ''), kept)), pics: Text['pics'] = [], seen = new Set<string>();
  for (const m of md.matchAll(/!\[((?:[^\]\\]|\\.)*)\]\(<?([^)\s>]+(?:\([^)\s]*\)[^)\s>]*)*)>?(?:\s+"[^"]*")?\)|<img[^>]+src="([^"]+)"[^>]*>/g)) { const src = (m[2] ?? m[3]).replace(/&amp;/g, '&').replace(/\\([()])/g, '$1'); if (/^https?:/.test(src) && !seen.has(src)) { seen.add(src); pics.push({ src, alt: (m[1] ?? '').replace(/\\(.)/g, '$1') }); } }
  return { md, words: size(body.replace(/zqmath\d+qz/g, ' ')), title: (r.title ?? '').replaceAll(TOUCH, ''), author: (r.author ?? '').replaceAll(TOUCH, ''), lang, pics };
}
