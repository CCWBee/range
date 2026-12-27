// The page: loads the baked parts, flies the aircraft, frames it, and streams the rest of the island in.
// `window.slice.pose(name)` stages one of the fixed views; `window.slice.fly(seconds)` times a fixed path.
import * as THREE from '../../vendor/three.module.js';
import { Flight, groundHeight } from '../../physics.js';
import { Instructor } from '../../control.js';
import { SEA } from './glsl.js';
import { POSES, stage, frame } from './stage.js';
import { MOUNTS } from './mounts.js';
import { openPicture, openRenderer, TIERS, NEAR, FAR } from './picture.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, rad = THREE.MathUtils.degToRad;
const $ = (id) => document.getElementById(id), canvas = $('view'), say = (text) => { $('say').textContent = text; $('say').hidden = !text; };
const query = new URLSearchParams(location.search);
const phone = query.get('tier') === 'phone' || (!query.get('tier') && matchMedia('(pointer: coarse)').matches);

let renderer;
try { renderer = openRenderer(canvas); } catch (error) {
  if (error.missing) { say('This flight needs WebGL 2, which this browser has switched off or does not have. Turn on hardware acceleration in the browser settings, or open the page in a current version of Chrome, Edge, Firefox or Safari.'); error.said = true; }
  throw error;
}
const camera = new THREE.PerspectiveCamera(50, 16 / 9, NEAR, FAR), flight = new Flight(), instructor = new Instructor();
const picture = await openPicture(renderer, { camera, phone, finish: query.get('finish') });
const { jet, land, finish, light, shade, ground, clouds, sea, shared, scene, aloft, textures, cost, queue, level, plainly, settle, set, measure } = picture;
const ratio = () => Math.min(devicePixelRatio, TIERS[phone ? 'phone' : 'normal'].ratio);
function resize() { picture.resize(innerWidth, innerHeight, ratio()); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
const bytes = () => performance.getEntriesByType('resource').reduce((n, e) => n + (e.transferSize || e.encodedBodySize || 0), 0);
let clock = 0;
const draw = (dt = 0) => picture.draw({ flight, dt, clock });
// A view that stands still is drawn until the running picture has settled.
function photograph() { finish.cut?.(); for (let i = plainly ? 1 : 24; i > 0; i--) draw(); }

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

// ---- staged views ----------------------------------------------------------------------------------
let held = false;
const putAt = (p) => { stage(flight, p); rig.fresh = true; finish.cut?.(); }, look = (p) => frame(camera, flight, p);
// Holds one of the fixed views once everything it needs has arrived.
async function pose(name) {
  picture.blasts?.clear();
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
canvas.addEventListener('webglcontextlost', () => picture.lost());
canvas.addEventListener('webglcontextrestored', async () => {
  try { if (await picture.restore()) { draw(); picture.show(); } } catch (error) { console.error(error); say('The picture could not be brought back. Reload the page.'); }
});
// A free camera with no aircraft, for looking at the place from anywhere.
async function view(x, y, z, heading, tilt, fov = 50) {
  held = true; clock = 40; jet.root.visible = jet.loose.visible = false; camera.position.set(x, y, z); camera.rotation.set(rad(tilt), -rad(heading), 0, 'YXZ'); camera.fov = fov; camera.updateProjectionMatrix(); flight.reheat = 0;
  $('read').hidden = true; say(''); const settled = await settle(); photograph(); return { settled, ...measure() };
}

// ---- the timed path --------------------------------------------------------------------------------
const PATH = new THREE.CatmullRomCurve3([[250, 760, 5600], [330, 420, 3600], [-300, 120, 1900], [500, 20, 1380], [1500, -20, 1700], [2320, -15, 2790], [3150, 60, 2350], [2700, 170, 900], [1100, 110, 120], [60, 34, -420], [11, 26, -1100], [-260, 240, -2500]].map((p) => V3(...p)), false, 'centripetal');
// The harder one: through the cloud bank, low over La Corbiere and down a full approach to the runway.
const HARD = new THREE.CatmullRomCurve3([[130, 880, 9500], [-560, 900, 9050], [-900, 890, 8540], [-760, 800, 7500], [300, 420, 5200], [1700, 0, 3400], [2290, -26, 2560], [2250, -10, 1500], [3000, 60, 1300], [3300, 130, 2700], [2200, 170, 4300], [500, 165, 3900], [11, 105, 2400], [11, 45, 800], [11, 8, -420], [11, 5, -900], [11, 5, -1500]].map((p) => V3(...p)), false, 'centripetal');
const at = (list, k) => +[...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * k))].toFixed(2);
// Draws and waits for the picture to be finished, sixty times a second, and says where the time of each slow one went.
// One channel for every wait: a new one each time leaves so much to clear away that the clearing itself stops the page.
const bell = new MessageChannel(); let woken = null; bell.port1.onmessage = () => { const r = woken; woken = null; r?.(); };
const breathe = () => new Promise((r) => { woken = r; bell.port2.postMessage(0); });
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
async function hold(name, frames = 300, { pace, also } = {}) { if (Array.isArray(name)) await view(...name); else await pose(name); const r = await time(frames, () => { clock += 1 / 60; }, also ? (dt) => { draw(dt); also(); } : draw, pace); return { name, ...r }; }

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
function burst(kind, x, z) { const y = groundHeight(x, z), wet = y < SEA; picture.blasts?.start(wet ? 'water' : kind, V3(x, Math.max(y, SEA), z), clock); }
function fall(dt) {
  falling.age += dt; if (!falling.on) return; const b = jet.loose, v = falling.speed; v.y -= 9.81 * dt; v.multiplyScalar(1 - .012 * dt); b.position.addScaledVector(v, dt);
  b.quaternion.setFromRotationMatrix(falling.turn.lookAt(V3(), v, V3(0, 1, 0)));
  if (b.position.y <= Math.max(groundHeight(b.position.x, b.position.z), SEA)) { falling.on = b.visible = false; burst('soil', b.position.x, b.position.z); }
}
function restart() { falling.on = false; falling.next = 0; for (const s of jet.stores) s.visible = true; picture.blasts?.clear(); wrecked = false; flight.reset(); held = false; clock = 0; aim.active = false; aim.x = aim.y = 0; rig.fresh = true; finish.cut?.(); jet.root.visible = true; jet.loose.visible = false; say(''); $('read').hidden = false; }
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
    wrecked = true; const p = flight.position; if (p.y > Math.max(groundHeight(p.x, p.z), SEA) + 25) picture.blasts?.start('fuel', p, clock); else burst('fuel', p.x, p.z); jet.root.visible = false; } chase(dt); draw(dt); flight.position.copy(here); flight.attitude.copy(turned);
  const next = [Math.round(flight.ias * 2.23694), Math.round((flight.position.y - SEA) * 3.28084 / 10) * 10, Math.round(flight.throttle * 100)], joined = next.join();
  if (joined !== text) { text = joined; $('speed').textContent = next[0]; $('height').textContent = next[1]; $('power').textContent = next[2]; lever.firstElementChild.style.bottom = `${flight.throttle / ceiling * (lever.clientHeight - 40)}px`; lever.setAttribute('aria-valuenow', next[2]); }
  if (flight.crashed) say(phone ? 'Crashed. Tap to start again.' : 'Crashed. Press R to start again.');
}
canvas.addEventListener('click', () => { if (flight.crashed && phone) restart(); });

// ---- first frame, then the rest --------------------------------------------------------------------
window.slice = { pose, view, follow, film, fly, set, trial, light, shade, ground, photograph, get blasts() { return picture.blasts; }, clock: () => clock, release, hold, blank, measure, poses: Object.keys(POSES), flight, camera, land, renderer, shared, scene, aloft, finish, clouds, sea, jet, draw, restart, textures,
  resume() { restart(); }, grab: (type = 'image/png', quality = .95) => { draw(); return canvas.toDataURL(type, quality); } };
flight.reset(); chase(0); camera.updateMatrixWorld();
await picture.opening();
draw(); window.slice.first = { ms: Math.round(performance.now()), bytes: bytes(), tiles: land.loaded };
say(''); $('read').hidden = false; requestAnimationFrame(tick);
await picture.rest(); await picture.linger(); window.slice.ready = true;
