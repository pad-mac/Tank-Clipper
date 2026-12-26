import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { useEffect, useState } from 'preact/hooks';
import { api, label, native, remember, server as known } from '../api.ts';
import { Flow, Se } from '../ui.tsx';

export let setSignedOut: () => void = () => {}; export const onDoor = (f: () => void) => { setSignedOut = f; };
export const passkey = {
  add: async () => { const o = await api('POST', '/api/passkey/ask'); await api('POST', '/api/passkey', { response: await startRegistration({ optionsJSON: o }), label: label() }); },
  use: async () => { const o = await api('POST', '/api/passkey/login/ask'); await api('POST', '/api/passkey/login', { response: await startAuthentication({ optionsJSON: o }), label: label() }); },
};
/** Takes what people type or paste: a bare domain, any capitals, a whole link with a path. */
const address = (s: string) => { const h = s.trim(); try { return new URL(/^https?:\/\//i.test(h) ? h : `https://${h}`).origin; } catch { throw new Error('That address does not look right'); } };
type Start = { fresh: boolean; code: boolean; passkeys: boolean };
export function Door({ open, share }: { open: () => void; share?: boolean }) {
  const [s, setS] = useState<Start | null>(null), [host, setHost] = useState(known.replace(/^https:\/\//, '')), [code, setCode] = useState(new URLSearchParams(location.search).get('code') ?? ''), [a, setA] = useState(''), [b, setB] = useState(''), [err, fail] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (!native) api<Start>('GET', '/api/start').then(setS, (e) => fail(e.message)); }, []);
  const fresh = !native && !!s?.fresh, run = async (f: () => Promise<void>) => { setBusy(true); fail(''); try { await f(); open(); } catch (e: any) { fail(e.name === 'NotAllowedError' ? 'That was cancelled' : e.message); } finally { setBusy(false); } };
  const enter = async () => {
    if (native) { const base = address(host); await remember(base, ''); const st = await api<Start & { app?: string }>('GET', '/api/start').catch(() => { throw new Error('No Tank found at this address'); }); if (st.app !== 'tank') throw new Error('No Tank found at this address'); if (st.fresh) throw new Error('Open this address in a browser first and choose a password'); const r = await api<{ token: string }>('POST', '/api/login', { password: a, label: label() }); return remember(base, r.token); }
    if (fresh && a !== b) throw new Error('The two passwords are not the same');
    await api('POST', fresh ? '/api/setup' : '/api/login', { password: a, code: code.trim(), label: label() }); history.replaceState(null, '', location.pathname + location.hash);
  };
  const inp = (l: string, v: string, set: (s: string) => void, o: object) => <label class="field" style="background:var(--panel);height:52px;border-radius:26px;padding:0 20px"><span class="hide">{l}</span><input type="password" value={v} placeholder={l} onInput={(e) => set(e.currentTarget.value)} {...o} /></label>;
  return <div class="shell" style="display:block"><div class="screen" style="display:flex;padding:24px"><form class="col" style="width:100%;max-width:340px;margin:auto;gap:28px" noValidate onSubmit={(e) => { e.preventDefault(); void run(enter); }}>
    <div class="col" style="gap:20px;align-items:center;text-align:center"><Flow c={{ id: 'tank', count: 64, acts: [0.25, 0.6, 1, 0.55, 0.8, 0.45, 0.9] }} w={340} h={64} fluid /><Se s={46} l={1.03} as="h1">Tank</Se>{share && <p class="k2" style="line-height:1.45">Sign in once here too, so the share menu can save for you.</p>}{fresh && <p class="k2" style="line-height:1.45">Choose a password. It is the only thing between the internet and your collection.</p>}</div>
    {(s || native) && <div class="col" style="gap:10px">{native && inp('Server address', host, setHost, { type: 'text', inputMode: 'url', autocapitalize: 'none', autocorrect: 'off', autocomplete: 'url' })}{fresh && s!.code && inp('Setup code from the installer', code, setCode, { type: 'text', autocomplete: 'off', autocapitalize: 'none' })}{inp('Password', a, setA, { autocomplete: fresh ? 'new-password' : 'current-password' })}{fresh && inp('Password again', b, setB, { autocomplete: 'new-password' })}
      <button class="pill" disabled={busy || !a || (native && !host.trim()) || (fresh && (a.length < 8 || !b))}>{busy ? 'One moment' : fresh ? 'Start' : 'Sign in'}</button>{!native && s?.passkeys && !fresh && <button type="button" class="ghost" style="height:52px;border-radius:26px;font-size:15px" disabled={busy} onClick={() => void run(passkey.use)}>Use Face ID or passkey</button>}</div>}
    <p class="k2" role="alert" style="min-height:20px;text-align:center;line-height:1.45">{err || (fresh && a && a.length < 8 ? '8 characters or more' : '')}</p></form></div></div>;
}
