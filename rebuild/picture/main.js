// The page: loads the baked parts, flies the aircraft, frames it, and streams the rest of the island in.
// `window.slice.pose(name)` stages one of the fixed views; `window.slice.fly(seconds)` times a fixed path.
import * as THREE from '../../vendor/three.module.js';
import { Flight, groundHeight } from '../../physics.js';
import { Instructor } from '../../control.js';
import { shared, SEA } from './glsl.js';
import { Land } from './land.js';
import { buildSky, buildSea } from './sea.js';
import { loadKit, Jet, buildHouses, buildPlants, buildPavement, buildLamps, buildAirfield, Banks, layBanks } from './models.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, rad = THREE.MathUtils.degToRad;
const $ = (id) => document.getElementById(id), canvas = $('view'), say = (text) => { $('say').textContent = text; $('say').hidden = !text; };
const query = new URLSearchParams(location.search);
const phone = query.get('tier') === 'phone' || (!query.get('tier') && matchMedia('(pointer: coarse)').matches);
const TIER = phone
  ? { ratio: 1.5, sky: 'sky_phone.webp', skyTexel: 4096, land: { deepest: 6, keep: 60, coarse: true, detail: .62 }, waves: 13, plants: { share: .45, reach: [2600, 900] }, bank: .5, chimneys: false }
  : { ratio: 1.5, sky: 'sky.webp', skyTexel: 8192, land: { deepest: 7, keep: 190, detail: 1 }, waves: 24, plants: { share: 1, reach: [5200, 1900] }, bank: 1, chimneys: true };

const context = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
if (!context) {
  say('This flight needs WebGL 2, which this browser has switched off or does not have. Turn on hardware acceleration in the browser settings, or open the page in a current version of Chrome, Edge, Firefox or Safari.');
  throw new Error('WebGL 2 is not available');
}
const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.info.autoReset = true; renderer.sortObjects = true;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 16 / 9, 1.2, 95000);
scene.matrixWorldAutoUpdate = true;

function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, TIER.ratio)); renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.getDrawingBufferSize(shared.resolution.value);
}
addEventListener('resize', resize); resize();

// ---- loading ---------------------------------------------------------------------------------------
const data = new URL('./data/', import.meta.url).href, textures = [];
async function picture(url, { repeat = false, mip = true, flip = false } = {}) {
  const image = await new THREE.ImageLoader().loadAsync(url), t = new THREE.Texture(image);
  t.flipY = flip; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = 8; t.needsUpdate = true; renderer.initTexture(t);
  textures.push([url.split('/').pop(), image.width * image.height * 4 * (mip ? 4 / 3 : 1)]); return t;
}
const bytes = () => performance.getEntriesByType('resource').reduce((n, e) => n + (e.transferSize || e.encodedBodySize || 0), 0);

const flight = new Flight(), instructor = new Instructor();
const wide = renderer.capabilities.maxTextureSize >= 8192;
if (!wide) TIER.skyTexel = 4096;
shared.skyTexel.value = TIER.skyTexel;
const land = new Land(scene, new URL('./land/', import.meta.url).href, TIER.land);
const [sky, kit, skin, shade, far, near, place, puffA, puffB] = await Promise.all([
  picture(data + (wide ? TIER.sky : 'sky_phone.webp'), { repeat: true }), loadKit(data), picture(new URL('../../textures/raf_typhoon_skin.png', import.meta.url).href, { flip: true }),
  picture(data + 'shade.png'), picture(data + 'shore_far.webp', { mip: false }), picture(data + 'shore_near.webp', { mip: false }),
  fetch(data + 'place.json').then((r) => r.json()), picture(data + 'puffs_a.webp'), picture(data + 'puffs_b.webp'), land.start(),
]);
shared.sky.value = sky;
buildSky(scene); const sea = buildSea(scene, far, near, { waves: TIER.waves });
const pavement = buildPavement(scene, place, shade), jet = new Jet(scene, kit, skin);
buildAirfield(scene, kit, place);
const banks = new Banks(scene, puffA, puffB, layBanks().filter((p, i) => TIER.bank === 1 || i % 2 === 0));
const spray = new Banks(scene, puffA, puffB, Array.from({ length: phone ? 14 : 34 }, () => [0, -500, 0, 1, 8, 0, 0, 1]));
let lamps = buildLamps(scene, place, []), houses = null, plants = null;

// ---- the camera ------------------------------------------------------------------------------------
const rig = { heading: 0, pitch: 0, offset: V3(), fresh: true };
function chase(dt) {
  const { forward } = flight.basis(), speed = flight.velocity.length(), path = speed > 40 ? flight.velocity.clone().normalize() : forward;
  const heading = Math.atan2(path.x, -path.z), pitch = Math.asin(clamp(path.y, -1, 1)), k = rig.fresh ? 1 : 1 - Math.exp(-dt / .38);
  let turn = heading - rig.heading; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); rig.heading += turn * k; rig.pitch += (pitch - rig.pitch) * k; rig.fresh = false;
  const down = rig.pitch - .29, back = 19 + speed / 90, c = Math.cos(down);
  camera.position.set(flight.position.x - Math.sin(rig.heading) * c * back, flight.position.y - Math.sin(down) * back, flight.position.z + Math.cos(rig.heading) * c * back);
  camera.position.y = Math.max(camera.position.y, groundHeight(camera.position.x, camera.position.z) + 3, SEA + 3);
  camera.rotation.set(rig.pitch - .145, -rig.heading, 0, 'YXZ'); camera.fov = 50 + clamp(speed / 300, 0, 1) * 5; camera.updateProjectionMatrix();
}

// ---- one frame -------------------------------------------------------------------------------------
const forward = V3(), euler = new THREE.Euler(0, 0, 0, 'YXZ');
let clock = 0, uploads = 1;
function shadeAndSpray() {
  const p = flight.position, u = pavement.material.uniforms; euler.setFromQuaternion(flight.attitude);
  u.jet.value.set(p.x, p.y, p.z, -euler.y); u.power.value = flight.reheat;
  for (const [i, x] of [-.576, .576].entries()) u.fires.value[i].set(x, -.1, 7.4).applyQuaternion(flight.attitude).add(p);
  // Water thrown up off the runway by the jet pipes at low height.
  const low = clamp(1 - (p.y - 2) / 22, 0, 1) * clamp((flight.reheat - .1) * 2, 0, 1) * (p.x > -40 && p.x < 60 && p.z < -380 && p.z > -1850 ? 1 : .0), n = spray.puffs.length;
  spray.mesh.visible = low > .01;
  if (low > .01) spray.puffs.forEach((q, i) => {
    const life = (i / n + clock * .9) % 1, side = Math.sin(i * 12.9898) , lift = Math.abs(Math.sin(i * 78.233)), back = 9 + 34 * life + 4 * lift;
    const at = V3(side * (1.2 + 9 * life), 0, back).applyAxisAngle(V3(0, 1, 0), euler.y);
    q[0] = p.x + at.x; q[1] = .4 + lift * (1 + 5.5 * life); q[2] = p.z + at.z; q[3] = 2.2 + 6 * life; q[4] = 8 + i % 8; q[5] = i; q[6] = low * .34 * Math.sin(Math.PI * Math.min(1, life * 1.05)) ** .7; q[7] = 1.4;
  });
}
function draw() {
  shared.time.value = clock; shared.pixel.value = 2 * Math.tan(rad(camera.fov) / 2) / shared.resolution.value.y;
  camera.updateMatrixWorld(); camera.getWorldDirection(forward);
  jet.update(flight); shadeAndSpray();
  land.update(camera, renderer, uploads); plants?.update(camera.position);
  shared.veil.value = banks.update(camera.position, forward); if (spray.mesh.visible) spray.update(camera.position, forward);
  renderer.render(scene, camera);
}
const breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
async function settle(limit = 90000) {
  const stop = performance.now() + limit; camera.updateMatrixWorld();
  while (performance.now() < stop) { land.update(camera, renderer, 6); if (land.settled && houses && plants) return true; await new Promise((r) => setTimeout(r, 4)); }
  return false;
}

// ---- staged views ----------------------------------------------------------------------------------
// Aircraft: place, heading, pitch and bank in degrees, speed. Camera: distance, how far above the tail line,
// its own tilt, swing round the aircraft, field of view.
const POSES = {
  ramp: { at: [11.3, 0, -476.3], heading: 0, speed: 0, gear: 1, power: 0, cam: [18, 22.5, -9.8, 0, 50] },
  takeoff: { at: [11.3, 3.6, -900], heading: 1, pitch: 9, bank: 0, speed: 92, gear: 1, power: 1.12, cam: [20.5, 11.5, -3.8, -4, 50] },
  cloud: { at: [130, 880, 5450], heading: -1, pitch: 5, bank: 0, speed: 200, gear: 0, power: 1.12, cam: [20.5, 17, -6, 0, 50] },
  bomb: { at: [900, 270, 560], heading: -96, pitch: 1, bank: -8, speed: 155, gear: 0, power: .96, cam: [31, 21.5, -14, -5, 50], loose: [2.2, -13, 3] },
  landing: { at: [11.3, 32, -100], heading: 0, pitch: 6, speed: 84, gear: 1, power: .5, cam: [16.8, 23, -11.8, 0, 50] },
  'coast-low': { at: [2790, SEA + 60, 3230], heading: -42, pitch: 2, bank: -6, speed: 150, gear: 0, power: .9, cam: [30, 9, -3.5, -6, 52] },
  'town-far': { at: [2500, SEA + 900, 1500], heading: 4, pitch: 2, bank: 0, speed: 180, gear: 0, power: .85, cam: [30, 14, -7.5, 0, 50] },
};
let held = false;
function putAt(p) {
  flight.reset(); const h = rad(p.heading);
  flight.position.set(p.at[0], p.at[1] || flight.position.y, p.at[2]);
  flight.attitude.setFromEuler(new THREE.Euler(rad(p.pitch || 0), -h, -rad(p.bank || 0), 'YXZ'));
  flight.velocity.set(Math.sin(h), 0, -Math.cos(h)).multiplyScalar(p.speed); flight.gear = !!p.gear; flight.gearPosition = p.gear; flight.throttle = flight.spool = p.power; flight.reheat = p.power > 1 ? 1 : 0;
  flight.surfaces.nozzle = clamp(p.power, 0, 1); if (p.speed) { flight.grounded = flight.onGround = false; flight.airborneTime = 5; for (const l of flight.legs) l.compression = 0; flight.surfaces.canardL = flight.surfaces.canardR = -.06; }
  rig.fresh = true;
}
function look(p) {
  const [distance, above, tilt, swing, fov] = p.cam, h = rad(p.heading), a = rad(above), s = h + rad(swing);
  camera.position.set(flight.position.x - Math.sin(s) * Math.cos(a) * distance, flight.position.y + .4 + Math.sin(a) * distance, flight.position.z + Math.cos(s) * Math.cos(a) * distance);
  camera.rotation.set(rad(tilt), -h - rad(swing) * .55, 0, 'YXZ'); camera.fov = fov; camera.updateProjectionMatrix();
}
async function pose(name) {
  const p = POSES[name]; if (!p) throw new Error(`No pose called ${name}. The poses are ${Object.keys(POSES).join(', ')}.`);
  held = true; clock = 40; putAt(p); look(p); jet.root.visible = true; jet.loose.visible = !!p.loose;
  if (p.loose) { jet.loose.position.set(...p.loose).applyQuaternion(flight.attitude).add(flight.position); jet.loose.quaternion.setFromEuler(new THREE.Euler(rad(-14), -rad(p.heading), 0, 'YXZ')); }
  for (const s of jet.stores) s.visible = true;
  $('read').hidden = true; say(''); const settled = await settle(); draw(); draw();
  return { name, settled, ...measure() };
}
// A free camera with no aircraft, for looking at the place from anywhere.
async function view(x, y, z, heading, tilt, fov = 50) {
  held = true; clock = 40; jet.root.visible = jet.loose.visible = false; camera.position.set(x, y, z); camera.rotation.set(rad(tilt), -rad(heading), 0, 'YXZ'); camera.fov = fov; camera.updateProjectionMatrix();
  $('read').hidden = true; say(''); const settled = await settle(); draw(); draw(); return { settled, ...measure() };
}
function measure() {
  const tile = 512 * 512 * 4 * 4 / 3, tiles = [...land.tiles.values()].filter((t) => t.mesh).length;
  return {
    size: [renderer.domElement.width, renderer.domElement.height], triangles: renderer.info.render.triangles, calls: renderer.info.render.calls, tiles, drawn: land.drawn?.length,
    textureMB: +((textures.reduce((n, t) => n + t[1], 0) + tiles * tile) / 1048576).toFixed(1), veil: +shared.veil.value.toFixed(4),
  };
}

// ---- the timed path --------------------------------------------------------------------------------
const PATH = new THREE.CatmullRomCurve3([[250, 760, 5600], [330, 420, 3600], [-300, 120, 1900], [500, 20, 1380], [1500, -20, 1700], [2320, -15, 2790], [3150, 60, 2350], [2700, 170, 900], [1100, 110, 120], [60, 34, -420], [11, 26, -1100], [-260, 240, -2500]].map((p) => V3(...p)), false, 'centripetal');
async function fly(seconds = 60, { every = null } = {}) {
  held = true; jet.root.visible = true; jet.loose.visible = false; $('read').hidden = true; say(''); clock = 40; putAt({ at: PATH.points[0].toArray(), heading: 0, speed: 200, gear: 0, power: 1.12 });
  const gl = renderer.getContext(), pixel = new Uint8Array(4), times = [], cpu = [], frames = Math.round(seconds * 60), p = V3(), q = V3(), tangent = V3(), ahead = V3(); let triangles = 0, calls = 0;
  const step = (f) => {
    const t = clamp(f / 3600, 0, .9995); PATH.getPointAt(t, p); PATH.getTangentAt(t, tangent); PATH.getTangentAt(Math.min(1, t + .012), ahead);
    const h = Math.atan2(tangent.x, -tangent.z); let turn = Math.atan2(ahead.x, -ahead.z) - h; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    q.copy(tangent); flight.position.copy(p); flight.velocity.copy(q).multiplyScalar(PATH.getLength() / 60); flight.reheat = f % 1800 < 900 ? 1 : 0; flight.spool = 1;
    flight.attitude.setFromEuler(new THREE.Euler(Math.asin(tangent.y) + .05, -h, -clamp(turn * 6, -1.1, 1.1), 'YXZ')); clock += 1 / 60; chase(1 / 60); uploads = 1;
  };
  step(0); await settle();
  for (let i = 0; i < 40; i++) { step(i % 4); draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); await breathe(); }
  for (let f = 0; f < frames; f++) {
    const start = performance.now(); step(f); draw(); const sent = performance.now();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); const end = performance.now();
    times.push(end - start); cpu.push(sent - start); triangles = Math.max(triangles, renderer.info.render.triangles); calls = Math.max(calls, renderer.info.render.calls);
    if (every) await every(f);
    // Keep to sixty frames a second, so the island arrives at the rate it would for a person flying it.
    do await breathe(); while (performance.now() - start < 1000 / 60);
  }
  const at = (list, k) => +[...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * k))].toFixed(2);
  const slow = times.map((t, i) => [+t.toFixed(1), i]).sort((a, b) => b[0] - a[0]).slice(0, 8);
  const legs = []; for (let i = 0; i < 6; i++) legs.push(at(times.slice(i * frames / 6 | 0, (i + 1) * frames / 6 | 0), .5));
  return { seconds, frames, median: at(times, .5), p95: at(times, .95), p99: at(times, .99), worst: at(times, 1), cpuMedian: at(cpu, .5), cpuP95: at(cpu, .95), legs, slow, over16: times.filter((t) => t > 16).length, triangles, calls, ...measure() };
}

// ---- flying ----------------------------------------------------------------------------------------
const keys = {}, aim = { active: false, direction: V3(0, 0, -1), x: 0, y: 0 };
addEventListener('keydown', (e) => { if (e.repeat) return; keys[e.code] = true; if (e.code === 'KeyG') flight.gear = !flight.gear; if (e.code === 'KeyR') restart(); if (/Arrow|Space/.test(e.code)) e.preventDefault(); });
addEventListener('keyup', (e) => { keys[e.code] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') canvas.requestPointerLock?.(); else { aim.id = e.pointerId; aim.px = e.clientX; aim.py = e.clientY; canvas.setPointerCapture(e.pointerId); } });
const steer = (dx, dy, k) => { aim.active = true; aim.x = clamp(aim.x + dx * k, -.75, .75); aim.y = clamp(aim.y - dy * k, -.6, .6); };
addEventListener('pointermove', (e) => { if (document.pointerLockElement === canvas) steer(e.movementX, e.movementY, .0011); else if (aim.id === e.pointerId) { steer(e.clientX - aim.px, e.clientY - aim.py, .004); aim.px = e.clientX; aim.py = e.clientY; } });
addEventListener('pointerup', (e) => { if (aim.id === e.pointerId) aim.id = null; });
const lever = $('lever'), ceiling = flight.spec.throttleMax;
const pull = (e) => { const r = lever.getBoundingClientRect(); flight.setThrottle(clamp((r.bottom - 20 - e.clientY) / (r.height - 40), 0, 1) * ceiling); };
lever.addEventListener('pointerdown', (e) => { lever.setPointerCapture(e.pointerId); pull(e); }); lever.addEventListener('pointermove', (e) => { if (e.buttons) pull(e); });
if (matchMedia('(pointer: coarse)').matches) lever.style.display = 'block';

function restart() { flight.reset(); held = false; clock = 0; aim.active = false; aim.x = aim.y = 0; rig.fresh = true; jet.root.visible = true; jet.loose.visible = false; say(''); $('read').hidden = false; }
const axis = (a, b) => (a ? 1 : 0) - (b ? 1 : 0);
let last = 0, owed = 0, text = '';
function tick(now) {
  requestAnimationFrame(tick); if (held) { last = now; return; }
  const dt = Math.min(.1, (now - last) / 1000 || 0); last = now; owed += dt; clock += dt;
  // The stick is a point ahead of the aircraft that eases back to the path when it is let go of.
  if (aim.id == null && document.pointerLockElement !== canvas) { aim.x *= Math.exp(-dt * 2); aim.y *= Math.exp(-dt * 1.2); }
  const h = rig.heading + aim.x, e = clamp((flight.onGround ? 0 : rig.pitch) + aim.y, -1.3, 1.3); aim.direction.set(Math.sin(h) * Math.cos(e), Math.sin(e), -Math.cos(h) * Math.cos(e));
  const k = { pitch: axis(keys.ArrowDown || keys.KeyS, keys.ArrowUp || keys.KeyW), roll: axis(keys.ArrowRight || keys.KeyD, keys.ArrowLeft || keys.KeyA), yaw: axis(keys.KeyE, keys.KeyQ), throttle: axis(keys.ShiftLeft, keys.ControlLeft), brake: !!keys.KeyB || (flight.onGround && flight.landed), airbrake: !!keys.Space };
  while (owed >= 1 / 120) { flight.step(1 / 120, instructor.update(1 / 120, flight, aim, k)); owed -= 1 / 120; }
  if (flight.airborneTime > 6 && flight.gear && flight.position.y > 60 && flight.ias > 120 && matchMedia('(pointer: coarse)').matches) flight.gear = false;
  chase(dt); draw();
  const next = [Math.round(flight.ias * 2.23694), Math.round((flight.position.y - SEA) * 3.28084 / 10) * 10, Math.round(flight.throttle * 100)], joined = next.join();
  if (joined !== text) { text = joined; $('speed').textContent = next[0]; $('height').textContent = next[1]; $('power').textContent = next[2]; lever.firstElementChild.style.bottom = `${flight.throttle / ceiling * (lever.clientHeight - 40)}px`; lever.setAttribute('aria-valuenow', next[2]); }
  if (flight.crashed) say(phone ? 'Crashed. Tap to start again.' : 'Crashed. Press R to start again.');
}
canvas.addEventListener('click', () => { if (flight.crashed && phone) restart(); });

// ---- first frame, then the rest --------------------------------------------------------------------
window.slice = { pose, view, fly, measure, poses: Object.keys(POSES), flight, camera, land, renderer, shared, scene, banks, sea, jet, draw, restart, textures,
  resume() { restart(); }, grab: (type = 'image/png', quality = .95) => { draw(); return canvas.toDataURL(type, quality); } };
flight.reset(); chase(0); camera.updateMatrixWorld();
{ const stop = performance.now() + 60000; while (performance.now() < stop) { land.update(camera, renderer, 4); if (land.drawn.length && land.drawn.every((t) => +t.key[0] >= 3 || !t.used)) break; if (land.settled) break; await new Promise((r) => setTimeout(r, 5)); } }
draw(); window.slice.first = { ms: Math.round(performance.now()), bytes: bytes(), tiles: land.loaded };
say(''); $('read').hidden = false; requestAnimationFrame(tick);

const [houseData, plantData, atlas] = await Promise.all([fetch(data + 'houses.bin').then((r) => r.arrayBuffer()), fetch(data + 'plants.bin').then((r) => r.arrayBuffer()), picture(data + 'plants.webp')]);
houses = buildHouses(scene, houseData, { chimneys: TIER.chimneys });
for (const l of lamps) { scene.remove(l); l.geometry.dispose(); l.material.dispose(); }
lamps = buildLamps(scene, place, houses.lamps);
plants = buildPlants(scene, place.plants, plantData, atlas, TIER.plants);
window.slice.ready = true;
