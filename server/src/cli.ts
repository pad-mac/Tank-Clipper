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
  else if (cmd === 'check' && arg) {
    /* Shows what this server gets to see of a page, to find out why a site does not work. Saves nothing. */
    const { grab, bytes } = await import('./net.ts'), { readPage } = await import('./sources/web.ts'), url = /^https?:/.test(arg) ? arg : 'https://' + arg, t = Date.now();
    try { const { r, url: at } = await grab(url, { accept: 'text/html,*/*;q=0.5' }), b = (await bytes(r, 8_000_000)).toString('utf8'); console.log(`Address   ${at}\nAnswer    ${r.status} from ${r.headers.get('server') ?? 'unknown'}, ${b.length} characters, ${Date.now() - t} ms\nTitle     ${b.match(/<title[^>]*>([^<]*)/i)?.[1]?.trim() || 'none'}`); } catch (e: any) { console.log(`Answer    none: ${e.message}${e.cause?.code ? `, ${e.cause.code}` : ''}`); }
    try { const p = await readPage(url); console.log(p.blocked ? `Result    could not be read: ${p.why}` : `Result    read through ${p.how === 'api' ? "the site's official address for programs" : 'the page itself'}\n          ${p.title}${p.author ? `, ${p.author}` : ''}, ${p.images.length} pictures`); } catch (e: any) { console.log(`Result    failed: ${e.message}`); }
  }
  else { console.error('Commands: check <link>, export <file> [--no-media], restore <file>, password <new password>'); process.exitCode = 1; }
} catch (e) { console.error((e as Error).message); process.exitCode = 1; }
db.close(); process.exit();
