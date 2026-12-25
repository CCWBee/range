// The solid things of a fight that are not aircraft: what stands on the range and lies off it, what is dropped and fired, and
// what flies out of a burst. All of them are made once, before the first frame.
import * as THREE from '../../vendor/three.module.js';
import { seeded } from '../picture/glsl.js';
import { bodyState, hull, openModel } from './enemies.js';
import { MATERIALS, coaster, wreckOf } from './shapes.js';

export async function openThings(base = new URL('./data/', import.meta.url).href) {
  const { manifest, parts } = await openModel(base, 'things'); return { manifest: { ...manifest, materials: { ...manifest.materials, ...MATERIALS } }, parts: { ...parts, practice_ship: coaster(), wreck: wreckOf(parts.target) } };
}

// A model of the pack in this light, with a fire of its own beside it.
function stand({ manifest, parts }, name, state = bodyState()) {
  const g = new THREE.Group(), made = {}; g.name = name; g.userData.state = state; g.visible = false;
  for (const p of parts[name]) { const m = manifest.materials[p.material], mesh = new THREE.Mesh(p.geometry, made[p.material] ||= hull({ colour: m.colour, metal: m.metallic, rough: m.roughness, state })); mesh.renderOrder = 1; g.add(mesh); }
  return g;
}

// How high the ground is drawn at a point: that of the finest piece of land in view, which is not quite the height the simulation uses.
export function drawnGround(land, x, z) {
  let best = null, size = Infinity; for (const { mesh } of land?.drawn || []) { const p = mesh?.material.uniforms.place.value; if (p && p.z < size && x >= p.x && z >= p.y && x < p.x + p.z && z < p.y + p.z) { best = mesh; size = p.z; } }
  if (!best) return null; const { place } = best.material.uniforms, h = best.geometry.attributes.h.array, u = (x - place.value.x) / size * 64, v = (z - place.value.y) / size * 64, i = Math.min(63, Math.floor(u)), j = Math.min(63, Math.floor(v)), a = u - i, b = v - j, k = j * 65 + i;
  return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + 65] * (1 - a) + h[k + 66] * a) * b;
}

export class Bodies {
  constructor(picture, things, { phone = false } = {}) {
    const { scene, finish, jet } = picture, follow = (o) => { if (finish.add && !picture.plainly) finish.add(o, { moves: true }); scene.add(o); return o; }; this.things = things; this.stands = []; this.land = picture.land;
    this.make = (name) => { const g = stand(things, name); scene.add(g); return g; };
    // One bomb is the picture's own spare, already followed; the rest are copies of it. A missile is a copy of one on its rail.
    const bomb = () => { const b = jet.loose.clone(true); b.visible = false; return follow(b); }, rail = jet.rails[0].children[0];
    this.bombs = [jet.loose, bomb(), bomb(), bomb()]; this.missiles = [0, 1].map(() => { const m = rail.clone(true); m.visible = false; return follow(m); });
    // Torn sheet: a few bent plates, no two alike.
    const dice = seeded(5), state = bodyState(), skin = hull({ colour: [.045, .043, .042], metal: .35, rough: .8, state }); this.shards = [];
    const shapes = [0, 1, 2].map(() => {
      const g = new THREE.PlaneGeometry(1.1, .8, 3, 2), at = g.attributes.position; for (let i = 0; i < at.count; i++) at.setXYZ(i, at.getX(i) * (.6 + .8 * dice()), at.getY(i) * (.5 + dice()), (dice() - .5) * .35 + at.getX(i) ** 2 * .5);
      const s = g.toNonIndexed(), back = s.attributes.position.array, n = back.length, both = new Float32Array(n * 2); both.set(back); for (let i = 0; i < n; i += 9) for (let k = 0; k < 9; k++) both[n + i + k] = back[i + (2 - Math.floor(k / 3)) * 3 + k % 3];
      const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(both, 3)); o.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2 / 3 * 2), 2)); o.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(n * 2).fill(255), 3, true)); o.computeVertexNormals(); o.computeBoundingSphere(); return o;
    });
    for (let i = 0; i < (phone ? 10 : 22); i++) { const m = new THREE.Mesh(shapes[i % 3], skin); m.visible = false; m.renderOrder = 1; this.shards.push(follow(m)); }
  }

  // Each target on the ground or at sea gets what stands for it and, for a vehicle, what is left of it.
  begin(targets) { for (const s of this.stands) for (const g of [s.whole, s.wreck]) g?.removeFromParent(); this.stands = targets.map((target) => ({ target, lift: 0, whole: this.make(target.ship ? 'practice_ship' : 'target'), wreck: target.ship ? null : this.make('wreck') })); }

  update({ effects, engagement }, lag, dt) {
    for (const s of this.stands) {
      const { target, whole, wreck } = s;
      // It stands on the ground that is seen, by its highest corner's worth at most.
      if (!target.ship) { const at = target.position, g = drawnGround(this.land, at.x, at.z); if (g !== null) s.lift = Math.max(-1.5, Math.min(1.5, g - target.mesh.position.y)); }
      const m = target.mesh, w = target.wreck; whole.visible = m.visible; whole.position.copy(m.position); whole.position.y += s.lift; whole.quaternion.copy(m.quaternion);
      if (wreck) { wreck.visible = !!w; if (w) { wreck.position.copy(w.position); wreck.position.y += s.lift; wreck.quaternion.copy(m.quaternion); } }
      const { burnt } = whole.userData.state; burnt.value = target.ship && target.destroyed ? Math.min(.85, burnt.value + dt * .12) : 0; if (wreck) wreck.userData.state.embers.value = w ? Math.exp(-(target.respawnTime || 0) * .10) : 0;
    }
    const lay = (pool, list) => pool.forEach((o, i) => { const s = list[i]; o.visible = !!s; if (s) { o.position.copy(s.position); o.quaternion.copy(s.mesh.quaternion); } }); lay(this.bombs, effects.bombs); lay(this.missiles, engagement.missiles);
    let n = 0; for (let i = effects.debris.length - 1; i >= 0 && n < this.shards.length; i--) { const p = effects.debris[i]; if (p.mesh.userData.breakaway) continue; const o = this.shards[n++]; o.visible = true; o.position.copy(p.mesh.position).addScaledVector(p.velocity, -lag); o.quaternion.copy(p.mesh.quaternion); o.scale.copy(p.mesh.scale); }
    for (; n < this.shards.length; n++) this.shards[n].visible = false;
  }
  lift(target) { return this.stands.find((o) => o.target === target)?.lift || 0; }
  // The fire beside a target lights whichever of the two is standing.
  lit(target) { const s = this.stands.find((o) => o.target === target); return s ? [s.whole, s.wreck].filter(Boolean).map((g) => g.userData.state.blaze.value) : []; }
  hide(all = false) { for (const o of [...this.bombs, ...this.missiles, ...this.shards]) o.visible = false; if (all) for (const s of this.stands) for (const g of [s.whole, s.wreck]) if (g) g.visible = false; }
}
