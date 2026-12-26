// A piece of ground or pavement the server does not have is asked for a few times and then left, and the game goes on without it.
//   node tools/test_refused.mjs [folder of another version]      (chained from test_flight.mjs; the clock and the server are pretended)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..')), at = (p) => pathToFileURL(path.join(root, p)).href, real = { now: performance.now, fetch: globalThis.fetch, warn: console.warn };
const { PerspectiveCamera } = await import(at('vendor/three.module.js')), { Land } = await import(at('rebuild/picture/land.js')), { Paving } = await import(at('rebuild/picture/paving.js'));
globalThis.createImageBitmap ||= () => {}; let clock = 1000, asked = {}, gone = () => true; performance.now = () => clock; console.warn = () => {};
globalThis.fetch = async (url) => { if (url.endsWith('.json')) return { ok: true, json: async () => JSON.parse(readFileSync(path.join(root, url), 'utf8')) }; assert(gone(url)); asked[url] = (asked[url] || 0) + 1; return { ok: false, status: 404 }; };
const turn = () => new Promise((r) => setImmediate(r)), most = () => Math.max(...Object.values(asked)), renderer = { initTexture() {} }, camera = new PerspectiveCamera(60, 1.6, 1, 60000);
// Thirty frames a second for so many seconds, over ground that is never given.
const fly = async (thing, seconds, move) => { for (let k = 0; k < seconds * 30; k++) { clock += 1000 / 30; move(k); camera.updateMatrixWorld(); thing.update(camera, renderer, 1); await turn(); await turn(); } };

const land = new Land({ add() {} }, 'rebuild/picture/land/'); await land.start();
await fly(land, 3, () => camera.position.set(0, 60, 0)); assert(most() <= 3, `asked ${most()} times in three seconds`); assert(!land.settled, 'a file that may still come is waited for');
await fly(land, 27, (k) => camera.position.set(0, 60, -k)); assert(most() <= 5, `asked ${most()} times in half a minute`); assert(land.settled, 'nothing waits for a file that does not come');
const ground = most(); console.log('PASS ground that is not there is left alone', JSON.stringify({ seconds: 30, asked: ground }));

asked = {}; const paving = new Paving('rebuild/shared/ground/'); await paving.start(renderer, async () => ({})); const page = paving.pages[paving.pages.length >> 1];
await fly(paving, 30, (k) => camera.position.set(page.x + (k % 2) * 20, 5, page.z)); assert(Object.keys(asked).length > 4); assert(most() <= 6, `asked ${most()} times in half a minute`); assert(paving.settled);
console.log('PASS pavement that is not there is left alone', JSON.stringify({ seconds: 30, asked: most() }));
Object.assign(performance, { now: real.now }); globalThis.fetch = real.fetch; console.warn = real.warn;
