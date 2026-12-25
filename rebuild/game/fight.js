// What the fight looks like: tracers, missiles, bombs, bursts, fire, wrecks and what is flown at. Nothing of it is drawn yet;
// the members below are the whole of what the view calls, and the simulation runs without any of them doing anything.
//
// The simulation decides in `effects` and `engagement` and this only reads them:
//   effects.shots, bombs, blasts, debris, targets, killEvents, playerWreck      engagement.airTargets, missiles
// Each mesh in those lists lives in a scene that is never drawn; its position and turn are where the thing is.
export async function loadFight(picture, { phone = false } = {}) { return new Fight(picture, { phone }); }

export class Fight {
  // Solid things go into `picture.scene`, smoke and flame into `picture.aloft`, small lamps into `picture.points`. Whatever
  // moves as a body is also given to `picture.finish.add(object, { moves: true })`.
  constructor(picture, { phone }) { this.picture = picture; this.phone = phone; this.game = null; this.now = { stepped: false, lag: 0, hitFlash: 0 }; }

  // Once, when the simulation exists: { effects, engagement, flight, aircraft }.
  begin(game) { this.game = game; }
  // A new sortie, or a staged view: whatever is left in the air goes. It comes just before the simulation's own reset, and once before `begin`.
  reset() {}
  // First in every frame. `lag` is the seconds between the moment drawn and the last step; positions are already set back by it.
  frame(now) { this.now = now; }
  // Before the solid scene is drawn. `clock` runs on while the game is paused; `now.stepped` says whether it did.
  update({ flight, camera, dt, clock }) {}
  // Between the solid scene and what hangs in the air, with the picture of distances in metres.
  behind(depth, camera) {}
  // A lost graphics context, and the awaited making again of what three.js does not send again by itself.
  lost() {}
  async restore() {}
}
