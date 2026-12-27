// What draws the game. The shell (main.js) owns the clock, the controls and the page, and asks one View for everything that ends
// up in the picture. This is the first renderer's; a page that draws with another one swaps this module for its own with the same
// members, through its import map. The members are listed in rebuild/picture/PLAN.md, "The game in this picture".
import * as THREE from '../vendor/three.module.js';
import { loadLibrary } from './loader.js';
import { World } from './world.js';
import { Aircraft } from './aircraft.js';
import { Post } from './post.js';
import { SPECS } from './airframes.js';

// A frame between build stages, so that the gauge repaints and the page takes taps while the island is assembled. A hidden tab
// (opened in the background) paints nothing and throttles its timers to about one a second, so there the boot runs straight
// through; the timer covers a tab hidden mid-wait.
const nextFrame = () => document.hidden ? Promise.resolve() : new Promise((resolve) => {
  const timer = setTimeout(resolve, 100);
  requestAnimationFrame(() => { clearTimeout(timer); setTimeout(resolve, 0); });
});
// For a loop of small steps: a frame only once 100 ms of work has gone by, since each frame waited
// for is about 16 ms the loop is not working.
function every100ms(report) {
  let since = performance.now();
  return async (fraction, text) => {
    if (performance.now() - since < 100) return;
    await report(fraction, text);
    since = performance.now();
  };
}

export class View {
  // Throws where the browser has no WebGL 2 to give.
  constructor(canvas, { mobile = false } = {}) {
    this.mobile = mobile;
    // No depth or stencil on the canvas: every 3D pass renders into the post scene target, which
    // has its own, and the final quad does not depth-test. About 5 to 6 MB of GPU memory on a phone.
    const renderer = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', depth: false, stencil: false });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.86;
    renderer.info.autoReset = false;
    renderer.shadowMap.enabled = true;
    // PCF rather than PCFSoft: r160's soft filter ignores shadow.radius, and the radius is what gives
    // the low sun's shadows their soft edge.
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // Base 2 on a phone and 1.5 on a desktop looks inverted until the pixels are counted: 844 x 390 at
    // ratio 2 is 1.32 Mpx, a desktop at 2560 x 1080 and ratio 1.5 is 6.22 Mpx. The phone draws a fifth
    // of the pixels on a screen whose physical pixels are a quarter the size.
    this.mostRatio = mobile ? 2 : 1.5;
    this.leastRatio = mobile ? 1 : .6;
    this.paced = false; // draws on every refresh
    this.airframes = Object.keys(SPECS);
    this.skins = true;
    // The two shadow maps are re-rendered only when something that casts or receives can have changed:
    // the sim stepped, or the camera moved (the far light follows it). A paused sortie with the camera
    // still skips both passes and the draws inside them. `stale` asks for one more update on the edges a step or a
    // camera move does not signal: the first frame, a pause or resume, a reset or an aircraft change (the intro's
    // skin and airframe switches), and a restored WebGL context, whose shadow targets come back empty.
    this.stale = true;
    this.shadowSeen = { position: new THREE.Vector3(1e9, 0, 0), quaternion: new THREE.Quaternion() };
  }

  // Loads and builds everything. `camera` is the shell's, which every view of the flight is drawn from.
  async load({ camera, report }) {
    const { renderer, mobile } = this, tell = async (fraction, text) => { await report(fraction, text); await nextFrame(); };
    this.camera = camera;
    await tell(0, 'LOADING · TEXTURES');
    this.library = await loadLibrary(renderer);
    this.world = new World(renderer, this.library, { tier: mobile ? 'mobile' : 'desktop' });
    await this.world.build((fraction, text) => tell(.14 + .83 * fraction, text));
    await tell(1, 'BUILDING · AIRCRAFT');
    this.scene = this.world.scene; this.quadGeometry = this.world.quadGeometry;
    this.aircraft = new Aircraft(this.library, this.scene, this.quadGeometry);
    // The mobile tier carries two samples, not none. Observed: with no MSAA on the half-float post
    // target the aircraft's normal-blended contact shadow renders as a hard black square instead of a
    // soft falloff (starkest under headless software GL; treat it as a risk on GPUs without half-float
    // blend too). Every shader-level fix tried on the shadow itself failed (texture map, premultiplied
    // alpha, polygon offset, a multiply-blended texture); the only variable that resolved it was the
    // sample count, so the mechanism is not isolated, but two samples fix it and also clean up the
    // alpha-tested clutter the phone tier was otherwise drawing aliased. Two rather than the desktop's
    // four keeps the phone cost modest; it is cheap on the tile-based mobile GPUs the touch build
    // targets. Confirm phone fps on-device; if a device struggles this can drop back to 0 (the square
    // is a software-GL artefact there anyway).
    this.post = new Post(renderer, this.quadGeometry, { samples: mobile ? 2 : 4, bloomDivisor: mobile ? 4 : 3 });
  }

  // The modules that decide the fight, once they exist.
  begin({ effects }) { effects.world = this.world; }

  // Always before a draw: a canvas that changes size is wiped.
  resize(width, height, ratio) {
    this.renderer.setPixelRatio(ratio);
    // updateStyle false: the stylesheet sizes the canvas at 100%, and the inline pixel size setSize would
    // otherwise write goes stale on the next resize and uncovers a band of the page.
    this.renderer.setSize(width, height, false);
    this.post?.resize();
  }

  // A pause, a new sortie (`true`) or another aircraft: something changed that no step or camera move shows.
  changed() { this.stale = true; }

  // Puts the aircraft and the world where this moment has them, before the HUD reads where they are.
  place({ dt, elapsed, flight, camera }) {
    this.aircraft.update(dt, flight, camera, elapsed);
    this.world.update(dt, flight, camera, elapsed);
  }

  // Whether the picture on the screen can stay there. This one's sea and lamps move while the simulation stands still.
  still() { return false; }

  // Draws the frame. `stepped` says whether the simulation ran in it.
  draw({ elapsed, camera, stepped, hitFlash }) {
    const { renderer, shadowSeen } = this;
    renderer.info.reset();
    // Sub-millimetre and sub-microradian drift (a camera easing in to rest) moves no shadow texel.
    const moved = camera.position.distanceToSquared(shadowSeen.position) > 1e-6 || camera.quaternion.angleTo(shadowSeen.quaternion) > 2e-5;
    if (moved) { shadowSeen.position.copy(camera.position); shadowSeen.quaternion.copy(camera.quaternion); }
    renderer.shadowMap.autoUpdate = stepped || moved;
    if (this.stale) { renderer.shadowMap.needsUpdate = true; this.stale = false; }
    this.post.render(this.scene, camera, elapsed, hitFlash);
  }

  // Upload the textures and compile every shader before ENTER lights, not on the first frames after
  // it: that was a block of 3.5 to 4.6 seconds with an enabled ENTER already showing (measured with
  // tools/qa_boot.mjs). Where the browser has KHR_parallel_shader_compile the programs build off the
  // main thread and are polled here, so the gauge counts them. compile() walks hidden objects too, so
  // the idle sprite pools are included and the first explosion does not stop to build its smoke.
  // Returns each phase's milliseconds, for tools/qa_boot.mjs and a phone's own console.
  async warm({ flight, camera, report }) {
    const { renderer, library, scene } = this, times = { parallelCompile: renderer.extensions.has('KHR_parallel_shader_compile') };
    const tell = async (fraction, text) => { await report(fraction, text); await nextFrame(); };
    this.place({ dt: 0.016, elapsed: 0, flight, camera });
    for (const type of this.airframes) this.aircraft.prepare(type);
    let t0 = performance.now();
    const textures = [...new Set(Object.values(library.textures))], textureFrame = every100ms(tell);
    for (let i = 0; i < textures.length; i++) {
      renderer.initTexture(textures[i]);
      await textureFrame(.36 * (i + 1) / textures.length, 'LOADING · TEXTURES');
    }
    times.textures = Math.round(performance.now() - t0);
    await tell(.36, 'COMPILING · SHADERS');
    t0 = performance.now();
    // Object by object, so a browser without the extension (where each compile blocks) still moves
    // the gauge; with it, the loop below waits for the last program.
    // A program belongs to the kind of target it draws into. Compiled for the canvas, every one of them would be built
    // again on the first frame that shows it, because the scene is drawn into the post pass's target.
    renderer.setRenderTarget(this.post.sceneTarget);
    const objects = [], materials = new Set(), compileFrame = every100ms(tell);
    scene.traverse((object) => { if (object.material) objects.push(object); });
    for (let i = 0; i < objects.length; i++) {
      for (const material of renderer.compile(objects[i], camera, scene)) materials.add(material);
      await compileFrame(.36 + .36 * (i + 1) / objects.length, 'COMPILING · SHADERS');
    }
    renderer.setRenderTarget(null);
    times.compile = Math.round(performance.now() - t0);
    times.programs = materials.size;
    t0 = performance.now();
    const pending = [...materials];
    const ready = (material) => renderer.properties.get(material).currentProgram?.isReady() ?? true;
    for (let waited = 0; waited < 30000; waited += 30) {
      const count = pending.filter(ready).length;
      await report(.72 + .28 * count / Math.max(1, pending.length), 'COMPILING · SHADERS');
      if (count === pending.length || document.hidden) break;
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    times.compileWait = Math.round(performance.now() - t0);
    times.world = this.world.buildTimes;
    return times;
  }

  // A lost graphics context. three.js sends its own textures and buffers again when it is back; what it cannot
  // is the sky's environment capture. True once the picture can be drawn, false when another loss got in first.
  lost() {}
  async restore() {
    this.stale = true;
    this.world.captureEnvironment();
    this.post.resize();
    return true;
  }
}
