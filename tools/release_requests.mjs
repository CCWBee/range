// What the rebuilt page asks for on one level, found by loading its picture and its fight for real with a graphics card that says yes
// to everything and draws nothing. Every request is answered from the tree and written down; one that names no file is reported.
//   node tools/release_requests.mjs ROOT desktop|phone      (prints one line of JSON; tools/release.mjs calls it)
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(process.argv[2]), phone = process.argv[3] === 'phone', base = pathToFileURL(root + path.sep), asked = new Set(), missing = new Set();
let busy = 0, last = Date.now();
function read(url) {
  const at = new URL(url, base); if (at.protocol !== 'file:') throw new Error(`a request that leaves the site: ${url}`);
  const file = fileURLToPath(at), name = path.relative(root, file).split(path.sep).join('/'); last = Date.now();
  if (name.startsWith('..') || !existsSync(file) || !statSync(file).isFile()) { missing.add(name); return null; }
  asked.add(name); return readFileSync(file);
}
globalThis.fetch = async (url) => { busy++; try { const b = read(url?.url ?? url); await null; return b ? new Response(b) : new Response(null, { status: 404 }); } finally { busy--; } };

// The size of a webp or png, from its first bytes; the page asks only for the size.
function sizeOf(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  if (kind === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 16383) + 1, (v >> 14 & 16383) + 1]; }
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 16383, b.readUInt16LE(28) & 16383];
  return [512, 512];
}
globalThis.createImageBitmap = async (from, ...rest) => {
  const cut = typeof rest[0] === 'number', how = cut ? {} : rest[0] || {}, [w, h] = cut ? [rest[2], rest[3]] : from instanceof Blob ? sizeOf(Buffer.from(await from.arrayBuffer())) : [from.width, from.height];
  return { width: how.resizeWidth || w, height: how.resizeHeight || h, close() {} };
};
globalThis.ImageData = class { constructor(data, width, height) { Object.assign(this, { data, width, height }); } };
class Picture extends EventTarget {
  set src(url) { busy++; this.url = url; queueMicrotask(() => { const b = read(url); busy--; if (b) [this.width, this.height] = [this.naturalWidth, this.naturalHeight] = sizeOf(b); this.dispatchEvent(new Event(b ? 'load' : 'error')); }); }
  get src() { return this.url; }
  decode() { return Promise.resolve(); }
}
globalThis.Image = Picture;

// The card. A name in capitals is a number of its own; anything else is a call.
const codes = new Map(), code = (n) => { if (!codes.has(n)) codes.set(n, 100000 + codes.size); return codes.get(n); };
const extension = new Proxy({}, { get: (t, n) => (typeof n !== 'string' ? undefined : /^[A-Z]/.test(n) ? code(n) : () => ({})) });
const answers = {
  getExtension: () => extension, getSupportedExtensions: () => [], getContextAttributes: () => ({}), isContextLost: () => false, getError: () => 0, getShaderInfoLog: () => '', getProgramInfoLog: () => '',
  getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }), getShaderParameter: () => true, getAttribLocation: () => 0,
  getProgramParameter: (p, n) => (n === code('ACTIVE_UNIFORMS') || n === code('ACTIVE_ATTRIBUTES') ? 0 : true), checkFramebufferStatus: () => code('FRAMEBUFFER_COMPLETE'), clientWaitSync: () => code('CONDITION_SATISFIED'), getSyncParameter: () => code('SIGNALED'), getQueryParameter: () => 0,
  getParameter: (n) => (n === code('VERSION') ? 'WebGL 2.0' : n === code('SHADING_LANGUAGE_VERSION') ? 'WebGL GLSL ES 3.00' : n === code('SCISSOR_BOX') || n === code('VIEWPORT') ? [0, 0, 1600, 900] : 16384),
};
const card = new Proxy({}, { get: (t, n) => (typeof n !== 'string' ? undefined : n in t ? t[n] : answers[n] || (n === 'canvas' ? canvas : /^[A-Z]/.test(n) ? code(n) : () => ({}))), has: () => true });
globalThis.WebGL2RenderingContext = class { static [Symbol.hasInstance](x) { return x === card; } };
const flat = { drawImage() {}, getImageData: (x, y, width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }), putImageData() {}, fillRect() {}, createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) };
const sheet = () => Object.assign(new EventTarget(), { width: 1600, height: 900, clientWidth: 1600, clientHeight: 900, style: {}, getContext: (kind) => (kind === '2d' ? flat : card) }), canvas = sheet();
globalThis.OffscreenCanvas = class { constructor(width, height) { return Object.assign(sheet(), { width, height }); } };
globalThis.document = Object.assign(new EventTarget(), { hidden: true, createElement: (n) => (n === 'img' ? new Picture() : sheet()), createElementNS: (s, n) => (n === 'img' ? new Picture() : sheet()), getElementById: () => null });
globalThis.window = globalThis; globalThis.self = globalThis; globalThis.innerWidth = 1600; globalThis.innerHeight = 900; globalThis.devicePixelRatio = 1; globalThis.location = new URL(`rebuild/game/index.html?tier=${phone ? 'phone' : 'desktop'}`, base);
globalThis.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 0);
console.log = console.info = console.warn = () => {};

const at = (p) => import(new URL(p, base).href), THREE = await at('vendor/three.module.js'), { View } = await at('rebuild/game/view.js');
const view = new View(canvas, { mobile: phone }), camera = new THREE.PerspectiveCamera(60, 16 / 9, 1, 95000); view.resize(1600, 900, 1); camera.position.set(0, 4, 20);
await view.load({ camera, report: async () => {} });
// The ground near the runway, asked for as a frame would, so that what is streamed shows itself too.
const { land, paving } = view.picture, frame = async () => { camera.updateMatrixWorld(); land?.update(camera, view.renderer, 6); paving?.update(camera, view.renderer, 4); await new Promise((r) => setTimeout(r, 15)); };
for (let i = 0; i < 12; i++) { camera.position.z -= 5; await frame(); }
// And what the page leaves until the game can be entered, such as the enemies' paint.
let late = true; view.picture.linger().then(() => { late = false; }); while (late) await frame();
while (busy || Date.now() - last < 700) await new Promise((r) => setTimeout(r, 50));
process.stdout.write(JSON.stringify({ asked: [...asked].sort(), missing: [...missing].sort() }) + '\n', () => process.exit(0));
