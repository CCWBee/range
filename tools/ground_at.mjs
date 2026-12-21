// Ground heights for the model scripts: reads [[x, z], ...] as JSON on standard input and writes, for
// each point, [the physics height, the drawn terrain on the desktop, the drawn terrain on the phone,
// 1 on the land side of the coastline]. The drawn terrain is a mesh of 39 m squares (78 m on the
// phone), so it can stand metres off the physics height beside a cliff or a sea wall.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { terrainGeometry } from '../src/world.js';
import { terrainHeight } from '../physics.js';
import { shoreSample } from '../src/shore.js';

// The height of the drawn terrain mesh of one tier at a point.
export function drawnGround(tier) {
  const { geometry, nx, nz, spacing } = terrainGeometry(tier);
  const p = geometry.getAttribute('position');
  const x0 = p.getX(0), z0 = p.getZ(0);
  const y = (i, j) => p.getY(Math.max(0, Math.min(nz - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i)));
  return (x, z) => {
    const i = Math.floor((x - x0) / spacing), j = Math.floor((z - z0) / spacing);
    const u = (x - x0) / spacing - i, v = (z - z0) / spacing - j;
    const a = y(i, j), b = y(i + 1, j), c = y(i, j + 1), d = y(i + 1, j + 1);
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const desktop = drawnGround('desktop'), mobile = drawnGround('mobile');
  const points = JSON.parse(readFileSync(0, 'utf8'));
  console.log(JSON.stringify(points.map(([x, z]) => [terrainHeight(x, z), desktop(x, z), mobile(x, z), shoreSample(x, z).land ? 1 : 0])));
}
