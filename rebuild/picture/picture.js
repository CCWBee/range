// The picture itself, with nothing of a page in it: it opens the renderer, loads the baked parts, streams the island in and
// draws one frame of a flight from a camera it is given. The staged views and the game both draw through it.
//   const picture = await openPicture(openRenderer(canvas), { camera, phone }); picture.resize(w, h, ratio); await picture.rest(); picture.draw({ flight, dt, clock });
import * as THREE from '../../vendor/three.module.js';
import { Flight, groundHeight } from '../../physics.js';
import { shared, sets, SEA } from './glsl.js';
import { GLSL as LIGHT, loadLight } from '../shared/finish/light/light.js';
import { Materials } from '../shared/finish/materials/materials.js';
import { Shade } from '../shared/finish/shade/shade.js';
import { Frame } from '../shared/finish/frame/frame.js';
import { Land } from './land.js';
import { wetWork } from './stage.js';
import { buildSky, buildSea } from './sea.js';
import { Jet, loadJet } from './jet.js';
import { loadKit, buildPlants, standing, unthinned, buildAirfield, buildRocks, buildWalls } from './models.js';
import { buildPavement, buildGrass } from './ground.js';
import { loadTown, loadTraffic, lightMap, buildHouses, buildLandmarks, buildHarbour } from './town.js';
import { loadLandmarks, buildLandmarkSites, clearing, bareAt, rocksLeft } from './landmarks.js';
import { buildFieldLamps, buildTownLamps, buildStreaks, buildCars, buildBoats, buildMasts } from './lights.js';
import { Squeeze } from './squeeze.js';
import { Paving } from './paving.js';
import { Frame as PlainFrame } from './frame.js';
import { Clouds, loadVolume, buildSpray } from './clouds.js';
import { loadBlasts } from './blast.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rad = THREE.MathUtils.degToRad;
export const NEAR = 1.2, FAR = 95000;
export const TIERS = {
  phone: { level: 'phone', sets: 512, ratio: 1.5, most: 1024, land: { deepest: 6, keep: 48, coarse: true, detail: .62, round: 220 }, waves: 13, plants: { reach: [2600, 900] }, cloud: { part: .4, steps: 44, near: 40, growth: .05, soft: .16 }, grass: 0, chimneys: false, paving: { near: 0, mid: 6, half: true }, town: { step: 8 }, cars: 1500 },
  normal: { level: 'normal', sets: 512, ratio: 1.5, land: { deepest: 7, keep: 190, detail: 1 }, waves: 24, plants: { reach: [5200, 1900] }, cloud: { part: .48, steps: 112 }, grass: 48000, chimneys: true, paving: { near: 5, mid: 12 }, town: { step: 4 }, cars: 3000 },
};

// The page's own WebGL 2, or an error marked `missing` where the browser has none to give.
export function openRenderer(canvas) {
  const context = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!context) throw Object.assign(new Error('WebGL 2 is not available'), { missing: true });
  const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: false });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.sortObjects = true; renderer.info.autoReset = false;
  return renderer;
}

// `camera` is the caller's own and is only read. `finish` names how much of the finish is drawn, or `off` for the plain grade.
// What comes back can draw everything near the aircraft; `rest()` brings the town, the plants, the rocks and the traffic.
export async function openPicture(renderer, { camera, phone = false, finish: asked = null, progress = null }) {
  const TIER = TIERS[phone ? 'phone' : 'normal'], canvas = renderer.domElement;
  const scene = new THREE.Scene(), aloft = new THREE.Scene(), points = new THREE.Scene();
  scene.matrixWorldAutoUpdate = true;

  // Before a draw and never after one: a canvas that changes size is wiped.
  function resize(width, height, ratio) {
    renderer.setPixelRatio(ratio); renderer.setSize(width, height, false); renderer.getDrawingBufferSize(shared.resolution.value);
  }

  // ---- loading ---------------------------------------------------------------------------------------
  const data = new URL('./data/', import.meta.url).href, textures = [];
  async function picture(url, { repeat = false, mip = true, flip = false, most = 8192, two = false, pack = false } = {}) {
    let image = await new THREE.ImageLoader().loadAsync(url);
    // A phone holds the larger maps at half their width.
    if (image.width > most) image = await createImageBitmap(image, { resizeWidth: most, resizeHeight: Math.round(image.height * most / image.width), resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const t = new THREE.Texture(image);
    t.flipY = flip; if (two) t.format = THREE.RGFormat; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    t.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = 8; const packed = pack && packIn(t); if (!packed) { t.needsUpdate = true; renderer.initTexture(t); }
    textures.push([url.split('/').pop(), image.width * image.height * (packed ? 1 : two ? 2 : 4) * (mip ? 4 / 3 : 1)]); return t;
  }
  // What is not wanted in the first moments of a flight comes once the game can be entered, a piece at a time and never two in a frame.
  // Until then a picture is one pixel of its own usual colour, in the same texture, so that no material or shader has to know.
  const late = [], nap = (ms) => new Promise((r) => setTimeout(r, ms));
  function later(t, tone, fetched, { pack = false, name = '', part = 4 } = {}) {
    const dot = document.createElement('canvas'); dot.width = dot.height = 1; const c = dot.getContext('2d'); c.fillStyle = `rgba(${tone})`; c.fillRect(0, 0, 1, 1);
    t.image = dot; t.needsUpdate = true; renderer.initTexture(t);
    late.push(async () => {
      const image = await fetched(); while (waiting) await nap(100);
      const by = land.squeeze; let sent = pack && packs(image) ? await by.send(image, async () => { await nap(30); return !waiting && land.squeeze === by; }) : null;
      while (waiting) await nap(100); if (land.squeeze !== by) sent = null;
      // The place on the card was made for one pixel.
      t.dispose(); t.image = image; const packed = pack && packIn(t, sent); if (!packed) { t.needsUpdate = true; renderer.initTexture(t); }
      if (name) textures.push([name, image.width * image.height * (packed ? 1 : part) * 4 / 3]);
    });
    return t;
  }
  async function linger() {
    land.first = false; land.lastView = null;
    // The ground goes before the rest: all of it once, and after that whatever has come into sight, but no file waits long for it on a slow line.
    const ground = async (here, most) => { for (const stop = performance.now() + most; !here() && performance.now() < stop;) await nap(50); }; await nap(50); await ground(() => land.settled, 8000);
    while (late.length) {
      await ground(() => !land.lacking, 1000);
      for (let go = 0; go < 4 && !land.refused.outdated; go++) try { await late[0](); break; } catch (error) {
        if (error.status === 404) land.refused.add(error.file, 404); if (go === 3) console.warn('a late picture did not arrive', error.message); else await nap(1500 * 2 ** go);
      }
      // A server that has moved on to another version has none of the rest either.
      if (land.refused.outdated) { late.length = 0; break; }
      late.shift(); await nap(60);
    }
  }
  // Paint is kept in blocks, a quarter of the size, on a large screen's card where it reads them. The picture is held on to, to
  // pack it again after a lost context. False where it has to go up as it came.
  const inBlocks = [], packs = ({ width, height }) => !phone && land.squeeze && width === height && !(width & (width - 1));
  function packIn(t, sent = null) {
    const { width } = t.image; if (!packs(t.image)) return false;
    land.squeeze.fill(t, t.image, sent); if (width !== 512) land.squeeze.clear(width); inBlocks.push(t); return true;
  }

  // The finish: how much of it is drawn, or `finish=off` for the plain grade alone.
  const land = new Land(scene, new URL('./land/', import.meta.url).href, TIER.land);
  land.squeeze = Squeeze.on(renderer, { close: !phone });
  const town = new URL('../shared/town/', import.meta.url).href, field = new URL('../shared/ground/', import.meta.url).href, paving = new Paving(field, TIER.paving);
  function arrive(tasks, report) {
    if (!report) return Promise.all(tasks);
    let done = 0;
    const count = tasks.filter(Boolean).length;
    return Promise.all(tasks.map(task => task && task.then(value => {
      report(++done / count * .85);
      return value;
    })));
  }
  const [light, ground, baked, kit, made, craft, far, near, place, volume, verge, fieldLamps] = await arrive([
    loadLight(renderer, { phone }), Materials.load(renderer, { size: TIER.sets }), picture(new URL('./data/shade.png', import.meta.url).href),
    loadKit(data), loadKit(data, 'made'), loadJet(data, picture, { phone }),
    picture(data + 'shore_far.webp', { mip: false }), picture(data + 'shore_near.webp', { mip: false, most: TIER.most && TIER.most * 2 }),
    fetch(data + 'place.json').then((r) => r.json()), loadVolume(data + 'volume.webp'), picture(data + 'verge.png', { mip: false }), fetch(field + 'lights.json').then((r) => r.json()), land.start(), paving.start(renderer, picture),
  ], progress);
  const level = asked || TIER.level, plainly = level === 'off', shade = new Shade({ level: plainly || !renderer.extensions.has('EXT_color_buffer_float') ? 'off' : level });
  Object.assign(shared, light.uniforms); textures.push(['light', light.bytes]);
  Object.assign(sets, { glsl: ground.glsl, uniforms: ground.uniforms }); textures.push(['surface sets', ground.bytes]);
  // The ground's shader takes the longest of all to build and is on no tile yet, so it is begun as soon as it can be written.
  const overlaps = renderer.extensions.has('KHR_parallel_shader_compile'); if (overlaps) renderer.compile(new THREE.Mesh(new THREE.BufferGeometry(), land.stuff()), camera, scene);
  const finish = plainly ? new PlainFrame(renderer) : new Frame(renderer, { level, look: { from: .75, strength: .3 }, sky: { code: `${LIGHT}\nvec3 frameSky(vec3 n,vec3 d,float r,float foot){return daySeen(n,d,r,foot);}`, uniforms: light.uniforms } });
  // Towards the middle of the bright quarter beyond the runway.
  shade.opening.set(Math.sin(rad(28)), .14, -Math.cos(rad(28)));
  // The picture of its shade on the ground. It stands in for that shade where there is none, and close to the ground it deepens it.
  const alone = shade.level === 'off';
  buildSky(scene, volume); const sea = buildSea(scene, far, near, { waves: TIER.waves }); land.shore(far, near);
  const pavement = buildPavement(scene, place, verge, paving, baked, alone), jet = new Jet(scene, aloft, craft, { volume, phone });
  buildAirfield(scene, kit, made, groundHeight);
  renderer.initTexture(volume); textures.push(['pavement pages', paving.bytes], ['volume', 128 ** 3 * 2 * 8 / 7], ['cloud grid', 256 * 32 * 256 * 4]);
  const clouds = new Clouds(volume, TIER.cloud), spray = buildSpray(aloft, volume, phone ? 9 : 16), grass = TIER.grass ? buildGrass(scene, place, verge, { count: TIER.grass }) : null;
  if (!plainly) {
    // Its shade is taken from its shape as it stands, with its weight on the wheels.
    const parked = new Flight(); parked.reset(); jet.show('mid'); jet.update(parked); shade.cast(jet.root); finish.add(jet.root, { player: true }); finish.add(jet.loose, { moves: true });
    // The pavement is drawn a little towards the eye, so its stand-in is drawn a little nearer still.
    for (const [mesh, surface] of pavement.mirrors) { finish.add(mesh, { surface, reach: 200 }); surface.polygonOffsetFactor = -4.5; surface.polygonOffsetUnits = -60; }
  }
  const lit = plainly ? scene : points; buildFieldLamps(scene, fieldLamps, lit);
  let plants = null, rocks = null, blasts = null; const moving = [];
  // What others put into the scenes and have to keep up with the frame. Every call is optional: `update({ flight, camera, dt, clock })`
  // before the solid scene is drawn, `behind(depth, camera)` with its distance in metres once it is, `lost()` and an awaited `restore()`.
  const joined = [], join = (part) => { joined.push(part); return part; };

  // ---- one frame -------------------------------------------------------------------------------------
  const forward = V3(), tail = V3();
  let uploads = 1, hurry = false, waiting = false, anew = false, complete = false, turn = 0;
  // `clock` is the caller's, in seconds, and moves the sea, the cloud and the smoke. Nothing is drawn while the card's memory is being filled again.
  function draw({ flight, dt = 0, clock = 0, also = null }) {
    if (waiting) return false; if (anew) { also = kinds(); finish.all = true; }
    shared.time.value = clock; shared.pixel.value = 2 * Math.tan(rad(camera.fov) / 2) / shared.resolution.value.y;
    camera.updateMatrixWorld(); camera.getWorldDirection(forward);
    if (!left) { jet.update(flight, dt, camera, clouds.thickness(tail.set(0, 0, 8).applyQuaternion(flight.attitude).add(flight.position))); wetWork(flight, clock, pavement, spray); } blasts?.update(camera, clock); for (const p of joined) p.update?.({ flight, camera, dt, clock });
    let was = performance.now(); land.update(camera, renderer, hurry ? 6 : uploads); paving.update(camera, renderer, hurry ? 4 : uploads); if (hurry && land.settled && paving.settled) hurry = false; cost.land = performance.now() - was; plants?.update(camera.position); grass?.update(camera.position); rocks?.update(camera.position, forward); for (const m of moving) m.update(camera.position, clock);
    renderer.info.reset();
    const back = also && reveal(also); was = performance.now(); finish.render({ scene, camera, air, lights: points, dt, clock, shade: shaded }); back?.(); if (anew) anew = finish.all = false; ready(2); cost.scene = performance.now() - was; return true;
  }
  // The island by itself, for an eye that goes elsewhere while the flight stands still: the aircraft, its fire and its spray are not drawn and
  // not moved on, and the ground round it is kept, so that they are found as they were left.
  let left = null;
  function apart(on) {
    if (on === !!left) return; const { power, jet: under } = pavement.uniforms;
    if (on) { left = { shown: [jet.root, jet.engines.group, spray].map((o) => [o, o.visible]), power: power.value, height: under.value.y }; for (const [o] of left.shown) o.visible = false; power.value = 0; under.value.y = 1e5; }
    else { for (const [o, was] of left.shown) o.visible = was; power.value = left.power; under.value.y = left.height; left = null; }
    land.hold(on); hurry = true; finish.cut();
  }
  // Sparing the light that is not the sky's is the frame's to do, so the shade is not told of it.
  // It goes out between 150 and 250 m above the ground: past that all it finds is the joint of wing and body, for the price of the rest.
  const full = { ...shade.strength };
  const shaded = (view) => {
    const { x, y, z } = view.camera.getWorldPosition(high), k = 1 - THREE.MathUtils.smoothstep(y - Math.max(SEA, groundHeight(x, z)), 150, 250);
    for (const n in full) shade.strength[n] = full[n] * k; return shade.render(renderer, { depth: view.solid, camera: view.camera });
  }, high = V3();
  // What hangs in the air, once the solid world is drawn: cloud, then spray and flame over and behind it.
  function air(view) { clouds.render(view); spray.material.uniforms.solid.value = view.depth; blasts?.behind(view.depth); for (const p of joined) p.behind?.(view.depth, view.camera); jet.engines.behind(view.depth, view.camera); view.camera.getWorldDirection(spray.material.uniforms.ahead.value); renderer.render(aloft, view.camera); }
  // Sends the buffers of parts not yet looked at to the graphics card two at a time, so that turning towards them costs nothing.
  const cost = { land: 0, scene: 0 }, queue = [], corner = new THREE.WebGLRenderTarget(1, 1);
  function ready(n) {
    if (!queue.length) return;
    const target = renderer.getRenderTarget(), stop = performance.now() + 8;
    renderer.setRenderTarget(corner);
    try {
      while (n-- && queue.length) {
        const m = queue.pop(), visible = m.visible, culled = m.frustumCulled;
        m.visible = true; m.frustumCulled = false;
        try { renderer.render(m, camera); } finally { m.visible = visible; m.frustumCulled = culled; }
        if (performance.now() >= stop) break;
      }
    } finally { renderer.setRenderTarget(target); }
  }
  const enlist = () => { for (const s of [scene, aloft, points]) s.traverse((o) => { if ((o.isMesh || o.isPoints) && o.parent !== land.group) queue.push(o); }); };
  // Shaders are started all together, for the driver to build side by side, and none is used until all are ready: asking for one
  // that is not holds the page until it is. Where the browser cannot say, they are built one by one as they are first drawn.
  function start() { if (overlaps) for (const s of [clouds.stage, clouds.filling, clouds.finding, clouds.over, scene, aloft, points, finish.movers, finish.mirrors]) if (s) renderer.compile(s, camera); }
  async function allBuilt(stop, tell) {
    if (overlaps) for (let left; performance.now() < stop && (left = renderer.info.programs.filter((p) => !p.isReady()).length); tell(1 - left / renderer.info.programs.length)) { land.update(camera, renderer, 6); paving.update(camera, renderer, 4); await new Promise((r) => setTimeout(r, 12)); }
  }
  async function settle(limit = 90000, report = null) {
    const stop = performance.now() + limit, total = queue.length; camera.updateMatrixWorld();
    let last = -1;
    if (total) { start(); await allBuilt(Math.min(stop, performance.now() + 30000), (k) => { if (report && .3 * k > last) report(last = .3 * k); }); }
    while (performance.now() < stop) {
      land.update(camera, renderer, 6); paving.update(camera, renderer, 4); ready(64);
      if (land.settled && paving.settled && complete && !queue.length) {
        land.trim(1); report?.(1); return true;
      }
      if (report) {
        const pending = land.active + land.ready.length + land.missing;
        const terrain = land.settled ? 1 : land.loaded / Math.max(1, land.loaded + pending);
        const value = .65 * (1 - queue.length / Math.max(1, total)) + .25 * terrain + (paving.settled ? .09 : 0);
        if (value > last + .003) { report(value); last = value; }
      }
      await new Promise(r => setTimeout(r, 4));
    }
    return false;
  }

  // The graphics card makes its own copy of a shader when that shader is first drawn into each kind of target, and everything
  // waits while it does: a second for the flame of the reheat. Drawing a part into the corner above is not enough, so one of
  // every kind is put into real frames, a few at a time, whether or not the moment has a use for it.
  const kind = (o) => { const m = [o.material].flat()[0], a = o.geometry.attributes; return [m.vertexShader, m.fragmentShader, JSON.stringify(m.defines || {}), m.side, m.type, !!o.isInstancedMesh, ...Object.keys(a).sort().map((n) => `${n}${a[n].array?.constructor.name}${a[n].itemSize}${a[n].normalized}`)].join('|'); };
  function kinds() { const found = new Map(); for (const s of [scene, aloft, points]) s.traverse((o) => { if (o.isMesh || o.isPoints) { const k = kind(o); if (!found.has(k)) found.set(k, o); } }); return [...found.values()]; }
  function reveal(list) {
    const was = []; const put = (o, name, value) => { was.push([o, name, o[name]]); o[name] = value; };
    for (const m of list) {
      for (let o = m; o; o = o.parent) if (!o.visible) put(o, 'visible', true);
      put(m, 'frustumCulled', false); if (m.isInstancedMesh && !m.count) put(m, 'count', 1); if (m.geometry.instanceCount === 0) put(m.geometry, 'instanceCount', 1);
    }
    return () => { for (const [o, name, value] of was.reverse()) o[name] = value; };
  }
  async function rehearse({ flight, report = null }) {
    const all = kinds(), gl = renderer.getContext(), pixel = new Uint8Array(4); let slowest = 0;
    const one = async (also, first = false) => {
      const t = performance.now();
      draw({ flight, dt: 1 / 60, also }); renderer.setRenderTarget(null);
      // On the longest draw let the gauge paint between submission and GPU completion.
      if (first) {
        report?.(.24);
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (fence) {
          try {
            gl.flush();
            while (!gl.isContextLost() && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() - t < 15000)
              await new Promise(r => setTimeout(r, 12));
          } finally { gl.deleteSync(fence); }
        }
      }
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      slowest = Math.max(slowest, performance.now() - t);
      await new Promise(r => setTimeout(r, 0));
    };
    // The first draw also builds the full-screen passes. Keep room for reflections and the final clean frame.
    for (let i = 0; i < all.length; i += 4) {
      await one(all.slice(i, i + 4), i === 0);
      report?.(.48 + .34 * Math.min(1, (i + 4) / all.length));
    }
    // And the frame's own ways through: everything it follows or mirrors at once, then nothing wet in view, in which no
    // reflection is looked for. The search for reflections alone is a second's work, and the first wet ground in view asks for it.
    if (!plainly) {
      finish.all = true; try { await one([]); await one([]); } finally { finish.all = false; }
      report?.(.90);
      if (finish.on.reflect) { finish.on.reflect = false; try { await one([]); await one([]); } finally { finish.on.reflect = true; } }
    }
    report?.(.96); await one([]); finish.cut(); return { kinds: all.length, slowest: Math.round(slowest) };
  }

  // What the first frame needs: every tile in view, if only coarsely.
  async function opening(limit = 60000) {
    const stop = performance.now() + limit; camera.updateMatrixWorld();
    while (performance.now() < stop) { land.update(camera, renderer, 4); if (land.drawn.length && land.drawn.every((t) => +t.key[0] >= 3 || !t.used)) break; if (land.settled) break; await new Promise((r) => setTimeout(r, 5)); }
  }
  async function rest(report) {
    const townReady = loadTown(data, town, TIER.town);
    // Let the driver build the ground, the sky and the airfield while the town arrives.
    start();
    const binary = (name) => fetch(`${data}${name}.bin`).then((r) => r.arrayBuffer());
    const [built, marks, plantData, rockData, wallData, harbourData, atlas, lanes, smoke, traffic] = await arrive([
      townReady, loadLandmarks(data, { phone }), binary(phone ? 'plants_phone' : 'plants'), binary('rocks'), phone ? null : binary('walls'), binary('harbour'),
      picture(data + 'plants.webp'), phone ? null : picture(data + 'lanes.webp', { mip: false, two: true }),
      loadBlasts(aloft, field, { half: phone, share: phone ? .3 : 1 }),
      townReady.then(({ all, head }) => loadTraffic(data, town, all, head)),
    ], report);
    const houses = buildHouses(scene, built, { chimneys: TIER.chimneys, lit: land.lamplight, gone: clearing(marks.clear) }), lamplight = lightMap(built.light);
    land.lit(lamplight, built.light.meta); textures.push(['light on the ground', lamplight.bytes], ['rooms', built.rooms.byteLength]);
    buildLandmarks(scene, built, { detail: !phone }); buildHarbour(scene, harbourData, land.lamplight); moving.push(buildLandmarkSites(scene, marks, { lit: land.lamplight }));
    if (!phone) land.roads(lanes, [-2700, -2700, 4096 * 1.6, 3840 * 1.6]);
    buildMasts(scene, built); const boats = buildBoats(scene, built.berths); moving.push(buildTownLamps(scene, { ...built, rooms: houses.rooms.concat(marks.lamps) }, lit), buildStreaks(scene, built.streaks), boats);
    plants = buildPlants(scene, place.plants, phone ? unthinned(plantData, place.plants.length) : standing(place.plants, plantData, bareAt(marks.bare)), atlas, TIER.plants);
    rocks = buildRocks(scene, made, rocksLeft(rockData, marks.bare), phone ? { reach: 1300, close: 130 } : {}); if (!phone) buildWalls(scene, wallData);
    blasts = smoke; textures.push(['smoke', blasts.bytes]);
    textures.push(['roads', traffic.roads.byteLength]); const cars = buildCars(scene, traffic.rows, traffic.roads, TIER.cars, lit, traffic.bore); moving.push(cars);
    // These move inside their own shaders, so while the camera stands still the frame has to be told.
    if (!plainly) for (const mesh of [boats.mesh, cars.body, sea]) finish.add(mesh, { stirs: true });
    start(); enlist(); complete = true;
  }

  // ---- a lost graphics card --------------------------------------------------------------------------
  // three.js sends its own pictures again once the context is back, and these make theirs again. Until the sky and the surfaces
  // are back the picture would be black, so nothing is drawn and the canvas is hidden. True when it can draw again; false when
  // another loss came in the meantime, whose own restore will finish the work.
  // The aircraft is somewhere else, with cold engines: the ground there is brought in quickly, as a small hitch on a standing aircraft shows less than coarse ground.
  // Behind a dark screen the ground is sent to the card as fast as it comes. In sight, and with more always on its way, that would hold frames up.
  function steady(seen = true) { hurry = !seen; }
  function begin() { hurry = true; jet.engines.heat.holder = jet.engines.heat.liner = 0; finish.cut(); }
  function lost() { turn++; waiting = true; for (const p of joined) p.lost?.(); canvas.style.visibility = 'hidden'; }
  async function restore() {
    const mine = ++turn, stale = () => mine !== turn;
    try {
      land.squeeze = Squeeze.on(renderer, { close: !phone }); land.lost(); paving.lost(renderer);
      for (const step of [() => light.restore(), () => ground.fill(), () => { for (const t of inBlocks.splice(0)) if (!packIn(t)) t.needsUpdate = true; }, ...joined.map((p) => () => p.restore?.())]) { await step(); if (stale()) return false; }
      const stop = performance.now() + 15000; camera.updateMatrixWorld();
      while (performance.now() < stop) { land.update(camera, renderer, 6); paving.update(camera, renderer, 4); if (land.settled && paving.settled) break; await new Promise((r) => setTimeout(r, 4)); if (stale()) return false; }
    } catch (error) { if (stale()) return false; throw error; }
    // The first frame builds every shader again while the canvas is still hidden, and not one by one in the flight that follows.
    finish.cut?.(); waiting = false; anew = true; return true;
  }
  const show = () => { canvas.style.visibility = ''; };

  // Each effect by name, on or off.
  function set({ light: mirrors, materials, ...rest } = {}) {
    if (mirrors !== undefined) light.reflect = mirrors; if (materials !== undefined) shared.laid.value = materials ? 1 : 0; finish.set?.(rest);
  }
  function measure() {
    const tile = 512 * 512 * (land.squeeze ? 1 : 4) * 4 / 3, tiles = [...land.tiles.values()].filter((t) => t.mesh).length;
    return {
      size: [renderer.domElement.width, renderer.domElement.height], triangles: renderer.info.render.triangles, calls: renderer.info.render.calls, tiles, drawn: land.drawn?.length,
      textureMB: +((textures.reduce((n, t) => n + t[1], 0) + (land.made || 0) * tile + (land.squeeze ? 1.6e6 : 0) + clouds.sheet.width * clouds.sheet.height * 36 + weight()) / 1048576).toFixed(1),
    };
  }

  // What the finished frame holds on the graphics card, worked out from its targets.
  function weight() {
    if (plainly) return finish.bytes || 0;
    const { x: w, y: h } = finish.size, all = [...(finish.made?.all || []), ...Object.values(shade.targets || {})], each = (t) => { const c = t.texture; return t.width * t.height * ((c.format === THREE.RedFormat ? 1 : 4) * (c.type === THREE.FloatType ? 4 : c.type === THREE.HalfFloatType ? 2 : 1) + (t.samples || 0) * 12); };
    return all.reduce((n, t) => n + each(t), 0) + w * h * 4;
  }

  return { packIn, later, linger, renderer, scene, aloft, points, camera, phone, level, plainly, light, shade, ground, finish, land, paving, clouds, sea, jet, spray, pavement, textures, cost, queue, shared,
    resize, draw, begin, steady, apart, join, settle, rehearse, opening, rest, enlist, lost, restore, show, set, measure, cut() { finish.cut(); }, get blasts() { return blasts; }, get complete() { return complete; }, get waiting() { return waiting; }, get arriving() { return late.length > 0 || hurry || anew; },
    // Everything this view asked for is here and on the card.
    get rested() { return complete && !waiting && !anew && !hurry && !queue.length && !late.length && land.settled && paving.settled; } };
}
