// What a controller's two motors say of the flight. Each feeling carries one fact and comes in the frame of its sound; ordinary cruising
// flight is silent in the hand. `Reader` tells what has just happened, `mix` makes two numbers of it, and `Rumble` sends them.
//
// A browser plays one effect at a time and a new one ends the last, so the mixing is done here. The strong motor turns a large weight
// slowly and is felt as a knock; the weak one turns a small weight fast and is felt as a buzz.

// The figures. A pulse is [peak, starts at, rises for, holds for, dies away for], in seconds, for each motor. A peak is 0 to 1.
export const FEEL = {
  // Two light ticks: the seeker has it.
  lock: { strong: [], weak: [[.6, 0, 0, .06, 0], [.6, .13, 0, .06, 0]] },
  // A hard kick, and the motor heard running away.
  missile: { strong: [[.9, 0, 0, .09, .15]], weak: [[.7, 0, 0, .12, .55]] },
  rocket: { strong: [[.55, 0, 0, .04, .04]], weak: [[.8, 0, 0, .04, .05]] },
  // One deep knock, as the aircraft jumps.
  bomb: { strong: [[.75, 0, 0, .07, .11]], weak: [] },
  // A swell and a settle.
  reheat: { strong: [[.42, 0, .25, .1, .55]], weak: [[.2, 0, .25, .1, .4]] },
  // The legs lock, up or down.
  gear: { strong: [[.35, 0, 0, .05, .06]], weak: [] },
  touchdown: { strong: [[.9, 0, 0, .06, .14]], weak: [[.4, 0, 0, .05, .09]] },
  kill: { strong: [[.8, 0, 0, .1, .2]], weak: [] },
  // Everything, once. The lost sortie's screen ends it, `AFTER` seconds from when it comes up; this is the most if none comes.
  crash: { strong: [[1, 0, 0, .3, 0]], weak: [[1, 0, 0, .3, 0]] },
};
export const AFTER = .08;
export const LEVEL = {
  ceiling: .34,                   // no lasting level goes over this
  least: .04,                     // under this a motor is left still
  gun: { strong: .1, weak: .33 },
  // `faint` at the edge of the wing's limit and `trace` by `words`, where the warning is written; from there it grows to
  // `most` at the stall. It shudders.
  buffet: { faint: .1, trace: .18, words: .35, most: .34, beat: 5.5, depth: .35 },
  // The runway is slabs of `slab` metres. Each joint is felt and the hand rests between two, so the beat slows with the aircraft; it
  // grows up to `fast` metres a second. The brakes give the joints weight, under the warning of a stall, and fade as the aircraft slows.
  runway: { weak: .24, fast: 80, slab: 20 },
  brakes: { strong: .14, fast: 60 },
};
export const HARD = 5.5;          // metres a second of sink that a landing gear just bears
const NEAR = 300, FAR = 4000, FAINT = .3;   // a kill, by its distance in metres
export const SEND = {
  gap: 50,                        // ms between two effects at the least, unless something begins or ends
  renew: 100,                     // ms after which an unchanged level is sent again
  length: 300,                    // ms an effect lasts: `renew` and a frame of up to 200 leave no hole. Every end is a stop of its own
  change: .05,                    // a smaller difference is not felt
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pulse = ([peak, at, rise, hold, fall], age) => {
  const t = age - at;
  if (t < 0 || t >= rise + hold + fall) return 0;
  return peak * (t < rise ? t / rise : t < rise + hold ? 1 : 1 - (t - rise - hold) / fall);
};
// How far the wing is over the edge of its limit, 0 to 1 at the stall. The drawn buffet fades as the air slows, and with it the warning
// that a slow stall needs most, so the angle alone is read here.
const edge = (flight) => { const t = clamp((flight.alpha - flight.alphaShift - .24) / .1, 0, 1); return flight.ias > 30 ? t * t * (3 - 2 * t) : 0; };
const most = (pulses, age) => { let v = 0; for (const p of pulses) v = Math.max(v, pulse(p, age)); return v; };
const LENGTH = Object.fromEntries(Object.entries(FEEL).map(([name, f]) => [name, Math.max(...[...f.strong, ...f.weak].map(([, at, rise, hold, fall]) => at + rise + hold + fall))]));
// The moments of a feeling that no frame may pass over, however late it comes: the top of a swell, and between two pulses on one motor
// the end of the first and the start of the next. Without them a slow picture runs two ticks into one.
const STEPS = Object.fromEntries(Object.entries(FEEL).map(([name, f]) => [name, [f.strong, f.weak].flatMap((pulses) => pulses.flatMap(([, at, rise, hold, fall], i) => [
  ...(rise ? [at + rise] : []), ...(i + 1 < pulses.length ? [at + rise + hold + fall, pulses[i + 1][1]] : [])])).sort((a, b) => a - b)]));

// Both motors for what is happening: `events` as {name, age, force} (no name: an empty place) over `levels` as
// {gun, buffet, runway, brakes, rolled, time}. The stronger of two things is felt and never their sum, so nothing adds up to a roar.
export function mix(events, levels, out = {}) {
  const L = LEVEL, { faint, trace, words, most: top, beat, depth } = L.buffet, b = levels.buffet || 0;
  const near = b <= .01 ? 0 : b <= words ? faint + (trace - faint) * b / words : trace + (top - trace) * (b - words) / (1 - words);
  const shudder = near * (1 - depth * (.5 - .5 * Math.cos(2 * Math.PI * beat * (levels.time || 0))));
  const joint = Math.max(0, Math.cos(2 * Math.PI * (levels.rolled || 0) / L.runway.slab));
  let strong = Math.min(L.ceiling, Math.max(shudder, joint * (levels.brakes || 0) * L.brakes.strong, levels.gun ? L.gun.strong : 0));
  let weak = Math.min(L.ceiling, Math.max(joint * (levels.runway || 0) * L.runway.weak, levels.gun ? L.gun.weak : 0));
  for (const e of events) if (e.name) {
    const f = FEEL[e.name];
    strong = Math.max(strong, e.force * most(f.strong, e.age)); weak = Math.max(weak, e.force * most(f.weak, e.age));
  }
  out.strong = strong < L.least ? 0 : strong; out.weak = weak < L.least ? 0 : weak;
  return out;
}

// What has just happened, told by comparing the world with what it was a frame ago. While nothing flies, and when a sortie begins
// again, it only takes note, or a new aircraft would be felt as a landing and a set of weapons. `look` answers whether one has
// begun, and what it said then is not to be felt.
export class Reader {
  constructor(world) { this.world = world; this.down = []; this.lost = []; this.was = {}; this.look(null); }

  look(say) {
    const { flight, effects, engagement } = this.world, was = this.was, wheels = flight.legs.some((leg) => leg.contact);
    const reheat = flight.reheat > (was.reheat ? 0.005 : .03), gear = flight.gearPosition, still = gear === 0 || gear === 1, crashed = flight.crashed, again = flight.elapsed < was.elapsed;
    if (say && crashed && !was.crashed) say('crash', 1);
    else if (say && !crashed) {
      if (engagement.seeker.locked && !was.locked) say('lock', 1);
      if (engagement.remaining < was.missiles) say('missile', 1);
      if (engagement.rocketsRemaining < was.rockets) say('rocket', 1);
      if (flight.bombs < was.bombs) say('bomb', 1);
      if (reheat && !was.reheat) say('reheat', 1);
      if (still && !was.still) say('gear', 1);
      if (wheels && !was.wheels && Math.hypot(flight.velocity.x, flight.velocity.z) > 30) say('touchdown', .25 + .75 * clamp(flight.impact / HARD, 0, 1));
    }
    const hear = crashed ? null : say; this.kills(engagement.airTargets, this.down, hear); this.kills(effects.targets, this.lost, hear);
    was.elapsed = flight.elapsed; was.crashed = crashed; was.locked = engagement.seeker.locked; was.missiles = engagement.remaining; was.rockets = engagement.rocketsRemaining;
    was.bombs = flight.bombs; was.reheat = reheat; was.still = still; was.wheels = wheels;
    return again;
  }

  kills(targets, was, say) {
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i], dead = !!t.destroyed;
      if (say && dead && !was[i]) say('kill', 1 - (1 - FAINT) * clamp((t.position.distanceTo(this.world.flight.position) - NEAR) / (FAR - NEAR), 0, 1));
      was[i] = dead;
    }
  }

  // The levels that last, into `out`.
  levels(out, gun, time) {
    const { flight } = this.world, down = flight.onGround && !flight.crashed, speed = down ? Math.hypot(flight.velocity.x, flight.velocity.z) : 0;
    out.rolled = (out.rolled || 0) + speed * clamp(time - (out.time ?? time), 0, .25); out.time = time; out.gun = gun && !flight.crashed; out.buffet = flight.onGround || flight.crashed ? 0 : edge(flight);
    out.runway = Math.min(1, speed / LEVEL.runway.fast); out.brakes = flight.brake ? Math.min(1, speed / LEVEL.brakes.fast) : 0;
    return out;
  }
}

// The controller in use: the one whose buttons or sticks moved last, until the mouse, a key or a finger takes over.
export function padInUse() {
  const kept = []; let used = null, any = false;
  window.addEventListener('gamepadconnected', () => { any = true; });
  for (const type of ['mousemove', 'mousedown', 'keydown', 'touchstart']) window.addEventListener(type, (event) => {
    if (type !== 'mousemove' || Math.abs(event.movementX) + Math.abs(event.movementY) > 2) used = null;
  }, { capture: true, passive: true });
  return () => {
    if (!any) return null;
    let found = null;
    for (const pad of navigator.getGamepads()) if (pad?.connected) {
      // A browser shows a controller once a button of it is pressed, so one that is new with a button down has been taken up.
      const was = kept[pad.index]; let moved = false;
      const now = was?.length === pad.axes.length + pad.buttons.length ? was : (kept[pad.index] = [...pad.axes, ...pad.buttons.map(() => 0)]);
      for (let i = 0; i < now.length; i++) {
        const v = i < pad.axes.length ? pad.axes[i] : pad.buttons[i - pad.axes.length].value;
        if (Math.abs(v - now[i]) > .15) { now[i] = v; moved = true; }
      }
      if (moved) used = pad.index;
      if (pad.index === used) found = pad;
    }
    return found;
  };
}

// Whether the motors can be asked for the plain two-motor effect. A browser that says nothing of it is asked by trying.
const canPlay = (motors) => {
  if (typeof motors?.playEffect !== 'function') return false;
  if (motors.effects) return [...motors.effects].includes('dual-rumble');
  if (typeof motors.canPlayEffectType === 'function') return !!motors.canPlayEffectType('dual-rumble');
  return true;
};

export class Rumble {
  // `pad` answers the controller in use, or null; `now` is a clock in ms.
  constructor(world, pad = padInUse(), now = () => performance.now()) {
    this.reader = new Reader(world); this.pad = pad; this.now = now;
    this.gun = false;             // the trigger is held and the gun fires, as the sound is told
    this.wanted = true;           // the switch
    this.able = false;            // the controller last in use can rumble; it stays so while the mouse is on the switch
    this.onAble = null;
    this.events = Array.from({ length: 8 }, () => ({ name: '', at: 0, age: 0, force: 0 }));
    this.levels = {}; this.out = {}; this.effect = { startDelay: 0, duration: SEND.length, strongMagnitude: 0, weakMagnitude: 0 };
    this.motors = null; this.sounding = false; this.sent = 0; this.shown = 0; this.begun = false; this.shooting = false;
    this.refused = new WeakSet();
    this.say = (name, force) => {
      let slot = this.events[0];
      for (const e of this.events) if (!e.name) { slot = e; break; } else if (e.at < slot.at) slot = e;
      slot.name = name; slot.at = this.time; slot.age = 0; slot.force = force; this.begun = true;
      // A crash is felt alone.
      if (name === 'crash') for (const e of this.events) if (e !== slot) e.name = '';
    };
    globalThis.window?.addEventListener?.('gamepadconnected', (event) => { const motors = event.gamepad?.vibrationActuator; if (motors) this.refused.delete(motors); });
    globalThis.window?.addEventListener?.('gamepaddisconnected', (event) => { const motors = event.gamepad?.vibrationActuator; if (!motors || motors === this.last) this.setAble(false); });
  }

  setAble(able) { if (able !== this.able) { this.able = able; this.onAble?.(able); } }

  // The switch.
  set(wanted) { this.wanted = wanted; if (!wanted) this.stop(); }

  // Once a frame, flying or not: `flying` false is a pause, the tour, the menu or a lost view; `lost` is the lost sortie's screen.
  update(flying, lost = false) {
    const pad = this.pad(), motors = pad?.vibrationActuator || null, time = this.time = this.now();
    if (pad && motors !== this.last) { this.last = motors; this.can = canPlay(motors); }
    const able = !!motors && this.can && !this.refused.has(motors);
    if (pad) this.setAble(able);
    if (motors !== this.motors) { this.stop(); this.take(motors); }
    const go = flying && able && this.wanted;
    if (this.reader.look(go ? this.say : null) || !go) { this.stop(); return; }
    this.shown = lost ? this.shown || time : 0;
    for (const e of this.events) if (e.name) {
      let age = (time - e.at) / 1000;
      for (const step of STEPS[e.name]) if (step > e.age && step < age) { age = step; e.at = time - step * 1000; this.begun = true; break; }
      e.age = age; if (age >= LENGTH[e.name] || (e.name === 'crash' && lost && time - this.shown >= AFTER * 1000)) e.name = '';
    }
    const { strong, weak } = mix(this.events, this.reader.levels(this.levels, this.gun, time / 1000), this.out);
    const sharp = this.begun || this.levels.gun !== this.shooting, since = time - this.sent, effect = this.effect;
    this.begun = false; this.shooting = this.levels.gun;
    if (!strong && !weak) { this.halt(); return; }
    const change = Math.max(Math.abs(strong - effect.strongMagnitude), Math.abs(weak - effect.weakMagnitude));
    if (this.sounding && !sharp && since < SEND.renew && !(change >= SEND.change && since >= SEND.gap)) return;
    effect.strongMagnitude = strong; effect.weakMagnitude = weak; this.sent = time; this.sounding = true;
    try { const answer = motors.playEffect('dual-rumble', effect); answer?.then?.(this.heard, this.failed); } catch { this.failed(); }
  }

  // The motors of the controller now in use. What they answer, however late, is about them alone.
  take(motors) {
    this.motors = motors;
    this.failed = () => { if (!motors) return; this.refused.add(motors); if (motors === this.motors) this.halt(); if (motors === this.last) this.setAble(false); };
    this.heard = (how) => { if (how === 'not-supported' || how === 'invalid-parameter') this.failed(); };
  }

  // Nothing more to feel: one stop, and then nothing is sent.
  halt() {
    if (!this.sounding) return;
    this.sounding = false;
    const motors = this.motors, effect = this.effect; effect.strongMagnitude = effect.weakMagnitude = 0;
    try { const answer = typeof motors.reset === 'function' ? motors.reset() : motors.playEffect('dual-rumble', { startDelay: 0, duration: 1, strongMagnitude: 0, weakMagnitude: 0 }); answer?.then?.(null, () => {}); } catch { /* there is nothing left to stop */ }
  }

  // At once, and whatever was being felt is forgotten.
  stop() { for (const e of this.events) e.name = ''; this.begun = false; this.halt(); }
}
