// Draws the test scene with and without the shade and takes the measurements the test asserts. Driven through `window.proof`.
import * as THREE from '../../../../vendor/three.module.js';
import { Shade, SHADE_GLSL } from './shade.js';
import { scene, camera, jet, jetAt, round, stands, VIEWS, OPEN } from './proof_scene.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rad = THREE.MathUtils.degToRad;
const query = new URLSearchParams(location.search), canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.setPixelRatio(1);
let W = +query.get('w') || 1280, H = +query.get('h') || 720; renderer.setSize(W, H, false);
let target = null, shown = null;
function build(samples = 4) { target?.dispose(); target = new THREE.WebGLRenderTarget(W, H, { samples, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); target.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); }
camera.aspect = W / H; camera.updateProjectionMatrix(); build();
const shade = new Shade({ level: 'high' }); shade.opening.copy(OPEN);
let uncast = shade.cast(jet.root); stands.wheels = -[...shade.casters][0].baked.extremes.reduce((n, e) => Math.min(n, e.y), 9);
const parts = { ...shade.strength };

const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flat = new THREE.Scene(), still = new THREE.Camera(); sheet.frustumCulled = false; flat.add(sheet);
const copy = (body, uniforms) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms, vertexShader: 'varying vec2 at;void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `varying vec2 at;uniform sampler2D map,shade;uniform highp sampler2D depth;uniform mat4 back,eye;uniform int mode;${SHADE_GLSL}${body}` });
const u = { map: { value: null }, shade: { value: null }, depth: { value: null }, mode: { value: 0 }, back: { value: new THREE.Matrix4() }, eye: { value: new THREE.Matrix4() } };
const finish = copy('void main(){vec3 c=shaded(texture2D(map,at).rgb,shade,at);if(mode==1)c=vec3(texture2D(shade,at).r);else{c*=1.55;c=c*(1.+c*.12)/(1.+c*.6);c=pow(c,vec3(1./2.2));}gl_FragColor=vec4(c,1.);}', u);
const where = copy('void main(){float d=texture2D(depth,at).r;vec4 v=back*vec4(vec3(at,d)*2.-1.,1.);v/=v.w;gl_FragColor=vec4((eye*vec4(v.xyz,1.)).xyz,d>=1.?-1.:-v.z);}', u);

function draw({ on = true, mode = 0, screen = true } = {}) {
  camera.updateMatrixWorld(); renderer.setRenderTarget(target); renderer.render(scene, camera);
  u.map.value = target.texture; u.shade.value = on ? shade.render(renderer, { colour: target.texture, depth: target.depthTexture, camera }) : shade.blank; u.mode.value = mode; shown = u.shade.value;
  sheet.material = finish; if (screen) { renderer.setRenderTarget(null); renderer.render(flat, still); }
}
const reading = (material, type) => { const r = new THREE.WebGLRenderTarget(W, H, { type, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }), out = type === THREE.FloatType ? new Float32Array(W * H * 4) : new Uint8Array(W * H * 4); sheet.material = material; renderer.setRenderTarget(r); renderer.render(flat, still); renderer.readRenderTargetPixels(r, 0, 0, W, H, out); renderer.setRenderTarget(null); r.dispose(); return out; };
function read({ map = true } = {}) { draw({ mode: 1, screen: false }); u.mode.value = 1; const f = reading(finish, THREE.UnsignedByteType); u.depth.value = target.depthTexture; u.back.value.copy(camera.projectionMatrixInverse); u.eye.value.copy(camera.matrixWorld); return { f, p: map ? reading(where, THREE.FloatType) : null }; }
const only = (...names) => { for (const k in parts) shade.strength[k] = !names.length || names.includes(k) ? parts[k] : 0; };
// The factor at a point of the world, between the four pixels round it.
const probe = (f, x, y, z) => { const v = V3(x, y, z).project(camera), a = (v.x * .5 + .5) * W - .5, b = (v.y * .5 + .5) * H - .5, i = Math.floor(a), j = Math.floor(b); if (i < 0 || j < 0 || i > W - 2 || j > H - 2) return null; const g = (m, n) => f[(n * W + m) * 4] / 255, s = a - i, t = b - j; return (g(i, j) * (1 - s) + g(i + 1, j) * s) * (1 - t) + (g(i, j + 1) * (1 - s) + g(i + 1, j + 1) * s) * t; };
// The same for the ground, and nothing where something stands in front of it.
const spot = (f, p, x, z) => { const v = V3(x, 0, z).project(camera), i = (Math.round((v.y * .5 + .5) * H - .5) * W + Math.round((v.x * .5 + .5) * W - .5)) * 4; return Math.hypot(p[i] - x, p[i + 1], p[i + 2] - z) < .25 ? +probe(f, x, 0, z).toFixed(3) : null; };
const rank = (list, k) => { list.sort((a, b) => a - b); return +(list[Math.min(list.length - 1, Math.floor(list.length * k))] ?? NaN).toFixed(4); };
// Metres from the nearest thing standing on the plane, for the ground round the still and the posts.
const THINGS = [[40, 0, 1.2], [41.9, 1.2, .6], [44.2, .2, 1.65], [42.2, -1.3, .4], [43.4, -1.7, .4], [44, 2.1, .4], [46.2, -3, .06], ...Array.from({ length: 14 }, (_, i) => [60 + i * .8, 0, .06])];
const slab = (x, z, a, b, c, d) => Math.hypot(Math.max(a - x, x - b, 0), Math.max(c - z, z - d, 0));
const clear = (x, z) => Math.min(...THINGS.map(([a, b, r]) => Math.hypot(x - a, z - b) - r), slab(x, z, 54, 78, -26.25, -25.75), slab(x, z, 83.6, 98.4, -7.4, 2.4), slab(x, z, -8, 8, -11, 11));

const checks = {
  // Sky and everything past the reach is exactly 1.
  untouched() { const out = {}; for (const v of ['wide', 'still', 'ramp', 'posts']) { VIEWS[v](); const { f, p } = read(); let sky = 0, far = 0, bad = 0; const reach = shade.eye.reach.value.x; for (let i = 0; i < f.length; i += 4) { const z = p[i + 3]; if (z < 0 || z > reach + 1) { if (z < 0) sky++; else far++; if (f[i] !== 255) bad++; } } out[v] = { sky, far, bad }; } return out; },
  // Bare ground at three heights and two slants: nothing should appear on it.
  bare() { const out = []; for (const y of [1.7, 7, 21]) for (const tilt of [-4, -20]) { jetAt(0); camera.position.set(-300, y, 300); camera.rotation.set(rad(tilt), .4, 0, 'YXZ'); camera.fov = 50; camera.updateProjectionMatrix(); const { f, p } = read(); let low = 255, n = 0; for (let i = 0; i < f.length; i += 4) if (p[i + 3] > 0) { n++; low = Math.min(low, f[i]); } out.push({ y, tilt, pixels: n, lowest: +(low / 255).toFixed(4) }); } return out; },
  // Ground darkest at the foot of a thing, and the contact shadow alone on either side of a tyre, seen from beside it.
  contact() {
    const o = V3(OPEN.x, 0, OPEN.z).normalize(), out = {}, beside = () => round(44, .2, 2.1, 6, 90, 35, 40); beside();
    const { f, p } = read(), foot = spot(f, p, 44 - o.x * .3, 2.1 - o.z * .3); only('contact'); const c = read(); out.tyre = foot; out.contactAway = spot(c.f, c.p, 44 - o.x * .5, 2.1 - o.z * .5); out.contactToward = spot(c.f, c.p, 44 + o.x * .5, 2.1 + o.z * .5); only();
    VIEWS.still(); const b = read(); out.box = spot(b.f, b.p, 40.1, .95); return out;
  },
  // The ground going away from the foot of the big box, mean factor at 2, 3, 4, 6 and 8 pixels: it must not be lighter at the foot.
  foot() {
    const out = {}; for (const level of ['high', 'normal', 'phone']) { shade.setLevel(level); for (const v of ['still', 'across']) { VIEWS[v](); only('occlusion', 'contact'); const { f, p } = read(), sum = [0, 0, 0, 0, 0]; let n = 0; const y = (i) => p[i * 4 + 1], bare = (i) => p[i * 4 + 3] > 0 && Math.abs(y(i)) < .004;
      for (let x = 20; x < W - 20; x++) for (let j = 30; j < H - 30; j++) { const i = j * W + x; if (bare(i) || !bare(i - W) || y(i) > .06 || y(i + 3 * W) < .008 || Math.hypot(p[i * 4] - 40, p[i * 4 + 2]) > 1.25 || f[(i - 5 * W) * 4] > 217) continue; let open = true; for (let k = 1; k < 13; k++) if (!bare(i - k * W)) open = false; if (!open) continue; [2, 3, 4, 6, 8].forEach((k, m) => { sum[m] += f[(i - k * W) * 4] / 255; }); n++; }
      out[`${v} ${level}`] = { columns: n, steps: sum.map((s) => +(s / n).toFixed(3)) }; only(); } } shade.setLevel('high'); return out;
  },
  // Ground seen just beside the outline of something far in front of it, and far from anything it could touch: past the
  // reach of the shade and the five pixels, on the ground, that the smoothing may carry it.
  halo() { const out = {}; for (const v of ['posts', 'still', 'across', 'ramp']) { VIEWS[v](); only('occlusion', 'contact'); const { f, p } = read(), list = []; let worst = [1]; for (let y = 6; y < H - 6; y++) for (let x = 6; x < W - 6; x++) { const i = (y * W + x) * 4, z = p[i + 3]; if (z < 0 || p[i + 1] > .03) continue; let front = false; for (const [a, b] of [[6, 0], [-6, 0], [0, 6], [0, -6], [3, 0], [-3, 0], [0, 3], [0, -3]]) { const q = p[((y + b) * W + x + a) * 4 + 3]; if (q > 0 && q < z - 4) front = true; } if (!front) continue; const X = p[i], Z = p[i + 2]; if (clear(X, Z) < 2.6 + 5 * z * z / (camera.position.y * camera.projectionMatrix.elements[5] * H / 2)) continue; list.push(f[i] / 255); if (f[i] / 255 < worst[0]) worst = [+(f[i] / 255).toFixed(3), x, y, +X.toFixed(2), +Z.toFixed(2)]; } out[v] = { pixels: list.length, lowest: rank(list, 0), p1: rank(list, .01), under97: list.filter((n) => n < .97).length, worst }; only(); } return out; },
  // The camera slides and turns by parts of a pixel; the shade on the ground should not notice.
  crawl() {
    const out = {}; for (const level of ['high', 'normal', 'phone']) for (const [v, dx, dz, points] of [['still', 42.5, 0, 3.2], ['posts', 65, .3, 5], ['ramp', 0, 0, 9]]) { shade.setLevel(level);
      VIEWS[v](); const seat = camera.position.clone(), yaw = camera.rotation.y, grid = [], runs = [];
      const { f, p } = read(); for (let i = 0; i < 46; i++) for (let j = 0; j < 46; j++) { const x = dx + (i / 45 * 2 - 1) * points, z = dz + (j / 45 * 2 - 1) * points; const s = V3(x, 0, z).project(camera), a = Math.round((s.x * .5 + .5) * W - .5), b = Math.round((s.y * .5 + .5) * H - .5); if (a < 4 || b < 4 || a > W - 5 || b > H - 5) continue; let seen = true; for (const [m, n] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]) if (Math.abs(p[((b + n) * W + a + m) * 4 + 1]) > .012) seen = false; if (seen) grid.push([x, z]); }
      for (let k = 0; k < 14; k++) { camera.position.set(seat.x + k * .0061, seat.y + k * .0017, seat.z - k * .0083); camera.rotation.y = yaw + k * .00023; camera.updateMatrixWorld(); const { f: q, p: m } = read(); runs.push(grid.map(([x, z]) => { const s = V3(x, 0, z).project(camera), a = Math.floor((s.x * .5 + .5) * W - .5), b = Math.floor((s.y * .5 + .5) * H - .5); for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (Math.abs(m[((b + j) * W + a + i) * 4 + 1]) > .012) return NaN; return probe(q, x, 0, z) ?? NaN; })); }
      const jumps = []; let covered = 0, at = null, top = 0; for (let k = 1; k < 13; k++) for (let g = 0; g < grid.length; g++) { const n = Math.abs(runs[k][g] - (runs[k - 1][g] + runs[k + 1][g]) / 2); if (Number.isNaN(n)) { covered++; continue; } jumps.push(n); if (n > top) { top = n; at = grid[g].map((c) => +c.toFixed(2)); } } out[`${v} ${level}`] = { covered, at, points: grid.length, mean: +(jumps.reduce((a, b) => a + b, 0) / jumps.length).toFixed(5), p99: rank(jumps, .99), worst: rank(jumps, 1) };
    } shade.setLevel('high'); return out;
  },
  // The same for the strip of ground at the foot of the long wall from 10 to 30 m, where that strip is only a pixel or two wide.
  strip() {
    const out = {}; for (const far of [10, 14, 18, 24, 30]) {
      jetAt(0); round(66, .5, -25, far, -20, 14, 50); const seat = camera.position.clone(), yaw = camera.rotation.y, runs = [], jumps = []; camera.updateMatrixWorld();
      for (let k = 0; k < 16; k++) { camera.position.set(seat.x + k * .012, seat.y + k * .004, seat.z - k * .016); camera.rotation.y = yaw + k * .0004; camera.updateMatrixWorld(); const { f } = read({ map: false }), row = []; for (let i = 0; i < 240; i++) for (const z of [-25.6, -25.4, -25.1]) row.push(probe(f, 55 + i / 11, 0, z) ?? NaN); runs.push(row); }
      for (let k = 1; k < 15; k++) for (let g = 0; g < runs[0].length; g++) { const n = Math.abs(runs[k][g] - (runs[k - 1][g] + runs[k + 1][g]) / 2); if (!Number.isNaN(n)) jumps.push(n); }
      out[far + ' m'] = { points: jumps.length, mean: +(jumps.reduce((a, b) => a + b, 0) / jumps.length).toFixed(4), p99: rank(jumps, .99), worst: rank(jumps, 1) };
    } return out;
  },
  // Blades change from frame to frame by themselves; this is how much more they do so with the shade, in levels of 255.
  blades() {
    VIEWS.grass(); const seat = camera.position.clone(), out = {};
    for (const on of [false, true]) { let was = null, sum = 0, n = 0; for (let k = 0; k < 6; k++) { camera.position.set(seat.x + k * .004, seat.y + k * .001, seat.z - k * .004); draw({ on, screen: false }); const f = reading(finish, THREE.UnsignedByteType); if (was) for (let y = Math.floor(H * .38); y < H * .57; y++) for (let x = Math.floor(W * .3); x < W * .7; x++) { sum += Math.abs(f[(y * W + x) * 4 + 1] - was[(y * W + x) * 4 + 1]); n++; } was = f; } out[on ? 'on' : 'off'] = +(sum / n).toFixed(2); }
    return out;
  },
  // Steps between neighbouring pixels across the broad shadow, and how many levels it passes through.
  banding() { const out = {}; for (const v of ['ramp', 'landing']) { VIEWS[v](); only('aircraft'); const { f, p } = read(), steps = [], levels = new Set(); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 3; x++) { const i = (y * W + x) * 4; if (p[i + 1] > .02 || p[i + 5] > .02 || p[i + 3] < 0 || p[i + 7] < 0 || f[i] === 255 || Math.hypot(p[i], p[i + 2]) < 8) continue; steps.push(Math.abs(f[i] - f[i + 4])); levels.add(f[i]); } out[v] = { pixels: steps.length, levels: levels.size, range: Math.max(...levels) - Math.min(...levels) + 1, p999: rank(steps, .999) }; only(); } return out; },
  // The same ground under the aircraft from three sides, and the shadow at four heights.
  aircraft() {
    only('aircraft'); const out = { turn: [], heights: [] }, o = V3(OPEN.x, 0, OPEN.z).normalize(), spots = [[7.5, 2], [-7.5, 2], [0, -9.5], [0, 9]], seen = [];
    for (const a of [-30, 60, 150, 240]) { jetAt(0); round(0, 0, 0, 40, a, 40, 40); const { f, p } = read(); seen.push(spots.map(([x, z]) => spot(f, p, x, z))); }
    out.turn = spots.map((_, i) => { const n = seen.map((s) => s[i]).filter((v) => v !== null); return { seen: n.length, spread: +(Math.max(...n) - Math.min(...n)).toFixed(4) }; });
    for (const h of [0, 3, 8, 18, 27]) { jetAt(h); round(0, 0, 0, 30, 90, 20, 60); const { f, p } = read(); let low = 1; for (let i = 0; i < f.length; i += 4) if (p[i + 3] > 0 && Math.abs(p[i + 1]) < .03) low = Math.min(low, f[i] / 255);
      out.heights.push({ h, darkest: +low.toFixed(3) }); }
    out.lean = [3, 8].map((h) => { jetAt(h); round(0, 0, 0, 60, 90, 75, 50); const { f, p } = read(), r = 11; return { h, away: spot(f, p, -o.x * r, -o.z * r), toward: spot(f, p, o.x * r, o.z * r) }; });
    // The aircraft's own skin takes none of it.
    jetAt(0); let skin = 0, touched = 0; for (const v of ['ramp', 'side', 'nose']) { VIEWS[v](); const { f, p } = read(); for (let i = 0; i < f.length; i += 4) if (p[i + 3] > 0 && p[i + 1] > .3 && Math.hypot(p[i], p[i + 2]) < 9) { skin++; if (f[i] < 250) touched++; } } out.skin = { skin, touched }; only(); return out;
  },
  // Light that is not the sky's is spared: the bulb wholly, and ground or tyre that a lamp lights by just the lamp's share.
  lamp() {
    const out = { bulb: 0, lowest: 1, lit: 0, worst: 0, mean: 0, spared: 1 }, raw = copy('void main(){gl_FragColor=texture2D(map,at);}', u); for (const v of ['still', 'away']) {
      VIEWS[v](); const { f, p } = read(), light = reading(raw, THREE.FloatType); u.shade.value = shade.render(renderer, { depth: target.depthTexture, camera }); const all = reading(finish, THREE.UnsignedByteType);
      for (let i = 0; i < f.length; i += 4) { if (p[i + 3] < 0) continue; const a = light[i + 3], dark = 1 - all[i] / 255; if (a < .04) { out.bulb++; out.lowest = Math.min(out.lowest, f[i] / 255); } else if (a < .7 && dark > .08) { const off = Math.abs(1 - f[i] / 255 - dark * a); out.lit++; out.mean += off; out.worst = Math.max(out.worst, off); out.spared = Math.min(out.spared, a); } }
    } out.mean /= out.lit; for (const k in out) out[k] = +out[k].toFixed(4); return out;
  },
  // Other sizes and levels, off, a scene without samples, and the state of the renderer afterwards.
  housekeeping() {
    const out = {}, resize = (w, h) => { W = w; H = h; renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); build(); }, w = W, h = H, foot = () => { const f = read({ map: false }).f; return +probe(f, 40.1, 0, .95).toFixed(3); };
    for (const [a, b] of [[641, 361], [1600, 900], [w, h]]) { resize(a, b); VIEWS.still(); out[a + 'x' + b] = [foot(), shown.image.width, shown.image.height]; }
    for (const l of ['normal', 'phone', 'high']) { shade.setLevel(l); VIEWS.still(); out[l] = foot(); }
    shade.setLevel('off'); draw(); out.off = shown === shade.blank; shade.setLevel('high'); only('aircraft'); VIEWS.ramp(); draw(); out.castAlone = shown !== shade.blank; for (const k in parts) shade.strength[k] = 0; draw(); out.zero = shown === shade.blank; only();
    build(0); VIEWS.still(); out.plain = foot(); build();
    renderer.setRenderTarget(target); renderer.autoClear = false; const c = new THREE.Color(.2, .3, .4); renderer.setClearColor(c, .5); shade.render(renderer, { depth: target.depthTexture, camera }); const back = renderer.getClearColor(new THREE.Color()); out.kept = renderer.getRenderTarget() === target && renderer.autoClear === false && Math.abs(back.g - .3) < 1e-5 && renderer.getClearAlpha() === .5; renderer.autoClear = true; renderer.setClearColor(0, 1);
    uncast(); VIEWS.landing(); only('aircraft'); draw(); out.uncast = shown === shade.blank; only(); uncast = shade.cast(jet.root); jet.root.visible = false; only('aircraft'); draw(); out.hidden = shown === shade.blank; jet.root.visible = true; only(); return out;
  },
};
window.proof = {
  views: Object.keys(VIEWS), checks: Object.keys(checks), shade, renderer, only, run: (name) => checks[name](),
  grab(view, { on = true, mode = 0, level = 'high', part } = {}) { shade.setLevel(level); VIEWS[view](); only(...(part ? [part] : [])); draw({ on, mode }); only(); const url = canvas.toDataURL('image/png'); shade.setLevel('high'); return url; },
  // Milliseconds for the shade alone: many to a wait, so that the wait itself does not count.
  async time(level, view, { rounds = 12, many = 20 } = {}) {
    shade.setLevel(level); VIEWS[view](); draw(); const gl = renderer.getContext(), pixel = new Uint8Array(4), wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel), list = [];
    const go = (n) => { const t = performance.now(); for (let i = 0; i < n; i++) shade.render(renderer, { colour: target.texture, depth: target.depthTexture, camera }); renderer.setRenderTarget(null); wait(); return performance.now() - t; };
    go(many); for (let i = 0; i < rounds; i++) { list.push((go(many) - go(2)) / (many - 2)); await new Promise((r) => setTimeout(r, 4)); } shade.setLevel('high'); return { level, view, size: [W, H], median: rank(list, .5), p95: rank(list, .95) };
  },
};
draw(); window.proof.ready = true;
