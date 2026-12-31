// RANGE damage: one table of what every store does, and one rule for how a hit or a near miss turns
// into hit points. Every target has hit points, so the bar over it means the same whatever was fired.
// Gameplay numbers, not weapon data. Plain data and pure functions: no three.js, no DOM.
//
//   damage   hit points taken by a direct hit
//   blast    metres from the target's edge at which the blast has fallen to nothing; 0 for no blast
//   flash    the size of the explosion drawn, 1 being an aircraft going up
export const STORES = Object.freeze({
  round: { damage: 1, blast: 0, flash: 0 },
  rocket: { damage: 6, blast: 18, flash: 0.55 },
  missile: { damage: 10, blast: 12, flash: 0.65 },
  // Enough for a ship, over less ground than its size would take.
  brimstone: { damage: 24, blast: 16, flash: 0.8 },
  torpedo: { damage: 24, blast: 40, flash: 1.2 },
  // An aircraft shot down over the range, where it comes to earth.
  wreckage: { damage: 12, blast: 30, flash: 1.1 },
});

// How far from its centre a target is still hit: an aircraft, a range vehicle, a ship.
export const targetRadius = (target) => target.ship ? 18 : target.kind === 'air' ? 5.2 : 3.8;

// The damage a store does to a target whose centre is `distance` metres from where it went off: all of
// it up to the target's edge, then falling in a straight line to nothing at the end of the blast.
export function blastDamage(store, distance, radius) {
  const gap = Math.max(0, distance - radius);
  return gap < store.blast ? store.damage * (1 - gap / store.blast) : 0;
}
