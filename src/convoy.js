// The range's vehicles that drive. Each has a closed way of its own and is, at any moment of its own clock, at one place on it,
// so where it will be in some seconds can be asked and not guessed. A vehicle that is destroyed stops its clock.
import * as THREE from '../vendor/three.module.js';
import { groundHeight } from '../physics.js';

// The target each way belongs to, the speed it drives at on the straight in metres a second, and the corners of the way, metres
// apart: three along the lanes and field edges round the range, one up and down the dry sand of the bay.
export const WAYS = [
  { target: 2, pace: 11, way: [[-942, -4421], [-929, -4439], [-909, -4448], [-887, -4448], [-866, -4444], [-844, -4439], [-824, -4432], [-808, -4417], [-798, -4397], [-791, -4377], [-782, -4357], [-768, -4338], [-752, -4322], [-736, -4308], [-727, -4293], [-730, -4279], [-742, -4269], [-756, -4260], [-766, -4244], [-767, -4220], [-767, -4195], [-777, -4176], [-794, -4164], [-814, -4155], [-834, -4144], [-850, -4130], [-867, -4116], [-885, -4104], [-906, -4098], [-927, -4102], [-942, -4118], [-945, -4140], [-941, -4161], [-936, -4182], [-933, -4204], [-935, -4226], [-938, -4248], [-941, -4269], [-943, -4291], [-946, -4313], [-948, -4335], [-949, -4356], [-949, -4378], [-947, -4400]] },
  { target: 3, pace: 9, way: [[-1152, -4014], [-1169, -4028], [-1176, -4048], [-1173, -4070], [-1166, -4090], [-1159, -4110], [-1156, -4132], [-1151, -4153], [-1136, -4168], [-1115, -4170], [-1097, -4159], [-1083, -4142], [-1068, -4127], [-1049, -4117], [-1028, -4112], [-1010, -4104], [-998, -4088], [-993, -4068], [-994, -4048], [-1000, -4026], [-1010, -4006], [-1027, -3992], [-1048, -3987], [-1069, -3991], [-1089, -3998], [-1110, -4004], [-1131, -4008]] },
  { target: 4, pace: 13.5, way: [[-986, -3956], [-1003, -3959], [-1018, -3959], [-1030, -3948], [-1031, -3930], [-1023, -3911], [-1021, -3893], [-1031, -3876], [-1050, -3859], [-1067, -3843], [-1083, -3830], [-1103, -3820], [-1122, -3809], [-1141, -3797], [-1159, -3784], [-1176, -3771], [-1191, -3754], [-1207, -3738], [-1220, -3722], [-1224, -3700], [-1214, -3681], [-1195, -3671], [-1173, -3670], [-1150, -3670], [-1128, -3670], [-1106, -3667], [-1085, -3662], [-1063, -3658], [-1041, -3656], [-1019, -3658], [-997, -3660], [-975, -3661], [-953, -3658], [-931, -3655], [-909, -3652], [-887, -3648], [-865, -3643], [-843, -3641], [-821, -3640], [-799, -3637], [-783, -3641], [-770, -3653], [-766, -3672], [-760, -3691], [-750, -3710], [-741, -3728], [-732, -3748], [-725, -3770], [-723, -3795], [-722, -3820], [-717, -3842], [-718, -3860], [-727, -3878], [-738, -3895], [-751, -3911], [-764, -3925], [-779, -3932], [-801, -3935], [-822, -3941], [-843, -3950], [-864, -3956], [-886, -3960], [-908, -3961], [-930, -3964], [-951, -3964], [-969, -3957]] },
  { target: 5, pace: 12.5, way: [[1424.6, -3388.4], [1440, -3330], [1474, -3220], [1510, -3110], [1546, -3005], [1573, -2920], [1580, -2894], [1592, -2874], [1612, -2867], [1629, -2879], [1631, -2902], [1621, -2930], [1586, -3005], [1562, -3061], [1544, -3110], [1518, -3172], [1504, -3220], [1475, -3330], [1458.4, -3397.6], [1450.2, -3408.2], [1437, -3410], [1426.3, -3401.7]] },
];

const SPACING = 1, EASED = 5, SLOWEST = 6.1, SIDEWAYS = 1.7, PULL = .9;

// The way laid out as places a metre apart, each with its heading and the moment it is reached. It slows for a bend early
// enough, and takes it at no more than SIDEWAYS metres a second squared.
export class Way {
  constructor({ way, pace }) {
    const curve = new THREE.CatmullRomCurve3(way.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
    curve.arcLengthDivisions = way.length * 60;
    const length = curve.getLength(), n = this.count = Math.round(length / SPACING), gap = length / n; let at = curve.getSpacedPoints(n).slice(0, n);
    // The curve's kinks at its corners are drawn out over some metres on either side.
    for (let pass = 0; pass < 3; pass++) at = at.map((_, i) => { const p = new THREE.Vector3(); for (let k = -EASED; k <= EASED; k++) p.add(at[(i + k + n) % n]); return p.divideScalar(2 * EASED + 1); });
    this.length = length; this.gap = gap; this.x = new Float64Array(n + 1); this.z = new Float64Array(n + 1); this.turn = new Float64Array(n + 1); this.when = new Float64Array(n + 1); this.speed = new Float64Array(n + 1);
    let last = null;
    for (let i = 0; i <= n; i++) {
      const p = at[i % n], a = at[(i + n - 1) % n], b = at[(i + 1) % n]; let turn = Math.atan2(-(b.x - a.x), -(b.z - a.z));
      if (last !== null) turn = last + Math.atan2(Math.sin(turn - last), Math.cos(turn - last));
      this.x[i] = p.x; this.z[i] = p.z; this.turn[i] = last = turn;
    }
    const round = this.turn[n] - this.turn[0], heading = (i) => this.turn[(i + n) % n] + Math.floor(i / n) * round;
    for (let i = 0; i < n; i++) this.speed[i] = Math.min(pace, Math.max(SLOWEST, Math.sqrt(SIDEWAYS / Math.max(1e-6, Math.abs(heading(i + 8) - heading(i - 8)) / (16 * gap)))));
    for (let k = 0; k < 2 * n; k++) { const i = k % n, j = (i + 1) % n; this.speed[j] = Math.min(this.speed[j], Math.sqrt(this.speed[i] ** 2 + 2 * PULL * gap)); }
    for (let k = 2 * n; k > 0; k--) { const i = k % n, j = (i + n - 1) % n; this.speed[j] = Math.min(this.speed[j], Math.sqrt(this.speed[i] ** 2 + 2 * PULL * gap)); }
    this.speed[n] = this.speed[0];
    for (let i = 0; i < n; i++) this.when[i + 1] = this.when[i] + 2 * gap / (this.speed[i] + this.speed[i + 1]);
    this.lap = this.when[n];
  }

  // Where it is at a moment: x, z, its heading about the upright and its speed.
  at(time, out = {}) {
    const t = ((time % this.lap) + this.lap) % this.lap; let lo = 0, hi = this.count;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (this.when[mid] <= t) lo = mid; else hi = mid; }
    // The pull is even between two places, so the speed never steps.
    const since = t - this.when[lo], slow = this.speed[lo], pull = (this.speed[hi] ** 2 - slow ** 2) / 2 / this.gap, k = (slow * since + pull * since * since / 2) / this.gap;
    out.x = this.x[lo] + (this.x[hi] - this.x[lo]) * k; out.z = this.z[lo] + (this.z[hi] - this.z[lo]) * k;
    out.turn = this.turn[lo] + (this.turn[hi] - this.turn[lo]) * k; out.speed = this.speed[lo] + (this.speed[hi] - this.speed[lo]) * k;
    return out;
  }
}

// How a vehicle stands on a ground: its wheels are on it, or as nearly as four points can be. `ground` gives a height at x and z.
// Half the track and the first and the last axle, along its length.
const HALF = 1.6, FRONT = -1.9, BACK = 2.4;
const _turn = new THREE.Quaternion(), _lean = new THREE.Quaternion(), _up = new THREE.Vector3(), UPRIGHT = new THREE.Vector3(0, 1, 0);
export function stand(ground, x, z, turn, position, quaternion) {
  const s = Math.sin(turn), c = Math.cos(turn), h = (side, along) => ground(x + side * c + along * s, z - side * s + along * c);
  const a = h(-HALF, FRONT), b = h(HALF, FRONT), d = h(-HALF, BACK), e = h(HALF, BACK); if (a === null || b === null || d === null || e === null) return false;
  const climb = (a + b - d - e) / 2 / (BACK - FRONT), tilt = (b + e - a - d) / 2 / (2 * HALF), middle = (a + b + d + e) / 4 + climb * (FRONT + BACK) / 2;
  position.set(x, middle, z);
  // The ground's own upright, out of its rise to the right and its rise ahead.
  _up.set(-tilt * c - climb * -s, 1, tilt * s - climb * -c).normalize();
  quaternion.multiplyQuaternions(_lean.setFromUnitVectors(UPRIGHT, _up), _turn.setFromAxisAngle(UPRIGHT, turn));
  return true;
}

export class Convoy {
  constructor(targets) {
    this.movers = WAYS.filter((w) => targets[w.target] && !targets[w.target].ship).map((w) => {
      const target = targets[w.target], way = new Way(w); target.position = target.mesh.position; target.previousPosition = new THREE.Vector3(); target.velocity = new THREE.Vector3();
      const mover = { target, way, time: 0, now: {} }; target.mover = mover; return mover;
    });
    this.reset();
  }

  reset() { for (const m of this.movers) { m.time = 0; this.place(m); m.target.previousPosition.copy(m.target.position); } }

  place(m) {
    const { target, way, now } = m; way.at(m.time, now); target.turn = now.turn;
    stand(groundHeight, now.x, now.z, now.turn, target.position, target.mesh.quaternion);
  }

  step(dt) {
    for (const m of this.movers) {
      const { target } = m; target.previousPosition.copy(target.position);
      if (target.destroyed) { target.velocity.set(0, 0, 0); continue; }
      m.time += dt; this.place(m); target.velocity.copy(target.position).sub(target.previousPosition).divideScalar(dt);
    }
  }
}

// Where a target on the ground will be so many seconds from now, if nothing stops it.
const _then = {};
export function ahead(target, seconds, out) {
  out.copy(target.position); if (!target.mover || target.destroyed || !(seconds > 0)) return out;
  target.mover.way.at(target.mover.time + seconds, _then); return out.set(_then.x, groundHeight(_then.x, _then.z), _then.z);
}
