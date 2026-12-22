// Which puffs a blast has at a moment, and how one is lit, from smoke.json. A shader or a system of its own can replace
// this; it is the plain version to read and to test against.

const hash = (a, b, c) => { let n = (Math.imul(a + 1, 374761393) ^ Math.imul(b + 1, 668265263) ^ Math.imul(c + 1, 2147483647)) >>> 0; n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0; return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const mix = (a, b, t) => a + (b - a) * t;

/** The puffs of blast `name`, `t` seconds after it starts, far ones first is left to the caller. `share` below 1 keeps
 *  only that part of each count and makes the puffs a little larger, for a phone. Positions are metres from the blast. */
export function puffsAt(info, name, t, { seed = 1, share = 1, wind = [0, 0], path = null } = {}) {
  const blast = info.blasts[name], out = [];
  blast.parts.forEach((p, part) => {
    const count = Math.max(1, Math.floor(p.count * share)), bigger = Math.min(1.35, (p.count / count) ** .33), g = -9.81 * p.fall;
    for (let k = 0; k < count; k++) {
      const r = (c) => hash(seed * 131 + part, k, c), start = mix(p.when[0], p.when[1], count > 1 ? (k + r(0) * .6) / (count - .4) : 0), age = t - start, life = mix(p.life[0], p.life[1], r(1));
      if (age < 0 || age >= life) continue;
      const turn = (k + r(2) * .7) * 2.39996, out_ = Math.sqrt((k + .5) / count), away = [Math.cos(turn) * out_, Math.sin(turn) * out_], f = age / life;
      // Drag slows the throw towards what heat and weight would settle it at.
      const slowed = (1 - Math.exp(-p.drag * age)) / p.drag, settle = p.lift + g / p.drag, push = mix(p.upright ? .3 : .55, 1.1, r(3)), climb = p.speed[1] * push * (1 - .45 * out_ * (p.fall > 0));
      const from = p.path && path ? path(start) : p.path ? [start / .6 * (blast.along ?? 0), 0, 0] : [0, 0, 0];
      const size = mix(p.size[0], p.size[1], 1 - Math.exp(-age / p.size[2])) * mix(.8, 1.2, r(4)) * bigger, soft = Math.min(1, age / .04);
      const y = from[1] + p.at[1] * mix(.5, 1.3, r(5)) + (climb - settle) * slowed + settle * age;
      if (p.fall > .5 && y < -size * .8) continue;
      out.push({ part: p.name, shape: p.shapes[Math.floor(r(6) * p.shapes.length) % p.shapes.length], size, x: from[0] + away[0] * p.at[0] + away[0] * p.speed[0] * push * slowed + wind[0] * age * Math.min(1, age), y, z: from[2] + away[1] * p.at[0] + away[1] * p.speed[0] * push * slowed + wind[1] * age * Math.min(1, age),
        // Smoke may turn and be mirrored; what falls stays upright and is only mirrored; a trail lies along its path.
        spin: p.upright ? 0 : p.path ? Math.PI / 2 + (r(7) - .5) * .12 : (r(7) * 2 - 1) * Math.PI + (r(8) - .5) * .5 * age, mirror: r(9) > .5, stretch: p.stretch ? mix(p.stretch[0], p.stretch[1], Math.min(1, f * 2)) : 1, thick: p.thick * soft * (1 - f * f * .75), wear: p.wear * f ** 1.3, dark: p.dark, fire: p.fire[0] * Math.pow(.5, age / p.fire[1]) * soft });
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
