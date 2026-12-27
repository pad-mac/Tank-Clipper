import { useState } from 'preact/hooks';
import { api, APP, behind, native } from './api.ts';
import { count, home, oops, say, touch, useHome } from './state.ts';
import { Ic } from './ui.tsx';

const KEY = 'tank.told'; const told = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
/** One quiet card on Surface for what only you can do: update the side that is behind, or let Tank look at older links again. */
export function News() {
  const h = useHome(), side = behind(h.version), pair = `${APP} ${h.version}`, [gone, hide] = useState(told()), [busy, wait] = useState(false);
  const again = (no: boolean) => { if (busy) return; wait(true); api<{ count: number }>('POST', '/api/again', no ? { no } : {}).then((r) => { if (home) home.older = 0; if (!no) say(`Looking at ${count(r.count, 'link')} again`); touch(); }, oops).finally(() => wait(false)); };
  if (side && gone !== pair) return <Note title={side === 'server' ? 'Your server needs an update' : 'This app needs an update'} close={() => { try { localStorage.setItem(KEY, pair); } catch { /* until the next start */ } hide(pair); }}>
    {side === 'server' ? <>It still runs {h.version}, this app is {APP}. New things only work once both match. Type <code>tank update</code> on your server.</> : <>Your server already runs {h.version}, this app is {APP}. Update Tank in SideStore.</>}</Note>;
  if (h.older && !side) return <Note title="Tank can read more now" close={() => again(true)} act={<button type="button" class="ghost" disabled={busy} onClick={() => again(false)}>Look again</button>}>Recipes, tracks, longer texts and link cards for {h.older === 1 ? 'the link' : `the ${count(h.older, 'link')}`} you saved before. What you typed stays.</Note>;
  return null;
}
function Note({ title, children, act, close }: { title: string; children: preact.ComponentChildren; act?: preact.ComponentChildren; close: () => void }) {
  return <section class="card news" aria-label={title}><div class="row between"><b>{title}</b><button type="button" class="shut" aria-label="Not now" title="Not now" onClick={close}><Ic n="close" s={18} /></button></div><p>{children}</p>{act}</section>;
}
export const versions = (theirs: string) => (native && APP && APP !== theirs ? `Server ${theirs}, app ${APP}` : `Tank ${theirs}`);
