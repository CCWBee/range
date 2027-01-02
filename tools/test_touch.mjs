// Behaviour checks for the touch layer, independent of a phone and a DOM.
// Spec: docs/specs/2026-09-10-range-mobile.md section 10.
import assert from 'node:assert/strict';
import { setMaxListeners } from 'node:events';
import { AIRPORT } from '../src/airport.js';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { Flight } from '../physics.js';
import { Instructor } from '../control.js';
import { Input } from '../src/input.js';
import {
  upFromOrientation, calibrate, tiltFromUp, shape, aimFromTilt, seekerLabel, autoGear, pressGear,
  seekerPress, throttleCommands, ROLL_DEAD, ROLL_LIMIT, PITCH_DEAD, PITCH_LIMIT, AZIMUTH_MAX, ELEVATION_MAX,
  Touch, seekerParts, countdown, CAP_LEGENDS, GATE_LEGENDS,
} from '../src/touch.js';
import { nextPixelRatio, SLOW_MS } from '../src/quality.js';
import { stage, toPicture } from '../src/stage.js';
import * as layer from '../src/touch.js';
import { fileURLToPath } from 'node:url';
import { sweep } from './hold_sweep.mjs';

const V3 = (...v) => new THREE.Vector3(...v), dt = 1 / 120, DEG = Math.PI / 180;
const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
function airborne(direction = V3(0, 0, -1)) {
  const f = new Flight(); f.position.set(0, 2200, 0); f.velocity.copy(direction).multiplyScalar(250);
  f.attitude.setFromUnitVectors(V3(0, 0, -1), direction); f.gear = false; f.gearPosition = 0;
  f.onGround = false; f.grounded = false; f.airborneTime = 30; f.throttle = f.spool = 1.1; return f;
}

globalThis.window ||= Object.assign(new EventTarget(), { innerWidth: 932, innerHeight: 430 });
globalThis.document ||= new EventTarget();

{
  // The three poses of spec section 2.
  assert(upFromOrientation(0, 0).distanceTo(V3(0, 0, 1)) < 1e-9, 'flat and screen-up is +Z');
  assert(upFromOrientation(90, 0).distanceTo(V3(0, 1, 0)) < 1e-9, 'upright portrait is +Y');
  assert(upFromOrientation(0, 90).distanceTo(V3(-1, 0, 0)) < 1e-9, 'right edge down is -X');
  pass('earth-up from the W3C angles');
}

{
  // A phone held sideways, top edge to the left, tilted 40 degrees back: screen-up is device +X.
  const u0 = V3(Math.cos(40 * DEG), 0, Math.sin(40 * DEG));
  const frame = calibrate(u0);
  assert(near(frame.sUp.x, 1) && near(frame.sUp.y, 0), 'screen-up is the projection of earth-up at capture');
  assert(near(frame.sRight.x, 0) && near(frame.sRight.y, -1), 'screen-right is screen-up turned clockwise');
  assert(near(frame.neutralPitch, 40 * DEG), 'the neutral pitch is the hold angle');
  const rest = tiltFromUp(u0, frame);
  assert(near(rest.roll, 0) && near(rest.pitch, 0), 'the neutral sample reads zero');
  // Right edge down by 20 degrees: the device turns clockwise as the player sees it, so earth-up
  // turns anticlockwise in device coordinates, which is +20 degrees about device Z.
  const rolled = u0.clone().applyAxisAngle(V3(0, 0, 1), 20 * DEG);
  const r = tiltFromUp(rolled, frame);
  assert(near(r.roll, 20 * DEG, 1e-9) && near(r.pitch, 0, 1e-9), 'right edge down is positive roll and no pitch');
  assert(shape(r.roll, ROLL_DEAD, ROLL_LIMIT) * AZIMUTH_MAX > 0, 'positive roll aims right');
  // Top edge pulled towards the player: the phone stands more upright, earth-up loses its Z.
  const pulled = V3(Math.cos(30 * DEG), 0, Math.sin(30 * DEG));
  const p = tiltFromUp(pulled, frame);
  assert(near(p.pitch, -10 * DEG, 1e-9) && near(p.roll, 0, 1e-9), 'a pull is negative pitch tilt');
  assert(-shape(p.pitch, PITCH_DEAD, PITCH_LIMIT) * ELEVATION_MAX > 0, 'a pull raises the aim');
  // Deadzone and the limit.
  const slight = tiltFromUp(u0.clone().applyAxisAngle(V3(0, 0, 1), 1.5 * DEG), frame);
  assert.equal(shape(slight.roll, ROLL_DEAD, ROLL_LIMIT), 0, 'inside the deadzone is nothing');
  assert(near(shape(60 * DEG, ROLL_DEAD, ROLL_LIMIT), 1), 'past the limit is full deflection');
  assert(near(shape(-60 * DEG, ROLL_DEAD, ROLL_LIMIT), -1), 'symmetrically');
  // A flat phone has no projection, so the orientation angle names the frame.
  const flat = calibrate(V3(0, 0, 1), 90);
  assert(near(flat.sUp.x, 1) && near(flat.sUp.y, 0), 'angle 90 is screen-up along device +X');
  pass('calibrated frame, tilt signs, deadzone and limit', { rollDeg: r.roll / DEG, pitchDeg: p.pitch / DEG });
}

{
  // Through the instructor: right tilt rolls right, a pull pulls, level holds level.
  const f = airborne(), right = new Instructor();
  let cmd;
  for (let i = 0; i < 60; i++) { cmd = right.update(dt, f, { direction: aimFromTilt(f, 0.4, 0), active: true }, {}); f.step(dt, cmd); }
  assert(cmd.roll > 0.05, `a right tilt must roll right, got ${cmd.roll}`);
  const g = airborne(), pull = new Instructor();
  for (let i = 0; i < 60; i++) { cmd = pull.update(dt, g, { direction: aimFromTilt(g, 0, 0.3), active: true }, {}); g.step(dt, cmd); }
  assert(cmd.pitch > 0.05, `a pull must pull, got ${cmd.pitch}`);
  const h = airborne(), level = new Instructor();
  let worst = 0;
  for (let i = 0; i < 1200; i++) {
    const c = level.update(dt, h, { direction: aimFromTilt(h, 0, 0), active: true }, {});
    h.step(dt, c);
    worst = Math.max(worst, Math.abs(Math.asin(h.velocity.y / h.velocity.length()) / DEG));
  }
  assert(worst < 3, `a level aim must hold the path angle within 3 degrees over ten seconds, worst ${worst.toFixed(2)}`);
  // Absolute elevation: the aim is on the horizon whatever the path is doing.
  const dive = airborne(); dive.velocity.set(0, -60, -240);
  const aim = aimFromTilt(dive, 0, 0);
  assert(near(aim.y, 0, 1e-9) && aim.z < -0.99, 'elevation zero is the horizon at the path heading');
  const turn = aimFromTilt(dive, Math.PI / 2, 0);
  assert(near(turn.x, 1, 1e-9), 'azimuth is measured from the path heading');
  pass('right rolls right, a pull pulls, level holds', { worstPathAngle: Number(worst.toFixed(2)) });
}

{
  const s = { enabled: false, warm: 0, locked: false, target: null };
  assert.equal(seekerLabel(s, 2), 'SEEKER');
  s.enabled = true; assert.equal(seekerLabel(s, 2), 'WARMING');
  s.warm = 1; assert.equal(seekerLabel(s, 2), 'SEARCH');
  s.target = {}; assert.equal(seekerLabel(s, 2), 'LOCKING');
  s.locked = true; assert.equal(seekerLabel(s, 2), 'FIRE');
  assert.equal(seekerLabel(s, 0, 5), 'RELOAD 15');
  const log = [];
  const engagement = {
    remaining: 2, seeker: { enabled: false, warm: 0, locked: false, target: null },
    toggleSeeker() { this.seeker.enabled = !this.seeker.enabled; log.push('toggle'); },
    launch() { log.push('launch'); this.seeker.locked = false; return true; },
  };
  assert.equal(seekerPress(engagement, {}), 'on'); assert(engagement.seeker.enabled);
  engagement.seeker.locked = true;
  assert.equal(seekerPress(engagement, {}), 'launched');
  assert(engagement.seeker.enabled && !engagement.seeker.locked, 'a launch leaves the seeker on');
  assert.equal(seekerPress(engagement, {}), 'off'); assert(!engagement.seeker.enabled);
  engagement.remaining = 0;
  assert.equal(seekerPress(engagement, {}), 'reloading');
  engagement.remaining = 2;
  assert.equal(seekerPress(engagement, { crashed: true }), 'inhibited', 'a lost aircraft has no seeker');
  assert.deepEqual(log, ['toggle', 'launch', 'toggle']);
  pass('seeker labels and the one-button state machine');
}


{
  const f = airborne(); f.gear = true; f.gearPosition = 1; f.airborneTime = 4; f.verticalSpeed = 5;
  assert.equal(autoGear(f), false, 'climbing clear of the ground raises the gear');
  f.gear = true; f.airborneTime = 1;
  assert.equal(autoGear(f), true, 'not within three seconds of leaving the ground');
  // The wheels used to wait for the gear speed, and a fast arrival was lost with them up. Now being on the way in is what lowers them, at
  // any speed but a pass's.
  const inbound = (x, y, z, V, o = {}) => { const g = airborne(); Object.assign(g, { gear: false, gearPosition: 0, airborneTime: 60, throttle: .4, ias: V, verticalSpeed: -3 }, o); g.position.set(x, y, z); g.velocity.set(0, g.verticalSpeed, -V); return g; }, X = AIRPORT.spawn[0];
  for (const V of [75, 90, 110, 130, 145]) for (const [x, y, z] of [[X, 150, 2500], [X + 200, 180, 3000], [X, 60, 400], [X, 40, -600]]) assert.equal(autoGear(inbound(x, y, z, V)), true, `coming in at ${V} m/s by ${[x, y, z]}`);
  assert.equal(autoGear(inbound(X, 150, 2500, 90, { verticalSpeed: 0 })), true, 'level as well');
  const across = inbound(X, 60, -900, 90); across.velocity.set(90, -3, 0);
  for (const [name, g] of Object.entries({ 'a pass over the coast': inbound(-4000, 60, -4000, 90), 'a pass across the runway': across, 'a fast pass': inbound(X, 40, 400, 165), 'a pass on full power': inbound(X, 40, 400, 120, { throttle: 1, verticalSpeed: 0 }), 'far out': inbound(X, 150, 6500, 90), high: inbound(X, 900, 2500, 90), 'going up': inbound(X, 60, 400, 90, { verticalSpeed: 6 }), 'just off the ground': inbound(X, 30, -900, 90, { airborneTime: 6 }) })) assert.equal(autoGear(g), false, `${name} keeps them up`);
  const off = () => inbound(X, 80, -1500, 100, { gear: true, gearPosition: 1, airborneTime: 6, verticalSpeed: 8 });
  assert.equal(autoGear(off()), false, 'after a take-off they go up, whoever flies');
  const habit = off(); autoGear(habit); habit.airborneTime += 4; pressGear(habit); assert.equal(habit.gear, false, 'and the key pressed out of habit does not put them down');
  const around = inbound(X, 60, 400, 100); autoGear(around); assert.equal(around.gear, true); Object.assign(around, { verticalSpeed: 9, throttle: 1 }); around.velocity.y = 9; around.position.y = 90;
  for (let i = 0; i < 600; i++) { around.airborneTime += 1 / 120; autoGear(around); } assert.equal(around.gear, false, 'a go-around raises them');
  const pass_ = inbound(X, 150, 400, 90, { verticalSpeed: 0 }); autoGear(pass_); assert.equal(pass_.gear, true); pass_.position.set(X, 200, -9000);
  for (let i = 0; i < 1200; i++) { pass_.airborneTime += 1 / 120; autoGear(pass_); } assert.equal(pass_.gear, false, 'and a pass flown on level, once it has gone');
  pass('the wheels come down by themselves on the way in, at any speed, and nowhere else');
  // The key has the last word until the next take-off or landing, but not when it is pressed for a move that has just begun by itself.
  const late = inbound(X, 150, 2500, 100); autoGear(late); late.airborneTime += .8; pressGear(late); assert.equal(late.gear, true, 'a press just after they began to come down leaves them coming');
  late.airborneTime += 4; pressGear(late); for (let i = 0; i < 600; i++) { late.airborneTime += 1 / 120; autoGear(late); } assert.equal(late.gear, false, 'one pressed later raises them, and they stay up');
  late.onGround = true; autoGear(late); late.onGround = false; late.airborneTime = 30; assert.equal(autoGear(late), true, 'until it has been down');
  const usual = off(); pressGear(usual); assert.equal(usual.gear, false); usual.airborneTime = 200; usual.position.set(X, 150, 2500); usual.velocity.y = usual.verticalSpeed = -3; assert.equal(autoGear(usual), true, 'raised by hand after take-off, they still come down on the way home');
  // Raised at the moment of lift-off, still over the runway and hardly climbing: that is no wish to come home on the belly.
  for (const vy of [.6, 1.3, 1.9]) { const eager = inbound(X, 2.2, -890, 80, { gear: true, gearPosition: 1, airborneTime: .1, verticalSpeed: vy }); pressGear(eager); assert.equal(eager.gear, false); assert.equal(eager.gearByHand, false, `raised climbing at ${vy} m/s, the wheels are still left to come down by themselves`); }
  const elsewhere = inbound(-4000, 60, -4000, 90); pressGear(elsewhere); assert.equal(elsewhere.gear, true); elsewhere.verticalSpeed = 9; for (let i = 0; i < 600; i++) { elsewhere.airborneTime += 1 / 120; autoGear(elsewhere); } assert.equal(elsewhere.gear, true, 'put down by hand elsewhere they stay down');
  pass('the gear key overrides until the next take-off or landing');
  const parked = new Flight();
  assert.equal(autoGear(parked), true, 'the ground is left to the model');
  pass('automatic gear');
}

{
  const f = new Flight();
  f.setThrottle(1.12); assert(near(f.throttle, 1.12), 'the slider reaches reheat');
  f.setThrottle(2); assert(near(f.throttle, 1.12), 'and no further');
  assert(throttleCommands(0, { onGround: true, gearPosition: 1 }).brake, 'idle on the ground brakes');
  assert(!throttleCommands(0.2, { onGround: true, gearPosition: 1 }).brake);
  assert(!throttleCommands(0, { onGround: false, gearPosition: 1 }).brake);
  assert(!throttleCommands(0, { onGround: true, gearPosition: 0.5 }).brake);
  // The virtual lock: the sim counts as locked, a tap is never a gun event, the aim is live.
  const canvas = new EventTarget(), input = new Input(canvas);
  input.running = true;
  assert(!input.locked, 'no pointer lock in node');
  input.virtualLock = true;
  assert(input.locked, 'the virtual lock counts as locked');
  canvas.dispatchEvent(Object.assign(new Event('mousedown'), { button: 0 }));
  assert(!input.gunHeld, 'a tap under the virtual lock is not a gun event');
  const camera = new THREE.PerspectiveCamera(54, 16 / 9);
  input.worldAim = V3(0, 0, -1);
  const aim = input.aim(camera);
  assert(aim.active && aim.direction === input.worldAim, 'the aim is the saved direction');
  input.exitLock();
  assert(input.locked, 'leaving the pointer lock does not touch the virtual one');
  pass('throttle slider, the brake rule and the virtual lock');
}

{
  // getElementById returns the first match, so a duplicated id sends listeners to the wrong
  // element with no error: the touch quadrant once shared "throttle" with the HUD readout.
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ids = [...page.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const seen = new Set(), duplicates = ids.filter((id) => seen.size === seen.add(id).size);
  assert.deepEqual(duplicates, [], `every id in index.html is unique: ${duplicates}`);
  for (const id of ['quadrant', 'throttleSlot', 'throttleFill', 'throttleLever', 'throttleValue', 'throttleLabel',
    'gunButton', 'bombButton', 'seekerButton', 'pauseTouch', 'recentre',
    'skinSwitch', 'skinGrey', 'skinTrack', 'skinKnob', 'skinHeritage']) {
    assert(ids.includes(id), `the touch layer's ${id} exists`);
  }
  pass('page ids are unique and the touch layer has its elements', { ids: ids.length });
}

{
  // The seeker cap's two lines: the legend carries the state and the numeral line is always a
  // number. Every row of the table in spec section 3.10.
  const s = { enabled: false, warm: 0, locked: false, target: null };
  assert.deepEqual(seekerParts(s, 0, 5), { legend: 'SEEKER', value: '15 s', state: 'dim' },
    'reloading keeps the SEEKER legend and puts seconds on the value line');
  assert.deepEqual(seekerParts(s, 2), { legend: 'SEEKER', value: '2', state: 'resting' });
  s.enabled = true;
  assert.deepEqual(seekerParts(s, 2), { legend: 'WARMING', value: '2', state: 'warming' });
  s.warm = 1;
  const search = seekerParts(s, 2);
  assert.deepEqual(search, { legend: 'SEARCH', value: '2', state: 'lit' });
  s.target = {};
  const locking = seekerParts(s, 2);
  assert.deepEqual(locking, { legend: 'LOCKING', value: '2', state: 'lit' });
  // The lit and locked states differ in hue, so the legend string has to change as well: hue may
  // never be the only channel.
  assert.notEqual(search.legend, locking.legend, 'SEARCH and LOCKING are different strings');
  s.locked = true;
  const fire = seekerParts(s, 2);
  assert.deepEqual(fire, { legend: 'FIRE', value: '2', state: 'locked' });
  assert.notEqual(locking.legend, fire.legend, 'the lit and the locked legends are different strings');
  pass('the seeker cap maps state to the legend line');
}

{
  // A cap with a weapon of its own in the air says to hold it, on the page whose caps can. A lock does not take that away, since
  // the seeker finds its target again moments after a launch. The seeker's word is its state, which says what a tap will do, so
  // it stays and HOLD goes under it; a store's name gives way to HOLD. Writes are counted, since this runs every frame.
  let writes = 0;
  const element = () => {
    const classes = new Set(), children = {}, attributes = {}; let text = '';
    return { classes, attributes, dataset: {}, style: {}, addEventListener() {}, setAttribute(k, v) { writes++; attributes[k] = v; }, removeAttribute(k) { writes++; delete attributes[k]; },
      get textContent() { return text; }, set textContent(v) { writes++; text = String(v); },
      classList: { contains: (c) => classes.has(c), toggle: (c, on) => { if (classes.has(c) === !!on) return; writes++; if (on) classes.add(c); else classes.delete(c); },
        add: (c) => { writes++; classes.add(c); }, remove: (c) => { writes++; classes.delete(c); } },
      querySelector: (s) => children[s] ||= element(), getBoundingClientRect: () => ({ top: 0, height: 100 }) };
  };
  const found = {}, lookup = document.getElementById, body = Object.getOwnPropertyDescriptor(document, 'body');
  const saved = Object.fromEntries(['screen', 'matchMedia', 'localStorage'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  document.getElementById = (id) => found[id] ||= element();
  Object.defineProperty(document, 'body', { value: { dataset: { watch: '' } }, configurable: true });
  try {
    const t = new Touch(new Input(element()), element()), flight = airborne(), name = (id) => found[id].querySelector('.name').textContent, value = (id) => found[id].querySelector('.value').textContent;
    const has = (id, c) => found[id].classes.has(c), weapon = () => ({ mesh: { parent: {} } });
    const seeker = { enabled: true, warm: 1, locked: false, target: null }, engagement = { seeker, remaining: 2, rocketsRemaining: 16, missiles: [] }, effects = { bombs: [], reload: {} };
    const view = { target: null, over: false }, draw = () => t.render(flight, effects, engagement, view);
    flight.bombs = 3; draw();
    assert.deepEqual([name('bombButton'), name('seekerButton')], ['BRIMSTONE', 'SEARCH'], 'nothing in the air');
    const bomb = { ...weapon(), guided: true }; effects.bombs.push(bomb); draw();
    assert.equal(name('bombButton'), 'HOLD'); assert.equal(value('bombButton'), '3', 'the number stays');
    assert(has('bombButton', 'watch') && has('bombButton', 'lit') && !has('bombButton', 'dim')); assert.equal(t.offered.bomb, bomb);
    assert.equal(name('seekerButton'), 'SEARCH', 'only the cap that let it go');
    writes = 0; draw(); assert.equal(writes, 0, 'an unchanged frame writes nothing to the caps');
    flight.bombs = 0; effects.reload.bombs = 2; draw();
    assert(has('bombButton', 'watch') && !has('bombButton', 'dim') && has('bombButton', 'reloading'), 'the last bomb away is still offered, its countdown amber');
    assert.equal(value('bombButton'), '23 s');
    const missile = weapon(); engagement.missiles.push(missile); seeker.locked = true; seeker.target = {}; draw();
    const said = () => found.seekerButton.attributes['aria-label'], cue = () => [name('seekerButton'), has('seekerButton', 'watch'), has('seekerButton', 'stated'), has('seekerButton', 'off'), has('seekerButton', 'lit')];
    assert.deepEqual(cue(), ['FIRE', true, true, false, true], 'a lock found again reads FIRE over the offer');
    assert.equal(t.offered.seeker, missile); assert(has('seekerButton', 'locked'), 'in its own colour'); assert.match(said(), /Tap to fire, hold/);
    engagement.missiles.length = 0; draw(); assert.deepEqual(cue(), ['FIRE', false, false, false, false], 'with nothing in the air the lock reads as it did');
    engagement.missiles.push(missile); seeker.locked = false; seeker.target = null; draw();
    assert.deepEqual(cue(), ['SEARCH', true, true, false, true], 'on and unlocked, it says it is searching'); assert(!has('seekerButton', 'locked')); assert.match(said(), /Tap to switch the seeker off/);
    seeker.enabled = false; draw();
    assert.deepEqual(cue(), ['SEEKER', true, true, true, true], 'a tap that switches it off changes what the cap reads'); assert.match(said(), /Tap to switch the seeker on/);
    writes = 0; draw(); assert.equal(writes, 0, 'and an unchanged frame writes nothing');
    // Rockets have no state to say, so their cap reads HOLD as a store's does.
    flight.airframe = 'wyvern'; draw(); assert.deepEqual(cue().slice(0, 4), ['HOLD', true, false, false]); flight.airframe = 'typhoon'; seeker.enabled = true; draw();
    // Gone off: held through the hold on the hit, plain when the finger lifts or the hold ends.
    effects.bombs.length = 0; flight.bombs = 3; view.target = bomb; found.bombButton.classes.add('pressed'); draw();
    assert.equal(name('bombButton'), 'HOLD', 'held while the hit is watched'); assert.equal(t.offered.bomb, null);
    view.target = null; view.over = true; draw(); assert.equal(name('bombButton'), 'BRIMSTONE', 'the hold over, it is a plain cap'); assert(!has('bombButton', 'watch') && !has('bombButton', 'lit'));
    effects.bombs.push({ ...weapon(), guided: true }); draw(); assert.equal(name('bombButton'), 'BRIMSTONE', 'a finger still down from the last hold is offered nothing');
    found.bombButton.classes.delete('pressed'); view.over = false; draw(); assert.equal(name('bombButton'), 'HOLD', 'let go with one in the air, it is offered again');
    flight.crashed = true; draw(); assert.equal(name('bombButton'), 'BRIMSTONE', 'a wreck has the view');
    // A page whose caps have nothing to draw it with stays as it was.
    document.body.dataset = {}; flight.crashed = false; const old = new Touch(new Input(element()), element()); old.render(flight, effects, engagement, view);
    assert.equal(name('bombButton'), 'BRIMSTONE'); assert.equal(old.offered.bomb, null);
    pass('a cap with its weapon in the air says to hold it');
  } finally {
    document.getElementById = lookup; if (body) Object.defineProperty(document, 'body', body); else delete document.body;
    for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
  }
}

{
  // Eight normal glyphs fit a cap. Read the narrower Brimstone lettering from both pages.
  for (const page of ['index.html','rebuild/game/index.html']) {
    const html = readFileSync(new URL('../' + page, import.meta.url), 'utf8');
    const scale = Number(/#bombButton \.name\{[^}]*scaleX\(([.\d]+)\)/.exec(html)?.[1] ?? 1);
    assert(scale >= .85 && scale <= 1, page + ' keeps the cap legible');
    for (const legend of CAP_LEGENDS) {
      assert(legend.length * (legend === 'BRIMSTONE' ? scale : 1) <= 8, page + ' overflows on ' + legend);
    }
  }
  for (const gate of Object.values(GATE_LEGENDS)) assert(gate.length <= 5, `gate legend ${gate} is over 5 glyphs`);
  // The legends seekerParts can emit are the same list, so render() cannot mint one quietly.
  const seeker = { enabled: false, warm: 0, locked: false, target: null };
  for (const enabled of [false, true]) {
    for (const warm of [0, 1]) {
      for (const target of [null, {}]) {
        for (const locked of [false, true]) {
          Object.assign(seeker, { enabled, warm, target, locked });
          for (const remaining of [0, 1, 2]) {
            const parts = seekerParts(seeker, remaining, 0);
            assert(CAP_LEGENDS.includes(parts.legend), `${parts.legend} is not in CAP_LEGENDS`);
            assert(parts.value.length <= 4, `seeker numeral ${parts.value} is over 4 glyphs`);
          }
        }
      }
    }
  }
  // The three countdowns, over their whole run, and the fullest magazine.
  for (let elapsed = 0; elapsed <= 25; elapsed += 0.25) {
    for (const seconds of [12, 25, 20]) {
      assert(`${countdown(seconds, elapsed)} s`.length <= 4, `countdown ${seconds} at ${elapsed} is over 4 glyphs`);
    }
  }
  for (const numeral of [150, 6, 2, 0, 112]) {
    assert(String(numeral).length <= 3, `numeral ${numeral} is over 3 glyphs`);
  }
  // The lists are a ceiling on the markup too. GUN, BRIMSTONE, MIL and IDLE are literals in index.html
  // rather than written from these exports, so without this a nine-glyph legend typed into the page
  // would pass every other assertion in this file.
  const markup = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const printed = {};
  for (const [pattern, allowed, what] of [
    [/<span[^>]*class="name"[^>]*>([^<]*)</g, CAP_LEGENDS, 'cap legend'],
    [/<span[^>]*class="gate[^"]*"[^>]*>([^<]*)</g, Object.values(GATE_LEGENDS), 'gate legend'],
  ]) {
    const found = [...markup.matchAll(pattern)].map((m) => m[1].trim());
    assert(found.length, `index.html prints at least one ${what}`);
    for (const legend of found) assert(allowed.includes(legend), `${what} ${legend} in index.html is not in the exported list`);
    printed[what] = found.length;
  }
  pass('the legend and numeral budgets', { legends: CAP_LEGENDS.length, gates: Object.keys(GATE_LEGENDS).length, printed });
}

{
  // A phone turned 180 degrees between its two landscapes keeps steering from the old frame, so its
  // roll reads near plus or minus pi until the player recentres. A turn must recentre it, by
  // screen.orientation where the browser has it, by orientationchange where it does not, and on the
  // return from portrait. These go through the real constructor and bind(), with the page stubbed,
  // so a missing call in the wiring fails here. A pose and its flip: negating beta and gamma turns
  // the device 180 degrees about its screen normal.
  const saved = Object.fromEntries(['screen', 'matchMedia'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const savedLookup = document.getElementById;
  setMaxListeners(40, window);   // each constructed layer binds its own window listeners
  const stubElement = () => Object.assign(new EventTarget(), {
    classList: { add() {}, remove() {}, toggle() {} }, style: {}, textContent: '',
    querySelector: stubElement, setAttribute() {}, getBoundingClientRect: () => ({ top: 0, height: 100 }),
  });
  const set = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  const pose = { beta: 5, gamma: -50 }, flipped = { beta: -5, gamma: 50 };
  const rollOf = (t) => Math.abs(tiltFromUp(t.sample, t.frame).roll);
  // A layer that has flown from the pose and then been turned to the flipped pose.
  const turned = (t) => {
    t.active = true;
    t.onOrientation(pose);
    assert(rollOf(t) < 1e-9, 'the first sample is the neutral pose');
    t.onOrientation(flipped);
    assert(rollOf(t) > 3, `against the old frame a flipped phone reads about pi of roll, got ${rollOf(t)}`);
  };
  const recentred = (t, how) => {
    assert.equal(t.frame, null, `${how} drops the saved frame`);
    t.onOrientation(flipped);
    assert(rollOf(t) < ROLL_DEAD, `after ${how} the flipped pose reads inside the deadzone, got ${rollOf(t)}`);
  };
  try {
    document.getElementById = () => stubElement();
    for (const modern of [true, false]) {
      const orientation = Object.assign(new EventTarget(), { angle: 90 });
      const portrait = Object.assign(new EventTarget(), { matches: false });
      set('screen', modern ? { orientation } : {});
      set('matchMedia', () => portrait);
      const t = new Touch(new Input(stubElement()), stubElement());
      turned(t);
      (modern ? orientation : window).dispatchEvent(new Event(modern ? 'change' : 'orientationchange'));
      recentred(t, modern ? 'a screen.orientation change' : 'an orientationchange');
      // The return from portrait recentres too, and going into portrait pauses and does not.
      let paused = 0;
      t.on('pause', () => { paused++; });
      t.recentre();
      turned(t);
      portrait.matches = true; portrait.dispatchEvent(Object.assign(new Event('change'), { matches: true }));
      assert.equal(paused, 1, 'turning to portrait pauses');
      assert(t.frame, 'turning to portrait keeps the frame');
      portrait.matches = false; portrait.dispatchEvent(Object.assign(new Event('change'), { matches: false }));
      recentred(t, 'the return from portrait');
      // The lever: dead behind the pause screen, let go of by a pause, and at idle for a new sortie.
      {
        const input = t.input, press = (type, target, id, clientX, clientY) => target.dispatchEvent(
          Object.assign(new Event(type), { pointerId: id, clientX, clientY }));
        t.maxThrottle = 1.12; input.paused = false;
        press('pointerdown', t.el.track, 5, 0, 50);
        assert(near(t.throttle, .56), `half way up the slot is half the lever: ${t.throttle}`);
        input.paused = true;
        press('pointermove', window, 5, 0, 0);
        assert(near(t.throttle, .56), 'a slide does not move the lever while paused');
        t.update(0, new Flight()); input.paused = false;
        press('pointermove', window, 5, 0, 0);
        assert(near(t.throttle, .56), 'nor after the pause has let go of it');
        input.paused = true;
        press('pointerdown', t.el.track, 6, 0, 0);
        assert(near(t.throttle, .56), 'a press does not move it while paused');
        input.paused = false;
        press('pointerdown', t.el.track, 7, 0, 0);
        assert(near(t.throttle, 1.12), 'full power');
        press('pointermove', window, 7, 0, 99);
        assert.equal(t.throttle, 0, `the last of the slot is idle, where the brakes are: ${t.throttle}`);
        t.reset();
        press('pointermove', window, 7, 0, 0);
        assert.equal(t.throttle, 0, 'a new sortie starts at idle, with the old finger still down');
        // Two fingers on the view: the one that owns the drag keeps it when the other lifts.
        const canvas = t.canvas;
        press('pointerdown', canvas, 1, 10, 10); press('pointerdown', canvas, 2, 100, 100);
        assert(input.touchLook, 'a drag looks round while the sensors steer');
        press('pointerup', canvas, 1, 10, 10);
        assert(input.touchLook, 'lifting the other finger does not end the look');
        const before = input.look.x;
        press('pointermove', canvas, 2, 150, 100);
        assert(input.look.x > before, 'and it goes on following');
        press('pointerup', canvas, 2, 150, 100);
        assert(!input.touchLook, 'lifting its own finger does');
      }
      // An inactive layer ignores a turn.
      const idle = Object.create(Touch.prototype); idle.active = false; idle.frame = { kept: true };
      idle.onScreenTurn();
      assert.deepEqual(idle.frame, { kept: true }, 'an inactive layer keeps what it has');
    }
  } finally {
    document.getElementById = savedLookup;
    for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
  }
  pass('a turn between landscapes recentres the tilt frame, through both events and the return from portrait');
  pass('the lever is dead while paused and idle after a restart, and a drag ends with its own finger');
}

{
  // The screen wake lock, driven through the prototype so it needs no DOM and no phone. Node
  // defines navigator as a getter-only global, so the stub goes in through defineProperty.
  const nativeNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const stub = (request) => Object.defineProperty(globalThis, 'navigator',
    { value: { wakeLock: request ? { request } : undefined }, configurable: true, writable: true });
  // Off the prototype rather than a bare object, because syncWakeLock calls the other two on this.
  const layer = () => Object.assign(Object.create(Touch.prototype),
    { active: true, wakeLock: null, wakePending: null, wakeWanted: true });
  const request = Touch.prototype.requestWakeLock, sync = Touch.prototype.syncWakeLock;
  const newLock = () => {
    const lock = { released: 0, release() { lock.released++; return Promise.resolve(); }, addEventListener() {} };
    return lock;
  };

  let asked = [], lock = newLock(), settle = null;
  stub((type) => { asked.push(type); return Promise.resolve(lock); });
  const t = layer();
  await request.call(t);
  assert.deepEqual(asked, ['screen'], 'an active layer asks once for a screen lock');
  assert.equal(t.wakeLock, lock, 'and holds it');
  await sync.call(t, true);
  assert(t.wakeLock === null && lock.released === 1, 'a pause releases the lock and clears the handle');
  await sync.call(t, false);
  assert.equal(asked.length, 2, 'a resume asks again');
  await sync.call(t, false);
  assert.equal(asked.length, 2, 'the same value twice asks once: that is the edge detector');

  // The race, which is the assertion that earns its place: a guard on the resolved handle alone
  // passes only because a stub resolves in a microtask, and on a phone it takes two locks.
  asked = []; lock = newLock();
  stub((type) => { asked.push(type); return new Promise((resolve) => { settle = () => resolve(lock); }); });
  const r = layer();
  const first = request.call(r), second = request.call(r);
  assert.deepEqual(asked, ['screen'], 'two calls before the first resolves ask once');
  settle();
  await Promise.all([first, second]);
  assert(r.wakeLock === lock && lock.released === 0, 'and one lock is held');

  // A pause that lands while the request is still outstanding.
  asked = []; lock = newLock();
  const p = layer();
  const pending = request.call(p);
  p.wakeWanted = false;
  settle();
  await pending;
  assert(p.wakeLock === null && lock.released === 1, 'a lock arriving after the pause is handed straight back');

  // The phones that cannot: no wakeLock at all, and a request that refuses. Neither throws, and
  // neither locks the layer out of asking again for the rest of the sortie.
  for (const broken of [undefined, () => Promise.reject(new Error('refused'))]) {
    const n = layer();
    stub(broken);
    assert.equal(await request.call(n), null, 'an unsupported or refused lock resolves to null');
    assert.equal(n.wakePending, null, 'and leaves the layer free to ask again');
    assert.equal(await request.call(n), null, 'which it does');
  }
  if (nativeNavigator) Object.defineProperty(globalThis, 'navigator', nativeNavigator);
  else delete globalThis.navigator;
  pass('the screen wake lock, its race and the phones that cannot');
}

{
  // The render scale. A 60 Hz phone's frames are 16.7 ms by definition, so the old p95-under-9-ms
  // recovery branch was unreachable on every 60 Hz device.
  const window120 = (ms, slow = 0, slowMs = 0) => [...Array(120 - slow).fill(ms), ...Array(slow).fill(slowMs)];
  assert.equal(SLOW_MS, 22);
  assert.equal(nextPixelRatio(window120(16.7), 1.5, 2, 1), 1.6, '120 frames at 60 Hz step a phone up');
  assert.equal(nextPixelRatio(window120(16.7, 12, 33.4), 2, 2, 1), 1.9, 'one dropped frame in ten steps it down');
  assert.equal(nextPixelRatio(window120(8.3), 1.5, 2, 1), 1.6, '120 frames at 120 Hz step up');
  assert.equal(nextPixelRatio(window120(8.3, 12, 25), 2, 2, 1), 1.9, 'and a slow tail steps down');
  assert.equal(nextPixelRatio(window120(40), 2, 2, 1), 1.9, 'a flat 40 ms window steps down on the SLOW_MS guard');
  assert.equal(nextPixelRatio(window120(40), 1.1, 2, 1), 1, 'the ladder lands on the floor exactly');
  assert.equal(nextPixelRatio(window120(40), 1, 2, 1), 1, 'and never goes under it');
  assert.equal(nextPixelRatio(window120(16.7), 2, 2, 1), 2, 'a healthy window at the base stays there');
  assert.equal(nextPixelRatio(window120(20.8), 1.9, 2, 1), 2, "a variable panel's 48 Hz floor still recovers");
  assert.equal(nextPixelRatio(Array(59).fill(40), 2, 2, 1), 2, 'fewer than 60 samples decide nothing');
  assert.equal(nextPixelRatio(window120(20), 0.7, 1.5, 0.6), 0.8, 'the desktop keeps its own floor');
  pass('the adaptive pixel ratio recovers on every refresh rate');
}

// The phone class is set twice: by an inline script at the top of <body>, so the first paint is
// already the phone layout, and by main.js through Touch.wanted(). Both writers must agree on every
// case, or a phone paints one layout and runs another.
{
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const script = html.match(/<script>\/\* touch-predicate[^]*?<\/script>/);
  assert(script, 'the inline touch predicate is present at the top of <body>');
  const body = script[0].replace(/^<script>/, '').replace(/<\/script>$/, '');
  const saved = { location: globalThis.location, matchMedia: globalThis.matchMedia, document: globalThis.document };
  const cases = [];
  for (const query of ['', '?touch=1', '?touch=0'])
    for (const [coarse, hover] of [[true, false], [true, true], [false, true], [false, false]]) {
      globalThis.location = { search: query };
      globalThis.matchMedia = (q) => ({ matches: q === '(pointer: coarse)' ? coarse : q === '(hover: hover)' ? hover : false });
      const classes = new Set();
      globalThis.document = { body: { classList: { add: (c) => classes.add(c) } } };
      new Function(body)();
      const inline = classes.has('touch'), wanted = Touch.wanted();
      assert.equal(inline, wanted, `inline predicate and Touch.wanted() disagree for ${query || 'no query'} coarse=${coarse} hover=${hover}`);
      cases.push(inline);
    }
  for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; }
  pass('the inline touch predicate agrees with Touch.wanted()', { cases: cases.length, touch: cases.filter(Boolean).length });
}
// ENTER: the tilt question comes first and in the tap, a phone with no full screen for a page goes on, and one that has it is asked.
{
  const keys = ['document', 'navigator', 'screen'], saved = Object.fromEntries(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)])), tilt = Object.getOwnPropertyDescriptor(window, 'DeviceOrientationEvent');
  const set = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true }), classes = { add() {}, remove() {} };
  const press = (full) => {
    const asked = [], root = full ? { requestFullscreen: () => { asked.push('fullscreen'); return Promise.reject(new Error('refused')); } } : {};
    set('document', { body: { classList: classes }, documentElement: root }); set('navigator', {}); set('screen', {});
    window.DeviceOrientationEvent = { requestPermission: () => { asked.push('tilt'); return new Promise(() => {}); } };
    const layer = Object.assign(Object.create(Touch.prototype), { active: false, input: {}, el: { touch: { classList: classes } }, unlockAudio() {}, requestWakeLock() {}, renderThrottle() {} });
    layer.enter(); assert(layer.active && layer.input.virtualLock); return asked;
  };
  // Whether the layer says a question is up: until it is answered, whichever way, and never where none is asked.
  const asks = async (answer) => {
    set('document', { body: { classList: classes }, documentElement: {} }); set('navigator', {}); set('screen', {}); let settle; const said = [];
    window.DeviceOrientationEvent = answer === 'none' ? {} : { requestPermission: () => new Promise((yes, no) => { settle = answer === 'fails' ? () => no(new Error('refused')) : () => yes(answer); }) };
    const layer = Object.assign(Object.create(Touch.prototype), { active: false, input: {}, el: { touch: { classList: classes } }, unlockAudio() {}, requestWakeLock() {}, renderThrottle() {} });
    layer.enter(); said.push(!!layer.asking); settle?.(); for (let i = 0; i < 6; i++) await null; said.push(!!layer.asking); return said;
  };
  // How many times it is said that there is no tilt: ten seconds into the question, just after the answer, and two seconds after it.
  const told = async (answer) => {
    set('document', { body: { classList: classes }, documentElement: {} }); set('navigator', {}); set('screen', {}); let settle, now = 1000, said = 0; const counts = [], clock = performance.now;
    window.DeviceOrientationEvent = { requestPermission: () => new Promise((yes) => { settle = () => yes(answer); }) };
    const layer = Object.assign(Object.create(Touch.prototype), { active: false, sensors: false, fallbackNoted: false, maxThrottle: 1, waited: false, input: {}, handlers: { notice: () => { said++; } }, el: { touch: { classList: classes } },
      unlockAudio() {}, requestWakeLock() {}, renderThrottle() {}, syncWakeLock() {}, markLanding() {} });
    const after = (ms) => { now += ms; layer.update(1 / 60, { spec: { throttleMax: 1 } }); counts.push(said); };
    performance.now = () => now;
    try { layer.enter(); after(10000); settle(); for (let i = 0; i < 6; i++) await null; after(100); after(2000); } finally { performance.now = clock; }
    return counts;
  };
  try {
    for (const a of ['granted', 'denied']) assert.deepEqual(await told(a), [0, 0, 1], `${a}: the wait for a reading begins at the answer`);
    for (const a of ['granted', 'denied', 'fails']) assert.deepEqual(await asks(a), [true, false], a); assert.deepEqual(await asks('none'), [false, false]);
    assert.deepEqual(press(false), ['tilt']); assert.deepEqual(press(true), ['tilt', 'fullscreen']);
  } finally {
    for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } if (tilt) Object.defineProperty(window, 'DeviceOrientationEvent', tilt); else delete window.DeviceOrientationEvent;
  }
  pass('ENTER asks for tilt first, then for the full screen, and flies where there is none to ask for');
}
// ------------------------------------------------------------------------- the picture held to the phone
// A phone's page with a layer built on it and a flight under way, on a page the picture may turn on unless said otherwise. Each
// case has a fresh one, and everything is put back: the picture may not turn in the files chained after this one.
function onPhone(run, { turns = true, found = {} } = {}) {
  const keys = ['window', 'document', 'screen', 'matchMedia'], saved = Object.fromEntries(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const set = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  const stubElement = () => Object.assign(new EventTarget(), {
    classList: { add() {}, remove() {}, toggle() {} }, style: {}, textContent: '',
    querySelector: stubElement, setAttribute() {}, getBoundingClientRect: () => ({ top: 0, height: 100 }),
  });
  const orientation = Object.assign(new EventTarget(), { angle: 90 }), portrait = Object.assign(new EventTarget(), { matches: false });
  set('window', Object.assign(new EventTarget(), { innerWidth: 932, innerHeight: 430 }));
  set('document', Object.assign(new EventTarget(), { getElementById: (id) => found[id] || stubElement(), body: { style: {}, classList: { add() {}, remove() {} } }, documentElement: { style: { setProperty() {} }, dataset: {} } }));
  set('screen', { orientation }); set('matchMedia', () => portrait);
  try {
    if (turns) stage.allow();
    const t = new Touch(new Input(stubElement()), stubElement()), pauses = { count: 0 };
    t.active = true; t.input.running = true; t.input.virtualLock = true; t.on('pause', () => { pauses.count++; });
    // What a browser says as it turns the page to an angle.
    const turnPage = (angle) => {
      const tall = angle % 180 === 0;
      orientation.angle = angle; window.innerWidth = tall ? 430 : 932; window.innerHeight = tall ? 932 : 430;
      window.dispatchEvent(new Event('resize')); orientation.dispatchEvent(new Event('change'));
      if (portrait.matches !== tall) { portrait.matches = tall; portrait.dispatchEvent(Object.assign(new Event('change'), { matches: tall })); }
    };
    run({ t, f: airborne(), turnPage, pauses });
  } finally {
    stage.turns = false; stage.listening = false;
    for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
  }
}
// The reading of a phone whose way up makes this angle in the plane of the screen: 90 is its top edge to the left, 270 to the right.
const reading = (angle, inPlane = .8) => ({ beta: Math.asin(inPlane * Math.cos(angle * DEG)) / DEG, gamma: Math.atan2(-inPlane * Math.sin(angle * DEG), Math.sqrt(1 - inPlane * inPlane)) / DEG });
const fly = (t, f, frames) => { for (let i = 0; i < frames; i++) t.update(.1, f); };
// Flying with the readings still coming, as a phone sends them.
const sent = (t, f, frames, inPlane = .8) => { for (let i = 0; i < frames; i++) { t.onOrientation(reading(90, inPlane)); fly(t, f, 1); } };
const rolled = (t, angle) => { t.onOrientation(reading(angle)); return Math.abs(tiltFromUp(t.sample, t.frame).roll); };

onPhone(({ t, f, turnPage, pauses }) => {
  t.onOrientation(reading(90));
  const frame = t.frame;
  for (const angle of [0, 270, 90, 0]) {
    turnPage(angle); t.update(1 / 60, f); t.onOrientation(reading(90));
    assert.equal(t.frame, frame, `page ${angle}: the tilt frame is kept`);
    assert.equal(stage.hold, 90, `page ${angle}: the hold is kept`);
    assert.equal(pauses.count, 0, `page ${angle}: the flight goes on`);
  }
  assert.equal(t.pauseIfPortrait(), false, 'an upright page is no reason to pause');
  assert.equal(pauses.count, 0);
  pass('a page turned in flight keeps the tilt frame, the hold and the flight');
});

onPhone(({ t, f, turnPage }) => {
  t.onOrientation(reading(90));
  const frame = t.frame;
  // A bank to 100 degrees is 80 from the other hold, and a phone laid nearly flat says nothing.
  t.onOrientation(reading(190)); fly(t, f, 30);
  t.onOrientation(reading(270, .2)); fly(t, f, 30);
  assert.equal(stage.hold, 90); assert.equal(t.frame, frame, 'a bank is not a phone turned end for end');
  t.onOrientation(reading(270)); fly(t, f, 14);
  assert.equal(stage.hold, 90, '1.4 s the other way up does not take the other hold');
  t.onOrientation(reading(90)); fly(t, f, 1); t.onOrientation(reading(270)); fly(t, f, 14);
  assert.equal(stage.hold, 90, 'nor does it with a break in it');
  fly(t, f, 1);
  assert.equal(stage.hold, 270, '1.5 s without a break does');
  assert.notEqual(t.frame, frame, 'and the frame goes with it');
  assert.equal(t.frame.neutralPitch, frame.neutralPitch, 'keeping its neutral pitch');
  assert(rolled(t, 270) < ROLL_DEAD, "and level is the new hold's");
  pass('a phone turned end for end in flight takes the other hold after 1.5 s');
});

// A phone turned end for end takes the other hold before it has come all the way round: level is the hold's, not that pose's.
for (const [from, step] of [[90, 5], [90, -5], [270, 5], [270, -5]]) onPhone(({ t }) => {
  // Paused, on a page that stays wide all the way.
  t.onOrientation(reading(from)); t.input.paused = true;
  for (let i = 1; i <= 36; i++) t.onOrientation(reading(from + step * i));
  t.input.paused = false;
  const off = rolled(t, from + 180);
  assert(off < ROLL_DEAD, `from ${from} by ${step}: held level after the turn reads ${(off / DEG).toFixed(0)} degrees of roll`);
  if (from === 270 && step === -5) pass('a phone turned end for end while paused resumes level');
});

onPhone(({ t, f }) => {
  t.onOrientation(reading(90));
  const { neutralPitch } = t.frame;
  // In flight, 40 degrees short of the other hold, and leaning further back than the frame was taken at.
  t.onOrientation(reading(230, .5)); fly(t, f, 15);
  assert.equal(stage.hold, 270);
  assert.equal(t.frame.neutralPitch, neutralPitch, "only roll is the hold's");
  t.onOrientation(reading(230));
  const off = rolled(t, 270);
  assert(off < ROLL_DEAD, `level is the new hold's, not the pose that took it: ${(off / DEG).toFixed(0)} degrees`);
  pass('a frame retaken for a new hold takes level from the hold');
});

onPhone(({ t, f }) => {
  t.onOrientation(reading(270));
  assert.equal(stage.hold, 270, 'the first reading takes the hold nearest the way up');
  assert(rolled(t, 270) < ROLL_DEAD, 'and the frame is captured after it');
  // Paused, each reading may move the hold, and the frame goes with it.
  t.input.paused = true; const frame = t.frame;
  t.onOrientation(reading(90));
  assert.equal(stage.hold, 90, 'paused, a phone turned end for end is answered at once');
  assert.notEqual(t.frame, frame); assert(rolled(t, 90) < ROLL_DEAD);
  const kept = t.frame; t.onOrientation(reading(130));
  assert.equal(t.frame, kept, 'and a reading that keeps the hold keeps the frame');
  t.input.paused = false; t.recentre(); t.onOrientation(reading(270));
  assert.equal(stage.hold, 270, 'after RECENTRE the way up is read again');
  const flown = t.frame; t.reset();
  assert.equal(t.frame, flown, 'a new sortie from a stop screen keeps the frame');
  // On the start screen, as when paused.
  t.input.running = false; t.onOrientation(reading(90));
  assert.equal(stage.hold, 90);
  t.onOrientation(reading(270));
  assert.equal(stage.hold, 270);
  pass('the hold follows the way up while nothing is flying, and the frame goes with the hold');
});

onPhone(({ t, turnPage }) => {
  // Portrait lock on: the page stays upright, and the first reading may come before the phone has been turned.
  turnPage(0);
  t.onOrientation(reading(0)); t.onOrientation(reading(40));
  assert.equal(t.frame, null, 'no neutral from a phone still held upright under a sideways picture');
  t.onOrientation(reading(60));
  assert(rolled(t, 90) < ROLL_DEAD, 'once it comes round, level is where the picture is level');
  // RECENTRE is the player asking for this very pose, and a flat phone has no way up to wait for.
  t.recentre(true); t.onOrientation(reading(0));
  assert(rolled(t, 0) < ROLL_DEAD, 'RECENTRE takes the pose as it is');
  t.recentre(); t.onOrientation(reading(0, .1));
  assert(t.frame, 'a flat phone gives a neutral at once');
  // On a page that is the picture's shape the first pose is the neutral, once the phone has been turned to it.
  turnPage(90); t.recentre(); t.onOrientation(reading(30));
  assert.equal(t.frame, null, 'a phone 60 degrees short is waited for on a wide page too');
  t.recentre(); t.onOrientation(reading(60));
  assert(rolled(t, 60) < ROLL_DEAD);
  pass('a phone still upright under a sideways picture gives no neutral');
});

onPhone(({ t, f, turnPage }) => {
  const said = () => t.hint(f, {}, t.input.paused), note = { text: 'PORTRAIT LOCK STOPS THE SCREEN TURNING', voice: 'notice' };
  t.onOrientation(reading(90)); fly(t, f, 20);
  assert.notDeepEqual(said(), note, 'not said of a page that has not turned');
  // Turned while paused is no flight disturbed.
  t.input.paused = true; turnPage(0); fly(t, f, 1); turnPage(90); fly(t, f, 1); t.input.paused = false; fly(t, f, 1);
  assert.notDeepEqual(said(), note);
  turnPage(0); fly(t, f, 1);
  assert.deepEqual(said(), note, 'the page turned under the flight');
  t.input.paused = true; fly(t, f, 100); t.input.paused = false;
  fly(t, f, 58);
  assert.deepEqual(said(), note, 'still there at 5.8 s of flight, a pause not counted');
  fly(t, f, 3);
  assert.notDeepEqual(said(), note, 'and gone after 6');
  turnPage(90); fly(t, f, 1); turnPage(0); fly(t, f, 1);
  assert.notDeepEqual(said(), note, 'once a sortie');
  t.reset(); t.onOrientation(reading(90)); fly(t, f, 8); turnPage(90); fly(t, f, 1);
  assert.deepEqual(said(), note, 'and again in the next');
  pass('a page turned under a flight is told of the portrait lock, once a sortie and for 6 s');
});

onPhone(({ t, f, turnPage }) => {
  // ENTER on an upright phone that takes a landscape lock: the page turns, and that turn is the game's own doing.
  const said = () => t.hint(f, {}, false).text, note = 'PORTRAIT LOCK STOPS THE SCREEN TURNING';
  const enter = (refused) => {
    let answer;
    screen.orientation.lock = () => ({ catch(refuse) { if (refused) refuse(); else answer = refuse; } });
    turnPage(0); t.active = false; t.enter(); sent(t, f, 8); turnPage(90); fly(t, f, 1);
    return answer;
  };
  const refuse = enter(false);
  assert.notEqual(said(), note, 'not said of the page the game has locked, taken or still being asked');
  // Refused after all: the next turn of the page is the system's.
  refuse(); turnPage(0); fly(t, f, 1);
  assert.equal(said(), note);
  t.reset(); enter(true);
  assert.equal(said(), note, 'a lock refused at once leaves the note as it was');
  pass('a page turned by the game\'s own landscape lock is not told of the portrait lock');
});

onPhone(({ t, f, turnPage }) => {
  // ENTER on an upright phone with the lock off: the phone comes round, the page follows it, and neither is a flight disturbed.
  const said = () => t.hint(f, {}, false).text, note = 'PORTRAIT LOCK STOPS THE SCREEN TURNING';
  turnPage(0); t.onOrientation(reading(0)); fly(t, f, 3);
  turnPage(90); fly(t, f, 1); assert.notEqual(said(), note, 'turned before there is a frame');
  turnPage(0); t.active = false; t.enter(); t.onOrientation(reading(50)); fly(t, f, 1);
  const settled = () => sent(t, f, 8);
  turnPage(90); fly(t, f, 1); assert.notEqual(said(), note, 'turned just after the frame was taken, as the phone still came round');
  sent(t, f, 8); turnPage(0); fly(t, f, 1);
  assert.equal(said(), note, "and a turn after that is the lock's");
  pass('turning the phone to the start picture does not use up the portrait lock note');
});

onPhone(({ t, f, turnPage }) => {
  // The frame of a phone that was waited for is taken as it arrives, leaning however it then leans.
  const lean = (inPlane) => Math.asin(Math.sqrt(1 - inPlane * inPlane));
  f.onGround = true; turnPage(0);
  t.onOrientation(reading(0)); t.onOrientation(reading(90, .4));
  assert(near(t.frame.neutralPitch, lean(.4)));
  const frame = t.frame;
  // Still moving: nothing is taken.
  for (const inPlane of [.6, .7, .8]) sent(t, f, 2, inPlane);
  assert(near(t.frame.neutralPitch, lean(.4)), 'a lean that is changing is not taken');
  fly(t, f, 30);
  assert(near(t.frame.neutralPitch, lean(.4)), 'nor is a phone that says nothing');
  t.input.paused = true; sent(t, f, 30); t.input.paused = false;
  assert(near(t.frame.neutralPitch, lean(.4)), 'nor one that is still while the flight is paused');
  sent(t, f, 4);
  assert(near(t.frame.neutralPitch, lean(.4)), 'and the count starts again after the pause');
  sent(t, f, 2);
  const first = t.frame.neutralPitch;
  assert(first < lean(.4) && first > lean(.8), 'it is eased to, not jumped to');
  sent(t, f, 30);
  assert(near(t.frame.neutralPitch, lean(.8)), 'the lean kept for half a second is the neutral');
  assert.equal(t.frame, frame, 'in the same frame');
  // Once: a later stillness moves nothing.
  sent(t, f, 30, .6);
  assert(near(t.frame.neutralPitch, lean(.8)));
  // The wheels leaving the ground takes it sooner.
  t.recentre(); t.onOrientation(reading(90, .4)); fly(t, f, 1);
  t.onOrientation(reading(90, .8)); f.onGround = false; fly(t, f, 40);
  assert(near(t.frame.neutralPitch, lean(.8)), 'taken at lift-off');
  // A new frame that was not waited for on a wide page is the pose as it is, and stays.
  turnPage(90); t.recentre(); t.onOrientation(reading(90, .4)); t.onOrientation(reading(90, .8)); fly(t, f, 30);
  assert(near(t.frame.neutralPitch, lean(.4)));
  pass('the lean of a frame that was waited for is taken again once the phone is still');
});

onPhone(({ t, f, turnPage }) => {
  const ask = 'Turn the phone to match the picture, or press RECENTRE.', said = () => t.hint(f, {}, t.input.paused).text;
  turnPage(0); t.onOrientation(reading(0));
  fly(t, f, 19); assert.notEqual(said(), ask, 'not before 2 s');
  t.input.paused = true; fly(t, f, 50); t.input.paused = false; assert.notEqual(said(), ask, 'a pause is not flying');
  fly(t, f, 2); assert.equal(said(), ask);
  t.onOrientation(reading(90)); fly(t, f, 1);
  assert.notEqual(said(), ask, 'gone once there is a frame');
  // With no reading at all there is no frame either, and that is another matter.
  t.recentre(); t.sensors = false; t.sample = null; fly(t, f, 30); assert.notEqual(said(), ask);
  // The next sortie counts its own 2 s.
  t.sensors = true; turnPage(0); t.recentre(); t.onOrientation(reading(0)); fly(t, f, 21); assert.equal(said(), ask);
  t.reset(); fly(t, f, 19); assert.notEqual(said(), ask, 'not carried from the last sortie');
  fly(t, f, 2); assert.equal(said(), ask);
  pass('a phone that does not come round to the picture is asked to, after 2 s of flight');
});

for (const [turn, angle] of [[0, 90], [90, 0], [180, 270], [270, 180]]) onPhone(({ t, turnPage }) => {
  const input = t.input;
  input.paused = true; t.onOrientation(reading(90)); input.paused = false; turnPage(angle);
  assert.equal(stage.turn, turn);
  // Where a point of the picture is on the page.
  const onPage = (x, y) => {
    const W = window.innerWidth, H = window.innerHeight;
    const [clientX, clientY] = { 0: [x, y], 90: [W - y, x], 180: [W - x, H - y], 270: [y, H - x] }[turn];
    return { clientX, clientY };
  };
  const finger = (type, target, id, x, y) => target.dispatchEvent(Object.assign(new Event(type), { pointerId: id, ...onPage(x, y) }));
  // The slot stands upright in the picture, from 100 down to 300.
  const a = onPage(30, 100), b = onPage(56, 300), left = Math.min(a.clientX, b.clientX), top = Math.min(a.clientY, b.clientY);
  const right = Math.max(a.clientX, b.clientX), bottom = Math.max(a.clientY, b.clientY);
  t.el.slot.getBoundingClientRect = () => ({ left, top, right, bottom, width: right - left, height: bottom - top });
  t.maxThrottle = 1.12;
  finger('pointerdown', t.el.track, 5, 43, 200);
  assert(near(t.throttle, .56), `turn ${turn}: half way up the slot is half the lever, ${t.throttle}`);
  finger('pointermove', window, 5, 43, 100);
  assert(near(t.throttle, 1.12), `turn ${turn}: the top of the slot is full power, ${t.throttle}`);
  finger('pointerup', window, 5, 43, 100);
  // Without sensors a drag aims: along the picture, not along the page.
  t.sensors = false; input.pendingMouse.set(0, 0);
  finger('pointerdown', t.canvas, 1, 300, 200);
  finger('pointermove', t.canvas, 1, 350, 200);
  assert(near(input.pendingMouse.x, 80) && near(input.pendingMouse.y, 0), `turn ${turn}: a drag to the right, ${input.pendingMouse.x}, ${input.pendingMouse.y}`);
  finger('pointermove', t.canvas, 1, 350, 230);
  assert(near(input.pendingMouse.x, 80) && near(input.pendingMouse.y, 48), `turn ${turn}: and down, ${input.pendingMouse.x}, ${input.pendingMouse.y}`);
  finger('pointerup', t.canvas, 1, 350, 230);
  if (turn === 270) pass('the lever and a drag answer along the picture\'s axes at every turn');
});

onPhone(({ t }) => {
  // How long a finger was on a weapon's cap is read off its own two events, not off when the page got round to them.
  const lifted = [];
  t.on('releaseWeapon', (what) => lifted.push(what));
  const touched = (type, target, at) => {
    const event = Object.assign(new Event(type), { pointerId: 9 });
    Object.defineProperty(event, 'timeStamp', { value: at });
    target.dispatchEvent(event);
  };
  touched('pointerdown', t.el.bomb, 1000); touched('pointerup', window, 1060);
  touched('pointerdown', t.el.seeker, 2000); touched('pointercancel', window, 2500);
  assert.deepEqual(lifted, [{ cap: 'bomb', tapped: true, held: .06 }, { cap: 'seeker', tapped: false, held: .5 }]);
  pass('a cap says how long the finger was on it');
  // A press on a cap that offers a weapon is marked, since its ring has longer to fill.
  const marks = new Set();
  Object.assign(t.el.bomb.classList, { add: (c) => marks.add(c), remove: (c) => marks.delete(c), toggle: (c, on) => { if (on) marks.add(c); else marks.delete(c); } });
  t.offered.bomb = { mesh: {} }; touched('pointerdown', t.el.bomb, 3000); assert(marks.has('waits')); touched('pointerup', window, 3060);
  t.offered.bomb = null; touched('pointerdown', t.el.bomb, 4000); assert(!marks.has('waits')); touched('pointerup', window, 4060);
  pass('a press on an offering cap is marked as one that waits');
});

onPhone(({ t, pauses }) => {
  // The older page, whose picture does not turn: going upright pauses it as before.
  const portrait = matchMedia('(orientation: portrait)');
  portrait.matches = true; portrait.dispatchEvent(Object.assign(new Event('change'), { matches: true }));
  assert.equal(pauses.count, 1);
  assert.equal(t.pauseIfPortrait(), true); assert.equal(pauses.count, 2);
  // The same layer once the picture may turn.
  stage.allow();
  portrait.dispatchEvent(Object.assign(new Event('change'), { matches: true }));
  assert.equal(t.pauseIfPortrait(), false); assert.equal(pauses.count, 2, 'a picture that turns itself is not paused');
  pass('an upright page pauses the flight only where the picture cannot turn');
}, { turns: false });

{
  // The weapon mode switch shows SINGLE over SALVO, and a tap chooses the word under it, read in the picture as it is drawn,
  // however that is turned within the page. The switch stands at 700, 150 in the picture, 48 by 62, and each word is touched a
  // little past it. A key, a controller and a click made with no pointer name no word, and take the other one.
  for (const [angle, turn] of [[90, 0], [0, 90], [270, 180], [180, 270]]) {
    // Where a point of the picture is on the page.
    const onPage = (x, y) => {
      const W = window.innerWidth, H = window.innerHeight;
      const at = turn === 90 ? { x: W - y, y: x } : turn === 180 ? { x: W - x, y: H - y } : turn === 270 ? { x: y, y: H - x } : { x, y };
      assert.deepEqual(toPicture(turn, at.x, at.y, W, H), { x, y });
      return at;
    };
    const mode = Object.assign(new EventTarget(), {
      classList: { add() {}, remove() {}, toggle() {} }, dataset: { words: '' },
      getBoundingClientRect() {
        const a = onPage(700, 150), b = onPage(748, 212), left = Math.min(a.x, b.x), top = Math.min(a.y, b.y), right = Math.max(a.x, b.x), bottom = Math.max(a.y, b.y);
        return { left, top, right, bottom, width: right - left, height: bottom - top };
      },
    });
    onPhone(({ t, turnPage }) => {
      t.onOrientation(reading(90));
      turnPage(angle);
      assert.equal(stage.turn, turn);
      let salvo = true, said = 'nothing';
      t.on('mode', (word) => { said = word; salvo = layer.chosenMode(salvo, word); });
      const tap = (y) => {
        said = 'nothing';
        const at = onPage(724, y);
        mode.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerId: 3, clientX: at.x, clientY: at.y }));
        window.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 3 }));
        return said;
      };
      const where = `page ${angle}`;
      assert.equal(tap(165), false, `${where}: the upper word is SINGLE`); assert.equal(salvo, false);
      assert.equal(tap(165), false); assert.equal(salvo, false, `${where}: a tap on the lit word changes nothing`);
      assert.equal(tap(197), true, `${where}: the lower word is SALVO`); assert.equal(salvo, true);
      assert.equal(tap(197), true); assert.equal(salvo, true, `${where}: nor on the lower one`);
      // Just either side of the line between them, and in the reach above and below the switch.
      assert.deepEqual([tap(180.5), tap(181.5), tap(139), tap(223)], [false, true, false, true], `${where}: the line between the words is the boundary`);
      // A click with no pointer behind it takes the other; the click that follows a tap does nothing more.
      const click = (detail) => { said = 'nothing'; mode.dispatchEvent(Object.assign(new Event('click'), { detail })); return said; };
      assert.equal(click(0), undefined); assert.equal(salvo, false, `${where}: a click without a pointer flips it`);
      assert.equal(click(0), undefined); assert.equal(salvo, true);
      assert.equal(click(1), 'nothing');
      // A switch not marked as two words has halves too small to aim at: a tap anywhere on it takes the other.
      delete mode.dataset.words;
      for (const [y, want] of [[165, false], [165, true], [197, false], [197, true]]) {
        assert.equal(tap(y), undefined, `${where}: on an unmarked switch a tap names no word`); assert.equal(salvo, want, `${where}: and takes the other`);
      }
    }, { found: { salvoMode: mode } });
  }
  assert.deepEqual([layer.chosenMode(true), layer.chosenMode(false), layer.chosenMode(true, true), layer.chosenMode(false, false)], [false, true, true, false]);
  // The mark is on the page whose words are each touched over 44 px, and not on the one whose halves are 31 px.
  const marked = (file) => /<button[^>]*id="salvoMode"[^>]*\sdata-words[\s>]/.test(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
  assert.deepEqual([marked('rebuild/game/index.html'), marked('index.html')], [true, false]);
  pass('a tap on the weapon mode switch chooses the word tapped, however the picture is turned');
}

{
  const { runs, failed, examples } = await sweep(fileURLToPath(new URL('..', import.meta.url)), { readings: [true] });
  assert.deepEqual(failed, {}, JSON.stringify(examples, null, 1));
  pass('every order and gap of a turn, a lean that stays and one that dips', { runs });
}
console.log('ALL TOUCH CHECKS PASS');
