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
  'Elizabeth Castle': [3470, -70, -5060],
  'Fort Regent': [3185, -45, -6335],
  'St Helier': [2720, -62, -6120],
  'Le Hocq': [4907, -76, -8847],
  'Seymour Tower': [6165, -80, -12095],
  'Royal Bay of Grouville': [3900, -78, -10790],
  'Mont Orgueil': [2165, -58, -11868],
  'Archirondel Tower': [955, -78, -11755],
  'St Catherine’s Breakwater': [-60, -78, -12420],
  'Jersey Airport': [342, 6, -1175],
};

// x (south), y (up, the sea at -82.6), z (west), metres a second here, what is looked at from here on (null: the way ahead), the lens in degrees.
export const WAY = [
  [-3480, 30, 1960, 88, 'St Ouen’s Bay', 54],
  [-2700, 6, 1760, 92, 'St Ouen’s Bay', 52],
  [-1850, -20, 1480, 105, null, 50],
  [-620, -42, 1370, 112, null, 50],
  [80, -54, 1560, 66, 'La Rocco Tower', 38],
  [500, -58, 1640, 46, 'La Rocco Tower', 33],
  [880, -50, 1740, 70, null, 40],
  [1500, -34, 2260, 90, 'La Corbière', 46],
  [1880, -40, 2800, 56, 'La Corbière', 38],
  [2330, -40, 2900, 50, 'La Corbière', 34],
  [2760, -28, 2560, 80, null, 44],
  [3150, -4, 1500, 175, null, 54],
  [3180, -14, 500, 105, 'St Brelade’s Bay', 50],
  [3020, -28, -260, 66, 'St Brelade’s Bay', 48],
  [3260, -26, -840, 90, null, 50],
  [3820, -44, -1290, 62, 'Portelet Bay', 40],
  [4180, -38, -1640, 62, 'Portelet Bay', 42],
  [4440, -36, -2060, 54, 'Noirmont Point', 40],
  [4500, -32, -2560, 72, 'Noirmont Point', 42],
  [4260, -28, -2960, 100, null, 48],
  [3740, -30, -3130, 120, null, 50],
  [3040, -42, -3130, 72, 'St Aubin’s Fort', 40],
  [2700, -48, -3240, 52, 'St Aubin’s Fort', 36],
  [2580, -40, -3600, 74, 'Elizabeth Castle', 44],
  [2740, -26, -4180, 100, 'Elizabeth Castle', 44],
  [3160, -32, -4660, 62, 'Elizabeth Castle', 38],
  [3640, -34, -4700, 58, 'Elizabeth Castle', 38],
  [4060, -10, -4960, 74, null, 44],
  [3960, 10, -5280, 80, 'Fort Regent', 38],
  [3680, 18, -5640, 62, 'Fort Regent', 33],
  [3560, 34, -6020, 66, 'Fort Regent', 40],
  [3560, 50, -6440, 52, 'St Helier', 50],
  [3620, 54, -6980, 60, null, 52],
  [3980, 30, -7540, 135, null, 54],
  [4760, -16, -8160, 120, null, 50],
  [5040, -58, -8640, 62, 'Le Hocq', 36],
  [5060, -62, -8900, 50, 'Le Hocq', 33],
  [5330, -56, -9300, 110, null, 46],
  [5840, -44, -10100, 180, null, 54],
  [6090, -52, -11300, 105, 'Seymour Tower', 38],
  [6010, -60, -11900, 54, 'Seymour Tower', 34],
  [5760, -50, -12300, 72, null, 42],
  [5260, -40, -12240, 120, null, 52],
  [4640, -40, -11760, 110, 'Royal Bay of Grouville', 50],
  [3880, -40, -11560, 110, null, 52],
  [3000, -44, -11900, 82, 'Mont Orgueil', 42],
  [2560, -42, -12180, 56, 'Mont Orgueil', 42],
  [2080, -38, -12280, 62, 'Mont Orgueil', 44],
  [1560, -48, -12080, 88, null, 46],
  [1170, -60, -11930, 54, 'Archirondel Tower', 34],
  [860, -60, -11960, 56, 'Archirondel Tower', 33],
  [500, -46, -12340, 78, 'St Catherine’s Breakwater', 48],
  [60, -36, -12860, 66, 'St Catherine’s Breakwater', 46],
  [-420, -14, -12960, 90, null, 48],
  [-920, 50, -12200, 170, null, 54],
  [-960, 96, -10400, 280, null, 58],
  [-700, 104, -7200, 290, null, 58],
  [-420, 100, -4300, 270, null, 56],
  [-240, 66, -2500, 125, 'Jersey Airport', 48],
  [-160, 46, -1500, 84, 'Jersey Airport', 44],
  [-240, 50, -760, 100, null, 46],
  [-900, 60, 100, 165, null, 54],
  [-2100, 60, 560, 165, null, 54],
  [-3160, 56, 680, 135, null, 54],
  [-3940, 48, 1060, 100, null, 54],
  [-4060, 40, 1640, 84, null, 54],
];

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
    // What it names, and from when to when it is looked at.
    this.sights = []; let from = 0;
    for (let i = 1; i <= m; i++) { const name = way[leg[from]][4]; if (i < m && way[leg[i]][4] === name) continue; if (name) this.sights.push({ name, from: from * STEP, to: i * STEP }); from = i; }
    const first = this.sights[0], end = this.sights.at(-1); if (end !== first && end.name === first.name && end.to >= this.duration - STEP) { first.from = end.from - this.duration; this.sights.pop(); }
    this.turn = new THREE.Euler(0, 0, 0, 'YXZ');
  }

  // Between two rows of the table, by the curve through the four round it.
  read(list, time, lap = 0) {
    const at = time / STEP, i = Math.floor(at), u = at - i, m = this.count, v = (k) => { const j = i + k, turn = Math.floor(j / m); return list[j - turn * m] + turn * lap; }, a = v(-1), b = v(0), c = v(1), d = v(2);
    return b + .5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
  }

  // Puts the eye where it is at that second; any number of laps goes in.
  place(camera, time) {
    const t = ((time % this.duration) + this.duration) % this.duration;
    camera.position.set(this.read(this.x, t), this.read(this.y, t), this.read(this.z, t));
    camera.quaternion.setFromEuler(this.turn.set(this.read(this.tilt, t), this.read(this.heading, t, this.lap), this.read(this.lean, t)));
    const lens = this.read(this.lens, t); if (Math.abs(camera.fov - lens) > 1e-4) { camera.fov = lens; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld(true); return camera;
  }

  // The name of what is in view, once the pan to it is nearly done, or nothing.
  named(time) {
    const t = ((time % this.duration) + this.duration) % this.duration;
    return this.sights.find((s) => [t, t - this.duration].some((v) => v > s.from + .8 && v < s.to - .4))?.name || '';
  }
}
