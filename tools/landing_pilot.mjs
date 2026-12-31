// A person bringing the aircraft home, on the code in any folder: what it sees is a quarter of a second old, the hand is unsteady by a
// few degrees, and it puts one thing right at a time. On the phone the hand holds a phone, through the layer's own steering; with the
// mouse or a dragged finger it holds the circle in the world, and with a controller it pushes a stick and lets go. A `beginner` arrives at any speed with its wheels up, later and heavier with the hand,
// and closes the throttle too late or not until it is down. `firm` is how much harder than usual a thumb pushes a controller's stick, and
// `slow` how much later, in seconds, the eye sees what it did. The same number gives the same landing. tools/test_handling.mjs counts them.
//   node tools/landing_pilot.mjs FOLDER [how many] [--beginner] [--firm=1.5] [--slow=.1] [--each]       prints how each ends, and the limits that lost the aircraft
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DEG = Math.PI / 180, STEP = 1 / 120, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export async function load(folder) {
  const at = (file) => import(pathToFileURL(path.resolve(folder, file)).href);
  const [physics, control, touch, airport, THREE] = await Promise.all([at('physics.js'), at('control.js'), at('src/touch.js'), at('src/airport.js'), at('vendor/three.module.js')]);
  // An earlier version has no controller.
  const pad = await at('src/pad.js').catch(() => ({}));
  return { ...physics, ...control, ...touch, ...airport, folder: path.resolve(folder), StickFlight: pad.StickFlight, curve: pad.curve, THREE };
}
export function dice(seed) {
  let s = seed >>> 0;
  const flat = () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { flat, between: (a, b) => a + (b - a) * flat(), bell: () => Math.sqrt(-2 * Math.log(1 - flat())) * Math.cos(2 * Math.PI * flat()) };
}
// The layer as the page has it, without the page: a phone held at its neutral pose, turned by `roll` and `pull` degrees.
export function phoneLayer(game, throttle = 0) {
  const { Touch, calibrate, upFromOrientation, THREE } = game, neutral = upFromOrientation(0, -50), frame = calibrate(neutral, 90), lean = Math.asin(neutral.z);
  const layer = Object.assign(Object.create(Touch.prototype), { active: true, sensors: true, throttle, roll: 0, pitch: 0, frame, sample: neutral.clone(), input: { worldAim: null, pendingMouse: new THREE.Vector2(), sensitivity: 1 } });
  layer.hold = (roll, pull) => { const l = lean - pull * DEG, r = roll * DEG, a = -Math.sin(r) * Math.cos(l), b = Math.cos(r) * Math.cos(l); layer.sample.set(frame.sRight.x * a + frame.sUp.x * b, frame.sRight.y * a + frame.sUp.y * b, Math.sin(l)); };
  return layer;
}

// One landing. `spoil` may take the hand over: (flight, what the hand would do) => what it does instead.
export function land(game, { airframe = 'typhoon', mouse = false, stick = false, drag = false, beginner = false, firm = 1, slow = 0, seed = 1, spoil = null, watch = null, bombs = null } = {}) {
  mouse ||= drag; const { Flight, Instructor, AIRPORT, THREE, autoGear } = game, d = dice(seed * 7919 + 13), V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const f = new Flight(), ins = new Instructor(); f.airframe = airframe; f.reset(); if (bombs !== null) f.bombs = bombs;
  const centre = AIRPORT.spawn[0], hedge = -391, aimAt = hedge - 170, away = d.between(3000, 5000), heavy = beginner ? 1.4 : 1, late = (beginner ? 45 : 30) + Math.round(slow / STEP), slope = d.between(2.6, 3.8) * DEG, steady = airframe === 'wyvern' ? 66 : 82, speed = beginner ? d.between(300, 470) / 3.6 : steady;
  const offset = beginner ? d.between(-200, 200) : d.between(-300, 300), turned = (beginner ? d.between(-15, 15) : d.between(-20, 20)) * DEG, V = speed + (beginner ? 0 : d.between(-2, 8));
  // Where a beginner closes the throttle, metres before the near end, and how long after touching if it was forgotten.
  const closes = beginner ? d.between(-300, 2000) : 0, forgets = beginner && d.flat() < .2 ? d.between(.5, 2) : 0; let shut = false, held0 = 0;
  f.position.set(centre + offset, away * Math.tan(slope), aimAt + away); f.velocity.set(Math.sin(turned) * V, -V * Math.sin(slope), -Math.cos(turned) * V);
  f.attitude.setFromEuler(new THREE.Euler(.1, -turned, 0, 'YXZ')); f.gear = !beginner; f.gearPosition = beginner ? 0 : 1; f.onGround = f.grounded = false; f.airborneTime = 60; f.ias = V; f.throttle = f.spool = .4;
  const pad = stick ? new game.StickFlight() : null, thumb = { x: 0, y: 0, wantX: 0, wantY: 0 }; let bank = [0];
  const layer = mouse || stick ? null : phoneLayer(game, .4), hand = { roll: 0, pull: 0, wantRoll: 0, wantPull: 0, shakeRoll: 0, shakePull: 0, lever: .4 };
  const aim = { active: true, direction: V3(0, 0, -1) }, want = V3(Math.sin(turned), -Math.sin(slope), -Math.cos(turned)), held = want.clone(), seen = [];
  let nextLook = .3, nextLever = .8, flaring = false, down = null, touches = 0, was = false;
  const shake = (now, wide, slow) => now + (-now * STEP / slow) + wide * Math.sqrt(2 * STEP / slow) * d.bell();
  for (let t = 0; t < 260; t += STEP) {
    seen.push([f.position.x - centre, f.position.y, f.position.z, f.velocity.x, f.velocity.y, f.velocity.z, f.ias]); const [x, y, z, vx, vy, vz, ias] = seen[Math.max(0, seen.length - 1 - late)]; if (seen.length > 90) seen.shift();
    const over = Math.hypot(vx, vz), track = Math.atan2(vx, -vz) / DEG, path = Math.atan2(vy, over) / DEG, togo = z - aimAt, h = y - 1.9;
    if (t >= nextLook) {
      nextLook = t + d.between(.4, .7) * heavy;
      const across = (Math.atan2(-x, Math.max(500, .45 * togo)) / DEG - track) * heavy, wantPath = togo > 60 ? Math.max(-9, -Math.atan2(h, togo) / DEG) : -2, up = (wantPath - path) * heavy;
      if (f.onGround) { hand.wantRoll = clamp(across * 1.5, -12, 12); hand.wantPull = 0; want.set(-x / 900, 0, -1); }
      else if (h < 14 && togo < 700) { flaring = true; hand.wantPull = 4; hand.wantRoll = clamp(across, -5, 5); want.set(-x / 1200, 0, -1); }
      else if (Math.abs(across) > 1.6 * Math.abs(up)) { hand.wantRoll = Math.abs(across) < 1 ? 0 : Math.sign(across) * Math.min(14, 1.6 + Math.abs(across)); want.x = Math.sin((track + across) * DEG); want.z = -Math.cos((track + across) * DEG); }
      else { hand.wantPull = clamp(hand.wantPull + .55 * up, -14, 8); want.y = Math.tan(wantPath * DEG); if (Math.abs(across) < 2) hand.wantRoll = 0; }
    }
    if (stick) {
      // The thumb asks for a bank by pushing until it sees it, and lets go; the nose the same way.
      const right = V3(1, 0, 0).applyQuaternion(f.attitude), up = V3(0, 1, 0).applyQuaternion(f.attitude); bank.push(Math.atan2(-right.y, up.y) / DEG); if (bank.length > 31) bank.shift();
      const across = Math.atan2(-x, Math.max(500, .45 * togo)) / DEG - track, wantBank = f.onGround ? 0 : flaring ? clamp(across * 2, -5, 5) : Math.abs(across) < 1 ? 0 : clamp(across * 2.5, -22, 22), off = wantBank - bank[0];
      const wantPath = flaring ? -1 : togo > 60 ? Math.max(-9, -Math.atan2(h, togo) / DEG) : -2, rise = wantPath - path;
      if (t >= thumb.next || thumb.next === undefined) { thumb.next = t + d.between(.12, .25);
        thumb.wantX = f.onGround ? clamp(across * .08, -.5, .5) : Math.abs(off) < 3 ? 0 : Math.sign(off) * clamp(.16 + Math.abs(off) / 45, 0, .6);
        thumb.wantY = f.onGround || Math.abs(rise) < .8 ? 0 : Math.sign(rise) * clamp(.16 + firm * Math.abs(rise) / 16, 0, Math.min(1, .6 * firm)); }
    }
    if (beginner) { if (f.onGround || down) held0 += STEP; shut ||= forgets ? held0 > forgets || z - hedge < -700 : z - hedge < closes || f.onGround; }
    if (t >= nextLever) { nextLever = t + d.between(1, 1.8); hand.lever = beginner ? (shut ? 0 : clamp(hand.lever + clamp((speed - ias) * .03, -.12, .12), .05, 1)) : flaring || f.onGround ? 0 : clamp(hand.lever + clamp((speed - ias) * .022, -.12, .12), .05, 1); }
    const quick = 1 - Math.exp(-STEP / .12); hand.roll += (hand.wantRoll - hand.roll) * quick; hand.pull += (hand.wantPull - hand.pull) * quick; held.lerp(want, quick);
    const wide = (drag ? 1.2 : mouse ? .7 : 2) * heavy; hand.shakeRoll = shake(hand.shakeRoll, wide, .5); hand.shakePull = shake(hand.shakePull, wide, .5);
    let does = { roll: hand.roll + hand.shakeRoll, pull: hand.pull + hand.shakePull, lever: hand.lever, gear: true }; if (spoil) does = spoil(f, does, t) || does;
    let keys;
    if (mouse) {
      const heading = Math.atan2(held.x, -held.z) + hand.shakeRoll * DEG, climb = does.climb !== undefined ? does.climb * DEG : Math.atan2(held.y, Math.hypot(held.x, held.z)) + hand.shakePull * DEG, c = Math.cos(climb);
      aim.direction = V3(Math.sin(heading) * c, Math.sin(climb), -Math.cos(heading) * c);
      if (drag) { f.setThrottle(does.lever); keys = game.throttleCommands(does.lever, f); }
      else keys = { throttle: Math.abs(does.lever - f.throttle) < (does.lever ? .02 : 1e-4) ? 0 : Math.sign(does.lever - f.throttle), brake: f.onGround && f.throttle < .001 };
    } else if (stick) {
      const near = 1 - Math.exp(-STEP / .05); thumb.x += (thumb.wantX - thumb.x) * near; thumb.y += (thumb.wantY - thumb.y) * near;
      // What a thumb adds to a push it is making; a stick let go stands still.
      const x1 = Math.abs(thumb.x) < .1 ? 0 : thumb.x + hand.shakeRoll * .03, y1 = Math.abs(thumb.y) < .1 ? 0 : thumb.y + hand.shakePull * .03;
      pad.pitch = game.curve(y1); pad.roll = game.curve(x1); const gap = does.lever - f.throttle; pad.throttle = Math.abs(gap) < (does.lever ? .02 : 1e-4) && !(f.onGround && !does.lever) ? 0 : Math.sign(gap || -1);
      const way = pad.steer(STEP, f, ins.stallLatched); aim.active = !!way; if (way) aim.direction = way; keys = pad.commands(f);
    } else { layer.hold(does.roll, does.pull); layer.throttle = does.lever; layer.steer(STEP, f); aim.direction = layer.input.worldAim; keys = layer.commands(f); }
    f.step(STEP, ins.update(STEP, f, aim, keys)); if (!does.gear) { if (!f.onGround) { f.gear = false; f.gearByHand = true; } } else if (game.pressGear || drag || (!mouse && !stick)) autoGear(f); watch?.(f, t, ins, does);
    if (f.onGround && !was) { touches++; down ??= { sink: +f.impact.toFixed(1), x: Math.round(f.position.x - centre), z: Math.round(f.position.z - hedge), speed: Math.round(f.ias) }; }
    was = f.onGround;
    if (f.crashed) return { end: f.crashReason, down: down ?? { sink: +(-f.verticalSpeed).toFixed(1), x: Math.round(f.position.x - centre), z: Math.round(f.position.z - hedge), speed: Math.round(f.ias) }, touches, t };
    if (f.landed && f.onGround && f.velocity.length() <= 4) return { end: 'LANDED', down, touches, t };
  }
  return { end: 'still flying', down, touches, t: 260 };
}
export function tally(game, options, many = 60) {
  const ends = {}, runs = []; for (let seed = 1; seed <= many; seed++) { const r = land(game, { ...options, seed }); ends[r.end] = (ends[r.end] || 0) + 1; runs.push(r); }
  return { landed: (ends.LANDED || 0) / many, ends, runs };
}

if (process.argv[1]?.endsWith('landing_pilot.mjs')) {
  const game = await load(process.argv[2] || '.'), many = +process.argv[3] || 60;
  const beginner = process.argv.includes('--beginner'), given = (name, usual) => +(process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? usual), firm = given('firm', 1), slow = given('slow', 0);
  for (const airframe of ['typhoon', 'wyvern']) for (const hand of ['tilt', ...(beginner ? ['drag'] : []), 'mouse', ...(game.StickFlight ? ['stick'] : [])]) {
    const { landed, ends, runs } = tally(game, { airframe, mouse: hand === 'mouse', drag: hand === 'drag', stick: hand === 'stick', beginner, firm, slow }, many); console.log(airframe, hand, `${Math.round(landed * 100)}%`, JSON.stringify(ends));
    if (process.argv.includes('--each')) for (const [i, r] of runs.entries()) if (r.end !== 'LANDED') console.log('  ', i + 1, r.end, JSON.stringify(r.down), r.touches, r.t.toFixed(0));
  }
}
