// The rebuilt game's page in a headless browser, for the tools that stage a view of it and photograph what is drawn. The page's own
// loop is stopped: every frame is asked for. Browser jobs only.
//   const p = await openGame({ phone, angle }); await p.run('range.renderOnce(1/60)'); await p.shot('out/a.jpg', 'code'); await p.close();
// With `live` the page is left running for a tool that plays it: `p.send` gives real input, and `rewrite(path, text)` may change a
// script on its way to the page, to show that a check fails on a broken game.
// `size` is the page's size in place of the usual one, `before` a script run ahead of the page's own, `flags` more switches for the browser and
// `dropped` some to leave out; `p.browser` speaks to the browser and not to the page. With `card` it stops at once on any other graphics card.
// `hear` is given everything the browser says.
// `over` is a folder in the tree whose files are served in place of the ones of the same name, so that two versions are compared.
// `site` is a folder tools/release.mjs has written: the game is then opened from it as a server would give it, at the address `at`.
// `first` is done before the page is asked for, and without `wait` the page is handed over while it still loads.
// `address` is a server of the caller's own on this machine, which may have a certificate it made itself, with what is to follow the # in the page's address, if anything; `missing` and `bytes` then stay empty.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { serveRelease } from './release_serve.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
export async function openGame({ phone = false, angle = 'd3d11', query = '', live = false, rewrite = null, over = null, hear = null, size: asked = null, before = null, flags = [], dropped = [], card = null, site = null, at = '/', absent = null, address: given = null, wait = true, first = null } = {}) {
  const size = asked ? { dsf: 1, ...asked } : phone ? { width: 844, height: 390, dsf: live ? 3 : 1.5 } : { width: 1600, height: 900, dsf: 1 }, missing = [], bytes = {}, logs = []; let swapped = 0;
  const server = given ? { address: () => ({}), close() {} } : site ? await serveRelease(path.resolve(root, site), { missing, bytes, absent }) : createServer((q, r) => {
    let p = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); const old = over && path.join(root, over, path.relative(root, p)); if (old && path.extname(old) && existsSync(old)) { p = old; swapped++; } if (!p.startsWith(root) || !existsSync(p) || !path.extname(p)) { if (!q.url.includes('favicon.ico')) missing.push(q.url); r.writeHead(404); r.end(); return; }
    const ext = path.extname(p), zip = /html|js|svg|bin/.test(ext); let body = readFileSync(p); if (rewrite && ext === '.js') body = Buffer.from(rewrite(path.relative(root, p).split(path.sep).join('/'), body.toString('utf8'))); if (zip) body = gzipSync(body); bytes[path.relative(root, p).split(path.sep).join('/')] = body.length;
    r.writeHead(200, { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': 'no-store', ...(zip ? { 'content-encoding': 'gzip' } : {}) }); r.end(body);
  });
  if (!site && !given) await new Promise((r) => server.listen(0, '127.0.0.1', r)); const [home, after] = (given || '').split('#'), page = given ? `${home}${at}?${query.slice(1)}${after ? `#${after}` : ''}` : `http://127.0.0.1:${server.address().port}${site ? `${at}?${query.slice(1)}` : `/rebuild/game/index.html?tier=${phone ? 'phone' : 'desktop'}&touch=${phone ? 1 : 0}${query}`}`;
  const { chromePath } = await import((process.env.JFD_DESIGN_QA ? pathToFileURL(path.resolve(process.env.JFD_DESIGN_QA)).href + '/' : new URL('../../../../design/tools/qa/', import.meta.url).href) + 'cdp.mjs');
  const GL = angle === 'd3d11' ? ['--use-gl=angle', '--use-angle=d3d11'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']; let child, exited, address;
  for (let go = 0; go < 4 && !address; go++) {
    const profile = mkdtempSync(path.join(tmpdir(), 'fight-')); exited = null;
    // A new profile makes Chrome try one logon with an empty password; ten of those lock the Windows account. This skips it.
    writeFileSync(path.join(profile, 'Local State'), JSON.stringify({ password_manager: { os_password_blank: false, os_password_last_changed: '90000000000000000' } }));
    child = spawn(chromePath(), ['--headless=new', '--hide-scrollbars', '--force-color-profile=srgb', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${size.width},${size.height}`, '--no-first-run', '--no-default-browser-check', '--no-proxy-server', '--disable-background-networking', '--disable-sync', '--disable-renderer-backgrounding', '--ignore-gpu-blocklist', '--enable-webgl', '--mute-audio', ...(given ? ['--ignore-certificate-errors'] : []), ...GL, ...flags, 'about:blank'].filter((f) => !dropped.includes(f)), { stdio: 'ignore' });
    child.on('exit', (c) => { exited = c; });
    for (const stop = Date.now() + 90000; Date.now() < stop && !address && exited === null;) { try { const l = readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n'); if (l[1]) address = `ws://127.0.0.1:${l[0].trim()}${l[1].trim()}`; } catch { /* not written yet */ } await sleep(100); }
    if (!address) await sleep(5000);
  }
  if (!address) throw new Error('no browser');
  const ws = new WebSocket(address); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; }); let id = 0, session; const pending = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data); hear?.(m); if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(`${m.error.message}${m.error.data ? `: ${m.error.data}` : ''}`)) : res(m.result); return; }
    if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 1500));
    if (m.method === 'Runtime.exceptionThrown') logs.push('error: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 1500));
    if (live && m.method === 'Log.entryAdded' && m.params.entry.level === 'error') logs.push('error: ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
    // A page that has died answers nothing, and whoever asked would wait for ever.
    if (m.method === 'Inspector.targetCrashed') { logs.push('error: the page died'); for (const { rej } of pending.values()) rej(new Error('the page died')); pending.clear(); }
    if (m.method === 'Page.javascriptDialogOpening') { logs.push('error: the page asked before leaving'); send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); }
  };
  const send = (method, params = {}) => new Promise((res, rej) => { const n = ++id; pending.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params, sessionId: session })); });
  const browser = (method, params = {}) => new Promise((res, rej) => { const n = ++id; pending.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params })); });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }); session = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId; for (const d of ['Page', 'Runtime', 'Inspector']) await send(`${d}.enable`);
  await send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: size.dsf, mobile: phone, ...(live && phone ? { screenOrientation: { type: 'landscapePrimary', angle: 90 } } : {}) });
  if (live) { await send('Log.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true }); if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); }
  if (before) await send('Page.addScriptToEvaluateOnNewDocument', { source: before });
  const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const close = async () => { try { ws.close(); } catch { /* gone */ } spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); await sleep(1500); server.close(); };
  const until = async (expression, seconds) => { for (const stop = Date.now() + seconds * 1000; Date.now() < stop;) { if (await run(expression).catch(() => false)) return true; await sleep(250); } return false; };
  if (card) { const has = await run("(()=>{const g=document.createElement('canvas').getContext('webgl2'),e=g&&g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'no graphics card'})()"); if (!String(has).includes(card)) { await close(); console.log(`NOT TIMED: this is for ${card} and here is ${has}`); process.exit(3); } }
  if (first) await first({ send, run });
  let there = false; for (let k = 0; k < 6 && !there; k++) { await Promise.race([send('Page.navigate', { url: k % 2 ? page.replace('127.0.0.1', 'localhost') : page }), sleep(40000)]); there = await until("!!document.getElementById('start')", 25); }
  if (there && !wait) return { run, until, close, send, browser, target: targetId, size, logs, missing, bytes, root };
  if (!there || !await until("!!window.range&&!document.getElementById('start').disabled", 420)) { const said = logs.slice(0, 6).join('\n'), text = await run('document.body.innerText.slice(0,300)').catch(() => ''); await close(); throw new Error(`the page did not load\n${text}\n${said}`); }
  if (over && !swapped) { await close(); throw new Error('nothing was served from ' + over); }
  if (!live) await run('window.requestAnimationFrame=()=>0;true'); await sleep(1200);
  // The frame just drawn, taken before the browser clears it: `code` must end with a drawn frame.
  const shot = async (file, code) => { const [value, data] = await run(`(()=>{const v=(${code});return [v,range.renderer.domElement.toDataURL('image/jpeg',.92)]})()`); writeFileSync(file, Buffer.from(data.split(',')[1], 'base64')); return value; };
  const gpu = await run('(()=>{const g=range.renderer.getContext(),e=g.getExtension("WEBGL_debug_renderer_info");return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):""})()');
  return { run, until, shot, close, send, browser, target: targetId, size, logs, missing, bytes, gpu, root };
}
