import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { dirs } from './config.ts';
import { Bad } from './items.ts';
// @ts-expect-error no types
import woff2 from 'wawoff2';

const sum = (b: Buffer) => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + (i + 4 <= b.length ? b.readUInt32BE(i) : Buffer.concat([b.subarray(i), Buffer.alloc(4)]).readUInt32BE(0))) >>> 0; return s; };
function tables(f: Buffer) {
  const out = new Map<string, Buffer>(), tag = f.toString('latin1', 0, 4);
  if (tag === 'wOFF') { for (let i = 0, n = f.readUInt16BE(12); i < n; i++) { const o = 44 + i * 20, at = f.readUInt32BE(o + 4), c = f.readUInt32BE(o + 8), l = f.readUInt32BE(o + 12), d = f.subarray(at, at + c); out.set(f.toString('latin1', o, o + 4), Buffer.from(c < l ? inflateSync(d, { maxOutputLength: 40_000_000 }) : d)); } return { flavor: f.readUInt32BE(4), out }; }
  if (tag !== 'OTTO' && tag !== 'true' && f.readUInt32BE(0) !== 0x10000) throw new Error('not a font');
  for (let i = 0, n = f.readUInt16BE(4); i < n; i++) { const o = 12 + i * 16, at = f.readUInt32BE(o + 8), l = f.readUInt32BE(o + 12); if (at + l > f.length) throw new Error('cut off'); out.set(f.toString('latin1', o, o + 4), Buffer.from(f.subarray(at, at + l))); }
  return { flavor: f.readUInt32BE(0), out };
}
/** Fonts sit at different heights in their own box. Give each the same box, so titles stay optically centred next to icons. */
export async function level(input: Buffer) {
  let f = input; if (f.toString('latin1', 0, 4) === 'wOF2') f = Buffer.from(await woff2.decompress(f));
  const { flavor, out } = tables(f), head = out.get('head'), hhea = out.get('hhea'), os2 = out.get('OS/2'); if (!head || !hhea || !out.get('cmap')) throw new Error('not a font');
  const em = head.readUInt16BE(18), cap = os2 && os2.readUInt16BE(0) >= 2 && os2.length >= 90 && os2.readInt16BE(88) > 0 ? os2.readInt16BE(88) : Math.round(em * 0.7), a = Math.round((em * 1.235 + cap) / 2), d = Math.round((em * 1.235 - cap) / 2);
  hhea.writeInt16BE(a, 4); hhea.writeInt16BE(-d, 6); hhea.writeInt16BE(0, 8);
  if (os2) { os2.writeInt16BE(a, 68); os2.writeInt16BE(-d, 70); os2.writeInt16BE(0, 72); os2.writeUInt16BE(a, 74); os2.writeUInt16BE(d, 76); }
  head.writeUInt32BE(0, 8); const t = [...out].sort((x, y) => (x[0] < y[0] ? -1 : 1)), n = t.length, p = 2 ** Math.floor(Math.log2(n)), dir = Buffer.alloc(12 + n * 16); dir.writeUInt32BE(flavor, 0); dir.writeUInt16BE(n, 4); dir.writeUInt16BE(p * 16, 6); dir.writeUInt16BE(Math.log2(p), 8); dir.writeUInt16BE((n - p) * 16, 10);
  let at = dir.length; const body: Buffer[] = [];
  t.forEach(([k, b], i) => { const o = 12 + i * 16; dir.write(k, o, 'latin1'); dir.writeUInt32BE(sum(b), o + 4); dir.writeUInt32BE(at, o + 8); dir.writeUInt32BE(b.length, o + 12); const pad = Buffer.alloc((4 - (b.length % 4)) % 4); body.push(b, pad); at += b.length + pad.length; });
  const all = Buffer.concat([dir, ...body]), hi = t.findIndex(([k]) => k === 'head'); all.writeUInt32BE((0xb1b0afba - sum(all)) >>> 0, dir.readUInt32BE(12 + hi * 16 + 8) + 8);
  return all;
}
const file = (user: string) => join(dirs.fonts, `${user}.ttf`);
export async function keepFont(user: string, b: Buffer) { let l: Buffer; try { l = await level(b); } catch { throw new Bad('That file could not be read as a font'); } writeFileSync(file(user), l); }
export const ownFont = (user: string) => (existsSync(file(user)) ? readFileSync(file(user)) : null);
