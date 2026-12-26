import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { DAY, SETUP_CODE } from './config.ts';
import { all, get, id, run, seed, tx } from './db.ts';
import { Bad } from './items.ts';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const same = (a: string, b: string) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
export const hashPass = (p: string) => { const salt = randomBytes(16); return `s2:${salt.toString('hex')}:${scryptSync(p.normalize(), salt, 64, { N: 32768, r: 8, p: 1, maxmem: 96_000_000 }).toString('hex')}`; };
const okPass = (p: string, h: string | null) => { const [v, salt, key] = (h ?? '').split(':'); if (v !== 's2' || !key) return false; return timingSafeEqual(scryptSync(p.normalize(), Buffer.from(salt, 'hex'), 64, { N: 32768, r: 8, p: 1, maxmem: 96_000_000 }), Buffer.from(key, 'hex')); };

const fails = new Map<string, { n: number; until: number }>();
function guard(ip: string) { const f = fails.get(ip); if (f && f.until > Date.now() && f.n >= 8) throw new Bad('Too many tries. Wait a few minutes.', 429); if (f && f.until <= Date.now()) fails.delete(ip); }
function failed(ip: string, m: string): never { const f = fails.get(ip) ?? { n: 0, until: 0 }; f.n++; f.until = Date.now() + 10 * 60_000; fails.set(ip, f); if (fails.size > 5000) fails.clear(); throw new Bad(m, 401); }

const COOKIE = 'tank';
const secure = (q: FastifyRequest) => q.protocol === 'https';
const cookie = (q: FastifyRequest) => q.headers.cookie?.split(/;\s*/).find((c) => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
export function begin(q: FastifyRequest, r: FastifyReply, user: string, label: string) {
  const token = randomBytes(32).toString('base64url'), now = Date.now();
  run('INSERT INTO sessions (token, user, label, created, seen) VALUES (?,?,?,?,?)', sha(token), user, label.slice(0, 80), now, now);
  r.header('set-cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${400 * 86400}${secure(q) ? '; Secure' : ''}`);
  return { token };
}
/** Who is asking. Cookie requests that change something must come from this very site. */
export function who(q: FastifyRequest): { user: string; session: string } {
  const bearer = q.headers.authorization?.match(/^Bearer (.+)$/)?.[1], token = bearer ?? cookie(q); if (!token) throw new Bad('Please sign in', 401);
  if (!bearer && q.method !== 'GET' && q.method !== 'HEAD') { const o = q.headers.origin; let h = ''; try { h = o ? new URL(o).host : ''; } catch { /* bad origin */ } if (h !== q.host) throw new Bad('Request came from another site', 403); }
  const k = sha(token), s = get('SELECT * FROM sessions WHERE token = ?', k); if (!s || s.seen < Date.now() - 400 * DAY) throw new Bad('Please sign in', 401);
  if (s.seen < Date.now() - 3_600_000) run('UPDATE sessions SET seen = ? WHERE token = ?', Date.now(), k);
  return { user: s.user, session: k };
}
export const fresh = () => !get('SELECT 1 FROM users WHERE pass IS NOT NULL');
const strong = (p: unknown) => { if (typeof p !== 'string' || p.length < 8) throw new Bad('Use at least 8 characters'); if (p.length > 300) throw new Bad('That password is too long'); return p; };
export function setup(q: FastifyRequest, r: FastifyReply, b: { code?: string; password?: string; label?: string }) {
  guard(q.ip); if (!fresh()) throw new Bad('Tank is already set up', 409); const p = strong(b.password);
  if (SETUP_CODE && !same(String(b.code ?? '').trim().toLowerCase(), SETUP_CODE.toLowerCase())) failed(q.ip, 'That setup code is not right');
  const user = tx(() => { const u = get<{ id: string }>('SELECT id FROM users LIMIT 1')?.id; if (u) { run('UPDATE users SET pass = ? WHERE id = ?', hashPass(p), u); return u; } const n = id(); run('INSERT INTO users (id, name, pass, created) VALUES (?,?,?,?)', n, 'me', hashPass(p), Date.now()); seed(n); return n; });
  return begin(q, r, user, b.label ?? 'Browser');
}
export function login(q: FastifyRequest, r: FastifyReply, b: { password?: string; label?: string }) {
  guard(q.ip); const p = String(b.password ?? ''), u = all<{ id: string; pass: string }>('SELECT id, pass FROM users').find((x) => okPass(p, x.pass)); if (!u) failed(q.ip, 'That password is not right');
  fails.delete(q.ip); return begin(q, r, u.id, b.label ?? 'Browser');
}
export function changePass(user: string, session: string, b: { old?: string; password?: string }) {
  if (!okPass(String(b.old ?? ''), get('SELECT pass FROM users WHERE id = ?', user)!.pass)) throw new Bad('The current password is not right', 403);
  run('UPDATE users SET pass = ? WHERE id = ?', hashPass(strong(b.password)), user); run('DELETE FROM sessions WHERE user = ? AND token <> ?', user, session);
}
export function leave(q: FastifyRequest, r: FastifyReply) { run('DELETE FROM sessions WHERE token = ?', who(q).session); r.header('set-cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`); }

// ---------- Face ID, Touch ID and other passkeys
const asked = new Map<string, number>();
const ask = (c: string) => { for (const [k, t] of asked) if (t < Date.now()) asked.delete(k); asked.set(c, Date.now() + 300_000); };
const answered = (c: string) => { const ok = (asked.get(c) ?? 0) > Date.now(); asked.delete(c); return ok; };
const rp = (q: FastifyRequest) => ({ rpID: q.hostname.replace(/:\d+$/, ''), origin: `${q.protocol}://${q.host}` });
export async function keyOptions(q: FastifyRequest, user: string) {
  const o = await generateRegistrationOptions({ rpName: 'Tank', rpID: rp(q).rpID, userName: 'Tank', userID: new TextEncoder().encode(user), attestationType: 'none', authenticatorSelection: { residentKey: 'required', userVerification: 'required' }, excludeCredentials: all<{ id: string }>('SELECT id FROM passkeys WHERE user = ?', user).map((k) => ({ id: k.id })) });
  ask(o.challenge); return o;
}
export async function keyAdd(q: FastifyRequest, user: string, b: any) {
  const { rpID, origin } = rp(q), v = await verifyRegistrationResponse({ response: b.response, expectedChallenge: answered, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true }).catch(() => null);
  if (!v?.verified || !v.registrationInfo) throw new Bad('That passkey could not be added'); const c = v.registrationInfo.credential;
  run('INSERT INTO passkeys (id, user, key, counter, label, created) VALUES (?,?,?,?,?,?)', c.id, user, Buffer.from(c.publicKey), c.counter, String(b.label ?? 'Passkey').slice(0, 80), Date.now());
}
export async function keyAsk(q: FastifyRequest) { const o = await generateAuthenticationOptions({ rpID: rp(q).rpID, userVerification: 'required' }); ask(o.challenge); return o; }
export async function keyLogin(q: FastifyRequest, r: FastifyReply, b: any) {
  guard(q.ip); const k = get('SELECT * FROM passkeys WHERE id = ?', String(b.response?.id ?? '')); if (!k) failed(q.ip, 'This passkey is not known here'); const { rpID, origin } = rp(q);
  const v = await verifyAuthenticationResponse({ response: b.response, expectedChallenge: answered, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true, credential: { id: k.id, publicKey: new Uint8Array(k.key), counter: k.counter } }).catch(() => null);
  if (!v?.verified) failed(q.ip, 'The passkey was not accepted'); run('UPDATE passkeys SET counter = ? WHERE id = ?', v.authenticationInfo.newCounter, k.id); return begin(q, r, k.user, b.label ?? 'Browser');
}
