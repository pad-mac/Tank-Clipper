import { parseHTML } from 'linkedom';
import { bytes, grab } from '../net.ts';
import { calm } from '../words.ts';
import type { Shot } from './x.ts';

export type Page = { url: string; title: string; text: string; site: string; author: string; images: Shot[]; kind: 'image' | 'link'; blocked?: boolean };
const DROP = /^(utm_\w+|fbclid|gclid|igshid|igsh|mc_[ce]id|ref_src|ref_url|si|_hsenc|_hsmi|vero_id)$/i;
/** One address per page, so saving it twice is noticed. */
export function tidy(url: string) {
  const u = new URL(url); u.hash = ''; u.hostname = u.hostname.replace(/^www\./, ''); if (u.protocol === 'http:') u.protocol = 'https:';
  for (const k of [...u.searchParams.keys()]) if (DROP.test(k)) u.searchParams.delete(k);
  u.searchParams.sort(); return u.href.replace(/\/(\?|$)/, '$1');
}
export const site = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
/** A title from the address alone: /album/music-has-the-right-to-children becomes "Music has the right to children". */
export function nameFrom(url: string) {
  let parts: string[]; try { parts = new URL(url).pathname.split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } }); } catch { return ''; }
  for (const p of parts.reverse()) { const n = p.replace(/\.\w{2,5}$/, '').replace(/[-_+]+/g, ' ').trim(); if (/\p{L}{3}/u.test(n) && !/[a-f0-9]{12}|\d{6}/i.test(n) && !/^(album|track|article|articles|post|posts|index|blog|news|watch|item|items|product|products|page|dp|en|de)$/i.test(n)) return n[0].toUpperCase() + n.slice(1); }
  return '';
}
const CHECK = /^(client challenge|just a moment\W*|attention required\W.*|access (to this page has been )?denied\W*|are you (a )?(robot|human)\W*|robot or human\W*|(vercel )?security check(point)?|verif(y|ying) (that )?you are (a )?human.*|human verification|bot verification|checking your browser.*|pardon our interruption\W*|ddos-guard|one moment, please\W*|performing security verification|403 forbidden|request blocked|captcha\b.*)$/i;
const EXCUSE = /(enable|turn on|requires?) javascript|javascript is (disabled|required)|verify(ing)? (that )?you are (a )?human|review the security of your connection|checking your browser/i;
/** The site wants to know whether a person is reading and sent that question instead of the page. */
export const isCheck = (title: string, text: string, named: boolean) => !named && (CHECK.test(title.trim()) || (!title.trim() && text.length < 1500 && EXCUSE.test(text)));

export async function readPage(url: string): Promise<Page> {
  const { r, url: at } = await grab(url, { accept: 'text/html,application/xhtml+xml,image/*;q=0.9,*/*;q=0.5' });
  const type = (r.headers.get('content-type') || '').split(';')[0];
  if (type.startsWith('image/')) { await r.body?.cancel(); return { url: at, title: nameFrom(at), text: '', site: site(at), author: '', images: [{ kind: 'image', url: at }], kind: 'image' }; }
  const blocked = (href: string): Page => ({ url: href, title: nameFrom(href) || site(href), text: '', site: site(href), author: '', images: [], kind: 'link', blocked: true });
  if ([401, 403, 429, 503].includes(r.status) || r.headers.get('cf-mitigated')) { await r.body?.cancel(); return blocked(at); }
  if (!r.ok) { await r.body?.cancel(); throw new Error(`${site(at)} answered ${r.status}`); }
  if (!/html|xml/.test(type)) { await r.body?.cancel(); return { url: at, title: nameFrom(at) || site(at), text: '', site: site(at), author: '', images: [], kind: 'link' }; }
  const raw = await bytes(r, 8_000_000), charset = (r.headers.get('content-type') || '').match(/charset=["']?([\w-]+)/i)?.[1] || raw.subarray(0, 2048).toString('latin1').match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] || 'utf-8';
  let html: string; try { html = new TextDecoder(charset).decode(raw); } catch { html = raw.toString('utf8'); }
  const { document: d } = parseHTML(html);
  const meta = (...k: string[]) => { for (const n of k) { const v = d.querySelector(`meta[property="${n}"], meta[name="${n}"]`)?.getAttribute('content')?.trim(); if (v) return v; } return ''; };
  const head = d.querySelector('title')?.textContent?.trim() ?? '', named = meta('og:title', 'twitter:title'); if (isCheck(head, (d.body?.textContent ?? '').replace(/\s+/g, ' ').trim(), !!named)) return blocked(at);
  const seen = new Set<string>(), images: Shot[] = [], add = (src?: string | null, alt = '') => { if (!src || src.startsWith('data:')) return; let u: string; try { u = new URL(src, at).href; } catch { return; } if (!/^https?:/.test(u) || seen.has(u) || /\.svg(\?|$)|sprite|avatar|\/icons?\/|logo|pixel|badge/i.test(u)) return; seen.add(u); images.push({ kind: 'image', url: u, alt }); };
  add(meta('og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src'));
  for (const i of d.querySelectorAll('main img, article img, figure img') as any) {
    if (images.length >= 12) break;
    const w = Number(i.getAttribute('width')), set = (i.getAttribute('srcset') || '').split(',').map((s: string) => s.trim().split(/\s+/)).filter((s: string[]) => s[0]).sort((a: string[], b: string[]) => parseFloat(b[1] || '0') - parseFloat(a[1] || '0'))[0]?.[0];
    if (w && w < 200) continue; add(set || i.getAttribute('data-src') || i.getAttribute('src'), i.getAttribute('alt') || '');
  }
  const canon = d.querySelector('link[rel="canonical"]')?.getAttribute('href'); let href = at; try { if (canon && site(new URL(canon, at).href) === site(at)) href = new URL(canon, at).href; } catch { /* keep */ }
  return { url: href, title: calm(named || head) || nameFrom(at) || site(at), text: meta('og:description', 'description', 'twitter:description'), site: site(at), author: meta('author', 'article:author').replace(/^https?:.*/, ''), images, kind: 'link' };
}
