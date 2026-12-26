import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import type { Worker } from 'tesseract.js';
import { dirs } from './config.ts';

/** Reads the words in a picture on this server. No AI service and nothing leaves the machine. */
export type Row = { text: string; sure: number; h: number };
const here = createRequire(import.meta.url), LANGS = ['eng', 'deu'];
/* Every language has its own package; the reader wants them side by side. */
function models() { const to = join(dirs.tmp, 'lang'); mkdirSync(to, { recursive: true }); for (const l of LANGS) copyFileSync(join(dirname(here.resolve(`@tesseract.js-data/${l}/package.json`)), '4.0.0_best_int', `${l}.traineddata.gz`), join(to, `${l}.traineddata.gz`)); return to; }
let reader: Promise<Worker> | undefined, rest: NodeJS.Timeout | undefined, line: Promise<unknown> = Promise.resolve();

const wake = () => (reader ??= import('tesseract.js').then(({ default: t }) => t.createWorker(LANGS, 1, { langPath: models(), gzip: true, cacheMethod: 'none', errorHandler: () => {} })).catch((e) => { reader = undefined; throw e; }));
/** The reader holds about 200 MB, so it only stays while there is something to read. */
export async function sleep() { clearTimeout(rest); const r = reader; reader = undefined; await r?.then((w) => w.terminate(), () => {}); }

const letters = (s: string) => (s.match(/[\p{L}\p{N}]/gu) ?? []).length;
async function pass(w: Worker, png: Buffer, mode: string): Promise<Row[]> {
  await w.setParameters({ tessedit_pageseg_mode: mode as any }); const { data } = await w.recognize(png, {}, { blocks: true, text: false }), out: Row[] = [];
  for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) {
    const good = l.words.filter((x) => x.confidence >= 65 && /[\p{L}\p{N}&]/u.test(x.text)), text = good.map((x) => x.text).join(' ').replace(/^[^\p{L}\p{N}"“„(]+|[^\p{L}\p{N}.!?")”“]+$/gu, '').trim();
    /* Leaves, bricks and patterns read as scattered single letters. */
    if (letters(text) < 3 || !/\p{L}{3}/u.test(text) || good.filter((x) => letters(x.text) < 2).length > good.length / 2) continue;
    out.push({ text, sure: Math.round(good.reduce((s, x) => s + x.confidence, 0) / good.length), h: Math.max(...good.map((x) => x.bbox.y1 - x.bbox.y0)) });
  }
  return out;
}
const worth = (r: Row[]) => r.reduce((s, x) => s + (x.sure >= 80 ? letters(x.text) : 0), 0);
export function readWords(file: string): Promise<Row[]> {
  const job = line.then(async () => {
    clearTimeout(rest);
    try {
      const png = await sharp(file, { failOn: 'none' }).rotate().flatten({ background: '#fff' }).resize({ width: 1400, height: 1800, fit: 'inside' }).grayscale().normalise().png({ compressionLevel: 1 }).toBuffer();
      const w = await wake(), a = await pass(w, png, '3'); if (worth(a) >= 8) return a;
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
