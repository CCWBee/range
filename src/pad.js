// A game controller, as the Gamepad API hands one over. The mapping at the head is pure: what a stick asks for, which buttons are
// new, what the instructor is handed and which words name which button. PadLink at the foot is the only part that touches the page.
//
// The stick is handed to the instructor as the keyboard's demands are, so its stall guard and limits hold. A demand of a twentieth
// or less is a stick at rest to it, and then the aim decides instead: that is the whole of how flying by stick works.
//   both sticks' axes at rest   the aim is the heading the aircraft has, at the angle of climb it was left at, once it is upright
//   the nose asked for alone    the aim is put behind the aircraft in its own plane of symmetry, which asks for no roll at all
//   the wings asked for alone   the pitch holds the angle of climb
import * as THREE from '../vendor/three.module.js';
import { RUNWAY, gentlest, landing } from '../control.js';
import { G0, qMax, restPose } from '../physics.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp, DEG = Math.PI / 180;

export const BUTTON = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, menu: 9, up: 12, down: 13, left: 14, right: 15 };
export const bit = (name) => 1 << BUTTON[name];
// An axis within the dead zone is at rest and beyond FULL is hard over. Outside the dead zone the demand is never under FLOOR,
// which the instructor's own threshold for a stick at rest lies below. A trigger counts as pressed from TRIGGER.
export const DEAD = .12, FULL = .95, FLOOR = .06, TRIGGER = .35;
// A banked aircraft is rolled upright on its own path first: at more than UPRIGHT_TO of bank the aim asks for no pull, and the
// angle of climb it was left at comes back as the bank falls to UPRIGHT_FROM.
const UPRIGHT_FROM = 25 * DEG, UPRIGHT_TO = 60 * DEG;
// Steeper than this there is no heading to hold. SETTLE is how long after the nose is let go the angle is still being read.
const STEEP = 75 * DEG, SETTLE = .8;
// The rate of sink that is still a landing, in metres a second at the wheels and for each metre above it. LEVEL is as far above the
// horizon as a climb may be and still mean landing, with the throttle shut over the runway.
const SINK = .8, SINK_RISE = .24, LEVEL = 3 * DEG;
// Low over the runway with too little throttle to climb on, a pull lighter than this is an unsteady thumb and does not hold it off.
const LIGHT = .3, PAST = 1000;
// Close to the runway a sink past the flare's, as it will be AHEAD seconds on, is taken out at this rate (per second); a push fades out over the last few metres a second before it.
const AHEAD = .7, STOP = 1.6, FADE = 3;
// Behind and a little above, in the aircraft's own frame.
const BEHIND = 170 * DEG;
// A stick that has not moved for REST_AFTER seconds, both its axes within WORN of the middle, is resting where it is: a worn one
// does not come back to nought. STILL is as much as it may shake and be still.
const WORN = .25, REST_AFTER = 3, STILL = .004;
// Another controller takes over at a new press on it, once the one in use has had no new press for this long, in seconds: one
// controller listed twice says everything twice, not always in the same frame.
const SWAP = .25;

// Which of the sixteen buttons are down, a bit each.
function downOf(buttons) {
  let mask = 0;
  for (let i = 0; i < 16; i++) {
    const b = buttons[i];
    if (b && (i === BUTTON.lt || i === BUTTON.rt ? b.value > TRIGGER : b.pressed)) mask |= 1 << i;
  }
  return mask;
}

// What an axis asks for with its resting place taken for the middle, both ends still reached. Within the dead zone of the true
// middle it is at rest wherever it was thought to rest.
function centred(v, rest) {
  if (!(Math.abs(v) > DEAD)) return v || 0;
  const from = v - rest;
  return from / (from > 0 ? 1 - rest : 1 + rest);
}

export function curve(v) {
  const m = Math.abs(v);
  if (!(m > DEAD)) return 0;
  const x = Math.min(1, (m - DEAD) / (FULL - DEAD));
  return Math.sign(v) * (FLOOR + (1 - FLOOR) * (.4 * x + .6 * x * x));
}

// What one controller says now, and what of it is new. Nothing is made in reading it. After letGo, whatever is down does nothing
// until it has been let go. The sticks are read from where each of them rests.
export class Reading {
  constructor() {
    this.lx = this.ly = this.rx = this.ry = 0; this.raw = this.held = this.pressed = this.released = this.stale = 0;
    this.rest = [0, 0, 0, 0];    // where the sticks rest
    this.still = [0, 0, 0, 0];   // where each has been since it last moved,
    this.since = [0, 0];         // and for how long
  }

  // A controller first seen: a stick near the middle rests where it lies.
  meet(pad) {
    for (let i = 0; i < 4; i += 2) {
      const x = pad.axes[i] || 0, y = pad.axes[i + 1] || 0, near = Math.abs(x) <= WORN && Math.abs(y) <= WORN;
      this.still[i] = x; this.still[i + 1] = y; this.since[i >> 1] = 0;
      this.rest[i] = near ? x : 0; this.rest[i + 1] = near ? y : 0;
    }
  }

  // Each stick as a whole: one held hard over is not resting, however still its other axis is.
  settle(axes, dt) {
    for (let i = 0; i < 4; i += 2) {
      const x = axes[i] || 0, y = axes[i + 1] || 0, stick = i >> 1;
      if (Math.abs(x - this.still[i]) > STILL || Math.abs(y - this.still[i + 1]) > STILL) { this.still[i] = x; this.still[i + 1] = y; this.since[stick] = 0; }
      else if ((this.since[stick] += dt) >= REST_AFTER && Math.abs(x) <= WORN && Math.abs(y) <= WORN) { this.rest[i] = x; this.rest[i + 1] = y; }
    }
  }

  read(pad, dt = 0) {
    const axes = pad.axes, rest = this.rest, raw = downOf(pad.buttons);
    this.raw = raw;
    this.stale &= raw;
    const held = raw & ~this.stale;
    this.pressed = held & ~this.held;
    this.released = this.held & ~held;
    this.held = held;
    this.settle(axes, dt);
    this.lx = centred(axes[0], rest[0]); this.ly = centred(axes[1], rest[1]); this.rx = centred(axes[2], rest[2]); this.ry = centred(axes[3], rest[3]);
    return this;
  }

  letGo() { this.stale = this.raw; this.held = this.pressed = this.released = 0; }
  down(name) { return !!(this.held & bit(name)); }
  hit(name) { return !!(this.pressed & bit(name)); }
}

// The stick as the flight model is to have it. `steer` is asked once a step, before the instructor.
export class StickFlight {
  constructor() {
    this.direction = V3(0, 0, -1);
    this.keys = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: false, airbrake: false };
    this.pitch = this.roll = this.throttle = 0; this.flare = -1; this.room = 1; this.down = this.near = false; this.arrest = 0;
    this.forward = V3(); this.up = V3(); this.right = V3(); this.path = V3();
    this.reset();
  }

  // A new sortie, or the stick taking over: the angle of climb to hold is the one it has then.
  reset() { this.climb = 0; this.settle = 0; this.fresh = true; this.pitch = this.roll = this.throttle = 0; }

  // Stick back is nose up. `throttle` is the two shoulder buttons.
  sticks(reading) {
    this.pitch = curve(reading.ly);
    this.roll = curve(reading.lx);
    this.throttle = (reading.down('rb') ? 1 : 0) - (reading.down('lb') ? 1 : 0);
  }

  rest() { this.pitch = this.roll = this.throttle = 0; }

  // The aim for one step, or null on the ground, where the instructor takes its hands off. `stalled` is the instructor's latch.
  steer(dt, flight, stalled = false) {
    if (flight.onGround) { this.climb = 0; this.settle = 0; this.fresh = false; this.arrest = 0; return null; }
    const forward = this.forward.set(0, 0, -1).applyQuaternion(flight.attitude);
    const up = this.up.set(0, 1, 0).applyQuaternion(flight.attitude);
    const right = this.right.set(1, 0, 0).applyQuaternion(flight.attitude);
    const speed = flight.velocity.length(), path = this.path;
    if (speed >= 40) path.copy(flight.velocity).divideScalar(speed); else path.copy(forward);
    const angle = Math.asin(clamp(path.y, -1, 1));
    this.approach(flight, angle, speed);
    if (this.fresh) { this.climb = angle; this.fresh = false; }
    // A push held past the steepest way down is let go for it, or it would only hold the angle that is already too steep. So is one with so
    // little left of it that the instructor takes the stick to be at rest: it would fly to the aim, and the aim of a push is behind.
    const pitch = (this.pitch < 0 && this.pitch * this.room >= -.05) || (this.down && this.near && this.pitch > 0 && this.pitch < LIGHT) ? 0 : this.pitch;
    if (pitch) { this.settle = SETTLE; this.climb = angle; }
    else if (this.settle > 0) { this.settle -= dt; this.climb = angle; }
    // A stall ends the climb: held on to, it would be asked for again as soon as the speed came back.
    if (stalled) { this.climb = Math.min(angle, 0); this.settle = 0; }
    const out = this.direction;
    if (pitch) {
      if (this.roll || stalled) return out.copy(path);
      return out.copy(forward).multiplyScalar(Math.cos(BEHIND)).addScaledVector(up, Math.sin(BEHIND));
    }
    const bank = Math.abs(Math.atan2(-right.y, up.y));
    const flat = Math.hypot(path.x, path.z);
    if (Math.abs(angle) > STEEP || flat < .2) return out.copy(path);
    const over = clamp((bank - UPRIGHT_FROM) / (UPRIGHT_TO - UPRIGHT_FROM), 0, 1);
    const held = this.down && this.climb < LEVEL ? this.flare : Math.max(this.climb, this.flare);
    const want = held + (angle - held) * over * over * (3 - 2 * over);
    const c = Math.cos(want) / flat;
    return out.set(path.x * c, Math.sin(want), path.z * c);
  }

  // Over the runway and just short of it with the wheels down, `flare` is the steepest way down that is still a landing from this height,
  // and -1 where there is none. Let go, the aircraft comes down no faster, and a push past it does nothing (`room`). With too little throttle to
  // climb on over the runway it comes down at that and no slower, or it would float to the far end (`down`).
  approach(flight, angle, speed) {
    this.flare = -1; this.room = 1; this.down = this.near = false; this.arrest = 0;
    if (!landing(flight) || (flight.airborneTime < 12 && !flight.landed)) return;
    const p = flight.position, height = p.y - restPose(flight.spec).height, wide = Math.abs(p.x - RUNWAY.x), least = gentlest(flight, speed);
    if (least !== null) {
      // A push of nearly all the stick is meant, and is flown until the ground is seconds away.
      const away = height / Math.max(1, -flight.velocity.y), meant = clamp((-this.pitch - .6) / .25, 0, 1) * clamp((away - 5) / 3, 0, 1);
      this.flare = least; this.room = Math.max(meant, clamp((angle - least) / (2 * DEG), 0, 1));
    }
    // With the throttle shut it goes on past the far end, where there is nothing else to do but land.
    const end = RUNWAY.north - (flight.throttle < .02 ? PAST : 0);
    if (height > 30 || wide > 150 || p.z > RUNWAY.south + 400 || p.z < Math.min(end, RUNWAY.north - 400)) return;
    if (least === null) this.flare = -Math.asin(clamp((SINK + SINK_RISE * Math.max(0, height)) / Math.max(speed, 40), 0, .5));
    // Easing on to that angle is not enough for a push made low down: what it left has to be gone by the time the wheels touch.
    const over = flight.velocity.y + AHEAD * G0 * (flight.load * this.up.y - Math.cos(angle)) - speed * Math.sin(this.flare); this.room = clamp(over / FADE, 0, 1);
    if (over < 0 && this.up.y > .5) this.arrest = clamp(-STOP * over / speed / qMax(speed, flight.spec).pull, 0, 1);
    // Without the throttle to climb on it is a flare, quicker for a fast one.
    this.down = flight.slopeToSpare() < .03 && !(flight.by > .5) && wide < 40 && p.z < RUNWAY.south + 60 && p.z > end; this.near = height < 15;
  }

  // What the keyboard would be holding. On the ground the stick's sideways part steers the nose wheel. The shoulder that closes
  // the throttle brakes once it is shut; `parked` holds the brakes on a sortie that has landed.
  commands(flight, parked = false) {
    const k = this.keys, ground = flight.onGround, shut = flight.throttle <= .001;
    k.pitch = ground ? this.pitch : Math.max(this.arrest > .05 ? this.arrest : -1, this.pitch < 0 ? this.pitch * this.room : this.down && this.near && this.pitch < LIGHT ? 0 : this.pitch);
    k.roll = ground ? 0 : this.roll;
    k.yaw = ground ? this.roll : 0;
    k.throttle = this.throttle;
    const braking = this.throttle < 0 && shut;
    k.brake = braking || (parked && ground && shut);
    k.airbrake = braking;
    return k;
  }
}

// The four face buttons of a PlayStation pad carry shapes and not letters. In a line of text each shape is one character of
// its own, which `markup` draws.
export const SHAPES = { cross: '\uE000', circle: '\uE001', square: '\uE002', triangle: '\uE003' };
const DRAWN = [['Cross', 'M3.5 3.5l9 9M12.5 3.5l-9 9'], ['Circle', 'M8 2.8a5.2 5.2 0 1 0 .01 0z'], ['Square', 'M3.5 3.5h9v9h-9z'], ['Triangle', 'M8 2.6l6 10.4H2z']];
const SHAPE = /[\uE000-\uE003]/g;
const ESCAPED = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
export const unshaped = (text) => String(text).replace(SHAPE, '');
export function markup(text) {
  return String(text).replace(/[&<>]/g, (c) => ESCAPED[c]).replace(SHAPE, (c) => {
    const [name, d] = DRAWN[c.charCodeAt(0) - 0xe000];
    return `<svg class="shape" viewBox="0 0 16 16" role="img" aria-label="${name}"><path d="${d}"/></svg>`;
  });
}

// Writes a line into an element with its shapes drawn. An element already saying it is left alone.
function write(el, text) {
  const plain = unshaped(text);
  if (el.padText === text && el.textContent === plain) return;
  el.padText = text;
  if (plain === text) el.textContent = text; else el.innerHTML = markup(text);
}

// The names printed on the buttons, by what the controller calls itself. Each browser writes `id` its own way: the maker's
// and product's numbers in one of two forms, or only the maker's name for the model. A pad that is not known reads as an
// Xbox one. The places are the standard mapping's, so `a` is always the bottom button.
const XBOX = { a: 'A', b: 'B', x: 'X', y: 'Y', lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', menu: 'Menu', view: 'View', up: 'D-pad up', down: 'D-pad down' };
const PLAYSTATION = { ...XBOX, a: SHAPES.cross, b: SHAPES.circle, x: SHAPES.square, y: SHAPES.triangle, lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', menu: 'Options', view: 'Share' };
const DUALSENSE = { ...PLAYSTATION, view: 'Create' };
const NINTENDO = { ...XBOX, a: 'B', b: 'A', x: 'Y', y: 'X', lb: 'L', rb: 'R', lt: 'ZL', rt: 'ZR', menu: 'Plus', view: 'Minus' };
const maker = (id, number) => new RegExp(`vendor: *0*${number}\\b|^0*${number}-`, 'i').test(id);
export function buttonNames(id = '') {
  if (maker(id, '54c') || /dualsense|dualshock|playstation/i.test(id)) return /dualsense|product: *0(ce6|df2)\b|^0*54c-0*(ce6|df2)-/i.test(id) ? DUALSENSE : PLAYSTATION;
  if (maker(id, '57e') || /nintendo|joy-con|^pro controller/i.test(id)) return NINTENDO;
  return XBOX;
}

// The game's hints and notices as they read with a controller in the hand. A sentence that has no meaning then is dropped.
const SAID = [
  [/HOLD (THE CAP|U) TO FOLLOW/g, (n) => `HOLD ${n.b.toUpperCase()} TO FOLLOW`],
  [/LOCKED\. PRESS 5 TO FIRE\./g, (n) => `LOCKED. PRESS ${n.a.toUpperCase()} TO FIRE.`],
  [/Turn the phone to match the picture, or press RECENTRE\./g, () => ''],
  [/TILT UNAVAILABLE\. DRAG TO AIM\./g, () => ''],
  [/Click the view to take the controls\. The aircraft flies towards the circle\./g, () => ''],
  [/Throttle to idle for the brakes\./g, (n) => `Hold ${n.lb} to idle for the brakes.`],
  [/Hold Ctrl to idle, then keep holding it/g, (n) => `Hold ${n.lb} to idle, then keep holding it`],
  [/Slide the throttle up\./g, (n) => `Hold ${n.rb} for power.`],
  [/Hold Shift for full power\./g, (n) => `Hold ${n.rb} for full power.`],
  [/Tilt to keep it straight\.|Keep straight with Q and E\./g, () => 'Keep it straight with the left stick.'],
  [/Pull the phone towards you\./g, () => 'Pull the left stick back.'],
  [/raise the circle above the centre and hold it there\./g, () => 'pull the left stick back and hold it there.'],
  [/STALL\. TILT THE PHONE FORWARDS\./g, () => 'STALL. PUSH THE LEFT STICK FORWARDS.'],
  [/([Pp])ress G to/g, (n, p) => `${p}ress ${n.down} to`],
  [/Level the phone and let the aircraft settle\./g, () => 'Level the wings and let the aircraft settle.'],
  [/Throttle back to descend\./g, (n) => `Throttle back with ${n.lb} to descend.`],
  [/Tap ROCKET over the targets\./g, (n) => `Press ${n.a} over the targets.`],
  [/Tap AGM to arm\.|Press 2 to arm AGM\./g, (n) => 'Press ' + n.x + ' to arm AGM.'],
  [/Tap AGM to fire at boxed targets\.|Press 2 to fire at boxed targets\./g, (n) => 'Press ' + n.x + ' to fire at boxed targets.'],
  [/Tap AGM once for each target\./g, (n) => `Press ${n.x} once for each target.`],
  [/Tilt to turn, pull to climb\./g, () => 'Left stick to turn and climb.'],
  [/Space fires the gun\. Press 5 to fire a rocket\./g, (n) => `${n.rt} fires the gun. Press ${n.a} to fire a rocket.`],
  [/Press 2 to fire an AGM, or T first to pick its target\./g, (n) => `Press ${n.x} to fire an AGM, or ${n.up} first to pick its target.`],
  [/Press B to slow down\./g, (n) => `Hold ${n.lb} at idle to slow down.`],
  [/Keep the runway threshold in the circle\./g, () => 'Keep the start of the runway ahead.'],
  [/Just before touchdown, raise the circle to the horizon\./g, () => 'Just before touchdown, ease the left stick back.'],
];
export function padWords(text, names) {
  let out = text;
  for (const [pattern, say] of SAID) out = out.replace(pattern, (match, part) => say(names, part));
  return out;
}

// Where a menu's focus goes from `index` of `count`: it stops at both ends.
export const menuStep = (index, count, way) => (count < 1 ? -1 : index < 0 ? 0 : clamp(index + way, 0, count - 1));

// The Gamepad the player is using now, or null: none there, or a mouse, a key or a finger has had the aircraft since.
let link = null;
export const padInUse = () => (link?.used && link.present ? link.current : null);

const REPEAT_AFTER = .4, REPEAT = .15, PUSHED = .55;
const EASE = 1.2;          // seconds over which the tilt takes the aim back
const LOOK = [2.9, 1.1];   // how far round and up the right stick looks, in radians
const MOVED = 12, MOVE_WINDOW = 250, DRAGGED = 10;   // a mouse or a finger that means to be flying: pixels, milliseconds, pixels

// The controller and the page. The last thing touched has the aircraft: a stick or a shoulder button takes it, and a mouse move,
// a key, a drag on the picture, the lever or RECENTRE gives it back. `game` is what the shell lends:
//   running(), touring(), lost()     where the game stands
//   seeker(), bomb()                 the two weapons that are a cap on a phone
//   endTour(), tourGo(way), tourLook(right, up, dt)   leave the island tour; the place before (-1) or after (1); look round in it
//   repaint()                        write the pause screen again
export class PadLink {
  constructor({ input, touch, audio, hud, flight, instructor, game, page = document, events = window, device = navigator }) {
    Object.assign(this, { input, touch, audio, hud, flight, instructor, game, page, events, device });
    this.reading = new Reading();
    this.stick = new StickFlight();
    this.names = buttonNames();
    this.watching = false;   // a controller has been touched, so it is read every frame
    this.present = false;
    this.used = false;       // it is the thing in the hand: its words, its sheet, a focus ring
    this.flying = false;     // it has the aircraft
    this.ready = true;       // both sticks have been at rest since the aircraft was last given back
    this.masks = [0, 0, 0, 0];   // the buttons down on each controller at the last frame
    this.quiet = 0;          // seconds since the one in use had a button newly pressed
    this.index = -1;
    this.id = '';
    this.current = null;     // the Gamepad as last read
    this.screen = '';
    this.said = '';          // what the pause screen says of a controller that has gone
    this.launched = false;   // a sortie begun by a button, which on a phone has had no tap to ask for the tilt with
    this.from = V3(); this.easing = 0;
    this.repeat = 0; this.way = 0;
    this.mine = { gun: false, zoom: false, look: false };
    this.moved = 0; this.movedAt = 0; this.drag = null;
    this.cache = new Map();
    this.say = (text) => {
      let out = this.cache.get(text);
      if (out === undefined) { if (this.cache.size > 200) this.cache.clear(); this.cache.set(text, out = padWords(text, this.names)); }
      return out;
    };
    this.writer = (el, text) => write(el, this.say(text));
    link = this;
    this.bind();
  }

  $(id) { return this.page.getElementById(id); }

  bind() {
    const wake = () => { const sound = this.audio.context || this.audio.opened; if (sound && sound.state !== 'running') sound.resume()?.catch?.(() => {}); };
    // The one moment a browser may count a button as the player's own hand, so the sound is woken in it.
    this.events.addEventListener('gamepadconnected', () => { this.watching = true; wake(); });
    try { this.watching = Array.from(this.device.getGamepads?.() || []).some(Boolean); } catch { /* refused: the event will say */ }
    const on = (type, listener) => this.events.addEventListener(type, listener, true);
    on('keydown', () => { this.giveBack(); if (this.launched) wake(); });
    on('mousedown', () => { if (!this.touch?.active) this.giveBack(); });
    on('mousemove', (event) => {
      if (this.touch?.active || !(this.used || this.flying)) return;
      const now = event.timeStamp || 0;
      if (now - this.movedAt > MOVE_WINDOW) this.moved = 0;
      this.movedAt = now;
      this.moved += Math.abs(event.movementX || 0) + Math.abs(event.movementY || 0);
      if (this.moved > MOVED) this.giveBack();
    });
    on('pointerdown', (event) => {
      if (this.launched) wake();
      if (!this.touch?.active) return;
      const target = event.target;
      if (target === this.input.canvas) this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      else if (target?.closest?.('#recentre, #quadrant')) this.giveBack();
    });
    on('pointermove', (event) => {
      if (this.drag?.id === event.pointerId && Math.hypot(event.clientX - this.drag.x, event.clientY - this.drag.y) > DRAGGED) { this.drag = null; this.giveBack(); }
    });
    on('pointerup', () => { this.drag = null; });
    for (const type of ['click', 'touchend']) on(type, () => this.askTilt());
  }

  // A phone gives its tilt sensors only to a finger or a click. A sortie begun by a button asks at the next one, and goes on
  // asking at each until there is an answer.
  askTilt() {
    if (this.input.byPad || !this.launched || !this.touch?.active || this.touch.sensors) return;
    this.events.DeviceOrientationEvent?.requestPermission?.().then((state) => {
      this.launched = false;
      if (state === 'granted') this.events.addEventListener('deviceorientation', this.touch.onOrientation, true);
    }).catch(() => {});
  }

  // The controller to read. The one in use stays in use while it is there, and null is the answer once it has gone, whatever else
  // is connected. Another takes over at a button newly pressed on it, not at one merely held.
  pick(dt) {
    let pads;
    try { pads = this.device.getGamepads(); } catch { return null; }
    let first = null, current = null, holding = null, other = null, mine = 0;
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      if (!pad || pad.connected === false || pad.mapping !== 'standard') { this.masks[i] = 0; continue; }
      const down = downOf(pad.buttons), fresh = down & ~this.masks[pad.index];
      this.masks[pad.index] = down;
      if (pad.index === this.index) { current = pad; mine = fresh; continue; }
      first ||= pad;
      if (down) holding ||= pad;
      if (fresh) other ||= pad;
    }
    if (this.index < 0) return holding || first;
    this.quiet = mine ? 0 : this.quiet + dt;
    return current && other && this.quiet > SWAP ? other : current;
  }

  where() {
    if (this.game.touring()) return 'tour';
    if (!this.game.running() || this.input.paused || this.game.lost()) return 'menu';
    return this.hud.end || this.flight.crashed ? 'over' : 'flight';
  }

  // Once a frame, before the sim is stepped.
  frame(dt) {
    if (!this.watching) return;
    if (!this.input.paused) this.said = '';
    const pad = this.pick(dt);
    if (!pad) { if (this.present) this.gone(); return; }
    this.current = pad;
    // Another controller, or another in the same place: every name changes with it.
    const fresh = pad.index !== this.index || pad.id !== this.id;
    if (fresh) { this.index = pad.index; this.id = pad.id; this.quiet = 0; this.reading.meet(pad); this.names = buttonNames(pad.id); this.cache.clear(); this.label(); this.printed(); }
    this.present = true;
    const r = this.reading, screen = this.where();
    if (screen !== this.screen) { this.screen = screen; r.letGo(); this.release(); this.way = 0; }
    r.read(pad, dt);
    // The press that shows a controller to the page does nothing else: it says which thing is in the hand.
    if (fresh) { if (r.raw) this.take(); r.letGo(); }
    const moved = Math.abs(r.lx) > DEAD || Math.abs(r.ly) > DEAD || Math.abs(r.rx) > DEAD || Math.abs(r.ry) > DEAD;
    if (!moved) this.ready = true;
    if (r.pressed || (moved && this.ready)) this.take();
    if (screen === 'flight') this.fly(dt);
    else if (screen === 'tour') {
      const x = curve(r.rx), y = curve(r.ry);
      if (r.hit('a') || r.hit('b') || r.hit('menu')) this.game.endTour();
      else { if (r.hit('left')) this.game.tourGo(-1); if (r.hit('right')) this.game.tourGo(1); if (x || y) this.game.tourLook(x, -y, dt); }
    }
    else {
      // Landed, the aircraft can be taken off again: the shoulders still work the throttle.
      this.stick.rest();
      if (screen === 'over') this.stick.throttle = (r.down('rb') ? 1 : 0) - (r.down('lb') ? 1 : 0);
      if (this.used) this.menu(dt, screen);
    }
    if (this.flying) this.mirror();
  }

  take() {
    if (this.used) return;
    this.used = true;
    this.input.padLet = false;
    this.moved = 0;
    this.page.body.classList.add('pad');
    this.hud.words = this.writer;
    this.printed();
    if (this.input.paused && this.game.running() && !this.hud.end) this.game.repaint();
  }

  drop() {
    if (!this.used) return;
    this.used = false;
    this.page.body.classList.remove('pad');
    this.hud.words = null;
    this.printed();
  }

  // The two buttons at the top of a desktop screen, and the line by a weapon in the air, each print a key: with the controller in
  // the hand, its own button.
  printed() {
    const help = this.$('helpToggle'), pause = this.$('pauseButton'), names = this.used ? this.names : null;
    if (help) help.textContent = `${this.sheetOpen() ? 'HIDE CONTROLS' : 'CONTROLS'} · ${names ? names.view.toUpperCase() : 'I'}`;
    if (pause) pause.textContent = `PAUSE · ${names ? names.menu.toUpperCase() : 'P'}`;
    const mode = this.$('modeKey')?.querySelector?.('kbd');
    if (mode) mode.textContent = names ? '←' : 'F';
    for (const el of this.page.querySelectorAll('.watchKey')) write(el, names ? names.b : 'U');
  }

  sheet(show) { this.hud.toggleHelp(show); this.printed(); }

  begin() {
    if (this.flying) return;
    this.flying = true;
    this.easing = 0;
    this.input.padLock = true;
    this.input.pendingMouse.set(0, 0);
    this.stick.reset();
    this.page.body.classList.add('padfly');
  }

  stop() {
    this.flying = false;
    this.ready = false;
    this.page.body.classList.remove('padfly');
  }

  // Whatever takes the aircraft back starts from where it is going and from the throttle it has, so that nothing jumps.
  giveBack() {
    this.input.padLet = true;
    if (this.flying) {
      this.stop();
      const input = this.input, speed = this.flight.velocity.length();
      this.from.copy(speed >= 40 ? this.flight.velocity : this.flight.basis().forward).normalize();
      (input.worldAim ||= V3()).copy(this.from);
      input.pendingMouse.set(0, 0);
      const touch = this.touch;
      if (touch?.active) {
        this.easing = EASE;
        touch.roll = 0; touch.pitch = 0;
        this.mirror();
      }
    }
    this.drop();
  }

  // The phone's lever stands where the throttle is.
  mirror() {
    const touch = this.touch;
    if (!touch?.active || Math.abs(touch.throttle - this.flight.throttle) < .002) return;
    touch.throttle = this.flight.throttle;
    touch.renderThrottle();
  }

  release() {
    const input = this.input, mine = this.mine;
    if (mine.gun) { input.gunHeld = false; mine.gun = false; }
    if (mine.zoom) { input.zoomHeld = false; mine.zoom = false; }
    if (mine.look) { input.touchLook = false; mine.look = false; }
    input.watchHeld = false;
  }

  gone() {
    this.present = false;
    this.index = -1;
    // On a desktop the sim may be running on the controller's hold with no pointer lock, the mouse flying: the hold goes too.
    const input = this.input, flew = this.flying || this.used || (input.padLock && !input.pointerHeld && !this.touch?.active);
    this.giveBack();
    this.release();
    this.reading.stale = this.reading.raw = this.reading.held = 0;
    if (flew && this.game.running() && !input.paused && !this.hud.end && !this.flight.crashed) {
      this.said = 'Controller disconnected.';
      input.setPaused(true);
      input.exitLock();
    }
    input.padLock = false;
  }

  fly(dt) {
    const r = this.reading, input = this.input, mine = this.mine;
    const engaged = (this.ready && (curve(r.lx) || curve(r.ly))) || r.down('lb') || r.down('rb');
    if (engaged) { this.take(); this.begin(); }
    if (this.flying) this.stick.sticks(r); else this.stick.rest();
    if (r.hit('menu')) { input.setPaused(true); input.exitLock(); return; }
    if (r.hit('view')) this.sheet();
    if (r.hit('y')) input.fire('camera');
    if (r.hit('a')) this.game.seeker();
    if (r.hit('left')) input.fire('mode');
    if (r.hit('x')) this.game.bomb();
    // A phone's undercarriage is automatic. The button takes it over only while the controller flies, and that ends with it.
    if (r.hit('down')) input.fire('gear');
    if (r.hit('up')) input.fire('target');
    if (r.hit('rt')) { input.gunHeld = true; mine.gun = true; }
    else if (mine.gun && !r.down('rt')) { input.gunHeld = false; mine.gun = false; }
    if (r.hit('lt')) { input.zoomHeld = true; mine.zoom = true; }
    else if (mine.zoom && !r.down('lt')) { input.zoomHeld = false; mine.zoom = false; }
    input.watchHeld = r.down('b');
    const x = curve(r.rx), y = curve(r.ry);
    if (x || y) {
      const k = 1 - Math.exp(-dt * 10);
      mine.look = input.touchLook = input.returningLook = true;
      input.look.x += (x * LOOK[0] - input.look.x) * k;
      input.look.y += (-y * LOOK[1] - input.look.y) * k;
    } else if (mine.look) { mine.look = input.touchLook = false; }
  }

  // ------------------------------------------------------------------------------- menus

  sheetOpen() { return !!this.hud.el.help && !this.hud.el.help.classList.contains('hidden'); }

  items() {
    const error = this.$('error');
    const roots = error && !error.classList.contains('hidden') ? [error] : this.game.running() ? [this.$('status'), this.$('settings')] : [this.$('intro')];
    const out = [];
    for (const root of roots) for (const el of root?.querySelectorAll('button, input') || []) {
      if (!el.disabled && el.getClientRects().length && this.events.getComputedStyle(el).visibility !== 'hidden') out.push(el);
    }
    return out;
  }

  primary() {
    for (const id of ['resume', 'flyAgain', 'reloadView', 'reloadPage', 'start', 'returnMenu']) {
      const el = this.$(id);
      if (el && !el.disabled && !el.closest('.hidden')) return el;
    }
    return null;
  }

  // The button the focus is on, if it is one a menu may press.
  focused() {
    const at = this.page.activeElement;
    return at && at.matches?.('button, input') && !at.disabled && !at.closest('.hidden') && !at.closest('#buttons, #touch, #tour') ? at : null;
  }

  menu(dt, screen) {
    const r = this.reading;
    if (this.sheetOpen()) {
      if (r.hit('a') || r.hit('b') || r.hit('view')) this.sheet(false);
      return;
    }
    let at = this.focused();
    if (!at) { at = this.primary(); at?.focus(); }
    const x = (r.down('right') || r.lx > PUSHED ? 1 : 0) - (r.down('left') || r.lx < -PUSHED ? 1 : 0);
    const y = (r.down('down') || r.ly > PUSHED ? 1 : 0) - (r.down('up') || r.ly < -PUSHED ? 1 : 0);
    const way = x ? 2 * x : y;
    if (!way) this.way = 0;
    else if (way !== this.way) { this.way = way; this.repeat = REPEAT_AFTER; this.move(at, x, y); }
    else if ((this.repeat -= dt) <= 0) { this.repeat = REPEAT; this.move(at, x, y); }
    if (r.hit('a') && at) this.press(at);
    else if (r.hit('view') && this.game.running()) this.sheet();
    else if ((r.hit('b') || r.hit('menu')) && screen === 'menu' && this.input.paused) {
      const resume = this.$('resume');
      if (resume) this.press(resume);
    }
  }

  move(at, x, y) {
    if (at?.type === 'range' && x) {
      const step = Number(at.step) || 1;
      at.value = String(Math.round(clamp(Number(at.value) + x * step, Number(at.min), Number(at.max)) / step) * step);
      at.dispatchEvent(new this.events.Event('input', { bubbles: true }));
      return;
    }
    const items = this.items(), next = menuStep(items.indexOf(at), items.length, x || y);
    items[next]?.focus();
  }

  // A button's own click, with the controls its action asks for given by the controller and not by the pointer.
  press(el) {
    const input = this.input, was = this.game.running();
    if (was) input.padLock = true;
    input.byPad = true;
    try { el.click(); } finally { input.byPad = false; }
    this.printed();   // the press may have opened the sheet
    // ENTER: the controller has the aircraft from the first frame.
    if (!was && this.game.running()) { this.begin(); this.launched = true; }
  }

  // ------------------------------------------------------------------------------- the shell's hooks

  // A new sortie, or the menu. One begun by a button stays in the controller's hand.
  reset() {
    if (!(this.input.byPad && this.game.running())) this.stop();
    this.stick.reset();
    this.easing = 0;
    this.said = '';
    this.release();
    this.label();
  }

  // Before each step's controls are read, while the controller has the aircraft.
  steer(dt) {
    const aim = this.input.aimState, direction = this.stick.steer(dt, this.flight, this.instructor.stallLatched);
    if (direction) aim.direction = direction;
    aim.active = !!direction;
  }

  commands() { return this.stick.commands(this.flight, this.input.stopScreen); }

  // After the flight model has moved: everything that is not the instructor looks along the nose.
  sighted() {
    const input = this.input, aim = input.aimState;
    aim.direction = (input.worldAim ||= V3()).set(0, 0, -1).applyQuaternion(this.flight.attitude);
    aim.active = true;
  }

  // While the tilt takes the aim back: from the way the aircraft was going to where the phone points it.
  ease(dt) {
    if (!(this.easing > 0) || !this.input.worldAim) return;
    this.easing -= dt;
    this.input.worldAim.lerp(this.from, clamp(this.easing / EASE, 0, 1)).normalize();
  }

  // The buttons' names wherever the page prints one, and the sheet's words for this aircraft's weapons. A cap names the
  // button that does its work, and the one that follows its weapon while the cap is showing that.
  label() {
    for (const el of this.page.querySelectorAll('[data-button]')) write(el, this.names[el.getAttribute('data-button')]);
    for (const [id, name] of [['gunButton', 'rt'], ['bombButton', 'x'], ['seekerButton', 'a']]) {
      const cap = this.$(id);
      if (!cap) continue;
      for (const [part, button] of [['padName', name], ['padWatch', 'b']]) {
        let tag = cap.querySelector(`.${part}`);
        if (!tag) {
          tag = this.page.createElement('span'); tag.className = part;
          // What follows a weapon stands where the cap says to hold, in place of the eye.
          const cue = part === 'padWatch' && cap.querySelector('.cue'), eye = part === 'padWatch' && !cue && cap.querySelector('.eye');
          if (cue) cue.appendChild(tag); else if (eye) eye.after(tag); else cap.appendChild(tag);
        }
        write(tag, this.names[button]);
      }
    }
    const help = this.flight.spec.help;
    for (const [id, text] of [['padGun', help.gun], ['padBomb', help.bomb], ['padMissile', help.seeker ? 'Missile seeker, press again to fire' : help.missile]]) {
      const el = this.$(id);
      if (el) el.textContent = text;
    }
  }
}
