// How one lamp of lights.json looks from a point. Any renderer can copy the arithmetic into its shader.

const RAD = Math.PI / 180;

/** Every lamp of the table that is on, as plain objects. */
export function lampsOf(table, { all = false } = {}) {
  const col = Object.fromEntries(table.columns.map((name, i) => [name, i]));
  return table.rows.map((r) => ({
    kind: table.kinds[r[col.kind]], x: r[col.x], y: r[col.y], z: r[col.z], yaw: r[col.yaw],
    front: table.palette[r[col.front]] ?? null, back: table.palette[r[col.back]] ?? null, angle: r[col.angle], mast: r[col.mast],
  })).filter((lamp) => all || lamp.kind.on);
}

/** Candela and colour towards `eye` ([x, y, z]) at `time` seconds. Divide by distance squared for illuminance. */
export function lampSeen(lamp, eye, time = 0) {
  const { kind } = lamp, dx = eye[0] - lamp.x, dy = eye[1] - lamp.y, dz = eye[2] - lamp.z;
  const flat = Math.hypot(dx, dz), up = Math.atan2(dy, flat) / RAD;
  if (kind.flash && ((time / kind.flash[0]) % 1) >= kind.flash[1]) return { candela: 0, rgb: [0, 0, 0] };
  // Across and along the way the lamp faces.
  const s = Math.sin(lamp.yaw * RAD), c = -Math.cos(lamp.yaw * RAD);
  const ahead = dx * s + dz * c, side = Math.atan2(-dx * c + dz * s, Math.abs(ahead)) / RAD;
  let candela = kind.omni, colour = lamp.front;
  if (kind.name === 'slope') {
    if (ahead <= 0) return { candela: 0, rgb: [0, 0, 0] };
    // White above the unit's angle, red below it, changing over three minutes of arc.
    const white = Math.min(1, Math.max(0, (up - lamp.angle) / .05 + .5)), [peak, across, high] = kind.beam;
    candela = peak * Math.exp(-Math.LN2 * ((side / across) ** 2 + ((up - 3) / high) ** 2));
    return { candela, rgb: lamp.front.rgb.map((v, i) => v * white + lamp.back.rgb[i] * (1 - white) * .6) };
  }
  if (kind.beam) {
    colour = ahead >= 0 ? lamp.front : lamp.back;
    const [peak, across, high, tilt] = kind.beam;
    if (colour) candela += peak * Math.exp(-Math.LN2 * ((side / across) ** 2 + ((up - tilt) / high) ** 2));
    else colour = lamp.front, candela = kind.omni;
  }
  return { candela, rgb: colour.rgb };
}
