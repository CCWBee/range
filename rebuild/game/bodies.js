// The solid things of a fight that are not aircraft: what stands on the range and lies off it, what is dropped and fired, and
// what flies out of a burst. All of them are made once, before the first frame.
import * as THREE from '../../vendor/three.module.js';
import { seeded } from '../picture/glsl.js';
import { bodyState, hull, openModel } from './enemies.js';
import { MATERIALS, coaster, wreckOf } from './shapes.js';
import { stand as standOn } from '../../src/convoy.js';
import { STORE_RELOAD } from '../../src/effects.js';
import { BRIMSTONE } from '../../src/engagement.js';

const _at = new THREE.Vector3(), _set = new THREE.Quaternion(), _heading = new THREE.Vector3();

export async function openThings(base = new URL('./data/', import.meta.url).href) {
  const { manifest, parts } = await openModel(base, 'things'); return { manifest: { ...manifest, materials: { ...manifest.materials, ...MATERIALS } }, parts: { ...parts, practice_ship: coaster(), wreck: wreckOf(parts.target) } };
}

// A model of the pack in this light, with a fire of its own beside it.
function stand({ manifest, parts }, name, state = bodyState()) {
  const g = new THREE.Group(), made = {}; g.name = name; g.userData.state = state; g.visible = false;
  for (const p of parts[name]) { const m = manifest.materials[p.material], mesh = new THREE.Mesh(p.geometry, made[p.material] ||= hull({ colour: m.colour, metal: m.metallic, rough: m.roughness, state })); mesh.renderOrder = 1; g.add(mesh); }
  return g;
}

// How high a piece of land is drawn at a place: `h` is its 65 by 65 heights, u and v run from 0 to 64 across it, and it is drawn in
// squares of `step`, each cut in two from its near corner on the right to its far one on the left.
export function drawnHeight(h, step, u, v) {
  const i = Math.min(64 - step, Math.floor(u / step) * step), j = Math.min(64 - step, Math.floor(v / step) * step), a = (u - i) / step, b = (v - j) / step, k = j * 65 + i;
  const right = h[k + step], far = h[k + 65 * step];
  if (a + b <= 1) return h[k] + (right - h[k]) * a + (far - h[k]) * b;
  const last = h[k + 65 * step + step]; return last + (far - last) * (1 - a) + (right - last) * (1 - b);
}
// The pieces of land in view that lie under a square reaching `reach` each way from a point, into `out`.
export function drawnOver(land, x, z, reach, out = []) {
  out.length = 0; for (const t of land?.drawn || []) { const p = t.mesh?.material.uniforms.place.value; if (p && x + reach >= p.x && x - reach < p.x + p.z && z + reach >= p.y && z - reach < p.y + p.z) out.push(t); } return out;
}
// How high the ground is drawn at a point: that of the finest piece of land in view, which is not quite the height the simulation uses. Whoever asks at many
// points close together may hand in the pieces that lie under them all.
export function drawnGround(land, x, z, among = land?.drawn) {
  let best = null, size = Infinity; for (const { mesh } of among || []) { const p = mesh?.material.uniforms.place.value; if (p && p.z < size && x >= p.x && z >= p.y && x < p.x + p.z && z < p.y + p.z) { best = mesh; size = p.z; } }
  if (!best) return null; const at = best.material.uniforms.place.value, face = best.geometry.index;
  return drawnHeight(best.geometry.attributes.h.array, face === land.rough ? (land.coarse ? 4 : 2) : face === land.middle ? 2 : 1, (x - at.x) / size * 64, (z - at.y) / size * 64);
}

export class Bodies {
  constructor(picture, things, { phone = false } = {}) {
    const { scene, finish, jet } = picture, follow = (o) => { if (finish.add && !picture.plainly) finish.add(o, { moves: true }); scene.add(o); return o; }; this.things = things; this.stands = []; this.land = picture.land;
    this.make = (name) => { const g = stand(things, name); scene.add(g); return g; };
    // The first Brimstone already has a camera track. The air-to-air pair use the model on the rail.
    const bomb = () => { const b = jet.loose.clone(true); b.visible = false; return follow(b); }, rail = jet.rails[0].children[0];
    // As many as can be in the air at once: the racks refill while those already away are still flying.
    this.bombs = Array.from({ length: jet.stores.length * Math.ceil(BRIMSTONE.life / STORE_RELOAD) }, (_, i) => (i ? bomb() : jet.loose)); this.missiles = [0, 1].map(() => { const m = rail.clone(true); m.visible = false; return follow(m); });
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
      const m = target.mesh, w = target.wreck; whole.visible = m.visible; whole.position.copy(m.position); whole.quaternion.copy(m.quaternion);
      // It stands with its wheels on the ground that is seen.
      if (!target.ship) {
        const ahead = _heading.set(0, 0, -1).applyQuaternion(m.quaternion);
        if (standOn((x, z) => drawnGround(this.land, x, z), m.position.x, m.position.z, Math.atan2(-ahead.x, -ahead.z), _at, _set)) { s.lift = Math.max(-6, Math.min(6, _at.y - m.position.y)); s.set = (s.set || new THREE.Quaternion()).copy(_set); }
        whole.position.y += s.lift; if (s.set) whole.quaternion.copy(s.set);
      }
      if (wreck) { wreck.visible = !!w; if (w) { wreck.position.copy(whole.position); wreck.quaternion.copy(whole.quaternion); } }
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
