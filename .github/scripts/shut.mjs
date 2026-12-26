// A site for the iPhone test that turns Tank's server away. /album opens in Safari only, /phone also for the iPhone app.
import { createServer } from 'node:http';
const page = (t) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${t}</title><meta property="og:title" content="${t}"><meta property="og:description" content="Twelve records for a slow evening"></head><body><h1>${t}</h1></body></html>`;
createServer((q, r) => {
  const at = q.url.split('?')[0], safari = /Mozilla/.test(q.headers['user-agent'] ?? ''), node = 'sec-fetch-mode' in q.headers && !safari, open = at === '/album' ? safari : at === '/phone' ? !node : false; console.log(q.url, open ? 'open' : 'shut', q.headers['user-agent']);
  r.writeHead(open ? 200 : 403, { 'content-type': 'text/html; charset=utf-8' }); r.end(open ? page(at === '/album' ? 'Only for readers' : 'Read by the iPhone') : page('Just a moment...').replace(/<meta property[^>]+>/g, ''));
}).listen(8098, '127.0.0.1');
