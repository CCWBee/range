// The Westland Wyvern assembled from the library: the skin, the control surfaces, the undercarriage with its
// doors, two propellers that blur as they turn, the stores and the lamps. Hinges come from the library's
// pivots table and the mounts from WYVERN_MOUNTS; both are plain figures in the body frame.
import * as THREE from '../vendor/three.module.js';
import { inject } from './loader.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;

// Metres in the body frame, printed by `python tools/model_wyvern.py --report`.
export const WYVERN_MOUNTS = {
  // Four stations under each outer wing with two rounds to a station. The lower rounds go first, from outboard in.
  rockets: [[4.68, -0.847, -0.02], [4.18, -0.906, -0.02], [3.68, -0.965, -0.02], [3.18, -1.024, -0.02],
    [4.68, -0.602, -0.02], [4.18, -0.661, -0.02], [3.68, -0.72, -0.02], [3.18, -0.779, -0.02]]
    .flatMap(([x, y, z]) => [[-x, y, z], [x, y, z]]),
  torpedo: [0, -1.045, 0.18],
  lamps: { tip: [6.52, -0.181, -0.40], tail: [0, 0.25, 7.40] },
  propeller: { radius: 1.98, front: -4.92, rear: -4.43 },
};

const TYRE = 0.31;                                     // metres, the radius the flight model's wheels spin at
const LEGS = ['t', 'l', 'r'];                          // in the order of the airframe's wheel contacts
const part = (v, a, b) => clamp((v - a) / (b - a), 0, 1);
const eased = (t) => t * t * (3 - 2 * t);

// How far each part of the undercarriage has gone, 0 stowed to 1 down, for the flight model's one figure: the
// doors are open before a leg passes them, and the flaps run out over the whole travel.
export function gearStages(position) {
  return { doors: eased(part(position, 0, 0.3)), legs: eased(part(position, 0.2, 1)), flaps: eased(clamp(position, 0, 1)) };
}

// Radians a second of either propeller, from a slow idle to a thousand turns a minute.
export const propellerRate = (spool) => 9 + 96 * clamp(spool, 0, 1);

// The angle a blade smears over, which is what the eye keeps of it: none while the blades can be followed, the whole
// quarter turn between blades once they cannot.
export const bladeSmear = (rate) => Math.PI / 2 * eased(part(rate, 11, 46));
export const BLADES_UNTIL = 0.10;

const DISC_COMMON = `#include <common>
varying vec2 at;
uniform float smear, turn, way;
const float QUARTER=1.5707963;
float half_(float r){                 // half the angle a blade covers at a radius
 float chord=mix(.15,.31,smoothstep(.45,1.2,r))*(1.-.9*smoothstep(1.80,1.98,r));
 return chord*.86/(2.*r);
}
float covered(float d,float h){return max(0.,min(d+smear*.5,h)-max(d-smear*.5,-h))/max(smear,1e-3);}
`;
const DISC_PAINT = `#include <map_fragment>
{
 float r=length(at);
 if(r>1.98||r<.38)discard;
 float a=atan(at.x,at.y)*way-turn;
 float d=mod(a+QUARTER*.5,QUARTER)-QUARTER*.5;
 float h=half_(r);
 float c=covered(d,h)+covered(d-QUARTER,h)+covered(d+QUARTER,h);
 float tip=smoothstep(1.785,1.80,r);
 // The yellow counts for more than its share of the smear, and never for more than a solid blade.
 diffuseColor=vec4(mix(vec3(.018,.019,.021),vec3(.42,.27,.035),tip),min(1.,c*(1.+tip*.6))*smoothstep(.38,.44,r));
}`;

// The same kind of paint as the blades, so the disc takes the sun, sky and haze as the blades it stands in for do.
function discMaterial(uniforms) {
  const material = new THREE.MeshStandardMaterial({
    name: 'wyvern_disc', roughness: 0.55, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = inject(shader.vertexShader, [
      ['#include <common>', '#include <common>\nvarying vec2 at;'],
      ['#include <begin_vertex>', '#include <begin_vertex>\nat=position.xy;'],
    ], 'propeller disc vertex shader');
    shader.fragmentShader = inject(shader.fragmentShader, [
      ['#include <common>', DISC_COMMON], ['#include <map_fragment>', DISC_PAINT],
    ], 'propeller disc fragment shader');
  };
  return material;
}

export class WyvernModel {
  // `lamp(colour, position, size, parent)` adds a glow and returns its material.
  constructor(library, lamp) {
    this.library = library;
    this.root = new THREE.Group();
    this.hinges = {};
    this.build('wyvern_body');
    this.glass();
    for (const side of ['l', 'r']) {
      for (const name of ['aileron', 'flap_in', 'flap_out', 'elevator', 'door', 'pivot_door', 'tail_door']) this.hinge(`wyvern_${name}_${side}`);
    }
    this.hinge('wyvern_rudder');
    this.legs = LEGS.map((tag) => this.leg(tag));
    this.propellers();
    this.stores();
    const { tip: [x, y, z], tail } = WYVERN_MOUNTS.lamps;
    this.lamps = [lamp(0xff2a1e, [-x, y, z], 0.5, this.root), lamp(0x24ff62, [x, y, z], 0.5, this.root), lamp(0xfff2dc, tail, 0.4, this.root)];
  }

  build(name, parent = this.root) {
    const group = this.library.asset(name);
    group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    parent.add(group);
    return group;
  }

  // A group at the part's hinge, holding it.
  hinge(name, parent = this.root, origin = null) {
    const pivot = this.library.pivot(name);
    const group = new THREE.Group();
    group.position.copy(pivot.point);
    if (origin) group.position.sub(origin);
    parent.add(group);
    this.build(name, group);
    return this.hinges[name] = { group, axis: pivot.axis, range: pivot.range, point: pivot.point, home: group.position.clone() };
  }

  turn(name, angle) { const h = this.hinges[name]; h.group.quaternion.setFromAxisAngle(h.axis, angle); }

  glass() {
    const glass = this.library.materials.wyvern_glass;
    Object.assign(glass, { transparent: true, opacity: 0.42, envMapIntensity: 1.2, depthWrite: false, side: THREE.FrontSide });
    this.build('wyvern_canopy').traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = false; });
  }

  // Leg, sliding half and wheel, one inside the other.
  leg(tag) {
    const upper = this.hinge(`wyvern_leg_${tag}`);
    const slider = this.hinge(`wyvern_slider_${tag}`, upper.group, upper.point);
    const wheel = this.hinge(`wyvern_wheel_${tag}`, slider.group, slider.point);
    const box = this.library.bounds(`wyvern_wheel_${tag}`);
    return { upper, slider, wheel, radius: (box.max.y - box.min.y) / 2, name: `wyvern_leg_${tag}` };
  }

  propellers() {
    const { radius } = WYVERN_MOUNTS.propeller, sheet = new THREE.PlaneGeometry(radius * 2, radius * 2);
    // The front one turns clockwise seen from behind, the rear one the other way.
    this.props = [['wyvern_prop_front', 1], ['wyvern_prop_rear', -1]].map(([name, way]) => {
      const { group } = this.hinge(name);
      const blades = group.children[0];
      const blur = { smear: { value: 0 }, turn: { value: 0 }, way: { value: way } };
      const disc = new THREE.Mesh(sheet, discMaterial(blur));
      disc.position.copy(group.position);
      disc.frustumCulled = false;                      // keeps the disc out of the outline the HUD's labels avoid
      disc.visible = false;
      this.root.add(disc);
      return { name, way, group, blades, disc, blur, angle: 0 };
    });
    // The spinner's halves stay when the blades give way to the disc: the blades are everything beyond them.
    for (const p of this.props) this.split(p);
  }

  // Cut a propeller's one mesh into its boss and its blades, which are drawn as ranges of the same buffers.
  split(p) {
    p.boss = []; p.blade = [];
    p.blades.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const at = mesh.geometry.getAttribute('position'), index = mesh.geometry.getIndex();
      const inner = [], outer = [];
      for (let i = 0; i < index.count; i += 3) {
        const corners = [0, 1, 2].map((k) => index.getX(i + k));
        const far = Math.max(...corners.map((k) => Math.hypot(at.getX(k), at.getY(k))));
        (far > 0.54 ? outer : inner).push(...corners);
      }
      const geometry = mesh.geometry.clone();
      geometry.setIndex([...inner, ...outer]);
      geometry.clearGroups();
      mesh.geometry = geometry;
      p.blade.push({ geometry, boss: inner.length, all: inner.length + outer.length });
    });
  }

  stores() {
    this.rounds = WYVERN_MOUNTS.rockets.map((at) => new THREE.Matrix4().makeTranslation(...at));
    this.gone = new Set();
    this.rockets = this.library.parts('rp3').map(({ geometry, material }) => {
      // A material of their own: one shared by instanced and single meshes changes program at every switch between them.
      const mesh = new THREE.InstancedMesh(geometry, material.clone(), this.rounds.length);
      mesh.castShadow = mesh.receiveShadow = true;
      this.root.add(mesh);
      return mesh;
    });
    this.hang();
    this.torpedo = this.build('torpedo17');
    this.torpedo.position.set(...WYVERN_MOUNTS.torpedo);
  }

  // The rounds still on their rails, packed to the front of the instances.
  hang() {
    const left = this.rounds.filter((_, i) => !this.gone.has(i));
    for (const mesh of this.rockets) {
      left.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.count = left.length;
      mesh.visible = left.length > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = null;
    }
  }

  releaseRocket(index) {
    this.gone.add(index); this.hang();
    return this.root.localToWorld(V3(...WYVERN_MOUNTS.rockets[index]));
  }

  resetRockets() { this.gone.clear(); this.hang(); }
  releaseTorpedo() { this.torpedo.visible = false; return this.torpedo.getWorldPosition(V3()); }
  resetTorpedo() { this.torpedo.visible = true; }

  update(dt, flight) {
    const { elevon, aileron, rudderAngle } = flight;
    // Positive lowers a trailing edge, and swings the rudder's to the right.
    this.turn('wyvern_aileron_l', aileron); this.turn('wyvern_aileron_r', -aileron);
    this.turn('wyvern_elevator_l', elevon); this.turn('wyvern_elevator_r', elevon);
    this.turn('wyvern_rudder', -rudderAngle);

    const stage = gearStages(flight.gearPosition);
    for (const side of ['l', 'r']) {
      for (const name of ['flap_in', 'flap_out']) this.turn(`wyvern_${name}_${side}`, this.hinges[`wyvern_${name}_${side}`].range[1] * stage.flaps);
      for (const name of ['door', 'pivot_door', 'tail_door']) this.turn(`wyvern_${name}_${side}`, this.hinges[`wyvern_${name}_${side}`].range[1] * stage.doors);
    }
    this.legs.forEach(({ upper, slider, wheel, radius, name }, i) => {
      // A main leg carries the door that closes the wing under it, so it is always drawn; what lies behind doors is not.
      const out = flight.gearPosition > 0.005;
      slider.group.visible = out;
      upper.group.visible = out || i > 0;
      this.turn(name, upper.range[0] * (1 - stage.legs));
      // The lower half runs up the leg until the tyre stands where the flight model has the ground.
      const travel = clamp(flight.legs[i].compression * 0.35, 0, slider.range[1] * slider.axis.y);
      slider.group.position.copy(slider.home).addScaledVector(slider.axis, travel / slider.axis.y);
      // Rolling forwards, the top of the tyre goes towards the nose. The flight model's figure is for its own tyre.
      wheel.group.rotation.x -= flight.legs[i].spin * TYRE / radius * dt;
      if (i === 0) slider.group.rotation.y = flight.surfaces.steering * stage.legs;
    });

    const rate = flight.crashed ? 0 : propellerRate(flight.spool), smear = bladeSmear(rate);
    for (const p of this.props) {
      p.angle = (p.angle + rate * dt) % (Math.PI * 2);
      this.turn(p.name, p.angle);
      const blurred = smear > BLADES_UNTIL;
      p.disc.visible = blurred;
      for (const { geometry, boss, all } of p.blade) geometry.setDrawRange(0, blurred ? boss : all);
      p.blur.smear.value = smear;
      p.blur.turn.value = p.angle + (p.way < 0 ? Math.PI / 4 : 0);
    }
    for (const lamp of this.lamps) lamp.uniforms.strength.value = 0.85;
  }
}
