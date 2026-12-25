// Serves the files the picture and its phone test need, and nothing else, for one hour.
//   node tools/phone_serve.mjs [--lan [address]] [--port 8737]
// It listens to this computer alone. With --lan it listens on one private address of the home network instead.
import { createServer } from 'node:http';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export const PORT = 8737, LIFE = 60 * 60 * 1000;
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FOLDERS = ['rebuild/phone-test', 'rebuild/game', 'rebuild/picture', 'rebuild/shared', 'vendor', 'src'], FILES = ['physics.js', 'control.js', 'assets/icon/favicon.svg', 'assets/icon/apple-touch-icon.png', 'assets/library.json', 'assets/library.bin'];
// What may be sent, and as what. Notes, scripts and anything else lying in those folders are not on the list.
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.bin': 'application/octet-stream', '.tile': 'application/octet-stream', '.gz': 'application/octet-stream' };
const SQUEEZED = new Set(['.html', '.js', '.mjs', '.json', '.svg', '.bin']);
// No empty, hidden or upward parts, and none ending in a dot or a space, which some file systems quietly drop.
const allowed = (name) => !name.split('/').some((part) => !part || part.startsWith('.') || /[. ]$/.test(part))
  && !!TYPES[path.extname(name)] && (FILES.includes(name) || FOLDERS.some((folder) => name.startsWith(folder + '/')));

// The file a request is for, or null if it may not have one.
export function find(root, url) {
  let asked;
  try { asked = decodeURIComponent(url.split(/[?#]/)[0]); } catch { return null; }
  if (!asked.startsWith('/') || /[\\:\0]/.test(asked)) return null;
  const name = asked.slice(1) + (asked.endsWith('/') ? 'index.html' : '');
  if (!allowed(name)) return null;
  try {
    // What is judged in the end is the file's own full name: a link by where it leads, a short name by the long one.
    const file = realpathSync.native(path.join(root, name)), inside = path.relative(realpathSync.native(root), file).split(path.sep).join('/');
    return allowed(inside) && statSync(file).isFile() ? file : null;
  } catch { return null; }
}

const isPrivate = (a) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a);
const VIRTUAL = /vethernet|virtual|vmware|hyper-v|wsl|docker|vpn|tun|tap|tailscale|zerotier|loopback/i;
// The private addresses of this computer, the likeliest home network first.
export function homeAddresses(interfaces) {
  const found = Object.entries(interfaces).flatMap(([adapter, list]) => (list || []).filter((i) => (i.family === 'IPv4' || i.family === 4) && !i.internal && isPrivate(i.address)).map((i) => ({ adapter, address: i.address })));
  const rank = (f) => (VIRTUAL.test(f.adapter) ? 10 : 0) + (f.address.startsWith('192.168.') ? 0 : f.address.startsWith('10.') ? 1 : 2);
  return found.sort((a, b) => rank(a) - rank(b));
}

export function options(args, interfaces) {
  const out = { host: '127.0.0.1', port: PORT, lan: false, others: [] };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port' && /^\d+$/.test(args[i + 1] || '')) out.port = +args[++i];
    else if (args[i] === '--lan') {
      const found = homeAddresses(interfaces), wanted = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : null;
      const chosen = wanted ? found.find((f) => f.address === wanted) : found[0];
      if (!chosen) throw new Error(wanted ? `${wanted} is not a private address of this computer.` : 'This computer has no address on a home network.');
      Object.assign(out, { host: chosen.address, lan: true, others: found.filter((f) => f !== chosen) });
    } else throw new Error(`Unknown argument ${args[i]}. Usage: node tools/phone_serve.mjs [--lan [address]] [--port ${PORT}]`);
  }
  return out;
}

// Serves `root` until `life` runs out. `seen` is told of every answer.
export async function serve({ root = ROOT, host = '127.0.0.1', port = PORT, life = LIFE, seen = () => {} } = {}) {
  const kept = new Map();
  const server = createServer((request, response) => {
    const answer = (status, headers = {}, body = null) => { seen(status, request.method, request.url, body?.length || 0); response.writeHead(status, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers }); response.end(request.method === 'HEAD' ? undefined : body); };
    if (request.method !== 'GET' && request.method !== 'HEAD') return answer(405, { allow: 'GET, HEAD' });
    if (request.url === '/') return answer(302, { location: '/rebuild/phone-test/' });
    const file = find(root, request.url);
    if (!file) return answer(404);
    try {
      const ext = path.extname(file), squeeze = SQUEEZED.has(ext) && /\bgzip\b/.test(request.headers['accept-encoding'] || '');
      const key = `${squeeze} ${statSync(file).mtimeMs} ${file}`;
      let body = kept.get(key);
      if (!body) { body = readFileSync(file); if (squeeze) { body = gzipSync(body); kept.set(key, body); } }
      answer(200, { 'content-type': TYPES[ext], 'content-length': body.length, ...(squeeze ? { 'content-encoding': 'gzip' } : {}) }, body);
    } catch { answer(500); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
  const done = new Promise((resolve) => server.once('close', resolve));
  // A phone keeps its connections open, so they are cut as well or the server would not go.
  const close = () => { clearTimeout(timer); server.close(); server.closeAllConnections(); return done; };
  const timer = setTimeout(close, life);
  const at = server.address();
  return { server, address: at.address, port: at.port, url: `http://${at.address}:${at.port}/`, close, done };
}

const same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
if (process.argv[1] && same(path.resolve(process.argv[1]), fileURLToPath(import.meta.url))) {
  try {
    const chosen = options(process.argv.slice(2), networkInterfaces());
    const running = await serve({ host: chosen.host, port: chosen.port, seen: (status, method, url) => { if (status >= 400) console.log('refused', status, method, url); else if (url === '/rebuild/phone-test/') console.log('the test page was opened'); } });
    const until = new Date(Date.now() + LIFE).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true });
    if (chosen.lan) {
      console.log(`Type this into the phone: ${running.url}`);
      console.log('The phone must be on the same wifi, with Auto-Lock set to Never and Low Power Mode off.');
      console.log('If it cannot open the page, the firewall of this computer is blocking it.');
      for (const other of chosen.others) console.log(`Also here: ${other.address} (${other.adapter}), used by adding it after --lan.`);
    } else console.log(`Open on this computer: ${running.url}\nAdd --lan to open it to the home network.`);
    console.log(`It stops by itself at ${until}.`);
    await running.done;
    console.log('Stopped.');
  } catch (error) { console.error(error.code === 'EADDRINUSE' ? 'That port is in use. Add --port with another number.' : error.message); process.exitCode = 1; }
}
