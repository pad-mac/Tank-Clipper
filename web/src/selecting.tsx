import { useEffect, useState } from 'preact/hooks';
import { api, ask, buzz, Failed, known, native } from './api.ts';
import { group, openMenu, share, type Choice } from './held.tsx';
import { EditMany, type Place } from './screens/picker.tsx';
import { category, count, current, home, n, oops, PRIORITY, say, touch } from './state.ts';
import { picks, setPicks, stop, usePicks } from './select.ts';
import { Ic } from './ui.tsx';
import type { Icon } from './icons.ts';

type Change = { category?: string | null; add?: string[]; drop?: string[]; priority?: number; deleted?: boolean; raise?: boolean };
const old = (e: unknown) => oops(e instanceof Failed && e.status === 404 ? new Error('Your server needs an update for this. Type tank update there.') : e);
/** What is the same for all of them. Undefined where they differ, or where this device does not know them all. */
const same = <T,>(f: (i: NonNullable<ReturnType<typeof known.get>>) => T) => { let v: T | undefined, first = true; for (const id of picks.ids) { const i = known.get(id); if (!i) return undefined; const x = f(i); if (first) { v = x; first = false; } else if (x !== v) return undefined; } return v; };
const all = (u: string) => same((i) => i.currents.includes(u)) === true;

/** What lies over the page while you select: all of it or done at the top, what to do with it at the bottom. */
export function Selecting() {
  const p = usePicks(), size = p.ids.size, [edit, setEdit] = useState(false), [total, setTotal] = useState<string[] | null>(null), where = p.here; useEffect(() => { setTotal(null); }, [where, p.on]); if (!p.on) return null;
  const full = !!total && total.length > 0 && total.every((id) => p.ids.has(id)), things = (k: number) => count(k, 'entry', 'entries');
  /** Changes all of them in one go. The selection stays while what you selected stays in view. */
  const change = (c: Change, text: string, over: boolean) => {
    const ids = [...p.ids]; return api<{ count: number; undo: string }>('POST', '/api/items/many', { ids, ...c }).then((r) => {
      touch(); buzz(c.deleted ? 'warning' : 'success'); if (over) stop(); say(text.replace('#', things(r.count)), { label: 'Undo', go: () => void api('POST', '/api/items/many/undo', { undo: r.undo }).then(() => { touch(); say('Undone'); }, oops) });
    });
  }, act = (c: Change, text: string, over = false) => void change(c, text, over).catch(old);
  const every = async () => { if (full) return setPicks([]); try { const ids = total ?? (await api<{ ids?: string[] }>('GET', `${where}&ids=1`)).ids; if (!ids) throw new Failed('', 404); setTotal(ids); setPicks(ids); } catch (e) { old(e); } };
  const cats = (el: HTMLElement) => { const at = same((i) => i.category); void openMenu(el, [group(...home!.categories.map((c): Choice => ({ id: c.id, label: c.name, on: at === c.id }))), group({ id: '-', label: 'No category', on: at === null }), group({ id: '+', label: 'Find or create', icon: 'magnifyingglass' })], (id) => (id === '+' ? setEdit(true) : act({ category: id === '-' ? null : id }, id === '-' ? '# without a category now' : `# moved to ${category(id)?.name}`, true))); };
  const curs = (el: HTMLElement) => void openMenu(el, [group(...[...home!.currents].sort((a, b) => Number(all(b.id)) - Number(all(a.id)) || b.last - a.last).slice(0, 30).map((c): Choice => ({ id: c.id, label: c.name, on: all(c.id) }))), group({ id: '+', label: 'Find or create', icon: 'magnifyingglass' })], (id) => (id === '+' ? setEdit(true) : all(id) ? act({ drop: [id] }, `# taken out of ${current(id)?.name}`, p.inside.includes(id)) : act({ add: [id] }, `# added to ${current(id)?.name}`)));
  const prio = (el: HTMLElement) => { const at = same((i) => i.priority); void openMenu(el, PRIORITY.map((x, k) => ({ id: String(k), label: x, on: at === k })), (id) => act({ priority: Number(id) }, `Priority is ${PRIORITY[Number(id)]} for #`)); };
  const links = async (send: boolean) => { try { const { urls } = await api<{ urls: string[] }>('POST', '/api/items/links', { ids: [...p.ids] }); if (!urls.length) return say('None of these has a link'); const text = urls.join('\n'); if (send) return void (await share({ text })); await (native ? ask('copy', { text }) : navigator.clipboard.writeText(text)); say(`${count(urls.length, 'link')} copied`); } catch (e) { old(e); } };
  const rest = (el: HTMLElement) => void openMenu(el, [{ id: 'raise', label: 'Bring to Surface', icon: 'arrow.up.to.line' }, { id: 'copy', label: 'Copy links', icon: 'link' }, { id: 'share', label: 'Share links', icon: 'square.and.arrow.up' }], (id) => (id === 'raise' ? act({ raise: true }, '# back on Surface', true) : void links(id === 'share')));
  const does = (i: Icon, label: string, f: (el: HTMLElement) => void) => <button type="button" aria-label={label} title={label} disabled={!size} onClick={(e) => { buzz('light'); f(e.currentTarget); }}><Ic n={i} s={24} /></button>;
  return <><div class="picks t" role="toolbar" aria-label="Selection">{where ? <button type="button" class="glass" onClick={() => void every()}>{full ? 'Select none' : 'Select all'}</button> : <span />}<button type="button" class="glass" onClick={stop}>Done</button></div>
    <div class="picks b" role="toolbar" aria-label={`${things(size)} selected`}><span class="glass one num" aria-live="polite">{n(size)}</span><div class="glass many">{does('categories', 'Category', cats)}{does('currents', 'Currents', curs)}{does('priority', 'Priority', prio)}{does('more', 'More', rest)}</div><button type="button" class="glass one" aria-label="Move to trash" title="Move to trash" disabled={!size} onClick={() => act({ deleted: true }, '# moved to the trash', true)}><Ic n="trash" s={24} /></button></div>
    {edit && <EditMany title={things(size)} start={{ category: same((i) => i.category) ?? null, currents: home!.currents.filter((c) => all(c.id)).map((c) => c.id), priority: same((i) => i.priority) ?? -1 }} close={() => setEdit(false)} save={async (was: Pick<Place, 'category' | 'currents' | 'priority'>, now: Place) => { const c: Change = { ...(now.category !== was.category && { category: now.category }), add: now.currents.filter((x) => !was.currents.includes(x)), drop: was.currents.filter((x) => !now.currents.includes(x)), ...(now.priority !== was.priority && { priority: now.priority }) }; if (c.category === undefined && c.priority === undefined && !c.add!.length && !c.drop!.length) return setEdit(false); await change(c, '# changed', c.category !== undefined).catch((e) => { if (e instanceof Failed && e.status === 404) old(e); else throw e; }); setEdit(false); }} />}</>;
}
