// The game controller: what its sticks and buttons ask for, what the aircraft then does, which words name which button, and a whole
// sortie flown through the page's own link with a pretended controller on the bare simulation. Run: node tools/test_pad.mjs (chained
// from test_flight.mjs). The page itself is tools/qa_pad.mjs.
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { Flight, groundHeight, qMax } from '../physics.js';
import { Instructor } from '../control.js';
import { Sim } from '../src/sim.js';
import { Effects } from '../src/effects.js';
import { Engagement } from '../src/engagement.js';
import { ChaseCamera, MunitionCamera } from '../src/camera.js';
import { Hud } from '../src/hud.js';
import { Touch, autoGear, pressGear, seekerPress, releaseBomb } from '../src/touch.js';
import { BUTTON, DEAD, FULL, FLOOR, PadLink, Reading, SHAPES, StickFlight, bit, buttonNames, curve, markup, menuStep, padInUse, padWords, unshaped } from '../src/pad.js';
import { Pilot, watchHold } from './sortie_pilot.mjs';
import { load, tally } from './landing_pilot.mjs';
import { AIRPORT } from '../src/airport.js';
import { fileURLToPath } from 'node:url';

const V3 = (...v) => new THREE.Vector3(...v), clamp = THREE.MathUtils.clamp, DEG = Math.PI / 180;
const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// A controller as a browser hands one over.
export const fakePad = (id = 'Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)') => ({
  id, index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
  buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
});
const push = (pad, name, down = true) => { const b = pad.buttons[BUTTON[name]]; b.pressed = down; b.value = down ? 1 : 0; };

// The axis that asks for `y` of a demand, the other way round from curve().
function axisFor(y) {
  const m = Math.min(1, Math.abs(y));
  if (m < .015) return 0;
  const x = (-.4 + Math.sqrt(.16 + 2.4 * Math.max(0, m - FLOOR) / (1 - FLOOR))) / 1.2;
  return Math.sign(y) * Math.min(1, DEAD + .002 + x * (FULL - DEAD));
}

{
  assert.equal(curve(0), 0);
  for (const v of [.02, .08, DEAD, -DEAD]) assert.equal(curve(v), 0, `${v} is a stick at rest`);
  assert(curve(DEAD + .001) >= FLOOR && curve(DEAD + .001) < FLOOR + .01, 'just outside the dead zone the demand is the smallest one, not a jump');
  assert(FLOOR > .05, 'and it is past the instructor\'s own threshold');
  assert.equal(curve(FULL), 1); assert.equal(curve(1), 1); assert.equal(curve(-1), -1);
  let last = 0;
  for (let v = DEAD; v <= 1; v += .01) { assert(curve(v) >= last); assert(curve(-v) === -curve(v)); last = curve(v); }
  assert(curve((DEAD + FULL) / 2) < .4, 'half way over asks for less than half: the middle is fine');
  pass('the stick: a dead zone, a curve that is fine in the middle, and all of it at the stops', { dead: DEAD, half: +curve((DEAD + FULL) / 2).toFixed(2) });
}
{
  const pad = fakePad(), r = new Reading();
  r.read(pad); assert.equal(r.held, 0);
  push(pad, 'a'); r.read(pad); assert(r.hit('a') && r.down('a'));
  r.read(pad); assert(!r.hit('a') && r.down('a'), 'held is not pressed again');
  push(pad, 'a', false); r.read(pad); assert(r.released & bit('a')); assert(!r.down('a'));
  pad.buttons[BUTTON.rt] = { pressed: true, value: .2 }; r.read(pad); assert(!r.down('rt'), 'a trigger barely touched is not pulled');
  pad.buttons[BUTTON.rt] = { pressed: false, value: .6 }; r.read(pad); assert(r.hit('rt'));
  push(pad, 'x'); r.read(pad); r.letGo(); r.read(pad);
  assert(!r.down('x') && !r.hit('x'), 'what was down at the change does nothing');
  push(pad, 'x', false); r.read(pad); push(pad, 'x'); r.read(pad); assert(r.hit('x'), 'until it has been let go');
  pad.axes = [.5, -.25, .1, 1]; r.read(pad); assert.deepEqual([r.lx, r.ly, r.rx, r.ry], [.5, -.25, .1, 1]);
  assert.equal(buttonNames(pad.id).a, 'A');
  assert.equal(buttonNames('DualSense Wireless Controller Extended Gamepad').a, SHAPES.cross);
  assert.equal(buttonNames('Xbox Wireless Controller Extended Gamepad').x, 'X');
  assert.equal(buttonNames('Pro Controller (Vendor: 057e Product: 2009)').a, 'B', 'by place on the pad, not by the letter');
  assert.deepEqual([menuStep(-1, 4, 1), menuStep(0, 4, -1), menuStep(0, 4, 1), menuStep(3, 4, 1), menuStep(0, 0, 1)], [0, 0, 1, 3, -1]);
  pass('the buttons: new ones, held ones, a trigger\'s travel, what is let go at a change of screen, and their names', {});
}
{
  // Every line the two hint writers can say, as a controller reads it: none may name the phone, a key or the circle.
  const names = buttonNames(), lines = new Set();
  const flying = (airframe, set = {}) => {
    const f = new Flight(); f.airframe = airframe; f.reset();
    f.position.set(-1000, 800, 2000); f.velocity.set(0, 0, -150);
    Object.assign(f, { onGround: false, grounded: false, gear: false, gearPosition: 0, airborneTime: 60, alpha: .05, ias: 150 }, set);
    return f;
  };
  const states = [
    {}, { airborneTime: 3, gear: true, gearPosition: 1 }, { airborneTime: 3 }, { bombs: 0 }, { alpha: 1, stall: true }, { position: V3(12000, 900, 0) },
    { onGround: true, ias: 0, throttle: 0, velocity: V3() }, { onGround: true, ias: 20, throttle: .2 }, { onGround: true, ias: 40, throttle: 1 },
    { onGround: true, ias: 90, throttle: 1 }, { onGround: true, landed: true, ias: 40, throttle: .3 }, { onGround: true, landed: true, ias: 40, throttle: 0 },
    { bombs: 0, position: V3(0, 150, 1800), ias: 90 }, { bombs: 0, position: V3(0, 150, 1800), ias: 180 }, { bombs: 0, position: V3(0, 15, 100), gear: true, gearPosition: 1, ias: 80 },
    { bombs: 0, position: V3(-900, 600, -5200) }, { position: V3(-900, 600, -4200) },
  ];
  for (const airframe of ['typhoon', 'wyvern']) for (const set of states) {
    const f = flying(airframe, set), effects = { rangeHit: 0, engagement: null };
    for (const locked of [true, false]) {
      const hud = Object.assign(Object.create(Hud.prototype), { scratch: V3(), el: { hint: { textContent: '', className: '' } }, words: null });
      hud.updateHint(f, { locked, freeLook: false, keys: new Set(), devCamera: false }, effects, {});
      lines.add(hud.el.hint.textContent);
    }
    for (const sensors of [true, false]) for (const guard of [0, .6]) {
      const touch = Object.assign(Object.create(Touch.prototype), { sensors, fallbackNoted: !sensors, veteran: false });
      lines.add(touch.hint(f, effects, false, { state: { stallGuard: guard } }, false).text);
    }
  }
  for (const said of ['LOCKED. PRESS 5 TO FIRE.', 'PRESS L FOR THE LASER · HOLD U TO FOLLOW', 'PRESS L FOR THE LASER', 'HOLD THE CAP TO FOLLOW', 'MISSILE AWAY · HOLD U TO FOLLOW',
    'Turn the phone to match the picture, or press RECENTRE.', 'TILT UNAVAILABLE. DRAG TO AIM.', 'Click the view to take the controls. The aircraft flies towards the circle.']) lines.add(said);
  const wrong = /tilt|\bphone\b|RECENTRE|\btap\b|press [0-9GLTB]\b|\bCtrl\b|\bShift\b|\bSpace\b|\bQ and E\b|circle|the cap\b|HOLD U\b|\b2 to\b|slide the throttle/i;
  const bad = [...lines].map((line) => padWords(line, names)).filter((line) => wrong.test(line));
  assert.deepEqual(bad, [], 'lines that still name a key or the phone');
  assert(lines.size > 25, `only ${lines.size} lines were reached`);
  assert([...lines].some((line) => wrong.test(line)), 'and the check sees them in the lines as they are');
  assert.equal(padWords('LOCKED. PRESS 5 TO FIRE.', names), 'LOCKED. PRESS A TO FIRE.');
  const sony = buttonNames('054c-09cc-Wireless Controller'), said = [...lines].map((line) => padWords(line, sony));
  assert.equal(padWords('MISSILE AWAY · HOLD U TO FOLLOW', sony), `MISSILE AWAY · HOLD ${SHAPES.circle} TO FOLLOW`);
  assert.equal(padWords('LOCKED. PRESS 5 TO FIRE.', sony), `LOCKED. PRESS ${SHAPES.cross} TO FIRE.`);
  assert.deepEqual(said.filter((line) => /(hold|press) (a|b|x|y|lb|rb|lt|rt)\b|\b(LB|RB|LT|RT)\b|\bMenu\b/i.test(line)), [], 'no line names an Xbox button to a PlayStation pad');
  assert(said.some((line) => /\bR1\b/.test(line)) && said.some((line) => line !== unshaped(line)), 'and the lines do name its own');
  assert.equal(padWords('PRESS L FOR THE LASER · HOLD U TO FOLLOW', names), 'HOLD B TO FOLLOW');
  pass('every hint and notice names the controller\'s button, or says nothing of a key or the phone', { lines: lines.size });
}

// ------------------------------------------------------------------------------- the stick on the aircraft

const still = { update() {} }, quiet = { step() {}, draw() {}, fireGun() {} };
const lever = () => false;
function aircraft(bank, climb, { airframe = 'typhoon', speed = airframe === 'wyvern' ? 120 : 220, height = 1500 } = {}) {
  const flight = new Flight(), instructor = new Instructor(), sim = new Sim(), stick = new StickFlight(), aim = { active: false, direction: V3(0, 0, -1) };
  flight.airframe = airframe; flight.reset();
  flight.position.set(-1000, height, 2000);
  flight.attitude.setFromEuler(new THREE.Euler(climb * DEG, 0, -bank * DEG, 'YXZ'));
  flight.velocity.copy(flight.basis().forward).multiplyScalar(speed);
  Object.assign(flight, { onGround: false, grounded: false, gear: false, gearPosition: 0, airborneTime: 60, ias: speed, throttle: .7 });
  const read = (lx, ly) => stick.sticks({ lx, ly, down: lever });
  const bankNow = () => { const b = flight.basis(); return Math.atan2(-b.right.y, b.up.y) / DEG; };
  const climbNow = () => Math.asin(clamp(flight.velocity.y / flight.velocity.length(), -1, 1)) / DEG;
  const heading = () => Math.atan2(flight.velocity.x, -flight.velocity.z) / DEG;
  // `aimed` puts another rule for the aim in the pad's place, to show what that rule would do.
  const fly = (seconds, hz, sticks = () => [0, 0], each, aimed) => {
    for (let i = 0; i < Math.round(seconds * hz); i++) {
      read(...sticks(i / hz));
      sim.advance(1 / hz, { flight, instructor, aim, effects: quiet, engagement: still, firing: () => false, commands: () => stick.commands(flight),
        steer: (dt) => {
          if (aimed) return aimed(dt, aim);
          const direction = stick.steer(dt, flight, instructor.stallLatched);
          if (direction) aim.direction = direction;
          aim.active = !!direction;
        } });
      each?.(i / hz);
    }
  };
  return { flight, instructor, stick, aim, fly, bank: bankNow, climb: climbNow, heading };
}
// Seconds until the wings are within fifteen degrees of level and stay there half a second, or null, and the height given up.
function upright(a, seconds, hz, aimed) {
  let since = null, at = null, low = a.flight.position.y; const top = low;
  a.fly(seconds, hz, undefined, (t) => {
    if (Math.abs(a.bank()) < 15) { since ??= t; if (at === null && t - since >= .5) at = since; } else since = null;
    low = Math.min(low, a.flight.position.y);
  }, aimed);
  return { at, lost: top - low };
}
{
  // Let go at any bank, climbing or diving: upright by the shorter way, the same angle held, the same way kept.
  const worst = { typhoon: 0, wyvern: 0 };
  for (const airframe of ['typhoon', 'wyvern']) for (const hz of [60, 120, 144]) for (const climb of [-30, 0, 20]) for (const bank of [60, 90, 120, 150, 180, -135, -90]) {
    const a = aircraft(bank, climb, { airframe }), where = `${airframe} ${bank} of bank, ${climb} of climb, ${hz} frames`;
    let turned = null, way = 0;
    a.fly(.3, hz); turned = a.bank(); way = Math.abs(bank) === 180 ? -1 : Math.sign(Math.abs(bank) - Math.abs(turned));
    assert(way >= 0 || Math.abs(bank) === 180, `${where}: rolls the longer way, ${turned.toFixed(0)}`);
    const { at, lost } = upright(a, 6, hz);
    assert(at !== null && at + .3 < 3, `${where}: upright in ${at === null ? 'never' : at + .3}`);
    if (climb >= 0) assert(lost < 80, `${where}: ${lost.toFixed(0)} m given up`);
    assert(Math.abs(a.climb() - climb) < 3, `${where}: climbing at ${a.climb().toFixed(1)}, left at ${climb}`);
    assert(Math.abs(a.heading()) < 10, `${where}: heading ${a.heading().toFixed(1)}`);
    worst[airframe] = Math.max(worst[airframe], at + .3);
  }
  pass('let go at any bank, it rolls upright by the shorter way, keeps its climb or dive and its heading', { slowest: worst });
}
{
  // The angle it was left at may be well above the path: on its back the aim must not ask for it, or the aircraft stays there and
  // goes into the ground. It is rolled upright first and pulled after.
  const report = [];
  for (const airframe of ['typhoon', 'wyvern']) for (const [path, kept] of [[0, 25], [-20, 10], [-30, 30]]) for (const bank of [150, 180]) {
    const made = () => { const a = aircraft(bank, path, { airframe }); a.stick.climb = kept * DEG; a.stick.fresh = false; return a; };
    const a = made(), good = upright(a, 10, 120), where = `${airframe} on its back, path ${path}, left at ${kept}`;
    assert(good.at !== null && good.at < 3, `${where}: upright in ${good.at}`);
    assert(Math.abs(a.climb() - kept) < 6, `${where}: climbing at ${a.climb().toFixed(1)}`);
    // The aim itself, whatever the instructor makes of it: no climb or dive of its own past sixty of bank, all of the kept one under
    // twenty-five, and part of it between.
    const asked = (at) => { const c = made(); c.flight.attitude.setFromEuler(new THREE.Euler(path * DEG, 0, -at * DEG, 'YXZ')); return Math.asin(c.stick.steer(1 / 120, c.flight).y) / DEG; };
    for (const at of [bank, 90, 61, -90]) assert(Math.abs(asked(at) - path) < .5, `${where}: at ${at} of bank the aim asks for ${asked(at).toFixed(1)}`);
    for (const at of [24, 0, -20]) assert(Math.abs(asked(at) - kept) < .5, `${where}: at ${at} of bank the aim asks for ${asked(at).toFixed(1)}`);
    assert(asked(42) > path + 2 && asked(42) < kept - 2, `${where}: half way it asks for ${asked(42).toFixed(1)}`);
    report.push([airframe, path, kept, bank, +good.at.toFixed(1)]);
  }
  pass('left climbing and rolled on to its back, it is upright in under three seconds: the aim asks for no pull until the bank is off', { rows: report.length, first: report[0], dive: report.at(-1) });
}
{
  // Hands off with no aim at all flattens out: the climb is kept by the aim the stick gives.
  const a = aircraft(0, 20), b = aircraft(0, 20);
  a.fly(6, 120); b.fly(6, 120, undefined, undefined, (dt, aim) => { aim.active = false; });
  assert(Math.abs(a.climb() - 20) < 2, `kept ${a.climb()}`);
  assert(Math.abs(b.climb()) < 5, `with no aim it is ${b.climb()}`);
  const c = aircraft(0, -25); c.fly(4, 60);
  assert(Math.abs(c.climb() + 25) < 2 && Math.abs(c.bank()) < 5, `the dive is ${c.climb()}`);
  pass('stick let go, a climb stays a climb and a dive a dive', { climb: +a.climb().toFixed(1), noAim: +b.climb().toFixed(1), dive: +c.climb().toFixed(1) });
}
{
  // A loop on the stick alone: pull and hold. The wings are left alone, the stall guard holds, and it comes out upright.
  for (const airframe of ['typhoon', 'wyvern']) {
    const a = aircraft(0, 0, { airframe, speed: airframe === 'wyvern' ? 185 : 250, height: 2000 });
    a.flight.throttle = 1;
    let round = 0, stalled = 0, lean = 0, was = a.flight.basis().forward.clone(), done = null;
    a.fly(40, 120, () => [0, done === null ? 1 : 0], (t) => {
      const b = a.flight.basis(), now = b.forward;
      if (done === null) {
        round += was.angleTo(now) / DEG;
        stalled += a.flight.stall ? 1 : 0;
        lean = Math.max(lean, Math.abs(b.right.y));
        if (round >= 355) done = t;
      }
      was.copy(now);
    });
    assert(done !== null, `${airframe}: the loop got ${round.toFixed(0)} degrees round`);
    assert(stalled < 60, `${airframe}: stalled for ${stalled} frames`);
    assert(lean < .2, `${airframe}: the wings went ${(Math.asin(lean) / DEG).toFixed(0)} degrees out of the plane of the loop`);
    assert(Math.abs(a.bank()) < 10 && !a.flight.crashed, `${airframe}: out of it at ${a.bank().toFixed(0)} of bank`);
    pass(`a loop on the ${airframe} with the stick held back`, { seconds: +done.toFixed(1), height: Math.round(a.flight.position.y), stalled });
  }
}
{
  // The vertical: up to it, let go there, and it goes on up without rolling itself about. Then a roll, held over.
  const a = aircraft(0, 0, { speed: 280, height: 1500 });
  a.flight.throttle = 1.12;
  let t0 = 0;
  while (a.flight.basis().forward.y < Math.sin(84 * DEG) && t0 < 15) { a.fly(1 / 60, 60, () => [0, .8]); t0 += 1 / 60; }
  const right = a.flight.basis().right.clone(), from = a.flight.position.y;
  let swung = 0; a.fly(2, 60, undefined, () => { swung = Math.max(swung, right.angleTo(a.flight.basis().right) / DEG); });
  assert(a.climb() > 75 && a.flight.position.y - from > 250, `up at ${a.climb().toFixed(0)}, ${Math.round(a.flight.position.y - from)} m gained`);
  assert(swung < 25, `it swung ${swung.toFixed(0)} degrees about itself`);
  pass('the vertical: stick let go there, it holds it', { climb: +a.climb().toFixed(0), gained: Math.round(a.flight.position.y - from), swung: +swung.toFixed(0) });

  const b = aircraft(0, 0);
  let rolled = 0, last = 0; b.fly(4, 120, () => [1, 0], () => { const now = b.bank(); rolled += Math.abs(wrap((now - last) * DEG)) / DEG; last = now; });
  assert(rolled > 360, `rolled ${rolled.toFixed(0)} degrees in four seconds`);
  const out = upright(b, 5, 120);
  assert(out.at !== null && out.at < 2.5);
  pass('a roll: held over it goes round, let go it stops upright', { rolled: Math.round(rolled), stopped: +out.at.toFixed(1) });
}
{
  // Back stick in a hard turn and at low speed goes through the instructor: the stall guard still holds.
  const a = aircraft(0, 0, { speed: 110 });
  a.flight.throttle = 0;
  let stalled = 0; a.fly(8, 120, () => [0, 1], () => { stalled = a.flight.crashed ? 1e9 : Math.max(stalled, a.flight.alpha); });
  assert(stalled < .42, `angle of attack reached ${stalled.toFixed(2)} rad`);
  pass('full back stick slow with the throttle shut does not get past the instructor\'s limits', { alpha: +stalled.toFixed(2) });
}
{
  // Inside the dead zone nothing is touched at all, and just outside it the difference is small.
  const run = (lx, ly) => { const a = aircraft(0, 0); a.fly(1, 120, () => [lx, ly]); return { p: a.flight.position.clone(), bank: a.bank(), climb: a.climb() }; };
  const rest = run(0, 0), inside = run(DEAD - .01, -(DEAD - .01)), roll = run(DEAD + .005, 0), pull = run(0, DEAD + .005);
  assert(inside.p.distanceTo(rest.p) < 1e-9);
  assert(Math.abs(roll.bank - rest.bank) < 16, `a touch of roll turns ${(roll.bank - rest.bank).toFixed(0)} degrees in a second`);
  const up = pull.climb - rest.climb;
  assert(up > 0 && up < 2.5, `a touch of pull raises the path ${up.toFixed(1)} degrees in a second`);
  pass('a drifting stick flies nothing, and the first touch past it is a fine one', { roll: +(roll.bank - rest.bank).toFixed(1), climb: +up.toFixed(2) });
}

// ------------------------------------------------------------------------------- the link, and a sortie through it

{
  // Both families by the string each browser writes: Chromium's numbers after the name, Firefox's before it, WebKit's name alone.
  const families = {
    playstation: ['Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 05c4)',
      'Wireless Controller (Vendor: 054c Product: 09cc)', '054c-09cc-Wireless Controller', '54c-9cc-Wireless Controller',
      'DUALSHOCK 4 Wireless Controller Extended Gamepad', 'DUALSHOCK4 Wireless Controller Extended Gamepad'],
    dualsense: ['DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0df2)',
      '054c-0ce6-Wireless Controller', 'DualSense Wireless Controller Extended Gamepad'],
    xbox: ['Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', '045e-02ea-Xbox One Controller', 'xinput',
      'Xbox Wireless Controller Extended Gamepad', 'Pad (STANDARD GAMEPAD Vendor: 1234 Product: 054c)', '046d-c216-Logitech Dual Action', ''],
  };
  for (const [family, ids] of Object.entries(families)) for (const id of ids) {
    const n = buttonNames(id), drawn = markup([n.a, n.b, n.x, n.y].join(' '));
    if (family === 'xbox') assert.deepEqual([n.a, n.b, n.x, n.y, n.lb, n.rb, n.lt, n.rt, n.menu, n.view], ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Menu', 'View'], id);
    else {
      assert.deepEqual([n.lb, n.rb, n.lt, n.rt, n.menu, n.view], ['L1', 'R1', 'L2', 'R2', 'Options', family === 'dualsense' ? 'Create' : 'Share'], id);
      assert.deepEqual([...drawn.matchAll(/aria-label="(\w+)"/g)].map((m) => m[1]), ['Cross', 'Circle', 'Square', 'Triangle'], id);
      assert(/<svg /.test(drawn) && drawn === drawn.replace(/[\uE000-\uE003]/g, ''), `${id}: drawn as shapes`);
    }
  }
  assert.equal(markup('A < B'), 'A &lt; B');
  pass('both families are told from each browser\'s id string, and a PlayStation pad\'s shapes are drawn', { ids: Object.values(families).flat().length });
}

// The page as far as PadLink asks for it, and the input as far as it writes to it.
export function standIn(pad) {
  const classes = new Set(), listeners = {};
  const page = {
    body: { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) } },
    activeElement: null, getElementById: () => null, querySelectorAll: () => [],
  };
  const events = { addEventListener: (type, fn) => (listeners[type] ||= []).push(fn) };
  const input = {
    paused: false, padLock: false, byPad: false, stopScreen: false, worldAim: null, aimState: { direction: null, active: false },
    pendingMouse: new THREE.Vector2(), look: new THREE.Vector2(), touchLook: false, returningLook: false, gunHeld: false, zoomHeld: false,
    watchHeld: false, fired: [], setPaused(v) { this.paused = v; }, exitLock() {}, fire(name) { this.fired.push(name); },
  };
  const pads = [pad], device = { getGamepads: () => pads };
  const send = (type, event = {}) => { for (const fn of listeners[type] || []) fn({ timeStamp: 0, ...event }); };
  return { classes, page, events, input, device, pads, send };
}
function sortie() {
  const scene = new THREE.Scene(), library = { has: (n) => !/prop|rotor/.test(n), asset: () => new THREE.Group() };
  const effects = new Effects(library, scene, new THREE.PlaneGeometry(1, 1), null), flight = new Flight(); flight.reset();
  const store = () => flight.position.clone().add(V3(0, -1, 0));
  const craft = { resetMissiles() {}, resetRockets() {}, resetStores() {}, releaseMissile: store, releaseRocket: store, releaseStore: store };
  const engagement = new Engagement(library, scene, effects, craft, null), instructor = new Instructor(), sim = new Sim();
  const chase = new ChaseCamera(16 / 9), watch = new MunitionCamera((x, z) => Math.max(-82.6, groundHeight(x, z)), () => [...engagement.airTargets, ...effects.targets]);
  const pad = fakePad(), stand = standIn(pad), { input } = stand;
  let link;
  input.fire = (name) => {
    input.fired.push(name);
    if (name === 'gear') pressGear(flight);
    if (name === 'target') engagement.designate(flight, input.aimState);
  };
  link = new PadLink({ input, touch: null, audio: {}, hud: { end: false, words: null, el: { help: { classList: { contains: () => true } } }, toggleHelp() {} },
    flight, instructor, page: stand.page, events: stand.events, device: stand.device, game: {
      running: () => true, touring: () => false, lost: () => false, seeker: () => seekerPress(engagement, flight),
      bomb: () => releaseBomb(engagement, effects, flight, craft, input.aimState), endTour() {}, repaint() {},
    } });
  link.watching = true;
  return { effects, flight, engagement, instructor, sim, chase, watch, pad, stand, link, scene, craft };
}

const snapshot = Function(`return (${/^(function snapshot\(r\) \{[\s\S]*?^\})/m.exec((await import('node:fs')).readFileSync(new URL('./qa_sortie.mjs', import.meta.url), 'utf8').replace(/\r/g, ''))[1]})`)();
const NONE = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: false, airbrake: false };

{ // In the tour the cross goes from place to place, the right stick looks round, and three buttons leave.
  const pad = fakePad(), stand = standIn(pad), said = []; let touring = true;
  const link = new PadLink({ input: stand.input, touch: null, audio: {}, hud: { end: false, words: null, el: { help: { classList: { contains: () => true } } }, toggleHelp() {} }, flight: new Flight(), instructor: new Instructor(), page: stand.page, events: stand.events, device: stand.device,
    game: { running: () => true, touring: () => touring, lost: () => false, seeker() {}, bomb() {}, repaint() {}, endTour() { said.push('end'); }, tourGo(way) { said.push(way); }, tourLook(right, up, dt) { said.push([Math.sign(right), Math.sign(up), dt > 0]); } } });
  stand.input.paused = true; const frames = (n) => { for (let i = 0; i < n; i++) link.frame(1 / 60); }, did = (press) => { said.length = 0; press(); frames(3); return said.slice(); };
  push(pad, 'up'); frames(4); push(pad, 'up', false); frames(4);
  for (const [name, what] of [['left', -1], ['right', 1], ['a', 'end'], ['b', 'end'], ['menu', 'end']]) { assert.deepEqual(did(() => push(pad, name)), [what], `${name} in the tour`); assert.deepEqual(did(() => push(pad, name, false)), []); }
  const turned = did(() => { pad.axes[2] = 1; pad.axes[3] = -1; }); assert(turned.length && turned.every((t) => t[0] === 1 && t[1] === 1 && t[2]), `the stick to the right and up: ${JSON.stringify(turned)}`); assert.deepEqual(did(() => { pad.axes[2] = pad.axes[3] = 0; }), []); touring = false; assert.deepEqual(did(() => push(pad, 'left')), []);
  pass('in the tour the cross goes from place to place and the right stick looks round');
}

// The pilot of the played sortie, with a controller in its hands: what it wants done is turned into stick and button positions, and
// only those reach the aircraft, through PadLink as the shell calls it.
function padCockpit(world) {
  const { flight, engagement, effects, instructor, sim, chase, watch, pad, link } = world, input = link.input;
  const hands = { aim: V3(0, 0, -1), lever: 0, brake: false, gun: false }, kept = {};
  const state = { flight, effects, engagement, followingMunition: null };
  // Sticks for a turn of the path towards what is wanted: the lift is rolled to where the turn and the weight need it, then pulled;
  // a small demand straight downwards is pushed, without rolling on to its back.
  function sticks() {
    const basis = flight.basis(), v = flight.velocity, speed = Math.max(40, v.length()), want = hands.aim;
    const path = v.length() >= 40 ? v.clone().normalize() : basis.forward.clone();
    let lx = 0, ly = 0;
    if (flight.onGround) {
      lx = clamp(3 * wrap(Math.atan2(want.x, -want.z) - Math.atan2(path.x, -path.z)), -1, 1);
      ly = want.y > .02 ? .4 : 0;
    } else {
      const across = (u) => u.clone().addScaledVector(path, -u.dot(path));
      const error = path.angleTo(want), turn = across(want).normalize().multiplyScalar(speed * Math.min(.7, error));
      turn.x *= .7; turn.z *= .7; turn.y *= 1.8;
      const need = turn.add(across(V3(0, 9.81, 0))), lift = across(basis.up).normalize(), side = path.clone().cross(lift).normalize();
      let roll = Math.atan2(need.dot(side), need.dot(lift)), pull = need.length();
      if (Math.abs(roll) > 2 && need.y < 0 && pull < 15) { roll -= Math.sign(roll) * Math.PI; pull = -pull; }
      const limit = qMax(speed, flight.spec), q = Math.abs(roll) > 1 ? 0 : (pull * Math.cos(roll) - 9.81 * lift.y) / speed;
      const bank = Math.atan2(-basis.right.y, basis.up.y);
      if (error > .008 || Math.abs(bank) > .06) {
        lx = Math.abs(roll) > .03 ? clamp(.6 * roll, -.7, .7) : 0;
        ly = clamp(q / (q > 0 ? limit.pull : limit.push), -1, 1);
      }
    }
    pad.axes[0] = axisFor(lx); pad.axes[1] = axisFor(ly);
    push(pad, 'rb', flight.throttle < hands.lever - .02);
    push(pad, 'lb', hands.brake || flight.throttle > hands.lever + .02);
  }
  const frame = (fly = true) => {
    if (fly) sticks();
    link.frame(1 / 60);
    sim.advance(1 / 60, { flight, effects, engagement, instructor, aim: input.aimState,
      steer: link.flying ? (step) => link.steer(step) : null, commands: () => (link.flying ? link.commands() : NONE),
      firing: () => input.gunHeld, after: () => { autoGear(flight); if (link.flying) link.sighted(); } });
    effects.draw(1 / 60, flight, chase.camera, 0);
    watch.update(chase.camera, effects.lastMunition, input.watchHeld, 1 / 60, !!flight.crashed);
    state.followingMunition = watch.target;
    watchHold(state, kept);
  };
  const tap = (name) => { push(pad, name); frame(); frame(); push(pad, name, false); frame(); };
  const flown = { frames: 0 };
  return {
    frame, tap, flown,
    look: async () => ({ ...snapshot(state), hold: { from: kept.from, to: kept.to } }), picture: async () => {},
    steer: async (d) => hands.aim.set(...d), lever: async (x) => { hands.lever = x; }, brake: async (on) => { hands.brake = on; },
    trigger: async (on) => { push(pad, 'rt', on); }, hold: async (on) => { push(pad, 'b', on); frame(); },
    press: async (name) => tap({ gear: 'down', seeker: 'a', missile: 'a', bomb: 'x', laser: 'up' }[name]),
    tick: async () => { for (let i = 0; i < 4; i++) { frame(); flown.frames++; } },
  };
}
{
  const world = sortie(), cockpit = padCockpit(world), { flight, pad, link, stand } = world, checks = [], failed = [];
  const check = (name, ok, data) => { checks.push(name); if (!ok) failed.push([name, data]); };
  const pilot = new Pilot(cockpit, { check });
  cockpit.frame(false);
  assert(!link.flying && !link.used, 'a controller lying there has nothing');
  await pilot.takeOff();
  assert(link.flying && link.used && stand.classes.has('padfly'), 'the shoulder button took the aircraft');

  // A loop over the field, on the stick alone, then hands off.
  await pilot.until((s) => s.agl > 700 && s.speed > 220, (s) => V3(s.v.x, Math.hypot(s.v.x, s.v.z) * .25, s.v.z), 'climbing to loop', { power: 1.12, low: true, seconds: 60 });
  let round = 0; const was = flight.basis().forward.clone();
  push(pad, 'rb');
  for (let i = 0; i < 60 * 40 && round < 355; i++) {
    pad.axes[0] = 0; pad.axes[1] = 1; cockpit.frame(false);
    const now = flight.basis().forward; round += was.angleTo(now) / DEG; was.copy(now);
  }
  pad.axes[1] = 0;
  for (let i = 0; i < 180; i++) cockpit.frame(false);
  const b = flight.basis(), bank = Math.atan2(-b.right.y, b.up.y) / DEG;
  check('a loop', round >= 355 && !flight.crashed && Math.abs(bank) < 10, { round, bank, height: flight.position.y });

  await pilot.missile('MIG', { picture: 'missile' });

  // Given back and taken again in flight: neither change moves the aircraft or the throttle.
  await pilot.until((s) => s.agl > 300 && Math.abs(s.v.y) < 25, (s) => V3(s.v.x, 0, s.v.z), 'levelling', { seconds: 40 });
  const step = () => { const p = flight.velocity.clone().normalize(), t = flight.throttle; return () => ({ turned: p.angleTo(flight.velocity.clone().normalize()) / DEG, throttle: Math.abs(flight.throttle - t) }); };
  push(pad, 'rb', false); push(pad, 'lb', false); pad.axes.fill(0); cockpit.frame(false);
  let since = step();
  stand.send('mousemove', { movementX: 40, movementY: 0 });
  assert(!link.flying && !link.used && !stand.classes.has('padfly'), 'a mouse moved takes it back');
  assert(link.input.worldAim.angleTo(flight.velocity) < 1e-6, 'and starts from where the aircraft is going');
  link.input.aimState.direction = link.input.worldAim; link.input.aimState.active = true;
  for (let i = 0; i < 30; i++) cockpit.frame(false);
  check('nothing jumps as the mouse takes over', since().turned < 3 && since().throttle < 1e-6, since());
  since = step();
  pad.axes[0] = DEAD + .02; cockpit.frame(false); pad.axes[0] = 0; for (let i = 0; i < 30; i++) cockpit.frame(false);
  check('nothing jumps as the stick takes over', link.flying && since().turned < 4 && since().throttle < 1e-6, since());

  await pilot.land();
  assert.deepEqual(failed, [], 'the sortie by controller');
  assert(flight.landed && !flight.crashed);
  pass('a whole sortie by controller on the bare simulation: take-off, a loop, a missile on the MiG, a landing', { checks: checks.length, minutes: +(cockpit.flown.frames / 3600).toFixed(1), stopped: Math.round(flight.position.z) });
}
{
  // What the link does with a controller that goes away, and with a button held across a change of screen.
  const world = sortie(), { link, pad, stand, flight } = world, input = link.input;
  link.frame(1 / 60);
  push(pad, 'rt'); link.frame(1 / 60); assert(input.gunHeld, 'the right trigger fires');
  push(pad, 'rt', false); link.frame(1 / 60); assert(!input.gunHeld);
  push(pad, 'lt'); push(pad, 'b'); link.frame(1 / 60); assert(input.zoomHeld && input.watchHeld);
  push(pad, 'lt', false); push(pad, 'b', false); link.frame(1 / 60); assert(!input.zoomHeld && !input.watchHeld);
  for (const [name, fired] of [['y', 'camera'], ['down', 'gear'], ['up', 'target']]) {
    push(pad, name); link.frame(1 / 60); push(pad, name, false); link.frame(1 / 60);
    assert.equal(input.fired.at(-1), fired, `${name} asks for ${fired}`);
  }
  pad.axes[2] = 1; for (let i = 0; i < 30; i++) link.frame(1 / 60);
  assert(input.touchLook && input.look.x > 2, 'the right stick looks round');
  pad.axes[2] = 0; link.frame(1 / 60); assert(!input.touchLook, 'and lets go');
  push(pad, 'menu'); link.frame(1 / 60); assert(input.paused, 'Menu pauses');
  link.frame(1 / 60); assert(input.paused, 'and, held, does not come straight back');
  push(pad, 'menu', false); link.frame(1 / 60); input.setPaused(false);
  Object.assign(flight, { onGround: false }); flight.velocity.set(0, 0, -150);
  pad.axes[1] = .6; push(pad, 'rt'); link.frame(1 / 60); assert(link.flying);
  assert.equal(padInUse(), pad);
  stand.pads[0] = null; link.frame(1 / 60);
  assert.equal(padInUse(), null, 'none in use once it has gone');
  assert(input.paused && !link.flying && !input.gunHeld && !input.padLock, 'gone in flight, the game pauses and holds nothing');
  assert.equal(link.said, 'Controller disconnected.');
  input.setPaused(false); link.frame(1 / 60); assert.equal(link.said, '', 'and says so only until it goes on');
  pass('every button does its one thing; a controller that goes away pauses the game and lets go of everything', {});
}
{
  // One controller put down for another in flight: the names follow the one in the hand, and it can be asked for.
  const { link, pad, stand, flight } = sortie(), line = { textContent: '', innerHTML: '' };
  Object.assign(flight, { onGround: false }); flight.velocity.set(0, 0, -150);
  assert.equal(padInUse(), null, 'none in use before one is touched');
  link.frame(1 / 60);
  push(pad, 'y'); link.frame(1 / 60); push(pad, 'y', false); link.frame(1 / 60);
  assert.equal(padInUse(), pad);
  link.hud.words(line, 'LOCKED. PRESS 5 TO FIRE.');
  assert.equal(line.textContent, 'LOCKED. PRESS A TO FIRE.');
  const other = Object.assign(fakePad(), { index: 1, id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)' });
  stand.pads.push(other); for (let i = 0; i < 30; i++) link.frame(1 / 60);
  push(other, 'y'); link.frame(1 / 60);
  assert.equal(padInUse(), other, 'the one a button is pressed on');
  link.hud.words(line, 'LOCKED. PRESS 5 TO FIRE.');
  assert(line.innerHTML.includes('aria-label="Cross"'), `the line draws the cross: ${line.innerHTML}`);
  push(other, 'y', false); link.frame(1 / 60);
  other.id = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)'; link.frame(1 / 60);
  line.textContent = ''; link.hud.words(line, 'LOCKED. PRESS 5 TO FIRE.');
  assert.equal(line.textContent, 'LOCKED. PRESS A TO FIRE.', 'and one swapped in the same place');
  link.giveBack(); assert.equal(padInUse(), null, 'none in use once the mouse has the aircraft');
  pass('a controller swapped in flight changes the names, and the one in use can be asked for', {});
}

// ------------------------------------------------------------------------------- the rules of the hands
// Each is run whether or not the one before it held, and every one that did not is named at the end. Buttons are pressed by their
// numbers in the standard mapping, not by the module's own names for them.

const broken = [];
async function held(name, run) {
  try { pass(name, (await run()) || {}); }
  catch (error) { const why = String(error.message).split('\n')[0]; broken.push(name); console.log('FAIL', name, JSON.stringify(why)); }
}
const at = (pad, index, down = true) => { pad.buttons[index].pressed = down; pad.buttons[index].value = down ? 1 : 0; };
// A sortie with the game's own answers counted, and the shell's steps.
function world() {
  const w = sortie(), { link } = w, asked = { seeker: 0, bomb: 0 };
  link.input.canvas = {};
  Object.assign(link.game, { seeker: () => asked.seeker++, bomb: () => asked.bomb++ });
  return Object.assign(w, { asked });
}
const frames = (w, n = 1) => { for (let i = 0; i < n; i++) w.link.frame(1 / 60); };
function aloft(w, { bank = 0, climb = 0, speed = 200, height = 1500 } = {}) {
  const f = w.flight;
  f.reset(); f.position.set(-1000, height, 2000);
  f.attitude.setFromEuler(new THREE.Euler(climb * DEG, 0, -bank * DEG, 'YXZ'));
  f.velocity.copy(f.basis().forward).multiplyScalar(speed);
  Object.assign(f, { onGround: false, grounded: false, gear: false, gearPosition: 0, airborneTime: 60, ias: speed, throttle: .7 });
}
function fly(w, seconds) {
  const { link, flight, effects, engagement, instructor, sim } = w, input = link.input;
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    link.frame(1 / 60);
    if (!link.flying && input.worldAim) { input.aimState.direction = input.worldAim; input.aimState.active = true; }
    sim.advance(1 / 60, { flight, effects, engagement, instructor, aim: input.aimState, steer: link.flying ? (step) => link.steer(step) : null,
      commands: () => (link.flying ? link.commands() : NONE), firing: () => input.gunHeld, after: link.flying ? () => link.sighted() : null });
  }
}
const bankOf = (f) => { const b = f.basis(); return Math.atan2(-b.right.y, b.up.y) / DEG; };
const tap = (w, index, pad = w.pad) => { at(pad, index); frames(w, 2); at(pad, index, false); frames(w, 2); };
const mouse = (w) => w.stand.send('mousemove', { movementX: 40, movementY: 0 });
const phone = (w) => (w.link.touch = { active: true, sensors: true, throttle: 0, roll: 0, pitch: 0, renderThrottle() {}, onOrientation() {} });
function drag(w, far = 60) {
  w.stand.send('pointerdown', { target: w.link.input.canvas, pointerId: 1, clientX: 100, clientY: 100 });
  w.stand.send('pointermove', { pointerId: 1, clientX: 100 + far, clientY: 100 });
  w.stand.send('pointerup', { pointerId: 1 });
}
const later = () => new Promise((r) => setTimeout(r, 0));

await held('each button of the standard mapping does its own thing, by its number', () => {
  const w = world(), { link, pad, flight, asked, stand } = w, input = link.input, fired = () => input.fired.at(-1);
  let sheet = 0; link.hud.toggleHelp = () => sheet++;
  aloft(w); frames(w);
  tap(w, 0); assert.deepEqual([asked.seeker, asked.bomb], [1, 0], '0, the bottom face button, is the seeker');
  tap(w, 2); assert.deepEqual([asked.seeker, asked.bomb], [1, 1], '2, the left one, is the bomb');
  at(pad, 1); frames(w); assert(input.watchHeld && asked.bomb === 1, '1, the right one, watches'); at(pad, 1, false); frames(w);
  tap(w, 3); assert.equal(fired(), 'camera', '3 is the camera');
  tap(w, 12); assert.equal(fired(), 'target');
  tap(w, 13); assert.equal(fired(), 'gear');
  tap(w, 8); assert.equal(sheet, 1, '8 is the sheet');
  at(pad, 7); frames(w); assert(input.gunHeld, '7 fires'); at(pad, 7, false); frames(w);
  at(pad, 6); frames(w); assert(input.zoomHeld, '6 zooms'); at(pad, 6, false); frames(w);
  flight.throttle = .5; at(pad, 5); frames(w); assert.equal(link.stick.throttle, 1, '5 opens the throttle'); at(pad, 5, false);
  at(pad, 4); frames(w); assert.equal(link.stick.throttle, -1, '4 closes it'); at(pad, 4, false); frames(w);
  tap(w, 9); assert(input.paused, '9 pauses');
});

await held('the press that shows a controller to the page does nothing else', () => {
  const w = world(), { link, pad } = w;
  aloft(w); at(pad, 3); frames(w, 3);
  assert(link.used, 'it says which thing is in the hand');
  assert.deepEqual(link.input.fired, [], 'and works nothing');
});

await held('what is held across a change of screen does nothing until it is let go', () => {
  const w = world(), { link, pad } = w, input = link.input;
  aloft(w); frames(w);
  input.setPaused(true); frames(w); at(pad, 5); at(pad, 1); frames(w);
  input.setPaused(false); frames(w, 3);
  assert(!link.flying && !input.watchHeld, `held from the pause screen it flies ${link.flying}, watches ${input.watchHeld}`);
  at(pad, 5, false); at(pad, 1, false); frames(w); at(pad, 5); frames(w);
  assert(link.flying, 'pressed again it takes the aircraft');
});

await held('a stick still held over does not take the aircraft back from the mouse', () => {
  const w = world(), { link, pad } = w;
  aloft(w); frames(w); pad.axes[0] = 1; frames(w); assert(link.flying);
  mouse(w); frames(w, 300);
  assert(!link.flying, 'held over, it stays with the mouse');
  pad.axes[0] = 0; frames(w); pad.axes[0] = 1; frames(w);
  assert(link.flying, 'let go and pushed again, it takes over');
});

await held('a stick resting off the centre takes nothing, and holds nothing off', () => {
  for (const rest of [.13, .15, .18, .22]) for (const [x, y] of [[rest, 0], [0, -rest]]) {
    const w = world(), { link, pad, stand, flight } = w, where = `resting at ${x} ${y}`;
    aloft(w); pad.axes[0] = x; pad.axes[1] = y; fly(w, 10);
    assert(!link.used && !link.flying && !stand.classes.has('pad'), `${where}, untouched: used ${link.used}, flying ${link.flying}`);
    assert(Math.abs(bankOf(flight)) < 5, `${where}, untouched: banked ${bankOf(flight).toFixed(0)}`);
    pad.axes[0] = 1; frames(w); assert(link.flying, `${where}: pushed over, it takes the aircraft`);
    // Released, a worn stick may come nearer the middle than it was found: that is at rest too.
    pad.axes[0] = -Math.sign(x) * .05; pad.axes[1] = -Math.sign(y) * .05; frames(w); assert(!link.stick.roll && !link.stick.pitch, `${where}: just past the true middle it asks for ${link.stick.roll} ${link.stick.pitch}`);
    pad.axes[1] = y;
    pad.axes[0] = x; frames(w, 30); mouse(w); frames(w, 30); assert(!link.flying, `${where}: given back, it stays given back`);
    pad.axes[0] = -1; frames(w); assert(link.flying, `${where}: and takes over again`);
    pad.axes[0] = x; link.stop(); link.reset(); frames(w, 30); pad.axes[0] = 1; frames(w);
    assert(link.flying, `${where}: and in a new sortie begun by hand`);
  }
});

await held('an unsteady thumb brings both aircraft home', async () => {
  const game = await load(fileURLToPath(new URL('..', import.meta.url))), rate = (airframe, many) => tally(game, { airframe, stick: true }, many);
  const typhoon = rate('typhoon', 60), wyvern = rate('wyvern', 20);
  assert(typhoon.landed >= .88, `the Typhoon landed ${Math.round(typhoon.landed * 100)} in 100: ${JSON.stringify(typhoon.ends)}`);
  assert(wyvern.landed >= .95, `the Wyvern landed ${Math.round(wyvern.landed * 100)} in 100: ${JSON.stringify(wyvern.ends)}`);
  return { typhoon: typhoon.landed, wyvern: wyvern.landed };
});

await held('let go or pushed in a dive over the runway, wheels down, it comes down as a landing; anywhere else it dives as asked', () => {
  const dive = (z, push, gear = true) => {
    const flight = new Flight(), stick = new StickFlight(); flight.reset();
    flight.position.set(AIRPORT.spawn[0], 12, z); flight.velocity.set(0, -8, -80); flight.attitude.setFromAxisAngle({ x: 1, y: 0, z: 0 }, -.02);
    Object.assign(flight, { onGround: false, grounded: false, gear, gearPosition: gear ? 1 : 0, airborneTime: 60, throttle: 0 });
    stick.pitch = push; const way = stick.steer(1 / 120, flight).clone(), keys = stick.commands(flight);
    stick.pitch = 0; stick.settle = 0; stick.climb = -.2; return { sink: -80 * stick.steer(1 / 120, flight).y, push: keys.pitch, way };
  };
  const over = dive(-900, -.6), away = dive(4000, -.6), clean = dive(-900, -.6, false);
  // It is not only let go: a dive this low is pulled out of.
  assert(over.sink > .5 && over.sink < 6 && over.push >= 0 && over.push < .5, `over the runway: ${over.sink.toFixed(1)} m/s, a push of ${over.push}`);
  for (const [name, r] of Object.entries({ away, clean })) assert(r.sink > 12 && r.push === -.6, `${name}: ${r.sink.toFixed(1)} m/s, a push of ${r.push}`);
});

// The push used to be taken away and nothing put in its place, so the sink it left went on into the runway at up to 14 m/s.
await held('one push of the stick over the runway, however hard or long, is still a landing', () => {
  let most = 0;
  for (const [airframe, speeds] of [['typhoon', [300, 360, 420]], ['wyvern', [250, 320]]]) for (const kmh of speeds) for (const push of [.4, .7, 1]) for (const secs of [.8, 2, 99]) for (const height of [15, 26]) {
    const flight = new Flight(), ins = new Instructor(), stick = new StickFlight(), aim = { active: true, direction: null }; flight.airframe = airframe; flight.reset();
    flight.position.set(AIRPORT.spawn[0], height, -300); flight.velocity.set(0, 0, -kmh / 3.6); flight.attitude.setFromEuler(new THREE.Euler(.06, 0, 0, 'YXZ'));
    Object.assign(flight, { onGround: false, grounded: false, airborneTime: 60, ias: kmh / 3.6, throttle: 0, spool: 0 });
    for (let t = 0; t < 25 && !flight.crashed && !flight.onGround; t += 1 / 120) { stick.pitch = t > .3 && t < .3 + secs ? -push : 0; aim.direction = stick.steer(1 / 120, flight, ins.stallLatched); aim.active = !!aim.direction; flight.step(1 / 120, ins.update(1 / 120, flight, aim, stick.commands(flight))); }
    most = Math.max(most, flight.impact); assert(!flight.crashed && flight.onGround && flight.impact < 7 && flight.position.z > -1300, `${airframe} at ${kmh} km/h, ${push} for ${secs} s from ${height} m: ${flight.crashReason || 'down'} at ${flight.impact.toFixed(1)} m/s, z ${Math.round(flight.position.z)}`);
  }
  return { hardest: +most.toFixed(1) };
});

// The beginner of tools/test_handling.mjs with another person's thumb: one that pushes harder, or sees later what it did, or both.
await held('a heavier or later thumb brings the Typhoon in as well, hot and with its wheels up', async () => {
  const game = await load(fileURLToPath(new URL('..', import.meta.url))), out = {};
  for (const [firm, slow] of [[1.5, 0], [2, 0], [1.5, .1]]) { const { landed, ends } = tally(game, { airframe: 'typhoon', stick: true, beginner: true, firm, slow }, 40); out[`${firm} ${slow}`] = landed; assert(landed >= .9, `${firm} times as firm, ${slow} s later: ${JSON.stringify(ends)}`); }
  return out;
});

await held('let go to where it rests off the centre, the aircraft comes upright', () => {
  const w = world(), { link, pad, flight } = w;
  aloft(w); pad.axes[0] = .15; frames(w, 3);
  pad.axes[0] = 1; fly(w, 1.2); assert(Math.abs(bankOf(flight)) > 60);
  pad.axes[0] = .15; fly(w, 4);
  assert(link.flying && Math.abs(bankOf(flight)) < 8, `banked ${bankOf(flight).toFixed(0)} four seconds after`);
  return { bank: +bankOf(flight).toFixed(1) };
});

await held('a stick that comes back off the centre after a push is taken to be resting there within a few seconds', () => {
  const w = world(), { link, pad, flight } = w;
  aloft(w); frames(w, 3);
  pad.axes[0] = 1; fly(w, 1.2);
  pad.axes[0] = .17; pad.axes[1] = .1; fly(w, 8);
  assert(link.flying && !link.stick.roll && !link.stick.pitch, `it still asks for ${link.stick.roll.toFixed(2)} of roll`);
  assert(Math.abs(bankOf(flight)) < 8, `banked ${bankOf(flight).toFixed(0)}`);
});

await held('a stick held hard over, a light pull beside it, is never taken to be at rest', () => {
  const w = world(), { link, pad } = w;
  aloft(w, { height: 6000 }); frames(w, 3);
  pad.axes[0] = -1; pad.axes[1] = .2; frames(w, 600);
  assert(link.stick.roll === -1 && link.stick.pitch > 0, `roll ${link.stick.roll}, pull ${link.stick.pitch}`);
});

await held('one controller listed twice works as one', () => {
  for (const lag of [0, 1, 4]) {
    const w = world(), { link, pad, flight, stand } = w, input = link.input, late = [];
    pad.id = 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)';
    const two = Object.assign(fakePad('Xbox 360 Controller (XInput STANDARD GAMEPAD)'), { index: 1 });
    stand.pads.push(two);
    // The second entry says what the first said `lag` frames ago.
    const step = (n) => { for (let i = 0; i < n; i++) {
      late.push(pad.buttons.map((b) => ({ ...b })));
      if (late.length > lag) two.buttons = late.shift();
      two.axes = pad.axes; fly(w, 1 / 60);
    } };
    aloft(w); step(30);
    tap(w, 3); step(30);
    let gun = 0, changed = 0, id = link.id;
    at(pad, 7); for (let i = 0; i < 120; i++) { step(1); gun += input.gunHeld ? 1 : 0; if (link.id !== id) { changed++; id = link.id; } }
    at(pad, 7, false); step(30);
    assert(gun >= 119 - lag && changed <= 1, `lag ${lag}: the gun held on ${gun} frames of 120, the controller changed ${changed} times`);
    const from = input.fired.length;
    for (let i = 0; i < 10; i++) { at(pad, 3); step(3); at(pad, 3, false); step(9); }
    assert.equal(input.fired.length - from, 10, `lag ${lag}: camera presses answered of ten`);
    flight.throttle = .3; at(pad, 5); step(60); at(pad, 5, false); step(30);
    assert(flight.throttle > .6, `lag ${lag}: the throttle is at ${flight.throttle}`);
    at(pad, 9); step(30);
    assert(input.paused, `lag ${lag}: Menu pauses`);
  }
});

await held('a button held on a second controller does not pass the aircraft to and fro', () => {
  const w = world(), { link, pad, stand } = w, two = Object.assign(fakePad(), { index: 1 });
  stand.pads.push(two); aloft(w); frames(w, 3); pad.axes[1] = .4; frames(w, 30);
  let changes = 0, was = link.index, gun = 0;
  const step = (n) => { for (let i = 0; i < n; i++) { frames(w); if (link.index !== was) { changes++; was = link.index; } gun += link.input.gunHeld ? 1 : 0; } };
  // Pressed at once: the one in use keeps the aircraft.
  at(two, 4); at(pad, 7); step(60);
  assert(changes === 0 && gun === 60, `at once: ${changes} changes, the gun on ${gun} frames of 60`);
  // Pressed alone the other is taken up, and held it does not take the aircraft back from a new press on the first.
  at(two, 4, false); at(pad, 7, false); step(30); at(two, 4); step(60);
  assert(changes === 1 && link.index === 1, `alone: ${changes} changes, in use ${link.index}`);
  at(pad, 7); step(30); at(pad, 7, false); step(3); gun = 0; at(pad, 7); step(60);
  assert(changes === 2 && link.index === 0 && gun === 60, `taken back: ${changes} changes, in use ${link.index}, the gun on ${gun} frames of 60`);
  return { changes, gun };
});

await held('the controller in use going while another lies there pauses and says so', () => {
  const w = world(), { link, pad, stand } = w, input = link.input, two = Object.assign(fakePad(), { index: 1 });
  stand.pads.push(two); aloft(w); frames(w, 3); pad.axes[1] = .4; at(pad, 7); frames(w, 30); assert(link.flying);
  stand.pads[0] = null; frames(w, 60);
  assert(input.paused && link.said === 'Controller disconnected.' && !link.flying && !input.gunHeld, `paused ${input.paused}, said "${link.said}", flying ${link.flying}`);
  assert.equal(padInUse(), null);
});

await held('a controller going after the mouse has taken over, on a desktop with no lock, pauses too', () => {
  const w = world(), { link, pad, stand } = w, input = link.input;
  aloft(w); frames(w, 3); pad.axes[1] = .4; frames(w, 3); pad.axes[1] = 0; frames(w, 3); mouse(w); frames(w, 3);
  assert(!link.flying && input.padLock, 'the sim runs under the hold still');
  stand.pads[0] = null; frames(w, 3);
  assert(input.paused, 'the hold goes with it, so the game is paused and not left standing');
});

await held('D-pad down works the undercarriage, whoever has the aircraft', () => {
  const w = world(), { link, pad, flight } = w;
  phone(w); aloft(w); frames(w, 3);
  tap(w, 13); tap(w, 13);
  assert(!link.flying); assert.deepEqual(link.input.fired.slice(-2), ['gear', 'gear'], 'with the tilt flying');
  pad.axes[0] = .6; frames(w); pad.axes[0] = 0; frames(w); tap(w, 13);
  assert(link.flying); assert.equal(link.input.fired.at(-1), 'gear', 'and while the stick flies');
  flight.gear = false;
});

await held('a finger dragged gives the aircraft back, eased, with the lever where the throttle is', () => {
  const w = world(), { link, pad, flight } = w, input = link.input, touch = phone(w);
  aloft(w); frames(w, 3); flight.throttle = .6; pad.axes[0] = .6; frames(w);
  assert.equal(touch.throttle, flight.throttle, 'the lever stands where the throttle is while the controller flies');
  drag(w, 4); assert(link.flying, 'a tap is no drag');
  Object.assign(touch, { roll: .4, pitch: .2 }); flight.throttle = .45;
  drag(w);
  assert(!link.flying && !link.used, 'the drag gives it back');
  assert.deepEqual([touch.roll, touch.pitch, touch.throttle], [0, 0, .45], 'the tilt starts afresh and the lever is at the throttle');
  const from = input.worldAim.clone(), off = V3(1, 0, 0);
  const eased = () => { input.worldAim.copy(off); link.ease(1 / 60); return input.worldAim.angleTo(from) / DEG; };
  assert(eased() < 5, 'the tilt takes the aim from where the aircraft was going');
  for (let i = 0; i < 90; i++) eased();
  assert(input.worldAim.angleTo(off) < 1e-6, 'and then has all of it');
});

await held('a controller with no standard mapping is not read', () => {
  const w = world(), { link, pad, stand } = w;
  pad.mapping = ''; aloft(w); frames(w); at(pad, 0); at(pad, 5); pad.axes[1] = 1; frames(w, 30);
  assert(!link.used && !link.flying && !stand.classes.has('pad') && padInUse() === null && w.asked.seeker === 0);
});

await held('the sound is woken in the moment a controller shows itself', () => {
  const w = world(), { link, stand } = w;
  let woken = 0; link.audio.context = { state: 'suspended', resume() { woken++; } };
  stand.send('gamepadconnected');
  assert.equal(woken, 1);
});

await held('a sortie begun by a button asks for the tilt at a finger\'s lift or a click, and again if it was refused', async () => {
  const w = world(), { link, pad, stand } = w, touch = phone(w);
  let running = false, gesture = false, asks = 0, heard = 0;
  link.game.running = () => running;
  stand.page.activeElement = { matches: () => true, closest: () => null, click() { running = true; }, focus() {} };
  Object.assign(touch, { sensors: false, onOrientation: () => heard++ });
  stand.events.DeviceOrientationEvent = { requestPermission: () => { asks++; return gesture ? Promise.resolve('granted') : Promise.reject(new Error('NotAllowedError')); } };
  frames(w, 3); tap(w, 0);
  assert(running && link.flying, 'the button began the sortie');
  stand.send('touchend'); await later();
  assert.equal(asks, 1, 'a finger lifted asks');
  gesture = true; stand.send('click'); await later();
  assert.equal(asks, 2, 'refused, the next touch asks again');
  stand.send('deviceorientation'); assert.equal(heard, 1, 'and once granted the sensors are listened to');
  stand.send('touchend'); await later();
  assert.equal(asks, 2, 'and it is not asked again');
});

await held('the mouse taking over with no pointer lock is told to click', () => {
  const w = world(), { link, pad } = w, input = link.input;
  aloft(w); frames(w, 3); pad.axes[1] = .4; frames(w, 3); pad.axes[1] = 0; frames(w, 3);
  assert(!input.padLet, 'not while the controller flies');
  mouse(w); frames(w, 3);
  assert(input.padLet, 'once the mouse has it');
  pad.axes[1] = .4; frames(w, 3);
  assert(!input.padLet, 'and not once the stick has it again');
  const hud = Object.assign(Object.create(Hud.prototype), { scratch: V3(), el: { hint: { textContent: '', className: '' } }, words: null });
  const line = (clickWanted) => { hud.updateHint(w.flight, { locked: true, clickWanted, freeLook: false, keys: new Set(), devCamera: false }, { rangeHit: 0, engagement: null }, {}); return hud.el.hint.textContent; };
  assert(/^Click the view to take the controls/.test(line(true)), `the line is "${line(true)}"`);
  assert(!/Click the view/.test(line(false)));
});

assert.deepEqual(broken, [], 'the rules of the hands');
