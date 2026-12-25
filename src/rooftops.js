// The height of what is built at a point, for a camera that must not pass through it. The town, the airport and the
// landmarks are merged meshes in world coordinates; each is read into a coarse grid the first time a point falls
// inside its bounds, so a page that never asks pays nothing.
const CELL = 6;
const BUILT = /^(settlement_|mobile_settlement_|coastal_defences|landmark_|jersey_airport$)/;

export class Rooftops {
  constructor(library, tier = 'desktop') {
    this.blocks = [];
    const names = Object.keys(library.manifest?.assets || {}).filter((name) => BUILT.test(name));
    // A library that carries both towns is drawn with the one that belongs to the tier.
    const skip = tier === 'mobile' && names.some((n) => n.startsWith('mobile_')) ? 'settlement_' : 'mobile_';
    for (const name of names) {
      const box = name.startsWith(skip) ? null : library.bounds(name);
      if (box) this.blocks.push({ name, box, grid: null });
    }
    this.library = library;
  }

  // The highest roof over the point, or -Infinity where nothing is built.
  height(x, z) {
    let top = -Infinity;
    for (const block of this.blocks) {
      const { min, max } = block.box;
      if (x < min.x - CELL || x > max.x + CELL || z < min.z - CELL || z > max.z + CELL) continue;
      const grid = (block.grid ||= this.read(block));
      const column = Math.floor((x - min.x) / CELL) + 1, row = Math.floor((z - min.z) / CELL) + 1;
      top = Math.max(top, grid.tops[row * grid.columns + column] ?? -Infinity);
    }
    return top;
  }

  // Every triangle raises the cells its outline covers, and their neighbours, to its highest corner.
  // A library that brings the grids already made is spared the reading.
  read({ name, box }) {
    const made = this.library.roofs?.(name); if (made) return made;
    const columns = Math.ceil((box.max.x - box.min.x) / CELL) + 3, rows = Math.ceil((box.max.z - box.min.z) / CELL) + 3;
    const tops = new Float32Array(columns * rows).fill(-Infinity);
    for (const { geometry } of this.library.parts(name)) {
      const at = geometry.attributes.position, index = geometry.index, count = index ? index.count : at.count;
      for (let i = 0; i < count; i += 3) {
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y = -Infinity;
        for (let k = 0; k < 3; k++) {
          const v = index ? index.getX(i + k) : i + k, px = at.getX(v), pz = at.getZ(v);
          x0 = Math.min(x0, px); x1 = Math.max(x1, px); z0 = Math.min(z0, pz); z1 = Math.max(z1, pz); y = Math.max(y, at.getY(v));
        }
        const c0 = Math.max(0, Math.floor((x0 - box.min.x) / CELL)), c1 = Math.min(columns - 1, Math.floor((x1 - box.min.x) / CELL) + 2);
        const r0 = Math.max(0, Math.floor((z0 - box.min.z) / CELL)), r1 = Math.min(rows - 1, Math.floor((z1 - box.min.z) / CELL) + 2);
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (y > tops[r * columns + c]) tops[r * columns + c] = y;
      }
    }
    return { columns, tops };
  }
}
