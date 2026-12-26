import { lookup as lookupNow } from 'node:dns';
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { Agent, fetch as direct } from 'undici';
import { AGENT } from './config.ts';

const OPEN = process.env.TANK_ALLOW_LOCAL === '1';
const inside = new BlockList(), inside6 = new BlockList();
for (const [n, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]] as [string, number][]) inside.addSubnet(n, p);
/* Besides the private ranges: every way to write an IPv4 address inside an IPv6 one. */
for (const [n, p] of [['::', 96], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 9], ['ff00::', 8]] as [string, number][]) inside6.addSubnet(n, p, 'ipv6');
export const local = (ip: string) => { const v = isIP(ip); return !v || (v === 6 ? inside6.check(ip, 'ipv6') : inside.check(ip, 'ipv4')); };
const NOT_PUBLIC = 'That address is not on the public web';

/** A saved link must never be a way to read the server's own network. */
async function outside(u: URL) {
  if (!/^https?:$/.test(u.protocol)) throw new Error('Only web links can be saved');
  if (OPEN) return;
  const h = u.hostname.replace(/^\[|\]$/g, ''), ips = isIP(h) ? [h] : (await lookup(h, { all: true })).map((x) => x.address);
  if (!ips.length || ips.some(local)) throw new Error(NOT_PUBLIC);
}
/* Checked once more while connecting: a name could point somewhere else a moment later. */
const door = new Agent({ connect: { lookup: (h, o, cb) => lookupNow(h, { ...o, all: true }, (e, list) => { const l = list as unknown as { address: string; family: number }[]; if (e) return cb(e, '', 4); if (!OPEN && (!l.length || l.some((x) => local(x.address)))) return cb(new Error(NOT_PUBLIC), '', 4); if ((o as any).all) (cb as any)(null, l); else cb(null, l[0].address, l[0].family); }) } });
const ask = (u: URL, o: any): Promise<Response> => (process.env.NODE_USE_ENV_PROXY ? fetch(u, o) : (direct(u, { ...o, dispatcher: door }) as unknown as Promise<Response>));

/** Cookies a site hands out on the way to a page. Forgotten once the page is read. */
class Jar {
  private all: { host: string; exact: boolean; name: string; value: string }[] = [];
  take(u: URL, r: Response) { for (const c of r.headers.getSetCookie?.() ?? []) { const [pair, ...rest] = c.split(';'), at = pair.indexOf('='); if (at < 1) continue; const d = rest.map((x) => x.trim().match(/^domain=\.?(.+)$/i)?.[1]?.toLowerCase()).find(Boolean), ok = d && d.includes('.') && (u.hostname === d || u.hostname.endsWith('.' + d)), name = pair.slice(0, at).trim(), host = ok ? d : u.hostname; this.all = this.all.filter((x) => x.name !== name || x.host !== host); this.all.push({ host, exact: !ok, name, value: pair.slice(at + 1).trim() }); } }
  give(u: URL) { return this.all.filter((c) => u.hostname === c.host || (!c.exact && u.hostname.endsWith('.' + c.host))).map((c) => `${c.name}=${c.value}`).join('; '); }
}
type Opt = { accept?: string; agent?: string; timeout?: number; max?: number; headers?: Record<string, string> };
export async function grab(url: string, o: Opt = {}) {
  let u = new URL(url);
  const signal = AbortSignal.timeout(o.timeout ?? 20_000), jar = new Jar();
  for (let hop = 0; hop < 8; hop++) {
    await outside(u);
    const cookie = jar.give(u), r = await ask(u, { redirect: 'manual', signal, headers: { 'user-agent': o.agent ?? AGENT, accept: o.accept ?? '*/*', ...(cookie && { cookie }), ...o.headers } }); jar.take(u, r);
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
