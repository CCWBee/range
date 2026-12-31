// RANGE mouse-aim instructor: steers the velocity vector to the aim direction, guards the stall,
// handles the ground roll, and passes the keyboard through.
// Output is the cmd object for Flight.step: {pitch, roll, yaw, throttle, brake, airbrake}.
import * as THREE from './vendor/three.module.js';
import { qMax, pMax, pitchPower, restPose, G0, groundHeight } from './physics.js';
import { AIRPORT } from './src/airport.js';
import { JERSEY } from './src/jersey.js';

const clamp = THREE.MathUtils.clamp;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const WORLD_UP = V3(0, 1, 0);
const DEG = Math.PI / 180, lerp = THREE.MathUtils.lerp;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function smoothstep(x, a, b) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// Unbanked path frame: z back along the path, x the horizontal right of the path, y = z cross x.
// The reference direction is the velocity above 40 m/s, else the body forward.
export function pathFrame(flight) {
  const { forward, right } = flight.basis();
  const speed = flight.velocity.length();
  const vhat = speed >= 40 ? flight.velocity.clone().divideScalar(speed) : forward.clone();
  // Right of the path is vhat cross worldUp (for a -Z path that is +X, east). Within about
  // 11 degrees of the vertical that vector collapses, so it blends into the body right there
  // (projected perpendicular to the path) and the frame stays continuous through a loop.
  const horizontal = vhat.clone().cross(WORLD_UP);
  const bodyRight = right.clone().addScaledVector(vhat, -right.dot(vhat));
  if (bodyRight.lengthSq() < 1e-6) bodyRight.set(1, 0, 0);
  bodyRight.normalize();
  const wh = clamp(horizontal.length() / 0.2, 0, 1);
  let x = wh > 0 ? horizontal.normalize().multiplyScalar(wh).addScaledVector(bodyRight, 1 - wh) : bodyRight;
  if (x.lengthSq() < 1e-6) x = bodyRight;
  x.normalize();
  const z = vhat.clone().negate();
  const y = z.clone().cross(x).normalize();
  return { vhat, x, y, z };
}

// World unit vector azimuth (rad, positive right) and elevation (rad, positive up) from the
// current path direction. Tests and staging use it as a stand-in for the cursor.
export function aimFromAngles(flight, azimuth, elevation) {
  const frame = pathFrame(flight);
  const dir = frame.vhat.clone().applyAxisAngle(WORLD_UP, -azimuth);
  const xr = frame.x.clone().applyAxisAngle(WORLD_UP, -azimuth);
  dir.applyAxisAngle(xr, elevation);
  return dir.normalize();
}

// The runway: its middle line, which runs along z, and the z of its two ends.
export const RUNWAY = { x: AIRPORT.centre[0], south: Math.max(...AIRPORT.runway.map((p) => p[1])), north: Math.min(...AIRPORT.runway.map((p) => p[1])) };
// The help on an approach aims this far past the near end, down a path this steep.
const TOUCH_AT = 140, GLIDE = 3.2 * DEG;

// Passing by: faster than the wheels are for and going no lower, with the throttle not shut. One begun may slow a little. With the wheels
// already down it takes the power to keep it up, and close to the ground it is a landing.
export function passing(flight) {
  const { position: p, velocity: v } = flight, over = Math.hypot(v.x, v.z), limit = flight.spec.gearSpeed / 3.6;
  if (over < .85 * limit || flight.trend < -.015 * over || flight.throttle < .02) return false;
  // Above the ground, or above the runway where the ground before it is lower.
  const height = p.y - Math.max(0, groundHeight(p.x, p.z)), begun = (flight.gear || flight.by > .3) && height > 30;
  if (over < limit && !begun) return false;
  // Seconds from the ground, it is coming down whatever it did before.
  return height + 7 * v.y > 0 && (!flight.gear || (flight.slopeToSpare(over) > -.04 && height > 30));
}

// Coming in to land, whoever flies and however fast: near the runway or over it, low, roughly lined up, going no more than level, and
// not passing by at speed.
export function arriving(flight, past = 1300) {
  const { position: p, velocity: v } = flight, over = Math.hypot(v.x, v.z), south = v.z < 0;
  const before = south ? p.z - RUNWAY.south : RUNWAY.north - p.z, wide = Math.abs(p.x - RUNWAY.x), limit = flight.spec.gearSpeed / 3.6;
  if (v.y > 2 || before > 4500 || before < -past || wide > 100 + .3 * Math.max(0, before) || Math.abs(v.x) > .5 * over) return false;
  if (over > 1.6 * limit || (flight.gear ? over > limit && v.y > -1 && flight.throttle > .75 * flight.spec.throttleMax : flight.by > .3)) return false;
  return p.y - groundHeight(p.x, p.z) < 330;
}

// Wheels down, or held up by the hand on the way in, for a landing on the belly.
export const landing = (flight) => flight.gear || flight.gearByHand;

// The sink of a flare at a height, in m/s: down to a gentle one at the wheels, and quicker for an aircraft that is well over its landing speed.
export const landingSink = (flight, V, height) => { const hot = smoothstep(V / flight.stallSpeed, 1.4, 1.9); return lerp(.6, 1.6, hot) + lerp(.16, .24, hot) * Math.max(0, height); };

// The steepest way down, as an angle, that near the runway is still a landing from this height: short of it the aircraft is kept above the
// ground it has to cross. A fast one comes down quicker, or the runway would be gone before it touched. Null where there is no such limit.
export function gentlest(flight, V) {
  const p = flight.position, before = flight.velocity.z < 0 ? p.z - RUNWAY.south : RUNWAY.north - p.z;
  if (!landing(flight) || before > 2500 || !arriving(flight, 2800)) return null;
  // Off the far end the ground falls away, and the height is above that.
  const height = p.y - restPose(flight.spec).height - (before < RUNWAY.north - RUNWAY.south ? Math.min(0, groundHeight(p.x, p.z)) : 0); if (height > 150) return null;
  const sink = lerp(1.1, 2, smoothstep(V / flight.stallSpeed, 1.3, 1.8)) + .17 * Math.max(0, height) + .012 * Math.max(0, before), way = Math.asin(clamp(sink / Math.max(V, 40), 0, .5));
  return -(before > 60 ? Math.min(way, Math.max(-.07, 1.3 * Math.atan2(height - 3, before))) : way);
}

// Of what the wing gives before its warning: the share a full lean takes, and the share with a full pull as well. `HAND_LOAD` is the most of the
// airframe's own pull a held phone asks for in a turn, `HAND_MOST` the most it is given in anything, and `HEIGHT_FIRST` the weight carried
// before the bank when a full turn sinks. `HAND_ROLL` is the quickest roll it asks for, in radians a second.
const LEAN_SHARE = .86, PULL_SHARE = .97, HAND_LOAD = .85, HAND_MOST = .88, HEIGHT_FIRST = 1.3, HAND_ROLL = 3.2;

export class Instructor {
  constructor() {
    this.mode = 'assist';
    this.state = { regime: 'ground', bankDesired: 0, stallGuard: 0, alphaLimited: false, gLimited: false, active: false };
    this.stallLatched = false;
    // How far the aircraft is into going over the top, 0 to 1: it came to be upside down through the vertical and not by a roll,
    // so it is let go on. How much of an approach the instructor is flying, how much of its line and how much of its way down; how far a roll back from upside
    // down has the mouse's aim; and how far a held phone is under the stall guard. All 0 to 1, and all back to 0 on the ground. And the few
    // degrees more than it asks for that a lean takes, in radians, while the path comes down to where it is asked to be.
    this.over = 0;
    this.approach = 0;
    this.lining = 0;
    this.descent = 0;
    this.righting = 0;
    this.stalling = 0;
    this.tuck = 0;
    // What the hand's law and the approach ask for, kept here so that neither makes an object every step.
    this.ask = { p: 0, q: 0, bank: 0, climb: 0, airbrake: false, power: 0 };
  }

  // Whether the aircraft is coming upside down over the top: raised past a steep climb, dropped once it is the right way up.
  // `allowed` caps it.
  carryOver(dt, vhat, up, allowed) {
    const steep = smoothstep(Math.asin(clamp(vhat.y, -1, 1)), .7, 1.15);
    const round = vhat.y < -.2 ? up.y > .15 : vhat.y < .4 && up.y > .6;
    const want = round ? 0 : Math.min(allowed, Math.max(this.over, steep));
    this.over += clamp(want - this.over, -4 * dt, 4 * dt);
  }

  // A held phone, `height` metres above the ground or the sea. Its aim goes round with the aircraft, so it is not a place to turn to: a lean is a bank, as far as the wing can hold
  // level and no further; the first part of a pull is an angle of climb, and the rest of it a pull that goes on over the top.
  // Leaves the roll and pitch rates it wants in `ask`.
  followHand(dt, flight, hand, up, right, vhat, V, lift, pull, quickness, height) {
    const ask = this.ask, gamma = Math.asin(clamp(vhat.y, -1, 1));
    // Bank has no meaning with the nose straight up or down, so what depends on it fades there.
    const flat = Math.hypot(right.y, up.y), known = smoothstep(flat, .1, .35);
    const c = up.y / Math.max(flat, .25), s = right.y / Math.max(flat, .25), phi = Math.atan2(-right.y, up.y);
    const turning = smoothstep(Math.abs(hand.lean), .15, .5);

    // The pull that goes on. It needs speed to begin, less of it the further up it has come, and going over the top needs the height to
    // come round again below.
    const risen = smoothstep(gamma, .1, 1), begun = Math.max(smoothstep(quickness, 1.5 - .4 * risen, 1.9 - .6 * risen), this.over), haul = hand.pull * (1 - turning) * begun;
    const radius = V * V / (G0 * Math.max(1, Math.min(lift, pull * V / G0) - .5));
    const room = up.y < 0 ? smoothstep((height - 60) / (radius * (1 + Math.cos(gamma))), 1, 1.3) : 1;
    this.carryOver(dt, vhat, up, this.stallLatched ? 0 : haul * room);

    // The bank. A lean is a turn: the way round grows evenly with it, gently at first so that a hand's small corrections stay small but never lost, and all of it is nearly the hardest turn the wing holds level.
    const wing = Math.min(lift, HAND_LOAD * flight.spec.limits.pull.g), share = lerp(LEAN_SHARE, PULL_SHARE, Math.max(0, hand.lift));
    const most = Math.max(.35, Math.acos(clamp(1 / Math.max(share * wing, 1), 0, 1)));
    this.stalling += clamp((this.stallLatched ? 1 : 0) - this.stalling, -3 * dt, 3 * dt);
    ask.bank = (1 - this.stalling) * most * (.87 * Math.tanh((4.6 + 5.6 * Math.abs(hand.lean)) * hand.lean) + .13 * hand.lean);
    // Far steeper than anything asked for, as it is on the way down from a loop, the pull has to go to the height first.
    ask.bank *= 1 - .8 * smoothstep(Math.min(hand.climb, 0) - gamma, .35, .8);
    ask.climb = hand.climb;
    this.flyApproach(dt, flight, hand, vhat, V);
    // The one bank not given is the one that would put a wingtip on the ground below.
    const span = Math.abs(flight.spec.tips[2][0]), clear = height + Math.min(0, .7 * V * vhat.y) - 1.2;
    if (clear < span) { const low = Math.asin(clamp(clear / span, .05, 1)); ask.bank = clamp(ask.bank, -low, low); }
    // An unsteady hand cannot fly it into the ground near the runway. A firm push is flown until the ground is seconds away
    // in the dive it asks for, and a harder one all the way.
    const floor = gentlest(flight, V), away = height / (V * Math.max(.3, -vhat.y));
    if (floor !== null) ask.climb = lerp(Math.max(ask.climb, floor), ask.climb, Math.max(smoothstep(-hand.lift, .68, .8), smoothstep(-hand.lift, .5, .62) * smoothstep(away, 5, 8)));
    // The pitch: towards the climb asked for by whichever side of the aircraft is up, and what holds the height in a bank.
    const off = ask.climb - gamma, gain = 1.2 + .8 * known * smoothstep(quickness, 1.15, 2) * (1 + (1 - flight.gearPosition) * 2 * smoothstep(Math.abs(off), .08, .3));
    // A climb is eased and not thrown away. On its back and still climbing steeply, the horizon is nearest the way the nose is going
    // round, so it goes on to that and rolls once it is near.
    const back = smoothstep(-c, 0, .5), steep = back * smoothstep(gamma, 30 * DEG, 50 * DEG);
    const least = hand.climb < 0 ? -.6 : lerp(-.25, -.6, back);
    // In a dive near the vertical every way out is a pull, whichever side is up.
    const rise = clamp(clamp(gain * off, least, .6) * lerp(c / Math.max(c * c, .06), 1, smoothstep(-gamma, 45 * DEG, 65 * DEG)), -.6, .6);
    // Leaning, the bank is the hand's and the load brings the path to the height asked for: a level hand or a little push lets the aircraft
    // down by carrying less, and the turn is kept by a few degrees more of bank, which come and go too slowly to be felt as a roll. Only
    // where a hard turn is well above what is asked, or the push is a firm one, does the nose slice down past the wingtip.
    const push = -hand.lift, firm = smoothstep(push, .3, .6), eased = smoothstep(push, 0, .05), above = gamma - Math.max(hand.climb, 0);
    const lean = Math.abs(ask.bank), side = Math.tan(Math.min(lean, 1.5)), hard = smoothstep(side, .7, 2), slice = hard * Math.max(firm, smoothstep(above, 2 * DEG, 8 * DEG));
    // The least of its weight the turn may carry: most of it for a small push, less the further the path is above, and down to a push.
    const little = lerp(lerp(lerp(.5, .8, eased), .5, smoothstep(push, .1, .3)), .35, smoothstep(above, 1 * DEG, 5 * DEG)), dropped = -.3 - .6 * Math.max(firm, smoothstep(above, 6 * DEG, 18 * DEG));
    const weight = Math.max(Math.cos(gamma) + V / G0 * clamp(gain * off, least, .6), lerp(-1, lerp(little, dropped, slice), hard));
    // The bank that carries this weight with the turn as it was, and how much of it is taken: at once in the slice, slowly otherwise.
    const past = Math.max(0, Math.min(Math.atan2(side, weight), 1.75) - lean), gently = Math.max(0, Math.atan2(side, Math.max(weight, .6)) - lean), tip = slice * lerp(.1, 1, Math.max(smoothstep(side, 3, 5), firm));
    this.tuck += (hard * lerp(lerp(.2, .7, eased), 1, smoothstep(side, 2.5, 5)) * gently - this.tuck) * (1 - Math.exp(-dt / .4));
    let load = Math.max(weight / Math.max(c, .1), lerp(-9, lerp(-.5, -1, smoothstep(above, 8 * DEG, 20 * DEG)), hard));
    if (weight < 1) {
      const there = smoothstep(Math.abs(phi), .8 * lean, .95 * lean + .01);
      load = Math.min(lerp(load, side * Math.abs(s) + weight * c, tip * there), lerp(load, Math.hypot(side, weight), hard));
    }
    ask.bank = Math.sign(ask.bank) * (lean + lerp(this.tuck, past, tip));
    // Below the climb asked for, the wing's last goes to the height.
    if (weight >= 1 && Math.abs(ask.bank) > 1) {
      const holds = Math.acos(clamp(Math.min(weight, HEIGHT_FIRST + .3 * Math.max(0, hand.lift) + .8 * smoothstep(Math.min(hand.climb, 0) - gamma, .1, .3)) / Math.max(.97 * wing, 1), 0, 1));
      ask.bank = Math.sign(ask.bank) * Math.min(Math.abs(ask.bank), Math.max(1, holds));
    }
    ask.p = lerp(clamp(4 * wrap(ask.bank - phi), -HAND_ROLL, HAND_ROLL) * known * (1 - steep), hand.lean, this.over);
    const turn = clamp(G0 / V * Math.cos(gamma) * s * s * c / Math.max(c * c, .03), -.2, .5);
    const rightWayUp = lerp(smoothstep(c, 0, .6), 1, this.over);
    // Slow, the path answers late, and an approach left to that rises and falls about its line. The rate the path turns at settles it.
    const bend = G0 / V * (flight.load * up.y - Math.cos(gamma));
    // The load the turn needs, and as much again of what it is still short of, so that it comes on with the bank and not after it. It
    // comes off as quickly as it came on, or the wings pass level with the turn's load still there and throw the aircraft upwards. Steep, on
    // the way over the top or on the approach's line it is the climb asked for that is flown.
    const leaning = smoothstep(Math.abs(hand.lean), .02, .12) * smoothstep(c, -.35, -.2) * (1 - smoothstep(Math.abs(gamma), 40 * DEG, 60 * DEG)) * (1 - this.over) * (1 - this.lining);
    const short = Math.min(load, wing) - flight.load, steady = lerp(rise + turn, clamp(G0 / V * (Math.min(load, wing) - Math.cos(gamma) * c + Math.max(short * (1 + hard * (short > 0 ? .5 : smoothstep(-short, .2, 1))), -2.4)), -.6, .7), leaning);
    ask.q = lerp(steady - 1.2 * bend * this.descent, pull * lerp(.5 + .5 * hand.strain, 1, smoothstep(-gamma, .1, .5)), haul * rightWayUp);
    // Whatever it was for, no more than the load a held phone is given, and back under it if gathering speed took it over.
    const limit = HAND_MOST * flight.spec.limits.pull.g;
    ask.q = Math.min(ask.q, G0 / V * (limit - Math.cos(gamma) * up.y + 1.5 * Math.min(0, limit - flight.load)));
  }

  // Brings a fast arrival down for every hand: the airbrake while it is well over its landing speed with the lever well back, and once it
  // has touched with the lever shut the airbrake and the wheel brakes, through any bounce. Opening the throttle gives it all back.
  slow(flight, V) {
    const p = flight.position, height = p.y - restPose(flight.spec).height, down = flight.landed && flight.throttle < .02, ask = this.ask;
    ask.brake = down && flight.onGround;
    ask.slow = down ? flight.onGround || height < 25 : !flight.onGround && landing(flight) && flight.throttle < .35 && height < 250 && V > 1.4 * flight.stallSpeed && arriving(flight);
  }

  // The last kilometres, for a phone: with the wheels down, the runway ahead and the hand nearly level, the instructor lines up and
  // keeps the speed from falling too low. With the lever back, or the hand asking for down, it comes down to the near end and flares;
  // with power on and the hand level it stays level. Any larger movement of the hand, a pull with power on, or full power, takes it back at once.
  flyApproach(dt, flight, hand, vhat, V) {
    const ask = this.ask, p = flight.position, south = vhat.z < 0, spec = flight.spec;
    const before = south ? p.z - RUNWAY.south : RUNWAY.north - p.z, across = south ? p.x - RUNWAY.x : RUNWAY.x - p.x;
    const track = south ? Math.atan2(vhat.x, -vhat.z) : Math.atan2(-vhat.x, vhat.z), wide = Math.abs(across);
    const height = p.y - restPose(spec).height;
    let help = 0; ask.power = 0;
    ask.airbrake = false;
    if (!flight.onGround && landing(flight) && (flight.airborneTime > 12 || flight.landed) && !(flight.by > .5)) {
      // Over the runway with the lever shut it is landing, and a small pull is an unsteady hand.
      const shut = flight.throttle < .02 && before < 100 && height < 40;
      help = (1 - smoothstep(before, 5500, 7000)) * smoothstep(before, ...(shut ? [-1800, -1600] : [-1000, -800])) * (1 - smoothstep(height, 380, 480))
        * (1 - smoothstep(Math.abs(track), 35 * DEG, 50 * DEG)) * (1 - smoothstep(wide, 60 + .2 * Math.max(0, before), 100 + .3 * Math.max(0, before)))
        * (1 - smoothstep(Math.abs(hand.lean), .3, .5)) * (1 - smoothstep(hand.lift, ...(shut ? [.45, .65] : [hand.lift > 0 ? .2 : 0, .4]))) * (1 - smoothstep(-hand.lift, .25, .45))
        * (1 - smoothstep(flight.throttle / spec.throttleMax, .75, .9));
    }
    // Slow, the engine is run up until the wheels are nearly down, whatever else: it is what an approach with the lever closed lacks.
    const slack = 1.3 - V / flight.stallSpeed;
    ask.power = help * clamp(5 * slack, 0, .7) * smoothstep(height, 4, 12);
    if (this.stallLatched) help = 0;
    // A lever too far back to stay level means coming down, and so does a push. Once begun it goes on until there is power enough
    // to climb away on, or a little of it and a pull: an unsteady hand on a lever that is only just enough would else begin and end it all the way in.
    // Above the wheels' own speed a lever that is not shut may yet be a pass: it slows first, and the hand says whether it comes down.
    const quick = flight.throttle < .02 ? 0 : smoothstep(V * 3.6 / spec.gearSpeed, .92, 1);
    const spare = flight.slopeToSpare(), weak = (1 - smoothstep(spare, -.025, -.012)) * (1 - quick);
    const begun = this.descent > .5 ? 1 - Math.max(smoothstep(spare, .05, .08), smoothstep(hand.lift, .03, .08) * smoothstep(spare, 0, .04)) : 0;
    const down = help * Math.max(weak, smoothstep(-hand.lift, .02, .05), begun);
    this.approach += clamp(help - this.approach, -8 * dt, dt);
    // The line gives way to a lean at once, a degree of the phone at a time and wholly by nine of them, and the help takes it up again only
    // slowly once the phone is level. It is measured on the phone itself, so the player's own setting does not move it.
    this.lining += clamp(help * (1 - smoothstep(hand.tilt, 2 * DEG, 9 * DEG)) - this.lining, -8 * dt, 2 * dt);
    this.descent += clamp(down - this.descent, (hand.lift > 0 ? -8 : -4) * dt, 2 * dt);
    if (this.approach < 1e-4) return;
    const low = 1 - smoothstep(height, 6, 30), togo = Math.max(before + TOUCH_AT, 200);
    const off = -Math.atan2(across, Math.max(350, .35 * togo)) - track, line = clamp(2.2 * off, -30 * DEG, 30 * DEG);
    // It never pulls against a hand that is leaning the other way.
    const bank = line * (hand.lean * line < 0 ? 1 - smoothstep(hand.tilt, 2 * DEG, 6 * DEG) : 1);
    const slope = Math.atan2(height, togo), path = clamp(GLIDE - 2 * slope, -8 * DEG, lerp(-2, 3, smoothstep(before, 0, 400)) * DEG);
    // The flare: the sink allowed at a height, down to a gentle one at the wheels.
    const flare = -Math.asin(clamp(landingSink(flight, V, height) / V, 0, .5));
    const most = lerp(30, 5, low) * DEG;
    ask.bank = lerp(ask.bank, clamp(bank + .2 * ask.bank, -most, most), this.lining);
    ask.airbrake = this.descent > .5 && flight.throttle < .02 && height < 12 && before < 0;
    ask.climb = lerp(ask.climb, Math.max(path, flare) + .12 * ask.climb * (1 - low), this.descent);
  }

  // Over the runway with the wheels down and the lever closed, an aim left near the horizon means landing: held level there, the
  // aircraft floats until the runway is gone. It sinks as gently as in a flare. An aim above that, or any power, holds it off, and one that
  // comes down faster is pulled out as before.
  settle(flight, t, V, vhat) {
    if (!landing(flight) || (flight.airborneTime < 12 && !flight.landed)) return;
    const p = flight.position, height = p.y - restPose(flight.spec).height; this.soften(flight, t, V);
    if (flight.throttle > .02) return;
    if (height > 16 || p.z > RUNWAY.south + 60 || p.z < RUNWAY.north || Math.abs(p.x - RUNWAY.x) > 40) return;
    const above = Math.asin(clamp(t.y, -1, 1)), sink = -Math.asin(clamp(landingSink(flight, V, height) / V, 0, .5)); if (above <= sink) return;
    const share = (1 - smoothstep(height, 11, 16)) * (1 - smoothstep(above, 2.5 * DEG, 5 * DEG)) * smoothstep(Math.asin(clamp(vhat.y, -1, 1)) - sink, -1.5 * DEG, 0), flat = Math.max(Math.hypot(t.x, t.z), 1e-6), to = lerp(above, sink, share);
    t.set(t.x / flat * Math.cos(to), Math.sin(to), t.z / flat * Math.cos(to));
  }

  // Near the runway an aim a little too steep to land on is flown no steeper than a flare. One well below that is meant, and is flown.
  soften(flight, t, V) {
    const below = Math.asin(clamp(t.y, -1, 1)), least = gentlest(flight, V); if (least === null || below >= least) return;
    const to = lerp(least, below, smoothstep(least - below, 9 * DEG, 14 * DEG)), flat = Math.max(Math.hypot(t.x, t.z), 1e-6);
    t.set(t.x / flat * Math.cos(to), Math.sin(to), t.z / flat * Math.cos(to));
  }

  // A mouse's aim `t`, `ex` radians to the side and `by` above the canopy's floor. Leaves the rates in `ask` and their share in `righting`.
  rightMouse(dt, allowed, t, vhat, up, V, phi, phiDes, ex, by, qSmall) {
    // Upside down by a roll, with the aim near the horizon ahead: the right way up first, by the shorter way, and then to the
    // aim. Coming over the top towards an aim above the canopy it is a loop or a reversal, and goes on as it is.
    this.carryOver(dt, vhat, up, allowed && by > 0 ? 1 : 0);
    // An aim far to the side is for a pull, unless the aircraft is falling away below it, when rolled over it would only fall
    // faster, or the aim is under the canopy's floor, when it would hang there and push.
    const above = Math.asin(clamp(t.y, -1, 1)), gamma = Math.asin(clamp(vhat.y, -1, 1)), falling = Math.max(smoothstep(-gamma, 3 * DEG, 8 * DEG) * smoothstep(above - gamma, 5 * DEG, 12 * DEG), smoothstep(.2 - by, 0, .15));
    // It grows until the bank is one to turn at: a share held still would balance the roll towards the aim, and hang there.
    const knife = 1.6 - .15 * falling, begun = Math.max(smoothstep(Math.abs(phi), knife, 1.95), this.righting > 0 ? this.righting + (Math.abs(phi) > Math.max(1, Math.abs(phiDes) + .08) ? 3 : -4) * dt : 0);
    this.righting = allowed ? Math.min(begun, 1, (1 - this.over) * (1 - smoothstep(Math.abs(above), 36 * DEG, 44 * DEG))
      * Math.max(falling, 1 - smoothstep(Math.abs(ex), 36 * DEG, 60 * DEG))) : 0;
    this.ask.p = clamp(4 * wrap(phiDes - phi), -3.5, 3.5);
    // With the aim to the side or behind, the height of the aim and not the way to it.
    const aside = smoothstep(Math.abs(ex), 36 * DEG, 60 * DEG), climb = 1.5 * (above - gamma) * Math.cos(phi) + clamp(G0 / V * Math.tan(phi) * Math.sin(phi), 0, .4);
    this.ask.q = Math.min(lerp(qSmall, climb, aside), .05 + 2 * smoothstep(Math.cos(phi), 0, .5));
  }

  // aim = {direction: Vector3 | null, active: boolean}; keys = {pitch, roll, yaw, throttle, brake, airbrake}.
  update(dt, flight, aim, keys = {}) {
    const k = {
      pitch: clamp(keys.pitch || 0, -1, 1), roll: clamp(keys.roll || 0, -1, 1), yaw: clamp(keys.yaw || 0, -1, 1),
      throttle: clamp(keys.throttle || 0, -1, 1), brake: !!keys.brake, airbrake: !!keys.airbrake,
    };
    const state = this.state;
    const active = !!(aim && aim.active && aim.direction);
    state.active = active;
    if (this.mode === 'manual') {
      state.regime = 'manual'; state.bankDesired = 0; state.stallGuard = 0;
      state.alphaLimited = false; state.gLimited = false;
      this.stallLatched = false;
      return { pitch: k.pitch, roll: k.roll, yaw: k.yaw, throttle: k.throttle, brake: k.brake, airbrake: k.airbrake };
    }

    const { forward, up, right } = flight.basis();
    const V = Math.max(flight.velocity.length(), 5);
    const alpha = flight.alpha;
    const frame = pathFrame(flight);

    // The target: the cursor ray, or with hands off the horizontal projection of the path.
    let t;
    if (active) t = V3(aim.direction.x, aim.direction.y, aim.direction.z).normalize();
    else {
      t = V3(flight.velocity.x, 0, flight.velocity.z);
      if (t.length() < 1) t = V3(forward.x, 0, forward.z);
      if (t.lengthSq() < 1e-6) t = frame.vhat.clone();
      t.normalize();
    }
    if (!flight.onGround && aim?.direction?.lean === undefined) this.settle(flight, t, V, frame.vhat);
    const tx = t.dot(frame.x), ty = t.dot(frame.y), tz = t.dot(frame.z);
    // Azimuth is measured horizontally, between where the aircraft is going and where the cursor
    // points, and elevation as the difference of the two path angles. Taking both inside the
    // tilted path frame instead divides the azimuth by the cosine of the descent angle, so a
    // steepening dive inflates a small sideways error, the bank follows it, the aircraft descends
    // faster and the loop closes on itself: a spiral out of an 8 degree cursor offset.
    let ex = Math.atan2(tx, -tz);
    const ey = Math.atan2(ty, -tz);
    const pathH = Math.hypot(frame.vhat.x, frame.vhat.z), aimH = Math.hypot(t.x, t.z);
    if (pathH > 0.15 && aimH > 0.15) {
      // Both directions have a usable heading, so use the honest horizontal angle between them.
      const d = Math.atan2(t.x, -t.z) - Math.atan2(frame.vhat.x, -frame.vhat.z);
      ex = Math.atan2(Math.sin(d), Math.cos(d));
    }
    const theta = Math.acos(clamp(frame.vhat.dot(t), -1, 1));
    const bx = t.dot(right), by = t.dot(up);
    const phi = Math.atan2(-right.y, up.y);
    const spec = flight.spec, shift = flight.alphaShift;
    const { pull, push } = qMax(V, spec);

    // Stall guard (3.3): strength from indicated airspeed, latch with hysteresis, off on the ground.
    const vs = flight.stallSpeed, ias = flight.ias;
    let guard = 1 - clamp((ias - vs) / (0.10 * vs), 0, 1);
    // In the flare the aircraft is meant to decelerate through its stall speed onto the runway,
    // so the airspeed guard stands down close to the ground with the gear down. The alpha cap
    // further below still prevents a real stall. Without this the guard reads the deliberate
    // deceleration as a stall and pushes the nose into the runway from the flare height.
    const ground = groundHeight(flight.position.x, flight.position.z), agl = flight.position.y - ground;
    const flaring = flight.gearPosition > 0.5 && agl < 25;
    if (flight.onGround || flaring) { guard = 0; this.stallLatched = false; }
    else {
      if (guard > 0.7 || alpha > 0.32 + shift) this.stallLatched = true;
      if (this.stallLatched && ias > 1.06 * vs && alpha < 0.26 + shift) this.stallLatched = false;
    }
    const latched = this.stallLatched;

    // Small-angle law: bank to turn, pitch to the elevation error, hold the path in the turn.
    // The bank ceiling is set by the lift available at the instructor's own alpha cap (0.30 on the Typhoon), not
    // at CLmax, because the instructor will never pull past that cap to hold the turn.
    const cap = 0.30 + shift, aero = spec.aero;
    const nAvail = (aero.cl0 + aero.flapLift * flight.gearPosition + aero.clAlpha * cap) * flight.qbar * aero.area / (flight.mass * G0);
    const phiMax = Math.max(0.35, 0.9 * Math.acos(clamp(1 / Math.max(nAvail, 1e-6), 0, 1)));
    let phiDes = theta < 0.02 || latched ? 0 : clamp(6 * ex, -phiMax, phiMax);
    const pSmall = 4 * (phiDes - phi);
    const authority = smoothstep(ias / vs, 1.15, 2.0);
    const pitchGain = 1.2 + .8 * authority + (flight.gearPosition < .1 ? (1.2 + .6 * authority) * smoothstep(Math.abs(ey), .08, .3) : 0);
    const qSmall = pitchGain * ey * Math.cos(phi) + Math.min(0.4, (G0 / V) * Math.tan(phi) * Math.sin(phi));
    // Large-angle law: roll the target above the nose, then pull.
    const dphi = Math.atan2(bx, by);
    const pLarge = 5 * dphi;
    const qLarge = 1.8 * theta * Math.max(0, Math.cos(dphi)) * clamp((cap - alpha) / 0.06, 0, 1);
    // Roll answers azimuth, pitch answers elevation, so the blend is on the sideways error alone.
    // Blending on the total angle instead couples them: an aircraft descending with the cursor on
    // the horizon sees a large total angle, hands the demand to the rolling law, banks past 80
    // degrees and descends faster, which tightens the same loop. That is the aircraft falling out
    // of the sky from an 8 degree cursor offset.
    // Small corrections retain the height-holding law. A deliberate large upward request can
    // command a hard pull too; unrestricted mouse aim now reaches the full sphere.
    let w = smoothstep(Math.abs(ex), 0.5, 0.9);
    if (ey > 0) w = Math.max(w, smoothstep(ey, .65, 1.15));
    const pushCone = ey < 0 && Math.abs(ex) < 0.3;
    if (ey < 0) w *= smoothstep(Math.abs(ex), 0.25, 0.4); // push, never roll inverted
    // Bank ceiling on the rolling law only. It rolls to put the target above the nose whatever the
    // speed, which at 60 m/s asks for 90 degrees of bank the wing cannot hold. The bank-to-turn law
    // is left alone: its demand is already bounded by phiDes and it is the term that rolls back
    // out, so fading the sum would leave the aircraft stuck at whatever bank it overshot to.
    const overBank = Math.abs(phi) - phiMax;
    let pLargeLimited = pLarge;
    if (overBank > 0 && Math.sign(pLarge) === Math.sign(phi)) pLargeLimited *= Math.max(0, 1 - overBank / 0.35);
    let pDem = clamp((1 - w) * pSmall + w * pLargeLimited, -3.5, 3.5);
    let qDem = (1 - w) * qSmall + w * qLarge;

    // Deliberate banked aiming uses body axes, including an inverted positive-g pull.
    // Keep the gentle upright and low-speed recovery laws for small corrections.
    const bodyAim = active && !latched ? authority * smoothstep(Math.abs(phi), 1.35, 1.55)
      * smoothstep(theta, .04, .16) : 0;
    const ahead = t.dot(forward);
    const bodyPitch = Math.atan2(by, Math.max(.01, ahead));
    const rollToAim = Math.atan2(bx * (by < 0 ? -1 : 1), Math.max(.04, Math.abs(by)));
    pDem = THREE.MathUtils.lerp(pDem, clamp(3.5 * rollToAim, -3.5, 3.5), bodyAim);
    qDem = THREE.MathUtils.lerp(qDem, 3.8 * bodyPitch, bodyAim);
    let aimYaw = bodyAim * clamp(2.4 * Math.atan2(bx, Math.max(.1, ahead)), -.6, .6);

    // `lean` marks an aim that goes round with the aircraft, as a held phone's does.
    const hand = active && aim.direction.lean !== undefined ? aim.direction : null;
    if (flight.onGround) this.over = this.approach = this.lining = this.descent = this.righting = this.stalling = this.tuck = 0;
    if (hand) {
      this.followHand(dt, flight, hand, up, right, frame.vhat, V, nAvail, pull, ias / vs, flight.position.y - Math.max(ground, JERSEY.seaLevel));
      pDem = this.ask.p; qDem = this.ask.q; phiDes = this.ask.bank; aimYaw = 0;
    } else {
      this.approach = this.lining = this.descent = 0;
      this.rightMouse(dt, active && !latched, t, frame.vhat, up, V, phi, phiDes, ex, by, qSmall);
      pDem = lerp(pDem, this.ask.p, this.righting); qDem = lerp(qDem, this.ask.q, this.righting); aimYaw *= 1 - this.righting;
    }

    // Keyboard on top, before the guard and the caps so they still win.
    const keyRoll = Math.abs(k.roll) > 0.05;
    // Direct pitch takes precedence over a saved mouse target, avoiding opposed demands.
    if (Math.abs(k.pitch) > .05) qDem = k.pitch * (k.pitch > 0 ? pull : push);
    if (qDem > 0) qDem *= 1 - guard;
    // On its back a held phone is not pushed away from the ground's side: the nose falls by itself.
    if (hand) qDem = lerp(qDem, Math.min(qDem, -0.15 * clamp(3 * up.y, 0, 1)), this.stalling);
    else if (latched) qDem = Math.min(qDem, -0.15);
    // `pullArrest` keeps the pull to a rate the elevators can stop before the cap, with that share of their power.
    // Slow, they cannot stop what the slope alone allows: the nose goes past the cap, is thrown back, and it repeats.
    // From twice the stalling speed they can, and the slope is the whole law.
    // A held phone is kept a little further off, out of the stall warning's reach: its owner has only the warning to go by.
    let alphaCap = 12 * (cap - (hand ? .025 * (1 - flight.gearPosition) : 0) - alpha);
    const slow = 1 - smoothstep(ias / vs, 1.7, 2);
    if (aero.pullArrest && slow > 0 && alpha < cap) {
      const arrest = Math.sqrt(2 * aero.pullArrest * pitchPower(flight) * (cap - alpha));
      alphaCap += Math.min(0, arrest - alphaCap) * slow;
    }
    const gCap = pull, negCap = -push;
    state.alphaLimited = qDem > alphaCap;
    state.gLimited = qDem > gCap;
    qDem = Math.max(Math.min(qDem, alphaCap, gCap), negCap);

    const flightCmd = {
      pitch: clamp(qDem >= 0 ? qDem / pull : qDem / push, -1, 1),
      roll: keyRoll ? k.roll : clamp(pDem / pMax(V, flight.bombs, flight.gearPosition, spec), -1, 1),
      yaw: Math.abs(k.yaw) > .05 ? k.yaw : aimYaw,
    };

    // Ground law (3.4): keys own the roll, the nose wheel tracks the aim ahead, rotation is a
    // rate-limited action at Vr, and after touchdown the nose is lowered at the same rate.
    const Vr = 1.12 * vs;
    let groundPitch = 0;
    // After a landing an aim left above the horizon keeps it down, unless there is the power on to go again.
    const cursorUp = active && ey > 0.02 && (!flight.landed || flight.throttle > .6 * spec.throttleMax);
    if (ias >= Vr && (cursorUp || k.pitch > 0)) {
      groundPitch = Math.min(clamp(Math.max(8 * ey, 0.7 * k.pitch), 0, 0.7), 0.12 / pull);
    } else if (flight.legs[1].contact && !flight.legs[0].contact && k.pitch <= 0) {
      if (spec.gear.tailwheel) {
        // Mains down, tail up: hold it nearly level while the wing could still fly, so the aircraft
        // does not bounce back into the air as the tail drops, then let the tail down gently.
        const attitude = Math.asin(clamp(forward.y, -1, 1));
        const rate = clamp(2 * ((ias > 0.9 * vs ? lerp(.03, -.03, smoothstep(ias / vs, 1.15, 1.4)) : restPose(spec).pitch) - attitude), -0.12, 0.12);
        groundPitch = rate >= 0 ? rate / pull : rate / push;
      } else groundPitch = -0.12 / push;
    }
    const groundCmd = {
      pitch: groundPitch,
      roll: k.roll,
      yaw: clamp((tz < 0 ? clamp(3 * ex, -1, 1) : 0) + k.yaw, -1, 1),
    };

    let cmd;
    if (flight.onGround) cmd = groundCmd;
    else {
      const b = clamp(flight.airborneTime / 1, 0, 1);
      cmd = {
        pitch: groundCmd.pitch + (flightCmd.pitch - groundCmd.pitch) * b,
        roll: groundCmd.roll + (flightCmd.roll - groundCmd.roll) * b,
        yaw: groundCmd.yaw + (flightCmd.yaw - groundCmd.yaw) * b,
      };
    }
    cmd.throttle = k.throttle; cmd.brake = k.brake; this.slow(flight, V); cmd.brake ||= this.ask.brake; cmd.airbrake = k.airbrake || this.ask.slow || (!!hand && this.ask.airbrake); cmd.power = hand ? this.ask.power : 0;

    state.regime = flight.onGround ? 'ground' : latched ? 'stall' : !active ? 'level'
      : w > 0.5 ? 'large' : pushCone ? 'push' : 'small';
    state.bankDesired = phiDes;
    state.stallGuard = latched ? 1 : guard;
    return cmd;
  }
}
