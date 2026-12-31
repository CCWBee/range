// The rebuilt picture as the game's view. It has the members of src/view.js, whose place it takes through the page's import map,
// so the shell flies, pauses and restarts the same way over either.
import * as THREE from '../../vendor/three.module.js';
import { openPicture, openRenderer, TIERS, NEAR, FAR } from '../picture/picture.js';
import { openDrawnLibrary } from './library.js';
import { Airframe } from './airframe.js';
import { loadFight } from './fight.js';
import { Tour } from './tour.js';

// How many frames a view that stands still goes on being drawn, so that the running picture has settled.
const SETTLED = 48;

export class View {
  // Throws where the browser has no WebGL 2 to give.
  constructor(canvas, { mobile = false } = {}) {
    this.mobile = mobile; this.renderer = openRenderer(canvas);
    this.mostRatio = TIERS[mobile ? 'phone' : 'normal'].ratio; this.leastRatio = .75;
    // The rebuilt page streams assets itself, and on an ordinary line that is two thirds of the wait.
    this.progress = [.03, .66, .67];
    this.paced = mobile; this.sized = !mobile; // the desktop's drawing size follows its measured work
    this.airframes = ['typhoon']; this.skins = false;
    this.turns = true; // on a phone the page turns its own picture, so that banking the phone does not
    this.enters = true; // at ENTER the eye goes from the first screen to the aircraft without a cut
    this.card = true; // a phone is given a card for the sound (src/card.js)
    // Where the simulation keeps its meshes: their places and turns decide hits and cameras, and nothing here is ever drawn.
    this.scene = new THREE.Scene(); this.quadGeometry = new THREE.PlaneGeometry(1, 1);
    // What the old world took from an explosion.
    this.world = { blastImpulse: { value: new THREE.Vector4() } };
    this.post = null; this.hidden = false; this.size = null; this.seen = null; this.same = 0; this.shown = new Float64Array(41);
  }

  async load({ camera, report }) {
    this.camera = camera; camera.near = NEAR; camera.far = FAR; camera.updateProjectionMatrix();
    await report(0, 'LOADING · PICTURE');
    const [library, picture] = await Promise.all([openDrawnLibrary(), openPicture(this.renderer, { camera, progress: k => report(.43 * k), phone: this.mobile, finish: new URLSearchParams(location.search).get('finish') })]);
    this.library = library; this.picture = picture; picture.land.first = true; this.aircraft = new Airframe(picture.jet); this.resize(...this.size);
    await report(.45, 'LOADING · FIGHT');
    this.fight = picture.join(await loadFight(picture, { phone: this.mobile }));
    await report(.61, 'BUILDING · ISLAND');
    await picture.rest(k => report(.61 + .38 * k));
    this.tour = new Tour(); await report(1, 'BUILDING · AIRCRAFT');
  }

  // Whether the ground says that the server has another version of the game by now.
  get outdated() { return !!this.picture && (this.picture.land.refused.outdated || this.picture.paving.refused.outdated); }

  begin(game) { this.fight.begin({ ...game, aircraft: this.aircraft }); }

  // Always before a draw: a canvas that changes size is wiped.
  resize(width, height, ratio) { this.size = [width, height, ratio]; this.same = 0; this.picture?.resize(width, height, ratio); }

  // With `anew`, a new sortie or a staged view: nothing is left of the one before. A pause changes nothing here.
  changed(anew = false) { this.same = 0; if (anew) { this.picture.begin(); this.fight.reset(); } }

  // The island without the aircraft and the fight, for the scenic flight; they are drawn again as they stand once it is over.
  alone(on) { this.fight.off = on; this.picture.apart(on); this.seen = null; this.same = 0; }

  // Called each frame of the tour with the moment it has come to: the ground it will see in two seconds and in five is sent for now.
  // `look` is how the view is turned, and `rate` how much faster than usual it goes: nought for the ground of that very moment.
  foresee(time, look = null, rate = 1) {
    const eye = this.scout ||= this.camera.clone(); eye.aspect = this.camera.aspect; this.leap = this.leap === 2 ? 5 : 2;
    this.tour.place(eye, time + this.leap * rate, look); eye.updateMatrixWorld(true); this.picture.land.foresee(eye);
  }

  // The tour's view is about to be seen, or, with false, is out of sight behind the dark.
  unveil(seen = true) { this.picture.steady(seen); }

  // Whether all the ground in sight is drawn as finely as it is wanted.
  get whole() { return !this.picture.land.lacking; }

  // Files wanted in the first minutes, or the ground of a new sortie, are still on their way.
  get arriving() { return !!this.picture?.arriving; }

  // Puts the aircraft where this moment has it, before the HUD reads where it is.
  place({ flight }) { this.aircraft.update(0, flight); }

  // Whether the picture on the screen can stay there: nothing flies, the eye and the aircraft are where they were for the last
  // frames, and all that this view wants has arrived. The shell asks before each frame in which the simulation did not step.
  still({ camera, flight }) {
    const now = this.next ||= new Float64Array(41), { shown, picture } = this; let moved = false;
    now.set(camera.matrixWorld.elements); now.set(camera.projectionMatrix.elements, 16);
    now[32] = flight.position.x; now[33] = flight.position.y; now[34] = flight.position.z; now[35] = flight.attitude.x; now[36] = flight.attitude.y; now[37] = flight.attitude.z; now[38] = flight.attitude.w; now[39] = flight.gearPosition; now[40] = flight.crashed ? 1 : 0;
    for (let i = 0; i < now.length; i++) if (Math.abs(now[i] - shown[i]) > 1e-5) { moved = true; break; }
    if (moved) { shown.set(now); this.same = 0; }
    return this.same >= SETTLED && !this.hidden && picture.rested;
  }

  draw({ dt, elapsed, flight, stepped, lag, hitFlash }) {
    this.fight.frame({ stepped, lag, hitFlash });
    this.scene.updateMatrixWorld(); this.follow(dt, flight);
    // Only a frame that reached the screen counts towards a settled picture.
    const drawn = this.picture.draw({ flight, dt, clock: elapsed }); this.same = stepped || !drawn ? 0 : this.same + 1;
    if (drawn && this.hidden) { this.hidden = false; this.picture.show(); }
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
    times.settled = await this.picture.settle(90000, k => report(.48 * k, 'COMPILING · SHADERS'));
    times.settle = Math.round(performance.now() - t0); t0 = performance.now();
    times.rehearsed = await this.picture.rehearse({ flight, report: (k) => report(.48 + .52 * k, 'COMPILING · SHADERS') });
    times.draws = Math.round(performance.now() - t0); await report(1, 'COMPILING · SHADERS'); times.fetched = Math.round(performance.now()); this.picture.linger(); return times;
  }

  lost() { this.hidden = true; this.same = 0; this.picture?.lost(); }
  // True once the picture can be drawn, false when another loss got in first. The canvas shows again with the first frame.
  async restore() { return this.picture ? this.picture.restore() : false; }
}
