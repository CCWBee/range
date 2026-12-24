// The page: loads the baked parts, flies the aircraft, frames it, and streams the rest of the island in.
// `window.slice.pose(name)` stages one of the fixed views; `window.slice.fly(seconds)` times a fixed path.
import * as THREE from '../../vendor/three.module.js';
import { Flight, groundHeight } from '../../physics.js';
import { Instructor } from '../../control.js';
import { shared, sets, SEA } from './glsl.js';
import { GLSL as LIGHT, loadLight } from '../shared/finish/light/light.js';
import { Materials } from '../shared/finish/materials/materials.js';
import { Shade } from '../shared/finish/shade/shade.js';
import { Frame } from '../shared/finish/frame/frame.js';
import { Land } from './land.js';
import { buildSky, buildSea } from './sea.js';
import { POSES, stage, frame, wetWork } from './stage.js';
import { Jet, loadJet } from './jet.js';
import { loadKit, buildPlants, buildAirfield, buildRocks, buildWalls } from './models.js';
import { buildPavement, buildGrass } from './ground.js';
import { loadTown, loadTraffic, lightMap, buildHouses, buildLandmarks, buildHarbour } from './town.js';
import { buildFieldLamps, buildTownLamps, buildStreaks, buildCars, buildBoats, buildMasts } from './lights.js';
import { Squeeze } from './squeeze.js';
import { Paving } from './paving.js';
import { Frame as PlainFrame } from './frame.js';
import { Clouds, loadVolume, buildSpray } from './clouds.js';
import { loadBlasts } from './blast.js';
import { MOUNTS } from './mounts.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, rad = THREE.MathUtils.degToRad;
const $ = (id) => document.getElementById(id), canvas = $('view'), say = (text) => { $('say').textContent = text; $('say').hidden = !text; };
const query = new URLSearchParams(location.search);
const phone = query.get('tier') === 'phone' || (!query.get('tier') && matchMedia('(pointer: coarse)').matches);
const TIER = phone
  ? { level: 'phone', sets: 512, ratio: 1.5, most: 1024, land: { deepest: 6, keep: 48, coarse: true, detail: .62, round: 220 }, waves: 13, plants: { share: .45, reach: [2600, 900] }, cloud: { part: .4, steps: 44, near: 40, growth: .05, soft: .16 }, grass: 0, chimneys: false, paving: { near: 0, mid: 6, half: true }, town: { step: 8 }, cars: 1500 }
  : { level: 'normal', sets: 512, ratio: 1.5, land: { deepest: 7, keep: 190, detail: 1 }, waves: 24, plants: { share: 1, reach: [5200, 1900] }, cloud: { part: .48, steps: 112 }, grass: 48000, chimneys: true, paving: { near: 5, mid: 12 }, town: { step: 4 }, cars: 3000 };

const context = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
if (!context) {
  say('This flight needs WebGL 2, which this browser has switched off or does not have. Turn on hardware acceleration in the browser settings, or open the page in a current version of Chrome, Edge, Firefox or Safari.');
  throw Object.assign(new Error('WebGL 2 is not available'), { said: true });
}
const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: false });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.sortObjects = true;
const scene = new THREE.Scene(), aloft = new THREE.Scene(), points = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 16 / 9, 1.2, 95000);
scene.matrixWorldAutoUpdate = true;

function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, TIER.ratio)); renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.getDrawingBufferSize(shared.resolution.value);
}
addEventListener('resize', resize); resize();

// ---- loading ---------------------------------------------------------------------------------------
const data = new URL('./data/', import.meta.url).href, textures = [];
async function picture(url, { repeat = false, mip = true, flip = false, most = 8192, two = false } = {}) {
  let image = await new THREE.ImageLoader().loadAsync(url);
  // A phone holds the larger maps at half their width.
  if (image.width > most) image = await createImageBitmap(image, { resizeWidth: most, resizeHeight: Math.round(image.height * most / image.width), resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new THREE.Texture(image);
  t.flipY = flip; if (two) t.format = THREE.RGFormat; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = 8; t.needsUpdate = true; renderer.initTexture(t);
  textures.push([url.split('/').pop(), image.width * image.height * (two ? 2 : 4) * (mip ? 4 / 3 : 1)]); return t;
}
const bytes = () => performance.getEntriesByType('resource').reduce((n, e) => n + (e.transferSize || e.encodedBodySize || 0), 0);

const flight = new Flight(), instructor = new Instructor();
// The finish: how much of it is drawn, or `finish=off` for the plain grade alone.
const level = query.get('finish') || TIER.level, plainly = level === 'off', light = await loadLight(renderer, { phone }), shade = new Shade({ level: plainly || !renderer.extensions.has('EXT_color_buffer_float') ? 'off' : level });
Object.assign(shared, light.uniforms); textures.push(['light', light.bytes]);
const ground = await Materials.load(renderer, { size: TIER.sets }); Object.assign(sets, { glsl: ground.glsl, uniforms: ground.uniforms }); textures.push(['surface sets', ground.bytes]);
const finish = plainly ? new PlainFrame(renderer) : new Frame(renderer, { level, look: { from: .75, strength: .3 }, sky: { code: `${LIGHT}\nvec3 frameSky(vec3 n,vec3 d,float r,float foot){return daySeen(n,d,r,foot);}`, uniforms: light.uniforms } });
// Towards the middle of the bright quarter beyond the runway.
shade.opening.set(Math.sin(rad(28)), .14, -Math.cos(rad(28)));
// The picture of its shade on the ground. It stands in for that shade where there is none, and close to the ground it deepens it.
const baked = await picture(new URL('./data/shade.png', import.meta.url).href), alone = shade.level === 'off';
const land = new Land(scene, new URL('./land/', import.meta.url).href, TIER.land);
land.squeeze = phone ? Squeeze.on(renderer) : null;
const town = new URL('../shared/town/', import.meta.url).href, field = new URL('../shared/ground/', import.meta.url).href, paving = new Paving(field, TIER.paving);
const [kit, made, craft, far, near, place, volume, verge, fieldLamps] = await Promise.all([
  loadKit(data), loadKit(data, 'made'), loadJet(data, picture, { phone }),
  picture(data + 'shore_far.webp', { mip: false }), picture(data + 'shore_near.webp', { mip: false, most: TIER.most && TIER.most * 2 }),
  fetch(data + 'place.json').then((r) => r.json()), loadVolume(data + 'volume.webp'), picture(data + 'verge.png', { mip: false }), fetch(field + 'lights.json').then((r) => r.json()), land.start(), paving.start(renderer, picture),
]);
buildSky(scene, volume); const sea = buildSea(scene, far, near, { waves: TIER.waves }); land.shore(far, near);
const pavement = buildPavement(scene, place, verge, paving, baked, alone), jet = new Jet(scene, aloft, craft, { volume, phone });
buildAirfield(scene, kit, made, groundHeight);
renderer.initTexture(volume); textures.push(['pavement pages', paving.bytes], ['volume', 128 ** 3 * 2 * 8 / 7], ['cloud grid', 256 * 32 * 256 * 4]);
const clouds = new Clouds(volume, TIER.cloud), spray = buildSpray(aloft, volume, phone ? 9 : 22), grass = TIER.grass ? buildGrass(scene, place, verge, { count: TIER.grass }) : null;
renderer.info.autoReset = false;
if (!plainly) {
  // Its shade is taken from its shape as it stands, with its weight on the wheels.
  flight.reset(); jet.show('mid'); jet.update(flight); shade.cast(jet.root); finish.add(jet.root, { player: true }); finish.add(jet.loose, { moves: true });
  // The pavement is drawn a little towards the eye, so its stand-in is drawn a little nearer still.
  for (const [mesh, surface] of pavement.mirrors) { finish.add(mesh, { surface, reach: 200 }); surface.polygonOffsetFactor = -4.5; surface.polygonOffsetUnits = -60; }
}
const lit = plainly ? scene : points; buildFieldLamps(scene, fieldLamps, lit);
let plants = null, rocks = null, blasts = null; const moving = [];

// ---- the camera ------------------------------------------------------------------------------------
const rig = { heading: 0, pitch: 0, offset: V3(), fresh: true };
function chase(dt, swing = 0) {
  const { forward } = flight.basis(), speed = flight.velocity.length(), path = speed > 40 ? flight.velocity.clone().normalize() : forward;
  const heading = Math.atan2(path.x, -path.z), pitch = Math.asin(clamp(path.y, -1, 1)), k = rig.fresh ? 1 : 1 - Math.exp(-dt / .38);
  let turn = heading - rig.heading; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); rig.heading += turn * k; rig.pitch += (pitch - rig.pitch) * k; rig.fresh = false;
  // Low down it stands further off, so that the aircraft's own light on the ground behind it stays in the picture.
  const low = 1 - clamp((flight.position.y - groundHeight(flight.position.x, flight.position.z) - 6) / 60, 0, 1);
  const around = rig.heading + swing, down = rig.pitch - .29 + .02 * low, watch = falling.age < 1.6 ? Math.sin(falling.age / 1.6 * Math.PI) : 0, back = (19 + speed / 90 + 5.5 * low) * (1 - .16 * watch), c = Math.cos(down);
  camera.position.set(flight.position.x - Math.sin(around) * c * back, flight.position.y - Math.sin(down) * back, flight.position.z + Math.cos(around) * c * back);
  camera.position.y = Math.max(camera.position.y, groundHeight(camera.position.x, camera.position.z) + 3, SEA + 3);
  // For the first moment after a release it leans in and down, after the bomb.
  camera.rotation.set(rig.pitch - .145 - .02 * low - .09 * watch, -around, 0, 'YXZ'); camera.fov = 50 + clamp(speed / 300, 0, 1) * 5; camera.updateProjectionMatrix();
}

// ---- one frame -------------------------------------------------------------------------------------
const forward = V3(), tail = V3();
let clock = 0, uploads = 1, waiting = false;
function draw(dt = 0) {
  if (waiting) return;
  shared.time.value = clock; shared.pixel.value = 2 * Math.tan(rad(camera.fov) / 2) / shared.resolution.value.y;
  camera.updateMatrixWorld(); camera.getWorldDirection(forward);
  jet.update(flight, dt, camera, clouds.thickness(tail.set(0, 0, 8).applyQuaternion(flight.attitude).add(flight.position))); wetWork(flight, clock, pavement, spray); blasts?.update(camera, clock);
  let was = performance.now(); land.update(camera, renderer, uploads); paving.update(camera, renderer, uploads); cost.land = performance.now() - was; plants?.update(camera.position); grass?.update(camera.position); rocks?.update(camera.position, forward); for (const m of moving) m.update(camera.position, clock);
  renderer.info.reset();
  was = performance.now(); finish.render({ scene, camera, air, lights: points, dt, clock, shade: shaded }); ready(2); cost.scene = performance.now() - was;
}
// Sparing the light that is not the sky's is the frame's to do, so the shade is not told of it.
// It goes out between 150 and 250 m above the ground: past that all it finds is the joint of wing and body, for the price of the rest.
const full = { ...shade.strength };
const shaded = (view) => {
  const { x, y, z } = view.camera.getWorldPosition(high), k = 1 - THREE.MathUtils.smoothstep(y - Math.max(SEA, groundHeight(x, z)), 150, 250);
  for (const n in full) shade.strength[n] = full[n] * k; return shade.render(renderer, { depth: view.solid, camera: view.camera });
}, high = V3();
// A view that stands still is drawn until the running picture has settled.
function photograph() { finish.cut?.(); for (let i = plainly ? 1 : 24; i > 0; i--) draw(); }
// What hangs in the air, once the solid world is drawn: cloud, then spray and flame over and behind it.
function air(view) { clouds.render(view); spray.material.uniforms.solid.value = view.depth; blasts?.behind(view.depth); jet.engines.behind(view.depth, view.camera); view.camera.getWorldDirection(spray.material.uniforms.ahead.value); renderer.render(aloft, view.camera); }
// Sends the buffers of parts not yet looked at to the graphics card two at a time, so that turning towards them costs nothing.
const cost = { land: 0, scene: 0 }, queue = [], corner = new THREE.WebGLRenderTarget(1, 1);
function ready(n) {
  for (; n > 0 && queue.length; n--) {
    const m = queue.pop(), was = [m.visible, m.frustumCulled]; m.visible = true; m.frustumCulled = false;
    renderer.setRenderTarget(corner); renderer.render(m, camera); renderer.setRenderTarget(null); [m.visible, m.frustumCulled] = was;
  }
}
const enlist = () => { for (const s of [scene, aloft, points]) s.traverse((o) => { if ((o.isMesh || o.isPoints) && o.parent !== land.group) queue.push(o); }); };
// One channel for every wait: a new one each time leaves so much to clear away that the clearing itself stops the page.
const bell = new MessageChannel(); let woken = null; bell.port1.onmessage = () => { const r = woken; woken = null; r?.(); };
const breathe = () => new Promise((r) => { woken = r; bell.port2.postMessage(0); });
async function settle(limit = 90000) {
  const stop = performance.now() + limit; camera.updateMatrixWorld();
  while (performance.now() < stop) { land.update(camera, renderer, 6); paving.update(camera, renderer, 4); ready(8); if (land.settled && paving.settled && window.slice.ready && !queue.length) { land.trim(1); return true; } await new Promise((r) => setTimeout(r, 4)); }
  return false;
}

// ---- staged views ----------------------------------------------------------------------------------
let held = false;
const putAt = (p) => { stage(flight, p); rig.fresh = true; finish.cut?.(); }, look = (p) => frame(camera, flight, p);
// Holds one of the fixed views once everything it needs has arrived.
async function pose(name) {
  blasts?.clear();
  const p = POSES[name]; if (!p) throw new Error(`No pose called ${name}. The poses are ${Object.keys(POSES).join(', ')}.`);
  held = true; clock = 40; putAt(p); look(p); jet.root.visible = true; jet.loose.visible = !!p.loose;
  if (p.loose) { jet.loose.position.set(...p.loose).applyQuaternion(flight.attitude).add(flight.position); jet.loose.quaternion.setFromEuler(new THREE.Euler(rad(-7), -rad(p.heading), 0, 'YXZ')); }
  // The one that has just gone is no longer on its rack.
  jet.stores.forEach((s, i) => { s.visible = !(p.loose && i === 1); });
  $('read').hidden = true; say(''); const settled = await settle(); photograph();
  return { name, settled, ...measure() };
}
// The view a pilot has, from the camera that follows the aircraft, at any place, speed and swing round it.
async function follow(p) {
  held = true; clock = 40; putAt(p); chase(1, rad(p.swing || 0)); jet.root.visible = true; jet.loose.visible = false; for (const s of jet.stores) s.visible = true;
  $('read').hidden = true; say(''); const settled = await settle(); photograph(); return { settled, ...measure() };
}
// Each effect by name, on or off.
function set({ light: mirrors, materials, ...rest } = {}) {
  if (mirrors !== undefined) light.reflect = mirrors; if (materials !== undefined) shared.laid.value = materials ? 1 : 0; finish.set?.(rest);
}
for (const name of (query.get('off') || '').split(',')) if (name) set({ [name]: false });
// The same view in motion: flown straight on for some frames and left as the last of them stands.
async function film(p, frames = 40, rate = 60, seen = () => {}) {
  if (Array.isArray(p)) {
    const said = await view(...p), way = camera.getWorldDirection(V3()).multiplyScalar(50 / rate); finish.cut?.();
    for (let i = 0; i < frames; i++) { camera.position.add(way); clock += 1 / rate; draw(1 / rate); seen(i); }
    window.slice.kept = true; window.slice.last = canvas.toDataURL('image/png'); return said;
  }
  const said = typeof p === 'string' ? await pose(p) : await follow(p), v = flight.velocity.clone().divideScalar(rate), turn = rad(p.swing || 0); finish.cut?.();
  for (let i = 0; i < frames; i++) { flight.position.add(v); clock += 1 / rate; if (p.turning) flight.attitude.premultiply(new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), -rad(p.turning) / rate)); chase(1 / rate, turn); draw(1 / rate); seen(i); }
  window.slice.kept = true; window.slice.last = canvas.toDataURL('image/png'); return said;
}
// What each effect costs in one view, flown straight on: everything, then everything but one, then none.
async function trial(name, { frames = 120, each = ['light', 'materials', 'shade', 'reflect', 'temporal', 'blur', 'bloom'], pairs = 2 } = {}) {
  await pose(name); const from = flight.position.clone(), v = flight.velocity.clone().divideScalar(60), rows = {}, all = (on) => Object.fromEntries(each.map((n) => [n, on]));
  const run = async (label) => { finish.cut?.(); const r = await time(frames, (f) => { flight.position.copy(from).addScaledVector(v, f % 60); clock += 1 / 60; chase(1 / 60); }); (rows[label] ||= []).push([r.median, r.p95, r.cpuMedian]); };
  for (let k = 0; k < pairs; k++) { set(all(true)); await run('all'); if (plainly) continue; for (const n of each) { set({ [n]: false }); await run('without ' + n); set({ [n]: true }); } set(all(false)); await run('none'); set(all(true)); }
  return { name, level, rows };
}
// A lost graphics card's memory: three.js sends its own pictures again, and these make theirs again. Nothing is drawn until
// the sky and the surfaces are back, since without them the picture is black; the page's own dusk grey stands in.
canvas.addEventListener('webglcontextlost', () => { waiting = true; canvas.style.visibility = 'hidden'; });
canvas.addEventListener('webglcontextrestored', async () => {
  try {
    land.squeeze = phone ? Squeeze.on(renderer) : null; land.lost(); paving.lost(renderer); await light.restore(); await ground.fill();
    const stop = performance.now() + 15000; camera.updateMatrixWorld(); while (performance.now() < stop) { land.update(camera, renderer, 6); paving.update(camera, renderer, 4); if (land.settled && paving.settled) break; await new Promise((r) => setTimeout(r, 4)); }
    finish.cut?.(); waiting = false; draw(); canvas.style.visibility = '';
  } catch (error) { console.error(error); say('The picture could not be brought back. Reload the page.'); }
});
// A free camera with no aircraft, for looking at the place from anywhere.
async function view(x, y, z, heading, tilt, fov = 50) {
  held = true; clock = 40; jet.root.visible = jet.loose.visible = false; camera.position.set(x, y, z); camera.rotation.set(rad(tilt), -rad(heading), 0, 'YXZ'); camera.fov = fov; camera.updateProjectionMatrix(); flight.reheat = 0;
  $('read').hidden = true; say(''); const settled = await settle(); photograph(); return { settled, ...measure() };
}
function measure() {
  const tile = 512 * 512 * (land.squeeze ? 1 : 4) * 4 / 3, tiles = [...land.tiles.values()].filter((t) => t.mesh).length;
  return {
    size: [renderer.domElement.width, renderer.domElement.height], triangles: renderer.info.render.triangles, calls: renderer.info.render.calls, tiles, drawn: land.drawn?.length,
    textureMB: +((textures.reduce((n, t) => n + t[1], 0) + (land.made || 0) * tile + (land.squeeze ? 1.6e6 : 0) + clouds.sheet.width * clouds.sheet.height * 16 + weight()) / 1048576).toFixed(1),
  };
}

// What the finished frame holds on the graphics card, worked out from its targets.
function weight() {
  if (plainly) return finish.bytes || 0;
  const { x: w, y: h } = finish.size, all = [...(finish.made?.all || []), ...Object.values(shade.targets || {})], each = (t) => { const c = t.texture; return t.width * t.height * ((c.format === THREE.RedFormat ? 1 : 4) * (c.type === THREE.FloatType ? 4 : c.type === THREE.HalfFloatType ? 2 : 1) + (t.samples || 0) * 12); };
  return all.reduce((n, t) => n + each(t), 0) + w * h * 4;
}

// ---- the timed path --------------------------------------------------------------------------------
const PATH = new THREE.CatmullRomCurve3([[250, 760, 5600], [330, 420, 3600], [-300, 120, 1900], [500, 20, 1380], [1500, -20, 1700], [2320, -15, 2790], [3150, 60, 2350], [2700, 170, 900], [1100, 110, 120], [60, 34, -420], [11, 26, -1100], [-260, 240, -2500]].map((p) => V3(...p)), false, 'centripetal');
// The harder one: through the cloud bank, low over La Corbiere and down a full approach to the runway.
const HARD = new THREE.CatmullRomCurve3([[130, 880, 9500], [-560, 900, 9050], [-900, 890, 8540], [-760, 800, 7500], [300, 420, 5200], [1700, 0, 3400], [2290, -26, 2560], [2250, -10, 1500], [3000, 60, 1300], [3300, 130, 2700], [2200, 170, 4300], [500, 165, 3900], [11, 105, 2400], [11, 45, 800], [11, 8, -420], [11, 5, -900], [11, 5, -1500]].map((p) => V3(...p)), false, 'centripetal');
const at = (list, k) => +[...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * k))].toFixed(2);
// Draws and waits for the picture to be finished, sixty times a second, and says where the time of each slow one went.
async function time(frames, step, draw_ = draw, pace = 1000 / 60) {
  const gl = renderer.getContext(), pixel = new Uint8Array(4), times = [], cpu = [], rows = []; let triangles = 0, calls = 0;
  const heap = () => performance.memory?.usedJSHeapSize ?? 0; let held_ = heap(), cleared = 0;
  const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  step(0); await settle(); for (let i = 0; i < 40; i++) { step(i % 4); draw_(1 / 60); finish(); await breathe(); }
  for (let f = 0, before = performance.now(); f < frames; f++) {
    const start = performance.now(), loaded = land.loaded, made = land.made, dropped = land.dropped, warmed = queue.length; step(f); draw_(1 / 60); const sent = performance.now(); finish(); const end = performance.now();
    const now = heap(), grown = now - held_; held_ = now; if (grown < -2e6) cleared++; times.push(end - start); cpu.push(sent - start);
    rows.push({ frame: f, ms: +(end - start).toFixed(1), land: +cost.land.toFixed(1), scene: +cost.scene.toFixed(1), wait: +(end - sent).toFixed(1), since: +(start - before).toFixed(1), tiles: land.loaded - loaded, made: land.made - made, dropped: land.dropped - dropped, warmed: warmed - queue.length, heapKB: Math.round(grown / 1024) });
    triangles = Math.max(triangles, renderer.info.render.triangles); calls = Math.max(calls, renderer.info.render.calls); before = end;
    // Keep to sixty frames a second, so the island arrives at the rate it would for a person flying it.
    do await breathe(); while (performance.now() - start < pace);
  }
  return { frames, cleared, median: at(times, .5), p95: at(times, .95), p99: at(times, .99), worst: at(times, 1), cpuMedian: at(cpu, .5), cpuP95: at(cpu, .95), over16: times.filter((t) => t > 16).length, over50: times.filter((t) => t > 50).length, over100: times.filter((t) => t > 100).length, triangles, calls, legs: Array.from({ length: 6 }, (_, i) => at(times.slice(i * frames / 6 | 0, (i + 1) * frames / 6 | 0), .5)), slow: rows.sort((a, b) => b.ms - a.ms).slice(0, 12) };
}
async function fly(seconds = 60, { path = 'plain' } = {}) {
  const line = path === 'hard' ? HARD : PATH, whole = seconds * 60, p = V3(), tangent = V3(), ahead = V3(); let inside = 0;
  held = true; jet.root.visible = true; jet.loose.visible = false; $('read').hidden = true; say(''); clock = 40; putAt({ at: line.points[0].toArray(), heading: 0, speed: 200, gear: 0, power: 1.12 });
  const r = await time(whole, (f) => {
    const t = clamp(f / 3600, 0, .9995); line.getPointAt(t, p); line.getTangentAt(t, tangent); line.getTangentAt(Math.min(1, t + .012), ahead);
    const h = Math.atan2(tangent.x, -tangent.z); let turn = Math.atan2(ahead.x, -ahead.z) - h; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    flight.position.copy(p); flight.velocity.copy(tangent).multiplyScalar(line.getLength() / 60); flight.reheat = f % 1800 < 900 ? 1 : 0; flight.spool = 1; if (clouds.thickness(camera.position) > 0) inside++;
    flight.attitude.setFromEuler(new THREE.Euler(Math.asin(tangent.y) + .05, -h, -clamp(turn * 6, -1.1, 1.1), 'YXZ')); clock += 1 / 60; chase(1 / 60);
  });
  return { path, seconds, inCloud: inside, ...r, ...measure() };
}
// The same clock, wait and pace with an empty picture: a long frame here is the machine or the browser, not the drawing.
async function blank(frames = 3600) { held = true; const r = await time(frames, () => {}, () => { const s = performance.now(); while (performance.now() - s < 1.4); renderer.setRenderTarget(null); renderer.clear(); cost.land = cost.scene = 0; }); return { name: 'blank', ...r }; }
// Times one of the fixed views, held, with the sea and cloud moving.
// `pace` is the milliseconds from one frame's start to the next at the least, and `also` is work added to each.
async function hold(name, frames = 300, { pace, also } = {}) { await pose(name); const r = await time(frames, () => { clock += 1 / 60; }, also ? (dt) => { draw(dt); also(); } : draw, pace); return { name, ...r }; }

// ---- flying ----------------------------------------------------------------------------------------
const keys = {}, aim = { active: false, direction: V3(0, 0, -1), x: 0, y: 0 };
addEventListener('keydown', (e) => { if (e.repeat) return; keys[e.code] = true; if (e.code === 'KeyG') flight.gear = !flight.gear; if (e.code === 'KeyR') restart(); if (e.code === 'KeyF') release(); if (/Arrow|Space/.test(e.code)) e.preventDefault(); });
addEventListener('keyup', (e) => { keys[e.code] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') canvas.requestPointerLock?.(); else { aim.id = e.pointerId; aim.px = e.clientX; aim.py = e.clientY; canvas.setPointerCapture(e.pointerId); } });
const steer = (dx, dy, k) => { aim.active = true; aim.x = clamp(aim.x + dx * k, -.75, .75); aim.y = clamp(aim.y - dy * k, -.6, .6); };
addEventListener('pointermove', (e) => { if (document.pointerLockElement === canvas) steer(e.movementX, e.movementY, .0011); else if (aim.id === e.pointerId) { steer(e.clientX - aim.px, e.clientY - aim.py, .004); aim.px = e.clientX; aim.py = e.clientY; } });
addEventListener('pointerup', (e) => { if (aim.id === e.pointerId) aim.id = null; });
const lever = $('lever'), ceiling = flight.spec.throttleMax;
const pull = (e) => { const r = lever.getBoundingClientRect(); flight.setThrottle(clamp((r.bottom - 20 - e.clientY) / (r.height - 40), 0, 1) * ceiling); };
lever.addEventListener('pointerdown', (e) => { lever.setPointerCapture(e.pointerId); pull(e); }); lever.addEventListener('pointermove', (e) => { if (e.buttons) pull(e); });
if (matchMedia('(pointer: coarse)').matches) lever.style.display = 'block';

// A bomb let go keeps the aircraft's speed, falls along its own path and bursts where that meets the ground or the sea.
const falling = { on: false, age: 9, next: 0, speed: V3(), turn: new THREE.Matrix4() };
function release() {
  if (falling.on || falling.next >= jet.stores.length || flight.onGround || flight.crashed) return;
  const rack = MOUNTS.bombs[falling.next]; jet.stores[falling.next++].visible = false; jet.loose.position.set(...rack).applyQuaternion(flight.attitude).add(flight.position);
  falling.speed.copy(flight.velocity).add(V3(0, -3, 0).applyQuaternion(flight.attitude)); falling.on = jet.loose.visible = true; falling.age = 0;
}
function burst(kind, x, z) { const y = groundHeight(x, z), wet = y < SEA; blasts?.start(wet ? 'water' : kind, V3(x, Math.max(y, SEA), z), clock); }
function fall(dt) {
  falling.age += dt; if (!falling.on) return; const b = jet.loose, v = falling.speed; v.y -= 9.81 * dt; v.multiplyScalar(1 - .012 * dt); b.position.addScaledVector(v, dt);
  b.quaternion.setFromRotationMatrix(falling.turn.lookAt(V3(), v, V3(0, 1, 0)));
  if (b.position.y <= Math.max(groundHeight(b.position.x, b.position.z), SEA)) { falling.on = b.visible = false; burst('soil', b.position.x, b.position.z); }
}
function restart() { falling.on = false; falling.next = 0; for (const s of jet.stores) s.visible = true; blasts?.clear(); wrecked = false; flight.reset(); held = false; clock = 0; aim.active = false; aim.x = aim.y = 0; rig.fresh = true; finish.cut?.(); jet.root.visible = true; jet.loose.visible = false; say(''); $('read').hidden = false; }
const axis = (a, b) => (a ? 1 : 0) - (b ? 1 : 0);
let wrecked = false, last = 0, owed = 0, text = ''; const was = V3(0, 1e6), here = V3(), wasTurned = new THREE.Quaternion(), turned = new THREE.Quaternion();
function tick(now) {
  requestAnimationFrame(tick); if (held) { last = now; return; }
  const dt = Math.min(.1, (now - last) / 1000 || 0); last = now; owed += dt; clock += dt;
  // The stick is a point ahead of the aircraft that eases back to the path when it is let go of.
  if (aim.id == null && document.pointerLockElement !== canvas) { aim.x *= Math.exp(-dt * 2); aim.y *= Math.exp(-dt * 1.2); }
  const h = rig.heading + aim.x, e = clamp((flight.onGround ? 0 : rig.pitch) + aim.y, -1.3, 1.3); aim.direction.set(Math.sin(h) * Math.cos(e), Math.sin(e), -Math.cos(h) * Math.cos(e));
  const k = { pitch: axis(keys.ArrowDown || keys.KeyS, keys.ArrowUp || keys.KeyW), roll: axis(keys.ArrowRight || keys.KeyD, keys.ArrowLeft || keys.KeyA), yaw: axis(keys.KeyE, keys.KeyQ), throttle: axis(keys.ShiftLeft, keys.ControlLeft), brake: !!keys.KeyB || (flight.onGround && flight.landed), airbrake: !!keys.Space };
  while (owed >= 1 / 120) { was.copy(flight.position); wasTurned.copy(flight.attitude); flight.step(1 / 120, instructor.update(1 / 120, flight, aim, k)); owed -= 1 / 120; }
  if (flight.airborneTime > 6 && flight.gear && flight.position.y > 60 && flight.ias > 120 && matchMedia('(pointer: coarse)').matches) flight.gear = false;
  // Drawn between the last two steps, so the ground passes evenly at any refresh rate; then put back.
  here.copy(flight.position); turned.copy(flight.attitude); const part = owed * 120;
  if (here.distanceToSquared(was) < 100) { flight.position.lerpVectors(was, here, part); flight.attitude.slerpQuaternions(wasTurned, turned, part); }
  fall(dt); if (flight.crashed && !wrecked) { // An airframe that breaks up at height burns where it broke; one that hits something burns on the ground.
    wrecked = true; const p = flight.position; if (p.y > Math.max(groundHeight(p.x, p.z), SEA) + 25) blasts?.start('fuel', p, clock); else burst('fuel', p.x, p.z); jet.root.visible = false; } chase(dt); draw(dt); flight.position.copy(here); flight.attitude.copy(turned);
  const next = [Math.round(flight.ias * 2.23694), Math.round((flight.position.y - SEA) * 3.28084 / 10) * 10, Math.round(flight.throttle * 100)], joined = next.join();
  if (joined !== text) { text = joined; $('speed').textContent = next[0]; $('height').textContent = next[1]; $('power').textContent = next[2]; lever.firstElementChild.style.bottom = `${flight.throttle / ceiling * (lever.clientHeight - 40)}px`; lever.setAttribute('aria-valuenow', next[2]); }
  if (flight.crashed) say(phone ? 'Crashed. Tap to start again.' : 'Crashed. Press R to start again.');
}
canvas.addEventListener('click', () => { if (flight.crashed && phone) restart(); });

// ---- first frame, then the rest --------------------------------------------------------------------
window.slice = { pose, view, follow, film, fly, set, trial, light, shade, ground, photograph, get blasts() { return blasts; }, clock: () => clock, release, hold, blank, measure, poses: Object.keys(POSES), flight, camera, land, renderer, shared, scene, aloft, finish, clouds, sea, jet, draw, restart, textures,
  resume() { restart(); }, grab: (type = 'image/png', quality = .95) => { draw(); return canvas.toDataURL(type, quality); } };
flight.reset(); chase(0); camera.updateMatrixWorld();
{ const stop = performance.now() + 60000; while (performance.now() < stop) { land.update(camera, renderer, 4); if (land.drawn.length && land.drawn.every((t) => +t.key[0] >= 3 || !t.used)) break; if (land.settled) break; await new Promise((r) => setTimeout(r, 5)); } }
draw(); window.slice.first = { ms: Math.round(performance.now()), bytes: bytes(), tiles: land.loaded };
say(''); $('read').hidden = false; requestAnimationFrame(tick);

const [built, plantData, rockData, wallData, harbourData, atlas] = await Promise.all([loadTown(data, town, TIER.town), ...['plants', 'rocks', 'walls', 'harbour'].map((n) => fetch(`${data}${n}.bin`).then((r) => r.arrayBuffer())), picture(data + 'plants.webp')]);
const houses = buildHouses(scene, built, { chimneys: TIER.chimneys, lit: land.lamplight }), lamplight = lightMap(built.light);
land.lit(lamplight, built.light.meta); textures.push(['light on the ground', lamplight.bytes], ['rooms', built.rooms.byteLength]);
buildLandmarks(scene, built, { detail: !phone }); buildHarbour(scene, harbourData, land.lamplight);
if (!phone) land.roads(await picture(data + 'lanes.webp', { mip: false }), [-2700, -2700, 4096 * 1.6, 3840 * 1.6]);
buildMasts(scene, built); const boats = buildBoats(scene, built.berths); moving.push(buildTownLamps(scene, { ...built, rooms: houses.rooms }, lit), buildStreaks(scene, built.streaks), boats);
plants = buildPlants(scene, place.plants, plantData, atlas, TIER.plants);
rocks = buildRocks(scene, made, rockData, phone ? { reach: 1300, close: 130 } : {}); if (!phone) buildWalls(scene, wallData);
blasts = await loadBlasts(aloft, field, { half: phone, share: phone ? .3 : 1 }); textures.push(['smoke', blasts.bytes]);
const traffic = await loadTraffic(data, town, built.all, built.head); textures.push(['roads', traffic.roads.byteLength]); const cars = buildCars(scene, traffic.rows, traffic.roads, TIER.cars, lit); moving.push(cars);
// These move inside their own shaders, so while the camera stands still the frame has to be told.
if (!plainly) for (const mesh of [boats.mesh, cars.body, sea]) finish.add(mesh, { stirs: true });
enlist(); window.slice.ready = true;
