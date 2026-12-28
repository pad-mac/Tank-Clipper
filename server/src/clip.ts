import { Worker } from 'node:worker_threads';
import type { Text } from './sources/article.ts';

/** Turns pages into clean text, one at a time, beside the server. It goes away when there is nothing to do, and is stopped when a page never ends. */
let worker: Worker | undefined, rest: NodeJS.Timeout | undefined, line: Promise<unknown> = Promise.resolve(); const LONG = 60_000;
export async function quit() { clearTimeout(rest); const w = worker; worker = undefined; await w?.terminate(); }
const start = () => (worker ??= new Worker(new URL('./clipping.ts', import.meta.url), { resourceLimits: { maxOldGenerationSizeMb: 512 }, stdout: true, stderr: true }));
function ask<T>(m: object): Promise<T> {
  const job = line.then(() => new Promise<T>((done, no) => {
    clearTimeout(rest); const w = start(); w.ref(); let over = false;
    const end = (f: () => void, broken = false) => { if (over) return; over = true; clearTimeout(t); w.off('message', got); w.off('error', bad); w.off('exit', gone); if (broken) { if (worker === w) worker = undefined; void w.terminate(); } else { w.unref(); rest = setTimeout(() => void quit(), 30_000); rest.unref(); } f(); };
    const got = (r: { ok?: T; bad?: string }) => end(() => (r.bad === undefined ? done(r.ok as T) : no(new Error(r.bad)))), bad = (e: Error) => end(() => no(e), true), gone = () => end(() => no(new Error('The reader stopped')), true), t = setTimeout(() => end(() => no(new Error('This page takes too long to read')), true), LONG);
    w.on('message', got); w.on('error', bad); w.on('exit', gone); w.postMessage(m);
  }));
  line = job.catch(() => {}); return job;
}
export const clipText = (html: string, url: string) => ask<Text>({ html, url });
/** The same text to read, with the addresses of its pictures replaced by those kept here. */
export const layOut = (md: string, pics: Record<string, string>) => ask<string>({ md, pics });
