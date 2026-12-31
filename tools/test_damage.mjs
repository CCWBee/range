// One damage model for every store. Run: node tools/test_damage.mjs (chained from test_flight.mjs).
// Rounds, rockets, missiles, Brimstones, torpedoes and falling wrecks all take hit points through the
// same call, on targets in the air, on the ground and at sea, so the bar over a target means the same
// whatever was fired at it.
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { Flight, groundHeight } from '../physics.js';
import { Effects } from '../src/effects.js';
import { Engagement } from '../src/engagement.js';
import { STORES, blastDamage, targetRadius } from '../src/damage.js';
import { JERSEY } from '../src/jersey.js';

const V3 = (...v) => new THREE.Vector3(...v), dt = 1 / 120;
const pass = (name, data = {}) => console.log('PASS', name, JSON.stringify(data));
function world(airframe = 'wyvern') {
  const scene = new THREE.Scene(), library = { has: () => true, asset: () => new THREE.Group() };
  const effects = new Effects(library, scene, new THREE.PlaneGeometry(1, 1), null);
  const flight = new Flight(); flight.airframe = airframe; flight.reset();
  flight.position.set(0, 2000, 3000); flight.onGround = flight.grounded = false; flight.gear = false;
  const at = () => flight.position.clone();
  const engagement = new Engagement(library, scene, effects, { resetMissiles() {}, resetRockets() {}, releaseRocket: at, releaseMissile: at }, null);
  const [mig, bear, hind] = engagement.airTargets, pad = effects.targets.find((t) => !t.ship), ship = effects.targets.find((t) => t.ship);
  return { effects, engagement, flight, targets: { mig, bear, hind, pad, ship } };
}

// A rocket flown into a target through the engagement's own step, `offset` metres to its side.
function rocketAt(w, target, offset = 0) {
  // Air targets hold still for the shot: the traffic's own route would carry them off.
  if (target.kind === 'air') target.route = { ...target.route, radius: 0, rate: 0, phase: 0, centre: target.position.toArray() };
  const from = target.position.clone().add(V3(offset, target.kind === 'air' ? 0 : 1.5, 30));
  const mesh = new THREE.Group(); mesh.position.copy(from);
  w.engagement.missiles.push({ mesh, position: mesh.position, velocity: V3(0, 0, -400), age: 2, rocket: true, trail: 0 });
  for (let i = 0; i < 60 && w.engagement.missiles.length; i++) w.engagement.update(dt, w.flight, null);
}

{
  // Direct hits: the number it takes is hit points over damage, for every store on every target.
  const report = {};
  for (const store of ['round', 'rocket', 'missile', 'brimstone', 'torpedo']) {
    report[store] = {};
    for (const name of ['mig', 'bear', 'hind', 'pad', 'ship']) {
      const w = world(), target = w.targets[name];
      let hits = 0;
      while (!target.destroyed && hits < 50) {
        const before = target.hp;
        if (store === 'round') w.effects.damage(target, STORES.round.damage, target.position);
        else w.effects.detonate(store, target.position, target);
        hits++;
        assert.equal(target.hp, Math.max(0, before - STORES[store].damage), `${store} on ${name} takes its own damage once`);
        assert.equal(target.destroyed, target.hp === 0, `${name} dies when its bar is empty and not before`);
      }
      assert.equal(hits, Math.ceil(target.maxHp / STORES[store].damage), `${store} on ${name}`);
      assert.equal(w.effects.killEvents.length, 1, 'one kill, once');
      report[store][name] = hits;
    }
  }
  pass('direct hits to kill, by store and target', report);
}
{
  // A flown rocket on each kind of target, and the same rocket at the same target through the guns' bar.
  for (const name of ['mig', 'bear', 'pad', 'ship']) {
    const w = world(), target = w.targets[name];
    rocketAt(w, target);
    assert.equal(target.hp, Math.max(0, target.maxHp - STORES.rocket.damage), `a rocket takes six from the ${name}: ${target.hp}`);
  }
  const w = world(), { ship } = w.targets;
  rocketAt(w, ship);
  assert(!ship.destroyed && ship.hp === 6, 'one rocket does not sink the coaster, and its bar shows half');
  for (let i = 0; i < 6; i++) w.effects.damage(ship, STORES.round.damage, ship.position);
  assert(ship.destroyed, 'six rounds finish what the rocket started');
  pass('a rocket hurts by hit points in the air, on the ground and at sea', { coasterAfterOne: 6 });
}
{
  // Near misses: full at the target's edge, falling to nothing, and never more than a hit.
  for (const [name, store] of Object.entries(STORES)) {
    let last = Infinity;
    for (let d = 0; d < 80; d += 0.5) {
      const amount = blastDamage(store, d, 3.8);
      assert(amount <= last && amount <= store.damage && amount >= 0, `${name} at ${d} m`);
      last = amount;
    }
    assert.equal(last, 0, `${name}'s blast ends`);
  }
  const near = (store, name, offset) => {
    const w = world(), target = w.targets[name];
    w.effects.detonate(store, target.position.clone().add(V3(offset, 0, 0)));
    return target.maxHp - target.hp;
  };
  assert.equal(near('brimstone', 'pad', 8), 3, 'a Brimstone 8 m from a range vehicle destroys it');
  assert(near('rocket', 'pad', 15) > 0 && near('rocket', 'pad', 15) < 3, 'a rocket 15 m off damages it');
  assert.equal(near('rocket', 'pad', 25), 0, 'and 25 m off does nothing');
  assert(near('brimstone', 'mig', 10) > 0, 'a blast reaches an aircraft as it reaches a vehicle');
  assert(targetRadius({ ship: true }) > targetRadius({ kind: 'air' }));
  // Two near misses add up.
  const w = world(), { pad } = w.targets, beside = pad.position.clone().add(V3(14, 0, 0));
  w.effects.detonate('rocket', beside); assert(!pad.destroyed && pad.hp < 3);
  w.effects.detonate('rocket', beside); assert(pad.destroyed, 'the second near miss kills it');
  pass('blast falls with distance and near misses add up', { rocketAt15m: +near('rocket', 'pad', 15).toFixed(2) });
}
{
  // An explosion on its own is a picture: only a store takes hit points.
  const w = world(), { pad, ship } = w.targets;
  w.effects.explosion(pad.position, 1.3); w.effects.explosion(ship.position, 1.3);
  assert(pad.hp === 3 && ship.hp === 12, 'a drawn explosion hurts nothing');
  // A missile that strikes the ground goes off there; one whose life runs out does not.
  const strike = (position, velocity, age) => {
    const mesh = new THREE.Group(); mesh.position.copy(position);
    w.effects.blasts.length = 0;
    w.engagement.missiles.push({ mesh, position: mesh.position, velocity, age, target: null, trail: 0 });
    for (let i = 0; i < 30 && w.engagement.missiles.length; i++) w.engagement.update(dt, w.flight, null);
    assert.equal(w.engagement.missiles.length, 0); return w.effects.blasts.length;
  };
  assert.equal(strike(V3(6000, JERSEY.seaLevel + 5, -4000), V3(0, -300, -10), 8), 1, 'a missile into the sea goes off');
  assert.equal(strike(V3(6000, 2500, 4000), V3(0, 0, -300), 35.95), 0, 'a spent one falls silent');
  // The falling MiG is wreckage where it lands, and hurts by the same rule.
  const v = world(), mig = v.targets.mig, under = v.targets.pad;
  v.effects.damage(mig, 99, mig.position);
  mig.position.copy(under.position).add(V3(8, 6, 0)); mig.fall.set(0, -60, 0);
  for (let i = 0; i < 60 && !mig.impacted; i++) v.engagement.update(dt, v.flight, null);
  assert(mig.impacted && under.destroyed, 'an aircraft that comes down on a range vehicle destroys it');
  pass('explosions alone hurt nothing, ground strikes and wreckage follow the same rule', {});
}
{
  // The kill as it is drawn. The fire goes with a falling aircraft, the wreck turns in its type's own way, marked
  // parts come off and come back, and none of it changes where the wreck falls.
  const report = {};
  for (const name of ['mig', 'bear', 'hind']) {
    const turns = [];
    let path = null;
    for (let run = 0; run < 6; run++) {
      const w = world(), target = w.targets[name], part = new THREE.Group();
      part.userData.breakaway = true; target.mesh.add(part);
      const skin = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0xffffff })), paint = skin.material;
      target.mesh.add(skin);
      w.engagement.update(dt, w.flight, null);
      const speed = target.velocity.length();
      w.effects.detonate('missile', target.position.clone(), target); w.effects.damage(target, 99, target.position);
      assert(target.destroyed && skin.material !== paint && skin.material.color.r < .5, `the ${name} is burnt`);
      assert(target.lost.length > 0 && target.lost.every((o) => !o.visible), 'at least one marked part has come off');
      const before = target.mesh.quaternion.clone();
      for (let i = 0; i < 120; i++) { w.engagement.update(dt, w.flight, null); w.effects.step(dt, w.flight); w.effects.draw(dt, w.flight, null); }
      turns.push(target.mesh.quaternion.angleTo(before));
      if (path) assert(target.position.distanceTo(path) < 1e-9, 'the fall is the same whatever the tumble');
      path ||= target.position.clone();
      const near = w.effects.fire.live.filter((p) => p.position.distanceTo(target.position) < 18);
      assert(near.length >= 8, `${name}: ${near.length} flames still on it a second later at ${speed.toFixed(0)} m/s`);
      assert(w.effects.smoke.live.some((p) => p.position.distanceTo(target.position) > speed * .5), 'and a trail behind it');
      target.age = 45; w.engagement.update(dt, w.flight, null);
      assert(!target.destroyed && skin.material === paint && target.lost.length === 0 && part.visible, 'mended for its next life');
    }
    assert(Math.max(...turns) - Math.min(...turns) > .01, `the ${name} does not fall the same way twice`);
    report[name] = +(turns.reduce((a, b) => a + b) / turns.length).toFixed(2);
  }
  assert(report.bear < report.mig / 2 && report.bear < report.hind / 2, `the bomber is the slow one: ${JSON.stringify(report)}`);
  // Water: a column, and no dust. Land: dust and no column.
  const sea = world(); sea.effects.detonate('wreckage', V3(6000, JERSEY.seaLevel, -4000));
  const high = () => { for (let i = 0; i < 60; i++) sea.effects.draw(1 / 60, sea.flight, null); return Math.max(...sea.effects.spray.live.map((p) => p.position.y)) - JERSEY.seaLevel; };
  assert.equal(sea.effects.dust.live.length, 0); const column = high(); assert(column > 9, `${column} m`);
  const land = world(); land.effects.detonate('wreckage', land.targets.pad.position); assert(land.effects.dust.live.length > 0 && land.effects.spray.live.length === 0);
  // Hurt and flying on: the smoke closes up into one trail at any speed, and leaves room in the pool for a kill.
  const trails = {};
  for (const name of ['mig', 'bear', 'hind']) {
    const w = world(), target = w.targets[name]; w.effects.damage(target, target.maxHp * .6, target.position); w.effects.smoke.clear();
    for (let i = 0; i < 480; i++) { w.engagement.update(dt, w.flight, null); w.effects.step(dt, w.flight); if (i % 2) w.effects.draw(dt * 2, w.flight, null); }
    const puffs = w.effects.smoke.live.map((p) => ({ p, back: p.position.distanceTo(target.position) })).sort((a, b) => a.back - b.back);
    let gap = 0; for (let i = 1; i < puffs.length; i++) gap = Math.max(gap, (puffs[i].back - puffs[i - 1].back) / (puffs[i].p.size * (puffs[i].p.streak ? 1 : puffs[i].p.width || 1)));
    assert(gap < .65, `${name}: a gap of ${gap.toFixed(2)} of a puff's length`);
    assert(puffs.length < 200 && puffs.at(-1).back > target.velocity.length(), `${name}: ${puffs.length} puffs reaching ${puffs.at(-1).back} m`);
    trails[name] = { puffs: puffs.length, gap: +gap.toFixed(2) };
  }
  // Fire near the ground stands on it: pieces lying there, a burning vehicle, and the flash of the strike itself.
  const low = world(); low.effects.library = { has: (n) => n === 'debris' || n === 'wreck', asset: () => new THREE.Group() };
  const pad = low.targets.pad; low.effects.detonate('brimstone', pad.position.clone(), pad);
  const cut = (p) => (groundHeight(p.position.x, p.position.z) - p.position.y) / p.size;
  assert(low.effects.rocketGlow.live.every((p) => cut(p) < -.4), 'the flash clears the ground');
  assert(low.effects.debris.some((p) => p.burn > 0), 'pieces are burning');
  let flames = 0;
  for (let i = 0; i < 360; i++) { low.effects.step(dt, low.flight); low.effects.draw(dt, low.flight, null);
    for (const p of low.effects.fire.live) if (p.position.distanceTo(pad.position) < 40) { flames++; assert(cut(p) < -.3, `a flame cut at ${cut(p).toFixed(2)} of its height, ${(i / 120).toFixed(1)} s`); } }
  assert(flames > 1000);
  pass('a hurt aircraft trails unbroken smoke, and fire on the ground is not cut by it', trails);
  // Something burning for a minute must not use up the smoke of the next kill.
  const full = world(); full.effects.damage(full.targets.ship, 99, full.targets.ship.position);
  for (let i = 0; i < 3000; i++) { full.effects.step(dt, full.flight); full.effects.draw(dt, full.flight, null); }
  full.effects.damage(full.targets.mig, 99, full.targets.mig.position); full.effects.draw(dt, full.flight, null);
  assert(full.effects.smoke.live.filter((p) => p.position.distanceTo(full.targets.mig.position) < 40).length >= 15, 'the kill has its smoke');
  pass('kills: fire that stays on, a tumble to suit the type, parts off and back, strikes on land and water', { radiansInASecond: report, column: +column.toFixed(1) });
}
