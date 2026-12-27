// Reference readers and rules for the shared town data: plain functions with no renderer in them. A shader version
// has to give the same answers; tools/test_shared_town.mjs holds these to the packed files.

const READ = { f32: ['getFloat32', 4], u32: ['getUint32', 4], i32: ['getInt32', 4], u16: ['getUint16', 2], i16: ['getInt16', 2], u8: ['getUint8', 1], i8: ['getInt8', 1] };

// One column of a packed table as numbers in the field's own unit. `raw` leaves whole numbers unscaled.
export function column(meta, buffer, name, raw = false) {
  const field = meta.fields.find((f) => f.name === name);
  if (!field) throw new Error(`no field ${name}`);
  const view = new DataView(buffer), [get, size] = READ[field.type], out = new Float64Array(meta.count * field.count);
  for (let i = 0; i < meta.count; i++) for (let k = 0; k < field.count; k++) {
    out[i * field.count + k] = view[get](i * meta.stride + field.offset + k * size, true) * (raw ? 1 : field.scale);
  }
  return out;
}

export function halfToFloat(h) {
  const sign = h & 0x8000 ? -1 : 1, e = h >> 10 & 31, m = h & 1023;
  return sign * (e === 0 ? m * 2 ** -24 : e === 31 ? (m ? NaN : Infinity) : (1 + m / 1024) * 2 ** (e - 15));
}

// Illuminance in lux at a place, read the way a shader does: page index, then a filtered read inside the page.
export function lightAt(meta, buffer, x, z) {
  const u = (x - meta.origin[0]) / meta.step, v = (z - meta.origin[1]) / meta.step;
  const [across, down] = meta.index.size, i = Math.floor(u / meta.inner), j = Math.floor(v / meta.inner);
  if (i < 0 || j < 0 || i >= across || j >= down) return 0;
  const page = new Uint16Array(buffer, meta.index.offset, across * down)[j * across + i];
  if (page === meta.index.none) return 0;
  const [wide, tall] = meta.atlas.size, texels = new Uint16Array(buffer, meta.atlas.offset, wide * tall);
  const a = u - i * meta.inner + 1 - 0.5, b = v - j * meta.inner + 1 - 0.5; // one texel of border
  const a0 = Math.floor(a), b0 = Math.floor(b), fa = a - a0, fb = b - b0;
  const at = (p, q) => halfToFloat(texels[(Math.floor(page / meta.atlas.across) * meta.page + q) * wide + page % meta.atlas.across * meta.page + p]);
  return (at(a0, b0) * (1 - fa) + at(a0 + 1, b0) * fa) * (1 - fb) + (at(a0, b0 + 1) * (1 - fa) + at(a0 + 1, b0 + 1) * fa) * fb;
}

const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---- Windows ----

export function hash(seed, a, b) {
  let h = (seed ^ Math.imul(a, 0x85EBCA6B) ^ Math.imul(b, 0xC2B2AE35)) >>> 0;
  h = Math.imul(h ^ h >>> 15, 0x2C1B3C6D);
  h = Math.imul(h ^ h >>> 12, 0x297A2D39);
  return (h ^ h >>> 15) >>> 0;
}

// The light of one window in pane units, 0 when the room is dark. A room is two windows wide.
export function pane(b, storey, columnAt) {
  const h = hash(b.seed, storey, columnAt >> 1);
  if ((h & 255) >= (storey ? b.lit : b.lit0)) return 0;
  return 1 + ((storey ? b.level : b.level0) * (80 + (h >>> 8 & 127)) >> 7);
}

// Where a room sits on the lamp colour ramp.
export function warmth(b, storey, columnAt) {
  return Math.max(0, Math.min(1, b.warmth + b.spread * ((hash(b.seed, storey, columnAt >> 1) >>> 15 & 255) / 127.5 - 1)));
}

// How far each of the three forms counts at a distance; they always sum to 1.
export function forms(distance, merge) {
  const storeys = smooth(...merge.panes, distance), glow = smooth(...merge.storeys, distance);
  return { panes: 1 - storeys, storeys: storeys * (1 - glow), glow: storeys * glow };
}

// Luminance in candela per square metre at a place on the wall: `along` metres round the outside wall and `up`
// metres above the ground. Integrated over the wall it is the building's light at every distance.
export function wallLight(b, along, up, distance, merge, unit) {
  if (!b.columns || along < 0 || along >= b.wall || up < 0 || up >= b.height) return 0;
  const bay = b.wall / b.columns, rise = b.height / b.storeys, f = forms(distance, merge);
  const column = Math.min(b.columns - 1, Math.floor(along / bay)), storey = Math.min(b.storeys - 1, Math.floor(up / rise));
  const u = along / bay - column, v = up / rise - storey;
  let light = f.glow * b.glow / (b.wall * b.height);
  // Openings lie from a third of the way up a storey to four fifths, and take the middle two fifths of a bay.
  if (v < .32 || v >= .8) return light * unit;
  // A band is brighter and dimmer along its length, four columns or so to a wave. The waves are whole ones round the
  // wall, so the storey's total is what it was.
  const waves = Math.max(1, b.columns >> 2), phase = (hash(b.seed, storey, 65536) & 1023) / 1024;
  light += f.storeys * b.storeyLight[storey] / (b.wall * rise * .48) * (1 + .8 * Math.cos(2 * Math.PI * (waves * along / b.wall + phase)));
  if (f.panes && u >= .3 && u < .7) light += f.panes * pane(b, storey, column) / (bay * .4 * rise * .48);
  return light * unit;
}

// A building's far glow as one point: its mean intensity in candela over every level direction. Light leaving a wall
// falls off with the cosine, which averages 1/pi right round.
export const glowIntensity = (b, unit) => b.glow * unit / Math.PI;

// ---- Traffic ----

// Where a car is at a time in seconds: [x, y, z, heading]. `paths` is the table as floats, four to a texel, and a car
// has the start, count and phase of its row. Nothing is remembered from one frame to the next.
export function carAt(car, paths, step, seconds) {
  let s = (car.phase * car.count + seconds / step) % car.count;
  if (s < 0) s += car.count;
  const i = Math.min(Math.floor(s), car.count - 1), f = s - i, a = (car.start + i) * 4, b = (car.start + (i + 1) % car.count) * 4;
  const mix = (k) => paths[a + k] * (1 - f) + paths[b + k] * f;
  let turn = paths[b + 3] - paths[a + 3];
  turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
  return [mix(0), mix(1), mix(2), paths[a + 3] + turn * f];
}

// ---- Lights for shipping ----

// Whether a light with this cycle of seconds lit, dark, lit, dark is lit. An empty cycle burns steadily.
export function lit(cycle, seconds) {
  const period = cycle.reduce((a, b) => a + b, 0);
  if (!period) return true;
  let t = (seconds % period + period) % period;
  for (let i = 0; i < cycle.length; i++) { if (t < cycle[i]) return i % 2 === 0; t -= cycle[i]; }
  return false;
}

// What an eye at (x, z) sees of a light: { rgb, candela } of the sector it stands in when that is lit, or null.
export function seaLight(light, x, z, seconds) {
  const angle = Math.atan2(z - light.position[2], x - light.position[0]), turn = 2 * Math.PI;
  for (const s of light.sectors) {
    if (s.from !== undefined && ((angle - s.from) % turn + turn) % turn > s.sweep) continue;
    if (lit(s.cycle, seconds + light.offset)) return { rgb: s.rgb, candela: s.candela };
  }
  return null;
}

// Where the streak of a lamp lies on the water for an eye, or null. `s.near` and `s.far` hold, for sixteen ways from
// the lamp, the stretch of open water that way. The streak's middle is the mirror point, moved onto that stretch when
// it falls short of it or beyond; `point` is the middle and `from` and `to` are the metres from the lamp, towards the
// eye, over which to draw it. Null when that way has no water, when the water starts behind the eye, or when it ends
// before the nearest part of the streak (0.55 of the mirror distance). A streak moved out to the water keeps the
// length its mirror point gives it, so that a lamp set well back does not throw a long bar. `into` is an answer to write over.
export function streakAt(s, sea, eye, into = { point: [0, 0, 0], from: 0, to: 0 }) {
  const dx = eye[0] - s.x, dz = eye[2] - s.z, way = Math.sqrt(dx * dx + dz * dz), up = eye[1] - sea;
  if (up <= 0 || way === 0) return null;
  const k = Math.round(Math.atan2(dz, dx) / (Math.PI / 8)) & 15, near = s.near[k], far = s.far[k], mirror = s.height / (s.height + up) * way;
  if (!far || near >= way || far < .55 * mirror) return null;
  const d = Math.max(near, Math.min(far, way, mirror));
  into.point[0] = s.x + dx / way * d; into.point[1] = sea; into.point[2] = s.z + dz / way * d;
  into.from = Math.max(near, .55 * d); into.to = Math.min(far, way, d + .9 * Math.min(d, mirror) + 14); return into;
}
