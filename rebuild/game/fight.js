// What the fight looks like: tracers, missiles, bombs, bursts, fire, wrecks and what is flown at.
//
// The simulation decides in `effects` and `engagement` and this only reads them:
//   effects.shots, bombs, blasts, debris, targets, playerWreck      engagement.airTargets, missiles
// Each mesh in those lists lives in a scene that is never drawn; its position and turn are where the thing is. Models are in
// enemies.js and bodies.js; smoke, flame and points of light in smoke.js. Everything is made in `loadFight`, before the
// picture warms its shaders, and nothing afterwards.
import * as THREE from '../../vendor/three.module.js';
import { groundHeight } from '../../physics.js';
import { SEA, seeded } from '../picture/glsl.js';
import { Enemy, loadEnemies } from './enemies.js';
import { Bodies, drawnGround, drawnOver, openThings } from './bodies.js';
import { Burns } from './ground.js';
import { Flames, Glints, Smoke, loadSmoke } from './smoke.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, NONE = V3();

// Smoke that is laid as something goes, in the terms of smoke.json: along the path of a wreck, over a fire, behind a motor.
const OILY = { shapes: [3, 4, 1], at: [.2, .1], life: [4.2, 6.6], size: [1.0, 5.6, 2.4], speed: [.5, .5], drag: .9, lift: 1.1, fall: 0, dark: [.024, .023, .024], fire: [3.6, .05], wear: .8, thick: 1.8 };
const THIN = { shapes: [3, 4, 8], at: [.1, .1], life: [1.8, 2.8], size: [.55, 2.6, 1.1], speed: [.3, .2], drag: 1, lift: .3, fall: 0, dark: [.085, .083, .085], fire: [0, 1], wear: .85, thick: 1.0 };
const COLUMN = { shapes: [3, 4, 1], at: [1.0, 1.6], life: [5, 8], size: [1.5, 8.5, 3.4], speed: [.8, 5.2], drag: .5, lift: 4.6, fall: 0, dark: [.022, .021, .022], fire: [1.4, .2], wear: .8, thick: 1.6 };
const SCRAP = { shapes: [3, 8], at: [0, 0], life: [1.2, 2.2], size: [.3, 1.3, .8], speed: [.2, .2], drag: 1, lift: .4, fall: 0, dark: [.04, .038, .038], fire: [1.6, .05], wear: .9, thick: 1.1 };
const STEAM = { shapes: [8, 7, 4], at: [2.2, .4], life: [2.0, 3.6], size: [1.6, 6.5, 1.4], speed: [1.4, 2.6], drag: .8, lift: 1.6, fall: 0, dark: [.20, .21, .23], fire: [0, 1], wear: .95, thick: .75 };
const TYRE = { shapes: [8, 7], at: [.3, .2], life: [.8, 1.5], size: [.5, 2.4, .6], speed: [1.6, .8], drag: 1.6, lift: .3, fall: 0, dark: [.34, .35, .37], fire: [0, 1], wear: .95, thick: .7 };
// Turf and wet earth thrown up from off the runway.
const TURF = { shapes: [6, 8, 7], at: [.6, .3], life: [.7, 1.6], size: [.5, 2.8, .9], speed: [2.4, 3.6], drag: 1.3, lift: 0, fall: 5, dark: [.125, .1, .062], fire: [0, 1], wear: .9, thick: .9 };
// A burst in the air: fire thrown every way, black smoke through it, and no ground under it.
const AIR = { lasts: 6, parts: [
  { name: 'fireball', shapes: [0, 1, 2], count: 13, at: [1.6, .4], when: [0, .06], life: [.8, 1.7], size: [1.5, 6.0, .28], speed: [12, 9], drag: 2.6, lift: 1.5, fall: 0, dark: [.03, .027, .025], fire: [30, .22], wear: .8, thick: 1.9 },
  { name: 'smoke', shapes: [3, 4, 1], count: 15, at: [2.0, .6], when: [.05, .5], life: [2.6, 4.6], size: [2.0, 7.5, 1.0], speed: [7, 5], drag: 1.3, lift: 1.0, fall: 0, dark: [.024, .022, .023], fire: [6, .22], wear: .85, thick: 1.7 },
] };

// The shared recipes were drawn to be seen from a few hundred metres. From the hit camera their tall upright pictures show as
// slabs, so the same parts are thrown here with rounder ones among them.
const near = (blasts) => { const change = (name, part, shapes) => ({ ...blasts[name], parts: blasts[name].parts.map((p) => (p.name === part ? { ...p, shapes, upright: false } : p)) }); return { ...blasts, soil: change('soil', 'thrown earth', [5, 6, 5, 6, 2]), water: change('water', 'column', [10, 3, 11, 4, 2]) }; };

// What comes off the player's aircraft when it is lost.
const TORN = ['jet_canard_l', 'jet_canard_r', 'jet_elevon_r', 'jet_slat_l', 'jet_rudder'];

export async function loadFight(picture, { phone = false } = {}) {
  const off = typeof location !== 'undefined' && new URLSearchParams(location.search).get('fight') === 'off';
  // With no graphics card behind the picture there is nothing to draw to, and the simulation wants none of this.
  if (!picture.renderer || off) return new Fight(picture, { phone });
  const [enemies, things, info] = await Promise.all([loadEnemies(picture.renderer, { phone, textures: picture.textures, later: picture.later }), openThings(), loadSmoke(new URL('../shared/ground/', import.meta.url).href)]);
  return new Fight(picture, { phone, enemies, things, info: { ...info, blasts: { ...near(info.blasts), air: AIR } } });
}

export class Fight {
  // Solid things go into `picture.scene`, smoke and flame into `picture.aloft`, small lamps into `picture.points`. Whatever
  // moves as a body is also given to `picture.finish.add(object, { moves: true })`.
  constructor(picture, { phone = false, enemies = null, things = null, info = null }) {
    this.picture = picture; this.phone = phone; this.game = null; this.now = { stepped: false, lag: 0, hitFlash: 0 }; this.time = 0; this.off = false; // `off` hides all of it and forgets nothing, to time a frame with and without
    this.drawing = !!enemies; if (!this.drawing) return;
    const finish = picture.plainly ? null : picture.finish; this.models = enemies;
    this.enemies = Object.fromEntries(Object.entries(enemies).map(([asset, model]) => [asset, new Enemy(picture.scene, model, { finish })])); this.bodies = new Bodies(picture, things, { phone });
    this.smoke = new Smoke(picture.aloft, info, { most: phone ? 130 : 420, share: phone ? .38 : 1 }); this.flames = new Flames(picture.aloft, { most: phone ? 40 : 96, octaves: phone ? 2 : 3 }); this.glints = new Glints(picture.points, { most: phone ? 180 : 420 });
    this.burns = new Burns(picture.scene, (x, z, among) => drawnGround(picture.land, x, z, among), { most: phone ? 8 : 9, over: (x, z, reach, out) => drawnOver(picture.land, x, z, reach, out) });
    const level = picture.jet.levels.near || picture.jet.levels.mid; this.pieces = TORN.filter((n) => level.hinges[n]).map((name) => { const from = level.hinges[name].hinge, body = from.clone(true); body.visible = false; if (finish?.add) finish.add(body, { moves: true }); picture.scene.add(body); return { name, from, body, velocity: V3(), spin: V3(), burn: 0 }; });
    this.dice = seeded(23); this.sparks = []; this.flashes = []; this.rounds = []; this.trails = new Map(); this.known = new WeakSet(); this.a = V3(); this.b = V3(); this.c = V3(); this.touching = true;
  }

  // Once, when the simulation exists: { effects, engagement, flight, aircraft }.
  begin(game) {
    this.game = game; if (!this.drawing) return; this.bodies.begin(game.effects.targets);
    for (const t of game.engagement.airTargets) this.enemies[t.route.asset]?.mark(t.mesh);
  }
  // A new sortie, or a staged view: whatever is left in the air goes. It comes just before the simulation's own reset, and once before `begin`.
  reset() {
    if (!this.drawing) return; this.smoke.clear(); this.sparks.length = this.flashes.length = this.rounds.length = 0; this.trails.clear(); this.touching = true; this.bodies.hide(); this.burns.hide(); this.mend(); for (const e of Object.values(this.enemies)) e.hide();
  }
  // First in every frame. `lag` is the seconds between the moment drawn and the last step; positions are already set back by it.
  frame(now) { this.now = now; }

  // ---- what has just happened ------------------------------------------------------------------------
  // How high something is over the ground or the sea, and which of them it is.
  under(p) { const g = groundHeight(p.x, p.z), wet = g < SEA; return { wet, floor: wet ? SEA : g, high: p.y - (wet ? SEA : g) }; }
  spray(at, n, speed, carry = NONE, life = 1) {
    const r = this.dice, most = this.phone ? 60 : 170; for (let i = 0; i < n * (this.phone ? .4 : 1) && this.sparks.length < most; i++) { const a = r() * 6.283, u = r() * 2 - .7, w = Math.sqrt(Math.max(0, 1 - u * u)), v = speed * (.35 + .65 * r()); this.sparks.push({ x: at.x, y: at.y, z: at.z, vx: Math.cos(a) * w * v + carry.x, vy: u * v + carry.y, vz: Math.sin(a) * w * v + carry.z, age: 0, life: life * (.4 + .9 * r()) }); }
  }
  // The same moment often brings two bursts, the weapon's and what it hit; the larger one is drawn.
  bursts(blasts, targets) {
    const fresh = blasts.filter((b) => !this.known.has(b)); for (const b of fresh) this.known.add(b); const drawn = [];
    for (const b of fresh.sort((p, q) => q.strength - p.strength)) if (!drawn.some((d) => d.position.distanceTo(b.position) < 12)) { drawn.push(b); this.burst(b, targets); }
  }
  burst(b, targets) {
    const { wet, floor, high } = this.under(b.position), low = high < 12, k = Math.sqrt(b.strength), at = b.position.clone(); let flash = 1;
    const struck = low && targets.find((t) => t.destroyed && t.position.distanceTo(at) < (t.ship ? 40 : 14)), foot = V3(at.x, floor, at.z);
    if (low && wet && !struck?.ship) { this.smoke.burst('water', foot, { scale: k * (this.crashed(at) ? 1.9 : 1.15) }); flash = .45; }
    else if (low && !wet) {
      this.smoke.burst('soil', foot, { scale: k * 1.45, floor }); if (struck || this.crashed(at)) this.smoke.burst('fuel', foot, { of: ['fireball', 'oily smoke'], until: 1.3, scale: k * (this.game.effects.playerWreck && this.crashed(at) ? 1.3 : .85), foot, kindled: 5, floor });
    } else if (struck) this.smoke.burst('fuel', at.setY(floor + 7), { of: ['fireball', 'oily smoke'], until: 1.6, scale: k * 1.25, foot: at.clone(), kindled: 5 });
    else this.smoke.burst('air', at, { scale: k * .82, carry: b.velocity, hold: .55, foot: null, floor: low ? floor : -Infinity });
    this.flashes.push({ at, carry: b.velocity.clone(), age: 0, size: 13 * k, power: flash }); this.spray(at, 34 * b.strength + 6, 34 * k, b.velocity.clone().multiplyScalar(.85), 1.1);
  }
  // Whether an aircraft came down there: it brings its own fuel, where a bomb throws only earth.
  crashed(at) { const { engagement, effects } = this.game, w = effects.playerWreck; return engagement.airTargets.some((t) => t.impacted && t.position.distanceTo(at) < 30) || !!w && w.position.distanceTo(at) < 30; }
  // Rounds that are gone since the last frame, and were not old, have hit something where they were last.
  impacts({ shots }, air) {
    for (const s of this.rounds) if (!shots.includes(s) && s.age < 2.95) {
      const { wet, floor, high } = this.under(s.position); if (high < 2) { this.smoke.burst('gun', V3(s.position.x, floor, s.position.z), { scale: 1.25, thin: .9, of: wet ? ['spurt', 'puff'] : null }); continue; }
      const t = air.find((o) => o.position.distanceTo(s.position) < 40); this.spray(s.position, 7, 16, t ? (t.destroyed ? t.fall : t.velocity) : NONE, .5); this.flashes.push({ at: s.position.clone(), carry: t ? t.velocity.clone() : NONE, age: .03, size: 1.6, power: .5 });
    }
    this.rounds.length = 0; for (const s of shots) this.rounds.push(s);
  }

  // ---- what goes on burning --------------------------------------------------------------------------
  // Smoke laid along the way something has come, in lengths that meet end to end at any speed. The newest length is drawn out
  // to where the thing is now in every frame, so the trail never starts short of it.
  trail(key, part, at, dt, { every = .05, scale = 1, carry = NONE, foot = null, kindled = 0, thick = part.thick, floor = -Infinity, over = .72 } = {}) {
    let t = this.trails.get(key); if (!t) { this.trails.set(key, t = { last: at.clone(), run: 0, used: this.time, now: null }); return; }
    t.used = this.time; if (!(dt > 0)) return; t.run += dt; const way = this.c.copy(at).sub(t.last); if (way.length() > 300) { t.last.copy(at); t.now = null; return; }
    const s = t.now ||= this.smoke.puff(part, t.last, { scale, carry, foot, kindled, thick, floor, lay: [0, 0, 0] });
    s.x = t.last.x + way.x / 2; s.y = t.last.y + way.y / 2; s.z = t.last.z + way.z / 2; s.lay[0] = way.x * over; s.lay[1] = way.y * over; s.lay[2] = way.z * over;
    if (t.run >= (this.phone ? every * 2.4 : every)) { t.run = 0; t.last.copy(at); t.now = null; }
  }
  // Flames torn back off something moving: `at` in the world, `flow` the air past it, `size` about the width of the fire.
  torn(at, flow, size, seed, { strength = 1, white = 0, long = 1, tongues = 2 } = {}) {
    const v = flow.length(), back = v > 1 ? 1 / v : 0, reach = size * (1.7 + Math.min(3.6, v * .022)) * long, sway = Math.min(1, v / 60);
    for (let i = 0; i < tongues; i++) {
      const s = seed + i * 1.7, w = size * (.62 - .12 * i), beat = .86 + .14 * Math.sin(this.time * (9 + i * 3.1) + s * 4), k = reach * beat * (1 - .28 * i);
      this.flames.add(at.x + Math.sin(s * 5) * size * .16 * i, at.y + Math.cos(s * 7) * size * .16 * i, at.z, w, flow.x * back * k * sway + .3 * size * Math.sin(s + this.time * 3), flow.y * back * k * sway + k * (1 - sway * .82), flow.z * back * k * sway + .3 * size * Math.cos(s * 2 + this.time * 2.6), { seed: s, strength: strength * (1 - .12 * i), white, quick: 1.5 + sway * 2.2 });
    }
  }
  // A fire on the ground or a deck: tongues of several heights from one bed, leaning with the wind, and its column of smoke.
  hearth(key, at, size, dt, { strength = 1, seed = 0, floor = -Infinity, smoke = true, tongues = this.phone ? 5 : 10, wide = .62 } = {}) {
    for (let i = 0; i < tongues; i++) {
      const s = seed + i * 2.13, a = i * 2.39996 + seed, r = size * wide * Math.sqrt(i / tongues), beat = .78 + .22 * Math.sin(this.time * (5 + 1.3 * (i % 4)) + s * 3) * Math.sin(this.time * 2.3 + s), high = size * (2.7 - 1.3 * i / tongues) * beat * (.45 + .55 * strength);
      this.flames.add(at.x + Math.cos(a) * r, at.y - size * .06, at.z + Math.sin(a) * r, size * (.62 - .2 * i / tongues), high * .10, high, -high * .24, { seed: s, strength: Math.min(1.05, .35 + .7 * strength), white: -1, quick: 1.35 });
    }
    this.glints.add(at.x, at.y + size * 2.1, at.z, size * 2.3, .085 * strength, .032 * strength, .007 * strength, { halo: 1 });
    if (smoke) this.column(key, at, size, dt, { floor, foot: at.clone(), kindled: 4 * strength });
  }
  column(key, at, size, dt, { floor = -Infinity, foot = null, kindled = 0, thin = 1 } = {}) {
    let t = this.trails.get(key); if (!t) this.trails.set(key, t = { last: at.clone(), run: 0, used: this.time }); t.used = this.time; t.run += dt; const every = (this.phone ? .34 : .15) / thin;
    while (t.run >= every) { t.run -= every; const a = this.dice() * 6.283, r = Math.sqrt(this.dice()) * .7; this.smoke.puff(COLUMN, at, { away: [Math.cos(a) * r, Math.sin(a) * r], push: .7 + .5 * this.dice(), scale: size * .52, foot, kindled, floor, thick: COLUMN.thick * (thin < 1 ? .7 : 1) }); }
  }

  // An aircraft that is hurt, falling or down, with its fires where its model says it burns.
  burning(t, enemy, dt) {
    const { fires } = enemy.manifest.attachments, { death } = t.route, size = 1.15 * death.flame + .35, blaze = enemy.state.blaze.value; blaze.w = 0; if (!t.mesh.visible) return;
    const spot = (i, o) => o.fromArray(fires[i % fires.length]).applyQuaternion(t.mesh.quaternion).add(t.mesh.position);
    if (!t.destroyed) {
      if (t.hp >= t.maxHp * .5) return; const at = spot(fires.length - 1, this.a);
      this.torn(at, this.b.copy(t.velocity).negate(), size * .55, 3, { strength: .8 }); this.trail(t, THIN, at, dt, { scale: size * 1.15, carry: t.velocity.clone().multiplyScalar(.12) }); blaze.set(at.x, at.y, at.z, 1.2); return;
    }
    if (t.impacted) { const { floor } = this.under(t.position), at = this.a.copy(t.position).setY(floor + .1), k = clamp(1.25 - t.age * .02, .3, 1); this.hearth(t, at, size * 1.7, dt, { strength: k, floor }); blaze.set(at.x, at.y + 1.5, at.z, 5 * k); if (!this.under(t.position).wet) this.burns.light(this.burns.mark(t, at, 9 + size * 2), at.x, at.y + 3, at.z, 4 * k, k); return; }
    const flow = V3().copy(t.fall).negate(), n = Math.min(fires.length, 3), grown = clamp(t.age / .5, .3, 1);
    for (let i = 0; i < n; i++) this.torn(spot(i, this.a), flow, size * (i ? .72 : 1.05) * grown, i * 2.9, { tongues: this.phone ? 1 : i ? 2 : 3 });
    const at = spot(0, this.a); this.trail(t, OILY, at, dt, { every: .035, scale: size * .95, carry: t.fall.clone().multiplyScalar(.2) }); this.glints.add(at.x, at.y, at.z, size * 5, .16, .06, .012);
    blaze.set(at.x, at.y + size * .4, at.z, 2.6 * size + 60 * Math.exp(-t.age * 9));
  }

  // Before the solid scene is drawn. `clock` runs on while the game is paused; `now.stepped` says whether it did.
  update({ flight, camera, dt }) {
    if (!this.drawing || !camera || !this.game) return; const { effects, engagement } = this.game, { lag } = this.now, on = this.now.stepped ? dt : 0, { smoke, flames, glints } = this; this.time += on;
    if (this.picture.blasts) { const { a, b } = this.picture.blasts.mesh.material.uniforms; smoke.sheets(a.value, b.value); }
    if (this.off) { for (const o of [smoke.mesh, flames.mesh, glints.mesh]) o.visible = false; this.bodies.hide(true); this.burns.cover(); for (const e of Object.values(this.enemies)) for (const g of [e.root, ...Object.values(e.loose)]) g.visible = false; return; }
    smoke.step(on); this.burns.begin(); flames.begin(this.time); glints.begin(); this.bursts(effects.blasts, effects.targets); this.impacts(effects, engagement.airTargets);

    for (const t of engagement.airTargets) { const e = this.enemies[t.route.asset]; if (!e) continue; e.update(t, camera, on, t.destroyed); this.burning(t, e, on); if (!t.destroyed && t.mesh.visible) this.lamps(t, e); }
    this.bodies.update(this.game, lag, on);
    effects.targets.forEach((t, i) => {
      const lit = this.bodies.lit(t); for (const l of lit) l.w = 0; if (!t.destroyed) return;
      if (t.ship) { const k = clamp(t.sinkTime / 1.2, .2, 1); [[0, 3.4, -14, 3.6], [1, 3, 1, 2.8], [0, 7.5, 16, 3.2]].slice(0, this.phone ? 2 : 3).forEach(([x, y, z, s], j) => this.hearth(`ship${j}`, this.a.set(x, y, z).applyQuaternion(t.mesh.quaternion).add(t.mesh.position), s, on, { strength: k, seed: j * 3, smoke: j !== 1, tongues: this.phone ? 3 : 5 })); for (const l of lit) l.set(t.mesh.position.x, t.mesh.position.y + 6, t.mesh.position.z - 12, 9); return; }
      const age = t.respawnTime || 0, k = clamp(age < 16 ? 1 : 1.2 - (age - 16) * .06, 0, 1), at = this.a.copy(t.position); at.y += .35 + this.bodies.lift(t); const burn = this.burns.mark(t, at, 9); if (k > .12) { this.hearth(t, at, 1.45, on, { strength: k, seed: i, floor: t.position.y, wide: 1.15 }); this.burns.light(burn, at.x, at.y + 2.2, at.z, 3.6 * k * (.9 + .1 * Math.sin(this.time * 13) * Math.sin(this.time * 7.1)), k); for (const l of lit) l.set(at.x + .6, at.y + 1.6, at.z + .8, 3.5 * k); } else this.column(t, at, 1.5, on, { floor: t.position.y, thin: .5 });
    });
    for (const p of effects.pits) if (!this.under(p.position).wet) this.burns.mark(p, p.position, p.size * .62, 1);
    this.loose(effects.debris, lag, on); this.weapons(engagement.missiles, effects.shots, lag, on, flight, effects.bombs); this.wreck(effects.playerWreck, flight, on); this.wheels(flight, on); this.lights(on, engagement.airTargets);
    for (const [key, t] of this.trails) if (this.time - t.used > 1) this.trails.delete(key);
    this.burns.end(camera.position); smoke.place(camera); flames.end(camera); glints.end();
  }

  // Lamps on the wings and tail, and the beacons, which wink.
  lamps(t, e) {
    const { wingtip_lights: tips = [], tail_light: tail, beacons = [] } = e.manifest.attachments, put = (p, r, g, b, k, wide = .10) => { const o = this.a.fromArray(p).applyQuaternion(t.mesh.quaternion).add(t.mesh.position); this.glints.add(o.x, o.y, o.z, wide * 3, r * k, g * k, b * k, { least: 1.6 }); };
    tips.forEach((p) => (p[0] > 0 ? put(p, .1, 1, .35, .5) : put(p, 1, .08, .04, .55))); if (tail) put(tail, 1, .9, .75, .4);
    const wink = (this.time * .9 + t.route.phase) % 1; beacons.forEach((p, i) => { const k = Math.exp(-(((wink + i * .5) % 1) * 9)); if (k > .03) put(p, 1, .12, .06, 1.6 * k, .18); });
  }
  // Parts and scraps thrown off, burning for as long as they do.
  loose(debris, lag, dt) {
    for (const e of Object.values(this.enemies)) for (const g of Object.values(e.loose)) g.visible = false;
    for (const p of debris) {
      const at = this.a.copy(p.mesh.position).addScaledVector(p.velocity, -lag), part = p.mesh.userData.breakaway;
      if (part) for (const e of Object.values(this.enemies)) { const g = e.loose[p.mesh.name]; if (g) { g.visible = true; g.position.copy(at); g.quaternion.copy(p.mesh.quaternion); } }
      if (!(p.burn > 0)) continue; const size = part ? .85 : .34 * p.mesh.scale.x; this.torn(at, this.b.copy(p.velocity).negate(), size, p.spin.x, { tongues: part && !this.phone ? 2 : 1, strength: Math.min(1, p.burn) }); this.trail(p, SCRAP, at, dt, { every: .06, scale: part ? 2 : 1, carry: p.velocity.clone().multiplyScalar(.15) });
    }
  }
  weapons(missiles, shots, lag, dt, flight, stores) {
    const puff = this.smoke.info.blasts.missile.parts.find((p) => p.every);
    // Pool the exhaust with the other effects. A round still dropping clear has no plume.
    for (const m of stores) {
      if (!m.burning) continue;
      const back = this.b.copy(m.velocity).normalize().negate();
      const at = this.a.copy(m.position).addScaledVector(back, .855);
      const length = 1.65 + .15 * Math.sin(this.time * 71);
      this.flames.add(at.x, at.y, at.z, .15, back.x * length, back.y * length, back.z * length, { seed: 3, strength: 1, white: .8, quick: 7 });
      this.glints.add(at.x, at.y, at.z, .43, .95, .59, .29, { least: 1.4 });
      this.trail(m, puff, at.addScaledVector(back, .75), dt, { every: .065, scale: .56, thick: .65, over: .65 });
    }
    for (const m of missiles) {
      const way = this.b.copy(m.velocity).normalize(), at = V3().copy(m.position).addScaledVector(way, -1.45), lit = m.age < 6;
      if (!this.trails.has(m)) { this.flashes.push({ at: at.clone(), carry: m.velocity.clone(), age: .02, size: 3, power: .6 }); for (let i = 0; i < 5; i++) this.smoke.puff(THIN, at, { scale: 1.5, carry: m.velocity.clone().multiplyScalar(.5 - i * .09), hold: 2, wait: i * .02 }); }
      if (!lit) continue; const k = m.age < 1.5 ? 1 : .7, back = way.clone().multiplyScalar(-1), beat = .9 + .1 * Math.sin(this.time * 71);
      this.flames.add(at.x, at.y, at.z, .26 * k, back.x * 3.4 * k * beat, back.y * 3.4 * k * beat, back.z * 3.4 * k * beat, { seed: 1, strength: 1.1, white: .75, quick: 7 }); this.glints.add(at.x + back.x * .5, at.y + back.y * .5, at.z + back.z * .5, .62 * k, 1.1 * k, .66 * k, .34 * k, { least: 1.9 });
      this.trail(m, puff, at.addScaledVector(back, 1.6), dt, { every: .05, thick: 1.0, over: .62 });
    }
    for (const s of shots) {
      const x = s.position.x - s.velocity.x * lag, y = s.position.y - s.velocity.y * lag, z = s.position.z - s.velocity.z * lag, k = -.011 * Math.min(1, s.age / .011);
      this.glints.add(x, y, z, .24, 2.6, 1.35, .45, { tail: [s.velocity.x * k, s.velocity.y * k, s.velocity.z * k], least: 1.35 });
      if (s.age - lag < .03) { const v = flight.velocity; this.glints.add(x, y, z, 1.5, 1.7, 1.0, .42); this.torn(this.a.set(x, y, z), this.b.copy(s.velocity).sub(v), .42, s.velocity.x, { white: .3, long: .55, tongues: 1 }); }
    }
  }
  // The player's own aircraft, once it is lost.
  wreck(w, flight, dt) {
    if (!w) { if (this.lost_) this.mend(); return; } if (this.lost_ !== w) { this.mend(); this.lost_ = w; this.tear(w); }
    const at = V3(0, .3, 2.4).applyQuaternion(flight.attitude).add(flight.position), { wet, floor, high } = this.under(flight.position), k = clamp(1.2 - w.age * .012, .35, 1), speed = w.velocity.length(), low = high < 6, { singed, ember, blaze } = this.picture.jet.scorched;
    singed.value = clamp(.55 + w.age * 1.6, 0, 1); ember.value = wet && low ? ember.value * Math.exp(-dt * 3) : Math.exp(-w.age * .05); blaze.value.w = 0; this.tumble(dt); if (low) w.wake = (w.wake ?? 0) + speed * dt;
    if (wet && low) {
      // It strikes along the top of the water, throwing up a wall of it at each touch, and stops in its own steam with nothing alight.
      if (speed > 12 && w.wake > 9) { w.wake = 0; this.smoke.burst('water', V3(flight.position.x, SEA, flight.position.z), { scale: .26 + Math.min(.62, speed / 300), carry: w.velocity.clone().multiplyScalar(.45) }); }
      if (w.age < 7) for (w.steam = (w.steam || 0) + dt; w.steam > .12; w.steam -= this.phone ? .3 : .12) { const a = this.dice() * 6.283; this.smoke.puff(STEAM, at.setY(SEA), { away: [Math.cos(a), Math.sin(a)], carry: w.velocity.clone().multiplyScalar(.3), floor: SEA }); }
      return;
    }
    if (low && speed > 6 && w.wake > 9) { w.wake = 0; this.smoke.burst('gun', V3(flight.position.x, floor, flight.position.z), { scale: 1.1 + speed / 75, thin: .6, carry: w.velocity.clone().multiplyScalar(.4) }); }
    if (low && speed < 25) {
      at.setY(floor + .1); this.hearth(w, at, 2.6, dt, { strength: k, floor, wide: 1.2 }); blaze.value.set(at.x, at.y + 2.4, at.z, 6 * k); if (speed < 4) this.burns.light(this.burns.mark(w, at, 14), at.x, at.y + 3.5, at.z, 5.5 * k, k); return;
    }
    const flow = w.velocity.clone().negate(); this.torn(at, flow, 1.9, 5, { tongues: this.phone ? 3 : 5, white: -.6 }); this.torn(V3(-2.2, .2, .8).applyQuaternion(flight.attitude).add(flight.position), flow, 1.1, 9, { white: -.6 });
    this.trail(w, OILY, at, dt, { every: .045, scale: 1.7, carry: w.velocity.clone().multiplyScalar(.2), floor }); blaze.value.set(at.x, at.y + 1.2, at.z, 6);
  }
  // The parts that tear off go on ahead, tumble along the ground and burn a while; in the sea they are gone at once.
  tear(w) {
    const r = this.dice; for (const p of this.pieces) {
      p.from.updateWorldMatrix(true, false); p.from.matrixWorld.decompose(p.body.position, p.body.quaternion, p.body.scale); p.body.visible = true; p.burn = 1.5 + r() * 3; p.velocity.copy(w.velocity).multiplyScalar(.25 + .5 * r()).add(V3((r() - .5) * 34, 9 + r() * 17, (r() - .5) * 34)); p.spin.set(r() - .5, r() - .5, r() - .5).multiplyScalar(16); this.on(p.name, false);
    }
  }
  tumble(dt) {
    for (const p of this.pieces) {
      if (!p.body.visible) continue; const at = p.body.position, v = p.velocity; if (dt) {
        p.burn -= dt; v.y -= 9.81 * dt; v.multiplyScalar(Math.exp(-dt * .25)); at.addScaledVector(v, dt); const { wet, floor } = this.under(at);
        if (at.y < floor + .25) {
          if (wet) { this.smoke.burst('gun', V3(at.x, floor, at.z), { scale: 2.6, of: ['spurt', 'puff'] }); p.body.visible = false; continue; }
          at.y = floor + .25; v.set(v.x * .72, Math.abs(v.y) * .28, v.z * .72); p.spin.multiplyScalar(.6); if (v.length() < 1.5) { v.set(0, 0, 0); p.spin.set(0, 0, 0); }
        }
        const turn = p.spin.length(); if (turn > .01) p.body.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(this.c.copy(p.spin).divideScalar(turn), turn * dt)).normalize();
      }
      if (p.burn > 0) { this.torn(at, this.b.copy(v).negate(), .7, p.spin.x, { tongues: 1, strength: Math.min(1, p.burn), white: -.5 }); this.trail(p, SCRAP, at, dt, { every: .06, scale: 1.5, over: 1.05, carry: v.clone().multiplyScalar(.15) }); }
    }
  }
  on(name, shown) { for (const { hinges } of Object.values(this.picture.jet.levels)) if (hinges[name]) hinges[name].hinge.visible = shown; }
  // The aircraft as it was, for a new sortie.
  mend() { this.lost_ = null; const { singed, ember, blaze } = this.picture.jet.scorched; singed.value = ember.value = blaze.value.w = 0; for (const p of this.pieces) { p.body.visible = false; this.on(p.name, true); } }
  // Rubber on the runway as the wheels meet it.
  wheels(flight, dt) {
    if (!dt) return; const down = flight.legs.some((l) => l.contact); if (down && !this.touching && Math.hypot(flight.velocity.x, flight.velocity.z) > 30 && !flight.crashed) for (const leg of flight.spec.gear.legs.slice(1)) { const at = V3(leg.x, 0, leg.z).applyQuaternion(flight.attitude).add(flight.position); at.y = groundHeight(at.x, at.z) + .2; for (let i = 0; i < 5; i++) this.smoke.puff(TYRE, at, { away: [this.dice() - .5, this.dice() - .5], wait: i * .03, carry: flight.velocity.clone().multiplyScalar(.12) }); }
    this.touching = down;
    // Skin along the tarmac throws sparks behind it, harder pressed the more of them; skin or a wheel on grass throws up earth.
    const fast = Math.hypot(flight.velocity.x, flight.velocity.z); this.scraped = Math.min(.12, (this.scraped || 0) + dt); if (this.scraped < .045 || flight.crashed || fast < 6) return; const n = Math.min(1, fast / 60); this.scraped = 0;
    for (const s of flight.scrapes) if (s.contact && s.load > 0) {
      const at = s.at.clone(); at.y = groundHeight(at.x, at.z) + .08; const pressed = Math.min(1, .35 + s.load / 60000);
      if (s.paved) this.spray(at, 9 * n * pressed + 1, 5 + 7 * n, flight.velocity.clone().multiplyScalar(.55), .55); else this.turf(at, flight, 2, n);
    }
    flight.legs.forEach((l, i) => { if (!l.contact || l.paved || flight.scrapes[i].contact) return; const leg = flight.spec.gear.legs[i], at = V3(leg.x, 0, leg.z).applyQuaternion(flight.attitude).add(flight.position); at.y = groundHeight(at.x, at.z) + .1; this.turf(at, flight, 1, n); });
  }
  turf(at, flight, many, n) { for (let i = 0; i < many; i++) if (!this.phone || this.dice() < .75) this.smoke.puff(TURF, at, { away: [this.dice() - .5, this.dice() - .5], scale: .6 + .5 * n, carry: flight.velocity.clone().multiplyScalar(.2) }); }
  // Flashes and sparks.
  lights(dt, air) {
    let n = 0; for (const f of this.flashes) {
      const k = Math.exp(-f.age * 24) * f.power, s = f.size * (.55 + .45 * Math.min(1, f.age * 14)); if (k > .02) { this.glints.add(f.at.x, f.at.y, f.at.z, s, 1.15 * k, .66 * k, .27 * k); this.flashes[n++] = f; }
      for (const t of air) { const l = this.enemies[t.route.asset]?.state.blaze.value; if (l && f.size > 6 && k > .05 && t.position.distanceTo(f.at) < 40) { l.set(f.at.x, f.at.y, f.at.z, Math.max(l.w, 70 * k)); } }
      f.age += dt; f.at.addScaledVector(f.carry, dt);
    } this.flashes.length = n; n = 0;
    for (const s of this.sparks) {
      if (dt) { s.age += dt; const slow = Math.exp(-dt * .5); s.vx *= slow; s.vy = s.vy * slow - 9.81 * dt; s.vz *= slow; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; } if (s.age >= s.life) continue; this.sparks[n++] = s;
      const k = 1 - s.age / s.life, back = -.022; this.glints.add(s.x, s.y, s.z, .05, 2.2 * k, .95 * k * (.4 + .6 * k), .22 * k * k, { tail: [s.vx * back, s.vy * back, s.vz * back], least: .75 });
    } this.sparks.length = n;
  }

  // Between the solid scene and what hangs in the air, with the picture of distances in metres.
  behind(depth) { if (this.drawing) { this.smoke.behind(depth); this.flames.behind(depth); } }
  // Every picture and shape here is one three.js sends again by itself once the context is back.
  lost() {}
  async restore() {}
}
