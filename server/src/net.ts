import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { AGENT } from './config.ts';

const local = (ip: string) => {
  if (ip.includes(':')) { const v = ip.toLowerCase(); if (v.startsWith('::ffff:')) return local(v.slice(7)); return v === '::' || v === '::1' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v); }
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b < 128);
};
const OPEN = process.env.TANK_ALLOW_LOCAL === '1';

/** A saved link must never be a way to read the server's own network. */
async function outside(u: URL) {
  if (!/^https?:$/.test(u.protocol)) throw new Error('Only web links can be saved');
  if (OPEN) return;
  const h = u.hostname.replace(/^\[|\]$/g, '');
  const ips = isIP(h) ? [h] : (await lookup(h, { all: true })).map((x) => x.address);
  if (!ips.length || ips.some(local)) throw new Error('That address is not on the public web');
}

type Opt = { accept?: string; agent?: string; timeout?: number; max?: number; headers?: Record<string, string> };
export async function grab(url: string, o: Opt = {}) {
  let u = new URL(url);
  const signal = AbortSignal.timeout(o.timeout ?? 20_000);
  for (let hop = 0; hop < 6; hop++) {
    await outside(u);
    const r = await fetch(u, { redirect: 'manual', signal, headers: { 'user-agent': o.agent ?? AGENT, accept: o.accept ?? '*/*', ...o.headers } });
    const to = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
    if (!to) return { r, url: u.href };
    await r.body?.cancel(); u = new URL(to, u);
  }
  throw new Error('Too many redirects');
}
export async function bytes(r: Response, max: number) {
  if (Number(r.headers.get('content-length') || 0) > max) { await r.body?.cancel(); throw new Error('File is too large'); }
  const parts: Uint8Array[] = []; let n = 0;
  for await (const c of r.body as unknown as AsyncIterable<Uint8Array>) { n += c.length; if (n > max) throw new Error('File is too large'); parts.push(c); }
  return Buffer.concat(parts);
}
export class Http extends Error { status: number; constructor(status: number, host: string) { super(`${host} answered ${status}`); this.status = status; } }
export async function getJson<T = any>(url: string, o: Opt = {}): Promise<T> {
  const { r } = await grab(url, { accept: 'application/json', ...o });
  if (!r.ok) { await r.body?.cancel(); throw new Http(r.status, new URL(url).host); }
  return JSON.parse((await bytes(r, o.max ?? 20_000_000)).toString('utf8'));
}
