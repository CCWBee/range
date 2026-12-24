// RANGE world: sky and atmosphere, ocean, terrain, pavement, lighting and two shadow maps, the
// airfield scenery at the coordinates of spec 1.1, instanced airfield lights, ground clutter and
// the cloud decks. Spec: docs/specs/2026-09-06-range-v2.md section 5.5.
//
// Placement is a data table read against the library by name. An asset the library does not carry
// yet is logged once and skipped, so the scene fills in as stream B lands each mesh.
import * as THREE from '../vendor/three.module.js';
import { terrainHeight, naturalHeight, onPavement, PAVEMENT, RANGE_PADS } from '../physics.js';
import { shoreSample, shoreHeightFrom } from './shore.js';
import { LANDCOVER } from './landcover.js';
import { LANDMARKS } from './landmarks.js';
import { JERSEY } from './jersey.js';
import { ROADS } from './roads.js';
import { AIRPORT } from './airport.js';
import { tiled, inject } from './loader.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const DEG = Math.PI / 180;

// Sun direction, the vector pointing at the sun: about 11 degrees of elevation in the
// north-north-west, which is where the atmosphere shader puts its warm band.
export const SUN_DIRECTION = V3(-0.35, 0.21, -1).normalize();
// The sun's fixed light-space basis, for shadow-texel snapping (aimLight). Constant, so once.
const SUN_RIGHT = V3(0, 1, 0).cross(SUN_DIRECTION).normalize();
const SUN_UP = SUN_DIRECTION.clone().cross(SUN_RIGHT).normalize();

// Value noise and the layered sky, shared by the terrain, ocean, cloud and smoke shaders.
export const NOISE_GLSL = `
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float f=0.;float a=.5;for(int i=0;i<5;i++){f+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+13.4;a*=.5;}return f;}
vec3 atmosphere(vec3 d){
 float h=max(d.y,0.);vec3 top=vec3(.09,.24,.43);vec3 horizon=vec3(.48,.62,.73);
 vec3 col=mix(horizon,top,smoothstep(0.,.7,h));
 // Squares are written as products: GLSL ES leaves pow() undefined for a negative base, and a
 // driver that evaluates it as exp2(y*log2(x)) returns NaN. The xz epsilon keeps normalize away
 // from a zero vector at the zenith.
 float warmY=(d.y-.025)*17.;
 float warm=exp(-warmY*warmY)*pow(max(0.,dot(normalize(d.xz+vec2(1e-5,0.)),normalize(vec2(-.35,-1.)))),7.);
 col+=vec3(.30,.195,.085)*warm;
 return col;
}
vec3 skyColour(vec3 d,vec2 offset){
 vec3 col=atmosphere(d);float h=max(.025,d.y+.045);
 vec2 p=d.xz/h*.82+offset;
 // The phone tier drops the domain warp and the second fbm: the sky is drawn on every pixel before
 // anything can occlude it, so this was the largest per-pixel cost on the phone.
 #ifdef SKY_LO
 float n=fbm(p);
 #else
 float n=fbm(p+fbm(p*.5)*1.5);
 #endif
 float cover=smoothstep(.39,.66,n);
 #ifdef SKY_LO
 float layer=noise(p*2.7+vec2(11.3));
 #else
 float layer=fbm(p*2.7+vec2(11.3));
 #endif
 vec3 cloud=mix(vec3(.18,.23,.30),vec3(.55,.61,.67),layer*.8+max(0.,d.y)*.22);
 cloud+=vec3(.12,.10,.075)*pow(max(0.,-d.z),4.)*exp(-h*4.);
 col=mix(col,cloud,cover*smoothstep(-.012,.10,d.y));
 col=mix(col,vec3(.50,.55,.59),exp(-abs(d.y)*85.)*.34);
 return col;
}`;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Yaw in degrees clockwise from north (heading 000 is -Z) as a three.js rotation about +Y.
const yawToRotation = (degrees) => -degrees * DEG;

// ---------------------------------------------------------------------------------------------
// Placement tables (spec 1.1). Each entry is {asset, places: [[x, z, yawDegrees], ...]}.
// ---------------------------------------------------------------------------------------------

export function placements() {
  const list = [];
  const add = (asset, places) => list.push({ asset, places });

  add('tower', [[363.7, -1198.6, 0]]);
  add('fire_station', [[153, -1050, 180]]);
  add('fuel_tank', [[395, -850, 0], [410, -850, 0]]);
  add('windsock', [[-30, -520, 0]]);
  add('bowser', [[270, -940, 60]]);
  add('tractor', [[245, -920, 30]]);
  add('gpu_cart', [[220, -955, 0], [268, -1000, 0]]);
  add('fire_tender', [[170, -1040, 180]]);
  add('sign', [[65, -700, 0], [70, -1500, 0]]);

  // Range pads: containers and gabion blocks scattered within 60 m of each hardstand centre.
  const random = mulberry32(20260906);
  const containers = [];
  const hescos = [];
  const hulks = [];
  for (const [px, pz] of RANGE_PADS) {
    const hulkYaw = random() * 360, near = [];
    for (let i = 0; i < 20; i++) {
      const angle = random() * Math.PI * 2;
      const radius = 22 + random() * 38;
      const spot = [px + Math.cos(angle) * radius, pz + Math.sin(angle) * radius, random() * 360];
      (i % 2 ? hescos : containers).push(spot);
      near.push(spot);
    }
    // An old wreck, off the hardstand and in the first gap between the others: beside the vehicle it looked like a
    // second one that had come through the strike.
    for (let angle = 0; angle < Math.PI * 2; angle += .1) {
      const x = px + Math.cos(angle) * 36, z = pz + Math.sin(angle) * 36;
      if (near.some((spot) => Math.hypot(spot[0] - x, spot[1] - z) < 8)) continue;
      hulks.push([x, z, hulkYaw]);
      break;
    }
  }
  add('container', containers);
  add('hesco', hescos);
  add('target_hulk', hulks);

  return list;
}

// Fence posts every 12 m along the perimeter roads (spec 5.5).
function fencePosts() {
  const posts = [];
  for (let z = -390; z > -1835; z -= 12) posts.push([-65, z, 0]);
  return posts;
}

// ---------------------------------------------------------------------------------------------
// Airfield lighting: every lamp is an emissive body plus an additive glow billboard.
// ---------------------------------------------------------------------------------------------

const LAMP_COLOURS = {
  white: 0xffeccd,
  green: 0x36ff92,
  red: 0xff3c28,
  blue: 0x4a86ff,
  amber: 0xffb352,
};

function lampPlacements() {
  const lamps = { white: [], green: [], red: [], blue: [], amber: [] };
  // Runway edge lights every 60 m, both sides, from the 36 threshold at z = 300 to the 18 end.
  for (let z = -400; z >= -1840; z -= 51) { lamps.white.push([-8.5, 0.22, z]); lamps.white.push([31.1, 0.22, z]); }
  // Threshold bars: green facing runway 36 at its threshold, red at the far end.
  for (let x = -7; x <= 30; x += 4) { lamps.green.push([x, 0.22, -440]); lamps.red.push([x, 0.22, -1765]); }
  // Taxiway edge lights blue, centreline green, along the parallel taxiway.
  for(const polygon of AIRPORT.pavement)for(let i=0;i<polygon.points.length;i+=4){
    const [x,z]=polygon.points[i];if(x>40)lamps.blue.push([x,.22,z]);
  }
  // Approach bars every 150 m out to 900 m off the 36 threshold, five lamps to a bar.
  for (let k = 1; k <= 6; k++) {
    const z = -440 + 85 * k;
    for (let i = -2; i <= 2; i++) lamps.white.push([11.3+i * 3, Math.max(.6,terrainHeight(11.3,z)+.6), z]);
  }
  // PAPI, four boxes on the left of runway 36, 300 m in from the threshold. Two show white and
  // two red on the correct three-degree slope, which is what the frame should read.
  for (let i = 0; i < 4; i++) {
    const x = -25 - i * 7;
    (i < 2 ? lamps.white : lamps.red).push([x, 0.9, -690]);
  }
  return lamps;
}

// The terrain surface that the shader discards below: fragments under the sea-bed cut never show,
// because the water plane is drawn over where they would be.
const TERRAIN_CUT = +(JERSEY.seaLevel + 0.2).toFixed(2);

// The terrain mesh: the height grid at every point on the desktop, every other point on the phone
// (the same extent at twice the spacing, a quarter of the triangles, every vertex still on the true
// height). Normals are taken from the whole grid first and the triangles that lie wholly under the
// cut are dropped afterwards, so a coastal vertex keeps the normal it had with its wet neighbours
// and the shore lights as before. A triangle goes only when all three corners are under the cut,
// the height being linear across it, so every fragment of it was one the shader discarded; the
// 1 cm margin keeps float32 rounding from deciding a borderline triangle.
export function terrainGeometry(tier = 'desktop') {
  const stride = tier === 'mobile' ? 2 : 1;
  const nx = Math.ceil(JERSEY.nx / stride);
  const nz = Math.ceil(JERSEY.nz / stride);
  const spacing = JERSEY.spacing * stride;
  const positions = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const index = j * nx + i;
      const x = JERSEY.originX + i * spacing;
      const z = JERSEY.originZ + j * spacing;
      positions[index * 3] = x;
      positions[index * 3 + 1] = terrainHeight(x, z);
      positions[index * 3 + 2] = z;
    }
  }
  const indices = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let k = 0;
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      indices[k++] = a; indices[k++] = c; indices[k++] = b;
      indices[k++] = b; indices[k++] = c; indices[k++] = d;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  // Without UVs the base moor texture sampled a single texel across the whole landscape.
  const terrainUv = new Float32Array(nx * nz * 2);
  for (let i = 0; i < nx * nz; i++) { terrainUv[i * 2] = positions[i * 3] / 60; terrainUv[i * 2 + 1] = positions[i * 3 + 2] / 60; }
  geometry.setAttribute('uv', new THREE.BufferAttribute(terrainUv, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  const wet = TERRAIN_CUT - 0.01;
  let kept = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t], b = indices[t + 1], c = indices[t + 2];
    if (positions[a * 3 + 1] < wet && positions[b * 3 + 1] < wet && positions[c * 3 + 1] < wet) continue;
    indices[kept++] = a; indices[kept++] = b; indices[kept++] = c;
  }
  geometry.setIndex(new THREE.BufferAttribute(indices.slice(0, kept), 1));
  geometry.computeBoundingSphere();
  return { geometry, nx, nz, spacing, quads: (nx - 1) * (nz - 1), triangles: kept / 3 };
}

// Instances grouped into square cells of `size` metres, so each cell can be an InstancedMesh with
// its own bounding sphere. One mesh for the whole island has an island-wide sphere that meets every
// view frustum, so every instance went through the main pass and both shadow passes however far
// away it stood. items are {x, z, ...}; the result is a Map of cell key to its items, in the order
// the items came in.
export function bucketByCell(items, size) {
  const cells = new Map();
  for (const item of items) {
    const key = Math.floor(item.x / size) + ',' + Math.floor(item.z / size);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(item);
  }
  return cells;
}

// The woodland trees, as [x, y, z, size, angle] on the OpenStreetMap woodland and orchard areas.
// Pure of the scene, so the placement can be counted without a renderer.
export function woodlandPositions(tier = 'desktop') {
  const random = mulberry32(4901), positions = [];
  const contains = (x, z, p) => {
    let inside = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const a = p[i], b = p[j];
      if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  };
  for (const area of LANDCOVER) {
    if (!/wood|forest|orchard/.test(area.kind)) continue;
    const p = area.points, xs = p.map((q) => q[0]), zs = p.map((q) => q[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const attempts = Math.min(250, Math.ceil((x1 - x0) * (z1 - z0) / 550));
    for (let i = 0; i < attempts && positions.length < (tier === 'mobile' ? 1200 : 3600); i++) {
      const x = x0 + random() * (x1 - x0), z = z0 + random() * (z1 - z0), y = terrainHeight(x, z);
      if (y < JERSEY.seaLevel + 5 || onPavement(x, z) || !contains(x, z, p)) continue;
      positions.push([x, y, z, .65 + random() * .7, random() * Math.PI * 2]);
    }
  }
  return positions;
}

// The cell size for trees, in metres. Estimated from the real placement and library, the tree
// triangles of a main pass plus both shadow passes at the take-off pose fall from 1.09 M at 2 km
// (28 cells) to 0.85 M at 1.5 km (41 cells) and 0.64 M at 1 km (70 cells); 1.5 km keeps the draw
// calls added by trees and clutter near a hundred.
const CELL = 1500;
// Grass and gorse are four-triangle quads in the main pass only, so their cells are twice as wide:
// a quarter as many draw calls for most of the same culling.
const CLUTTER_CELL = 4000;

// ---------------------------------------------------------------------------------------------

export class World {
  // options.tier: 'desktop' or 'mobile' (spec 2026-09-10 section 8: one 1024 shadow map).
  constructor(renderer, library, options = {}) {
    this.tier = options.tier || 'desktop';
    this.renderer = renderer;
    this.library = library;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x8a857b, 0.000105);
    this.time = 0;
    this.blastImpulse={value:new THREE.Vector4(0,0,100,0)};
    this.windTime={value:0};
    this.animated = [];
    this.quadGeometry = this.geometryOf('quad') || new THREE.PlaneGeometry(1, 1);
    this.buildTimes = {};
  }

  // The island is built in stages, in this order, with step(fraction, legend) awaited before each:
  // main.js hands the page a frame there, so the load gauge moves and the page stays responsive
  // rather than freezing for the whole build. buildTimes keeps each stage's milliseconds.
  async build(step = async () => {}) {
    const stages = [
      ['SKY AND SEA', () => { this.buildSky(); this.buildLighting(); this.buildOcean(); }],
      ['TERRAIN', () => { this.buildTerrain(); this.buildPavement(); }],
      ['BUILDINGS', () => { this.buildScenery(); this.buildLamps(); }],
      ['FIELDS', () => this.buildClutter()],
      ['WOODLAND', () => this.buildWoodland()],
      ['CLOUDS', () => { this.buildClouds(); this.buildTownLights(); }],
    ];
    for (let i = 0; i < stages.length; i++) {
      const [name, run] = stages[i];
      await step(i / stages.length, `BUILDING · ${name}`);
      const t0 = performance.now();
      run();
      this.buildTimes[name] = Math.round(performance.now() - t0);
    }
    return this;
  }

  // The first geometry of an asset, for the cases where a single mesh is wanted.
  geometryOf(name) {
    const parts = this.library.geometries[name];
    return parts && parts.length ? parts[0].geometry : null;
  }

  // ------------------------------------------------------------------------- sky and environment

  buildSky() {
    const skyTexture = this.library.texture('sky');
    if (skyTexture) { skyTexture.colorSpace = THREE.SRGBColorSpace; skyTexture.wrapS = THREE.RepeatWrapping; }
    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: {
        offset: { value: new THREE.Vector2() }, panorama: { value: skyTexture }, hasMap: { value: skyTexture ? 1 : 0 },
        // The sea is drawn after the sky and covers every pixel whose ray hits the plane inside the
        // far plane, so the sky skips those pixels (see the shader). Off for the environment cube,
        // which has no sea in it. seaFar follows the camera's far plane.
        seaCover: { value: 1 }, seaY: { value: JERSEY.seaLevel }, seaFar: { value: 65000 },
      },
      vertexShader: 'varying vec3 direction;void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 direction;uniform sampler2D panorama;uniform vec2 offset;uniform float hasMap;uniform float seaCover;uniform float seaY;uniform float seaFar;${this.tier === 'mobile' ? '\n#define SKY_LO' : ''}${NOISE_GLSL}
void main(){vec3 d=normalize(direction);
 // The ocean plane (120 km square, following the camera) is drawn over the sky and writes no depth,
 // so the sky behind it was shaded for nothing. Where a ray from above the water meets the plane
 // well inside both the plane's extent and the far plane, the ocean covers the pixel: skip the sky
 // there. A discarded pixel is discarded for all its samples, and near the horizon one pixel spans
 // a huge range of reach (the plane's far edge sits under a pixel of the horizon), so the test is
 // made on the pixel's upper edge, one fwidth of d.y higher than its centre: a pixel is skipped only
 // when even its highest sample lies on sea well inside the plane and the far plane.
 float pixel=fwidth(d.y);
 if(seaCover>.5){
  float height=cameraPosition.y-seaY;
  float below=-d.y-pixel;
  if(height>2.&&below>1e-4){
   float reach=height/below;
   if(reach*length(d.xz)<58000.&&reach<seaFar*.95)discard;
  }
 }
 vec2 uv=vec2(atan(d.z,d.x)/6.2831853+.5+offset.x*.025,asin(clamp(d.y,-1.,1.))/3.14159265+.5);
 vec3 col=hasMap>.5?mix(texture2D(panorama,uv).rgb,skyColour(d,offset),.55):skyColour(d,offset);
 gl_FragColor=vec4(col,1.);}`,
    });
    const skyGeometry = this.geometryOf('sky') || new THREE.SphereGeometry(1, 32, 20);
    this.sky = new THREE.Mesh(skyGeometry, this.skyMaterial);
    this.sky.scale.setScalar(40000);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -3;
    this.sky.castShadow = false;
    this.sky.receiveShadow = false;
    this.scene.add(this.sky);

    this.skyGeometry = skyGeometry;
    this.captureEnvironment();
  }

  // The same sky, captured to a cube map, gives the aircraft and the puddles their reflections. A
  // method, not inline in buildSky, because it is a render-target texture: after a lost WebGL context
  // three.js cannot re-upload it, so main.js calls this again on restore. The capture cube and the
  // PMREM generator's scratch target are disposed once the environment is made (together about
  // 44 MB of GPU memory that was otherwise held for the whole session), and the phone captures at
  // 256, a quarter of the memory, for reflections that are blurred by roughness anyway.
  captureEnvironment() {
    const environmentScene = new THREE.Scene();
    const environmentSky = new THREE.Mesh(this.skyGeometry, this.skyMaterial);
    environmentSky.scale.setScalar(100);
    environmentScene.add(environmentSky);
    const target = new THREE.WebGLCubeRenderTarget(this.tier === 'mobile' ? 256 : 512, { type: THREE.HalfFloatType });
    this.skyMaterial.uniforms.seaCover.value = 0; // no sea in the cube, so its lower half stays sky
    new THREE.CubeCamera(0.1, 200, target).update(this.renderer, environmentScene);
    this.skyMaterial.uniforms.seaCover.value = 1;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const environment = pmrem.fromCubemap(target.texture);
    this.environmentTarget?.dispose();
    this.environmentTarget = environment;
    this.scene.environment = environment.texture;
    target.dispose();
    pmrem.dispose();
  }

  // ------------------------------------------------------------------------- lighting and shadows

  buildLighting() {
    this.scene.add(new THREE.HemisphereLight(0xb9c6d3, 0x41453b, 1.9));
    const make = (footprint, height, distance, bias, normalBias) => {
      const light = new THREE.DirectionalLight(0xffedce, 0.75);
      light.castShadow = true;
      const size = this.tier === 'mobile' ? 1024 : 2048;
      light.shadow.mapSize.set(size, size);
      // The shadow camera is sized by ground footprint: a square of side W seen from 11 degrees
      // of elevation and 19 degrees off the axis needs 1.27 W across and W sin(11) plus the
      // caster height along the light.
      const half = footprint * 0.635;
      const vertical = footprint * 0.5 * Math.sin(11.2 * DEG) + height;
      const camera = light.shadow.camera;
      camera.left = -half; camera.right = half;
      camera.top = vertical; camera.bottom = -vertical;
      camera.near = 1; camera.far = distance * 2 + footprint;
      light.shadow.bias = bias;
      light.shadow.normalBias = normalBias;
      light.shadow.radius = 4;
      light.userData.distance = distance;
      this.scene.add(light);
      this.scene.add(light.target);
      return light;
    };
    // Near: a 70 m square on the aircraft, which is what carries its own shadow and the shadows
    // of anything it taxis past. Far: an 800 m square ahead of the camera for the buildings.
    this.nearLight = make(70, 6, 260, -0.00012, 0.06);
    this.farLight = make(800, 24, 2200, -0.0006, 0.9);
    // The mobile tier keeps the aircraft's own shadow and has no far map for the buildings. It also
    // drops the far light altogether rather than keeping it unshadowed: it had the same
    // colour, angle and 0.75 as the near light, so every lit fragment paid for a second sun that
    // only half-filled the aircraft's shadow. The near light carries both at 1.5, and the shadow
    // near the aircraft now reads as dark as the desktop's.
    if (this.tier === 'mobile') {
      this.farLight.castShadow = false;
      this.scene.remove(this.farLight, this.farLight.target);
      this.nearLight.intensity = 1.5;
    }
  }

  // ------------------------------------------------------------------------- ocean

  buildOcean() {
    // The sea's surface helpers. The string starts on a new line: NOISE_GLSL ends in a brace, and
    // a #ifdef after it on the same line fails to compile.
    const SEA_GLSL = `
// The sea's surface, 23 September 2026 (docs/specs/2026-09-23-water-tiling.md). Before this it was
// two crossed sines on the world axes, whose sum repeated every 70 to 105 m as an egg-crate lattice
// and aliased into moire towards the horizon. Chosen by a design panel (run wf_ad44ed3c-8b4) from
// four proposals: a directional spectrum, grafted with integer-hash gradient noise.
//
// seaNoised: gradient noise with an integer hash (no table to repeat, exact at 60 km) and analytic
// derivatives; x the value, yz the gradient. Value noise() would not do here: its maxima sit on its
// lattice and its gradient vanishes along every cell edge, so anything driven by it shows its grid.
vec2 seaGrad(uvec2 c){c&=uvec2(65535u);c=1103515245u*((c>>1u)^c.yx);uint n=1103515245u*(c.x^(c.y>>3u));return vec2(uvec2(n,n*747796405u)>>16u)*(2./65535.)-1.;}
vec3 seaNoised(vec2 f,uvec2 c){
 vec2 u=f*f*f*(f*(f*6.-15.)+10.);vec2 du=30.*f*f*(f*(f-2.)+1.);
 vec2 ga=seaGrad(c),gb=seaGrad(c+uvec2(1u,0u)),gc=seaGrad(c+uvec2(0u,1u)),gd=seaGrad(c+uvec2(1u));
 float va=dot(ga,f),vb=dot(gb,f-vec2(1.,0.)),vc=dot(gc,f-vec2(0.,1.)),vd=dot(gd,f-1.);
 float k4=va-vb-vc+vd;
 return vec3(va+u.x*(vb-va)+u.y*(vc-va)+u.x*u.y*k4,ga+u.x*(gb-ga)+u.y*(gc-ga)+u.x*u.y*(ga-gb-gc+gd)+du*(u.yx*k4+vec2(vb,vc)-va));
}
// One octave at point p (in cells), seeded by an offset to its lattice.
float seaNoise1(vec2 p,uvec2 seed){vec2 i=floor(p);return seaNoised(p-i,uvec2(ivec2(i))+seed).x;}
// The directional spectrum: plane waves on deep-water dispersion. SEA_K row: xy the wavevector in
// cycles per metre (direction over wavelength), z the frequency in hertz, w the slope amplitude times
// the wavelength, so xy*w is the slope. Directions spread about a wind of 52 degrees from +X and none
// lies on a world axis; wavelengths step by uneven ratios (97 m to 1.3 m), so no two waves share a
// lattice. SEA_J row: x a phase offset, y how many cycles the patch field bends the crests, z and w
// the rate and offset of the envelope that makes each wave rise and fade in its own patches of sea.
// The phone runs first (Charles, 23 September: "it needs to run"): four randomly oriented waves (88,
// 20, 9 and 4.4 m, strengthened to keep the same slope and glitter), envelopes from the cheap value
// noise, no crest bending and no foam, which is about the cost of the old two crossed sines.
#ifdef OCEAN_HI
#define SEA_N 10
const vec4 SEA_K[10]=vec4[10](
 vec4(.00498,.00899,.1267,2.0994),
 vec4(.01492,.00633,.1591,1.6339),
 vec4(.00313,.02552,.2003,1.1446),
 vec4(.03472,.02523,.2589,.7084),
 vec4(-.01109,.07005,.3328,.4425),
 vec4(.11243,.02803,.4253,.2709),
 vec4(.05864,.18047,.5443,.1602),
 vec4(.27679,.14717,.6996,.0939),
 vec4(-.14403,.47109,.8770,.0557),
 vec4(.50081,.57611,1.0917,.0334));
const vec4 SEA_J[10]=vec4[10](
 vec4(.13,.55,1.31,.17),
 vec4(.71,-.65,1.87,.62),
 vec4(.38,.70,2.29,.41),
 vec4(.94,-.90,1.53,.88),
 vec4(.27,1.10,2.71,.29),
 vec4(.59,-1.00,1.69,.73),
 vec4(.06,1.30,2.13,.05),
 vec4(.83,-1.20,1.41,.54),
 vec4(.47,1.45,2.47,.36),
 vec4(.21,-1.55,1.77,.91));
#else
#define SEA_N 4
const vec4 SEA_K[4]=vec4[4](
 vec4(.00585,.00973,.1331,3.2717),
 vec4(.00710,.05052,.2822,.9036),
 vec4(.08943,.06032,.4104,.4273),
 vec4(-.09986,.20475,.5964,.1470));
const vec4 SEA_J[4]=vec4[4](
 vec4(.13,0.,1.31,.17),
 vec4(.38,0.,2.29,.41),
 vec4(.94,0.,1.53,.88),
 vec4(.27,0.,2.71,.29));
#endif
// The slope field at p. Each wave fades by its own cycles per pixel along both screen axes, so it is
// gone before it can alias (anisotropic: at a grazing angle a wave running towards the camera goes
// first), and nothing fades at a fixed distance; a wave already faded skips its cosine. Phases wrap
// in whole cycles before the cosine, so 60 km and a long session stay exact.
vec2 seaSlope(vec2 p,vec2 dx,vec2 dy,float t,float j){
 vec2 g=vec2(0.);
 for(int i=0;i<SEA_N;i++){
  vec4 k=SEA_K[i];vec4 q=SEA_J[i];
  float att=1.-smoothstep(.08,.3,abs(dot(k.xy,dx))+abs(dot(k.xy,dy)));
  if(att<=0.)continue;
  float u=abs(fract(j*q.z+q.w)*2.-1.);
  float ph=fract(dot(k.xy,p))-fract(k.z*t)+q.x+q.y*j;
  g+=k.xy*(k.w*att*(.45+1.1*u*u*(3.-2.*u))*cos(6.2831853*ph));
 }
 return g;
}`;
    // The water plane is built here rather than taken from the library: it is one quad, and the
    // v2 scenery list drops the old `ocean` asset. The shader is tier-gated with a compile-time
    // OCEAN_HI define so the phone runs a lighter fragment path (see below), because at pixel ratio
    // 2 the sea fills much of a coastal frame.
    const hi = this.tier !== 'mobile';
    // A baked signed coast-distance field over the island bounds: negative metres at sea, positive
    // on land, sampled once from the same OpenStreetMap coastline the terrain uses. It gives the
    // water a shallow turquoise shelf and (desktop) a breaker line without the shader sampling the
    // terrain. 512 texels over 20 km is 39 m each, so the linear filter is what makes the foam band
    // smooth rather than stepped.
    const N = 512, box = new THREE.Vector4(JERSEY.originX, JERSEY.originZ, (JERSEY.nx - 1) * JERSEY.spacing, (JERSEY.nz - 1) * JERSEY.spacing);
    const sdf = new Uint8Array(N * N * 2);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = box.x + (i / (N - 1)) * box.z, z = box.y + (j / (N - 1)) * box.w;
      const s = shoreSample(x, z);
      const signed = s.land ? Math.min(127, s.distance) : -Math.min(128, s.distance);
      const index=(j*N+i)*2;
      sdf[index] = Math.max(0, Math.min(255, Math.round(128 + signed)));
      // terrainHeight's own shore and grid terms, reusing this point's sample: the full call would
      // repeat the shore lookup and test the pavement polygons 262,144 times at load, and neither
      // the pavement nor the airfield blend reaches the water.
      const depth=JERSEY.seaLevel-shoreHeightFrom(s,x,z,naturalHeight(x,z),JERSEY.seaLevel);
      sdf[index+1]=Math.round(255*THREE.MathUtils.clamp((6-depth)/6,0,1));
    }
    const coastSDF = new THREE.DataTexture(sdf, N, N, THREE.RGFormat, THREE.UnsignedByteType);
    coastSDF.minFilter = coastSDF.magFilter = THREE.LinearFilter;
    coastSDF.wrapS = coastSDF.wrapT = THREE.ClampToEdgeWrapping;
    coastSDF.needsUpdate = true;
    this.oceanMaterial = new THREE.ShaderMaterial({
      depthWrite: false,
      uniforms: { time: { value: 0 }, aircraftWater: { value:new THREE.Vector4(0,0,0,0) }, waterDirection:{value:new THREE.Vector2(0,-1)},
        sunDir: { value: SUN_DIRECTION.clone() }, skyOffset: { value: new THREE.Vector2() }, coastSDF: { value: coastSDF }, islandBox: { value: box } },
      vertexShader: 'varying vec3 worldP;void main(){worldP=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(worldP,1.);}',
      fragmentShader: `varying vec3 worldP;uniform float time;uniform vec4 aircraftWater;uniform vec2 waterDirection;uniform vec3 sunDir;uniform vec2 skyOffset;uniform sampler2D coastSDF;uniform vec4 islandBox;${hi ? '\n#define OCEAN_HI' : ''}${NOISE_GLSL}${SEA_GLSL}
void main(){
 vec3 eye=normalize(cameraPosition-worldP);
 float dist=length(cameraPosition-worldP);
 // The patch field: one octave of gradient noise in rotated 244 m cells. It bends each wave's crests
 // and drives its envelope, so the locally strongest waves change from patch to patch and no crossing
 // pattern holds over more than a few hundred metres.
 vec2 dpx=dFdx(worldP.xz),dpy=dFdy(worldP.xz);
 float fp=max(length(dpx),length(dpy));
 #ifdef OCEAN_HI
 float seaPatch=clamp(.5+.75*seaNoise1(mat2(.8,.6,-.6,.8)*worldP.xz*.0041,uvec2(0u)),0.,1.);
 #else
 float seaPatch=noise(mat2(.8,.6,-.6,.8)*worldP.xz*.0041);
 #endif
 vec2 slope=seaSlope(worldP.xz,dpx,dpy,time,seaPatch);
 #ifdef OCEAN_HI
 // Calmer and rougher stretches (cat's paws) at about 430 m, desktop only; they also gate the foam.
 float rough=smoothstep(.3,.7,.5+.75*seaNoise1(mat2(.6,-.8,.8,.6)*worldP.xz*.0023,uvec2(911u,3571u)));
 slope*=mix(.75,1.2,rough);
 #endif
 vec3 normal=normalize(vec3(-slope.x,1.,-slope.y));
 // A restrained surface disturbance under a very low pass gives a nearby scale reference. It fades
 // with height and is only computed where it exists, not across the whole sea, so it costs nothing
 // on open water. It is a visual cue, not a fluid simulation of jet exhaust.
 vec2 offset=worldP.xz-aircraftWater.xy;
 float aft=-dot(offset,waterDirection);
 float across=dot(offset,vec2(-waterDirection.y,waterDirection.x));
 float spread=5.+max(0.,aft)*.10;
 float acrossQ=across/spread;
 float envelope=exp(-acrossQ*acrossQ)*smoothstep(-8.,6.,aft)*(1.-smoothstep(12.,110.,aft))*aircraftWater.z;
 if(envelope>.001){
  float ripple=sin(across*.7+aft*.12-time*5.+noise(worldP.xz*.13)*4.);
  normal.xz+=vec2(-waterDirection.y,waterDirection.x)*ripple*envelope*.025;
  normal=normalize(normal);
 }
 vec3 reflection=reflect(-eye,normal);
 // Reflect the full cloudy sky on desktop so the sea and sky read as one wet dusk; the plain
 // gradient on mobile, because skyColour evaluates fbm twice per fragment.
 #ifdef OCEAN_HI
 vec3 reflected=skyColour(reflection,skyOffset);
 #else
 vec3 reflected=atmosphere(reflection);
 #endif
 float fres=pow(1.-max(0.,dot(eye,normal)),4.);
 vec3 c=mix(vec3(.025,.14,.20),reflected,.18+fres*.8);
 // Low-sun specular glitter. The flat plane's normal carries the chop, so a tight lobe against the
 // sun breaks into a dusk track across the water: the single strongest cue at this light angle.
 vec3 hvec=normalize(eye+sunDir);
 float ndh=max(0.,dot(normal,hvec));
 c+=vec3(1.,.82,.55)*pow(ndh,90.)*.6;
 #ifdef OCEAN_HI
 c+=vec3(1.,.72,.42)*pow(ndh,240.)*1.1;
 c+=vec3(.5,.36,.2)*pow(ndh,26.)*.12;
 #endif
 // Foam sparkle on gradient noise in rotated 10 m cells, whose maxima do not sit on a lattice;
 // widened by its own derivative and gone once a pixel covers 1.5 to 4 m of sea. Desktop only.
 #ifdef OCEAN_HI
 float foam=.5+.75*seaNoise1(mat2(.6,.8,-.8,.6)*worldP.xz*.1+vec2(time*.1,0.),uvec2(4099u,2311u));
 float foamAA=max(fwidth(foam),1e-4);
 c+=vec3(.03)*smoothstep(.72-foamAA,.92+foamAA,foam)*(1.-smoothstep(1.5,4.,fp))*(.4+.6*rough);
 #endif
 if(envelope>.001)c+=vec3(.09,.11,.12)*envelope*smoothstep(.35,.8,fbm(worldP.xz*.43+time*.4));
 // Shoreline, from the baked signed coast distance: a shallow turquoise shelf near land, and on the
 // desktop tier a soft animated breaker on the seaward side.
 vec2 iuv=(worldP.xz-islandBox.xy)/islandBox.zw;
 if(iuv.x>0.&&iuv.x<1.&&iuv.y>0.&&iuv.y<1.){
  vec2 shoreSample=texture2D(coastSDF,iuv).rg;
  float shoreD=shoreSample.r*255.-128.;
  float sea=max(0.,-shoreD);
  c=mix(c,vec3(.055,.22,.25),(1.-smoothstep(0.,120.,sea))*shoreSample.g*.65);
  #ifdef OCEAN_HI
  float surf=(1.-smoothstep(0.,38.,sea))*(.5+.5*sin(sea*.35-time*2.2+fbm(worldP.xz*.2)*3.));
  c=mix(c,vec3(.9,.94,.95),surf*.25*shoreSample.g*step(0.,-shoreD));
  #endif
 }
 float fog=1.-exp(-dist*.00009);
 c=mix(c,vec3(.44,.51,.55),fog);
 gl_FragColor=vec4(c,1.);}`,
    });
    const plane = new THREE.PlaneGeometry(120000, 120000);
    plane.rotateX(-Math.PI / 2);
    this.ocean = new THREE.Mesh(plane, this.oceanMaterial);
    this.ocean.position.y = JERSEY.seaLevel;
    this.ocean.frustumCulled = false;
    this.ocean.renderOrder = -2;
    this.scene.add(this.ocean);
  }

  // ------------------------------------------------------------------------- terrain

  buildTerrain() {
    const airportCanvas=document.createElement('canvas');airportCanvas.width=airportCanvas.height=1024;
    const airportContext=airportCanvas.getContext('2d');airportContext.fillStyle='white';
    for(const p of AIRPORT.pavement){
      airportContext.beginPath();
      for(const ring of [p.points,...p.holes]){ring.forEach(([x,z],i)=>{const u=(x+100)/800*1024,v=(z+2000)/1800*1024;if(i)airportContext.lineTo(u,v);else airportContext.moveTo(u,v);});airportContext.closePath();}
      airportContext.fill('evenodd');
    }
    const airportMap=new THREE.CanvasTexture(airportCanvas);airportMap.flipY=false;
    airportMap.minFilter=airportMap.magFilter=THREE.NearestFilter;airportMap.generateMipmaps=false;
    const coverCanvas=document.createElement('canvas');coverCanvas.width=coverCanvas.height=2048;
    const coverContext=coverCanvas.getContext('2d');
    coverContext.fillStyle='#000';coverContext.fillRect(0,0,2048,2048);
    for(const area of LANDCOVER){
      coverContext.fillStyle=area.kind==='beach'?'#0000ff':/wood|forest|orchard/.test(area.kind)?'#00ff00':area.kind==='meadow'?'#006600':`rgb(${80+area.id%175},0,0)`;
      coverContext.beginPath();
      area.points.forEach(([x,z],i)=>{const u=(x-JERSEY.originX)/20000*2048,v=(z-JERSEY.originZ)/20000*2048;if(i)coverContext.lineTo(u,v);else coverContext.moveTo(u,v);});
      coverContext.closePath();coverContext.fill();
    }
    // The alpha channel carries mapped field edges, avoiding another texture or coplanar geometry.
    // These are a visual hedge treatment of parcel boundaries, not surveyed individual hedges.
    coverContext.globalCompositeOperation='destination-out';
    coverContext.strokeStyle='rgba(0,0,0,.65)';coverContext.lineWidth=.55;coverContext.lineJoin='round';
    for(const area of LANDCOVER){
      if(!/^(farmland|meadow)$/.test(area.kind))continue;
      coverContext.beginPath();
      area.points.forEach(([x,z],i)=>{const u=(x-JERSEY.originX)/20000*2048,v=(z-JERSEY.originZ)/20000*2048;if(i)coverContext.lineTo(u,v);else coverContext.moveTo(u,v);});
      coverContext.closePath();coverContext.stroke();
    }
    const coverMap=new THREE.CanvasTexture(coverCanvas);coverMap.flipY=false;
    // Roads are part of the terrain material, so there is no coplanar road mesh to flicker.
    const roadCanvas=document.createElement('canvas');roadCanvas.width=roadCanvas.height=2048;
    const roadContext=roadCanvas.getContext('2d');roadContext.fillStyle='#000';roadContext.fillRect(0,0,2048,2048);
    roadContext.strokeStyle='#fff';roadContext.lineWidth=1.1;roadContext.lineJoin='round';roadContext.lineCap='round';
    for(const road of ROADS){
      roadContext.lineWidth=/footway|path|steps/.test(road.kind)? .4 : /primary|secondary/.test(road.kind)?1.4:.8;
      roadContext.beginPath();
      road.points.forEach(([x,z],i)=>{
        const u=(x-JERSEY.originX)/20000*2048,v=(z-JERSEY.originZ)/20000*2048;
        if(i===0)roadContext.moveTo(u,v);else roadContext.lineTo(u,v);
      });roadContext.stroke();
    }
    const roadMap=new THREE.CanvasTexture(roadCanvas);roadMap.flipY=false;
    const { geometry, nx, nz, spacing, quads, triangles } = terrainGeometry(this.tier);
    console.log(`RANGE: terrain ${nx} by ${nz} at ${spacing} m from the manifest grid, ${triangles} of ${quads * 2} triangles above the sea`);

    const moor = tiled(this.library.texture('moor'), this.renderer);
    this.terrainMaterial = new THREE.MeshStandardMaterial({
      color: moor ? 0xffffff : 0x2c3527, roughness: 0.95, metalness: 0, map: moor,
    });
    this.terrainMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.roadMap={value:roadMap};
      shader.uniforms.coverMap={value:coverMap};
      shader.uniforms.airportMap={value:airportMap};
      shader.vertexShader = inject(shader.vertexShader, [
        ['#include <common>', '#include <common>\nvarying vec3 worldP;'],
        ['#include <worldpos_vertex>', '#include <worldpos_vertex>\nworldP=(modelMatrix*vec4(transformed,1.)).xyz;'],
      ], 'terrain vertex shader');
      shader.fragmentShader = inject(shader.fragmentShader, [
        ['#include <common>', `#include <common>\nuniform sampler2D airportMap;uniform sampler2D roadMap;uniform sampler2D coverMap;varying vec3 worldP;${NOISE_GLSL}`],
        ['#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
 // The sea bed is dropped here so the water plane shows through along the measured shore.
 if(worldP.y < ${TERRAIN_CUT.toFixed(2)})discard;
 vec2 airportUv=(worldP.xz+vec2(100.,2000.))/vec2(800.,1800.);
 if(all(greaterThanEqual(airportUv,vec2(0.)))&&all(lessThanEqual(airportUv,vec2(1.)))&&texture2D(airportMap,airportUv).a>.5)discard;
 ${PAVEMENT.map(r=>`if(worldP.x>=${r.x0.toFixed(2)}&&worldP.x<=${r.x1.toFixed(2)}&&worldP.z>=${r.z0.toFixed(2)}&&worldP.z<=${r.z1.toFixed(2)})discard;`).join('\n')}`],
        ['#include <map_fragment>', `#include <map_fragment>
 // Two samples of the moor tile at different scales and rotations, so the repeat does not read.
 vec2 rot=vec2(worldP.x*.9397-worldP.z*.342,worldP.x*.342+worldP.z*.9397);
 vec3 fine=texture2D(map,rot/17.).rgb;
 diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*fine*2.1,.45);
 float wet=fbm(worldP.xz*.0035);
 diffuseColor.rgb*=mix(.72,1.14,smoothstep(.25,.72,wet));
 vec2 fieldCell=floor((worldP.xz+vec2(0.,worldP.x*.13))/190.);
 vec3 fieldColour=mix(vec3(.20,.34,.09),vec3(.46,.47,.18),noise(fieldCell));
 diffuseColor.rgb=mix(diffuseColor.rgb,fieldColour,.12);
 vec4 cover=texture2D(coverMap,(worldP.xz-vec2(${JERSEY.originX.toFixed(1)},${JERSEY.originZ.toFixed(1)}))/20000.);
 vec3 cropColour=mix(vec3(.19,.29,.075),vec3(.46,.42,.19),cover.r);
 diffuseColor.rgb=mix(diffuseColor.rgb,cropColour,step(.1,cover.r)*.7);
 float meadow=smoothstep(.15,.3,cover.g)*(1.-smoothstep(.55,.8,cover.g));
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.25,.35,.12),meadow*.72);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.22,.075),smoothstep(.65,.9,cover.g)*.7);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.17,.055),(1.-cover.a)*.6);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.53,.36),cover.b*.9);
 float detailFade=1.-smoothstep(.15,.6,length(fwidth(worldP.xz*.11)));
 diffuseColor.rgb*=mix(.975,.80+.35*noise(worldP.xz*.11),detailFade);
 float road=texture2D(roadMap,(worldP.xz-vec2(${JERSEY.originX.toFixed(1)},${JERSEY.originZ.toFixed(1)}))/20000.).r;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.14,.15,.15),road*.85);
 // Shingle and wet sand within 30 m of the shore.
 float shore=1.-smoothstep(${(JERSEY.seaLevel+1).toFixed(2)},${(JERSEY.seaLevel+9).toFixed(2)},worldP.y);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.37,.27),shore*.55);
 // Geological colour follows world position; steep faces expose granite rather than grass.
 // A degenerate or underflowed derivative pair would normalise a zero vector into NaN.
 vec3 faceCross=cross(dFdx(worldP),dFdy(worldP));
 vec3 faceNormal=dot(faceCross,faceCross)>1e-12?normalize(faceCross):vec3(0.,1.,0.);
 float exposed=smoothstep(.22,.72,1.-abs(faceNormal.y)+noise(worldP.xz*.028)*.14);
 float north=clamp((-worldP.x+1000.)/5000.,0.,1.);
 vec3 granite=mix(vec3(.50,.32,.24),vec3(.46,.36,.32),north);
 float strata=noise(vec2(worldP.x*.075+worldP.z*.04,worldP.y*.32));
 granite*=.72+.48*strata;
 diffuseColor.rgb=mix(diffuseColor.rgb,granite,exposed);
 // Drainage ditches down both sides of the runway at 45 m.
 float ditchQ=(abs(worldP.x)-45.)*.5;
 float ditch=exp(-ditchQ*ditchQ)*step(-2560.,worldP.z)*step(worldP.z,360.);
 diffuseColor.rgb*=1.-ditch*.55;`],
        ['#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
 roughnessFactor=mix(.98,.88,smoothstep(.25,.72,wet)); // wet from map_fragment, same main()`],
      ], 'terrain fragment shader');
    };
    this.terrain = new THREE.Mesh(geometry, this.terrainMaterial);
    this.terrain.receiveShadow = true;
    this.terrain.frustumCulled = false;
    this.scene.add(this.terrain);
  }

  // ------------------------------------------------------------------------- pavement and markings

  buildPavement() {
    // The painted markings stand 14 mm over the pavement, which the depth buffer cannot separate
    // from 2 km out; pull them forward like the tyre marks. Only the markings use this material.
    const marking = this.library.materials.airport_marking;
    if (marking) Object.assign(marking, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const concrete = tiled(this.library.texture('concrete'), this.renderer);
    const concreteNormal = tiled(this.library.texture('concrete_normal'), this.renderer, false);
    const tarmac = tiled(this.library.texture('tarmac'), this.renderer);
    const surface = (map, normalMap, colour, seams) => {
      const material = new THREE.MeshStandardMaterial({
        color: colour, roughness: 0.55, metalness: 0.04, map, normalMap,
      });
      material.envMapIntensity = 0.55;
      material.onBeforeCompile = (shader) => {
        shader.vertexShader = inject(shader.vertexShader, [
          ['#include <common>', '#include <common>\nvarying vec3 worldP;'],
          ['#include <worldpos_vertex>', '#include <worldpos_vertex>\nworldP=(modelMatrix*vec4(transformed,1.)).xyz;'],
        ], 'pavement vertex shader');
        shader.fragmentShader = inject(shader.fragmentShader, [
          ['#include <common>', `#include <common>\nvarying vec3 worldP;${NOISE_GLSL}`],
          ['#include <map_fragment>', `#ifdef USE_MAP
 diffuseColor*=texture2D(map,worldP.xz/9.);
 #endif
 ${seams ? `
 // Cast slab seams every 7 m, with the tar line darker where water sits in it.
 vec2 slab=abs(fract(worldP.xz/7.)-.5);
 float seam=smoothstep(.482,.496,max(slab.x,slab.y));
 diffuseColor.rgb*=mix(1.,.42,seam);
 float tracks=exp(-pow(abs(worldP.x)-5.,2.)*.2)*.20;
 diffuseColor.rgb*=1.-tracks;` : `
 diffuseColor.rgb*=.86+.14*noise(worldP.xz*.4);`}`],
          ['#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
 // Standing water. The floor of 0.35 is deliberate: a lower roughness prints a hard disc of the
 // sun on the apron, which the ramp concept does not have.
 float puddle=smoothstep(.40,.64,fbm(worldP.xz*.09));
 roughnessFactor=mix(.68,.48,puddle);`],
        ], 'pavement fragment shader');
      };
      return material;
    };
    this.concreteMaterial = surface(concrete, concreteNormal, concrete ? 0x929da6 : 0x5c6268, true);
    this.tarmacMaterial = surface(tarmac || concrete, concreteNormal, tarmac ? 0x8b9095 : 0x40464a, false);

    // The runway, apron and taxiway are one engine-built surface now (buildAirportSurface); the old
    // library assets named here are only the range's own, if a pack ever carries them.
    const surfaces = [
      ['runway', this.concreteMaterial], ['apron', this.concreteMaterial],
      ['taxiway', this.tarmacMaterial],
    ];
    for (const [name, material] of surfaces) {
      if (!this.library.has(name)) continue;
      const group = this.library.asset(name, material);
      group.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
      this.scene.add(group);
    }
    this.buildAirportSurface();
    for (const name of ['markings', 'runway_markings']) {
      if (!this.library.has(name)) continue;
      const group = this.library.asset(name);
      group.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
      this.scene.add(group);
      break;
    }
    this.buildTyreMarks();
  }

  // The airport pavement, built in the engine from the surveyed AIRPORT plan, from the same polygons
  // the terrain shader discards under. The Blender-baked `pavement` asset triangulated the union with
  // an unconstrained Delaunay and `covers()` filter that left the 08 threshold with no triangles, so
  // the discarded terrain there showed the reflected sky and ocean through the gap. Building from the
  // authoritative outline, the way roads and land cover are built, cannot leave a hole.
  buildAirportSurface() {
    const H = 0.015;
    const positions = [];
    const indices = [];
    for (const poly of AIRPORT.pavement) {
      const base = positions.length / 3;
      const contour = poly.points.map(([x, z]) => new THREE.Vector2(x, z));
      const holes = poly.holes.map((h) => h.map(([x, z]) => new THREE.Vector2(x, z)));
      for (const v of [contour, ...holes].flat()) positions.push(v.x, H, v.y);
      // triangulateShape winds clockwise once x,z map straight down to the ground, so each face is
      // reversed to face up; left as returned, the whole surface is back-face culled and the hole
      // returns.
      for (const f of THREE.ShapeUtils.triangulateShape(contour, holes)) {
        indices.push(base + f[0], base + f[2], base + f[1]);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const surface = new THREE.Mesh(geometry, this.concreteMaterial);
    surface.receiveShadow = true;
    this.scene.add(surface);

    // The weapons-range hardstands, the six pads the old `pavement` asset also carried.
    const pad = new THREE.BoxGeometry(35, 0.12, 45);
    for (const [x, z] of [[-950, -3900], [-1090, -4050], [-800, -4170], [-1040, -4300], [-1220, -4190], [-860, -4430]]) {
      const box = new THREE.Mesh(pad, this.concreteMaterial);
      box.position.set(x, -0.06, z);
      box.receiveShadow = true;
      this.scene.add(box);
    }
  }

  // Rubber laid down in the touchdown zones, as dark alpha streaks on the runway.
  buildTyreMarks() {
    const material = new THREE.MeshBasicMaterial({
      color: 0x14181a, transparent: true, opacity: 0.45, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = inject(shader.vertexShader, [
        ['#include <common>', '#include <common>\nvarying vec2 streakUv;'],
        ['#include <uv_vertex>', '#include <uv_vertex>\nstreakUv=uv;'],
      ], 'tyre mark vertex shader');
      shader.fragmentShader = inject(shader.fragmentShader, [
        ['#include <common>', '#include <common>\nvarying vec2 streakUv;'],
        ['#include <color_fragment>', `#include <color_fragment>
 float fade=pow(max(0.,sin(streakUv.y*3.14159)),2.)*pow(max(0.,sin(streakUv.x*3.14159)),4.);
 float wearS=sin(streakUv.x*65.);
 float wear=.35+.65*wearS*wearS;
 diffuseColor.a*=fade*wear;`],
      ], 'tyre mark fragment shader');
    };
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.rotateX(-Math.PI / 2);
    const marks = [];
    for (const zone of [-690, -1510]) {
      for (let i = 0; i < 26; i++) {
        const side = i % 2 ? 1 : -1;
        const z = zone + (i - 13) * 9 * (zone < 0 ? -1 : 1);
        marks.push([AIRPORT.centre[0]+side * (4.5 + (i % 3)), 0.04, z, 1.4 + (i % 4) * 0.4, 16 + (i % 5) * 4]);
      }
    }
    const mesh = new THREE.InstancedMesh(geometry, material, marks.length);
    const matrix = new THREE.Matrix4();
    marks.forEach((m, i) => {
      matrix.makeScale(m[3], 1, m[4]);
      matrix.setPosition(m[0], m[1], m[2]);
      mesh.setMatrixAt(i, matrix);
    });
    mesh.computeBoundingSphere();
    this.scene.add(mesh);
  }

  // ------------------------------------------------------------------------- scenery

  buildScenery() {
    for (const site of LANDMARKS) {
      if (!this.library.has(site.asset)) continue;
      const group=this.library.asset(site.asset);
      group.name=site.name;
      group.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
      this.scene.add(group);
    }
    const headlandRock = this.library.materials.gorey_rock;
    if (headlandRock) {
      headlandRock.onBeforeCompile = shader => {
        shader.vertexShader = inject(shader.vertexShader, [
          ['#include <common>', '#include <common>\nvarying vec3 rockP;'],
          ['#include <worldpos_vertex>', '#include <worldpos_vertex>\nrockP=(modelMatrix*vec4(transformed,1.)).xyz;'],
        ], 'headland rock vertex shader');
        shader.fragmentShader = inject(shader.fragmentShader, [
          ['#include <common>', `#include <common>\nvarying vec3 rockP;${NOISE_GLSL}`],
          ['#include <color_fragment>', `#include <color_fragment>
 float rockDetail=fbm(vec2(rockP.x*.7+rockP.y*.31,rockP.z*.7-rockP.y*.48));
 diffuseColor.rgb*=mix(.55,1.3,rockDetail);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.07,.10,.025),smoothstep(.60,.78,rockDetail)*.45);
 `],
        ], 'headland rock fragment shader');
      };
      headlandRock.customProgramCacheKey=()=> 'gorey-rock';
    }
    // World-scale masonry and sash windows stay consistent across the merged OSM footprints.
    for (const name of Object.keys(this.library.materials).filter(n=>n.startsWith('jersey_render') || ['landmark_granite','jersey_roof','gorey_granite','catherine_masonry'].includes(n))) {
      const material=this.library.materials[name];if(!material)continue;
      material.customProgramCacheKey=()=>`jersey-surface-${name}`;
      material.roughness=.94;
      if(name==='jersey_render')material.color.setRGB(.43,.39,.32);
      if(name==='landmark_granite')material.color.setRGB(.55,.40,.32); // Jersey granite reads pink-orange, not flat grey-brown
      material.onBeforeCompile=shader=>{
        shader.vertexShader=inject(shader.vertexShader,[
          ['#include <common>','#include <common>\nvarying vec3 facadeP;varying vec3 facadeN;'],
          ['#include <worldpos_vertex>','#include <worldpos_vertex>\nfacadeP=(modelMatrix*vec4(transformed,1.)).xyz;facadeN=normalize(mat3(modelMatrix)*normal);'],
        ],`${name} vertex shader`);
        shader.fragmentShader=inject(shader.fragmentShader,[
          ['#include <common>',`#include <common>\nvarying vec3 facadeP;varying vec3 facadeN;${NOISE_GLSL}`],
          ['#include <color_fragment>',`#include <color_fragment>
 float wall=1.-smoothstep(.3,.65,abs(facadeN.y));
 float horizontal=abs(facadeN.x)>.7?facadeP.z:facadeP.x;
 vec2 windowCell=fract(vec2(horizontal/3.5,facadeP.y/3.2));
 vec2 aa=max(fwidth(windowCell),vec2(.008));
 float windowMask=(smoothstep(.23-aa.x,.23+aa.x,windowCell.x)-smoothstep(.70-aa.x,.70+aa.x,windowCell.x))*(smoothstep(.23-aa.y,.23+aa.y,windowCell.y)-smoothstep(.78-aa.y,.78+aa.y,windowCell.y));
 float detailFade=1.-smoothstep(.8,3.5,length(fwidth(facadeP)));
 float mortar=step(.94,fract(facadeP.y*2.4))+step(.97,fract(horizontal*1.4+floor(facadeP.y*2.4)*.5));
 diffuseColor.rgb*=mix(.83,1.1,noise(facadeP.xz*.13));
 diffuseColor.rgb*=1.-min(1.,mortar)*.12*detailFade;
 float litWin=0.;
 ${name.startsWith('jersey_render')?`
 // A hashed third of the windows are lit at dusk; the rest keep dark glazing. The lit ones are
 // emissive above the bloom threshold, so they glow and follow the real building footprints.
 float litCell=step(.68,hash(floor(vec2(horizontal/3.5,facadeP.y/3.2))*vec2(1.,1.31)+3.7));
 litWin=windowMask*wall*detailFade*litCell;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.065,.095,.11),windowMask*wall*.86*detailFade*(1.-litCell));`:''}
 `],
          ['#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance += litWin*vec3(1.0,.72,.42)*1.5;'],
        ],`${name} fragment shader`);
      };
    }
    // Real footprints are merged in Blender into spatial chunks, allowing ordinary frustum
    // culling without one draw call per building. No downloaded tiles are needed at runtime.
    for (const name of Object.keys(this.library.manifest.assets)) {
      if (!name.startsWith('settlement_') && !name.startsWith('coastal_defences')) continue;
      const group=this.library.asset(name);
      group.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;o.frustumCulled=true;}});
      this.scene.add(group);
    }
    let placed = 0;
    if(this.library.has('jersey_airport')){
      const airport=this.library.asset('jersey_airport');airport.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});this.scene.add(airport);
    }
    const before = new Set(this.scene.children);
    for (const entry of placements()) {
      if (!this.library.has(entry.asset) || !entry.places.length) continue;
      const bounds = this.library.bounds(entry.asset);
      const tall = bounds && bounds.max.y > 3;
      for (const part of this.library.parts(entry.asset)) {
        if (entry.asset.includes('hangar') || entry.asset === 'has') part.material.side = THREE.DoubleSide;
        // The packed windsock shares the white runway 'marking' material. Give the sock alone
        // aviation orange here; tools/model_range.py now authors it as 'windsock_orange', so a
        // re-export arrives orange and this swap becomes a no-op.
        const material = entry.asset === 'windsock' && part.material.name === 'marking'
          ? (this.windsockMaterial ||= Object.assign(part.material.clone(), { name: 'windsock_orange', roughness: .85, metalness: 0 }))
          : entry.asset === 'target_hulk' && part.material.name === 'target'
          ? (this.hulkMaterial ||= Object.assign(part.material.clone(), { name: 'hulk_burnt', roughness: 1 }))
          : part.material;
        if (material === this.windsockMaterial) material.color.set(0xf2651d);
        else if (material !== part.material) material.color.copy(part.material.color).multiplyScalar(.22);
        const mesh = new THREE.InstancedMesh(part.geometry, material, entry.places.length);
        const matrix = new THREE.Matrix4();
        const quaternion = new THREE.Quaternion();
        const scale = V3(1, 1, 1);
        entry.places.forEach((place, i) => {
          const [x, z, yaw = 0] = place;
          quaternion.setFromAxisAngle(V3(0, 1, 0), yawToRotation(yaw));
          matrix.compose(V3(x, terrainHeight(x, z), z), quaternion, scale);
          mesh.setMatrixAt(i, matrix);
        });
        mesh.castShadow = !!tall;
        mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        this.scene.add(mesh);
      }
      placed++;
    }
    // Perimeter fence.
    if (this.library.has('fence_post')) {
      const posts = fencePosts();
      for (const part of this.library.parts('fence_post')) {
        const mesh = new THREE.InstancedMesh(part.geometry, part.material, posts.length);
        const matrix = new THREE.Matrix4();
        posts.forEach(([x, z], i) => { matrix.makeTranslation(x, terrainHeight(x, z), z); mesh.setMatrixAt(i, matrix); });
        mesh.computeBoundingSphere();
        this.scene.add(mesh);
      }
    }
    // Static library instances can share one draw per material. Bake their placement matrices,
    // retaining Blender normals, skin coordinates and vertex colours.
    const batches = new Map();
    for (const mesh of this.scene.children.slice()) {
      if (before.has(mesh) || !mesh.isInstancedMesh) continue;
      const key = mesh.material.uuid + ':' + mesh.castShadow;
      if (!batches.has(key)) batches.set(key, []);
      batches.get(key).push(mesh);
    }
    for (const meshes of batches.values()) {
      const p=[], n=[], uv=[], colours=[], indices=[];
      const matrix=new THREE.Matrix4(), normalMatrix=new THREE.Matrix3(), point=V3();
      for (const mesh of meshes) {
        const g=mesh.geometry, a=g.attributes;
        for(let instance=0;instance<mesh.count;instance++) {
          mesh.getMatrixAt(instance,matrix);normalMatrix.getNormalMatrix(matrix);
          const offset=p.length/3;
          for(let i=0;i<a.position.count;i++) {
            point.fromBufferAttribute(a.position,i).applyMatrix4(matrix);p.push(...point.toArray());
            point.fromBufferAttribute(a.normal,i).applyMatrix3(normalMatrix).normalize();n.push(...point.toArray());
            uv.push(a.uv ? a.uv.getX(i):0,a.uv ? a.uv.getY(i):0);
            colours.push(a.color ? a.color.getX(i):1,a.color ? a.color.getY(i):1,a.color ? a.color.getZ(i):1);
          }
          if(g.index)for(let i=0;i<g.index.count;i++)indices.push(offset+g.index.getX(i));
          else for(let i=0;i<a.position.count;i++)indices.push(offset+i);
        }
        this.scene.remove(mesh);
      }
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
      geometry.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
      geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
      geometry.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
      geometry.setIndex(indices);geometry.computeBoundingSphere();
      const merged=new THREE.Mesh(geometry,meshes[0].material);
      merged.castShadow=meshes[0].castShadow;merged.receiveShadow=true;
      this.scene.add(merged);
    }
    console.log(`RANGE: ${placed} scenery assets placed`);
  }

  // ------------------------------------------------------------------------- airfield lights

  buildLamps() {
    const lamps = lampPlacements();
    const glowVertex = `
varying vec2 uvp;varying float above;
void main(){
 uvp=position.xy+.5;
 vec4 centre=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
 float size=instanceMatrix[0].x;
 above=dot(position.xy*size,viewMatrix[1].xy);
 gl_Position=projectionMatrix*(centre+vec4(position.xy*size,0.,0.));
}`;
    // The ground cuts a glow off in a straight line 0.37 m under a runway lamp, so it fades out before that.
    const glowFragment = `
varying vec2 uvp;varying float above;uniform vec3 colour;
void main(){
 float d=length(uvp-.5)*2.;
 gl_FragColor=vec4(colour,pow(max(0.,1.-d),3.)*.85*smoothstep(-.34,.05,above));
}`;
    const bodyGeometry = this.geometryOf('edge_light') || this.geometryOf('lamp')
      || new THREE.CylinderGeometry(0.16, 0.18, 0.26, 8);
    const matrix = new THREE.Matrix4();
    this.lampGlows = [];
    for (const [name, places] of Object.entries(lamps)) {
      if (!places.length) continue;
      const colour = new THREE.Color(LAMP_COLOURS[name]);
      const body = new THREE.InstancedMesh(bodyGeometry, new THREE.MeshBasicMaterial({ color: colour }), places.length);
      places.forEach(([x, y, z], i) => { matrix.makeTranslation(x, y, z); body.setMatrixAt(i, matrix); });
      body.computeBoundingSphere();
      this.scene.add(body);

      // The glow is one instanced billboard mesh per colour. The per-object quaternion trick the
      // old renderer used does not survive instancing, so the facing is done in the vertex shader
      // and the sprite size travels in the instance matrix.
      const glowMaterial = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { colour: { value: colour } },
        vertexShader: glowVertex, fragmentShader: glowFragment,
      });
      const glow = new THREE.InstancedMesh(this.quadGeometry, glowMaterial, places.length);
      places.forEach(([x, y, z], i) => {
        const size = name === 'white' ? 2.6 : 2.2;
        matrix.makeScale(size, size, size);
        matrix.setPosition(x, y + 0.15, z);
        glow.setMatrixAt(i, matrix);
      });
      glow.computeBoundingSphere();
      glow.frustumCulled = false;
      this.scene.add(glow);
      this.lampGlows.push(glow);
    }
  }

  // ------------------------------------------------------------------------- clutter

  buildClutter() {
    // A crossed pair of upright quads, one metre high with its base on the ground.
    const crossed = () => {
      const a = new THREE.PlaneGeometry(1, 1);
      a.translate(0, 0.5, 0);
      const b = a.clone();
      b.rotateY(Math.PI / 2);
      const merged = new THREE.BufferGeometry();
      const position = new Float32Array(a.attributes.position.count * 2 * 3);
      const normal = new Float32Array(position.length);
      const uv = new Float32Array(a.attributes.uv.count * 2 * 2);
      position.set(a.attributes.position.array, 0);
      position.set(b.attributes.position.array, a.attributes.position.array.length);
      normal.set(a.attributes.normal.array, 0);
      normal.set(b.attributes.normal.array, a.attributes.normal.array.length);
      uv.set(a.attributes.uv.array, 0);
      uv.set(b.attributes.uv.array, a.attributes.uv.array.length);
      const count = a.attributes.position.count;
      const index = [];
      for (const offset of [0, count]) for (const i of a.index.array) index.push(i + offset);
      merged.setAttribute('position', new THREE.BufferAttribute(position, 3));
      merged.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
      merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      merged.setIndex(index);
      return merged;
    };
    const geometry = crossed();
    const random = mulberry32(31337);
    const habitats=LANDCOVER.filter(a=>/^(meadow|grassland|scrub|heath|farmland)$/.test(a.kind)).map(a=>{
      const xs=a.points.map(p=>p[0]),zs=a.points.map(p=>p[1]);
      return {...a,x0:Math.min(...xs),x1:Math.max(...xs),z0:Math.min(...zs),z1:Math.max(...zs)};
    });
    const contains=(x,z,p)=>{let inside=false;for(let i=0,j=p.length-1;i<p.length;j=i++){
      const a=p[i],b=p[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
    }return inside;};
    const scatter = (count, stem, height, tint) => {
      if (this.tier === 'mobile') count = Math.round(count / 2);
      const map = this.library.texture(stem);
      if (map) map.colorSpace = THREE.SRGBColorSpace;
      const material = new THREE.MeshStandardMaterial({
        map, color: map ? tint : new THREE.Color(tint).multiplyScalar(0.6),
        alphaTest: 0.42, transparent: false, side: THREE.DoubleSide, roughness: 0.95, metalness: 0,
      });
      material.onBeforeCompile=(shader)=>{
        shader.uniforms.windTime=this.windTime;shader.uniforms.blastImpulse=this.blastImpulse;
        shader.vertexShader=inject(shader.vertexShader,[
          ['#include <common>','#include <common>\nuniform float windTime;uniform vec4 blastImpulse;'],
          ['#include <begin_vertex>',`#include <begin_vertex>
 vec2 centre=instanceMatrix[3].xz;float tip=position.y*position.y;
 transformed.x+=sin(windTime*1.8+centre.x*.04+centre.y*.02)*.12*tip;
 float dist=length(centre-blastImpulse.xy);float waveQ=(dist-blastImpulse.z*55.)/12.;float wave=exp(-waveQ*waveQ)*exp(-blastImpulse.z*.5)*step(dist,blastImpulse.w*2.);
 transformed.xz+=normalize(centre-blastImpulse.xy+vec2(.001))*wave*.8*tip;`],
        ],'wind-blown clutter vertex shader');
      };
      const matrix = new THREE.Matrix4();
      const quaternion = new THREE.Quaternion();
      const scale = V3();
      const spots = [];
      let placed = 0;
      let attempts = 0;
      while (placed < count && attempts < count * 12) {
        attempts++;
        // Keep some runway detail, then distribute the same instance budget across mapped fields.
        const angle = random() * Math.PI * 2;
        const radius = 1800 * Math.pow(random(), 0.62);
        let x = Math.cos(angle) * radius;
        let z = -1100 + Math.sin(angle) * radius;
        if(habitats.length && random()>.25){
          const area=habitats[Math.floor(random()*habitats.length)];
          x=area.x0+random()*(area.x1-area.x0);z=area.z0+random()*(area.z1-area.z0);
          if(stem==='gorse'||area.kind==='farmland'){
            const i=Math.floor(random()*(area.points.length-1)),a=area.points[i],b=area.points[i+1],t=random();
            x=a[0]+(b[0]-a[0])*t+(random()-.5)*5;z=a[1]+(b[1]-a[1])*t+(random()-.5)*5;
          }
          if(!contains(x,z,area.points))continue;
        }
        if (onPavement(x, z)) continue;
        const y = terrainHeight(x, z);
        if (y < JERSEY.seaLevel+5) continue; // no grass on the shore or in the sea
        const slope=Math.hypot(terrainHeight(x+4,z)-terrainHeight(x-4,z),terrainHeight(x,z+4)-terrainHeight(x,z-4))/8;
        if(slope>.65)continue;
        const s = height * (0.7 + random() * 0.7);
        quaternion.setFromAxisAngle(V3(0, 1, 0), random() * Math.PI);
        scale.set(s, s * (0.8 + random() * 0.5), s);
        matrix.compose(V3(x, y - 0.05, z), quaternion, scale);
        spots.push({ x, z, matrix: matrix.clone() });
        placed++;
      }
      // Grass and gorse only receive shadows, so they cost the main pass alone; in cells, the main
      // pass drops the ones behind the camera and beyond the horizon.
      for (const cell of bucketByCell(spots, CLUTTER_CELL).values()) {
        const mesh = new THREE.InstancedMesh(geometry, material, cell.length);
        cell.forEach((spot, i) => mesh.setMatrixAt(i, spot.matrix));
        mesh.computeBoundingSphere();
        mesh.receiveShadow = true;
        this.scene.add(mesh);
      }
      return placed;
    };
    const grass = scatter(14000, 'grass_tuft', 0.75, 0xb6bd93);
    const gorse = scatter(2500, 'gorse', 1.7, 0x8c9a5e);
    console.log(`RANGE: clutter ${grass} grass tufts, ${gorse} gorse bushes`);
  }

  // ------------------------------------------------------------------------- woodland

  buildWoodland() {
    if (!this.library.has('jersey_tree')) return;
    const positions = woodlandPositions(this.tier);
    const cells = bucketByCell(positions.map(([x, y, z, size, angle]) => ({ x, z, y, size, angle })), CELL);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (const part of this.library.parts('jersey_tree')) {
      for (const trees of cells.values()) {
        const mesh = new THREE.InstancedMesh(part.geometry, part.material, trees.length);
        trees.forEach(({ x, y, z, size, angle }, i) => { q.setFromAxisAngle(V3(0, 1, 0), angle); m.compose(V3(x, y, z), q, V3(size, size, size)); mesh.setMatrixAt(i, m); });
        // The phone's only shadow map is the 89 m square round the aircraft, which almost never meets
        // woodland, yet every tree instance went through its shadow pass: 336k triangles a frame.
        mesh.castShadow = this.tier !== 'mobile'; mesh.receiveShadow = true; mesh.computeBoundingSphere(); this.scene.add(mesh);
      }
    }
    console.log(`RANGE: ${positions.length} trees within OSM woodland and orchard boundaries, in ${cells.size} cells`);
  }

  // ------------------------------------------------------------------------- clouds

  buildClouds() {
    const textures = ['cloud_1', 'cloud_2', 'cloud_3'].map((s) => this.library.texture(s)).filter(Boolean);
    const random = mulberry32(9081);
    const vertexShader = `
varying vec2 uvp;
void main(){
 uvp=position.xy+.5;
 vec4 centre=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
 vec2 size=vec2(instanceMatrix[0].x,instanceMatrix[1].y);
 gl_Position=projectionMatrix*(centre+vec4(position.xy*size,0.,0.));
}`;
    const fragmentShader = `
varying vec2 uvp;uniform sampler2D map;uniform float hasMap;uniform float time;uniform vec3 tint;uniform float strength;
${NOISE_GLSL}
void main(){
 vec2 q=(uvp-.5)*2.;
 float edge=1.-dot(q,q);
 float a;
 vec3 c;
 if(hasMap>.5){
  vec4 t=texture2D(map,uvp);
  a=max(t.a,dot(t.rgb,vec3(.33)))*smoothstep(0.,.35,edge);
  c=tint*(.55+.75*dot(t.rgb,vec3(.33)));
 } else {
  float density=fbm(uvp*vec2(9.,5.)+time*.003);
  a=smoothstep(.02,.55,edge)*smoothstep(.27,.6,density);
  c=tint*(.6+density*.6);
 }
 // A fifth of every quad lies outside the disc and blends exactly zero; with no depth write the
 // discard costs nothing and saves the blend on a tile GPU.
 if(a*strength<.004)discard;
 gl_FragColor=vec4(c,a*strength);
}`;
    // The phone keeps half of each bank: inside the deck the sprites are many full-screen blended
    // layers, which is what tile GPUs are weakest at.
    const share = this.tier === 'mobile' ? .5 : 1;
    const makeBank = (count, place, tint, strength) => {
      count = Math.round(count * share);
      const map = textures.length ? textures[Math.floor(random() * textures.length)] : null;
      if (map) map.colorSpace = THREE.SRGBColorSpace;
      const material = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: {
          map: { value: map }, hasMap: { value: map ? 1 : 0 }, time: { value: 0 },
          tint: { value: new THREE.Color(tint) }, strength: { value: strength },
        },
        vertexShader, fragmentShader,
      });
      const mesh = new THREE.InstancedMesh(this.quadGeometry, material, count);
      const matrix = new THREE.Matrix4();
      for (let i = 0; i < count; i++) {
        const [x, y, z, w, h] = place(i, random);
        matrix.makeScale(w, h, 1);
        matrix.setPosition(x, y, z);
        mesh.setMatrixAt(i, matrix);
      }
      mesh.computeBoundingSphere();
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.cloudMaterials.push(material);
      return mesh;
    };
    this.cloudMaterials = [];
    // The high banks that fill the sky in the concept frames.
    makeBank(28, (i, r) => [900 + Math.sin(i * 2.31) * 4200, 760 + (i % 3) * 130,
      -6500 + (i * 683) % 10500, 1600 + (i % 4) * 320, 190 + (i % 3) * 90], 0x51606e, 0.62);
    // A broken deck at 900 to 1100 m over the sea, which is what the cloud-break stage emerges
    // from: sprites near and around the aircraft rather than a wall at the horizon.
    makeBank(36, (i, r) => {
      const angle = r() * Math.PI * 2;
      const radius = 400 + r() * 4200;
      return [1400 + Math.cos(angle) * radius, 900 + r() * 200,
        -2600 + Math.sin(angle) * radius, 600 + r() * 800, 260 + r() * 200];
    }, 0x5a6a78, 0.72);
    // A denser, closer knot of cloud around the cloud-break pose (1600, 1050, -2600), so the frame
    // reads as the aircraft punching up through the deck with cloud wrapping it, not clear air over
    // a distant layer. Sprites sit both below the pose (the deck it climbs out of) and beside it.
    makeBank(30, (i, r) => {
      const angle = r() * Math.PI * 2;
      const radius = 120 + r() * 900;
      return [1600 + Math.cos(angle) * radius, 840 + r() * 320,
        -2600 + Math.sin(angle) * radius - 300, 420 + r() * 520, 200 + r() * 180];
    }, 0x6b7a88, 0.9);
  }

  // Small distant lamps sampled from the actual settlement geometry, never an offshore rectangle.
  buildTownLights() {
    const random = mulberry32(4242);
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { colour: { value: new THREE.Color(0xffd9a0) } },
      // Faded in with distance: the lamps are a twinkle seen from altitude, and at full strength
      // over the rooftops they read as blobs.
      vertexShader: `varying vec2 uvp;varying float fade;void main(){uvp=position.xy+.5;vec4 centre=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);fade=smoothstep(150.,700.,-centre.z);float size=instanceMatrix[0].x;gl_Position=projectionMatrix*(centre+vec4(position.xy*size,0.,0.));}`,
      fragmentShader: `varying vec2 uvp;varying float fade;uniform vec3 colour;void main(){float d=length(uvp-.5)*2.;gl_FragColor=vec4(colour,pow(max(0.,1.-d),2.6)*.7*fade);}`,
    });
    const buildings=Object.keys(this.library.manifest.assets).filter(name=>name.startsWith('settlement_'));
    const lamps=[];
    for(let attempt=0;attempt<800&&lamps.length<40&&buildings.length;attempt++){
      const name=buildings[Math.floor(random()*buildings.length)],parts=this.library.parts(name);
      if(!parts.length)continue;
      const {position:p,normal:n}=parts[Math.floor(random()*parts.length)].geometry.attributes;
      // Out from the wall along the vertex normal and down at street height, so the glow is not
      // cut by the roof or wall it was sampled from.
      const i=Math.floor(random()*p.count),nx=n?n.getX(i):0,nz=n?n.getZ(i):0,nl=Math.hypot(nx,nz)||1;
      const x=p.getX(i)+nx/nl*6,z=p.getZ(i)+nz/nl*6,ground=terrainHeight(x,z);
      if(ground<JERSEY.seaLevel+2.8)continue;
      lamps.push([x,ground+5,z]);
    }
    const mesh = new THREE.InstancedMesh(this.quadGeometry, material, lamps.length);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < lamps.length; i++) {
      matrix.makeScale(5, 5, 5);
      matrix.setPosition(...lamps[i]);
      mesh.setMatrixAt(i, matrix);
    }
    mesh.computeBoundingSphere();
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  // ------------------------------------------------------------------------- per frame

  update(dt, flight, camera, elapsed) {
    this.time = elapsed;
    this.windTime.value=elapsed;this.blastImpulse.value.z+=dt;
    this.oceanMaterial.uniforms.time.value = elapsed;
    const waterHeight=flight.position.y-JERSEY.seaLevel;
    const lowPass=!flight.crashed && !flight.onGround && terrainHeight(flight.position.x,flight.position.z)<JERSEY.seaLevel+.2;
    const waterStrength=lowPass ? (1-THREE.MathUtils.smoothstep(waterHeight,5,35))*THREE.MathUtils.smoothstep(flight.velocity.length(),45,120) : 0;
    this.oceanMaterial.uniforms.aircraftWater.value.set(flight.position.x,flight.position.z,waterStrength,waterHeight);
    this.oceanMaterial.uniforms.waterDirection.value.set(flight.velocity.x,flight.velocity.z).normalize();
    for (const material of this.cloudMaterials) material.uniforms.time.value = elapsed;
    this.sky.position.copy(camera.position);
    this.skyMaterial.uniforms.seaFar.value = camera.far;
    this.skyMaterial.uniforms.offset.value.set(
      flight.position.x * 0.00003 + elapsed * 0.001, flight.position.z * 0.00003);
    // The sea reflects the same drifting cloud offset as the sky (desktop tier).
    this.oceanMaterial.uniforms.skyOffset.value.copy(this.skyMaterial.uniforms.offset.value);
    this.ocean.position.x = camera.position.x;
    this.ocean.position.z = camera.position.z;

    // Both shadow cameras follow: the near one on the aircraft, the far one ahead of the camera.
    const forward = V3(0, 0, -1).applyQuaternion(camera.quaternion);
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
    forward.normalize();
    this.aimLight(this.nearLight, flight.position);
    this.aimLight(this.farLight, camera.position.clone().addScaledVector(forward, 250).setY(0));

    // Cloud fog: flying through the deck thickens the fog, so the cloud-break stage reads as
    // coming out of cloud rather than past it.
    const inCloud = Math.exp(-Math.pow((flight.position.y - 980) / 130, 2))
      * (0.25 + 0.75 * (0.5 + 0.5 * Math.sin(flight.position.x * 0.0013 + flight.position.z * 0.001)));
    this.scene.fog.density = 0.000105 + inCloud * 0.0008;
  }

  aimLight(light, target) {
    // Move in whole shadow texels. Fractional light-space motion makes stationary ground crawl.
    // The sun is fixed, so its light-space basis is constant: computed once at module load, not
    // twice a frame (near and far light).
    const right=SUN_RIGHT,up=SUN_UP;
    const shadow=light.shadow.camera;
    const dx=(shadow.right-shadow.left)/light.shadow.mapSize.x;
    const dy=(shadow.top-shadow.bottom)/light.shadow.mapSize.y;
    const snapped=target.clone().addScaledVector(right,Math.round(target.dot(right)/dx)*dx-target.dot(right))
      .addScaledVector(up,Math.round(target.dot(up)/dy)*dy-target.dot(up));
    light.target.position.copy(snapped);
    light.position.copy(snapped).addScaledVector(SUN_DIRECTION, light.userData.distance);
    light.target.updateMatrixWorld();
  }
}
