// The built site served on this machine by its own rules, for the tools that play it: the paths deploy/site/wrangler.toml sends through
// deploy/site/worker.js go through it, the rest are the build's files under its own _headers, and a path with no file is refused and
// written down. What a server of the real kind answers is checked by tools/release_check.mjs.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.txt': 'text/plain', '.gz': 'application/gzip' };
export const workerOf = async (root = here) => (await import('data:text/javascript;base64,' + readFileSync(path.join(root, 'deploy/site/worker.js')).toString('base64'))).default;
export const firstOf = (root = here) => JSON.parse(readFileSync(path.join(root, 'deploy/site/wrangler.toml'), 'utf8').match(/^run_worker_first = (\[.*\])/m)[1]);
export async function serveRelease(site, { missing = [], bytes = {}, absent = null } = {}) {
  const worker = await workerOf(), first = firstOf(), held = Object.fromEntries([...readFileSync(path.join(site, '_headers'), 'utf8').matchAll(/^ {2}([\w-]+): (.*)$/gm)].map((m) => [m[1], m[2]]));
  let gone = null; // `absent` is part of a name: the first file asked for that has it is kept back.
  const open = (p) => { if (absent && (gone ? p === gone : p.includes(absent))) { gone = p; return null; } const f = path.join(site, decodeURIComponent(p)); return f.startsWith(site) && p !== '/_headers' && existsSync(f) && statSync(f).isFile() ? readFileSync(f) : null; }, typed = (p) => ({ 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  const env = { ASSETS: { fetch: async (r) => { const p = new URL(r.url).pathname, b = open(p); return b ? new Response(b, { headers: { ...typed(p), 'content-length': b.length } }) : new Response(null, { status: 404 }); } } };
  const server = createServer(async (q, r) => {
    const p = new URL(q.url, 'http://x').pathname, own = !first.some((f) => (f.endsWith('*') ? p.startsWith(f.slice(0, -1)) : p === f)) && open(p); let status = 200, headers, body = own;
    if (own) headers = { ...typed(p), ...held }; else { const a = await worker.fetch(new Request(new URL(q.url, 'https://range.test'), { method: q.method, headers: q.headers }), env); status = a.status; headers = Object.fromEntries(a.headers); body = Buffer.from(await a.arrayBuffer()); }
    delete headers['content-length']; if (status >= 400 && p !== '/favicon.ico') missing.push(q.url); if (/javascript|json|html|svg|text/.test(headers['content-type']) && status === 200) { body = gzipSync(body); headers['content-encoding'] = 'gzip'; }
    bytes[p.slice(1)] = body.length; r.writeHead(status, headers); r.end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); return server;
}
