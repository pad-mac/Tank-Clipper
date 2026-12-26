import { build } from './app.ts';
import { HOST, PORT, VERSION } from './config.ts';
import { db } from './db.ts';
import { emptyTrash } from './items.ts';
import { startJobs, stopJobs } from './jobs.ts';

const app = await build();
await app.listen({ port: PORT, host: HOST });
startJobs(); const tidy = () => { try { emptyTrash(); } catch (e) { console.error(e); } }; tidy(); setInterval(tidy, 6 * 3_600_000).unref();
console.log(`Tank ${VERSION} is running on port ${PORT}`);
for (const s of ['SIGINT', 'SIGTERM'] as const) process.once(s, async () => { await Promise.race([app.close(), new Promise((r) => setTimeout(r, 5000))]); await stopJobs(); db.close(); process.exit(0); });
