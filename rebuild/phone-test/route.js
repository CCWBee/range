// The fixed route flown by the phone test: six legs, each a path in time. Nothing here depends on the frame rate
// or on three.js. `u` is seconds into a leg; it starts below nought where the leg begins with a jump, and the
// time before nought is flown but not counted, so that what the jump has to load is left out of the figures.
export const LEAD = 2.5;
const G = 9.81, deg = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (v) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
const RUNWAY = 11.3, RAMP = -403;

// A smooth line through the points, walked at a steady speed. It runs straight on past both ends.
function line(points, seconds) {
  const fine = [], at = (i) => points[clamp(i, 0, points.length - 1)];
  for (let i = 0; i < points.length - 1; i++) for (let k = i ? 1 : 0; k <= 80; k++) {
    const t = k / 80, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    fine.push([0, 1, 2].map((n) => .5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t)));
  }
  const way = [0]; for (let i = 1; i < fine.length; i++) way.push(way[i - 1] + Math.hypot(...fine[i].map((v, n) => v - fine[i - 1][n])));
  const whole = way.at(-1), speed = whole / seconds;
  return (u) => {
    const s = u * speed; let lo = 0, hi = way.length - 2;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (way[mid] <= s) lo = mid; else hi = mid - 1; }
    if (s > whole) lo = way.length - 2;
    const k = (s - way[lo]) / (way[lo + 1] - way[lo]);
    return fine[lo].map((v, n) => v + (fine[lo + 1][n] - v) * k);
  };
}

// A level turn from where another path ends, to the left, rolling in over the first seconds.
function turn(from, seconds, rate) {
  const step = 1 / 60, a = from(-.05), b = from(0), table = [b.slice()];
  let heading = Math.atan2(b[0] - a[0], -(b[2] - a[2]));
  const speed = Math.hypot(b[0] - a[0], b[2] - a[2]) / .05;
  for (let i = 1; i <= Math.ceil((seconds + 1) / step); i++) {
    heading -= rate * smooth(i * step / 1.5) * step;
    const p = table[i - 1]; table.push([p[0] + Math.sin(heading) * speed * step, p[1], p[2] - Math.cos(heading) * speed * step]);
  }
  const first = Math.atan2(b[0] - a[0], -(b[2] - a[2]));
  return (u) => {
    if (u <= 0) return [b[0] + Math.sin(first) * speed * u, b[1], b[2] - Math.cos(first) * speed * u];
    const k = clamp(u / step, 0, table.length - 1.001), i = Math.floor(k);
    return table[i].map((v, n) => v + (table[i + 1][n] - v) * (k - i));
  };
}

// `rest` is the height at which the aircraft stands on its wheels.
export function buildRoute(rest) {
  const roll = 11, lift = 80 / roll, rise = 3.75;
  const takeoff = (u) => {
    const s = Math.max(0, u - lift), up = s < rise ? 4 * s * s : 4 * rise * rise + 8 * rise * (s - rise);
    return [RUNWAY, rest + up, RAMP - .5 * roll * Math.max(0, u) ** 2];
  };
  const climb = line([[420, 360, 4600], [250, 470, 5500], [-250, 700, 6900], [-850, 880, 8300], [-900, 890, 8600]], 18);
  const around = turn((u) => climb(18 + u), 14, 12 * deg);
  const coast = line([[500, 20, 1380], [1500, -20, 1700], [2320, -15, 2790], [3150, 60, 2350]], 20);
  const touch = 11, speed = 80, brake = 8, threshold = -500;
  const landing = (u) => {
    if (u < touch) return [RUNWAY, rest + (46 - rest) * (1 - u / touch), threshold + speed * (touch - u)];
    const s = Math.min(u - touch, speed / brake);
    return [RUNWAY, rest, threshold - speed * s + .5 * brake * s * s];
  };
  const leg = (name, seconds, jump, path, more) => ({ name, seconds, lead: jump ? LEAD : 0, path, ...more });
  return [
    leg('Ramp', 8, true, () => [RUNWAY, rest, RAMP], { heading: 0, power: () => 0, gear: () => 1, ground: () => true }),
    leg('Take-off', 16, false, takeoff, { heading: 0, power: () => 1.12, gear: (u) => (u < lift + 2.5 ? 1 : 0), ground: (u) => u <= lift, nose: (u) => 6 * deg * smooth((u - lift + 1) / 1.5) }),
    leg('Climb into cloud', 18, true, climb, { power: () => 1.12, gear: () => 0 }),
    leg('Hard turn', 14, false, around, { power: () => 1.12, gear: () => 0, nose: () => 5 * deg }),
    leg('Low along the coast', 20, true, coast, { power: () => .9, gear: () => 0 }),
    leg('Landing', 16, true, landing, { heading: 0, power: (u) => (u < touch ? .5 : 0), gear: () => 1, ground: (u) => u >= touch, nose: (u) => (u < touch ? 5 * deg + 2 * deg * smooth((u - touch + 2) / 2) : 7 * deg * (1 - smooth((u - touch) / 1.5))), level: true }),
  ];
}

// Where the aircraft is and how it stands, `u` seconds into a leg.
export function stateAt(leg, u) {
  const h = 1 / 30, p = leg.path(u), a = leg.path(u - h), b = leg.path(u + h);
  const vel = a.map((v, n) => (b[n] - v) / (2 * h)), flat = Math.hypot(vel[0], vel[2]), speed = Math.hypot(flat, vel[1]);
  const headingOf = (from, to) => Math.atan2(to[0] - from[0], -(to[2] - from[2]));
  let heading = leg.heading, bank = 0;
  if (heading === undefined) {
    heading = headingOf(a, b);
    const change = headingOf(p, b) - headingOf(a, p);
    bank = clamp(Math.atan(speed * Math.atan2(Math.sin(change), Math.cos(change)) / h / G), -1.4, 1.4);
  }
  const ground = !!leg.ground?.(u), slope = ground || leg.level || speed < 1 ? 0 : Math.atan2(vel[1], flat);
  const power = leg.power(u);
  return { pos: p, vel, speed, heading, bank, pitch: slope + (leg.nose?.(u) || 0), power, reheat: power > 1 ? 1 : 0, gear: leg.gear(u), ground };
}

// Where a lap stands `t` seconds after it began: which leg, how far into it, and whether that time is counted.
export function place(route, t) {
  for (let i = 0; i < route.length; i++) {
    const leg = route[i], whole = leg.lead + leg.seconds;
    if (t < whole) return { index: i, u: t - leg.lead, counted: t >= leg.lead };
    t -= whole;
  }
  return null;
}
export const lapSeconds = (route) => route.reduce((n, leg) => n + leg.lead + leg.seconds, 0);
