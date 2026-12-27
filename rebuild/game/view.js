// The rebuilt picture as the game's view. It has the members of src/view.js, whose place it takes through the page's import map,
// so the shell flies, pauses and restarts the same way over either.
import * as THREE from '../../vendor/three.module.js';
import { openPicture, openRenderer, TIERS, NEAR, FAR } from '../picture/picture.js';
import { openDrawnLibrary } from './library.js';
import { Airframe } from './airframe.js';
import { loadFight } from './fight.js';

export class View {
  // Throws where the browser has no WebGL 2 to give.
  constructor(canvas, { mobile = false } = {}) {
    this.mobile = mobile; this.renderer = openRenderer(canvas);
    this.mostRatio = TIERS[mobile ? 'phone' : 'normal'].ratio; this.leastRatio = .75;
    // A phone draws at an even thirty, at a size that follows the work (src/pace.js).
    this.paced = mobile;
    this.airframes = ['typhoon']; this.skins = false;
    // Where the simulation keeps its meshes: their places and turns decide hits and cameras, and nothing here is ever drawn.
    this.scene = new THREE.Scene(); this.quadGeometry = new THREE.PlaneGeometry(1, 1);
    // What the old world took from an explosion.
    this.world = { blastImpulse: { value: new THREE.Vector4() } };
    this.post = null; this.hidden = false; this.size = null; this.seen = null;
  }

  async load({ camera, report }) {
    this.camera = camera; camera.near = NEAR; camera.far = FAR; camera.updateProjectionMatrix();
    await report(0, 'LOADING · PICTURE');
    const [library, picture] = await Promise.all([openDrawnLibrary(), openPicture(this.renderer, { camera, phone: this.mobile, finish: new URLSearchParams(location.search).get('finish') })]);
    this.library = library; this.picture = picture; this.aircraft = new Airframe(picture.jet); this.resize(...this.size);
    await report(.4, 'LOADING · FIGHT');
    this.fight = picture.join(await loadFight(picture, { phone: this.mobile }));
    await report(.5, 'BUILDING · ISLAND');
    await picture.rest();
    await report(1, 'BUILDING · AIRCRAFT');
  }

  // Whether the ground says that the server has another version of the game by now.
  get outdated() { return !!this.picture && (this.picture.land.refused.outdated || this.picture.paving.refused.outdated); }

  begin(game) { this.fight.begin({ ...game, aircraft: this.aircraft }); }

  // Always before a draw: a canvas that changes size is wiped.
  resize(width, height, ratio) { this.size = [width, height, ratio]; this.picture?.resize(width, height, ratio); }

  // With `anew`, a new sortie or a staged view: nothing is left of the one before. A pause changes nothing here.
  changed(anew = false) { if (anew) { this.picture.begin(); this.fight.reset(); } }

  // Puts the aircraft where this moment has it, before the HUD reads where it is.
  place({ flight }) { this.aircraft.update(0, flight); }

  draw({ dt, elapsed, flight, stepped, lag, hitFlash }) {
    this.fight.frame({ stepped, lag, hitFlash });
    this.scene.updateMatrixWorld(); this.follow(dt, flight);
    if (this.picture.draw({ flight, dt, clock: elapsed }) && this.hidden) { this.hidden = false; this.picture.show(); }
  }

  // A view that changes over, to a weapon, the map or the start screen, may land close by. What the last one saw must not show
  // through it, so whatever is further than the aircraft flew and the view swings in a frame starts the picture afresh.
  // A view that goes on as fast as it went the frame before, behind a missile, has not changed over.
  follow(dt, flight) {
    const { camera, seen } = this, along = new THREE.Vector3().copy(flight.velocity).multiplyScalar(dt), to = { at: camera.position.clone(), turn: camera.quaternion.clone() };
    to.went = seen ? to.at.clone().sub(seen.at) : new THREE.Vector3();
    if (seen && (Math.min(to.at.distanceTo(seen.at), to.went.distanceTo(seen.went), along.add(seen.at).distanceTo(to.at)) > 6 + 60 * dt || to.turn.angleTo(seen.turn) > .25)) this.picture.cut();
    this.seen = to;
  }

  // Everything in view arrives, every part is sent to the graphics card and every shader is built, before ENTER lights.
  async warm({ flight, report }) {
    const times = {}; let t0 = performance.now();
    const say = setInterval(() => report(.6 * Math.min(1, (performance.now() - t0) / 20000), 'COMPILING · SHADERS'), 100);
    try { times.settled = await this.picture.settle(); } finally { clearInterval(say); }
    times.settle = Math.round(performance.now() - t0); t0 = performance.now();
    times.rehearsed = await this.picture.rehearse({ flight, report: (k) => report(.6 + .4 * k, 'COMPILING · SHADERS') });
    times.draws = Math.round(performance.now() - t0); await report(1, 'COMPILING · SHADERS'); return times;
  }

  lost() { this.hidden = true; this.picture?.lost(); }
  // True once the picture can be drawn, false when another loss got in first. The canvas shows again with the first frame.
  async restore() { return this.picture ? this.picture.restore() : false; }
}
