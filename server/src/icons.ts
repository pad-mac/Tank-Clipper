import { existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { parseHTML } from 'linkedom';
import sharp from 'sharp';
import { DAY, dirs } from './config.ts';
import { bytes, grab } from './net.ts';

/* The small picture a site puts in the browser tab. Asked from the site itself, once, and kept: nobody else learns what you save. */
const SIZE = 64, HOST = /^(?=.{3,120}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/;
const at = (h: string) => join(dirs.icons, `${h}.webp`), none = (h: string) => join(dirs.icons, `${h}.none`);
const age = (f: string) => { try { return Date.now() - statSync(f).mtimeMs; } catch { return Infinity; } };

/** .ico files hold several pictures, as PNG or in the old Windows format. */
export async function fromIco(b: Buffer): Promise<Buffer | null> {
  if (b.length < 22 || b.readUInt16LE(0) !== 0 || b.readUInt16LE(2) !== 1) return null;
  const all = Array.from({ length: Math.min(20, b.readUInt16LE(4)) }, (_, i) => 6 + i * 16).filter((o) => o + 16 <= b.length).map((o) => ({ w: b[o] || 256, bits: b.readUInt16LE(o + 6), size: b.readUInt32LE(o + 8), from: b.readUInt32LE(o + 12) })).filter((e) => e.from + 40 <= b.length).sort((p, q) => Number(q.w >= 32) - Number(p.w >= 32) || (p.w >= 32 ? p.w - q.w : q.w - p.w) || q.bits - p.bits);
  for (const e of all) {
    const d = b.subarray(e.from, e.from + e.size); if (d.readUInt32BE(0) === 0x89504e47) return d; if (d.readUInt32LE(0) !== 40) continue;
    const w = d.readInt32LE(4), h = d.readInt32LE(8) / 2, bits = d.readUInt16LE(14), colors = bits <= 8 ? d.readUInt32LE(32) || 1 << bits : 0, start = 40 + colors * 4, line = Math.ceil((w * bits) / 32) * 4, mask = Math.ceil(w / 32) * 4; if (![1, 4, 8, 24, 32].includes(bits) || w < 1 || w > 256 || h < 1 || h > 256 || start + line * h > d.length) continue;
    const out = Buffer.alloc(w * h * 4); let seen = false;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const row = start + (h - 1 - y) * line, o = (y * w + x) * 4, p = bits >= 24 ? row + (x * bits) / 8 : 40 + 4 * ((d[row + ((x * bits) >> 3)] >> (8 - bits - ((x * bits) & 7))) & ((1 << bits) - 1)); out[o] = d[p + 2]; out[o + 1] = d[p + 1]; out[o + 2] = d[p];
      const m = start + line * h + (h - 1 - y) * mask + (x >> 3), shown = m < d.length ? !((d[m] >> (7 - (x & 7))) & 1) : true; out[o + 3] = bits === 32 ? d[p + 3] : shown ? 255 : 0; if (out[o + 3]) seen = true;
    }
    if (!seen) for (let o = 3; o < out.length; o += 4) out[o] = 255;
    return sharp(out, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
  }
  return null;
}
/** One size for all. A dark sign on nothing would vanish on a dark page and a white one on a light page, so those two get a tile. */
export async function neat(b: Buffer): Promise<Buffer> {
  const src = (await fromIco(b)) ?? b, meta = await sharp(src, { failOn: 'none' }).metadata(); if (!meta.width || !meta.height || Math.max(meta.width, meta.height) < 12) throw new Error('No icon');
  const svg = meta.format === 'svg', fit = (n: number) => sharp(src, { failOn: 'none', ...(svg && { density: Math.min(2400, Math.max(72, Math.ceil((72 * SIZE) / Math.max(meta.width!, meta.height!)))) }) }).resize(n, n, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).ensureAlpha().toColourspace('srgb');
  const { data } = await fit(SIZE).raw().toBuffer({ resolveWithObject: true }); let clear = 0, solid = 0, light = 0, dark = 0;
  for (let i = 0; i < data.length; i += 4) { const a = data[i + 3]; if (a < 40) { clear++; continue; } const l = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11; solid++; if (l > 215) light++; else if (l < 70) dark++; }
  if (!solid) throw new Error('Nothing in it');
  const round = clear / (SIZE * SIZE) > 0.12, tile = round && dark / solid > 0.7 ? '#ffffff' : round && light / solid > 0.8 ? '#2a2a2a' : ''; if (!tile) return fit(SIZE).webp({ quality: 90 }).toBuffer();
  const inner = Math.round(SIZE * 0.74); return sharp({ create: { width: SIZE, height: SIZE, channels: 4, background: tile } }).composite([{ input: await fit(inner).png().toBuffer(), gravity: 'centre' }]).webp({ quality: 90 }).toBuffer();
}
async function load(url: string) { const { r } = await grab(url, { accept: 'image/png,image/svg+xml,image/*;q=0.8', timeout: 8000 }); if (!r.ok || /html|json/.test(r.headers.get('content-type') ?? '')) { await r.body?.cancel(); throw new Error('No icon'); } return neat(await bytes(r, 2_000_000)); }
/** The addresses a page gives for its icon, best size first. */
export function iconsOf(d: any, base: string): string[] {
  return [...d.querySelectorAll('link[rel~="icon"], link[rel^="apple-touch-icon"]')].map((l: any) => ({ href: l.getAttribute('href') ?? '', size: parseInt(l.getAttribute('sizes') ?? '') || (/svg/.test(l.getAttribute('type') ?? l.getAttribute('href') ?? '') ? SIZE : /apple/.test(l.getAttribute('rel')) ? 180 : 24) }))
    .sort((a, b) => Number(b.size >= 48) - Number(a.size >= 48) || (a.size >= 48 ? a.size - b.size : b.size - a.size)).flatMap((l) => { try { const u = new URL(l.href, base).href; return /^https?:/.test(u) ? [u] : []; } catch { return []; } }).slice(0, 4);
}
/* X closes its front door to many servers, but not where it keeps its pictures. */
const ELSE: Record<string, string[]> = { 'x.com': ['https://abs.twimg.com/favicons/twitter.3.ico'] };
async function find(host: string, known: string[]) {
  const tried = new Set<string>(), first = async (list: string[]) => { for (const u of list) { if (tried.has(u)) continue; tried.add(u); try { return await load(u); } catch { /* the next one */ } } return null; };
  let b = await first([...known, ...(ELSE[host] ?? [])]); if (b) return b;
  const home = await grab(`https://${host}/`, { accept: 'text/html,*/*;q=0.5', timeout: 10_000 }).then(async ({ r, url }) => { if (!/html/.test(r.headers.get('content-type') ?? '')) { await r.body?.cancel(); return []; } return iconsOf(parseHTML((await bytes(r, 4_000_000)).toString('utf8')).document, url); }).catch(() => [] as string[]);
  return (await first(home)) ?? (await first([`https://${host}/favicon.ico`, ...(host.split('.').length > 2 ? [] : [`https://www.${host}/favicon.ico`])]));
}
const busy = new Map<string, Promise<void>>(), line: (() => void)[] = []; let on = 0;
const turn = async () => { if (on >= 4) await new Promise<void>((r) => line.push(r)); on++; }, over = () => { on--; line.shift()?.(); };
/** Looks for an icon, once per site. What a page says about its icon helps where the front page is closed. */
export function seek(host: string, known: string[] = []): Promise<void> {
  if (!HOST.test(host) || existsSync(at(host)) || (age(none(host)) < (host in ELSE ? DAY / 24 : 7 * DAY) && !known.length)) return Promise.resolve();
  let p = busy.get(host); if (p) return p;
  p = (async () => { await turn(); try { const b = await find(host, known).catch(() => null); if (b) { const t = join(dirs.tmp, randomBytes(8).toString('hex')); writeFileSync(t, b); renameSync(t, at(host)); rmSync(none(host), { force: true }); } else writeFileSync(none(host), ''); } finally { over(); } })().catch(() => {}).finally(() => busy.delete(host));
  busy.set(host, p); return p;
}
/** The icon of a site, or nothing yet. Does not keep anyone waiting for a slow site. */
export async function icon(host: string): Promise<{ file?: Buffer; sure: boolean }> {
  const h = host.toLowerCase().replace(/^www\./, ''); if (!HOST.test(h)) return { sure: true };
  if (!existsSync(at(h))) await Promise.race([seek(h), new Promise((r) => setTimeout(r, 4000).unref())]);
  return existsSync(at(h)) ? { file: readFileSync(at(h)), sure: true } : { sure: existsSync(none(h)) };
}
