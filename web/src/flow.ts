/** The line pattern of a current. What it says: left is the first save and right is today, the lines spread where much was saved, and one is added each time the current doubles.
    What it does not say: the waves running through it. Each current has its own, fixed by its id, and they move on slowly towards today. */
export type Of = { id: string; count: number; acts: number[] };
export type Wave = { lines: number; at: (k: number, u: number, t: number) => number; from: number[]; to: number[] };
export function wave({ id, count, acts }: Of, height: number): Wave {
  let seed = 2166136261; for (const ch of id) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
  const r = (a: number, b: number) => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return a + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (b - a); };
  const f = [0, 1, 2].map(() => ({ f: r(0.6, 2.2) * 6.283, p: r(0, 6.283), a: r(0.35, 1) / 3, v: r(0.1, 0.24) })), twist = r(0.7, 1.6) * (r(0, 1) < 0.5 ? -1 : 1);
  /* Seven counts from the server become one soft swell instead of seven steps. */
  const near = (u: number) => { let s = 0, w = 0; for (let i = 0; i < 7; i++) { const d = (u - i / 6) / 0.17, g = Math.exp(-d * d / 2); s += g * (acts[i] ?? 0); w += g; } return s / w; }, N = 48, soft = Array.from({ length: N + 1 }, (_, j) => near(j / N)), top = Math.max(...soft) || 1, n = 5 + Math.round(Math.log2(Math.max(1, count)));
  const spread = (u: number) => { const q = Math.min(N - 1e-6, Math.max(0, u * N)), i = Math.floor(q); return 0.3 + (0.7 * (soft[i] + (soft[i + 1] - soft[i]) * (q - i))) / top; };
  /* No two threads start at the same place. */
  const some = (m: number) => Array.from({ length: 13 }, (_, i) => ((i * 0.618 + r(0, 0.35)) % 1) * m), from = some(1), to = some(0.45);
  /* A small one has room for fewer. */
  return { from, to, lines: height < 90 ? Math.min(Math.floor(height / 6), Math.max(3, Math.round(n * 0.6))) : Math.min(13, n), at: (k, u, t) => { let a = 0; for (const w of f) a += w.a * Math.sin(w.f * u + w.p + twist * k - w.v * t); return 0.5 + a * 0.2 + k * 0.68 * spread(u); } };
}
/** Draws it as smooth curves through a few points. */
export function draw(c: CanvasRenderingContext2D, o: Wave, w: number, h: number, t: number) {
  const n = Math.max(12, Math.min(48, Math.round(w / 11))), y = new Float32Array(n + 1), reach = Math.min(w * 0.17, 46); c.clearRect(0, 0, w, h); c.lineJoin = c.lineCap = 'round';
  for (let i = 0; i < o.lines; i++) {
    const k = o.lines > 1 ? i / (o.lines - 1) - 0.5 : 0, x = 1 + o.from[i] * reach, s = (w - 1 - o.to[i] * reach - x) / n; for (let j = 0; j <= n; j++) y[j] = o.at(k, (x + j * s) / w, t) * h;
    c.globalAlpha = 1 - 0.8 * Math.abs(k); c.beginPath(); c.moveTo(x, y[0]);
    for (let j = 0; j < n; j++) { const a = y[Math.max(0, j - 1)], b = y[j], d = y[j + 1], e = y[Math.min(n, j + 2)]; c.bezierCurveTo(x + (j + 1 / 3) * s, b + (d - a) / 6, x + (j + 2 / 3) * s, d - (e - b) / 6, x + (j + 1) * s, d); } c.stroke();
  }
}
