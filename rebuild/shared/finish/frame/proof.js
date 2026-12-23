// A small moving scene that tries every part of the finished frame, and the checks made on it. Opened with ?fly it
// runs by itself; otherwise the test drives `window.proof`.
import * as THREE from '../../../../vendor/three.module.js';
import { Frame, SURFACE, LEVELS } from './frame.js';
import { Shade } from '../shade/shade.js';
// The last line every material had before the frame took it over: what the new curve is held to in the mid-tones.
const OLD = `float sat(float x){return clamp(x,0.,1.);}uniform vec2 resolution;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec4 grade(vec3 c,float a){
 vec2 q=gl_FragCoord.xy/resolution-.5;
 c*=1.-.20*smoothstep(.30,1.,length(q*vec2(1.12,.95)));
 c=min(c*1.05,vec3(9.));c=c*(1.+c*.12)/(1.+c*.24);
 float l=dot(c,vec3(.25,.6,.15));c=mix(vec3(l),c,1.05)*mix(vec3(.98,1.,1.03),vec3(1.),sat(l*3.2));
 c=pow(clamp(c,0.,1.),vec3(1./2.2));
 c=mix(c,c*c*(3.-2.*c),.42);
 c+=(hash(gl_FragCoord.xy)-.5)*.010;
 return vec4(c,a);}
`;

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), canvas = document.getElementById('view');
const context = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
const renderer = new THREE.WebGLRenderer({ canvas, context }); renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
const camera = new THREE.PerspectiveCamera(50, 16 / 9, 1.2, 95000), scene = new THREE.Scene(), air = new THREE.Scene();

// ---- a dusk with a bright slot at the horizon ------------------------------------------------------
const SKY = `
vec3 frameSky(vec3 d,float r);
// A rough surface sees the sky from nearer its normal than the mirror direction, as the light part has it.
vec3 frameSky(vec3 n,vec3 d,float r,float foot){float a=r*r;return frameSky(normalize(mix(n,d,(1.-a)*(sqrt(1.-a)+a))),r);}
vec3 frameSky(vec3 d,float r){float y=max(d.y,0.),w=.05+r*.5,a=.5+.5*cos(atan(d.x-.35,-d.z));
 vec3 deck=mix(vec3(.105,.125,.165),vec3(.040,.050,.072),smoothstep(0.,.7,y))*(1.+(1.-smoothstep(.0,.3,r))*.35*sin(d.x*9./(y+.15))*sin(d.z*7./(y+.15)));
 return deck+vec3(1.35,.72,.30)*a*a*a*exp(-pow((y-.035)/w,2.))*.05/w;}`;
const NOISE = `float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}`;
const make = (fragment, uniforms = {}, more = {}) => new THREE.ShaderMaterial({ uniforms, ...more,
  vertexShader: `varying vec3 wp,wn;void main(){vec4 p=vec4(position,1.);vec3 m=normal;
#ifdef USE_INSTANCING
 p=instanceMatrix*p;m=mat3(instanceMatrix)*m;
#endif
 p=modelMatrix*p;wp=p.xyz;wn=mat3(modelMatrix)*m;gl_Position=projectionMatrix*viewMatrix*p;}`, fragmentShader: `varying vec3 wp,wn;${SKY}${NOISE}${fragment}` });
const paint = (r, g, b, more) => make(`void main(){vec3 n_=normalize(wn),V=normalize(wp-cameraPosition),R=reflect(V,n_);R.y=abs(R.y);float F=.04+.5*pow(1.-max(0.,-dot(V,n_)),5.);
 gl_FragColor=vec4(vec3(${r},${g},${b})*(frameSky(normalize(n_+vec3(0.,.8,0.)),1.)*1.6+.02)*(.45+.55*max(0.,n_.y))+F*frameSky(R,.4),1.);}`, {}, more);
const glow = (r, g, b) => make(`void main(){gl_FragColor=vec4(${r},${g},${b},0.);}`);

const dome = new THREE.Mesh(new THREE.SphereGeometry(60000, 48, 24), make('void main(){gl_FragColor=vec4(frameSky(normalize(wp-cameraPosition),0.),1.);}', {}, { side: THREE.BackSide, depthWrite: false })); dome.renderOrder = 9; dome.frustumCulled = false; scene.add(dome);

// ---- wet slabs -------------------------------------------------------------------------------------
const WET = `
void slab(out vec3 base,out vec3 N,out float rough,out float mirror){
 vec2 p=wp.xz;float d=distance(wp,cameraPosition),wide=max(fwidth(p.x),fwidth(p.y)),pool=smoothstep(.50,.62,n(p*vec2(.10,.030))*.7+.3*n(p*.41));
 vec2 j=abs(fract(p/vec2(7.5,6.))-.5)*vec2(7.5,6.);float joint=(1.-smoothstep(.02,.03+wide,min(3.75-j.x,3.-j.y)))*min(1.,.05/wide);
 base=vec3(.105,.105,.11)*(.75+.5*h(floor(p/vec2(7.5,6.))))*(1.-.5*joint)*(1.-.45*pool);
 float white=step(abs(p.x),.35)*step(.5,fract(p.y/50.));base=mix(base,vec3(.5),white);
 rough=mix(.24,.03,pool);vec2 t=(vec2(n(p*2.3),n(p*2.3+40.))-.5)*.030*(1.-pool)*smoothstep(90.,20.,d);N=normalize(vec3(t.x,1.,t.y));
 float c=max(.02,dot(normalize(cameraPosition-wp),N));mirror=(.022+.978*pow(1.-c,5.)/(1.+3.*rough))*mix(.55,1.,pool)*(1.-.7*joint);}`;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 6000, 1, 1).rotateX(-Math.PI / 2), make(`${WET}void main(){vec3 b,N;float r,m;slab(b,N,r,m);vec3 R=reflect(normalize(wp-cameraPosition),N);R.y=max(R.y,.002);
 gl_FragColor=vec4(b*frameSky(vec3(0.,1.,0.),1.)*2.4*(1.-m)+frameSky(N,normalize(R),r,0.)*m,1.);}`)); scene.add(ground);
const wet = make(`${SURFACE}${WET}void main(){vec3 b,N;float r,m;slab(b,N,r,m);gl_FragColor=frameSurface(N,r,m);}`);

// ---- lamps, posts, wires, hangars ------------------------------------------------------------------
const place = (geometry, material, list, parent = scene) => { const m = new THREE.InstancedMesh(geometry, material, list.length), k = new THREE.Matrix4(); list.forEach((v, i) => { k.makeTranslation(...v); m.setMatrixAt(i, k); }); m.frustumCulled = false; parent.add(m); return m; };
const rows = Array.from({ length: 80 }, (_, i) => i * -30 + 60), sides = [-24, 24];
place(new THREE.SphereGeometry(.17, 12, 8), glow(26, 15, 6.5), rows.flatMap((z) => sides.map((x) => [x, 1.1, z])));
place(new THREE.CylinderGeometry(.025, .025, 1.1, 6), paint(.2, .2, .2), rows.flatMap((z) => sides.map((x) => [x, .55, z])));
place(new THREE.SphereGeometry(.2, 12, 8), glow(22, 1.4, .7), rows.filter((_, i) => i % 6 === 2).map((z) => [38, 3.2, z]));
const post = paint(.09, .09, .10), poles = rows.filter((_, i) => i % 2 === 0), wires = new THREE.Group(); scene.add(wires);
place(new THREE.CylinderGeometry(.06, .09, 9, 6), post, poles.map((z) => [-44, 4.5, z]), wires);
for (const y of [7.4, 8.1, 8.8]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.016, .016, 2400, 5).rotateX(Math.PI / 2), post); w.position.set(-44, y, -1140); wires.add(w); }
for (const y of [.5, 1, 1.5]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, 2400, 5).rotateX(Math.PI / 2), post); w.position.set(32, y, -1140); wires.add(w); }
place(new THREE.CylinderGeometry(.03, .03, 1.7, 5), post, Array.from({ length: 600 }, (_, i) => [32, .85, 60 - i * 4]), wires);
const shed = paint(.22, .23, .25); for (let i = 0; i < 9; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(30, 9 + i % 3 * 2, 46), shed); b.position.set(-90, 4, -60 - i * 130); scene.add(b); const w = new THREE.Mesh(new THREE.BoxGeometry(.2, 2.2, 12), glow(3.2, 1.9, .8)); w.position.set(-74.9, 3, -60 - i * 130); scene.add(w); }

// ---- the player's aircraft, and one that passes ----------------------------------------------------
function craft(skin, fire) {
  const g = new THREE.Group(), add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  add(new THREE.CylinderGeometry(.95, .8, 11, 18).rotateX(Math.PI / 2), skin); add(new THREE.ConeGeometry(.8, 3.6, 18).rotateX(-Math.PI / 2), skin, 0, 0, -7.3);
  const wing = new THREE.Shape([[-.6, -3.5], [-5.4, 3.4], [-5.4, 4.4], [5.4, 4.4], [5.4, 3.4], [.6, -3.5]].map((p) => new THREE.Vector2(...p))); add(new THREE.ExtrudeGeometry(wing, { depth: .16, bevelEnabled: false }).rotateX(Math.PI / 2), skin, 0, -.1, .6);
  const fin = new THREE.Shape([[1, 0], [4.6, 0], [5, 2.9], [3.9, 2.9]].map((p) => new THREE.Vector2(...p))); add(new THREE.ExtrudeGeometry(fin, { depth: .12, bevelEnabled: false }).rotateY(-Math.PI / 2), skin, .06, .7, .5);
  for (const x of [-.5, .5]) { add(new THREE.CylinderGeometry(.5, .44, 1, 18, 1, true).rotateX(Math.PI / 2), paint(.05, .05, .05, { side: THREE.DoubleSide }), x, 0, 5.9); add(new THREE.CircleGeometry(.40, 18), fire, x, 0, 5.75); }
  return g;
}
const player = craft(paint(.42, .43, .45), glow(30, 12, 3.4)), passer = craft(paint(.7, .7, .72), glow(24, 8, 2)); scene.add(player, passer);
// Flame and steam have no depth of their own and stop at the solid picture's.
const depth = { value: null }, clock = { value: 0 }, power = { value: 1 };
const haze = (fragment) => make(`uniform highp sampler2D depth;uniform float clock,power;${fragment}`, { depth, clock, power }, { transparent: true, depthWrite: false, depthTest: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide });
const flame = haze('void main(){float a=pow(max(0.,abs(dot(normalize(wn),normalize(cameraPosition-wp)))),1.5)*.55*power;gl_FragColor=vec4(vec3(6.,1.9,.45)*a,a*.6);}');
const flames = [-.5, .5].map((x) => { const f = new THREE.Mesh(new THREE.ConeGeometry(.36, 5, 20, 1, true).rotateX(Math.PI / 2), flame); f.userData.x = x; air.add(f); return f; });
const steam = haze(`void main(){float z=texelFetch(depth,ivec2(gl_FragCoord.xy),0).r,me=1./gl_FragCoord.w;vec2 p=wp.xy*.35+vec2(0.,-clock*.5)+wp.z;float a=smoothstep(.35,.9,n(p)*.6+n(p*2.3+clock)*.4)*exp(-wp.y*.9)*clamp((z-me)*.5,0.,1.)*.35*power;gl_FragColor=vec4(vec3(.15,.15,.17)*a,a);}`);
const puffs = Array.from({ length: 8 }, (_, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(13, 5), steam); m.userData.i = i; air.add(m); return m; });

// Rounds that cross the view with no depth and no motion of their own, and rain that falls through it.
const streak = haze('void main(){gl_FragColor=vec4(vec3(9.,3.6,.8),1.);}'), rounds = Array.from({ length: 3 }, (_, i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(5, .25, .25), streak); m.userData.i = i; m.visible = false; air.add(m); return m; });
const wetair = haze('void main(){gl_FragColor=vec4(vec3(.5)*.3,.3);}'), rain = new THREE.InstancedMesh(new THREE.BoxGeometry(.012, .5, .012), wetair, 500); rain.frustumCulled = false; rain.visible = false; air.add(rain);

// ---- the frame, and the scene's own clock ----------------------------------------------------------
const world = { t: 0, speed: 92, height: 2.6, pass: true, back: 23, lift: 6.2, swing: 0, tilt: -.10 };
function fresh(options = {}) { const f = new Frame(renderer, { level: 'high', sky: { code: SKY, uniforms: {} }, ...options }); f.add(ground, { surface: wet }); f.add(player, { player: true }); f.add(passer, { moves: true }); return f; }
let frame = fresh();
function put(t) {
  world.t = t; clock.value = t; const z = -t * world.speed;
  player.position.set(0, world.height, z - 60); player.rotation.set(.06, 0, 0, 'YXZ'); player.updateMatrixWorld();
  passer.visible = world.pass; passer.position.set(-70 + ((t * 120) % 200), 9, z - 130); passer.rotation.set(0, -Math.PI / 2, 0); 
  flames.forEach((f) => { f.position.set(f.userData.x, 0, 8.6).applyMatrix4(player.matrixWorld); f.rotation.copy(player.rotation); f.visible = power.value > 0 && player.visible; });
  puffs.forEach((m) => { m.position.set(0, 2.2, player.position.z + 9 + m.userData.i * 1.3); m.visible = power.value > 0 && player.visible; });
  camera.position.set(world.swing, player.position.y + world.lift, player.position.z + world.back); camera.rotation.set(world.tilt, 0, 0, 'YXZ'); camera.fov = 50; camera.aspect = canvas.width / canvas.height; camera.updateProjectionMatrix();
}
const view = (dt) => ({ scene, camera, air: (v) => { depth.value = v.depth; renderer.render(air, camera); }, dt, clock: 0 });
function resize(w, h) { renderer.setPixelRatio(1); renderer.setSize(w, h, false); }
const once = (dt = 1 / 60) => { frame.render(view(dt)); };
const step = (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) { put(world.t + dt); once(dt); } };
const pixels = () => { const p = new Uint8Array(canvas.width * canvas.height * 4); context.readPixels(0, 0, canvas.width, canvas.height, context.RGBA, context.UNSIGNED_BYTE, p); return p; };
const mean = (p) => { let s = 0; for (let i = 0; i < p.length; i += 4) s += p[i] + p[i + 1] + p[i + 2]; return s / p.length * 4 / 3; };
// Mean and largest difference in levels, over a box given in shares of the picture from its lower left.
function apart(a, b, box = [0, 0, 1, 1]) { const w = canvas.width, h = canvas.height; let s = 0, n = 0, top = 0; for (let y = Math.floor(box[1] * h); y < box[3] * h; y++) for (let x = Math.floor(box[0] * w); x < box[2] * w; x++) for (let k = 0, i = (y * w + x) * 4; k < 3; k++) { const d = Math.abs(a[i + k] - b[i + k]); s += d; n++; if (d > top) top = d; } return { mean: +(s / n).toFixed(3), most: top }; }
const looks = { ...frame.look };
function reset(options = {}, set = {}) { Object.assign(world, { t: 0, speed: 92, height: 2.6, pass: true, back: 23, lift: 6.2, swing: 0, tilt: -.10 }); power.value = 1; player.visible = true; frame.dispose(); frame = fresh({ look: { ...looks, grain: 0 }, ...options }); frame.set(set); }
const NONE = { shade: false, reflect: false, temporal: false, blur: false, bloom: false };
const shots = {}; const shoot = (name) => { shots[name] = canvas.toDataURL('image/png'); };

// Eight frames of rounds, rain or nothing past a camera that has stood still for forty, then `after` more without them.
function passes(what, samples, after, speed = 0) {
  const k = new THREE.Matrix4(), fall = (n) => { for (let i = 0; i < rain.count; i++) { k.makeTranslation((i * 7.31 % 30) - 15, (i * 3.77 + 1e4 - n * .15) % 14, camera.position.z - 12 - i * 5.19 % 25); rain.setMatrixAt(i, k); } rain.instanceMatrix.needsUpdate = true; };
  reset({ samples }, { ...NONE, temporal: true }); Object.assign(world, { speed: 0, pass: false }); power.value = 0; player.visible = false; put(0); const go = () => { if (speed) put(world.t + 1 / 60); once(); }; world.speed = speed; for (let i = 0; i < 40; i++) go();
  for (let i = 0; i < 8; i++) { rounds.forEach((m) => { m.visible = what === 'rounds'; m.position.set(-30 + i * 8, 6 + m.userData.i * 5, camera.position.z - 75); }); rain.visible = what === 'rain'; fall(i); go(); }
  rounds.forEach((m) => { m.visible = false; }); rain.visible = false; for (let i = 0; i < after; i++) go();
}

// ---- the checks ------------------------------------------------------------------------------------
const checks = {
  // A strip of greys and one of colours, graded here and by the materials' own old last line.
  tone() {
    reset({}, NONE); const strip = (code) => { const s = new THREE.Scene(), m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, uniforms: { resolution: { value: new THREE.Vector2(canvas.width, canvas.height) } }, vertexShader: 'varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `${OLD}varying vec2 q;void main(){float v=exp2(mix(-9.,2.,q.x));vec3 c=q.y>.5?vec3(v):v*vec3(1.4,.8,.4);${code}}` })); m.frustumCulled = false; s.add(m); return s; };
    renderer.setRenderTarget(null); renderer.render(strip('gl_FragColor=grade(c,1.);'), camera); const old = pixels();
    frame.render({ scene: strip('gl_FragColor=vec4(c,1.);'), camera, dt: 1 / 60 }); const now = pixels(), w = canvas.width, h = canvas.height, rows_ = [];
    for (let i = 0; i <= 22; i++) { const x = Math.min(w - 1, Math.round(i / 22 * w)), j = (Math.round(h * .75) * w + x) * 4; rows_.push([+(2 ** (-9 + 11 * x / w)).toFixed(4), old[j], now[j]]); }
    // Up to half of white the two are one picture; the old grade's grain is one level and a half either way.
    let most = 0; for (let x = 0; x < w; x++) { if (2 ** (-9 + 11 * x / w) > .33) break; for (const y of [.25, .75]) for (let k = 0; k < 3; k++) { const j = (Math.round(h * y) * w + x) * 4 + k; most = Math.max(most, Math.abs(old[j] - now[j])); } }
    return { ok: most <= 3, most, curve: rows_ };
  },
  // Behind a bright thing crossing a still view nothing stays: compared with the same moment drawn alone.
  trail() {
    const out = {}; for (const samples of [0, 4]) {
      // `pass`: is it there at all; `known`: has it been added. The history is kept as it is while something moves.
      const run = (pass, known) => { reset({ samples }, { blur: false, reflect: false }); Object.defineProperty(frame, 'quiet', { get: () => 0, set() {} }); if (!known) frame.remove(passer); Object.assign(world, { speed: 0, pass }); power.value = 0; player.visible = false; step(48); return pixels(); };
      const never = run(false, true), blind = run(true, false), live = run(true, true); shoot(`trail-live-${samples}`); frame.still(view(0), 31); const alone = pixels(); shoot(`trail-alone-${samples}`);
      const at = passer.position.clone().project(camera).x * .5 + .5, own = [at - .05, .58, at + .07, .67];
      // Sky, horizon and ground behind it and ahead of it, against the same moment had it never been there; then itself,
      // with its motion known and not.
      out[samples] = { behind: apart(live, never, [at - .32, .5, at - .05, .75]), horizon: apart(live, never, [at - .32, .585, at - .05, .63]), ahead: apart(live, never, [at + .08, .5, at + .33, .75]), itself: apart(live, alone, own).mean, blind: apart(blind, alone, own).mean }; }
    return { ok: Object.values(out).every((o) => o.horizon.mean < .8 && o.ahead.most < 6 && o.itself < o.blind * .6), ...out };
  },
  // Things in the air that cannot be followed, past a camera that does not move at all, when the history is kept longest,
  // and past one that rolls.
  // What stays once they have gone by is measured against the same view that never had them: on
  // plain sky, over the whole picture, and in how much warmer the horizon is where the orange rounds crossed it. There the picture
  // begins again behind them, so for some ten frames single pixels differ both ways, which no colour of theirs would do.
  passing() {
    const out = {}, w = canvas.width, h = canvas.height, warmer = (a, b) => { let s = 0, n = 0; for (let y = Math.floor(h * .55); y < h * .6; y++) for (let x = Math.floor(w * .2); x < w * .7; x++) { const i = (y * w + x) * 4; s += a[i] - b[i] - a[i + 2] + b[i + 2]; n++; } return +(s / n).toFixed(3); }; for (const samples of [0, 4]) {
      const go = (what, after) => { passes(what, samples, after); if (after === 1) shoot(`passing-${what}-${samples}`); return pixels(); }, r = {};
      for (const after of [1, 12]) { const none = go('nothing', after); for (const what of ['rounds', 'rain']) { const p = go(what, after); r[`${what} ${after}`] = { sky: apart(p, none, [0, .62, 1, 1]).most, whole: apart(p, none), warmer: warmer(p, none) }; } }
      // The same from a camera that rolls forward.
      passes('nothing', samples, 1, 20); const none = pixels(); passes('rounds', samples, 1, 20); r.rolling = warmer(pixels(), none); out[samples] = r; }
    return { ok: Object.values(out).every((o) => Math.abs(o['rounds 1'].warmer) < .06 && Math.abs(o.rolling) < .06 && ['rounds', 'rain'].every((n) => o[`${n} 1`].sky <= 9 && o[`${n} 1`].whole.mean < .15 && o[`${n} 12`].whole.most <= 26)), ...out };
  },
  // Shade made from this frame's own depth: darker at the foot of things, nothing taken from lamps and nozzles, and one
  // picture with the shade switched off as with none given.
  shade() {
    const out = {}, s = new Shade({ level: 'high' }), w = canvas.width; s.cast(player); let ok = true;
    for (const samples of [0, 4]) {
      const go = (shade, on = true) => { reset({ samples }, { ...NONE, shade: on }); Object.assign(world, { speed: 0, pass: false, height: 1.2 }); power.value = 0; put(0); for (let i = 0; i < 3; i++) frame.render({ ...view(1 / 60), shade }); return pixels(); };
      const make = (v) => s.render(renderer, { colour: v.colour, depth: v.solid, camera: v.camera }), at = (p, v) => { v = v.clone().project(camera); const i = (Math.round((v.y * .5 + .5) * canvas.height) * w + Math.round((v.x * .5 + .5) * w)) * 4; return p[i] + p[i + 1] + p[i + 2]; };
      const tint = (p) => { let r = 0, b = 0; for (let i = 0; i < p.length; i += 4) { r += p[i]; b += p[i + 2]; } return +(r / b).toFixed(2); };
      const bare = go(null), dark = go(make); shoot(`shade-on-${samples}`); const off = go(make, false); shoot(`shade-off-${samples}`);
      const under = V3(3.4, 0, player.position.z + 5.6), lamp = V3(24, 1.1, -90), nozzle = V3(-.5, 0, 5.76).applyMatrix4(player.matrixWorld), r = { under: +(at(dark, under) / at(bare, under)).toFixed(3), lamp: at(dark, lamp) - at(bare, lamp), nozzle: at(dark, nozzle) - at(bare, nozzle), switched: apart(off, bare).most, tint: tint(dark) };
      out[samples] = r; ok &&= r.under < .9 && r.lamp === 0 && r.nozzle === 0 && r.switched === 0 && Math.abs(r.tint / tint(bare) - 1) < .1; }
    s.dispose(); return { ok, ...out };
  },
  // Thin wires under a fast camera. Down each column the wire takes away some of the sky's light; along a whole wire that
  // changes slowly, along a crawling one it comes and goes. `broken` is how much it changes from column to column, over
  // its mean. `shimmer` is the most any pixel changes between two frames when nothing moves.
  lines() {
    const out = {}, w = canvas.width, h = canvas.height;
    const go = (samples, set, speed = 60) => { reset({ samples }, { ...NONE, ...set }); player.visible = false; power.value = 0; Object.assign(world, { pass: false, speed, swing: -30, lift: 3 }); };
    const broken = (p) => { let change = 0, sum = 0, n = 0; for (const y of [7.4, 8.1, 8.8]) { let last = null; const at = (z) => V3(-44, y, camera.position.z - z).project(camera); for (let x = 4; x < w * .27; x++) {
      let a = 5, b = 900; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if ((at(m).x * .5 + .5) * w < x + .5) a = m; else b = m; } const c = Math.round((at(a).y * .5 + .5) * h - .5), v = (k) => { const i = ((c + k) * w + x) * 4; return p[i] + p[i + 1] + p[i + 2]; }; if (poles.some((z) => Math.abs((V3(-44, y, z).project(camera).x * .5 + .5) * w - x) < 7)) { last = null; continue; }
      let d = 0; for (let k = -2; k <= 2; k++) d += (v(-4) + v(4)) / 2 - v(k); if (last !== null) { change += Math.abs(d - last); sum += d; n++; } last = d; } } return +(change / Math.max(1, sum)).toFixed(3); };
    for (const samples of [0, 4]) for (const temporal of [false, true]) {
      const list = []; go(samples, { temporal }); step(40); shoot(`lines-${temporal ? 'with' : 'without'}-${samples}`); for (let i = 0; i < 6; i++) { step(1); list.push(broken(pixels())); }
      go(samples, { temporal }, 0); put(0); for (let i = 0; i < 40; i++) once(); const g = pixels(); let s = 0; for (let i = 0; i < 6; i++) { once(); s = Math.max(s, apart(g, pixels(), [0, .35, .45, .95]).most); }
      out[`${samples} ${temporal ? 'with' : 'without'}`] = { broken: +(list.reduce((a, b) => a + b) / 6).toFixed(3), shimmer: s }; }
    return { ok: [0, 4].every((n) => out[`${n} with`].broken < out[`${n} without`].broken * .7) && out['4 with'].shimmer < 32 && out['0 with'].shimmer < 45, ...out };
  },
  // The frame after a cut is the frame a new start would draw.
  cut() {
    reset(); step(30); const before = pixels(); world.swing = 60; world.lift = 30; put(world.t + 1 / 60); once(); const after = pixels(); shoot('cut-first'); const t = world.t, m = mean(after);
    reset(); world.swing = 60; world.lift = 30; put(t); once(); const alone = pixels(); const d = apart(after, alone);
    // The same through the caller's own word, with the camera hardly moving.
    reset(); step(20); frame.cut(); put(world.t + 1 / 60); once(); const said = pixels(), t2 = world.t; reset(); put(t2); once(); const e = apart(said, pixels());
    return { ok: d.most <= 1 && e.most <= 1 && m > 10, jumped: d, said: e, mean: m, before: mean(before) };
  },
  resize() {
    reset(); step(24); const a = mean(pixels()), w = canvas.width, h = canvas.height, out = [];
    for (const [x, y] of [[w * .5, h * .5], [w * .83 | 0, h], [301, 203], [w, h]]) { resize(Math.round(x), Math.round(y)); put(world.t + 1 / 60); once(); out.push(+mean(pixels()).toFixed(1)); step(3); out.push(+mean(pixels()).toFixed(1)); }
    return { ok: out.every((v) => Math.abs(v / a - 1) < .25), before: a, after: out };
  },
  async lost() {
    reset(); step(24); const a = mean(pixels()), e = context.getExtension('WEBGL_lose_context'); if (!e) return { ok: false, why: 'cannot be tried here' };
    const heard = (n) => new Promise((r) => canvas.addEventListener(n, r, { once: true })); let p = heard('webglcontextlost'); e.loseContext(); await p; step(2); await new Promise((r) => setTimeout(r, 50)); p = heard('webglcontextrestored'); e.restoreContext(); await p;
    put(world.t + 1 / 60); once(); const b = mean(pixels()); shoot('lost-first'); step(12); const c = mean(pixels()); shoot('lost-later'); reset(); step(1); return { ok: Math.abs(b / a - 1) < .1 && Math.abs(c / a - 1) < .1, before: a, first: b, later: c };
  },
  // Lamps on wet ground: there with reflections, gone without, and with nothing standing the two are one picture.
  reflections() {
    const out = {}; for (const samples of [0, 4]) {
      const go = (reflect, name) => { reset({ samples }, { ...NONE, temporal: true, reflect }); world.speed = 30; world.pass = false; step(60); if (name) shoot(name); return pixels(); };
      const on = go(true, `reflect-on-${samples}`), off = go(false, `reflect-off-${samples}`); out[samples] = { lamps: apart(on, off, [0, 0, 1, .45]), above: apart(on, off, [0, .75, 1, 1]) }; }
    const bare = (reflect) => { reset({}, { ...NONE, reflect }); const hid = scene.children.filter((o) => o !== ground && o !== dome); hid.forEach((o) => { o.userData.was = o.visible; o.visible = false; }); power.value = 0; world.pass = false; world.speed = 0; player.visible = false; step(20); const p = pixels(); shoot(`empty-${reflect ? 'on' : 'off'}`); hid.forEach((o) => { o.visible = o.userData.was; }); return p; };
    out.empty = apart(bare(true), bare(false)); return { ok: out[0].lamps.mean > .12 && out[4].lamps.mean > .12 && out[4].above.mean < .05 && out.empty.mean < .05 && out.empty.most <= 2, ...out };
  },
  // A black wall beside wet ground takes the sky out of it and leaves what the ground sends by itself. `other` takes out a
  // sky looked up the plain mirror way, which is more than was laid on: it has to fail, or the check sees nothing.
  dark() {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(400, 60, 2), make('void main(){gl_FragColor=vec4(0.,0.,0.,1.);}')), rough = make(`${SURFACE}${WET}void main(){vec3 b,N;float r,m;slab(b,N,r,m);gl_FragColor=frameSurface(N,.42,.6);}`);
    const floor = new THREE.Mesh(ground.geometry, make(`${WET}void main(){vec3 b,N;float r,m;slab(b,N,r,m);vec3 R=reflect(normalize(wp-cameraPosition),N);R.y=max(R.y,.002);gl_FragColor=vec4(vec3(.008)+frameSky(N,normalize(R),.42,0.)*.6,1.);}`));
    const go = (code) => {
      reset({ level: 'high', sky: { code, uniforms: {} } }, { ...NONE, temporal: true, reflect: true }); frame.remove(ground); frame.add(floor, { surface: rough }); Object.assign(world, { speed: 0, pass: false }); power.value = 0; player.visible = false;
      const hid = scene.children.filter((o) => o !== dome); hid.forEach((o) => { o.userData.was = o.visible; o.visible = false; }); scene.add(wall, floor); put(0); wall.position.set(0, 29, camera.position.z - 60);
      for (let i = 0; i < 24; i++) once(); const p = pixels(), w = canvas.width, h = canvas.height; let black = 0; for (let y = 0; y < h * .4; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (Math.min(p[i], p[i + 1], p[i + 2]) < 4) black++; }
      scene.remove(wall, floor); hid.forEach((o) => { o.visible = o.userData.was; }); return black; };
    const right = go(SKY); shoot('dark'); const other = go(SKY.replace('normalize(mix(n,d,(1.-a)*(sqrt(1.-a)+a)))', 'd')); shoot('dark-other'); return { ok: right === 0 && other > 100, right, other };
  },
  // Shade takes away the sky's share of a surface's light once: all of it where the shade is full, and no more.
  share() {
    const none = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); none.needsUpdate = true;
    const go = (light, part, shade) => { reset({ }, { ...NONE, shade: true }); const s = new THREE.Scene(), m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `void main(){gl_FragColor=vec4(vec3(${light}),${part});}` })); m.frustumCulled = false; s.add(m); frame.render({ scene: s, camera, shade: shade ? () => none : null }); return pixels(); };
    const half = apart(go('.4', '.5', true), go('.2', '0.', false)), all = apart(go('.4', '0.', true), go('.4', '0.', false)); return { ok: half.most <= 1 && all.most <= 1, half, all };
  },
  // Lamps smaller than a pixel keep their strength while the camera flies when they are laid on after the history.
  points() {
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneMinusDstAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, vertexShader: 'varying vec2 q;void main(){q=position.xy*3.;gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 q;void main(){gl_FragColor=vec4(vec3(5.,4.,2.6)*exp(-dot(q,q)*1.4),0.);}' });
    const lamps = place(new THREE.PlaneGeometry(1.1, 1.1), m, Array.from({ length: 200 }, (_, i) => [(i % 20 - 10) * 9.3, 14 + (i / 20 | 0) * 3.1, -520 - i % 7 * 11]), new THREE.Scene()), apart_ = lamps.parent;
    const go = (late, temporal) => { reset({}, { ...NONE, temporal }); Object.assign(world, { pass: false }); if (!late) scene.add(lamps); else apart_.add(lamps); put(0); let n = 0; for (let i = 0; i < 40; i++) { put(world.t + 1 / 60); lamps.visible = true; frame.render({ ...view(1 / 60), lights: late ? apart_ : null }); } const p = pixels(); reset({}, { ...NONE, temporal }); Object.assign(world, { pass: false }); if (!late) scene.remove(lamps); put(0); step(40); const q = pixels(); for (let k = 0; k < p.length; k += 4) if (p[k + 2] - q[k + 2] > 40) n++; return n; };
    const late = go(true, true); shoot('points-late'); const among = go(false, true); shoot('points-among'); const bare = go(true, false); scene.remove(lamps); return { ok: late > bare * .9 && among < bare * .7, late, among, bare };
  },
  // One frame of smoke whose light is not a number leaves nothing behind it, with the history and without.
  poison() {
    const bad = make('uniform float none;void main(){gl_FragColor=vec4(vec3(none),.5);}', { none: { value: NaN } }, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), sheet = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), bad), out = {}; sheet.visible = false; air.add(sheet);
    for (const level of ['normal', 'phone']) { const go = (on) => { reset({ level }); Object.assign(world, { speed: 0, pass: false }); put(0); for (let i = 0; i < 12; i++) { sheet.visible = on && i === 6; sheet.position.set(3, 5, camera.position.z - 30); once(); } sheet.visible = false; return pixels(); }; out[level] = apart(go(true), go(false)); }
    air.remove(sheet); return { ok: Object.values(out).every((d) => d.mean < .1), ...out };
  },
  // The blur moves the ground and leaves the player's aircraft alone, at any rate of frames.
  blur() {
    const go = (blur, dt = 1 / 60, name) => { reset({}, { ...NONE, blur }); step(Math.round(.5 / dt), dt); if (name) shoot(name); return pixels(); };
    const on = go(true, 1 / 60, 'blur-on'), off = go(false, 1 / 60, 'blur-off'), slow = go(true, 1 / 30), fast = go(true, 1 / 120); const w = canvas.width, h = canvas.height;
    // Pixels well inside the aircraft: along the body and the fin.
    let most = 0; for (let k = 0; k < 40; k++) { const v = V3(0, .8, -4 + k * .22).applyMatrix4(player.matrixWorld).project(camera), i = (Math.round((v.y * .5 + .5) * h) * w + Math.round((v.x * .5 + .5) * w)) * 4; for (let c = 0; c < 3; c++) most = Math.max(most, Math.abs(on[i + c] - off[i + c])); }
    const near = [0, .3, .4, .55], r = { ground: apart(on, off, near), player: most, at30: apart(slow, off, near), at120: apart(fast, off, near) }; return { ok: r.ground.mean > .4 && most <= 1 && Math.abs(r.at30.mean / r.ground.mean - 1) < .35 && Math.abs(r.at120.mean / r.ground.mean - 1) < .35, ...r };
  },
  bloom() {
    const go = (bloom) => { reset({}, { ...NONE, temporal: true, bloom }); world.pass = false; step(30); shoot(`bloom-${bloom ? 'on' : 'off'}`); return pixels(); }; const on = go(true), off = go(false);
    const r = { lamps: apart(on, off, [.2, .3, .8, .6]), sky: apart(on, off, [0, .93, .15, 1]) }; return { ok: r.lamps.mean > .2 && r.sky.mean < .5, ...r };
  },
  // Every level, with and without several samples, with each effect off in turn.
  levels() {
    const out = {}; let ok = true; for (const level of Object.keys(LEVELS)) for (const samples of [0, 4]) for (const off of [null, 'reflect', 'temporal', 'blur', 'bloom']) {
      reset({ level, samples }, off ? { [off]: false } : {}); step(4); const m = mean(pixels()), e = context.getError(); out[`${level} ${samples} ${off ? `without ${off}` : 'whole'}`] = +m.toFixed(1); if (e || !(m > 15 && m < 200)) { ok = false; out.error = e; } }
    return { ok, ...out };
  },
};

// ---- pictures ---------------------------------------------------------------------------------------
function album() {
  const pair = (name, set, look = {}) => { reset({ look: { ...looks, ...look } }, set); step(70); shoot(name); };
  pair('whole', {}); pair('nothing', NONE); for (const e of ['reflect', 'temporal', 'blur', 'bloom']) pair(`without-${e}`, { [e]: false });
  reset({ level: 'phone' }); step(60); shoot('phone'); reset({ level: 'normal' }); step(60); shoot('normal');
}

// ---- times: each frame waited for, the same flight with an effect more each time -------------------
async function times(frames = 150) {
  const e = context.getExtension('WEBGL_debug_renderer_info'), out = { card: e && context.getParameter(e.UNMASKED_RENDERER_WEBGL), size: [canvas.width, canvas.height] }, one = new Uint8Array(4);
  const run = (set, options) => { reset(options, set); const list = []; for (let i = 0; i < frames + 20; i++) { put(world.t + 1 / 60); context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, one); const a = performance.now(); once(); context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, one); if (i >= 20) list.push(performance.now() - a); } list.sort((a, b) => a - b); return { median: +list[frames >> 1].toFixed(2), p95: +list[Math.floor(frames * .95)].toFixed(2) }; };
  const pause = () => new Promise((r) => setTimeout(r, 30));
  for (const samples of [4, 0]) for (const [name, set] of [['nothing', NONE], ...['reflect', 'temporal', 'blur', 'bloom'].map((n) => [`only ${n}`, { ...NONE, [n]: true }]), ['whole', {}]]) { out[`${samples} ${name}`] = run(set, { samples }); await pause(); }
  for (const level of ['normal', 'phone']) { out[`level ${level}`] = run({}, { level }); await pause(); }
  // The scene straight to the screen, for the cost of the frame's own first and last passes.
  { const list = []; for (let i = 0; i < frames; i++) { put(world.t + 1 / 60); const a = performance.now(); renderer.setRenderTarget(null); renderer.render(scene, camera); context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, one); list.push(performance.now() - a); } out['scene alone, one sample'] = +list.sort((a, b) => a - b)[frames >> 1].toFixed(2); }
  return out;
}

resize(+(new URLSearchParams(location.search).get('w') || innerWidth), +(new URLSearchParams(location.search).get('h') || innerHeight)); put(0);
if (new URLSearchParams(location.search).has('fly')) { let was = performance.now(); const go = (now) => { requestAnimationFrame(go); const dt = Math.min(.1, (now - was) / 1000); was = now; put((world.t + dt) % 20); once(dt); }; requestAnimationFrame(go); }
// Each check answers for its own faults.
for (const [name, run] of Object.entries(checks)) checks[name] = async () => { context.getError(); const o = await run.call(checks), error = context.getError(), gone = context.isContextLost(); return { ...o, ok: o.ok && !error && !gone, error, ...(gone && { why: 'the card dropped the context during this check' }) }; };
window.proof = { checks, passes, shots, album, times, step, put, once, reset, resize, shoot, world, get frame() { return frame; }, ready: true };
