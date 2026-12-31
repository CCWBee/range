// A scenic flight round the island, on rails: where the eye is at any second of the loop, which way it looks, how wide its lens is and
// what it is looking at. Nothing of the page or the simulation is in here. The way is written down as points to pass, how fast, and what
// to look at from each until the next; everything between them is worked out once, as a table over time that closes on itself, and every
// value in it is smoothed over time, so that no pan, climb, bank or lens ever starts or stops at once.
import * as THREE from '../../vendor/three.module.js';

// What there is to see: [x, y, z] of its middle. tools/test_tour.mjs holds each to the landmark as it is drawn.
export const SIGHTS = {
  'St Ouen’s Bay': [-1500, -72, 640],
  'La Rocco Tower': [611, -76, 1395],
  'La Corbière': [2215, -70, 2560],
  'St Brelade’s Bay': [2150, -66, -560],
  'Portelet Bay': [3677, -80, -1786],
  'Noirmont Point': [4060, -52, -2215],
  'St Aubin’s Fort': [2452, -76, -2918],
  'Elizabeth Castle': [3500, -72, -5075],
  'Fort Regent': [3180, -48, -6335],
  'St Helier': [2720, -62, -6120],
  'Le Hocq': [4907, -76, -8847],
  'Seymour Tower': [6165, -80, -12095],
  'Royal Bay of Grouville': [3900, -78, -10790],
  'Mont Orgueil': [2165, -58, -11868],
  'Archirondel Tower': [955, -78, -11755],
  'St Catherine’s Breakwater': [-40, -80, -12350],
  'Jersey Airport': [342, 6, -1175],
};

// A slow circle about a place, always as far from it and as high: the rows of a way that goes round it. `from` and `sweep` are degrees, 0 south of
// the place, 90 west, 180 north, and a sweep below nought goes from west by south to east. `rate` is how many degrees go by in a second.
const about = (name, radius, y, from, sweep, rate, lens) => {
  const [x, , z] = SIGHTS[name], n = Math.round(Math.abs(sweep) / 12), speed = radius * rate * Math.PI / 180;
  return Array.from({ length: n + 1 }, (_, i) => { const a = (from + sweep * i / n) * Math.PI / 180; return [x + radius * Math.cos(a), y, z + radius * Math.sin(a), speed, name, lens, true]; });
};

// x (south), y (up, the sea at -82.6), z (west), metres a second here, what is looked at from here on (null: the way ahead), the lens in degrees.
// The best of the places are gone about and the others passed.
export const WAY = [
  [-3310, 36, 1400, 96, 'St Ouen’s Bay', 54],
  [-2820, 12, 1980, 96, 'St Ouen’s Bay', 52],
  [-1850, -20, 1530, 108, null, 50],
  [-620, -42, 1370, 120, null, 50],
  [80, -54, 1560, 66, 'La Rocco Tower', 38],
  [500, -58, 1640, 48, 'La Rocco Tower', 33],
  [880, -50, 1740, 90, null, 42],
  [1420, -26, 1960, 90, 'La Corbière', 46],
  [1800, -24, 2170, 60, 'La Corbière', 44],
  ...about('La Corbière', 250, -26, 184, -200, 6.6, 40),
  [2620, -22, 2220, 70, null, 46],
  [2960, -10, 1500, 175, null, 54],
  [3180, -14, 500, 120, 'St Brelade’s Bay', 50],
  [3020, -28, -260, 74, 'St Brelade’s Bay', 48],
  [3260, -26, -840, 90, null, 50],
  [3820, -44, -1290, 66, 'Portelet Bay', 40],
  [4180, -38, -1640, 66, 'Portelet Bay', 42],
  [4440, -36, -2060, 58, 'Noirmont Point', 40],
  [4500, -32, -2560, 76, 'Noirmont Point', 42],
  [4160, -30, -2990, 120, null, 48],
  [3400, -34, -3210, 120, null, 48],
  [2840, -40, -3200, 60, 'St Aubin’s Fort', 44],
  ...about('St Aubin’s Fort', 235, -42, 282, -226, 6.6, 42),
  [2830, -34, -3180, 100, null, 46],
  [2830, -20, -3860, 140, 'Elizabeth Castle', 46],
  [3000, -8, -4440, 100, 'Elizabeth Castle', 46],
  ...about('Elizabeth Castle', 430, 0, 112, -190, 6.2, 41),
  [3360, 10, -5640, 60, null, 48],
  [3080, 20, -5760, 52, 'Fort Regent', 46],
  ...about('Fort Regent', 340, 24, 100, -190, 6.2, 46),
  [2980, 40, -6800, 56, 'St Helier', 50],
  [2980, 48, -7180, 70, 'St Helier', 52],
  [3420, 34, -7560, 140, null, 54],
  [4760, -16, -8160, 125, null, 50],
  [5050, -56, -8620, 60, 'Le Hocq', 36],
  [5060, -62, -8900, 50, 'Le Hocq', 33],
  [5330, -56, -9300, 110, null, 46],
  [5840, -44, -10100, 185, null, 54],
  [6090, -52, -11300, 115, 'Seymour Tower', 38],
  [6010, -60, -11900, 54, 'Seymour Tower', 34],
  [5760, -50, -12300, 80, null, 42],
  [5260, -40, -12240, 130, null, 52],
  [4640, -40, -11760, 120, 'Royal Bay of Grouville', 50],
  [3880, -40, -11360, 130, null, 52],
  [3080, -36, -11230, 110, 'Mont Orgueil', 44],
  [2640, -24, -11440, 60, 'Mont Orgueil', 42],
  ...about('Mont Orgueil', 300, 0, 32, -205, 6.4, 42),
  [1838, -4, -11850, 38, null, 44],
  [1620, -34, -11760, 54, null, 46],
  [1290, -54, -11950, 56, 'Archirondel Tower', 34],
  [1010, -58, -11970, 50, 'Archirondel Tower', 33],
  [830, -54, -11970, 60, null, 38],
  [660, -12, -12030, 58, 'St Catherine’s Breakwater', 48],
  ...about('St Catherine’s Breakwater', 600, 40, 10, -196, 6, 57),
  [-650, 52, -11800, 145, null, 54],
  [-440, 86, -10450, 270, null, 58],
  [240, 96, -8900, 270, 'St Helier', 46],
  [740, 94, -7400, 225, 'St Helier', 44],
  [660, 92, -6100, 250, null, 54],
  [120, 84, -4200, 270, null, 54],
  [-180, 64, -2700, 140, 'Jersey Airport', 48],
  [-170, 46, -1500, 84, 'Jersey Airport', 44],
  [-280, 50, -760, 120, null, 46],
  [-1100, 60, -60, 185, null, 54],
  [-2150, 60, 330, 180, null, 54],
  [-2960, 50, 780, 125, 'St Ouen’s Bay', 54],
];

// Looking round: how far a pixel turns the view, for a mouse and for a finger, as in flight, where the lens is about LENS degrees; how far round and
// up it goes; how long it is left where it was let go; and how long it then takes to come back.
export const LOOK = { mouse: .004, finger: .006, lens: 54, round: 2.9, up: 1.1, rest: 1.2, back: 1.8 };
// Going quickly on along the way: no longer than this in seconds, no faster than this in metres and in degrees a second. Whatever is further goes through the dark.
const QUICK = { longest: 5, speed: 420, turn: 45 };

const STEP = .1, G = 9.81, WRAP = Math.PI * 2, clamp = THREE.MathUtils.clamp;

// Smoothed over time by a bell of `width` seconds, round the loop. `lap` is what a value gains in one lap: whole turns, for a heading.
function soften(list, width, lap = 0) {
  const n = list.length, reach = Math.ceil(width * 3 / STEP), bell = []; let sum = 0;
  for (let k = -reach; k <= reach; k++) { const w = Math.exp(-.5 * (k * STEP / width) ** 2); bell.push(w); sum += w; }
  return Float64Array.from(list, (_, i) => { let v = 0; for (let k = -reach; k <= reach; k++) { const j = i + k, turn = Math.floor(j / n); v += bell[k + reach] * (list[j - turn * n] + turn * lap); } return v / sum; });
}

// A closed curve through every point: Catmull and Rom's, with its knots spaced by the root of the distance, so that it neither loops nor overshoots.
function curve(points) {
  const n = points.length, at = (i) => points[((i % n) + n) % n], gap = (a, b) => Math.max(1e-3, Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])));
  return (i, u) => {
    const p = [at(i - 1), at(i), at(i + 1), at(i + 2)], t = [0]; for (let k = 0; k < 3; k++) t.push(t[k] + gap(p[k], p[k + 1])); const s = t[1] + (t[2] - t[1]) * u;
    return [0, 1, 2].map((c) => {
      const mix = (a, b, ta, tb) => (a * (tb - s) + b * (s - ta)) / (tb - ta), a1 = mix(p[0][c], p[1][c], t[0], t[1]), a2 = mix(p[1][c], p[2][c], t[1], t[2]), a3 = mix(p[2][c], p[3][c], t[2], t[3]);
      const mix2 = (a, b, ta, tb) => (a * (tb - s) + b * (s - ta)) / (tb - ta); return mix2(mix2(a1, a2, t[0], t[2]), mix2(a2, a3, t[1], t[3]), t[1], t[2]);
    });
  };
}

// How far the view is turned from where the tour looks, in radians to the right and up.
export class Look {
  constructor() { this.x = this.y = this.rested = 0; this.held = false; this.from = null; }

  // By so many pixels to the right and down. Through a narrow lens the view turns less, so that it goes by as fast under the hand.
  drag(right, down, finger, lens) { const k = (finger ? LOOK.finger : LOOK.mouse) * lens / LOOK.lens; this.turn(this.x + right * k, this.y - down * k); }
  // A stick asks for a place and not for a movement.
  lean(right, up, dt) { const k = 1 - Math.exp(-dt * 10); this.turn(this.x + (right * LOOK.round - this.x) * k, this.y + (up * LOOK.up - this.y) * k); }
  turn(x, y) { this.x = clamp(x, -LOOK.round, LOOK.round); this.y = clamp(y, -LOOK.up, LOOK.up); this.rested = 0; this.from = null; }
  // Let go of at once, without the wait.
  release() { this.held = false; this.rested = Math.max(this.rested, LOOK.rest); }

  step(dt) {
    if (this.held || (!this.x && !this.y)) { this.rested = 0; return; }
    this.rested += dt; const u = (this.rested - LOOK.rest) / LOOK.back; if (u <= 0) return;
    this.from ||= [this.x, this.y]; const left = 1 - THREE.MathUtils.smootherstep(u, 0, 1);
    this.x = left && this.from[0] * left; this.y = left && this.from[1] * left; if (!left) this.from = null;
  }
}

// A quick way on along the loop: `far` seconds of it in `long`, from the rate it has to the usual one, with no jerk at either end.
class Trip {
  constructor(from, far, long, rate) { Object.assign(this, { from, far, long, start: rate, spent: 0, more: far / long - (rate + 1) / 2 }); }
  rateAt(u) { return this.start + (1 - this.start) * u * u * (3 - 2 * u) + this.more * 30 * (u * (1 - u)) ** 2; }
  timeAt(u) { return this.from + this.long * (this.start * u + (1 - this.start) * (u ** 3 - u ** 4 / 2) + this.more * u ** 3 * (10 - 15 * u + 6 * u * u)); }
  get rate() { return this.done ? 1 : this.rateAt(this.spent / this.long); }
  get done() { return this.spent >= this.long; }
  // The moment of the tour it has come to.
  step(dt) { this.spent += dt; const over = this.spent - this.long; return over >= 0 ? this.from + this.far + over : this.timeAt(this.spent / this.long); }
}

export class Tour {
  constructor(way = WAY, sights = SIGHTS) {
    const n = way.length, along = curve(way), fine = 64, x = [], y = [], z = [], leg = [];
    // Even in time: along each leg the speed goes from this point's to the next one's.
    let left = 0, last = along(0, 0);
    for (let i = 0; i < n; i++) for (let k = 1; k <= fine; k++) {
      const p = along(i, k / fine), long = Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]), u = THREE.MathUtils.smoothstep((k - .5) / fine, 0, 1), took = long / (way[i][3] * (1 - u) + way[(i + 1) % n][3] * u);
      for (; left < took; left += STEP) { const f = left / took; x.push(last[0] + (p[0] - last[0]) * f); y.push(last[1] + (p[1] - last[1]) * f); z.push(last[2] + (p[2] - last[2]) * f); leg.push(i); }
      left -= took; last = p;
    }
    this.count = x.length; this.duration = this.count * STEP;
    const X = soften(x, .9), Y = soften(y, 1.6), Z = soften(z, .9), m = this.count, round = (i) => ((i % m) + m) % m;
    // Where it looks: at what the leg names, or a little below the way ahead, and from one to the other over a few seconds.
    const heading = [], tilt = [], lens = [], course = [], ahead = Math.round(3 / STEP); let was = null, went = null;
    const near = (a, b) => (b === null ? a : a + WRAP * Math.round((b - a) / WRAP));
    for (let i = 0; i < m; i++) {
      const [, , , , name, wide] = way[leg[i]], see = name && sights[name], j = round(i + ahead), to = see || [X[j], Y[j], Z[j]], dx = to[0] - X[i], dy = to[1] - Y[i], dz = to[2] - Z[i], flat = Math.hypot(dx, dz);
      heading.push(was = near(Math.atan2(-dx, -dz), was)); tilt.push(see ? Math.atan2(dy, flat) : Math.atan2(dy, flat) * .5 - .085); lens.push(wide);
      const p = round(i - 1), q = round(i + 1); course.push(went = near(Math.atan2(X[p] - X[q], Z[p] - Z[q]), went));
    }
    const lap = near(heading[0], was) - heading[0], flown = near(course[0], went) - course[0];
    this.x = X; this.y = Y; this.z = Z; this.lap = lap; this.heading = soften(heading, 2.3, lap); this.tilt = soften(tilt, 2.3); this.lens = soften(lens, 1.6);
    // It leans into its turns as an aircraft does, though less, and hardly at all while it looks out to the side.
    const lean = course.map((c, i) => {
      const next = i + 1 < m ? course[i + 1] : course[0] + flown, j = round(i + 1), speed = Math.hypot(X[j] - X[i], Z[j] - Z[i]) / STEP, facing = Math.max(0, Math.cos(this.heading[i] - c));
      return clamp(Math.atan(speed * (next - c) / STEP / G) * .3, -.13, .13) * facing;
    });
    this.lean = soften(lean, 1.6);
    // What it names, from when to when it is looked at, and in `round` between which moments it is gone about.
    this.sights = []; let from = 0;
    for (let i = 1; i <= m; i++) { const name = way[leg[from]][4]; if (i < m && way[leg[i]][4] === name) continue; if (name) { const s = { name, from: from * STEP, to: i * STEP }, on = (k) => way[leg[k]][6]; let a = from, b = i - 1; while (a < i && !on(a)) a++; while (b > a && !on(b)) b--; if (a < i) s.round = [a * STEP, b * STEP]; this.sights.push(s); } from = i; }
    const first = this.sights[0], end = this.sights.at(-1); if (end !== first && end.name === first.name && end.to >= this.duration - STEP) { first.from = end.from - this.duration; this.sights.pop(); }
    this.turn = new THREE.Euler(0, 0, 0, 'YXZ');
    // `at` is when the pan to it is over: where one who asks for the place is set down.
    for (const s of this.sights) {
      const to = sights[s.name]; s.at = Math.max(0, s.from + .9);
      for (; s.at < s.to - 3; s.at += STEP) { const x = to[0] - this.read(X, s.at), z = to[2] - this.read(Z, s.at), off = Math.atan2(-x, -z) - this.read(this.heading, s.at, lap); if (Math.abs(off - WRAP * Math.round(off / WRAP)) < .05) break; }
      // A circle is counted from where the place has come into the middle to where the eye turns from it.
      if (s.round) { const off = (t) => { const d = Math.atan2(this.read(X, t) - to[0], this.read(Z, t) - to[2]) - this.read(this.heading, t, lap); return Math.abs(d - WRAP * Math.round(d / WRAP)) > .035; }; let [a, b] = s.round; while (a < b && off(a)) a += STEP; while (b > a && off(b)) b -= STEP; s.round = [a, b]; }
    }
    // How fast it goes and turns at each moment, for how quickly a stretch of it may be flown.
    this.pace = X.map((x, i) => Math.hypot(X[round(i + 1)] - x, Y[round(i + 1)] - Y[i], Z[round(i + 1)] - Z[i]) / STEP);
    this.swing = X.map((_, i) => { const j = round(i + 1); return Math.hypot(this.heading[j] + (j ? 0 : lap) - this.heading[i], this.tilt[j] - this.tilt[i]) / STEP * 180 / Math.PI; });
  }

  look() { return new Look(); }

  // The place before (-1) or after (1) the one this moment belongs to, or the one already being gone to. Between two places the one before is the last that was seen.
  beside(time, way, going = -1) {
    const n = this.sights.length; if (going >= 0) return (going + way + n) % n;
    const t = ((time % this.duration) + this.duration) % this.duration; let k = this.sights.findLastIndex((s) => s.from + .8 < t); if (k < 0) k = n - 1;
    return (k + (way > 0 ? 1 : this.named(time) ? -1 : 0) + n) % n;
  }

  // The moment nearest ahead at which it comes to that place.
  comes(time, index) { const { at } = this.sights[index], d = this.duration; return time + ((((at - time) % d) + d) % d); }

  // On to a place as quickly as can be looked at, or null where that would take too long. `rate` is how fast it is going already, and what it sets out at.
  trip(time, index, rate = 1) {
    const far = this.comes(time, index) - time;
    for (let long = Math.max(.8, far / 40); long <= QUICK.longest && long < far; long += .1) { const trip = new Trip(time, far, long, rate); if (this.fine(trip)) return trip; }
    if (far > QUICK.longest) return null;
    // So near that there is nothing to hurry for: it eases to the usual pace on its way there, and where that is too short to ease in, a little past it, with the place still in view.
    const long = Math.max(2 * far / (rate + 1), Math.min(1, Math.abs(rate - 1)) * .8, STEP), trip = new Trip(time, long * (rate + 1) / 2, long, rate), { at, to } = this.sights[index];
    return at + trip.far - far < to - 1 && this.fine(trip) ? trip : null;
  }

  // Whether a trip goes no faster and turns no quicker than can be looked at, and never stands or goes back.
  fine(trip) {
    const n = this.count; for (let u = 0; u <= 1; u += .02) { const i = ((Math.floor(trip.timeAt(u) / STEP) % n) + n) % n, r = trip.rateAt(u); if (!(r > .2 && r * this.pace[i] < QUICK.speed && r * this.swing[i] < QUICK.turn)) return false; }
    return true;
  }

  // Between two rows of the table, by the curve through the four round it.
  read(list, time, lap = 0) {
    const at = time / STEP, i = Math.floor(at), u = at - i, m = this.count, v = (k) => { const j = i + k, turn = Math.floor(j / m); return list[j - turn * m] + turn * lap; }, a = v(-1), b = v(0), c = v(1), d = v(2);
    return b + .5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
  }

  // Puts the eye where it is at that second, turned by what whoever watches has asked to see; any number of laps goes in.
  place(camera, time, look = null) {
    const t = ((time % this.duration) + this.duration) % this.duration;
    camera.position.set(this.read(this.x, t), this.read(this.y, t), this.read(this.z, t));
    camera.quaternion.setFromEuler(this.turn.set(clamp(this.read(this.tilt, t) + (look?.y || 0), -1.45, 1.45), this.read(this.heading, t, this.lap) - (look?.x || 0), this.read(this.lean, t) * Math.cos(look?.x || 0)));
    const lens = this.read(this.lens, t); if (Math.abs(camera.fov - lens) > 1e-4) { camera.fov = lens; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld(true); return camera;
  }

  // The name of what is in view, once the pan to it is nearly done, or nothing.
  named(time) {
    const t = ((time % this.duration) + this.duration) % this.duration;
    return this.sights.find((s) => [t, t - this.duration].some((v) => v > s.from + .8 && v < s.to - .4))?.name || '';
  }
}
