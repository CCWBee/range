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
import { Touch, seekerPress, releaseBomb } from '../src/touch.js';
import { BUTTON, DEAD, FULL, FLOOR, PadLink, Reading, SHAPES, StickFlight, bit, buttonNames, curve, markup, menuStep, padInUse, padWords, unshaped } from '../src/pad.js';
import { Pilot, watchHold } from './sortie_pilot.mjs';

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
    // The other rule: the kept angle asked for however it is banked.
    const b = made(), bad = upright(b, 10, 120, (dt, aim) => {
      const v = b.flight.velocity, flat = Math.hypot(v.x, v.z), c = Math.cos(kept * DEG) / flat;
      aim.direction = V3(v.x * c, Math.sin(kept * DEG), v.z * c); aim.active = true;
    });
    assert(bad.at === null || bad.at > 2 * good.at, `${where}: the other rule was upright in ${bad.at}`);
    report.push([airframe, path, kept, bank, +good.at.toFixed(1), bad.at === null ? 'never' : +bad.at.toFixed(1)]);
  }
  pass('left climbing and rolled on to its back, it is upright in under three seconds, where asking for the climb at once is not', { rows: report.length, first: report[0], dive: report.at(-1) });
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
    if (name === 'gear' && !flight.onGround) flight.gear = !flight.gear;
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
      firing: () => input.gunHeld, after: link.flying ? () => link.sighted() : null });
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
  stand.pads.push(other); push(other, 'y'); link.frame(1 / 60);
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
