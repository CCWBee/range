// The proof page. Spheres from mirror to rough and from paint to metal, lit by the shared function, beside the same
// spheres worked out by adding up thousands of rays; the aircraft on wet ground under the old light and the new one.
// `window.proof` is what the test drives: show(name), numbers(), furnace(), dome(), cost(), grab().
import * as THREE from '../../../../vendor/three.module.js';
import { GLSL, loadLight } from './light.js';
import { COMMON, shared } from '../before.js';
import { Jet, loadKit } from '../../../picture/models.js';

const query = new URLSearchParams(location.search), canvas = document.getElementById('view'), say = (t) => { document.getElementById('say').textContent = t; };
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.autoClear = false;
const gl = renderer.getContext(); if (!gl.getExtension('EXT_float_blend')) say('This card cannot add up the reference picture.');
const W = +(query.get('width') || innerWidth), H = +(query.get('height') || innerHeight); renderer.setPixelRatio(1); renderer.setSize(W, H, false);
window.stage = 'loading the light'; const light = await loadLight(renderer, { phone: query.get('tier') === 'phone' }), V3 = (...a) => new THREE.Vector3(...a);

const pictures = new URL('../../../picture/data/', import.meta.url).href;
async function picture(url, repeat) { const t = await new THREE.TextureLoader().loadAsync(url); Object.assign(t, { flipY: false, colorSpace: THREE.NoColorSpace, wrapS: repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, anisotropy: 8, minFilter: THREE.LinearMipmapLinearFilter, needsUpdate: true }); return t; }
shared.sky.value = await picture(pictures + 'sky.webp', true); shared.resolution.value.set(W, H);

// ---- the ground under everything, worked out here from the sharp sky and the few numbers that describe it ----------
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flatCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), flatScene = new THREE.Scene(); quad.frustumCulled = false; flatScene.add(quad);
const ACROSS = 'varying vec2 at;void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}';
const across = (fragment, uniforms = {}, more = {}) => new THREE.ShaderMaterial({ vertexShader: ACROSS, fragmentShader: fragment, uniforms, depthTest: false, depthWrite: false, ...more });
const pass = (material, target) => { quad.material = material; renderer.setRenderTarget(target); renderer.render(flatScene, flatCamera); };
const floats = (w, h, type = THREE.FloatType, more = {}) => new THREE.WebGLRenderTarget(w, h, { type, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, ...more });
const RAYS = `
float bits(uint b){b=(b<<16u)|(b>>16u);b=((b&0x55555555u)<<1u)|((b&0xAAAAAAAAu)>>1u);b=((b&0x33333333u)<<2u)|((b&0xCCCCCCCCu)>>2u);b=((b&0x0F0F0F0Fu)<<4u)|((b&0xF0F0F0F0u)>>4u);b=((b&0x00FF00FFu)<<8u)|((b&0xFF00FF00u)>>8u);return float(b)*2.3283064365386963e-10;}
mat3 stand(vec3 n){vec3 t=normalize(cross(abs(n.y)<.9?vec3(0,1,0):vec3(1,0,0),n));return mat3(t,cross(n,t),n);}
vec3 facet(vec2 u,float a2){float c=sqrt((1.-u.x)/(1.+(a2-1.)*u.x)),s=sqrt(max(0.,1.-c*c));return vec3(s*cos(6.2831853*u.y),s*sin(6.2831853*u.y),c);}`;
const ground = floats(512, 128, THREE.HalfFloatType, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping }), g = light.facts.ground;
const soak = across(GLSL + RAYS + `varying vec2 at;uniform vec3 soil,fallen;uniform float wet,lobe;
void main(){float az=at.x*6.2831853,e=radians(90.*pow(at.y,1.4));vec3 d=vec3(cos(e)*sin(az),max(sin(e),.004),-cos(e)*cos(az));d=normalize(d);
 mat3 m=stand(d);vec3 sum=vec3(0);float w=0.;
 for(uint i=0u;i<384u;i++){vec3 h=m*facet(vec2((float(i)+.5)/384.,bits(i)),lobe*lobe),l=reflect(-d,h);float c=dot(d,l);if(c>0.&&l.y>0.){sum+=c*dayAt(l,3.);w+=c;}}
 float c=d.y,t=sqrt(1.-(1.-c*c)/(1.333*1.333)),p=(c-1.333*t)/(c+1.333*t),q=(t-1.333*c)/(t+1.333*c);
 gl_FragColor=vec4(soil*fallen*(1.-wet*.5)+wet*.5*(p*p+q*q)*sum/w,1.);}`, { ...light.uniforms, soil: { value: V3(...g.soil) }, fallen: { value: V3(...light.facts.measured.onFlatGround) }, wet: { value: g.wet }, lobe: { value: g.lobe } }), wetGround = () => pass(soak, ground); wetGround();
window.stage = 'building the scenes'; const TRUTH = GLSL + `uniform sampler2D ground;
vec3 truth(vec3 d){vec3 c=textureLod(ground,vec2(atan(d.x,-d.z)/6.2831853,pow(degrees(asin(clamp(-d.y,0.,1.)))/90.,1./1.4)),0.).rgb;if(d.y>0.)c=dayAt(d,0.);return c;}`;
const all = { ...light.uniforms, ground: { value: ground.texture } };

// ---- one surface, lit three ways ------------------------------------------------------------------------------------
const VERTEX = 'varying vec3 wp,wn,lp,ln;varying vec2 uvp;varying vec3 shade;\n#ifdef SHADED\nattribute vec3 color;\n#endif\nvoid main(){vec4 w=modelMatrix*vec4(position,1.);wp=w.xyz;wn=mat3(modelMatrix)*normal;lp=position;ln=normal;uvp=uv;shade=vec3(1);\n#ifdef SHADED\nshade=color;\n#endif\ngl_Position=projectionMatrix*viewMatrix*w;}';
const SURFACE = `
varying vec3 wp,wn,lp,ln;varying vec2 uvp;varying vec3 shade;uniform vec3 base,seat;uniform float rough,metal,painted,tinted,bumps,wet;uniform sampler2D map;
void surface(out vec3 c,out vec3 N,out vec3 G,out vec3 V,out float r,out float m,out float ao){
 V=normalize(cameraPosition-wp);G=normalize(wn);if(!gl_FrontFacing)G=-G;N=G;c=base;r=rough;m=metal;ao=shade.r;
 if(tinted>.5){c*=lin(shade);ao=1.;}
 if(painted>.5){vec3 n=normalize(ln),jp=lp+seat;float v=(jp.z+8.8)/16.4;vec4 a=texture2D(map,vec2((jp.x+5.7)/22.8,v)),b=texture2D(map,vec2(.5+(jp.y+1.7)/11.4,v)),t=mix(b,a,smoothstep(.48,.62,abs(n.y)));c*=lin(t.rgb);r=mix(rough,t.a,.8);}
 if(bumps>0.){vec3 q=lp*14.;N=normalize(G+bumps*vec3(sin(q.y*3.+q.z),sin(q.z*3.+q.x),sin(q.x*3.+q.y)));}
 if(wet>0.){float pool=smoothstep(-.05,.22,fbm(wp.xz*vec2(.16,.05),5));c=mix(vec3(.10,.10,.098),vec3(.045),pool)*(1.+.25*fbm(wp.xz*2.3,4));r=mix(.52+.12*fbm(wp.xz*.8,4),.06,pool);N=normalize(vec3(.02*(1.-pool)*fbm(wp.xz*6.,3),1.,.02*(1.-pool)*fbm(wp.xz*6.+9.,3)));}
}`;
const NEW = COMMON + GLSL + SURFACE + `
uniform float bare;
void main(){vec3 c,N,G,V;float r,m,ao;surface(c,N,G,V,r,m,ao);DayLight l=dayLight(c,N,bare>.5?N:G,V,r,m,ao);gl_FragColor=vec4(l.diffuse+l.specular,1.);}`;
// What the materials did before: one lookup of the 8-bit sky for each of the two parts. Its grade follows in the last pass.
const OLD = COMMON + SURFACE + `
void main(){vec3 c,N,G,V;float ro,m,ao;surface(c,N,G,V,ro,m,ao);vec3 R=reflect(-V,N),l=fill(N)*mix(.30,1.,ao);
 float F=mix(mix(.045,.085,painted),.55,m);F+=(1.-F)*pow(1.-sat(dot(V,N)),5.)*(1.-.75*ro);
 vec3 s=mix(vec3(.028,.032,.036),skyAt(normalize(vec3(R.x,max(R.y,.01),R.z)),mix(1.5,7.6,sat(ro*1.25))),smoothstep(-.25,.18,R.y));
 gl_FragColor=vec4(c*l*(1.-m*.75)+s*F*mix(vec3(1),c*2.2,m)*mix(.25,1.,ao*ao),1.);}`;
// Rays through the full lobe, F and G with it, against the sharp sky: no table, no harmonics, no filtered level.
const GATHER = `precision highp float;layout(location=0) out vec4 a;layout(location=1) out vec4 b;
` + (COMMON + TRUTH + RAYS + SURFACE).replace(/texture2D\(/g, 'texture(').replace(/varying /g, 'in ') + `
uniform uint turn;const uint EACH=32u;
void main(){vec3 c,N,G,V;float r,m,ao;surface(c,N,G,V,r,m,ao);float a2=max(r*r*r*r,1e-9),nv=max(dot(N,V),1e-4);vec3 f0=mix(vec3(.04),c,m);mat3 at=stand(N);
 vec2 off=vec2(hash(gl_FragCoord.xy),hash(gl_FragCoord.yx+37.));vec3 once=vec3(0),fall=vec3(0);float even=0.,edge=0.;
 for(uint i=0u;i<EACH;i++){uint k=turn*EACH+i;vec2 u=fract(vec2(bits(k),float(k)*.6180339887)+off);
  vec3 H=at*facet(u,a2),L=reflect(-V,H);float nl=dot(N,L),vh=dot(V,H),nh=max(dot(N,H),1e-6);
  if(nl>0.&&vh>0.){float w=2.*nl/(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2))*vh/nh,s=pow(max(0.,1.-vh),5.);if(dot(G,L)>0.)once+=(f0+(1.-f0)*s)*w*truth(L);even+=w;edge+=s*w;}
  vec3 D=at*vec3(sqrt(u.x)*cos(6.2831853*u.y),sqrt(u.x)*sin(6.2831853*u.y),sqrt(1.-u.x));fall+=truth(D);}
 a=vec4(once,even)/float(EACH);b=vec4(fall,edge)/float(EACH);}`;
const SETTLE = COMMON + SURFACE + `uniform sampler2D gotA,gotB;uniform float turns;
vec3 more(vec3 f0,vec4 a,vec4 b,out vec3 sent){vec3 mean=f0+(1.-f0)/21.;sent=f0*(a.a-b.a)+b.a;return sent*mean*(1.-a.a)/(1.-mean*(1.-a.a));}
void main(){vec3 c,N,G,V;float r,m,ao;surface(c,N,G,V,r,m,ao);ivec2 p=ivec2(gl_FragCoord.xy);vec4 a=texelFetch(gotA,p,0)/turns,b=texelFetch(gotB,p,0)/turns;
 vec3 sent,skip,film=more(vec3(.04),a,b,sent),again=mix(film,more(c,a,b,skip),m);
 gl_FragColor=vec4(a.rgb+again*b.rgb+c*(1.-m)*(1.-sent-film)*b.rgb,1.);}`;

const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blank.needsUpdate = true;
const got = new THREE.WebGLMultipleRenderTargets(W, H, 2, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
const common = { ...shared, ...all, turn: { value: 0 }, turns: { value: 1 }, gotA: { value: got.texture[0] }, gotB: { value: got.texture[1] }, bare: { value: 0 } };
function lit({ base = [.5, .5, .5], rough = .5, metal = 0, map = null, seat = [0, 0, 0], tinted = 0, bumps = 0, wet = 0, shaded = false, given = null, own = {} } = {}) {
  const uniforms = { ...common, base: { value: V3(...base) }, rough: { value: rough }, metal: { value: metal }, map: { value: map || blank }, painted: { value: map ? 1 : 0 }, seat: { value: V3(...seat) }, tinted: { value: tinted }, bumps: { value: bumps }, wet: { value: wet }, ...given, ...own }, defines = shaded ? { SHADED: '' } : {};
  const one = (fragmentShader, more = {}) => new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, defines, ...more });
  return { fresh: one(NEW), old: one(OLD), settle: one(SETTLE), gather: new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERTEX.replace(/varying /g, 'out ').replace('attribute ', 'in '), fragmentShader: GATHER, uniforms, defines, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor }) };
}
const wear = (root, kind) => root.traverse((o) => { if (o.userData.ways) o.material = o.userData.ways[kind]; });

// ---- the scenes -----------------------------------------------------------------------------------------------------
const ROUGH = [0, .1, .2, .3, .45, .6, .8, 1];
const STUFF = [['white paint', [.80, .80, .78], 0], ['grey paint', [.23, .25, .27], 0], ['half metal', [.45, .46, .47], .5], ['steel', [.56, .57, .58], 1], ['copper', [.93, .62, .52], 1]];
const ball = new THREE.SphereGeometry(.46, 96, 64), balls = new THREE.Group(), twins = [];
for (const [row, [name, base, metal]] of STUFF.entries()) for (const [column, rough] of ROUGH.entries()) {
  const m = new THREE.Mesh(ball); m.position.set(column - 3.5, 2 - row, 0); m.userData = { ways: lit({ base, rough, metal }), name, rough }; balls.add(m); twins.push(m);
}
const bumpy = new THREE.Group(); for (const [i, [rough, metal]] of [[.08, 1], [.25, 1], [.5, 1], [.25, 0]].entries()) { const m = new THREE.Mesh(ball); m.position.set((i - 1.5) * 1.15, 0, 0); m.scale.setScalar(1.15); m.userData = { ways: lit({ base: [.56, .57, .58], rough, metal, bumps: .35 }), name: 'bumped', rough }; bumpy.add(m); }
const hangar = new THREE.Group(); let jet = null;
async function park() {
  if (jet) return; const [kit, made, paint] = await Promise.all([loadKit(pictures), loadKit(pictures, 'made'), picture(pictures + 'paint.webp')]);
  jet = new Jet(hangar, new THREE.Group(), kit, made, paint); for (const p of jet.plumes) p.visible = false; const cache = new Map();
  jet.root.traverse((o) => { if (!o.isMesh || jet.plumes.includes(o)) return; const u = o.material.uniforms; if (!cache.has(o.material)) cache.set(o.material, lit({ shaded: true, map: u.map.value, given: Object.fromEntries(['base', 'metal', 'rough', 'map', 'painted', 'tinted', 'seat'].map((n) => [n, u[n]])) })); o.userData.ways = cache.get(o.material); });
  jet.root.position.y = 2.35; const floor = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2)); floor.userData = { ways: lit({ wet: 1 }) }; hangar.add(floor);
}
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(20, W / H, .1, 4000); scene.add(balls, bumpy, hangar);
const behind = (old) => across((old ? COMMON : TRUTH) + `varying vec2 at;uniform mat4 out_;uniform vec3 eye;
void main(){vec4 f=out_*vec4(at*2.-1.,1.,1.);vec3 d=normalize(f.xyz/f.w-eye);gl_FragColor=vec4(${old ? 'd.y>0.?skyAt(d,0.):vec3(.030,.034,.040)' : 'truth(d)'},1.);}`, { ...(old ? shared : all), out_: { value: new THREE.Matrix4() }, eye: { value: V3() } });
const backs = { old: behind(true), fresh: behind(false) };
const develop = across(COMMON + `varying vec2 at;uniform sampler2D shot;uniform float old,exposure;
void main(){vec3 c=texture2D(shot,at).rgb;if(old>.5){gl_FragColor=grade(c,1.);return;}
 c*=exposure;c=c*(1.+c/36.)/(1.+c);c=pow(min(c,1.),vec3(1./2.2));c=mix(c,c*c*(3.-2.*c),.42);gl_FragColor=vec4(c+(hash(gl_FragCoord.xy)-.5)/255.,1.);}`, { ...shared, shot: { value: null }, old: { value: 0 }, exposure: { value: 1.12 } });

const film = floats(W, H, THREE.FloatType), other = floats(W, H, THREE.FloatType);
// Draws the scene as it stands into a target of linear light.
async function expose(kind, target, turns = +(query.get('turns') || 128)) {
  camera.updateMatrixWorld(); const back = kind === 'old' ? backs.old : backs.fresh; back.uniforms.out_.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse); back.uniforms.eye.value.copy(camera.position);
  if (kind === 'truth') {
    renderer.setRenderTarget(got); renderer.setClearColor(0, 0); renderer.clear(); wear(scene, 'gather');
    for (let i = 0; i < turns; i++) { common.turn.value = i; if (i) { renderer.setRenderTarget(got); renderer.clearDepth(); } renderer.setRenderTarget(got); renderer.render(scene, camera); if (i % 16 === 15) { gl.finish(); await new Promise((r) => setTimeout(r)); } }
    common.turns.value = turns;
  }
  renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.clear(); pass(back, target); renderer.setRenderTarget(target); renderer.clearDepth(); wear(scene, kind === 'truth' ? 'settle' : kind); renderer.render(scene, camera);
}
function print(target, old = false, part = null) {
  develop.uniforms.shot.value = target.texture; develop.uniforms.old.value = old ? 1 : 0; renderer.setRenderTarget(null);
  if (part) { renderer.setScissorTest(true); renderer.setScissor(...part); } pass(develop, null); renderer.setScissorTest(false);
}
const look = (heading, tilt, from) => { camera.rotation.set(THREE.MathUtils.degToRad(tilt), -THREE.MathUtils.degToRad(heading), 0, 'YXZ'); camera.position.set(0, 0, from).applyEuler(camera.rotation); camera.updateProjectionMatrix(); };
const stage = (which, fov) => { balls.visible = which === 'balls'; bumpy.visible = which === 'bumpy'; hangar.visible = which === 'hangar'; balls.rotation.copy(camera.rotation); camera.fov = fov; camera.updateProjectionMatrix(); };
function set(name) {
  const at = { towards: [24, 0], away: [204, 0], above: [0, -35], across: [294, -8] }[name] || [24, 0];
  look(at[0], at[1], 30); stage('balls', Math.max(10.6, THREE.MathUtils.radToDeg(2 * Math.atan(4.3 / (W / H) / 30)))); balls.rotation.copy(camera.rotation); balls.updateMatrixWorld(true);
}
const JETS = { chase: [[-2, -14], [0, 8.6, 24], 40], side: [[60, 2], [-19, 1.2, 11], 34], under: [[-20, 10], [6, .9, 17], 34], west: [[-75, -10], [20, 6.5, 6], 42] };

async function show(name, kind = 'fresh') {
  if (JETS[name]) { await park(); const [turn, at, fov] = JETS[name]; camera.rotation.set(THREE.MathUtils.degToRad(turn[1]), -THREE.MathUtils.degToRad(turn[0]), 0, 'YXZ'); camera.position.set(...at); stage('hangar', fov); }
  else if (name === 'bumps') { look(24, -10, 12); stage('bumpy', 14); bumpy.rotation.copy(camera.rotation); bumpy.updateMatrixWorld(true); common.bare.value = kind === 'bare' ? 1 : 0; if (kind === 'bare') kind = 'fresh'; }
  else set(name);
  if (kind === 'halves') { await expose('truth', other); await expose('fresh', film); print(other); const n = ROUGH.length, wide = balls.children[0].position; for (let r = 0; r < STUFF.length; r++) for (let c = 0; c < n; c++) { const p = balls.localToWorld(V3(c - 3.5, 2 - r, 0)).project(camera), s = V3(.5, 0, 0).applyEuler(camera.rotation).add(balls.localToWorld(V3(c - 3.5, 2 - r, 0))).project(camera).x - p.x; print(film, false, [(p.x - s) * W / 2 + W / 2, (p.y * H / 2 + H / 2) - s * W / 2, s * W / 2, s * W]); } }
  else { await expose(kind, film); print(film, kind === 'old'); }
  common.bare.value = 0; return name;
}
const read = (target) => { const a = new Float32Array(W * H * 4); renderer.readRenderTargetPixels(target, 0, 0, W, H, a); return a; }, grey = (a, i) => a[i] * .2126 + a[i + 1] * .7152 + a[i + 2] * .0722;
// For each sphere: how far its mean brightness is from the reference, and the usual error of a 6 pixel square, both against its mean.
function compare(a, b) {
  const out = [];
  for (const m of twins) {
    const p = m.getWorldPosition(V3()), c = p.clone().project(camera), e = p.add(V3(.46, 0, 0).applyEuler(camera.rotation)).project(camera), x = (c.x + 1) / 2 * W, y = (c.y + 1) / 2 * H, r = (e.x - c.x) / 2 * W - 1.5; let sum = 0, miss = 0, n = 0, square = 0, red = 0, blue = 0;
    for (let v = Math.ceil(y - r); v < y + r; v += 6) for (let u = Math.ceil(x - r); u < x + r; u += 6) {
      let p1 = 0, p2 = 0, q = 0; for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) if (Math.hypot(u + i - x, v + j - y) < r) { const k = ((v + j) * W + u + i) * 4; p1 += grey(a, k); p2 += grey(b, k); red += a[k] - b[k]; blue += a[k + 2] - b[k + 2]; q++; }
      if (q) { sum += p2; miss += p1 - p2; square += (p1 - p2) ** 2 / q; n += q; }
    }
    const mean = sum / n; out.push({ name: m.userData.name, rough: m.userData.rough, mean: +mean.toFixed(4), off: +(miss / sum * 100).toFixed(2), spread: +(Math.sqrt(square / n) / mean * 100).toFixed(2), red: +(red / sum * 100).toFixed(2), blue: +(blue / sum * 100).toFixed(2) });
  }
  return out;
}
async function numbers(name, turns) { set(name); await expose('truth', other, turns); const truth = read(other); await expose('fresh', film); const fresh = compare(read(film), truth); await expose('old', film); return { fresh, old: compare(read(film), truth) }; }

// An even white sky: a surface that takes nothing must vanish into it.
async function furnace() {
  const one = new THREE.DataTexture(new Float32Array([1, 1, 1, 1]), 1, 1, THREE.RGBAFormat, THREE.FloatType); one.needsUpdate = true;
  const side = () => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); return t; }, cube = new THREE.CubeTexture(Array.from({ length: 6 }, side)); Object.assign(cube, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, needsUpdate: true });
  const kept = { daySky: common.daySky.value, dayLobe: common.dayLobe.value, dayHarmonics: common.dayHarmonics.value }, was = [];
  common.daySky.value = one; common.dayLobe.value = cube; common.dayHarmonics.value = Array.from({ length: 9 }, (_, i) => V3().setScalar(i ? 0 : 1 / .282095));
  set('towards'); for (const m of twins) { const u = m.userData.ways.fresh.uniforms.base.value; was.push(u.clone()); u.set(1, 1, 1); }
  await expose('fresh', film); const a = read(film), white = new Float32Array(a.length).fill(1), out = compare(a, white);
  twins.forEach((m, i) => m.userData.ways.fresh.uniforms.base.value.copy(was[i])); for (const [k, v] of Object.entries(kept)) common[k].value = v;
  return { least: Math.min(...out.map((o) => o.off)), most: Math.max(...out.map((o) => o.off)), spread: Math.max(...out.map((o) => o.spread)) };
}

// The same for lamps: a dome of them, all alike, must also vanish a white surface, be it metal, paint or half of each. Across is the view, down is roughness .3 to 1.
function dome() {
  const target = floats(8, 8), a = new Float32Array(8 * 8 * 4);
  pass(across(GLSL + `varying vec2 at;void main(){float nv=mix(.15,1.,at.x),r=mix(.3,1.,at.y);vec3 V=vec3(sqrt(1.-nv*nv),0,nv),steel=vec3(0),paint=vec3(0),both=vec3(0);
for(int j=0;j<128;j++)for(int i=0;i<256;i++){float c=(float(j)+.5)/128.,p=(float(i)+.5)/256.*6.2831853,s=sqrt(1.-c*c);vec3 L=vec3(s*cos(p),s*sin(p),c),light=vec3(6.2831853/32768.);
 DayLight m=dayLamp(vec3(1),vec3(0,0,1),V,L,light,r,1.),d=dayLamp(vec3(1),vec3(0,0,1),V,L,light,r,0.),b=dayLamp(vec3(1),vec3(0,0,1),V,L,light,r,.5);both+=b.specular+b.diffuse;steel+=m.specular+m.diffuse;paint+=d.specular+d.diffuse;}
gl_FragColor=vec4(steel.r,paint.r,both.r,1.);}`, light.uniforms), target);
  renderer.readRenderTargetPixels(target, 0, 0, 8, 8, a); target.dispose(); const of = (k) => { const v = Array.from({ length: 64 }, (_, i) => a[i * 4 + k]); return [Math.min(...v), Math.max(...v)].map((x) => +x.toFixed(3)); };
  return { steel: of(0), paint: of(1), both: of(2) };
}

// The cost of lighting every pixel of a 1920 x 1080 picture once, less the cost of the same surface unlit.
async function cost(rounds = 40, layers = 8) {
  await park(); const target = floats(1920, 1080, THREE.HalfFloatType), px = new Uint16Array(4), face = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), room = new THREE.Scene(); face.frustumCulled = false; room.add(face);
  const flat = 'varying vec3 wp,wn,lp,ln;varying vec2 uvp;varying vec3 shade;void main(){lp=ln=shade=vec3(1);uvp=uv;wp=vec3(position.x*30.,-3.+position.y*2.,-20.+position.y*14.);wn=normalize(vec3(.3*sin(position.x*9.),1.,.3*cos(position.y*7.)));gl_Position=vec4(position.xy,0.,1.);}';
  const way = (body) => new THREE.ShaderMaterial({ vertexShader: flat, fragmentShader: body, uniforms: { ...common, base: { value: V3(.3, .3, .3) }, rough: { value: .3 }, metal: { value: .3 }, map: { value: blank }, painted: { value: 0 }, seat: { value: V3() }, tinted: { value: 0 }, bumps: { value: 0 }, wet: { value: 0 } }, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, transparent: true });
  const ways = { bare: way(COMMON + SURFACE + 'void main(){vec3 c,N,G,V;float r,m,ao;surface(c,N,G,V,r,m,ao);gl_FragColor=vec4(c+N*r+V*m*ao,1.);}'), old: way(OLD), fresh: way(NEW), sharp: way(NEW.replace('surface(c,N,G,V,r,m,ao);D', 'surface(c,N,G,V,r,m,ao);r=.05;D')) }, times = {};
  const each = (m) => { face.material = m; renderer.setRenderTarget(target); const t = performance.now(); for (let i = 0; i < layers; i++) renderer.render(room, camera); renderer.readRenderTargetPixels(target, 0, 0, 1, 1, px); return (performance.now() - t) / layers; };
  for (const m of Object.values(ways)) { each(m); each(m); }
  for (let i = 0; i < rounds; i++) for (const [k, m] of Object.entries(ways)) (times[k] ||= []).push(each(m));
  const middle = (k) => { const t = times[k].sort((x, y) => x - y); return +t[t.length >> 1].toFixed(3); }; target.dispose();
  const info = gl.getExtension('WEBGL_debug_renderer_info'); return { gpu: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL), layers, rounds, ...Object.fromEntries(Object.keys(ways).map((k) => [k, middle(k)])), calls: renderer.info.render.calls };
}
const card = gl.getExtension('WEBGL_debug_renderer_info');
window.proof = { gpu: card && gl.getParameter(card.UNMASKED_RENDERER_WEBGL), show, numbers, furnace, dome, cost, light, renderer, lose: async () => { const e = gl.getExtension('WEBGL_lose_context'); await show('away'); const a = read(film); const back = new Promise((r) => canvas.addEventListener('webglcontextrestored', r, { once: true })); e.loseContext(); await new Promise((r) => setTimeout(r, 200)); e.restoreContext(); await back; await light.restore(); wetGround(); await show('away'); const b = read(film); let worst = 0, sum = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); worst = Math.max(worst, d); sum += b[i]; } return { worst, mean: sum / b.length }; }, grab: () => canvas.toDataURL('image/png') };
const VIEWS = [['Into the light', 'towards', 'fresh'], ['Same, by rays', 'towards', 'truth'], ['Split down the middle', 'towards', 'halves'], ['Away from the light', 'away', 'halves'], ['Before', 'towards', 'old'], ['Aircraft', 'chase', 'fresh'], ['Aircraft before', 'chase', 'old'], ['Bumped metal', 'bumps', 'fresh']], nav = document.querySelector('nav');
for (const [label, ...v] of VIEWS) { const b = document.createElement('button'); b.textContent = label; b.onclick = async () => { for (const o of nav.children) o.setAttribute('aria-pressed', o === b); say('Drawing'); await show(...v); say(''); }; nav.append(b); }
if (!query.has('test')) await nav.children[0].onclick(); else nav.hidden = true; say(''); window.proof.ready = true;
