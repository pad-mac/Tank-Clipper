import { createHash, randomBytes } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import sharp from 'sharp';
import { dirs } from './config.ts';
import { get, id, run } from './db.ts';
import { grab } from './net.ts';

sharp.cache({ memory: 64 }); sharp.concurrency(1);
export type Media = { id: string; item: string; pos: number; kind: 'image' | 'video'; hash: string | null; mime: string | null; w: number | null; h: number | null; bytes: number | null; palette: string | null; alt: string; origin: string | null };

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'image/svg+xml': 'svg', 'image/heif': 'heic', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
export const filePath = (hash: string, mime: string) => join(dirs.media, hash.slice(0, 2), `${hash}.${EXT[mime] || 'bin'}`);
const thumbPath = (hash: string, size: string) => join(dirs.thumbs, size, hash.slice(0, 2), `${hash}.webp`);
export const SIZES: Record<string, number> = { s: 360, m: 1000 };
const MAX = { image: 60_000_000, video: 1_000_000_000 };

/** Seven colours that make up the picture, from dark to light. */
async function palette(file: string) {
  const { data } = await sharp(file, { failOn: 'none' }).resize(48, 48, { fit: 'fill' }).flatten({ background: '#808080' }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  const px: number[][] = []; for (let i = 0; i < data.length; i += 3) px.push([data[i], data[i + 1], data[i + 2]]);
  const lum = (c: number[]) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, d2 = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const sorted = [...px].sort((a, b) => lum(a) - lum(b));
  let mid = Array.from({ length: 7 }, (_, i) => sorted[Math.floor(((i + 0.5) / 7) * sorted.length)]);
  for (let round = 0; round < 8; round++) {
    const sum = mid.map(() => [0, 0, 0, 0]);
    for (const p of px) { let b = 0, bd = Infinity; mid.forEach((m, i) => { const d = d2(p, m); if (d < bd) { bd = d; b = i; } }); sum[b][0] += p[0]; sum[b][1] += p[1]; sum[b][2] += p[2]; sum[b][3]++; }
    mid = mid.map((m, i) => sum[i][3] ? sum[i].slice(0, 3).map((v) => v / sum[i][3]) : m);
  }
  return mid.sort((a, b) => lum(a) - lum(b)).map((c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''));
}

async function settle(tmp: string, hash: string, kind: 'image' | 'video', type: string) {
  let mime = type, w: number | null = null, h: number | null = null, pal: string[] | null = null;
  if (kind === 'image') {
    let m = await sharp(tmp, { failOn: 'none' }).metadata();
    /* iPhone originals (HEIC): most browsers cannot show them, so they are kept as a high quality JPEG. */
    if (m.format === 'heif' && m.compression !== 'av1') { const { default: heic } = await import('heic-convert'); const j = Buffer.from(await heic({ buffer: readFileSync(tmp) as any, format: 'JPEG', quality: 0.93 })); writeFileSync(tmp, j); hash = createHash('sha256').update(j).digest('hex'); m = await sharp(tmp, { failOn: 'none' }).metadata(); }
    const f = m.format as string; mime = f === 'svg' ? 'image/svg+xml' : f === 'heif' ? (m.compression === 'av1' ? 'image/avif' : 'image/heif') : `image/${f}`;
    if (!EXT[mime]) throw new Error('That picture format is not supported');
    const turned = (m.orientation ?? 1) >= 5; w = (turned ? m.height : m.width) ?? null; h = (turned ? m.width : m.height) ?? null;
    pal = await palette(tmp).catch(() => null);
  } else if (!mime.startsWith('video/')) mime = 'video/mp4';
  const to = filePath(hash, mime); mkdirSync(dirname(to), { recursive: true });
  if (existsSync(to)) rmSync(tmp, { force: true }); else renameSync(tmp, to);
  return { hash, mime, w, h, bytes: statSync(to).size, palette: pal && JSON.stringify(pal) };
}
export async function intake(stream: AsyncIterable<Uint8Array> | NodeJS.ReadableStream, kind: 'image' | 'video', type = '') {
  const tmp = join(dirs.tmp, randomBytes(12).toString('hex')), sum = createHash('sha256'); let n = 0;
  try {
    await pipeline(stream as any, new Transform({ transform(c, _e, cb) { n += c.length; if (n > MAX[kind]) return cb(new Error('File is too large')); sum.update(c); cb(null, c); } }), createWriteStream(tmp));
    if (!n) throw new Error('The file is empty');
    return await settle(tmp, sum.digest('hex'), kind, type);
  } catch (e) { rmSync(tmp, { force: true }); throw e; }
}
export function addMedia(item: string, pos: number, kind: 'image' | 'video', origin: string | null, alt = '', size: { w?: number; h?: number } = {}) {
  const m = id(); run('INSERT INTO media (id, item, pos, kind, origin, alt, w, h) VALUES (?,?,?,?,?,?,?,?)', m, item, pos, kind, origin, alt, size.w ?? null, size.h ?? null); return m;
}
export const setMedia = (m: string, s: Awaited<ReturnType<typeof intake>>) => run('UPDATE media SET hash = ?, mime = ?, w = coalesce(?, w), h = coalesce(?, h), bytes = ?, palette = ? WHERE id = ?', s.hash, s.mime, s.w, s.h, s.bytes, s.palette, m);

const BROWSER = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const busy = new Map<string, Promise<void>>();
/** Fetch the original of one media row. Asking twice at once downloads once. */
export function download(m: Media) {
  if (m.hash || !m.origin) return Promise.resolve();
  let p = busy.get(m.id);
  if (!p) {
    p = (async () => {
      const { r } = await grab(m.origin!, { agent: BROWSER, accept: m.kind === 'image' ? 'image/avif,image/webp,image/*,*/*;q=0.5' : 'video/*,*/*;q=0.5', timeout: m.kind === 'video' ? 600_000 : 60_000 });
      if (!r.ok || !r.body) { await r.body?.cancel(); throw new Error(`Media answered ${r.status}`); }
      setMedia(m.id, await intake(r.body as any, m.kind, (r.headers.get('content-type') || '').split(';')[0]));
    })().finally(() => busy.delete(m.id));
    busy.set(m.id, p);
  }
  return p;
}
const making = new Map<string, Promise<void>>();
export async function thumb(m: Media, size: string) {
  const out = thumbPath(m.hash!, size);
  if (!existsSync(out)) {
    let p = making.get(out);
    if (!p) {
      p = (async () => { mkdirSync(dirname(out), { recursive: true }); const buf = await sharp(filePath(m.hash!, m.mime!), { failOn: 'none', animated: false }).rotate().resize({ width: SIZES[size], height: SIZES[size] * 3, fit: 'inside', withoutEnlargement: true }).webp({ quality: size === 's' ? 78 : 84 }).toBuffer(); const t = out + randomBytes(4).toString('hex'); await writeFile(t, buf); renameSync(t, out); })().finally(() => making.delete(out));
      making.set(out, p);
    }
    await p;
  }
  return out;
}
export const mediaRow = (user: string, m: string) => get<Media>('SELECT m.* FROM media m JOIN items i ON i.id = m.item WHERE m.id = ? AND i.user = ?', m, user);
/** Remove files no row points at any more. */
export function sweep(hashes: { hash: string | null; mime: string | null }[]) {
  for (const { hash, mime } of hashes) if (hash && mime && !get('SELECT 1 FROM media WHERE hash = ?', hash)) { rmSync(filePath(hash, mime), { force: true }); for (const s in SIZES) rmSync(thumbPath(hash, s), { force: true }); }
}
