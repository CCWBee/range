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
