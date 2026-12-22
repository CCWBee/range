// Which puffs a blast has at a moment, and how one is lit, from smoke.json. A shader or a system of its own can replace
// this; it is the plain version to read and to test against.

const hash = (a, b, c) => { let n = (Math.imul(a + 1, 374761393) ^ Math.imul(b + 1, 668265263) ^ Math.imul(c + 1, 2147483647)) >>> 0; n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0; return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const mix = (a, b, t) => a + (b - a) * t;

/** When nothing is left of blast `name`. `burn` is when a missile's motor stops, if not the recipe's own time. */
export const lastsOf = (info, name, burn) => { const b = info.blasts[name]; return b.burn === undefined || burn === undefined ? b.lasts : b.lasts - b.burn + burn; };

// The line between two moments of a flight: its middle, its direction and its length.
function stretchOf(way, from, to) {
  const a = way(from), b = way(to); let d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], long = Math.hypot(...d);
  if (long < 1e-3) { const c = way(from + .01); d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; }
  const m = Math.hypot(...d) || 1;
  return { middle: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], axis: [d[0] / m, d[1] / m, d[2] / m], long };
}
// The turn that lays a puff's long side along `axis`, for an eye looking along -z. Another eye projects `axis` itself.
const lay = (axis) => Math.atan2(-axis[0], axis[1]);

/** The puffs of blast `name`, `t` seconds after it starts, far ones first is left to the caller. `share` below 1 keeps
 *  only that part of each count and makes the puffs a little larger, for a phone. Positions are metres from the blast.
 *  A missile takes `path(seconds)`, where it was at that moment, and `burn`, when its motor stopped. Puffs laid along
 *  the path carry `axis`, the direction of their long side; `stretch` is that side over the short one; and `ends`, how
 *  far back and forward of the centre along `axis`, in metres, they may be drawn, so that none runs past the missile or
 *  behind where it was launched. */
export function puffsAt(info, name, t, { seed = 1, share = 1, wind = [0, 0], path = null, burn = info.blasts[name].burn } = {}) {
  const blast = info.blasts[name], way = path ?? ((s) => [s * blast.speed, 0, 0]), out = [];
  blast.parts.forEach((p, part) => {
    if (p.ride) {   // the flame goes with the missile, and no share thins it
      if (t < 0 || t >= burn) return;
      const at = way(t), { axis } = stretchOf(way, Math.max(0, t - .01), Math.max(.01, t));
      const size = mix(p.size[0], p.size[1], 1 - Math.exp(-t / p.size[2])), back = size * p.stretch[0] * .5;
      out.push({ id: part * 100000, born: 0, part: p.name, shape: p.shapes[0], size, x: at[0] - axis[0] * back, y: at[1] - axis[1] * back, z: at[2] - axis[2] * back, axis,
        spin: lay(axis), mirror: false, stretch: p.stretch[0], ends: [-size * p.stretch[0], back], thick: p.thick, wear: 0, dark: p.dark, fire: p.fire[0] });
      return;
    }
    // A part either throws `count` puffs, or lays one along the path every `every` seconds while the motor burns.
    const gap = p.every ? p.every / share : 0, count = p.every ? Math.ceil(burn / gap - 1e-9) : Math.max(p.least ?? 1, Math.floor(p.count * share));
    const bigger = Math.min(1.35, (p.every ? 1 / share : p.count / count) ** .33), g = -9.81 * p.fall;
    for (let k = 0; k < count; k++) {
      const r = (c) => hash(seed * 131 + part, k, c), start = p.every ? k * gap : mix(p.when[0], p.when[1], count > 1 ? (k + r(0) * .6) / (count - .4) : 0), age = t - start, life = mix(p.life[0], p.life[1], r(1));
      if (age < 0 || age >= life) continue;
      const turn = (k + r(2) * .7) * 2.39996, out_ = Math.sqrt((k + .5) / count), away = [Math.cos(turn) * out_, Math.sin(turn) * out_], f = age / life;
      // Drag slows the throw towards what heat and weight would settle it at.
      const slowed = (1 - Math.exp(-p.drag * age)) / p.drag, settle = p.lift + g / p.drag, push = mix(p.upright ? .3 : .55, 1.1, r(3)), climb = p.speed[1] * push * (1 - .45 * out_ * (p.fall > 0));
      // A laid puff runs from where the missile was when it began to where it was one interval later, or is now.
      const laid = p.every ? stretchOf(way, start, Math.min(start + gap, t, burn)) : null, from = laid ? laid.middle : [0, 0, 0];
      const size = mix(p.size[0], p.size[1], 1 - Math.exp(-age / p.size[2])) * mix(.8, 1.2, r(4)) * bigger, soft = laid ? 1 : Math.min(1, age / .04);
      const y = from[1] + p.at[1] * mix(.5, 1.3, r(5)) + (climb - settle) * slowed + settle * age;
      if (p.fall > .5 && y < -size * .8) continue;
      let stretch = p.stretch ? mix(p.stretch[0], p.stretch[1], Math.min(1, f * 2)) : 1;
      // Long enough that its solid middle, `reach` of its length, meets the puffs either side of it.
      let ends;
      if (laid) {
        stretch = Math.max(stretch, laid.long / 2 / (p.reach * size));
        // Cut at the missile and at the launch point. Only the puffs laid next to either can reach it.
        const half = size * stretch, head = Math.min(t, burn), at = (s) => Math.max(-half, Math.min(half, way(s).reduce((sum, v, i) => sum + (v - laid.middle[i]) * laid.axis[i], 0)));
        ends = [start < 2 * gap ? at(0) : -half, head - start <= 3 * gap ? at(head) : half];
      }
      out.push({ id: part * 100000 + k, born: start, part: p.name, shape: p.shapes[Math.floor(r(6) * p.shapes.length) % p.shapes.length], size, x: from[0] + away[0] * p.at[0] + away[0] * p.speed[0] * push * slowed + wind[0] * age * Math.min(1, age), y, z: from[2] + away[1] * p.at[0] + away[1] * p.speed[0] * push * slowed + wind[1] * age * Math.min(1, age),
        // Smoke may turn and be mirrored; what falls stays upright and is only mirrored; a trail lies along its path.
        axis: laid?.axis, spin: laid ? lay(laid.axis) : p.upright ? 0 : (r(7) * 2 - 1) * Math.PI + (r(8) - .5) * .5 * age, mirror: r(9) > .5, stretch, ends, thick: p.thick * soft * (1 - f * f * .75), wear: p.wear * f ** 1.3, dark: p.dark, fire: p.fire[0] * Math.pow(.5, age / p.fire[1]) * soft });
    }
  });
  return out;
}

/** Shares of the six stored lights (left, right, above, below, behind, front) for light coming from `to`, a unit vector
 *  in the puff's own frame: x right, y up, z towards the eye. They add up to one. */
export const lightShares = ([x, y, z]) => [x < 0 ? x * x : 0, x > 0 ? x * x : 0, y > 0 ? y * y : 0, y < 0 ? y * y : 0, z < 0 ? z * z : 0, z > 0 ? z * z : 0];

/** Turn a world direction into the frame of a puff that faces the eye, is spun by `spin` and may be mirrored. */
export function toPuff(d, right, up, ahead, spin, mirror) {
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], x = dot(d, right), y = dot(d, up), c = Math.cos(spin), s = Math.sin(spin), u = x * c + y * s; return [mirror ? -u : u, -x * s + y * c, -dot(d, ahead)];
}

/** Cover from a texel's thickness: `code` 0 to 1 as stored, worn away from the thin parts in. */
export const coverOf = (info, code, thick, wear) => 1 - Math.exp(-thick * Math.max(0, code * code * info.deep - wear * 1.6) * 1.4);
