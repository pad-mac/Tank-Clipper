import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import sharp, { type Sharp } from 'sharp';
import type { Worker } from 'tesseract.js';
import { dirs } from './config.ts';

/** Reads the words in a picture on this server. No AI service and nothing leaves the machine. */
type Box = { x0: number; y0: number; x1: number; y1: number };
export type Row = { text: string; sure: number; h: number; box: Box };
const here = createRequire(import.meta.url), USUAL = ['eng', 'deu'], PACKS: Record<string, string> = { en: 'eng', de: 'deu', tr: 'tur', es: 'spa', fr: 'fra', it: 'ita', pt: 'por', ru: 'rus' };
/** Up to three languages at once: more make it slow and unsure. */
export const packs = (codes: string[]) => { const l = [...new Set(codes.map((c) => PACKS[c]).filter(Boolean))]; return (l.length === 1 && l[0] === 'eng' ? USUAL : [...l.slice(0, 2), ...(l.slice(0, 2).includes('eng') ? l.slice(2, 3) : ['eng'])]).sort(); };
/* Every language has its own package; the reader wants them side by side. */
function models(langs: string[]) { const to = join(dirs.tmp, 'lang'); mkdirSync(to, { recursive: true }); for (const l of langs) copyFileSync(join(dirname(here.resolve(`@tesseract.js-data/${l}/package.json`)), '4.0.0_best_int', `${l}.traineddata.gz`), join(to, `${l}.traineddata.gz`)); return to; }
let reader: Promise<Worker> | undefined, tuned = '', rest: NodeJS.Timeout | undefined, line: Promise<unknown> = Promise.resolve();

const wake = async (langs: string[]) => { if (reader && tuned !== langs.join()) await sleep(); tuned = langs.join(); return (reader ??= import('tesseract.js').then(({ default: t }) => t.createWorker(langs, 1, { langPath: models(langs), gzip: true, cacheMethod: 'none', errorHandler: () => {} })).catch((e) => { reader = undefined; throw e; })); };
/** The reader holds about 200 MB, so it only stays while there is something to read. */
export async function sleep() { clearTimeout(rest); const r = reader; reader = undefined; await r?.then((w) => w.terminate(), () => {}); }

const letters = (s: string) => (s.match(/[\p{L}\p{N}]/gu) ?? []).length;
async function pass(w: Worker, png: Buffer, mode: string, whole = false): Promise<Row[]> {
  await w.setParameters({ tessedit_pageseg_mode: mode as any }); const { data } = await w.recognize(png, {}, { blocks: true, text: false }), out: Row[] = [];
  for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) {
    const good = l.words.filter((x) => x.confidence >= 65 && /[\p{L}\p{N}&]/u.test(x.text)), text = good.map((x) => x.text).join(' ').replace(/^[^\p{L}\p{N}"“„(]+|[^\p{L}\p{N}.!?")”“]+$/gu, '').trim();
    /* A line of real text is kept as it stands, also where a word is hard to read. */
    if (whole && l.confidence >= 60 && good.length >= l.words.length * 0.6 && letters(l.text) > 1) { const t = l.text.replace(/\s+/g, ' ').trim(); out.push({ text: (t.match(/\|/g)?.length === 1 ? t.replace(/(^|\s)\|(?=\s\p{Ll})/u, '$1I') : t), sure: Math.round(l.confidence), h: l.bbox.y1 - l.bbox.y0, box: l.bbox }); continue; }
    /* Leaves, bricks and patterns read as scattered single letters. */
    if (letters(text) < 3 || !/\p{L}{3}/u.test(text) || good.filter((x) => letters(x.text) < 2).length > good.length / 2) continue;
    out.push({ text, sure: Math.round(good.reduce((s, x) => s + x.confidence, 0) / good.length), h: Math.max(...good.map((x) => x.bbox.y1 - x.bbox.y0)), box: l.bbox });
  }
  return out;
}
/* What lies behind the letters: dark spots smaller than the window are filled with what surrounds them. */
function behind(a: Uint8Array, w: number, h: number, r: number) {
  const one = (s: Uint8Array, across: boolean, sign: number) => {
    const o = new Uint8Array(s.length), n = across ? w : h, m = across ? h : w, step = across ? 1 : w, next = across ? w : 1, k = 2 * r + 1, l = n + 2 * r, v = new Int16Array(l), up = new Int16Array(l), down = new Int16Array(l);
    for (let j = 0; j < m; j++) { const at = j * next; for (let i = 0; i < l; i++) { v[i] = sign * s[at + Math.min(n - 1, Math.max(0, i - r)) * step]; up[i] = i % k === 0 ? v[i] : Math.max(up[i - 1], v[i]); } for (let i = l - 1; i >= 0; i--) down[i] = i === l - 1 || (i + 1) % k === 0 ? v[i] : Math.max(down[i + 1], v[i]); for (let i = 0; i < n; i++) o[at + i * step] = sign * Math.max(down[i], up[i + 2 * r]); }
    return o;
  };
  return one(one(one(one(a, true, 1), false, 1), true, -1), false, -1);
}
/** The same picture with highlights, coloured fields and frames taken away. Nothing when there are none. */
async function flat(pic: () => Sharp, dark: boolean) {
  const raw = async (s: Sharp) => s.removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true }), { data, info: { width: w, height: h, channels: c } } = await raw(pic()), n = w * h; if (c !== 3) return;
  /* The ground is looked for in half the size, one colour after the other, so that the server stays free for others. */
  const small = await raw(pic().resize({ width: Math.ceil(w / 2), height: Math.ceil(h / 2), fit: 'fill' })), sw = small.info.width, sh = small.info.height, back = Buffer.alloc(sw * sh * 3), size = Math.round(Math.min(sw, sh) / 130) + 1, turn = () => new Promise((r) => setImmediate(r));
  for (let k = 0; k < 3; k++) { const one = new Uint8Array(sw * sh); for (let i = 0; i < one.length; i++) one[i] = dark ? 255 - small.data[i * 3 + k] : small.data[i * 3 + k]; const b = behind(one, sw, sh, size); for (let i = 0; i < b.length; i++) back[i * 3 + k] = b[i]; await turn(); }
  const { data: g } = await sharp(back, { raw: { width: sw, height: sh, channels: 3 } }).resize({ width: w, height: h, fit: 'fill', kernel: 'nearest' }).raw().toBuffer({ resolveWithObject: true }), out = Buffer.alloc(n, 255); let tinted = 0;
  for (let i = 0; i < n; i++) { const top = Math.max(g[i * 3], g[i * 3 + 1], g[i * 3 + 2], 1); if (Math.min(g[i * 3], g[i * 3 + 1], g[i * 3 + 2]) < 225) tinted++; for (let k = 0; k < 3; k++) { const b = g[i * 3 + k]; if (b < top * 0.4) continue; const v = Math.min(255, ((dark ? 255 - data[i * 3 + k] : data[i * 3 + k]) * 255) / Math.max(b, 1)); if (v < out[i]) out[i] = v; } }
  await turn();
  /* Frames and rules: long and thin. */
  const line = new Uint8Array(n), long = Math.round(w / 14); let ruled = 0;
  const runs = (across: boolean, on: (i: number) => boolean, then: (a: number, b: number, at: number, step: number, end: number) => void) => { const a = across ? w : h, m = across ? h : w, step = across ? 1 : w, next = across ? w : 1; for (let j = 0; j < m; j++) for (let i = 0, from = -1; i <= a; i++) { const y = i < a && on(j * next + i * step); if (y && from < 0) from = i; if (!y && from >= 0) { then(from, i, j * next, step, a); from = -1; } } };
  for (const across of [true, false]) runs(across, (i) => out[i] < 150, (a, b, at, step) => { if (b - a >= (across ? long : long / 2.2)) for (let i = a; i < b; i++) line[at + i * step] |= across ? 1 : 2; });
  for (const across of [true, false]) runs(!across, (i) => !!(line[i] & (across ? 1 : 2)), (a, b, at, step, end) => { if (b - a <= 6) { ruled++; for (let i = Math.max(0, a - 1); i < Math.min(end, b + 1); i++) out[at + i * step] = 255; } });
  if (tinted < n * 0.004 && ruled < long * 2) return;
  return sharp(out, { raw: { width: w, height: h, channels: 1 } }).normalise().png({ compressionLevel: 1 }).toBuffer();
}
const value = (r: Row[]) => r.reduce((s, x) => s + (letters(x.text) * Math.max(0, x.sure - 40)) / 60, 0);
const over = (a: Box, b: Box) => { const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0); return w > 0 && h > 0 && w * h > 0.35 * Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0)); };
/** Two readings of one picture: of every line the one that got more of it, in the order it stands. */
export function joined(a: Row[], b: Row[]) {
  const [first, second] = value(b) > value(a) ? [b, a] : [a, b], out = second.length ? first.filter((x) => x.sure >= 70 || second.some((r) => over(x.box, r.box))) : [...first];
  for (const r of second) {
    const same = out.filter((x) => over(x.box, r.box)); if (same.length ? value([r]) <= value(same) * 1.1 : r.sure < 75) continue;
    const mid = (r.box.y0 + r.box.y1) / 2; let at = same.length ? out.indexOf(same[0]) : out.findIndex((x) => x.box.y0 > mid && x.box.x0 < r.box.x1 && x.box.x1 > r.box.x0); if (at < 0) at = out.length;
    out.splice(at, 0, r); for (const x of same) out.splice(out.indexOf(x), 1);
  }
  return out;
}
const worth = (r: Row[]) => r.reduce((s, x) => s + (x.sure >= 80 ? letters(x.text) : 0), 0);
export function readWords(file: string, codes: string[] = [], whole = false): Promise<Row[]> {
  const job = line.then(async () => {
    clearTimeout(rest);
    try {
      /* Long screenshots stay large enough to read, and light words on black are turned around. */
      const at = await sharp(file, { failOn: 'none' }).metadata(), wide = at.width ?? 1000, high = at.height ?? 1000, k = whole ? Math.min(2, 1600 / Math.min(wide, high), Math.sqrt(6e6 / (wide * high))) : Math.min(1400 / wide, 1800 / high);
      const dark = whole && (await sharp(file, { failOn: 'none' }).resize(64, 64, { fit: 'fill' }).flatten({ background: '#fff' }).grayscale().stats()).channels[0].mean < 105;
      const turned = (at.orientation ?? 1) >= 5, W = Math.round((turned ? high : wide) * k), H = Math.round((turned ? wide : high) * k), sized = () => sharp(file, { failOn: 'none' }).rotate().flatten({ background: '#fff' }).resize({ width: W, height: H, fit: 'fill' }), pic = sized().grayscale().normalise(), png = await (dark ? pic.negate({ alpha: false }) : pic).png({ compressionLevel: 1 }).toBuffer();
      const w = await wake(codes.length ? packs(codes) : USUAL), one = await pass(w, png, '3', whole), plain = whole ? await sized().png({ compressionLevel: 1 }).toBuffer().then((p) => flat(() => sharp(p), dark)) : undefined, a = plain ? joined(one, await pass(w, plain, '3', true)) : one; if (worth(a) >= 8) return a;
      /* Words spread over a cover are easier to find one by one. */
      const b = await pass(w, png, '11'); return worth(b) > worth(a) ? b : a;
    } catch (e) { await sleep(); throw e instanceof Error ? e : new Error(String(e)); }
    finally { rest = setTimeout(() => void sleep(), 20_000); rest.unref(); }
  });
  line = job.catch(() => {}); return job;
}
/** The words that stand out most, as a title. Empty when nothing can be read with confidence. */
export function headline(rows: Row[], sure = 85) {
  const ok = rows.filter((r) => r.sure >= sure && letters(r.text) >= 3); if (!ok.length) return ''; const top = Math.max(...ok.map((r) => r.h)), at = ok.findIndex((r) => r.h === top); let a = at, b = at;
  while (a > 0 && ok[a - 1].h >= top * 0.8) a--; while (b < ok.length - 1 && ok[b + 1].h >= top * 0.8) b++;
  const t = ok.slice(a, b + 1).map((r) => r.text).join(' ').replace(/,(?=\p{L})/gu, ', ').replace(/\s+/g, ' '); return letters(t) >= 4 && t.length <= 110 ? t : '';
}
