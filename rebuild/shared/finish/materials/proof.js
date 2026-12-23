// The page that shows each set: at 1 m, 10 m, 100 m and along the ground, dry above and wet below. `window.slice` drives it
// for the photograph tool: view, sheet, field, land, meet, shape, sparkle, repeat, check and time.
import * as THREE from '../../../../vendor/three.module.js';
import { COMMON, shared, material } from '../before.js';
import { shared as world } from '../../../picture/glsl.js';
import { buildSky } from '../../../picture/sea.js';
import { Paving, PAVING } from '../../../picture/paving.js';
import { Materials } from './materials.js';
import { STAND_IN } from './stand-in.js';

// The shared light where it is there; a simple one with the same five arguments where it is not, or `?light=simple` asks.
const stages = window.stages = [], stage = (name) => stages.push(`${name} ${Math.round(performance.now())} ms`); stage('code'); // How far the page has come, for a test that finds it stuck.
let light = null; if (new URLSearchParams(location.search).get('light') !== 'simple') try { light = await import('../light/light.js'); } catch { light = null; }
const query = new URLSearchParams(location.search), canvas = document.getElementById('view'), V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const context = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true }); renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.autoClear = false;
if (navigator.userAgent === 'look') context.enable(36281); // Desktop GL writes linear numbers into an sRGB target only when asked to.
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 16 / 9, .05, 95000), at = (n) => new URL(n, import.meta.url).href;
renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight, false); renderer.getDrawingBufferSize(shared.resolution.value);

async function picture(url) {
  const image = await new THREE.ImageLoader().loadAsync(url), t = new THREE.Texture(image); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; renderer.initTexture(t); return t;
}
shared.sky.value = await picture(at('../../../picture/data/sky.webp')); shared.sky.value.wrapS = THREE.RepeatWrapping; shared.skyTexel.value = shared.sky.value.image.width; stage('sky');
let day = null; if (light) try { day = await light.loadLight(renderer); } catch (error) { console.warn('simple light:', error.message); }
stage('light');
const LIGHT = day ? `${light.GLSL}
vec3 face;vec3 lit(vec3 base,vec3 normal,float rough,float metal,float occ){DayLight l=dayLight(base,normal,face,normalize(cameraPosition-wp),rough,metal,occ);return l.diffuse+l.specular;}
#define TILE_LIGHT dayFall(N)
` : `vec3 face;${STAND_IN}
#define TILE_LIGHT (fill(N)*2.4)
`;
// The true light is a dusk one. The page is held open a little longer than the game, sky and ground alike, so that a surface can be judged.
const STOP = day ? '2.4*' : ''; if (day) Object.assign(world, day.uniforms); world.resolution = shared.resolution; const sky = buildSky(scene); let found = false; sky.material.fragmentShader = sky.material.fragmentShader.replace('void main()', () => `${COMMON.slice(COMMON.indexOf('vec4 grade('))}void main()`).replace('gl_FragColor=vec4(c,1.)', () => { found = true; return `gl_FragColor=grade(${STOP}c,1.)`; }); if (!found) throw new Error('the sky has no grade to hold open');
const sets = await Materials.load(renderer, { size: +(query.get('size') || 1024) }), names = sets.sets.map((s) => s.name); stage('small sets');

// How each set stands: level ground, a roof at 40 degrees or a wall. X runs along it and Y climbs it.
const TILT = { slate: 40, render: 90, metal: 90 }, made = new Map();
const VERTEX = 'varying vec3 wp;varying vec2 at;uniform vec3 X,Y;void main(){at=position.xy;wp=X*at.x+Y*at.y;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}';
const HEAD = `varying vec3 wp;varying vec2 at;uniform vec3 X,Y;uniform float wet,slow,part;`, END = ` face=N;gl_FragColor=grade(${STOP}air(lit(s.base,matNormal(s,N),matRough(s),s.metal,s.occ),wp),1.);}`;
const BODY = {
  set: `void main(){vec3 N=normalize(cross(X,Y));if(N.y<-.01)N=-N;float across=length(vec2(length(dFdx(at)),length(dFdy(at))))*.7;Surface s=matAt(KIND,at,dFdx(at),dFdy(at),X,Y);
#ifdef BARE
 s=matMean(KIND);
#endif
 float b=slow*matSlow(at,across);s.base*=1.+.22*b;s=matWet(s,KIND,clamp(wet*(1.+.35*b),0.,1.),N);${END}`,
  // The painted pavement, and the near detail laid over it. The set follows the place: asphalt between the two concrete ends.
  field: `${PAVING}void main(){vec3 N=vec3(0,1,0),t,m;vec3 V=wp-cameraPosition;float d=length(V),fx=d*pixel,fz=fx/max(.02,-V.y/d);paving(wp.xz,fx,fz,t,m);vec3 area=lin(t);int kind=wp.z>-1640.&&wp.z<-971.&&wp.x<36.&&wp.x>-12.?MAT_ASPHALT:MAT_CONCRETE;Surface s;
#ifdef BARE
 s=matMean(kind);s.base=area;float r=m.g*m.g;s.rough4=r*r;s.spread=s.lost=0.;
#else
 s=matOver(matAt(kind,wp.xz,dFdx(wp.xz),dFdy(wp.xz),vec3(1,0,0),vec3(0,0,1)),kind,area,m.g);
#endif
 vec3 a=dFdx(wp),b=dFdy(wp);float h=m.r*.08;vec2 e=vec2(dFdx(h),dFdy(h));float q=a.x*b.z-b.x*a.z;if(abs(q)>1e-9)s.grad.xz+=clamp(vec2(e.x*b.z-e.y*a.z,e.y*a.x-e.x*b.x)/q,-.12,.12)*sat(1.6-fz*1.2);
 s=matWet(s,kind,m.b*part,N);${END}`,
  // A painted tile of the island, flat, with the set chosen by its colour. The tile is ground already lit, so the light is taken out.
  land: `uniform sampler2D tile;uniform float span;void main(){vec3 N=vec3(0,1,0);vec4 t=texture2D(tile,(wp.xz+span*.5)/span);vec3 area=lin(t.rgb)/TILE_LIGHT;Surface s;vec2 dx=dFdx(wp.xz),dy=dFdy(wp.xz);
#ifdef BARE
 s=matMean(MAT_HEATH);s.base=area;s.lost=0.;
#else
 float green=smoothstep(-.10,.10,(area.g-area.r)/(area.g+area.r));Surface g;if(green<1.)s=matOver(matAt(MAT_HEATH,wp.xz,dx,dy,vec3(1,0,0),vec3(0,0,1)),MAT_HEATH,area,.9);else s=matMean(MAT_HEATH);if(green>0.){g=matOver(matAt(MAT_GRASS,wp.xz,dx,dy,vec3(1,0,0),vec3(0,0,1)),MAT_GRASS,area,.9);s=matBlend(s,g,green);}
#endif
 s=matWet(s,MAT_HEATH,t.a*.5*part,N);${END}`,
  meet: `void main(){vec3 N=vec3(0,1,0);vec2 dx=dFdx(at),dy=dFdy(at);float k=clamp(at.x/3.2+.5+.12*matSlow(at*4.,.01),0.,1.);Surface a=matAt(MAT_ASPHALT,at,dx,dy,X,Y),b=matAt(MAT_GRASS,at,dx,dy,X,Y);
#ifdef BARE
 Surface s=matMix(a,b,k);
#else
 Surface s=matBlend(a,b,k);
#endif
 s=matWet(s,MAT_ASPHALT,wet,N);${END}`,
};
const BALL = { vertexShader: 'varying vec3 wp,n;void main(){vec3 q=position;n=normalize(normal);wp=(modelMatrix*vec4(q,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}', fragmentShader: `varying vec3 wp,n;uniform float wet,slow,part;uniform vec3 X,Y;void main(){vec3 N=normalize(n);Surface s=matRound(KIND,wp,N);s=matWet(s,KIND,wet,N);${END}` };
function shader(body, kind, flags = '') {
  const key = body + kind + flags; if (made.has(key)) return made.get(key);
  const code = flags.split(' ').filter(Boolean).map((f) => `#define ${f}\n`).join('') + `#define KIND ${sets.kinds[kind] ?? 0}\n` + sets.glsl;
  const uniforms = { ...sets.uniforms, ...(day ? day.uniforms : {}), X: { value: V3(1, 0, 0) }, Y: { value: V3(0, 0, -1) }, wet: { value: 0 }, slow: { value: 1 }, part: { value: 1 }, ...(body === 'field' ? paving.uniforms : {}), tile: { value: null }, span: { value: 1 } };
  const m = material(body === 'ball' ? { ...BALL, uniforms, fragmentShader: code + 'varying vec3 wp;\n' + LIGHT + BALL.fragmentShader.replace('varying vec3 wp,n;', 'varying vec3 n;') } : { side: THREE.DoubleSide, uniforms, vertexShader: VERTEX, fragmentShader: code + 'varying vec3 wp;\n' + LIGHT + HEAD.replace('varying vec3 wp;', '') + BODY[body] }); made.set(key, m); return m;
}
const plane = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000, 1, 1), null); plane.frustumCulled = false; scene.add(plane);
const paving = await new Paving(at('../../ground/'), {}).start(renderer, picture); stage('pavement');

const DISTANCES = ['1 m', '10 m', '100 m', 'Along it'];
function place(kind, i) {
  const t = THREE.MathUtils.degToRad(TILT[kind] || 0), X = V3(1, 0, 0), Y = V3(0, Math.sin(t), -Math.cos(t)), N = V3(0, Math.cos(t), Math.sin(t)), eye = V3(0, 0, 0), look = V3(0, 0, 0); camera.up.set(0, 1, 0);
  if (i < 3) { const d = [1, 10, 100][i], lean = TILT[kind] ? 1.2 : .62; eye.addScaledVector(N, d * Math.sin(lean)).addScaledVector(Y, -d * Math.cos(lean)); }
  else if (!TILT[kind]) { eye.set(0, 1.7, 8); look.set(0, .6, 0); } else { eye.addScaledVector(X, -5).addScaledVector(N, .9); look.addScaledVector(X, 4).addScaledVector(N, -.2); }
  camera.position.copy(eye); camera.lookAt(look); return { X, Y, N };
}
function draw(x = 0, y = 0, w = 1, h = 1) {
  const W = canvas.width, H = canvas.height; camera.aspect = W * w / (H * h); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); shared.pixel.value = 2 * Math.tan(camera.fov * Math.PI / 360) / (H * h); shared.resolution.value.set(W, H);
  renderer.setViewport(W * x, H * (1 - y - h), W * w, H * h); renderer.setScissor(W * x, H * (1 - y - h), W * w, H * h); renderer.setScissorTest(true); renderer.clear(); renderer.render(scene, camera); renderer.setScissorTest(false);
}
function stand(kind, i, wet, flags = '') { const { X, Y } = place(kind, i), m = shader('set', kind, flags); m.uniforms.X.value.copy(X); m.uniforms.Y.value.copy(Y); m.uniforms.wet.value = wet; m.uniforms.slow.value = 1; plane.material = m; plane.visible = true; }
const label = (all) => { const box = document.getElementById('names'); if (box.replaceChildren) box.replaceChildren(...all.map(([text, x, y]) => { const e = document.createElement('span'); e.textContent = text; e.style.left = x * 100 + '%'; e.style.top = y * 100 + '%'; return e; })); };
const WET = { slate: .5, render: .4, metal: .5, sand: .55, heath: .40, grass: .40, granite: .45, concrete: .50, asphalt: .50 }, pixels = (w, h) => { const d = new Uint8Array(w * h * 4); context.readPixels(0, 0, w, h, context.RGBA, context.UNSIGNED_BYTE, d); return d; };
const only = (mesh) => { label([]); for (const o of scene.children) if (o !== sky) o.visible = o === mesh; };

const slice = window.slice = {
  renderer, sets, names, light: day ? 'shared' : 'simple', camera, draw() {}, poses: names,
  sheet(kind, flags = '') { only(plane); const all = []; for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) { stand(kind, i, j ? WET[kind] : 0, flags); draw(i / 4, j / 2, 1 / 4, 1 / 2); all.push([`${DISTANCES[i]}${j ? ', wet' : ''}`, i / 4, j / 2]); } label(all); },
  view(kind, i, wet = 0, flags = '') { only(plane); stand(kind, i, wet, flags); draw(); },
  async field(x, y, z, pitch, { flags = '', wet = 1 } = {}) {
    only(plane); const m = shader('field', '', flags); m.uniforms.part.value = wet; plane.material = m; camera.position.set(x, y, z); camera.rotation.set(pitch, 0, 0); camera.updateMatrixWorld();
    m.uniforms.X.value.set(1, 0, 0); m.uniforms.Y.value.set(0, 0, -1); for (let k = 0; k < 400; k++) { paving.update(camera, renderer, 4); if (paving.settled) break; await new Promise((r) => setTimeout(r, 15)); } draw();
  },
  async land(name, x, y, z, pitch, { flags = '', wet = 1 } = {}) {
    const m = shader('land', '', flags), data = await fetch(at(`../../../picture/land/${name}.tile`)).then((r) => r.arrayBuffer()), size = new DataView(data).getUint32(0, true), image = await createImageBitmap(new Blob([new Uint8Array(data, 12 + size)], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const t = new THREE.Texture(image); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; t.needsUpdate = true; m.uniforms.tile.value = t; m.uniforms.span.value = 20000 / (1 << +name[0]); m.uniforms.part.value = wet;
    only(plane); plane.material = m; camera.position.set(x, y, z); camera.rotation.set(pitch, 0, 0); draw();
  },
  meet(y, wet = 0, flags = '') { only(plane); const m = shader('meet', '', flags); m.uniforms.wet.value = wet; plane.material = m; camera.position.set(0, y, y * 1.4); camera.lookAt(0, 0, 0); draw(); },
  shape(kind, wet = 0, d = 5) {
    const m = shader('ball', kind); m.uniforms.wet.value = wet; if (!this.ball) { this.ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6, 24), m); this.ball.frustumCulled = false; scene.add(this.ball); } this.ball.material = m;
    only(this.ball); camera.position.set(0, 1.2, d); camera.lookAt(0, 0, 0); draw();
  },
  // The same view moved by a third of a pixel: how much of the picture changes. A surface that sparkles changes more.
  sparkle(kind, i, wet, flags = '') {
    this.view(kind, i, wet, flags); const w = canvas.width, h = canvas.height >> 1, a = pixels(w, h); camera.translateX(camera.position.length() * shared.pixel.value * .35); draw(); const b = pixels(w, h); let sum = 0, most = 0, far = 0;
    let one = 0, two = 0; for (let k = 0; k < a.length; k += 4) { one += a[k + 1]; two += a[k + 1] ** 2; const d = Math.abs(a[k + 1] - b[k + 1]); sum += d; if (d > 24) far++; most = Math.max(most, d); } return { mean: +(sum / (a.length / 4)).toFixed(3), over24: far, most, level: +(one / (a.length / 4)).toFixed(1), contrast: +Math.sqrt(Math.max(0, two / (a.length / 4) - (one / (a.length / 4)) ** 2)).toFixed(2) };
  },
  // Looks straight down from a height and slides the picture over itself by whole tiles and by other distances. A repeat
  // shows as a likeness at one tile that is well above that at the others. What changes slower than two tiles, such as the sky in
  // smooth paint, is taken out first: it is alike at every distance, and a mean over whole tiles leaves a repeat as it was.
  repeat(kind, height, flags = '') {
    only(plane); const m = shader('set', kind, flags); m.uniforms.X.value.set(1, 0, 0); m.uniforms.Y.value.set(0, 0, -1); m.uniforms.wet.value = 0; m.uniforms.slow.value = 0; plane.material = m; camera.position.set(3, height, 5); camera.up.set(0, 0, -1); camera.lookAt(3, 0, 5); camera.up.set(0, 1, 0); draw();
    const n = Math.min(canvas.width, canvas.height), d = pixels(n, n), g = new Float32Array(n * n); let mean = 0; for (let k = 0; k < n * n; k++) mean += g[k] = d[k * 4 + 1]; mean /= n * n; const tile = sets.sets[sets.kinds[kind]].size / (height * shared.pixel.value), sum = new Float64Array((n + 1) * (n + 1)), r = Math.round(tile);
    for (let y = 0; y < n; y++) for (let x = 0, row = 0; x < n; x++) { row += g[y * n + x] - mean; sum[(y + 1) * (n + 1) + x + 1] = sum[y * (n + 1) + x + 1] + row; }
    let v = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = Math.max(0, x - r), b = Math.min(n, x + r), c = Math.max(0, y - r), d = Math.min(n, y + r), m = (sum[d * (n + 1) + b] - sum[c * (n + 1) + b] - sum[d * (n + 1) + a] + sum[c * (n + 1) + a]) / ((b - a) * (d - c)); v += (g[y * n + x] -= mean + m) ** 2; } v /= n * n;
    const like = (s) => { let sum = 0, c = 0; for (let y = 0; y < n; y += 2) for (let x = 0; x + s < n; x += 2) { sum += g[y * n + x] * g[y * n + x + s]; c++; } return sum / c / v; };
    const near = (s) => Math.max(...[-2, -1, 0, 1, 2].map((o) => like(Math.round(s) + o))); return { tile: +tile.toFixed(1), contrast: +Math.sqrt(v).toFixed(2), at: +near(tile).toFixed(3), beside: +Math.max(near(tile * .77), near(tile * 1.31)).toFixed(3) };
  },
  // Runs the shader itself on chosen places and reads the numbers back, for the test.
  probe(kind, body, count = 4096) {
    const u = { ...sets.uniforms }, t = new THREE.WebGLRenderTarget(count, 1, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    context.getExtension('EXT_color_buffer_float'); const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, depthTest: false, vertexShader: 'void main(){gl_Position=vec4(position,1.);}', fragmentShader: `#define KIND ${sets.kinds[kind]}\n${sets.glsl}\nout vec4 o;void main(){float i=floor(gl_FragCoord.x);vec2 p=vec2(mod(i*.7548777,1.),mod(i*.5698403,1.))*90.;${body}}` });
    const mesh = new THREE.Mesh(g, m), s = new THREE.Scene().add(mesh), d = new Float32Array(count * 4); mesh.frustumCulled = false; renderer.setRenderTarget(t); renderer.render(s, new THREE.Camera()); renderer.readRenderTargetPixels(t, 0, 0, count, 1, d); renderer.setRenderTarget(null); t.dispose(); m.dispose(); g.dispose(); return d;
  },
  // Milliseconds on the card for one full view, the middle of many, each waited for.
  time(kind, i, wet, flags = '', count = 60) { this.view(kind, i, wet, flags); return this.again(count); },
  again(count = 60) { const one = new Uint8Array(4), all = []; for (let k = 0; k < count + 8; k++) { const t = performance.now(); for (let q = 0; q < 4; q++) draw(); context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, one); if (k > 7) all.push((performance.now() - t) / 4); } all.sort((a, b) => a - b); return { median: +all[count >> 1].toFixed(2), p95: +all[count * .95 | 0].toFixed(2) }; },
  // A picture by name, for the photograph tools: grass, view-grass-2-wet, field-1-BARE, land-0, meet-0, shape-granite.
  async pose(name) {
    const [what, a, b, ...rest] = name.split('-'), flags = [b, ...rest].filter((w) => /^[A-Z]/.test(w || '')).join(' '), wet = [b, ...rest].includes('wet');
    if (names.includes(what)) return this.sheet(what, [a, b, ...rest].filter((w) => /^[A-Z]/.test(w || '')).join(' '));
    if (what === 'view') return this.view(a, +b, wet ? WET[a] : 0, flags);
    if (what === 'field') return this.field(...[[6, 2.2, -1500, -.30], [6, 1.7, -1690, -.10], [12, 14, -1300, -.25], [12, 1.1, -1762, -.75]][+a], { flags });
    if (what === 'land') return this.land('7_58_101', ...[[0, 2.2, 0, -.35], [0, 12, 20, -.40], [0, 60, 70, -.60]][+a], { flags });
    if (what === 'meet') return this.meet([1.6, 7][+a], wet ? .4 : 0, flags);
    if (what === 'shape') return this.shape(a, wet ? .5 : 0);
  },
  grab: (type = 'image/png', q) => new Promise((r) => canvas.toBlob((b) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }, type, q)),
};
await sets.whole; stage('sets'); slice.ready = true;
if (query.has('quiet')) document.getElementById('set').hidden = true;
const pick = document.getElementById('set'), show = () => slice.sheet(pick.value);
if (pick.append) { pick.append(...names.map((n) => new Option(n[0].toUpperCase() + n.slice(1), n))); pick.value = query.get('set') || names[0]; pick.addEventListener('change', show); addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight, false); show(); }); if (!query.has('quiet')) show(); }
