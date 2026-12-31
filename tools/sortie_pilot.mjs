// A pilot for the played sortie (tools/qa_sortie.mjs): it looks at where things are, as a player looks at the screen, and answers with
// what a hand can do: a direction to steer for, a lever, a trigger and presses. It never moves anything itself, so the same pilot flies
// the page with real input and the bare simulation with none of the page (`--dry`).
//
// A cockpit gives it: look() where everything is now; steer([x,y,z]) a direction in the world; lever(0 to 1.12); brake(on); trigger(on);
// press(name) with gear, laser, seeker, missile or bomb; hold(on) the weapon view; tick() a short wait; picture(name).
// look() also gives `hold`, kept by watchHold after every frame of the game, as a reading may come many frames after what it tells of.
import * as THREE from '../vendor/three.module.js';
import { groundHeight } from '../physics.js';

const V = (a) => new THREE.Vector3(...a), clamp = THREE.MathUtils.clamp, SEA = -82.6, RUNWAY = 11.3, G = 9.81, CLIMB = Math.sin(17 * Math.PI / 180);
const flat = (v) => new THREE.Vector3(v.x, 0, v.z).normalize(), under = (p) => Math.max(SEA, groundHeight(p.x, p.z));
const up = (heading, degrees) => { const e = degrees * Math.PI / 180; return flat(heading).multiplyScalar(Math.cos(e)).setY(Math.sin(e)); };
const across = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// When the last weapon went off and when its view was given back, by the simulation's own time. Runs in the page, so it stands alone.
export function watchHold(r, kept) {
  const weapon = r.effects.lastMunition, now = r.engagement.elapsed; if (weapon !== kept.weapon) Object.assign(kept, { weapon, from: null, to: null });
  if (weapon?.expired) kept.from ??= now; if (kept.from !== null && kept.to === null && !r.followingMunition) kept.to = now;
}

// Seconds a gun run is left early for readings that come late: a target gone by turns the aircraft on its back, too low to come out of it.
const early = (late) => 3 * Math.max(0, late - .1);

export class Pilot {
  constructor(cockpit, { check, phone = false, say = () => {} }) { Object.assign(this, { c: cockpit, check, phone, say, gaps: [] }); }

  // What is seen, with vectors in it.
  async look() { const s = await this.c.look(); s.p = V(s.p); s.v = V(s.v); s.nose = V(s.nose); s.agl = s.p.y - under(s.p); s.speed = s.v.length(); if (this.s) { this.gaps.push(s.time - this.s.time); if (this.gaps.length > 12) this.gaps.shift(); } for (const t of s.targets) { t.p = V(t.p); t.v = V(t.v); } this.s = s; return s; }
  // The longest the simulation ran on between two of the last readings.
  get late() { return Math.max(0, ...this.gaps); }
  target(name) { const all = this.s.targets.filter((t) => (name === 'vehicle' ? !t.air && !t.ship : name === 'ship' ? t.ship : t.name.includes(name)) && !t.destroyed); return all.sort((a, b) => a.p.distanceTo(this.s.p) - b.p.distanceTo(this.s.p))[0]; }
  // One look, one answer. `way` gives the direction; whatever it says, the ground ahead comes first unless `low` says it is meant.
  async fly(way, { speed = 230, low = false, power = null, trim = .62 } = {}) {
    const s = await this.look(); if (s.crashed || s.paused) return s; let to = way(s);
    if (!low) { // A long turn is asked for sixty degrees at a time, which keeps it level.
      const from = Math.atan2(s.v.x, -s.v.z), off = Math.atan2(Math.sin(Math.atan2(to.x, -to.z) - from), Math.cos(Math.atan2(to.x, -to.z) - from)); if (Math.abs(off) > 1.05 && s.speed > 40) { const h = from + Math.sign(off) * 1.05, w = Math.hypot(to.x, to.z); to = new THREE.Vector3(Math.sin(h) * w, to.y, -Math.cos(h) * w); }
      for (const t of [1.5, 3, 5]) { const at = s.p.clone().addScaledVector(s.v, t); if (at.y - under(at) < 90) { to = up(to.lengthSq() ? to : s.v, 22); break; } }
    }
    // On a phone the last part of the pull is a loop, so a climb is asked for below it.
    to.normalize(); if (this.phone && to.y > CLIMB) to.copy(flat(to)).multiplyScalar(Math.sqrt(1 - CLIMB * CLIMB)).setY(CLIMB);
    await this.c.steer(to.toArray()); await this.c.lever(power ?? clamp(trim + (speed - s.speed) * .03, 0, 1.12)); await this.c.trigger(!!this.pull); if (this.pull && s.drawn) this.most = Math.max(this.most || 0, s.drawn.rounds); return s;
  }
  // Flown until `done` says so. Time is the simulation's own, so a slow machine is not a slow pilot.
  async until(done, way, what, { seconds = 90, ...how } = {}) {
    let from = null; for (;;) { const s = await this.fly(way, how); from ??= s.time; if (done(s)) return s; if (s.crashed && !how.wreck) throw new Error(`${what}: the aircraft was lost (${s.reason})`); if (s.time - from > seconds) throw new Error(`${what}: not in ${seconds} s (${this.where(s)})`); await this.c.tick(); }
  }
  where(s = this.s) { return `at ${s.p.toArray().map(Math.round)}, ${Math.round(s.speed)} m/s, ${Math.round(s.agl)} m up, notice "${s.notice}", ${s.targets.filter((t) => t.hp < t.max || t.destroyed).map((t) => `${t.name} ${t.hp}`)}`; }

  async takeOff() {
    let s = await this.look(); this.check('it starts parked', s.ground && s.speed < 2 && s.bombs === 4 && s.rounds === 150 && s.missiles === 2, s);
    const line = (s) => new THREE.Vector3(RUNWAY, s.p.y, s.p.z - 900).sub(s.p);
    await this.until((s) => s.ias > 74, line, 'the take-off roll', { power: 1.12, low: true }); const climb = (s) => up(line(s), 11);
    await this.until((s) => !s.ground && s.agl > 45, climb, 'the take-off', { power: 1.12, low: true }); await this.c.picture('climb');
    s = await this.until((s) => !s.gear && s.agl > 250, climb, 'the gear up', { power: 1.12, low: true }); this.check('it takes off and the gear comes up', !s.gear, { speed: s.speed });
  }

  // Out to `far` from a point, then round to face it, at a height above it.
  async lineUp(at, { far = 4200, high = 700, speed = 230 } = {}) {
    const level = (s, to) => { const d = flat(to); d.y = clamp((at().p.y + high - s.p.y) / 900, -.3, .3); return d; };
    // Read late, the line to something that crosses is always a few degrees behind it. A vehicle that drives is met where it will be.
    const to = (s) => { const t = at(), d = t.p.clone().sub(s.p); return t.air ? d : d.addScaledVector(t.v, Math.min(12, d.length() / Math.max(80, s.speed))); };
    // What moves can stay inside the widest turn for ever, so a turn that has not come round in forty seconds is begun again from far out.
    for (let k = 0; ; k++) {
      if (across(at().p, this.s.p) < far) await this.until((s) => across(at().p, s.p) > far, (s) => level(s, s.p.clone().sub(at().p)), 'flying out', { speed: 260 });
      try { return await this.until((s) => flat(s.v).dot(flat(to(s))) > (this.phone && this.late > .5 ? .996 : .9994), (s) => level(s, to(s)), 'turning in', { speed, seconds: k < 3 ? 40 : 90 }); } catch (error) { if (k > 2 || !/not in/.test(error.message)) throw error; }
    }
  }

  // A round goes where the nose points, on top of the speed of the aircraft: the path is steered so that the rounds meet the target.
  shotAt(s, t) {
    let time = 0, to; for (let i = 0; i < 4; i++) { to = t.p.clone().addScaledVector(t.v, time).sub(s.p); to.y += .5 * G * time * time + (t.air ? 0 : 1); time = to.length() / (1020 + s.speed); }
    to.normalize(); const shot = s.v.clone().addScaledVector(s.nose, 1020).normalize(), off = to.clone().sub(shot); return { off: off.clone(), miss: off.length() * t.p.distanceTo(s.p), way: s.v.clone().normalize().add(off.multiplyScalar(this.phone ? 1.7 : 1.15)) };
  }
  async gun(name, { passes = 12, picture } = {}) {
    let passed = 0, first, fired = null, spent = false, drawn = 0, asked = 0, last = 0; this.most = 0; await this.look(); const kept = this.target(name).id, at = () => this.s.targets.find((t) => t.id === kept);
    for (let k = 0; k < passes; k++) {
      await this.lineUp(at, { far: at().air ? 2300 : this.phone ? 3800 : 2700, high: at().air ? 160 : 420, speed: 200 }); first ??= at().hp; const lean = new THREE.Vector3(), reach = at().ship ? 1500 : at().air ? 900 : 1150, near = at().ship ? 520 : at().air ? 240 : 380;
      await this.until((s) => at().destroyed || s.p.distanceTo(at().p) < Math.min(reach * .8, near + s.speed * early(this.late)) || s.agl < 70 + Math.max(0, -s.v.y) * early(this.late), (s) => {
        const { off, miss, way } = this.shotAt(s, at()); if (off.length() < .06) lean.addScaledVector(off, .09).clampLength(0, .05); way.add(lean); const open = s.p.distanceTo(at().p) < reach && miss < (at().ship ? 16 : 7) && s.rounds > 0; if (this.pull) asked += s.time - last; last = s.time; this.pull = open; if (open) fired ??= s.rounds; spent ||= s.rounds < fired; return way;
      }, `the gun run on ${name}`, { speed: 185, low: true, seconds: 40 }).catch(async (e) => { this.pull = false; await this.c.trigger(false); throw e; });
      await this.c.trigger(false); this.pull = false; drawn = Math.max(drawn, this.most || 0); passed++; if (at().destroyed || asked > .5 && !spent) break;   // nor go on with a gun that fires nothing when asked for half a second
      await this.until((s) => s.v.y > 15, (s) => up(s.v, 20), 'pulling out', { speed: 260, low: true });
      if (this.s.rounds < 20) { this.pull = true; await this.until((s) => s.rounds === 0, (s) => up(s.v, 5), 'firing off the last rounds', { seconds: 5 }); this.pull = false; await this.c.trigger(false); await this.until((s) => s.rounds > 0, (s) => up(s.v, 5), 'the gun reload', { seconds: 20 }); }
    }
    const t = at(); this.check(`gun on ${t.name}`, fired !== null && t.destroyed && t.hp === 0, { passes: passed, hp: [first, t.hp], roundsDrawn: drawn, notice: this.s.notice }); this.check(`the rounds at ${t.name} are drawn`, this.s.drawn === null || drawn > 0, { drawn });
    await this.c.picture(picture || `gun-${name}`); await this.until((s) => s.agl > 350 || s.v.y > 25, (s) => up(s.v, 18), 'climbing away', { speed: 260, low: true });
  }

  // Dropped with the laser on the target; `keep` seconds after it strikes the weapon view is let go, or never.
  async bomb(name, { keep = null, picture } = {}) {
    await this.look();
    // Sunk by the gun a moment ago, it has to come back first.
    if (!this.target(name)) await this.until(() => !!this.target(name), (s) => up(s.v.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -.4), s.p.y < 900 ? 6 : 0), `the ${name} to come back`, { seconds: 70 });
    const kept = this.target(name).id, at = () => this.s.targets.find((t) => t.id === kept);
    await this.lineUp(at, { far: 5200, high: 760, speed: 220 }); const level = (s) => { const d = flat(at().p.clone().sub(s.p)); d.y = clamp((at().p.y + 760 - s.p.y) / 900, -.12, .12); return d; }, falls = (s) => { const h = s.p.y - at().p.y; return s.speed * (s.v.y + Math.sqrt(s.v.y ** 2 + 2 * G * h)) / G; };
    // The laser takes whatever on the ground is nearest the aim, so the aim is put right on the target first.
    const point = async () => { for (let k = 0; k < 4; k++) { await this.fly((s) => at().p.clone().sub(s.p), { speed: 220, low: true }); await this.c.tick(); } await this.look(); };
    if (!this.phone) { for (let k = 0; k < 6 && !this.s.laser; k++) { await this.until((s) => across(s.p, at().p) < 4700 - k * 150, level, 'closing', { speed: 220 }); await point(); await this.c.press('laser'); await this.c.tick(); await this.look(); } this.check(`the laser goes on for ${name}`, this.s.laser && (name === 'ship') === this.s.laser.includes('COASTER'), { laser: this.s.laser, notice: this.s.notice }); }
    const s = await this.until((s) => across(s.p, at().p) < falls(s) * .97, level, 'the bomb run', { speed: 220 }); const bombs = s.bombs; if (this.phone) await point(); await this.c.press('bomb');
    await this.watch(`Paveway on ${name}`, { keep, picture: picture || `paveway-${name}`, gone: (s) => s.bombs === bombs - 1, drawn: (d) => d.bombs, hit: (w) => (name === 'ship' ? w.struck?.includes('COASTER') : w.struck?.startsWith('TARGET')) && w.destroyed });
  }
  // With nothing for the laser ahead of it: flying away from the range, a bomb falls where it likes.
  async miss() {
    await this.look(); const middle = new THREE.Vector3(-900, 0, -4200), away = (s) => { const d = flat(s.p.clone().sub(middle)); d.y = clamp((900 - s.p.y) / 900, -.2, .25); return d; }; await this.until((s) => across(s.p, middle) > 3500 && s.p.y > 500 && flat(s.v).dot(flat(s.p.clone().sub(middle))) > .95, away, 'flying off to miss', { speed: 240 });
    if (!this.phone && this.s.laser) await this.c.press('laser'); const bombs = this.s.bombs; await this.c.press('bomb'); await this.watch('a bomb that misses', { picture: 'miss', gone: (s) => s.bombs === bombs - 1, drawn: (d) => d.bombs, seconds: 1, hit: (w) => w.struck === null });
  }

  async missile(name, { kills = true, picture, keep = null } = {}) {
    await this.look(); const at = () => this.s.targets.find((t) => t.name.includes(name));
    if (at().destroyed) await this.until(() => !at().destroyed, (s) => up(s.v.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -.4), s.p.y < 900 ? 6 : 0), `${name} to come back`, { seconds: 70 });
    if (!this.s.missiles) await this.until((s) => s.missiles > 0, (s) => up(s.v.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -.4), s.p.y < 900 ? 6 : 0), 'the missile reload', { seconds: 40 });
    // Down to near its height first, no steeper than one in three: a dive on to something low at this speed ends in the sea.
    await this.until((s) => s.p.y - at().p.y < 450, (s) => { const d = flat(s.v); d.y = -.3; return d; }, `coming down to ${name}`, { speed: 230 });
    // A lean on a phone is a level turn, which at full speed is too wide to come round on to something that circles: slower, then.
    if (!this.s.seeker.on) { await this.c.press('seeker'); await this.c.tick(); } const chase = (s) => { const t = at(), d = t.p.distanceTo(s.p), w = t.p.clone().addScaledVector(t.v, clamp(d / 700, 0, 5)).sub(s.p); return w; };
    for (let k = 0; ; k++) {
      await this.until((s) => { const d = s.p.distanceTo(at().p); return s.seeker.locked && s.seeker.target.includes(name) && d < 2300 && d > 700 && s.nose.dot(at().p.clone().sub(s.p).normalize()) > .95; }, chase, `a lock on ${name}`, { speed: this.phone ? 200 : 300, seconds: 150 });
      const had = this.s.missiles; await this.c.press('missile'); await this.c.tick(); await this.look(); if (this.s.missiles === had - 1) break; await this.c.hold(false); if (!this.s.seeker.on) await this.c.press('seeker'); if (k > 3) { this.check(`missile at ${name}`, false, { notice: this.s.notice }); return; }
    }
    await this.watch(`missile on ${name}`, { keep, picture: picture || `missile-${name.toLowerCase()}`, gone: () => true, drawn: (d) => d.missiles, hit: (w) => w.struck?.includes(name) && w.destroyed === kills });
  }

  // Lets go of the weapon's view, and waits until two new frames have come: a slow machine has drawn none in one short wait.
  async letGo() {
    await this.c.hold(false); await this.look(); let last = this.s.time;
    for (let k = 0, frames = 0; k < 100 && frames < 2 && this.s.following; k++) { await this.c.tick(); await this.look(); if (this.s.time > last) { frames++; last = this.s.time; } }
  }

  // The weapon's own view: held down until it lets go by itself, or let go after `keep` seconds.
  async watch(what, { gone, drawn, hit, keep = null, seconds = 4, picture }) {
    const ahead = this.s.v.clone(), way = (s) => up(ahead, s.agl < 300 ? 14 : s.p.y > 1400 ? 0 : 3); await this.look(); this.check(`${what}: it leaves the aircraft`, gone(this.s) && !!this.s.weapon, { notice: this.s.notice, weapon: this.s.weapon });
    if (!this.phone) { for (let k = 0; k < 6; k++) { await this.fly(way, { speed: 230 }); await this.c.tick(); } await this.c.hold(true); }
    let followed = false, seen = 0, pictured = false, strike = null, over = null, struck = null, burst = 0, taken = 0;
    const each = async (s) => {
      if (s.weapon && !s.weapon.gone) { followed ||= s.following; seen = Math.max(seen, s.drawn ? drawn(s.drawn) : 1); if (followed && !pictured && s.weapon.age > .8) { pictured = true; await this.c.picture(`${picture}-away`); } return; }
      if (strike === null) { strike = s.time; struck = s.weapon; } const held = s.time - strike; burst = Math.max(burst, s.drawn ? s.drawn.smoke + s.drawn.flames : 1); if (s.weapon?.destroyed) struck = s.weapon;
      if (keep !== null && held >= keep && over === null) { await this.letGo(); over = this.s.time - strike; this.check(`${what}: letting go gives the view back`, !this.s.following, { held }); return; }
      if (s.following) { for (const [i, t] of [.25, 1, 2.5].entries()) if (taken === i && held >= t) { taken++; await this.c.picture(`${picture}-${i + 1}`); break; } } else if (over === null) over = s.hold.to - s.hold.from;
    };
    const from = this.s.time; for (;;) { const s = await this.fly(way, { speed: 230 }); if (s.crashed) throw new Error(`${what}: the aircraft was lost while watching (${s.reason})`); await each(s); if (over !== null) break; if (s.time - from > 60) throw new Error(`${what}: nothing came of it in 60 s (${this.where(s)})`); await this.c.tick(); }
    this.check(`${what}: the view follows it`, followed); this.check(`${what}: it is drawn`, seen > 0); this.check(`${what}: it strikes what it should`, !!struck && hit(struck), struck); this.check(`${what}: its burst is drawn`, burst > 0, { burst });
    if (keep === null) this.check(`${what}: held ${seconds} s and given back with the key still down`, Math.abs(over - seconds) < .5, { held: over }); await this.c.hold(false); await this.c.tick(); await this.look();
  }

  async crash() { await this.until((s) => s.crashed, (s) => up(s.v, -28), 'the crash', { low: true, wreck: true, speed: 220, seconds: 60 }); }

  // Round behind the runway, down the slope, over the hedge and to a stop.
  async land() {
    const end = -180, slope = Math.tan(3.4 * Math.PI / 180), high = (z) => 2 + Math.max(0, z - end) * slope, to = (s, x, y, z) => new THREE.Vector3(x, y, z).sub(s.p);
    await this.look(); await this.until((s) => s.p.z > 3000, (s) => to(s, 3200, 480, 7000), 'the downwind leg', { speed: 190, seconds: 200 }); await this.until((s) => s.p.z > 7000, (s) => to(s, 2600, 420, 12000), 'the end of the downwind leg', { speed: 110, trim: .1, seconds: 120 });
    await this.until((s) => Math.abs(s.p.x - RUNWAY) < 60 && s.v.z < -60, (s) => { const z = s.p.z - 900; return to(s, RUNWAY, 400, z); }, 'the turn on to the runway', { speed: 92, trim: .2, seconds: 120 });
    const slide = (s) => { const z = s.p.z - 550; return to(s, RUNWAY, Math.min(400, high(z)), z); }; await this.until((s) => s.speed < 90, slide, 'slowing down', { power: 0, low: true, seconds: 120 }); if (!this.phone && !this.s.gear) await this.c.press('gear');
    await this.until((s) => s.agl < 60, slide, 'the approach', { speed: 82, trim: .3, low: true, seconds: 120 }); this.check('the gear is down for the landing', this.s.gearAt > .95, this.s.gearAt); await this.c.picture('approach');
    await this.until((s) => s.agl < 10, slide, 'over the hedge', { speed: 80, trim: .3, low: true }); await this.until((s) => s.ground, () => new THREE.Vector3(0, -.016, -1), 'the flare', { power: 0, low: true, seconds: 40 }); const down = { at: this.s.speed, sink: this.s.v.y, x: this.s.p.x, z: this.s.p.z };
    await this.c.brake(true); await this.until((s) => s.speed < 1.5, (s) => to(s, RUNWAY, s.p.y, s.p.z - 900), 'the stop', { power: 0, low: true, seconds: 60 }); await this.c.brake(false); this.check('it lands and stops on the runway', this.s.landed && !this.s.crashed && Math.abs(this.s.p.x - RUNWAY) < 19, { ...down, stopped: this.s.p.z, landed: this.s.landed });
  }
}
