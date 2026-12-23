// The page itself, run in node on a stand-in for the browser: every drawing call goes down a pipe to
// picture_look.py, which makes it on the real graphics card. Started by that script, never by hand.
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const job = JSON.parse(process.argv[2]), OUT = 4e6;
let parts = [], held = 0;
const send = (name, args, blob) => {
  const head = Buffer.from(JSON.stringify([name, ...args])), size = Buffer.alloc(8); size.writeUInt32LE(head.length, 0); size.writeUInt32LE(blob ? blob.byteLength : 0, 4);
  parts.push(size, head); held += 8 + head.length; if (blob) { parts.push(Buffer.from(Buffer.from(blob.buffer || blob, blob.byteOffset || 0, blob.byteLength))); held += blob.byteLength; }
  if (held > OUT) flush();
};
const all = (fd, b) => { for (let o = 0; o < b.length;) { try { o += fs.writeSync(fd, b, o, b.length - o); } catch (e) { if (e.code !== 'EAGAIN') throw e; } } };
const flush = () => { if (held) { all(1, Buffer.concat(parts)); parts = []; held = 0; } };
const take = (n) => { const b = Buffer.alloc(n); for (let o = 0; o < n;) { let k = 0; try { k = fs.readSync(0, b, o, n - o, null); } catch (e) { if (e.code !== 'EAGAIN') throw e; continue; } if (!k) process.exit(3); o += k; } return b; };
const ask = (name, args = [], blob) => { send(name, args, blob); flush(); const n = take(8), text = JSON.parse(take(n.readUInt32LE(0)).toString()), raw = n.readUInt32LE(4); return raw ? take(raw) : text; };
console.log = console.info = console.warn = console.error = (...a) => fs.writeSync(2, a.map((x) => x?.stack || (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(' ') + '\n');

// ---- the context -----------------------------------------------------------------------------------
const K = { DEPTH_BUFFER_BIT: 256, STENCIL_BUFFER_BIT: 1024, COLOR_BUFFER_BIT: 16384, POINTS: 0, LINES: 1, LINE_LOOP: 2, LINE_STRIP: 3, TRIANGLES: 4, ZERO: 0, ONE: 1, SRC_COLOR: 768, ONE_MINUS_SRC_COLOR: 769, SRC_ALPHA: 770, ONE_MINUS_SRC_ALPHA: 771, DST_ALPHA: 772, ONE_MINUS_DST_ALPHA: 773, DST_COLOR: 774, ONE_MINUS_DST_COLOR: 775, SRC_ALPHA_SATURATE: 776,
  CONSTANT_COLOR: 32769, ONE_MINUS_CONSTANT_COLOR: 32770, CONSTANT_ALPHA: 32771, ONE_MINUS_CONSTANT_ALPHA: 32772, FUNC_ADD: 32774, MIN: 32775, MAX: 32776, FUNC_SUBTRACT: 32778, FUNC_REVERSE_SUBTRACT: 32779, ARRAY_BUFFER: 34962, ELEMENT_ARRAY_BUFFER: 34963, UNIFORM_BUFFER: 35345, PIXEL_PACK_BUFFER: 35051, PIXEL_UNPACK_BUFFER: 35052, STREAM_DRAW: 35040, STREAM_READ: 35041, STATIC_DRAW: 35044, DYNAMIC_DRAW: 35048, DYNAMIC_COPY: 35050,
  CULL_FACE: 2884, BLEND: 3042, STENCIL_TEST: 2960, DEPTH_TEST: 2929, SCISSOR_TEST: 3089, POLYGON_OFFSET_FILL: 32823, SAMPLE_ALPHA_TO_COVERAGE: 32926, FRONT: 1028, BACK: 1029, FRONT_AND_BACK: 1032, CW: 2304, CCW: 2305, NEVER: 512, LESS: 513, EQUAL: 514, LEQUAL: 515, GREATER: 516, NOTEQUAL: 517, GEQUAL: 518, ALWAYS: 519, KEEP: 7680,
  BYTE: 5120, UNSIGNED_BYTE: 5121, SHORT: 5122, UNSIGNED_SHORT: 5123, INT: 5124, UNSIGNED_INT: 5125, FLOAT: 5126, HALF_FLOAT: 5131, UNSIGNED_SHORT_4_4_4_4: 32819, UNSIGNED_SHORT_5_5_5_1: 32820, UNSIGNED_INT_24_8: 34042, DEPTH_COMPONENT: 6402, DEPTH_STENCIL: 34041, RED: 6403, ALPHA: 6406, RGB: 6407, RGBA: 6408, LUMINANCE: 6409, LUMINANCE_ALPHA: 6410, RG: 33319, RG_INTEGER: 33320, RED_INTEGER: 36244, RGBA_INTEGER: 36249,
  R11F_G11F_B10F: 35898, UNSIGNED_INT_10F_11F_11F_REV: 35899, FRAMEBUFFER_COMPLETE: 36053, TEXTURE_MIN_LOD: 33082, TEXTURE_MAX_LOD: 33083, R8: 33321, RG8: 33323, R16F: 33325, R32F: 33326, RG16F: 33327, RG32F: 33328, R8I: 33329, R8UI: 33330, R16I: 33331, R16UI: 33332, R32I: 33333, R32UI: 33334, RG8UI: 33336, RG16UI: 33338, RG32UI: 33340, RGBA4: 32854, RGB5_A1: 32855, RGBA8: 32856, RGBA32F: 34836, RGBA16F: 34842, SRGB8_ALPHA8: 35907, RGBA32UI: 36208, RGBA16UI: 36214, DEPTH_COMPONENT16: 33189, DEPTH_COMPONENT24: 33190, DEPTH_COMPONENT32F: 36012, DEPTH24_STENCIL8: 35056,
  FRAGMENT_SHADER: 35632, VERTEX_SHADER: 35633, COMPILE_STATUS: 35713, LINK_STATUS: 35714, VALIDATE_STATUS: 35715, ACTIVE_UNIFORMS: 35718, ACTIVE_ATTRIBUTES: 35721, NEAREST: 9728, LINEAR: 9729, NEAREST_MIPMAP_NEAREST: 9984, LINEAR_MIPMAP_NEAREST: 9985, NEAREST_MIPMAP_LINEAR: 9986, LINEAR_MIPMAP_LINEAR: 9987, TEXTURE_MAG_FILTER: 10240, TEXTURE_MIN_FILTER: 10241, TEXTURE_WRAP_S: 10242, TEXTURE_WRAP_T: 10243, TEXTURE_WRAP_R: 32882, TEXTURE_BASE_LEVEL: 33084, TEXTURE_MAX_LEVEL: 33085,
  TEXTURE_2D: 3553, TEXTURE_3D: 32879, TEXTURE_2D_ARRAY: 35866, TEXTURE_CUBE_MAP: 34067, TEXTURE_CUBE_MAP_POSITIVE_X: 34069, TEXTURE_CUBE_MAP_NEGATIVE_Z: 34074, TEXTURE0: 33984, TEXTURE1: 33985, REPEAT: 10497, CLAMP_TO_EDGE: 33071, MIRRORED_REPEAT: 33648, TEXTURE_COMPARE_MODE: 34892, TEXTURE_COMPARE_FUNC: 34893, COMPARE_REF_TO_TEXTURE: 34894, FLOAT_MAT2: 35674, FLOAT_MAT3: 35675, FLOAT_MAT4: 35676, SAMPLER_2D_SHADOW: 35682,
  FRAMEBUFFER: 36160, READ_FRAMEBUFFER: 36008, DRAW_FRAMEBUFFER: 36009, RENDERBUFFER: 36161, COLOR_ATTACHMENT0: 36064, COLOR_ATTACHMENT1: 36065, MAX_DRAW_BUFFERS: 34852, MAX_COLOR_ATTACHMENTS: 36063, DEPTH_ATTACHMENT: 36096, DEPTH_STENCIL_ATTACHMENT: 33306, NONE: 0, COLOR: 6144, DEPTH: 6145, NO_ERROR: 0, HIGH_FLOAT: 36338, MEDIUM_FLOAT: 36337, UNPACK_ALIGNMENT: 3317, PACK_ALIGNMENT: 3333, UNPACK_ROW_LENGTH: 3314, UNPACK_SKIP_ROWS: 3315, UNPACK_SKIP_PIXELS: 3316, UNPACK_SKIP_IMAGES: 32877, UNPACK_IMAGE_HEIGHT: 32878, UNPACK_FLIP_Y_WEBGL: 37440, UNPACK_PREMULTIPLY_ALPHA_WEBGL: 37441, UNPACK_COLORSPACE_CONVERSION_WEBGL: 37443, BROWSER_DEFAULT_WEBGL: 37444,
  VERSION: 7938, SCISSOR_BOX: 3088, VIEWPORT: 2978, MAX_TEXTURE_SIZE: 3379, MAX_CUBE_MAP_TEXTURE_SIZE: 34076, MAX_TEXTURE_IMAGE_UNITS: 34930, MAX_COMBINED_TEXTURE_IMAGE_UNITS: 35661, MAX_VERTEX_TEXTURE_IMAGE_UNITS: 35660, MAX_VERTEX_ATTRIBS: 34921, MAX_VERTEX_UNIFORM_VECTORS: 36347, MAX_FRAGMENT_UNIFORM_VECTORS: 36349, MAX_VARYING_VECTORS: 36348, MAX_SAMPLES: 36183, MAX_UNIFORM_BUFFER_BINDINGS: 35375, IMPLEMENTATION_COLOR_READ_TYPE: 35738, IMPLEMENTATION_COLOR_READ_FORMAT: 35739, SYNC_GPU_COMMANDS_COMPLETE: 37143, TIMEOUT_EXPIRED: 37147, ALREADY_SIGNALED: 37146 };
const missing = new Set(), PARAMS = { [K.VERSION]: 'WebGL 2.0', [K.MAX_TEXTURE_SIZE]: 16384, [K.MAX_CUBE_MAP_TEXTURE_SIZE]: 16384, [K.MAX_TEXTURE_IMAGE_UNITS]: 16, [K.MAX_COMBINED_TEXTURE_IMAGE_UNITS]: 32, [K.MAX_VERTEX_TEXTURE_IMAGE_UNITS]: 16, [K.MAX_VERTEX_ATTRIBS]: 16, [K.MAX_VERTEX_UNIFORM_VECTORS]: 1024, [K.MAX_FRAGMENT_UNIFORM_VECTORS]: 1024, [K.MAX_VARYING_VECTORS]: 30, [K.MAX_SAMPLES]: 4, 34852: 8, 36063: 8, [K.MAX_UNIFORM_BUFFER_BINDINGS]: 24, 34047: 16, 34046: 16 };
let count = 1; const canvas = { width: 1, height: 1, style: {}, clientWidth: 1, clientHeight: 1, toDataURL: () => '', addEventListener() {}, removeEventListener() {}, setAttribute() {}, setPointerCapture() {} };
globalThis.WebGL2RenderingContext = class WebGL2RenderingContext {};
const base = {
  constructor: WebGL2RenderingContext,
  canvas, drawingBufferColorSpace: 'srgb', getContextAttributes: () => ({ antialias: true }), isContextLost: () => false, getError: () => 0, makeXRCompatible() {}, invalidateFramebuffer() {},
  getExtension(n) { if ((/float|filter_anisotropic|bptc/.test(n) || (job.query || '').includes('blocks=dxt') && /s3tc$/.test(n) || !(job.query || '').includes('blocks=dxt') && /texture_etc$/.test(n)) && !/WEBGL_color/.test(n)) return { TEXTURE_MAX_ANISOTROPY_EXT: 34046, MAX_TEXTURE_MAX_ANISOTROPY_EXT: 34047, COMPRESSED_RGBA_S3TC_DXT5_EXT: 0x83F3, COMPRESSED_RGB_S3TC_DXT1_EXT: 0x83F0, COMPRESSED_RGBA8_ETC2_EAC: 0x9278, COMPRESSED_RGB8_ETC2: 0x9274 }; return null; },
  getParameter: (p) => p === K.SCISSOR_BOX || p === K.VIEWPORT ? new Int32Array([0, 0, canvas.width, canvas.height]) : PARAMS[p] ?? null, getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }), checkFramebufferStatus: () => 36053,
  getSupportedExtensions: () => [], getShaderSource: (s) => s.text, shaderSource(s, text) { s.text = text; send('shaderSource', [s.id], Buffer.from(text)); },
  getProgramParameter: (p, k) => ask('getProgramParameter', [p.id, k]), getShaderParameter: (p, k) => ask('getShaderParameter', [p.id, k]), getShaderInfoLog: (p) => ask('getShaderInfoLog', [p.id]), getProgramInfoLog: (p) => ask('getProgramInfoLog', [p.id]),
  getActiveUniform: (p, i) => { const [name, size, type] = ask('getActiveUniform', [p.id, i]); return { name, size, type }; }, getActiveAttrib: (p, i) => { const [name, size, type] = ask('getActiveAttrib', [p.id, i]); return { name, size, type }; },
  getUniformLocation: (p, n) => { const at = ask('getUniformLocation', [p.id, n]); return at < 0 ? null : { at }; }, getAttribLocation: (p, n) => ask('getAttribLocation', [p.id, n]),
  bufferData(t, d, u) { if (typeof d === 'number') send('bufferData', [t, d, u]); else send('bufferData', [t, d.byteLength, u], d); },
  bufferSubData(t, o, d, from = 0, n) { const k = d.BYTES_PER_ELEMENT || 1; send('bufferSubData', [t, o], n ? new Uint8Array(d.buffer, d.byteOffset + from * k, n * k) : d); },
  readPixels(x, y, w, h, f, t, d) { if (typeof d === 'number') return send('readPixelsInto', [x, y, w, h, f, t, d]); const b = ask('readPixels', [x, y, w, h, f, t]); if (d && typeof d === 'object') new Uint8Array(d.buffer, d.byteOffset, Math.min(b.length, d.byteLength)).set(b.subarray(0, d.byteLength)); }, finish() { ask('finish'); },
  fenceSync: () => ({}), clientWaitSync: () => K.ALREADY_SIGNALED, deleteSync() {}, drawBuffers(list) { send('drawBuffers', [list.length], new Uint32Array(list.map((v) => (v === 1029 ? K.COLOR_ATTACHMENT0 : v)))); },
};
for (const n of ['texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D', 'compressedTexImage2D', 'compressedTexSubImage2D', 'compressedTexImage3D', 'compressedTexSubImage3D']) base[n] = (...a) => {
  let last = a.pop(), from; if (typeof last === 'number' && a.some((v) => ArrayBuffer.isView(v))) { from = last; last = a.pop(); }
  if (last?.id && last.width) return send(n, [...a, { image: last.id }]);
  if (typeof last === 'number') return send(n, [...a, last]);
  if (ArrayBuffer.isView(last) && from) last = last.subarray(from);
  send(n, a, last || undefined);
};
for (const n of ['Buffer', 'Framebuffer', 'Program', 'Renderbuffer', 'Shader', 'Texture', 'VertexArray']) { base['create' + n] = (k) => { const o = { id: count++ }; send('create' + n, k === undefined ? [o.id] : [o.id, k]); return o; }; base['delete' + n] = (o) => { if (o) send('delete' + n, [o.id]); }; }
const gl = new Proxy(base, { get(o, n) {
  if (n in o) return o[n]; if (typeof n !== 'string') return undefined;
  if (/^[A-Z][A-Z0-9_]+$/.test(n)) { if (n in K) return K[n]; if (!missing.has(n)) { missing.add(n); console.log('no constant ' + n); } return undefined; }
  return o[n] = (...a) => { let blob; if (/^uniform|^clearBuffer/.test(n) && a[0] === null) return; const b = a.map((v) => v === null || v === undefined ? 0 : v.at !== undefined && typeof v.at === 'number' ? v.at : v.id !== undefined ? v.id : ArrayBuffer.isView(v) || Array.isArray(v) ? (blob = ArrayBuffer.isView(v) ? v : /ui?v$/.test(n) ? new Uint32Array(v) : /iv$/.test(n) ? new Int32Array(v) : new Float32Array(v), null) : v); send(n, b, blob); };
}, has: (o, n) => n in o || n in K });
canvas.getContext = (k) => k === 'webgl2' ? gl : null; canvas.getRootNode = () => ({});

// ---- the page --------------------------------------------------------------------------------------
const element = () => ({ style: {}, hidden: false, textContent: '', clientHeight: 400, addEventListener() {}, setAttribute() {}, setPointerCapture() {}, getBoundingClientRect: () => ({ bottom: 0, height: 1 }), firstElementChild: { style: {} } });
const things = { view: canvas }, local = (u) => { const s = String(u); return s.startsWith('file:') ? fileURLToPath(s.split('?')[0]) : s; };
class Picture { constructor(id, width, height) { Object.assign(this, { id, width, height }); } close() { send('dropImage', [this.id]); } }
const decode = (bytes, o = {}) => { const id = count++, [w, h] = ask('image', [id, o.resizeWidth || 0, o.resizeHeight || 0], bytes); return new Picture(id, w, h); };
globalThis.createImageBitmap = async (s, ...rest) => { const o = rest.at(-1) && typeof rest.at(-1) === 'object' ? rest.at(-1) : {}; if (s.arrayBuffer) return decode(new Uint8Array(await s.arrayBuffer()), o); const id = count++, crop = rest.length > 3 ? rest.slice(0, 4) : null, [w, h] = ask('copyImage', [id, s.id, o.resizeWidth || 0, o.resizeHeight || 0, crop]); return new Picture(id, w, h); };
class HTMLImageElement { listeners = {}; addEventListener(k, f) { this.listeners[k] = f; } removeEventListener() {} set src(u) { setTimeout(() => { try { const p = decode(fs.readFileSync(local(u))); Object.assign(this, { id: p.id, width: p.width, height: p.height, complete: true }); this.listeners.load?.call(this); } catch (e) { console.error(e); this.listeners.error?.call(this, e); } }, 0); } }
const drawing = () => { const c = { width: 1, height: 1, style: {}, getContext: () => ({ drawImage(im) { c.im = im; }, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(ask('pixels', [c.im.id, x, y, w, h])) }) }) }; return c; };
const loop = []; Object.assign(globalThis, {
  window: globalThis, self: globalThis, innerWidth: job.width, innerHeight: job.height, devicePixelRatio: 1, HTMLImageElement, matchMedia: () => ({ matches: false }), addEventListener() {}, removeEventListener() {}, requestAnimationFrame: (f) => { loop[0] = f; return 1; }, cancelAnimationFrame() {},
  location: new URL(`http://look/index.html?tier=${job.tier}${job.query || ''}`), document: { hidden: false, pointerLockElement: null, addEventListener() {}, getElementById: (n) => things[n] ||= element(), createElement: drawing, createElementNS: (_, n) => n === 'img' ? new HTMLImageElement() : drawing() },
  fetch: async (u) => { try { return new Response(fs.readFileSync(local(u))); } catch (e) { return new Response('', { status: 404 }); } },
});
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'look' }, configurable: true });
send('size', [job.width, job.height]);
try {
  const from = Date.now(); await import(pathToFileURL(job.page).href); console.log('ready', Date.now() - from, 'ms');
  for (const step of job.steps) {
    const t = Date.now(); const said = step.run ? await (0, eval)(`(async()=>{${step.run}})()`) : null; if (step.save) { if (!slice.kept) slice.draw(); slice.kept = false; ask('save', [step.save]); }
    if (said !== undefined && said !== null) console.log(step.name || '', JSON.stringify(said).slice(0, 1800), Date.now() - t, 'ms');
  }
} catch (e) { console.error(e); process.exitCode = 1; }
ask('quit'); process.exit();
