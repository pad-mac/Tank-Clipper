import { parentPort } from 'node:worker_threads';
import { readText } from './sources/article.ts';
import { readable } from './sources/render.ts';

/* Runs beside the server. A long article keeps a small machine busy for some seconds, and nothing else should wait for that. */
parentPort!.on('message', (m: { html?: string; url?: string; md?: string; pics?: Record<string, string> }) => {
  try { parentPort!.postMessage({ ok: m.html !== undefined ? readText(m.html, m.url!) : readable(m.md!, m.pics ?? {}) }); }
  catch (e: any) { parentPort!.postMessage({ bad: String(e?.message ?? e) }); }
});
