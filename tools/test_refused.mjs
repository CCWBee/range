// A piece of ground or pavement the server does not have is asked for a few times and then left, and the game goes on without it.
//   node tools/test_refused.mjs [folder of another version]      (chained from test_flight.mjs; the clock and the server are pretended)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..')), at = (p) => pathToFileURL(path.join(root, p)).href, real = { now: performance.now, fetch: globalThis.fetch, warn: console.warn };
const { PerspectiveCamera } = await import(at('vendor/three.module.js')), { Land } = await import(at('rebuild/picture/land.js')), { Paving } = await import(at('rebuild/picture/paving.js'));
globalThis.createImageBitmap ||= async () => ({ width: 512, height: 512, close() {} }); let clock = 1000, asked = {}, status = 503, gone = () => true; performance.now = () => clock; console.warn = () => {};
globalThis.fetch = async (url) => { if (url.endsWith('.json')) return { ok: true, json: async () => JSON.parse(readFileSync(path.join(root, url), 'utf8')) }; assert(gone(url)); asked[url] = (asked[url] || 0) + 1; return { ok: false, status }; };
const turn = () => new Promise((r) => setImmediate(r)), most = () => Math.max(...Object.values(asked)), renderer = { initTexture() {} }, camera = new PerspectiveCamera(60, 1.6, 1, 60000);
// Thirty frames a second for so many seconds, over ground that is never given.
const fly = async (thing, seconds, move) => { for (let k = 0; k < seconds * 30; k++) { clock += 1000 / 30; move(k); camera.updateMatrixWorld(); thing.update(camera, renderer, 1); await turn(); await turn(); } };

const land = new Land({ add() {} }, 'rebuild/picture/land/'); await land.start();
await fly(land, 3, () => camera.position.set(0, 60, 0)); assert(most() <= 3, `asked ${most()} times in three seconds`); assert(!land.settled, 'a file that may still come is waited for');
await fly(land, 27, (k) => camera.position.set(0, 60, -k)); assert(most() <= 5, `asked ${most()} times in half a minute`); assert(land.settled, 'nothing waits for a file that does not come');
const ground = most(); console.log('PASS ground that is not there is left alone', JSON.stringify({ seconds: 30, asked: ground }));

// One piece near the eye is refused at first and then given. Before the game is entered it holds the page up only while it is in sight, and it
// is fetched all the same once the rest is asked for.
{
  const refuse = globalThis.fetch, times = {}; let key = null, given = false; const land = new Land({ add() {} }, 'rebuild/picture/land/'); await land.start(); land.first = true;
  globalThis.fetch = async (url) => {
    const n = url.match(/(\w+)[.]tile$/)?.[1]; if (!n) return refuse(url); times[n] = (times[n] || 0) + 1; if (!given && +n[0] >= 6 && +n.split('_')[2] === 41) key ??= n; // half a kilometre ahead, and behind once the eye has turned
    return n === key && !given ? { ok: false, status: 503 } : { ok: true, arrayBuffer: async () => { const b = readFileSync(path.join(root, url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } };
  };
  const look = async (seconds, way) => { for (let k = 0; k < seconds * 30; k++) { clock += 1000 / 30; camera.position.set(24 + k * .01, 40, -455); camera.rotation.set(-.35, way, 0, 'YXZ'); camera.updateMatrixWorld(); land.update(camera, renderer, 6); do await new Promise((r) => setTimeout(r, 1)); while (land.active); } };
  await look(1.5, 0); assert(key && land.refused.waits(key), 'one was refused'); assert(!land.settled && land.lacking !== 0, 'in sight, it is waited for'); const early = times[key]; assert(early >= 2 && early <= 3, `asked ${early} times`);
  await look(.9, Math.PI); assert(land.refused.waits(key)); assert(land.settled && !land.lacking, 'behind the eye, it holds nothing up');
  given = true; land.first = false; land.lastView = null; await look(5, Math.PI); assert.equal(times[key], early + 1, 'it is asked for once more'); assert(land.tiles.get(key)?.mesh, 'and is there'); await look(1, 0); assert(land.settled && !land.lacking && land.drawn.some((t) => t.key === key), 'and is drawn');
  // One that goes on being refused is given up for the time being, and the late files no longer wait for it.
  given = false; land.tiles.delete(key); land.lastView = null; await look(12, 0); assert(land.settled && !land.lacking); given = true; land.lastView = null; await look(20, 0); assert(land.tiles.get(key)?.mesh, 'and comes in the end');
  globalThis.fetch = refuse; console.log('PASS ground that was refused is fetched later', JSON.stringify({ key, asked: times[key] }));
}

// A server that has moved on to another version has none of the files: a few are asked for, and then next to nothing, wherever the flight goes.
const places = [[0, 60, 0], [6000, 400, -2000], [9000, 500, 2000], [-5000, 300, -6000], [2000, 300, 3000]], total = () => Object.values(asked).reduce((a, b) => a + b, 0), tour = (thing) => fly(thing, 40, (k) => camera.position.set(...places[Math.floor(k / 240)]));
status = 404; asked = {}; const old = new Land({ add() {} }, 'rebuild/picture/land/'); await old.start(); await tour(old); assert(total() <= 24, `asked for ${total()} pieces of ground that is all gone`); assert(old.settled && old.refused.outdated, 'and it is known');
const gone40 = total(); await fly(old, 600, (k) => camera.position.set((k % 9000) - 4500, 300, -3000)); assert(total() - gone40 <= 60, `asked ${total() - gone40} times more in ten minutes`); assert(total() > gone40, 'it goes on being tried now and then');
// What came before is in the browser's own keeping and is asked for all the same, and one lost file alone stops nothing.
const { Refused } = await import(at('rebuild/picture/refused.js')), r = new Refused(() => clock); r.came('kept'); for (let i = 0; i < 6; i++) r.add(`f${i}`, 404); assert(r.waits('new') && r.lost('new') && !r.waits('kept') && r.outdated); const one = new Refused(() => clock); for (let i = 0; i < 9; i++) one.add('a', 404); assert(!one.waits('new') && !one.outdated); const line = new Refused(() => clock); for (let i = 0; i < 9; i++) line.add(`f${i}`); assert(!line.waits('new') && !line.outdated, 'a line that failed says nothing about the version');
console.log('PASS ground of a version that is gone is not gone on asking for', JSON.stringify({ seconds: 40, asked: gone40, tenMinutesMore: total() - gone40 })); status = 503;

asked = {}; const paving = new Paving('rebuild/shared/ground/'); await paving.start(renderer, async () => ({})); const page = paving.pages[paving.pages.length >> 1];
await fly(paving, 30, (k) => camera.position.set(page.x + (k % 2) * 20, 5, page.z)); assert(Object.keys(asked).length > 4); assert(most() <= 6, `asked ${most()} times in half a minute`); assert(paving.settled);
console.log('PASS pavement that is not there is left alone', JSON.stringify({ seconds: 30, asked: most() }));
status = 404; asked = {}; const older = new Paving('rebuild/shared/ground/'); await older.start(renderer, async () => ({})); await fly(older, 40, (k) => { const p = older.pages[(k >> 4) % older.pages.length]; camera.position.set(p.x, 5, p.z); }); assert(total() <= 40, `asked for ${total()} pictures of pavement that is all gone`); assert(older.settled && older.refused.outdated); console.log('PASS nor is its pavement', JSON.stringify({ seconds: 40, asked: total() }));
Object.assign(performance, { now: real.now }); globalThis.fetch = real.fetch; console.warn = real.warn;
