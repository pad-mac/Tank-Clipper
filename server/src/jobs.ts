import { all, db, get, json, run } from './db.ts';

type Job = { id: number; user: string; kind: string; item: string | null; data: string; tries: number };
export type Work = (j: { user: string; item: string; data: any; tries: number }) => Promise<void>;
const works = new Map<string, Work>(); const active = new Map<number, string>(); let stopped = false, timer: NodeJS.Timeout | undefined;
const WIDTH = 4, TRIES = 5;
/* How many of a kind run at once. */
const FEW: Record<string, number> = { ocr: 1, words: 1, again: 2, tongue: 2, tonguelate: 1, article: 1 };

export const work = (kind: string, f: Work) => works.set(kind, f);
export function addJob(user: string, kind: string, item: string | null, data: unknown = {}, delay = 0) {
  if (item && kind !== 'import' && get('SELECT 1 FROM jobs WHERE kind = ? AND item = ? AND tries = 0', kind, item)) return;
  run('INSERT INTO jobs (user, kind, item, data, due) VALUES (?,?,?,?,?)', user, kind, item, JSON.stringify(data), Date.now() + delay); wake(delay ? 1000 : 5);
}
const wake = (ms: number) => { if (stopped) return; clearTimeout(timer); timer = setTimeout(tick, ms); };
function tick() {
  if (stopped || !db.open) return;
  const free = WIDTH - active.size;
  /* Things you just saved come before a long import, and reading words in pictures comes last, one at a time. */
  if (free > 0) for (const j of all<Job>("SELECT * FROM jobs WHERE due <= ? AND tries < ? ORDER BY kind IN ('ocr', 'again'), kind IN ('import', 'xfill', 'cover'), due LIMIT ?", Date.now(), TRIES, free + active.size)) {
    if (active.has(j.id) || active.size >= WIDTH || (FEW[j.kind] && [...active.values()].filter((k) => k === j.kind).length >= FEW[j.kind])) continue; active.set(j.id, j.kind);
    const f = works.get(j.kind);
    (f ? f({ user: j.user, item: j.item ?? '', data: json(j.data, {}), tries: j.tries }) : Promise.resolve())
      .then(() => { if (db.open) run('DELETE FROM jobs WHERE id = ?', j.id); }, (e) => { if (db.open) run('UPDATE jobs SET tries = tries + 1, due = ?, error = ? WHERE id = ?', Date.now() + 20_000 * 4 ** j.tries, String(e?.message ?? e).slice(0, 300), j.id); })
      .finally(() => { active.delete(j.id); wake(5); });
  }
  const next = get<{ d: number | null }>('SELECT min(due) d FROM jobs WHERE tries < ? AND due > ?', TRIES, Date.now())?.d;
  wake(Math.max(20, Math.min(3000, next ? next - Date.now() : 3000)));
}
export function startJobs() { stopped = false; wake(50); }
export async function stopJobs() { stopped = true; clearTimeout(timer); const end = Date.now() + 15_000; while (active.size && Date.now() < end) await new Promise((r) => setTimeout(r, 50)); }
/** For tests and shutdown: wait until nothing is due. */
export async function idle(ms = 20_000) { const end = Date.now() + ms; while (Date.now() < end) { if (!active.size && !get('SELECT 1 FROM jobs WHERE due <= ? AND tries < ?', Date.now(), TRIES)) return; await new Promise((r) => setTimeout(r, 25)); } throw new Error('Jobs still running'); }
