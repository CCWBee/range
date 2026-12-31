// RANGE flight model: a rigid-body Eurofighter Typhoon with aerodynamic moments, a rate-command
// fly-by-wire loop scheduled on dynamic pressure, three wheel contacts on spring-dampers, and the
// shared world numbers (pavement rectangles, terrain, noise, speed of sound).
// Conventions: world +Y up, runway along -Z,
// heading 000 is -Z; body +X right wing, +Y up, -Z nose. Aero signs: p roll right wing down,
// q pitch nose up, r yaw nose right; q = omega.x, r = -omega.y, p = -omega.z.
import * as THREE from './vendor/three.module.js';
import { JERSEY } from './src/jersey.js';
import { AIRPORT } from './src/airport.js';
import { shoreHeight } from './src/shore.js';
import { SPECS, specOf, massWith } from './src/airframes.js';

const clamp = THREE.MathUtils.clamp;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const WORLD_UP = V3(0, 1, 0);

// Reused per-step scratch. Flight.step runs at 120 Hz and is never re-entrant (JS is single
// threaded and step never calls step), so these module temporaries are safe to share across the
// one call in flight and remove the largest source of steady GC churn. Each is fully written before
// it is read within a step; none is retained across steps. basis() is deliberately NOT scratched:
// it returns fresh vectors the camera and HUD hold and read after the step.
const _force = V3(), _torque = V3(), _omegaW = V3(), _vb = V3(), _velDir = V3(), _liftDir = V3(),
  _gyro = V3(), _predicted = V3(), _arm = V3();
const _invAtt = new THREE.Quaternion();

export const G0 = 9.81;
export const RHO0 = 1.225;
const ELEVATOR_STOP = 0.44; // radians, either way
// The Typhoon's mass with all four bombs, from the airframe table.
export const MASS_FULL = massWith(SPECS.typhoon, SPECS.typhoon.bombs);

function smoothstep(x, a, b) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------------------------------------
// Shared world numbers (spec 1.1). Physics, renderer and Blender all read these.
// ---------------------------------------------------------------------------------------------

const rect = (name, x0, z0, x1, z1) => ({ name, x0, z0, x1, z1 });
// The range's six hardstand centres: the pavement rectangles below and the scattered containers
// and hesco blocks in src/world.js both read this one list.
export const RANGE_PADS = [[-950, -3900], [-1090, -4050], [-800, -4170], [-1040, -4300], [-1220, -4190], [-860, -4430]];
export const PAVEMENT = RANGE_PADS
  .map(([x, z], i) => rect(`range hardstand ${i + 1}`, x - 17.5, z - 22.5, x + 17.5, z + 22.5));

// Every pavement as plain numbers, worked out at the first question: its box and its rings, the outline before the holes, each a row of
// edges, and beside them each edge's own box. The simulation asks many times in a step, so nothing here makes an object.
let paved = null, pavedBox = null;
function pave() {
  pavedBox = [Infinity, Infinity, -Infinity, -Infinity];
  // One box round them all, 120 m wider: terrainHeight only uses a distance under 120 m, so a point outside it skips every
  // test (most of the island, and most of a terrain query's cost).
  const grow = (x0, z0, x1, z1) => { pavedBox[0] = Math.min(pavedBox[0], x0 - 120); pavedBox[1] = Math.min(pavedBox[1], z0 - 120); pavedBox[2] = Math.max(pavedBox[2], x1 + 120); pavedBox[3] = Math.max(pavedBox[3], z1 + 120); };
  paved = AIRPORT.pavement.map((p) => {
    // Its box from its own corners, as one of them stands a little outside the box it came with.
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of p.points) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    grow(x0, z0, x1, z1);
    const rings = [p.points, ...p.holes].map((ring) => {
      const edges = new Float64Array(ring.length * 4), boxes = new Float64Array(ring.length * 4);
      ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; edges.set([a[0], a[1], b[0], b[1]], i * 4); boxes.set([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])], i * 4); });
      return { edges, boxes };
    });
    return { x0, z0, x1, z1, given: p.bounds, rings };
  });
  for (const r of PAVEMENT) grow(r.x0, r.z0, r.x1, r.z1);
}

function insideRing(x, z, edges) {
  let inside = false;
  for (let i = 0; i < edges.length; i += 4) {
    const bz = edges[i + 1], az = edges[i + 3];
    if ((az > z) !== (bz > z)) { const bx = edges[i], ax = edges[i + 2]; if (x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside; }
  }
  return inside;
}
function insideAirport(x, z, p) {
  if (!insideRing(x, z, p.rings[0].edges)) return false;
  for (let i = 1; i < p.rings.length; i++) if (insideRing(x, z, p.rings[i].edges)) return false;
  return true;
}

export function onPavement(x, z) {
  if (!paved) pave();
  for (let i = 0; i < PAVEMENT.length; i++) { const r = PAVEMENT[i]; if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return true; }
  for (let i = 0; i < paved.length; i++) { const p = paved[i], b = p.given; if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && insideAirport(x, z, p)) return true; }
  return false;
}

// Metres from (x, z) to the nearest pavement edge, 0 when on the pavement. Exact under 120 m; further off it is only some
// number that is not under 120, which is all terrainHeight asks.
function pavementDistance(x, z) {
  if (!paved) pave();
  if (x < pavedBox[0] || z < pavedBox[1] || x > pavedBox[2] || z > pavedBox[3]) return Infinity;
  // An edge is measured in full only where its square could still be the least, with a little over for rounding.
  let best = Infinity, near = 14400.001;
  for (let k = 0; k < paved.length; k++) {
    const p = paved[k], px = x < p.x0 ? p.x0 - x : x > p.x1 ? x - p.x1 : 0, pz = z < p.z0 ? p.z0 - z : z > p.z1 ? z - p.z1 : 0;
    if (px * px + pz * pz > 14400.001) continue;
    if (insideAirport(x, z, p)) return 0;
    for (let n = 0; n < p.rings.length; n++) {
      const { edges, boxes } = p.rings[n];
      for (let i = 0; i < edges.length; i += 4) {
        const ex = x < boxes[i] ? boxes[i] - x : x > boxes[i + 2] ? x - boxes[i + 2] : 0, ez = z < boxes[i + 1] ? boxes[i + 1] - z : z > boxes[i + 3] ? z - boxes[i + 3] : 0;
        if (ex * ex + ez * ez > near) continue;
        const ax = edges[i], az = edges[i + 1], dx = edges[i + 2] - ax, dz = edges[i + 3] - az;
        const t = clamp(((x - ax) * dx + (z - az) * dz) / Math.max(1e-9, dx * dx + dz * dz), 0, 1);
        const gx = x - ax - dx * t, gz = z - az - dz * t; if (gx * gx + gz * gz > near) continue;
        const d = Math.hypot(gx, gz); if (d < best) { best = d; near = Math.min(near, d * d * (1 + 1e-9) + 1e-6); }
      }
    }
  }
  for (let i = 0; i < PAVEMENT.length; i++) {
    const r = PAVEMENT[i], dx = Math.max(r.x0 - x, 0, x - r.x1), dz = Math.max(r.z0 - z, 0, z - r.z1);
    if (dx * dx + dz * dz > near) continue;
    const d = Math.hypot(dx, dz);
    if (d < best) best = d;
    if (best === 0) return 0;
  }
  return best;
}

export function naturalHeight(x,z) {
  const u=(x-JERSEY.originX)/JERSEY.spacing,v=(z-JERSEY.originZ)/JERSEY.spacing;
  if(u<0||v<0||u>=JERSEY.nx-1||v>=JERSEY.nz-1)return JERSEY.seaLevel-12;
  const i=Math.floor(u),j=Math.floor(v),a=j*JERSEY.nx+i,fx=u-i,fz=v-j,h=JERSEY.heights;
  return (h[a]*(1-fx)+h[a+1]*fx)*(1-fz)+(h[a+JERSEY.nx]*(1-fx)+h[a+JERSEY.nx+1]*fx)*fz;
}

// Ground height in metres: 0 on pavement, blended over 60 m outside it to the terrain formula.
export function terrainHeight(x, z) {
  const dist = pavementDistance(x, z);
  if (dist === 0) return 0;
  const airfieldDistance = Math.hypot(Math.max(-35-x,0,x-450),Math.max(-1880-z,0,z+350));
  const h = -0.34 + (shoreHeight(x,z,naturalHeight(x,z),JERSEY.seaLevel)+0.34)*smoothstep(airfieldDistance,0,140);
  return dist >= 120 ? h : h * smoothstep(dist, 0, 120);
}

export function speedOfSound(h) {
  return 340 * Math.sqrt(Math.max(0.75, 1 - h / 44300));
}

// Pitch rate limits (rad/s): on the Typhoon a pull of 8 g0/V is about n = 9 in level flight.
export function qMax(V, spec = SPECS.typhoon) {
  const v = Math.max(V, 5), { pull, push } = spec.limits;
  return { pull: Math.min(pull.g * G0 / v, pull.rate), push: Math.min(push.g * G0 / v, push.rate) };
}

// The pitch acceleration (rad/s2) of the elevators hard over at the present airspeed and weight.
export function pitchPower(flight) {
  const { aero: a, inertia } = flight.spec;
  return flight.qbar * a.area * a.chord * Math.abs(a.pitchElevator) * ELEVATOR_STOP
    / (inertia.pitch * flight.mass / massWith(flight.spec, flight.spec.bombs));
}

// Roll rate limit (rad/s), reduced by stores and by the gear.
export function pMax(V, bombs, gearPosition, spec = SPECS.typhoon) {
  const { rate, speed, stores, gear } = spec.limits.roll;
  return rate * clamp(V / speed, 0.35, 1) * (1 - stores * bombs / spec.bombs) * (1 - gear * gearPosition);
}

// The greatest lift coefficient, with whatever the flaps add while the gear is down.
export function maxLift(spec, gearPosition) {
  return spec.aero.clMax + spec.aero.flapLift * gearPosition;
}

// How the aircraft stands with its brakes on: the height of its centre of mass above the ground and
// its pitch, from the springs of the third wheel and the main pair sharing the weight. An entry may
// give the two numbers instead of having them solved.
const rests = new Map();
export function restPose(spec) {
  if (spec.gear.rest) return spec.gear.rest;
  if (rests.has(spec)) return rests.get(spec);
  const [third, main] = spec.gear.legs, weight = massWith(spec, spec.bombs) * G0;
  let pitch = 0, height = -main.y;
  for (let i = 0; i < 40; i++) {
    const c = Math.cos(pitch), s = Math.sin(pitch);
    // Distances ahead of the centre of mass along the ground, for a body pitched nose up.
    const ahead = (leg) => -leg.z * c - leg.y * s;
    const share = ahead(main) / (ahead(main) - ahead(third)); // on the third wheel
    const down = (leg, load) => load / leg.k; // spring compression
    const thirdUp = down(third, weight * share), mainUp = down(main, weight * (1 - share) / 2);
    // Both contacts sit their own compression below the ground: height + y cos - z sin = -compression.
    height = -mainUp - main.y * c + main.z * s;
    pitch = Math.asin(clamp((-thirdUp + mainUp - (third.y - main.y) * c) / (main.z - third.z), -0.5, 0.5));
  }
  const pose = { height, pitch };
  rests.set(spec, pose);
  return pose;
}

// ---------------------------------------------------------------------------------------------
// Airframe
// ---------------------------------------------------------------------------------------------

// Wheel contact points, springs and the points that crash are in the airframe table (`gear` and
// `tips`): the third wheel first (the Typhoon's nose wheel, the Wyvern's tail wheel, which steers),
// then the left and right mains (spec 2.6).
// The Typhoon's main wheel track is 3.87 m, the real aircraft's. A narrower track tips the aircraft over on tyre
// side force alone: the roll moment acts 1.87 m above the contact, so a half-track of 1.15 m
// tipped at 0.61 g lateral, below what the tyres saturate at, and full rudder on the taxiway
// rolled it past the attitude limit. At 1.935 m it tips at 1.03 g, above tyre saturation.
// With the gear retracted a leg's point sits on the fuselage underside (`belly`), and the aircraft slides on the three of them. Until
// the legs are nearly locked they carry nothing: the ground pushes them back in.
const TRAVEL = 0.35, LOCKED = 0.9;
// The hardest closing speed, in m/s into the ground's own slope, that a touch may have before it loses the aircraft: on the wheels, on the
// belly, and at a wingtip, the nose or the tail, which give way. Leaning further than `over` (the cosine) on anything but its wheels it goes over.
const STRIKE = { wheels: 12, belly: 9, tip: 13, over: 0.3 };
// The skin against the ground: how quickly it springs (rad/s), its damping, and its rub on tarmac and on grass. A tyre rolls hard on grass.
const SKIN = { stiff: 14, damping: 0.35, paved: 0.42, grass: 0.55 }, TYRE = { paved: 0.02, grass: 0.16 };
// Grass is uneven: this much either way, in metres, over a few metres of ground.
const UNEVEN = 0.05;
const uneven = (x, z) => UNEVEN * (0.6 * Math.sin(0.83 * x + 0.31 * z) + 0.4 * Math.sin(1.27 * z - 0.45 * x));

function groundAt(x, z) {
  return onPavement(x, z) ? 0 : terrainHeight(x, z);
}
// The highest ground anywhere, with two metres of margin: groundAt is 0 on pavement, and
// terrainHeight is a blend of height-grid samples that the shore raises to at most sea level plus
// 4.6 m, so neither exceeds this. Anything above it can skip a terrain query exactly.
let highest = Math.max(0, JERSEY.seaLevel + 5);
for (const h of JERSEY.heights) if (h > highest) highest = h;
export const MAX_GROUND = highest + 2;
// The ground the aircraft actually stands on, pavement or terrain. The instructor reads it to
// know how high the aircraft is above the runway.
export { groundAt as groundHeight };

// How hard a point of the airframe meets the ground: as the whole aircraft closes on it, or a good part of the point's own speed when it is
// the aircraft tipping over that swings it down.
const hardness = (velocity, n, closing) => Math.max(-velocity.dot(n), 0.6 * closing);

// Which way the ground faces at a point off the pavement.
const _slope = V3();
function facing(x, z, out = _slope) {
  return out.set(groundAt(x - 1.5, z) - groundAt(x + 1.5, z), 3, groundAt(x, z - 1.5) - groundAt(x, z + 1.5)).normalize();
}

export class Flight {
  // The airframe's numbers (src/airframes.js). A name the table does not know flies as the Typhoon.
  get spec() { return specOf(this.airframe); }

  // How far this airframe's stalling angle is from the Typhoon's 0.32 rad. The guards, caps and cues
  // that were set round 0.32 all move by it.
  get alphaShift() { return this.spec.aero.alphaStall - SPECS.typhoon.aero.alphaStall; }

  constructor() { this.airframe = 'typhoon'; this.reset(); }

  reset() {
    const spec = this.spec, rest = restPose(spec);
    this.position = V3(AIRPORT.spawn[0], rest.height, AIRPORT.spawn[1]);
    this.velocity = V3();
    this.attitude = new THREE.Quaternion();
    if (rest.pitch) this.attitude.setFromAxisAngle(V3(1, 0, 0), rest.pitch);
    this.omega = V3();
    this.throttle = 0; this.spool = 0; this.reheat = 0;
    this.gear = true; this.gearPosition = 1;
    this.brake = false; this.airbrake = false;
    this.grounded = true; this.onGround = true; this.crashed = false; this.crashReason = '';
    this.landed = false; this.stopped = true;
    this.alpha = 0; this.beta = 0; this.load = 1; this.mach = 0; this.ias = 0;
    this.verticalSpeed = 0; this.buffet = 0; this.condensation = 0; this.stall = false;
    this.qbar = 0; this.rho = RHO0;
    this.bombs = spec.bombs; this.rounds = spec.rounds; this.airborneTime = 0; this.elapsed = 0;
    this.mass = massWith(spec, spec.bombs); this.impact = 0;
    this.stallSpeed = this.stallAt(this.mass, 1);
    this.surfaces = { canardL: -0.35, canardR: -0.35, elevonL: 0, elevonR: 0, rudder: 0, airbrake: 0, nozzle: 0, steering: 0 };
    this.legs = spec.gear.legs.map((leg) => ({
      contact: true, compression: leg.share * this.mass * G0 / leg.k / TRAVEL,
      load: leg.share * this.mass * G0, spin: 0,
    }));
    // Where the skin meets the ground: the belly under each leg, then the points in `tips`. What draws and sounds a scrape reads these.
    this.scrapes = [...spec.gear.legs, ...spec.tips].map(() => ({ contact: false, load: 0, paved: true, at: V3() }));
    // Whether the wheels stand as the hand asked, and the last move the game made of them.
    this.gearByHand = false; this.gearMoved = null;
    // How far it is taken to be passing by and not landing, 0 to 1, how it has climbed of late, and when both were last looked at (`autoGear`).
    this.by = 0; this.trend = 0; this.byAt = 0;
    // Control surface state and loop memory.
    this.elevon = 0; this.aileron = 0; this.rudderAngle = 0;
    this._pitchIntegral = 0;
    this._groundedTime = 0.2; // parked: already grounded
    this._droop = 1;
    this._airbrakePos = 0;
  }

  // The 1 g stalling speed (indicated, m/s) at a mass and gear position.
  stallAt(mass, gearPosition) {
    return Math.sqrt(2 * mass * G0 / (RHO0 * this.spec.aero.area * maxLift(this.spec, gearPosition)));
  }

  // The climb, as a slope, that the lever where it stands could keep up at an approach's speed, or at another with the wheels up: below
  // nothing, the aircraft must come down or slow.
  slopeToSpare(at = 0) {
    const spec = this.spec, a = spec.aero, speed = at || 1.3 * this.stallSpeed, lift = at ? 2 * this.mass * G0 / (RHO0 * a.area * at * at) : maxLift(spec, this.gearPosition) / (1.3 * 1.3);
    const drag = spec.cd0 + a.cdGear * (at ? 0 : this.gearPosition) + a.cdBomb * this.bombs + a.induced * lift * lift;
    return spec.thrust(this.throttle, 0, speed, speed / 340, 1) / (this.mass * G0) - drag / lift;
  }

  basis() {
    return {
      forward: V3(0, 0, -1).applyQuaternion(this.attitude),
      up: V3(0, 1, 0).applyQuaternion(this.attitude),
      right: V3(1, 0, 0).applyQuaternion(this.attitude),
    };
  }

  setThrottle(value) { this.throttle = clamp(value, 0, this.spec.throttleMax); }

  crash(reason) {
    if (this.crashed) return;
    this.wreckVelocity = this.velocity.clone();
    this.crashed = true; this.crashReason = reason;
    this.velocity.set(0, 0, 0); this.omega.set(0, 0, 0);
  }

  // The mass a push along `n` at the arm `r` has to move, turning the aircraft as well as lifting it.
  massAt(r, n, Ix, Iy, Iz) {
    const t = _arm.copy(r).cross(n).applyQuaternion(_invAtt);
    return 1 / (1 / this.mass + t.x * t.x / Ix + t.y * t.y / Iy + t.z * t.z / Iz);
  }

  // Too hard: into level ground, or into ground that rises in front of it.
  strike(n) { this.crash(n.y < 0.995 && -this.velocity.y < 0.7 * STRIKE.belly ? 'terrain' : 'impact'); }

  // cmd = {pitch, roll, yaw, throttle, brake, airbrake}: pitch positive pull, roll positive right
  // wing down, yaw positive nose right, all -1..1; throttle a rate -1..1 (0.40 per second);
  // brake and airbrake booleans. `power` is the least the engine runs at, whatever the lever says.
  step(dt, cmd = {}) {
    if (this.crashed) return;
    this.elapsed += dt;

    // Engine: throttle integrates from the key, spool lags it, reheat lights after the spool.
    this.setThrottle(this.throttle + (cmd.throttle || 0) * dt * 0.40);
    const asked = Math.max(this.throttle, cmd.power || 0), spoolTau = asked > this.spool ? (this.spool < 0.5 ? 2.4 : 1.6) : 1.0;
    this.spool += (asked - this.spool) * (1 - Math.exp(-dt / spoolTau));
    const reheatTarget = this.spec.reheat && this.spool > 1 ? clamp((this.spool - 1) / 0.12, 0, 1) : 0;
    this.reheat += (reheatTarget - this.reheat) * (1 - Math.exp(-dt / 0.6));

    // Gear and brakes. The gear cannot be commanded with a wheel on the ground: that rule is applied
    // once this step's contacts are known, at the end, not from the flag the last step left.
    this.brake = !!cmd.brake; this.airbrake = !!cmd.airbrake;
    this.gearPosition += clamp((this.gear ? 1 : 0) - this.gearPosition, -dt / 2.6, dt / 2.6);
    this._airbrakePos += ((this.airbrake ? 1 : 0) - this._airbrakePos) * (1 - Math.exp(-dt / 0.5));
    const gp = this.gearPosition;

    const spec = this.spec, a = spec.aero, shift = this.alphaShift;
    this.mass = massWith(spec, this.bombs);
    const mass = this.mass;
    const inertiaScale = mass / massWith(spec, spec.bombs);
    // Inertia in the three.js body frame: pitch about x, yaw about y, roll about z.
    const Ix = spec.inertia.pitch * inertiaScale, Iy = spec.inertia.yaw * inertiaScale, Iz = spec.inertia.roll * inertiaScale;

    // Air data.
    const { forward, up, right } = this.basis();
    const vel = this.velocity;
    const speed = vel.length();
    const vg = Math.max(speed, 5);
    const h = this.position.y;
    const rho = RHO0 * Math.exp(-Math.max(0, h) / 9500);
    const invAttitude = _invAtt.copy(this.attitude).invert();
    const vb = _vb.copy(vel).applyQuaternion(invAttitude); // body: x right, y up, z back
    let alpha = 0, beta = 0;
    if (speed >= 5) {
      alpha = Math.atan2(-vb.y, -vb.z);
      beta = Math.asin(clamp(vb.x / speed, -1, 1));
    }
    const qbar = 0.5 * rho * speed * speed;
    const mach = speed / speedOfSound(h);
    const p = -this.omega.z, q = this.omega.x, r = -this.omega.y;
    const ph = p * a.span / (2 * vg), qh = q * a.chord / (2 * vg), rh = r * a.span / (2 * vg);

    // Fly-by-wire (spec 2.5), gain-scheduled on dynamic pressure.
    const qn = clamp(qbar, 3000, 40000) / 15000;
    const { pull, push } = qMax(speed, spec);
    const pitchIn = clamp(cmd.pitch || 0, -1, 1);
    const rollIn = clamp(cmd.roll || 0, -1, 1);
    const yawIn = clamp(cmd.yaw || 0, -1, 1);
    let qDem = pitchIn >= 0 ? pitchIn * pull : pitchIn * push;
    qDem = Math.min(qDem, 6 * (0.34 + shift - alpha));
    // Fast, the wing pushes the airframe past what it can bear long before it stalls, so the push ends at a load, not an angle.
    const pushed = ((spec.limits.breaks[1] + 2.5) * mass * G0 / Math.max(qbar * a.area, 1) - a.cl0) / a.clAlpha;
    qDem = Math.max(qDem, 6 * (Math.max(-0.14, pushed) - alpha));
    const qErr = qDem - q;
    // The integrator leaks while the third wheel carries load: the loop cannot close with the
    // nose or the tail held, and a wound-up integrator would otherwise hold full nose-up after release.
    if (this.legs[0].contact) this._pitchIntegral *= Math.exp(-dt / 0.3);
    const gain = a.elevatorGain, hold = gain * 4 / 3;
    const elevonRaw = -(gain * qErr + hold * this._pitchIntegral) / qn;
    const windingUp = (elevonRaw <= -ELEVATOR_STOP && qErr > 0) || (elevonRaw >= ELEVATOR_STOP && qErr < 0);
    if (!windingUp) this._pitchIntegral = clamp(this._pitchIntegral + qErr * dt, -0.3, 0.3);
    const elevonTarget = clamp(-(gain * qErr + hold * this._pitchIntegral) / qn, -ELEVATOR_STOP, ELEVATOR_STOP);
    this.elevon += clamp(elevonTarget - this.elevon, -3.5 * dt, 3.5 * dt);
    const aileronTarget = clamp(0.8 * (rollIn * pMax(speed, this.bombs, gp, spec) - p) / qn, -0.35, 0.35);
    this.aileron += clamp(aileronTarget - this.aileron, -5 * dt, 5 * dt);
    // The rudder feet: an airframe with `coordination` answers any yaw rate beyond what its roll and its bank call for,
    // so the nose does not swing from side to side after a hard roll.
    const slack = a.coordination && speed >= 40 ? r - p * Math.tan(clamp(alpha, -0.4, 0.4)) + G0 * right.y / speed : 0;
    this.rudderAngle = clamp(-yawIn * 0.52 * clamp(1 - speed / 600, 0.4, 1) - 1.5 * beta + 0.15 * r + (a.coordination || 0) * slack, -0.52, 0.52);
    // Nose wheel steering authority falls with the square of speed, so that full deflection asks
    // for about a third of a g of lateral acceleration whatever the speed. A gentler schedule lets
    // a taxi turn command 0.9 g, which lifts the inner main wheel and rolls the aircraft over: the
    // roll moment acts 1.87 m above the contact and its restoring arm shrinks as the bank grows.
    // The real aircraft limits steering angle with speed for the same reason.
    const steering = yawIn * spec.gear.steer * clamp(19 / (Math.max(speed, 5.6) ** 2), 0.02, 0.6);
    const de = this.elevon, da = this.aileron, dr = this.rudderAngle;

    // Aerodynamic coefficients (spec 2.4).
    const aa = Math.abs(alpha);
    const sgnAlpha = alpha < 0 ? -1 : 1;
    let CL = aa <= a.alphaStall ? a.cl0 + a.clAlpha * alpha : sgnAlpha * Math.max(0.6, a.clMax - (aa - a.alphaStall) * 1.8);
    CL += a.flapLift * gp;
    CL += a.clElevator * de;
    const wave = smoothstep(mach, 0.88, 1.10);
    const CD0 = spec.cd0 + a.cdGear * gp + 0.07 * this._airbrakePos + a.cdBomb * this.bombs;
    const CD = CD0 * (1 + 2 * wave) + a.induced * CL * CL * (1 + 1.5 * wave) + 0.4 * Math.max(0, aa - (0.28 + shift));
    const CY = a.cyBeta * beta + a.cyRudder * dr;
    const Cl = a.rollBeta * beta + a.rollP * ph + a.rollR * rh + a.rollAileron * da;
    const Cm = a.pitch0 + a.pitchAlpha * alpha + a.pitchQ * qh + a.pitchElevator * de - 0.35 * smoothstep(aa, 0.30 + shift, 0.45 + shift) * sgnAlpha;
    const Cn = a.yawBeta * beta + a.yawR * rh + a.yawP * ph + a.yawRudder * dr + a.yawAileron * da;

    const velDir = speed > 0.1 ? _velDir.copy(vel).divideScalar(speed) : _velDir.copy(forward);
    let liftDir = _liftDir.copy(right).cross(velDir);
    if (liftDir.lengthSq() < 1e-6) liftDir.copy(up); else liftDir.normalize();
    const qS = qbar * a.area;
    const force = _force.set(0, 0, 0); // world, everything but gravity
    force.addScaledVector(liftDir, qS * CL);
    force.addScaledVector(velDir, -qS * CD);
    force.addScaledVector(right, qS * CY);
    const thrustScale = Math.pow(rho / RHO0, 0.75);
    const thrust = spec.thrust(this.spool, this.reheat, speed, mach, thrustScale);
    force.addScaledVector(forward, thrust);
    const airframeLoad = force.dot(up) / (mass * G0);
    // Body torque: x = pitching moment M, y = -N (yaw), z = -L (roll).
    const torque = _torque.set(qS * a.chord * Cm, -qS * a.span * Cn, -qS * a.span * Cl);

    // Wheels (spec 2.6). Springs first, then friction against the velocity predicted after the
    // other forces so a parked aircraft holds still against idle thrust instead of creeping.
    const omegaWorld = _omegaW.copy(this.omega).applyQuaternion(this.attitude);
    const groundSpeed = Math.hypot(vel.x, vel.z);
    const contacts = [], rubs = [], airborne = !this.onGround, locked = gp >= LOCKED;
    let touchdown = false;
    for (let i = 0; i < 3; i++) {
      const leg = this.legs[i], mount = spec.gear.legs[i], scrape = this.scrapes[i];
      const rw = V3(mount.x, locked ? mount.belly + (mount.y - mount.belly) * gp : mount.belly, mount.z).applyQuaternion(this.attitude);
      const pw = rw.clone().add(this.position);
      const pavement = onPavement(pw.x, pw.z);
      const ground = pavement ? 0 : terrainHeight(pw.x, pw.z);
      // Offshore the height grid is the sea bed, which is far below the surface: a wheel in the
      // water is a crash, not a wheel still waiting for the bed.
      if (ground < JERSEY.seaLevel && pw.y < JERSEY.seaLevel) { this.crash('water'); return; }
      // A leg that is not locked goes back in as far as the ground pushes it.
      if (!locked && gp > 0) {
        const hangs = (mount.belly - mount.y) * gp * up.y, clear = pw.y - ground;
        if (hangs > clear) { this.gearPosition = Math.min(this.gearPosition, gp * clamp(clear / Math.max(hangs, 1e-6), 0, 1)); this.gear = false; }
      }
      const pen = ground + (pavement || !locked ? 0 : uneven(pw.x, pw.z)) - pw.y;
      if (pen <= 0) {
        leg.contact = false; leg.compression = 0; leg.load = 0; scrape.contact = false; scrape.load = 0;
        leg.spin *= Math.exp(-dt / 4);
        continue;
      }
      const vPoint = vel.clone().add(omegaWorld.clone().cross(rw));
      const n = pavement ? WORLD_UP : facing(pw.x, pw.z, V3()), closing = pavement ? -vPoint.y : -vPoint.dot(n);
      if (hardness(vel, n, closing) > (locked ? STRIKE.wheels : STRIKE.belly)) { this.impact = closing; this.strike(n); return; }
      if (!leg.contact) {
        touchdown = true;
        if (airborne) this.impact = Math.max(0, -vel.dot(n));
      }
      leg.contact = true; leg.paved = pavement;
      if (!locked) { leg.compression = 0; rubs.push({ scrape, rw, vPoint, n, closing, pen: pen * n.y, pavement, pw, give: 1, leg }); continue; }
      scrape.contact = false; scrape.load = 0;
      const k = mount.k, share = mount.share * mass, deep = pavement ? pen : pen * n.y;
      let fz = k * deep + 2 * 0.7 * Math.sqrt(k * share) * closing;
      // Past its travel the leg is against its stop, which does not throw a landing aircraft back.
      if (deep > TRAVEL) fz += (closing > 0 || !this.landed ? 5 : 1) * k * (deep - TRAVEL);
      fz = Math.max(0, fz);
      leg.compression = clamp(deep / TRAVEL, 0, 1); leg.load = fz;
      if (pavement) force.y += fz; else force.addScaledVector(n, fz);
      torque.add(rw.clone().cross(pavement ? V3(0, fz, 0) : n.clone().multiplyScalar(fz)).applyQuaternion(invAttitude));
      contacts.push({ i, leg, rw, vPoint, fz, pavement, share });
    }
    // The nose, the wingtips and the tail.
    // The nose may be hauled up as far as the wing allows on a take-off run, so the tail is only felt once it is away.
    const running = !this.landed && this.airborneTime < 5;
    if (this.position.y < MAX_GROUND + 12) for (let i = 0; i < spec.tips.length; i++) {
      const [x, y, z, give = 1] = spec.tips[i]; if (running && z > 5) continue;
      const scrape = this.scrapes[3 + i], rw = V3(x, y, z).applyQuaternion(this.attitude), pw = rw.clone().add(this.position);
      const pavement = onPavement(pw.x, pw.z), ground = pavement ? 0 : terrainHeight(pw.x, pw.z);
      // The sea is ground for a wingtip or the nose as it is for the centre of mass.
      if (ground < JERSEY.seaLevel && pw.y < JERSEY.seaLevel) { this.crash('water'); return; }
      const pen = ground - pw.y;
      if (pen <= 0) { scrape.contact = false; scrape.load = 0; continue; }
      const vPoint = vel.clone().add(omegaWorld.clone().cross(rw)), n = pavement ? WORLD_UP : facing(pw.x, pw.z, V3()), closing = -vPoint.dot(n);
      if (give === 1 && hardness(vel, n, closing) > STRIKE.tip) { this.impact = closing; this.strike(n); return; }
      rubs.push({ scrape, rw, vPoint, n, closing, pen: pen * n.y, pavement, pw, give, leg: null });
    }
    if (rubs.length && up.y < STRIKE.over && (speed > 12 || up.y < 0)) { this.crash('attitude'); return; }
    for (const c of rubs) {
      const m = this.massAt(c.rw, c.n, Ix, Iy, Iz) * c.give, fz = Math.max(0, m * SKIN.stiff * (SKIN.stiff * c.pen + 2 * SKIN.damping * c.closing));
      c.fz = fz; c.scrape.contact = true; c.scrape.load = fz; c.scrape.paved = c.pavement; c.scrape.at.copy(c.pw); if (c.leg) c.leg.load = fz;
      force.addScaledVector(c.n, fz);
      torque.add(c.rw.clone().cross(c.n.clone().multiplyScalar(fz)).applyQuaternion(invAttitude));
    }
    if (contacts.length) {
      const predicted = _predicted.copy(force).divideScalar(mass); predicted.y -= G0;
      for (const c of contacts) {
        let dirLong = V3(forward.x, 0, forward.z);
        if (dirLong.lengthSq() < 1e-6) dirLong = V3(0, 0, -1); else dirLong.normalize();
        // A wheel behind the centre of mass turns the other way to swing the nose the same way.
        if (c.i === 0 && steering !== 0) dirLong.applyAxisAngle(WORLD_UP, spec.gear.tailwheel ? steering : -steering);
        const dirLat = dirLong.clone().cross(WORLD_UP); // right of the wheel
        const vLong = c.vPoint.dot(dirLong) + predicted.dot(dirLong) * dt;
        const vLat = c.vPoint.dot(dirLat) + predicted.dot(dirLat) * dt;
        const muLong = (c.pavement ? TYRE.paved : TYRE.grass) + (this.brake && c.i > 0 ? spec.gear.brake : 0);
        const cap = c.share / dt; // force that would null the velocity in one step
        const fLong = -Math.sign(vLong) * Math.min(muLong * c.fz, cap * Math.abs(vLong));
        const slip = Math.atan2(vLat, Math.max(Math.abs(vLong), 2));
        const fLat = -Math.sign(vLat) * Math.min(Math.min(8 * c.fz * Math.abs(slip), 0.7 * c.fz), cap * Math.abs(vLat));
        const f = dirLong.clone().multiplyScalar(fLong).addScaledVector(dirLat, fLat);
        force.add(f);
        torque.add(c.rw.clone().cross(f).applyQuaternion(invAttitude));
        c.leg.spin = c.vPoint.dot(dirLong) / 0.31;
      }
    }
    if (rubs.length) {
      // The skin rubs against whichever way it slides, and no harder than would stop it.
      const predicted = _predicted.copy(force).divideScalar(mass); predicted.y -= G0;
      for (const c of rubs) {
        const slide = c.vPoint.clone().addScaledVector(predicted, dt); slide.addScaledVector(c.n, -slide.dot(c.n));
        const fast = slide.length(); if (fast < 1e-6) continue; slide.divideScalar(fast);
        const f = slide.multiplyScalar(-Math.min((c.pavement ? SKIN.paved : SKIN.grass) * c.fz, this.massAt(c.rw, slide, Ix, Iy, Iz) * fast / dt / rubs.length));
        force.add(f);
        torque.add(c.rw.clone().cross(f).applyQuaternion(invAttitude));
      }
    }
    const anyContact = this.legs.some((leg) => leg.contact);
    const allContact = this.legs.every((leg) => leg.contact);
    if (anyContact) {
      if (touchdown && this.airborneTime > 10) this.landed = true;
      // Stopped with the wheels in, however soon after leaving the ground, it is not going anywhere again.
      if (!locked && speed < 6) this.landed = true;
      this.airborneTime = 0;
    } else this.airborneTime += dt;
    this._groundedTime = allContact ? this._groundedTime + dt : 0;
    this.onGround = anyContact;
    // Weight on the wheels keeps them down, and a slide on the belly keeps them in.
    if (anyContact) this.gear = locked;
    this.grounded = allContact && this._groundedTime >= 0.2;
    this.load = force.dot(up) / (mass * G0);

    // Integrate: semi-implicit Euler, Euler's equations in the body frame.
    force.y -= mass * G0;
    this.velocity.addScaledVector(force, dt / mass);
    this.position.addScaledVector(this.velocity, dt);
    const w = this.omega;
    const gyro = _gyro.set(w.y * Iz * w.z - w.z * Iy * w.y, w.z * Ix * w.x - w.x * Iz * w.z, w.x * Iy * w.y - w.y * Ix * w.x);
    w.x += (torque.x - gyro.x) / Ix * dt;
    w.y += (torque.y - gyro.y) / Iy * dt;
    w.z += (torque.z - gyro.z) / Iz * dt;
    const rate = w.length();
    if (rate > 6) w.multiplyScalar(6 / rate);
    if (rate > 1e-9) {
      const dq = new THREE.Quaternion().setFromAxisAngle(w.clone().divideScalar(rate), Math.min(rate, 6) * dt);
      this.attitude.multiply(dq).normalize();
    }

    // Crashes that do not need a wheel.
    if (airframeLoad > spec.limits.breaks[0] || airframeLoad < spec.limits.breaks[1]) this.crash('airframe');
    else if (this.position.y < MAX_GROUND) {
      const ground = groundAt(this.position.x, this.position.z);
      if (this.position.y < Math.max(ground, JERSEY.seaLevel)) this.crash(ground < JERSEY.seaLevel ? 'water' : 'terrain');
    }

    // Air data and cues for the renderer (spec 2.2 and 2.7).
    this.alpha = alpha; this.beta = beta; this.mach = mach; this.qbar = qbar; this.rho = rho;
    this.ias = speed * Math.sqrt(rho / RHO0);
    this.verticalSpeed = this.velocity.y;
    this.stallSpeed = this.stallAt(mass, gp);
    this.buffet = smoothstep(alpha, 0.24 + shift, 0.34 + shift) * clamp(qbar / 8000, 0, 1);
    this.condensation = smoothstep(alpha, 0.17 + shift, 0.30 + shift) * clamp((speed - 80) / 120, 0, 1);
    this.stall = alpha > 0.34 + shift && !this.onGround;
    this.stopped = this.grounded && speed < 0.5;
    // Canards follow the elevons in flight and droop leading edge down with weight on wheels.
    const droopTarget = this.onGround && groundSpeed < 40 ? 1 : 0;
    this._droop += (droopTarget - this._droop) * (1 - Math.exp(-dt / 0.4));
    const canard = (-0.6 * de) * (1 - this._droop) + (-0.35) * this._droop;
    const s = this.surfaces;
    s.canardL = canard; s.canardR = canard;
    s.elevonL = de + da; s.elevonR = de - da;
    s.rudder = dr;
    s.airbrake = this._airbrakePos;
    s.nozzle = clamp((this.spool - 0.85) / 0.27, 0, 1);
    s.steering = steering;
  }
}

// Ballistic practice bomb with fin-stabilised drag so it noses over. Returns true on impact,
// where the ground is the terrain, or sea level over water.
export function bombStep(bomb, dt) {
  bomb.velocity.y -= G0 * dt;
  bomb.velocity.multiplyScalar(Math.exp(-0.018 * dt));
  bomb.position.addScaledVector(bomb.velocity, dt);
  if (bomb.position.y > MAX_GROUND) return false;
  const { x, z } = bomb.position;
  let ground = terrainHeight(x, z);
  ground = Math.max(ground, JERSEY.seaLevel);
  return bomb.position.y <= ground;
}
