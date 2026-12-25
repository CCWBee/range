// Shapes made here and not fetched: the coaster, and what is left of a vehicle that has been hit. Each comes back as a
// packed model's part does, a list of { geometry, material }.
import * as THREE from '../../vendor/three.module.js';
import { seeded } from '../picture/glsl.js';

export const MATERIALS = {
  hull: { colour: [.075, .125, .16], metallic: .3, roughness: .7 }, boot: { colour: [.24, .055, .035], metallic: .1, roughness: .85 }, deck: { colour: [.125, .15, .125], metallic: .1, roughness: .9 },
  hatch: { colour: [.27, .20, .13], metallic: .2, roughness: .85 }, white: { colour: [.66, .66, .60], metallic: 0, roughness: .75 }, pane: { colour: [.02, .032, .04], metallic: .2, roughness: .25 },
  black: { colour: [.03, .031, .032], metallic: .2, roughness: .8 }, buff: { colour: [.46, .33, .15], metallic: .1, roughness: .75 }, orange: { colour: [.62, .16, .035], metallic: 0, roughness: .6 }, ash: { colour: [.03, .027, .024], metallic: .3, roughness: .95 },
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Build {
  constructor() { this.of = {}; }
  // One triangle, seen from the side its corners run anticlockwise on. `n` is a normal for each corner, or none for a flat one.
  tri(m, a, b, c, shade = 1, n = null) {
    const o = this.of[m] ||= { at: [], n: [], c: [] }, f = n || Array(3).fill(unit(cross(sub(b, a), sub(c, a)))), s = Array.isArray(shade) ? shade : [shade, shade, shade];
    [a, b, c].forEach((p, i) => { o.at.push(...p); o.n.push(...f[i]); const k = Math.round(255 * s[i]); o.c.push(k, k, k); });
  }
  quad(m, a, b, c, d, shade = 1) { const s = Array.isArray(shade) ? shade : Array(4).fill(shade); this.tri(m, a, b, c, [s[0], s[1], s[2]]); this.tri(m, a, c, d, [s[0], s[2], s[3]]); }
  // `lean` moves the top along z, `slim` draws it in; the foot of each side is a little darker than its top.
  box(m, [x0, y0, z0], [x1, y1, z1], { lean = 0, slim = 0, top = m, foot = .72 } = {}) {
    const p = (x, y, z) => (y ? [x ? x1 - slim : x0 + slim, y1, (z ? z1 - slim : z0 + slim) + lean] : [x ? x1 : x0, y0, z ? z1 : z0]), side = (a, b) => this.quad(m, p(a[0], 0, a[1]), p(b[0], 0, b[1]), p(b[0], 1, b[1]), p(a[0], 1, a[1]), [foot, foot, 1, 1]);
    side([0, 1], [1, 1]); side([1, 1], [1, 0]); side([1, 0], [0, 0]); side([0, 0], [0, 1]); this.quad(top, p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0)); this.quad(m, p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1), .4);
  }
  tube(m, a, b, r, { sides = 6, end = r, cap = true, shade = 1 } = {}) {
    const d = unit(sub(b, a)), x = unit(cross(d, Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), y = cross(d, x), ring = (at, w) => Array.from({ length: sides }, (_, i) => { const t = i / sides * 2 * Math.PI, n = [0, 1, 2].map((k) => x[k] * Math.cos(t) + y[k] * Math.sin(t)); return { n, p: at.map((v, k) => v + n[k] * w) }; }), p = ring(a, r), q = ring(b, end);
    for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; this.tri(m, p[i].p, p[j].p, q[j].p, shade, [p[i].n, p[j].n, q[j].n]); this.tri(m, p[i].p, q[j].p, q[i].p, shade, [p[i].n, q[j].n, q[i].n]); if (cap) this.tri(m, q[i].p, q[j].p, b, shade); }
  }
  // A skin over rows of points, lit as one curved surface.
  skin(rows, material, shade = () => 1) {
    const at = (i, j) => rows[Math.max(0, Math.min(rows.length - 1, i))][Math.max(0, Math.min(rows[0].length - 1, j))], n = rows.map((r, i) => r.map((_, j) => unit(cross(sub(at(i, j + 1), at(i, j - 1)), sub(at(i + 1, j), at(i - 1, j))))));
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < rows[0].length - 1; j++) {
      const m = material(j), s = (a, b) => shade(a, b); this.tri(m, at(i, j), at(i, j + 1), at(i + 1, j + 1), [s(i, j), s(i, j + 1), s(i + 1, j + 1)], [n[i][j], n[i][j + 1], n[i + 1][j + 1]]); this.tri(m, at(i, j), at(i + 1, j + 1), at(i + 1, j), [s(i, j), s(i + 1, j + 1), s(i + 1, j)], [n[i][j], n[i + 1][j + 1], n[i + 1][j]]);
    }
  }
  // Two rails on posts along a line of points.
  rail(points, high = 1.05, every = 2.2) {
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1], long = Math.hypot(...sub(b, a)), up = (p, h) => [p[0], p[1] + h, p[2]], n = Math.max(1, Math.round(long / every)); for (const h of [high * .52, high]) this.tube('white', up(a, h), up(b, h), .035, { sides: 3, cap: false });
      for (let k = 0; k <= n; k++) { const p = a.map((v, j) => v + (b[j] - v) * k / n); this.tube('white', p, up(p, high), .04, { sides: 3, cap: false }); }
    }
  }
  done() {
    return Object.entries(this.of).map(([material, o]) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(o.at), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(o.n), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(o.at.length / 3 * 2), 2)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(o.c), 3, true));
      g.setIndex(new THREE.BufferAttribute(Uint32Array.from({ length: o.at.length / 3 }, (_, i) => i), 1)); g.computeBoundingSphere(); return { geometry: g, material };
    });
  }
}

// A small dry-cargo coaster, 61 m from stem to stern with her bow towards -z and the waterline at nought: a flared bow with a raised
// forecastle, two holds under steel hatch covers with the crane that lifts them, and house, bridge and funnel right aft.
export function coaster() {
  const b = new Build(), BOW = -34, STERN = 27, mix = (a, c, t) => a + (c - a) * t, ease = (a, c, x) => { const t = Math.max(0, Math.min(1, (x - a) / (c - a))); return t * t * (3 - 2 * t); };
  const deck = (z) => 3.6 + 2.3 * (z < -21.5 ? 1 : 0) + .5 * ease(-18, BOW, z) + (z > 10.9 ? 1.7 : 0), sheer = (z) => 3.6 + 2.3 * ease(-20, -23, z) + .5 * ease(-18, BOW, z) + 1.7 * ease(9.6, 11.4, z);
  const LEVELS = [-3, -1.6, -.3, .35, .36, 1.6, 2.7, 3.6], stations = [-34, -33, -31.6, -29.6, -27, -24, -22.2, -20.6, -18, -13, -6, 2, 8, 9.8, 11.4, 15, 19, 22.5, 25, 26.4, 27];
  // How wide she is at a height: full amidships, fine and flared forward, rounded aft and cut away under the stern.
  const wide = (z, y) => { const fore = (z - BOW) / 17, aft = (STERN - z) / 7, up = Math.max(0, Math.min(1, (y + 3) / 8)), f = fore >= 1 ? 1 : Math.pow(Math.max(0, fore), mix(1.05, .46, up)), a = aft >= 1 ? 1 : mix(.30 + .25 * up, 1, Math.sqrt(Math.max(0, 1 - (1 - Math.max(0, aft)) ** 2))), bilge = y < -1 ? 1 - .22 * ((-1 - y) / 2) ** 2 : 1; return 7 * f * a * bilge; };
  // The stem rakes forward as it rises, and the stern overhangs.
  const along = (z, y) => z + 3.4 * (1 - (y + 3) / 9) * Math.max(0, 1 - (z - BOW) / 14) - 2.6 * Math.max(0, 1 - (y + 3) / 4) * Math.max(0, 1 - (STERN - z) / 8);
  const rows = (side) => stations.map((z) => { const top = sheer(z), all = [...LEVELS.map((y) => (y < .5 ? y : mix(.36, top, (y - .36) / 3.24))), top + .95]; return all.map((y) => [side * wide(z, Math.min(y, top + .4)), y, along(z, y)]); });
  const paint = (j) => (j < 3 ? 'boot' : 'hull'), starboard = rows(1), port = rows(-1), flip = (r) => r.slice().reverse();
  b.skin(starboard, paint, (i, j) => (j < 4 ? .8 : 1)); b.skin(flip(port), paint, (i, j) => (j < 4 ? .8 : 1));
  for (const [r, s] of [[starboard, -1], [port, 1]]) { const end = r.at(-1); for (let j = 0; j < end.length - 1; j++) { const p = end[j], q = end[j + 1], mid = (v) => [0, v[1], v[2]]; if (s < 0) b.quad(paint(j), mid(p), p, q, mid(q), .85); else b.quad(paint(j), p, mid(p), mid(q), q, .85); } }
  // Deck, the inside of the bulwark, its rail, and the two breaks where the deck steps up.
  const edge = (i, side) => { const z = stations[i], y = sheer(z); return [side * (wide(z, y) - .12), deck(z), along(z, y)]; };
  for (let i = 0; i < stations.length - 1; i++) {
    const z = (stations[i] + stations[i + 1]) / 2, flat = (p) => [p[0], deck(z), p[2]], [p, q, r, s] = [edge(i, -1), edge(i, 1), edge(i + 1, 1), edge(i + 1, -1)].map(flat); b.quad('deck', s, r, q, p, .9);
    for (const side of [1, -1]) { const lo = [side > 0 ? q : p, side > 0 ? r : s], a = [...(side > 0 ? starboard : port)[i].at(-1)], c = [...(side > 0 ? starboard : port)[i + 1].at(-1)]; a[0] -= side * .12; c[0] -= side * .12; if (side > 0) b.quad('hull', lo[1], lo[0], a, c, [.45, .45, .9, .9]); else b.quad('hull', lo[0], lo[1], c, a, [.45, .45, .9, .9]); b.tube('hull', a, c, .11, { sides: 4, cap: false }); }
  }
  b.box('white', [-6.6, 3.6, -21.7], [6.6, 5.95, -21.4]); b.box('white', [-6.8, 3.6, 10.8], [6.8, 5.3, 11.0]); for (const x of [-3.4, 3.4]) b.box('black', [x - .4, 3.65, -21.4], [x + .4, 5.45, -21.33]);
  // A rubbing strake down each side, freeing ports along the foot of the bulwark, and the anchors in their pockets.
  for (const side of [1, -1]) {
    for (let i = 7; i < 14; i++) { const at = (z) => [side * (wide(z, 2.9) + .05), 2.95, along(z, 2.9)]; b.tube('black', at(stations[i]), at(stations[i + 1]), .16, { sides: 5, cap: false }); }
    for (let z = -17; z < 9; z += 4.3) b.box('black', [side > 0 ? 6.96 : -7.04, 3.7, z], [side > 0 ? 7.04 : -6.96, 4.0, z + 1.1]);
    const z = -30.4, x = side * (wide(z, 4) + .02); b.tube('black', [x, 4.6, z + .6], [x + side * .1, 3.5, z + .9], .13, { sides: 5 }); b.tube('black', [x + side * .1, 3.5, z + .3], [x + side * .1, 3.5, z + 1.5], .15, { sides: 5 });
  }
  // Two holds: a coaming with its stays, and a cover of ribbed steel leaves, no two quite level.
  const dice = seeded(9);
  for (const [z0, z1] of [[-19, -6.6], [-4.4, 8.4]]) {
    b.box('hull', [-4.8, 3.6, z0], [4.8, 5.0, z1]); for (let z = z0 + .6; z < z1; z += 1.55) for (const x of [-4.95, 4.8]) b.box('hull', [x, 3.6, z], [x + .15, 4.9, z + .12]);
    const n = 7, w = (z1 - z0) / n; for (let i = 0; i < n; i++) { const y = 5.0 + dice() * .05, a = z0 + i * w + .05, c = a + w - .10; b.box('hatch', [-5.0, y, a], [5.0, y + .38, c], { slim: .05, foot: .5 }); for (const x of [-3.2, -1.05, 1.05, 3.2]) b.box('hatch', [x - .07, y + .38, a + .12], [x + .07, y + .47, c - .12], { foot: .6 }); }
  }
  // The crane that lifts the covers, on its rails between the holds.
  for (const x of [-5.55, 5.35]) { b.box('buff', [x, 3.75, -6.3], [x + .2, 7.0, -5.95]); b.box('buff', [x, 3.75, -5.0], [x + .2, 7.0, -4.65]); b.box('buff', [x - .05, 3.7, -6.5], [x + .25, 4.1, -4.45]); } b.box('buff', [-5.7, 7.0, -6.35], [5.7, 7.5, -4.6]); b.box('white', [3.4, 5.9, -6.1], [5.2, 7.0, -4.9]); for (const x of [-5.45, 5.45]) b.tube('black', [x, 3.72, -19.5], [x, 3.72, 9.4], .07, { sides: 4, cap: false });
  // The forecastle: windlass, bollards, a hatch and the foremast with its lights.
  b.box('black', [-1.7, 6.1, -28.4], [1.7, 6.5, -27.0]); for (const x of [-1.2, 1.2]) b.tube('black', [x - .45, 6.95, -27.7], [x + .45, 6.95, -27.7], .55, { sides: 10 }); b.tube('black', [-2.0, 6.95, -27.7], [2.0, 6.95, -27.7], .14); for (const x of [-3.5, 3.5]) for (const z of [-26, -25.2]) b.tube('black', [x, 5.9, z], [x, 6.75, z], .17); b.box('white', [-.8, 5.9, -24.6], [.8, 6.8, -23.2]);
  b.tube('buff', [0, 5.9, -22.7], [0, 14.6, -22.7], .20, { end: .11 }); b.tube('buff', [-1.5, 12.2, -22.7], [1.5, 12.2, -22.7], .07); for (const x of [-1.3, 1.3]) b.tube('black', [x, 12.2, -22.7], [x * 2.4, 5.95, -21.9], .02, { sides: 3, cap: false }); b.tube('black', [0, 14.4, -22.7], [0, 6.9, -33.2], .02, { sides: 3, cap: false });
  // The house: two decks and the bridge, each stepped in from the one under it, with a walk and rails round it.
  const house = (y0, y1, x, z0, z1, over = .9) => { b.box('white', [-x, y0, z0], [x, y1, z1], { foot: .8 }); b.box('white', [-x - over, y1, z0 - .7], [x + over, y1 + .14, z1 + .5], { top: 'deck', foot: .5 }); };
  house(5.3, 7.9, 5.6, 12.2, 24.0); house(8.04, 10.5, 4.9, 12.6, 21.8, 1.1); b.box('white', [-4.2, 10.64, 13.0], [4.2, 13.1, 17.6], { lean: -.25, foot: .8 }); b.box('white', [-4.6, 13.1, 12.1], [4.6, 13.26, 17.9], { top: 'deck', foot: .5 });
  // The bridge wings run out to the ship's side.
  for (const s of [1, -1]) { b.box('white', [s > 0 ? 4.2 : -6.9, 10.5, 12.4], [s > 0 ? 6.9 : -4.2, 10.64, 15.2], { top: 'deck', foot: .5 }); b.box('white', [s > 0 ? 6.78 : -6.9, 10.64, 12.4], [s > 0 ? 6.9 : -6.78, 11.7, 15.2]); b.box('white', [s > 0 ? 4.2 : -6.9, 10.64, 12.4], [s > 0 ? 6.9 : -4.2, 11.7, 12.52]); for (const y of [5.3, 8.04]) b.tube('white', [s * 6.3, y, 12.0], [s * 6.3, y + 2.6, 12.0], .08, { sides: 5 }); }
  // Glass: a band of panes round the bridge, square ports on the decks below, and doors.
  const pane = (x0, x1, y0, y1, z, lean) => b.quad('pane', [x1, y0, z - .03 - lean * (y0 - 10.64) / 2.46], [x0, y0, z - .03 - lean * (y0 - 10.64) / 2.46], [x0, y1, z - .03 - lean * (y1 - 10.64) / 2.46], [x1, y1, z - .03 - lean * (y1 - 10.64) / 2.46]);
  for (let i = 0; i < 7; i++) pane(-4.0 + i * 1.15, -2.95 + i * 1.15, 11.65, 12.75, 13.0, .25);
  const port_ = (s, x, y, z, w = .32, h = .36) => { const u = s * (x + .03); if (s > 0) b.quad('pane', [u, y - h, z + w], [u, y - h, z - w], [u, y + h, z - w], [u, y + h, z + w]); else b.quad('pane', [u, y - h, z - w], [u, y - h, z + w], [u, y + h, z + w], [u, y + h, z - w]); };
  for (const s of [1, -1]) { for (let z = 13.2; z < 17; z += 1.1) port_(s, 4.2, 12.2, z, .46, .55); for (let z = 13.6; z < 23.4; z += 1.9) port_(s, 5.6, 6.9, z); for (let z = 14; z < 21; z += 1.9) port_(s, 4.9, 9.6, z); port_(s, 5.6, 6.35, 23.3, .38, .95); port_(s, 4.9, 9.05, 21.0, .38, .95); }
  for (const [y, z, x] of [[6.9, 12.2, 4.4], [9.6, 12.6, 3.6]]) for (let i = -2; i <= 2; i++) b.quad('pane', [i * x / 2 + .34, y - .36, z - .03], [i * x / 2 - .34, y - .36, z - .03], [i * x / 2 - .34, y + .36, z - .03], [i * x / 2 + .34, y + .36, z - .03]);
  const loop = (x, y, z0, z1) => b.rail([[-x, y, z0], [-x, y, z1], [x, y, z1], [x, y, z0]]); loop(6.4, 8.04, 11.6, 24.4); loop(5.9, 10.64, 15.4, 22.2); loop(4.5, 13.26, 12.2, 17.8); b.rail([[-4.5, 13.26, 12.2], [4.5, 13.26, 12.2]]);
  for (const s of [1, -1]) b.rail([14, 15, 16, 17, 18, 19].map((i) => edge(i, s)).map((p) => [p[0], p[1] + .9, p[2]]), .7);
  // Radar mast, its scanner, a dome, whips, and the funnel with its band and pipes.
  b.tube('white', [0, 13.26, 16.4], [0, 19.2, 16.8], .24, { end: .14, sides: 8 }); b.box('white', [-1.1, 16.2, 15.7], [1.1, 16.35, 17.0]); b.box('white', [-1.5, 16.75, 15.95], [1.5, 17.0, 16.2]); b.tube('white', [0, 16.35, 16.1], [0, 16.8, 16.1], .16); b.tube('white', [-1.7, 18.0, 16.75], [1.7, 18.0, 16.75], .06); b.tube('white', [-2.6, 13.26, 14.6], [-2.6, 14.2, 14.6], .5, { sides: 10, end: .36 }); for (const x of [-3.9, 3.9]) b.tube('white', [x, 13.26, 17.2], [x, 18.6, 17.6], .035, { sides: 3 });
  b.box('buff', [-1.7, 10.64, 18.6], [1.7, 14.4, 21.4], { lean: .5, slim: .18 }); b.box('hull', [-1.64, 13.0, 19.05], [1.64, 13.8, 21.85], { foot: 1, slim: .03 }); b.box('black', [-1.6, 14.4, 19.2], [1.6, 14.95, 21.8], { slim: .1 }); for (const [x, z] of [[-.7, 20], [.6, 20.1], [0, 21]]) b.tube('black', [x, 14.9, z], [x, 15.8, z + .15], .2);
  for (const [x, z] of [[-4.2, 20.4], [4.2, 20.4], [3.6, 22.8]]) { const y = z > 22 ? 8.04 : 10.64; b.tube('white', [x, y, z], [x, y + 1.3, z], .22, { sides: 7 }); b.tube('white', [x, y + 1.3, z], [x, y + 1.55, z - .5], .30, { sides: 7, end: .36 }); }
  // The boat on its slip over the stern, and a small one under its davit.
  for (const x of [-1, 1]) { b.tube('white', [x, 8.1, 22.6], [x, 6.4, 27.2], .12); b.tube('white', [x, 5.4, 26.4], [x, 6.7, 26.4], .10); } const boat = (p, q, r) => { const m = p.map((v, i) => (v + q[i]) / 2); b.tube('orange', m, p, r, { sides: 9, end: r * .25 }); b.tube('orange', m, q, r, { sides: 9, end: r * .45 }); }; boat([0, 7.5, 27.4], [0, 9.3, 22.7], .95); boat([5.9, 9.0, 16.2], [5.9, 9.0, 20.2], .55); for (const z of [16.8, 19.6]) { b.tube('white', [5.0, 8.1, z], [5.2, 10.2, z], .07); b.tube('white', [5.2, 10.2, z], [6.1, 10.2, z], .07); }
  return b.done();
}

// What a bomb leaves of a vehicle: its own shape with the roof driven in and the sides burst, open to the sky in places, on
// bare rims, with its plates about it.
export function wreckOf(parts, scraps = 9) {
  const b = new Build(), dice = seeded(31), hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s) - .5; }, soft = (x, y, z) => Math.sin(x * 1.9 + z * .8 + 1) * .5 + Math.sin(z * 1.7 - y * 1.3) * .5;
  const bend = ([x, y, z]) => { const h = Math.max(0, y - .7), k = .45 + .40 * soft(x, y, z), c = [hash, (a, d, e) => hash(d, e, a), (a, d, e) => hash(e, a, d)].map((f) => f(Math.round(x * 20), Math.round(y * 20), Math.round(z * 20))); return [x * (1 + .16 * h * (1 + soft(z, x, y))) + .16 * h * z * .25 + c[0] * .20, Math.max(.04, y - h * (.35 + .5 * k)) + c[1] * .16 - .10 + .05 * x, z * (1 + .05 * h) + c[2] * .22]; };
  const cut = (m, p, deep) => { if (deep) { const h = [0, 1, 2].map((i) => p[i].map((v, k) => (v + p[(i + 1) % 3][k]) / 2)); for (const q of [[p[0], h[0], h[2]], [h[0], p[1], h[1]], [h[2], h[1], p[2]], h]) cut(m, q, deep - 1); return; }
    const mid = p[0].map((v, k) => (v + p[1][k] + p[2][k]) / 3); if (mid[1] > 1.1 && hash(Math.round(mid[0] * 1.6), 3, Math.round(mid[2] * 1.6)) > .16) return; const q = p.map(bend), s = q.map((v) => .55 + .45 * Math.min(1, v[1] / 1.4)); b.tri(m, q[0], q[1], q[2], s); b.tri(m, q[2], q[1], q[0], s.map((v) => v * .45)); };
  for (const { geometry: g, material } of parts) { if (material === 'glass') continue; const at = g.attributes.position.array, ix = g.index.array; for (let i = 0; i < ix.length; i += 3) cut('ash', [0, 1, 2].map((k) => [...at.subarray(ix[i + k] * 3, ix[i + k] * 3 + 3)]), material === 'dark' ? 0 : 2); }
  // Frames that stood under the skin, a chassis rail, and plates thrown down round it.
  for (const z of [-2.3, -.7, 1.0, 2.4]) { const h = 1.1 + dice() * .7, l = (dice() - .5) * .8; b.tube('ash', [-1.4, .4, z], [-1.5 + l, h, z + l * .4], .07, { sides: 4 }); b.tube('ash', [1.4, .4, z], [1.45 + l, h * .9, z - l * .3], .07, { sides: 4 }); b.tube('ash', [-1.5 + l, h, z + l * .4], [1.45 + l, h * .9, z - l * .3], .06, { sides: 4 }); }
  for (let i = 0; i < scraps; i++) { const a = i * 2.39996 + dice(), r = 2.8 + 2.6 * dice(), s = .35 + .6 * dice(), t = dice() * 6.28, x = Math.cos(a) * r, z = Math.sin(a) * r * 1.2, p = [0, 1, 2, 3].map((k) => { const u = t + k * 1.571 + (dice() - .5) * .7, w = s * (.6 + .7 * dice()); return [x + Math.cos(u) * w, .06 + dice() * .4 * s, z - Math.sin(u) * w]; }); b.quad('ash', ...p); b.quad('ash', p[3], p[2], p[1], p[0], .4); }
  return b.done();
}
