import { parseHTML } from 'linkedom';
import { bytes, grab } from '../net.ts';
import type { Shot } from './x.ts';

export type Page = { url: string; title: string; text: string; site: string; author: string; images: Shot[]; kind: 'image' | 'link' };
const DROP = /^(utm_\w+|fbclid|gclid|igshid|igsh|mc_[ce]id|ref_src|ref_url|si|_hsenc|_hsmi|vero_id)$/i;
/** One address per page, so saving it twice is noticed. */
export function tidy(url: string) {
  const u = new URL(url); u.hash = ''; u.hostname = u.hostname.replace(/^www\./, ''); if (u.protocol === 'http:') u.protocol = 'https:';
  for (const k of [...u.searchParams.keys()]) if (DROP.test(k)) u.searchParams.delete(k);
  u.searchParams.sort(); return u.href.replace(/\/(\?|$)/, '$1');
}
export const site = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const nameFrom = (url: string) => { const n = decodeURIComponent(new URL(url).pathname.split('/').pop() || '').replace(/\.\w+$/, '').replace(/[-_+]+/g, ' ').trim(); return /[a-z]{3}/i.test(n) && !/[a-f0-9]{12}|\d{6}/i.test(n) ? n : ''; };

export async function readPage(url: string): Promise<Page> {
  const { r, url: at } = await grab(url, { agent: 'Mozilla/5.0 (compatible; Tank/0.1)', accept: 'text/html,application/xhtml+xml,image/*;q=0.9,*/*;q=0.5' });
  const type = (r.headers.get('content-type') || '').split(';')[0];
  if (type.startsWith('image/')) { await r.body?.cancel(); return { url: at, title: nameFrom(at), text: '', site: site(at), author: '', images: [{ kind: 'image', url: at }], kind: 'image' }; }
  if (!r.ok) { await r.body?.cancel(); throw new Error(`${site(at)} answered ${r.status}`); }
  if (!/html|xml/.test(type)) { await r.body?.cancel(); return { url: at, title: nameFrom(at) || site(at), text: '', site: site(at), author: '', images: [], kind: 'link' }; }
  const raw = await bytes(r, 8_000_000), charset = (r.headers.get('content-type') || '').match(/charset=["']?([\w-]+)/i)?.[1] || raw.subarray(0, 2048).toString('latin1').match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] || 'utf-8';
  let html: string; try { html = new TextDecoder(charset).decode(raw); } catch { html = raw.toString('utf8'); }
  const { document: d } = parseHTML(html);
  const meta = (...k: string[]) => { for (const n of k) { const v = d.querySelector(`meta[property="${n}"], meta[name="${n}"]`)?.getAttribute('content')?.trim(); if (v) return v; } return ''; };
  const seen = new Set<string>(), images: Shot[] = [], add = (src?: string | null, alt = '') => { if (!src || src.startsWith('data:')) return; let u: string; try { u = new URL(src, at).href; } catch { return; } if (!/^https?:/.test(u) || seen.has(u) || /\.svg(\?|$)|sprite|avatar|\/icons?\/|logo|pixel|badge/i.test(u)) return; seen.add(u); images.push({ kind: 'image', url: u, alt }); };
  add(meta('og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src'));
  for (const i of d.querySelectorAll('main img, article img, figure img') as any) {
    if (images.length >= 12) break;
    const w = Number(i.getAttribute('width')), set = (i.getAttribute('srcset') || '').split(',').map((s: string) => s.trim().split(/\s+/)).filter((s: string[]) => s[0]).sort((a: string[], b: string[]) => parseFloat(b[1] || '0') - parseFloat(a[1] || '0'))[0]?.[0];
    if (w && w < 200) continue; add(set || i.getAttribute('data-src') || i.getAttribute('src'), i.getAttribute('alt') || '');
  }
  const canon = d.querySelector('link[rel="canonical"]')?.getAttribute('href'); let href = at; try { if (canon && site(new URL(canon, at).href) === site(at)) href = new URL(canon, at).href; } catch { /* keep */ }
  return { url: href, title: meta('og:title', 'twitter:title') || d.querySelector('title')?.textContent?.trim() || site(at), text: meta('og:description', 'description', 'twitter:description'), site: site(at), author: meta('author', 'article:author').replace(/^https?:.*/, ''), images, kind: 'link' };
}
