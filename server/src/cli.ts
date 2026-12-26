import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { hashPass } from './auth.ts';
import { makeExport, restore } from './backup.ts';
import { db, get, run } from './db.ts';

const [cmd, arg, flag] = process.argv.slice(2), user = get<{ id: string }>('SELECT id FROM users LIMIT 1')?.id ?? '';
try {
  if (cmd === 'export') { const x = await makeExport(user, flag !== '--no-media'); await pipeline(x.stream, arg && arg !== '-' ? createWriteStream(arg) : process.stdout); console.error(`${x.manifest.items} items and ${x.manifest.media} files exported`); }
  else if (cmd === 'restore' && arg) { const r = await restore(arg); console.error(`${r.items} items and ${r.media} files restored`); }
  else if (cmd === 'password' && arg) { if (!user) throw new Error('Open Tank in the browser first'); if (arg.length < 8) throw new Error('Use at least 8 characters'); run('UPDATE users SET pass = ? WHERE id = ?', hashPass(arg), user); run('DELETE FROM sessions WHERE user = ?', user); console.error('Password changed. Every device has to sign in again.'); }
  else { console.error('Commands: export <file> [--no-media], restore <file>, password <new password>'); process.exitCode = 1; }
} catch (e) { console.error((e as Error).message); process.exitCode = 1; }
db.close(); process.exit();
