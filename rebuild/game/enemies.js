// The traffic aircraft as they are seen: their packed models, their skins whole and burnt, their levels of detail, their
// turning blades and the parts that come off them. Where each one is, and what has happened to it, is the simulation's.
import * as THREE from '../../vendor/three.module.js';
import { material, shared } from '../picture/glsl.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp;
// What the simulation calls each, and its files.
export const FILES = { mig15: 'mig15', tu95: 'tu95', hind: 'mi24' };

// ---- a packed model --------------------------------------------------------------------------------
export function unpackModel(manifest, buffer) {
  const spread = (offset, count, stride, lo, hi) => { const q = new Uint16Array(buffer, offset, count * stride), out = new Float32Array(count * stride); for (let i = 0; i < out.length; i++) { const k = i % stride; out[i] = lo[k] + q[i] / 65535 * (hi[k] - lo[k]); } return out; };
  return Object.fromEntries(Object.entries(manifest.assets).map(([name, list]) => [name, list.map((p) => {
    const g = new THREE.BufferGeometry(), n = p.vertexCount, b = p.bounds;
    g.setAttribute('position', new THREE.BufferAttribute(spread(p.position, n, 3, b.slice(0, 3), b.slice(3)), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buffer, p.normal, n * 3), 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(p.uv != null ? spread(p.uv, n, 2, p.uvBounds.slice(0, 2), p.uvBounds.slice(2)) : new Float32Array(n * 2), 2));
    g.setAttribute('color', new THREE.BufferAttribute(p.color != null ? new Uint8Array(buffer, p.color, n * 3) : new Uint8Array(n * 3).fill(255), 3, true));
    g.setIndex(new THREE.BufferAttribute(p.indexBytes === 2 ? new Uint16Array(buffer, p.index, p.indexCount) : new Uint32Array(buffer, p.index, p.indexCount), 1));
    g.computeBoundingSphere(); return { geometry: g, material: p.material };
  })]));
}
export async function openModel(base, name) {
  const get = async (f) => { const r = await fetch(base + f); if (!r.ok) throw new Error(`${f} did not arrive (${r.status})`); return r; };
  const [manifest, buffer] = await Promise.all([get(`${name}.json`).then((r) => r.json()), get(`${name}.bin`).then((r) => r.arrayBuffer())]);
  return { manifest, parts: unpackModel(manifest, buffer) };
}

// ---- its surface -----------------------------------------------------------------------------------
// Lit as the player's aircraft is: by the whole sky, with more of the day from the two openings in the cloud, a little sent
// back up from below, and the light of whatever burns on it or beside it. BURNS mixes the whole skin with the burnt one.
const HULL_VERTEX = `attribute vec3 color;varying vec3 wp,lp,ln,shade;varying vec2 uvp;
void main(){vec4 w=modelMatrix*vec4(position,1.);wp=w.xyz;lp=position;ln=normal;shade=color;uvp=uv;gl_Position=projectionMatrix*viewMatrix*w;}`;
const HULL_FRAGMENT = `varying vec3 wp,lp,ln,shade;varying vec2 uvp;
uniform mat4 modelMatrix;uniform vec3 base,charred;uniform float metal,rough,opacity,burnt,lamps,embers;uniform vec4 blaze;uniform sampler2D paint,bent,worn,glow,paint2,worn2,glow2;
void main(){
 vec3 n=normalize(ln),V=normalize(wp-cameraPosition),c=base;float ao=1.,ro=rough,bare=metal;vec3 own=vec3(0.);
 mat3 turn=mat3(modelMatrix);
#ifdef BLADES
 // Blades too fast to be seen as blades: their picture says how much of each place they cover.
 vec4 swept=texture2D(paint,uvp);vec3 F=normalize(turn*n);if(dot(F,V)>0.)F=-F;float cover=swept.a*opacity;if(cover<.004)discard;
 gl_FragColor=vec4(sent(lin(swept.rgb)*fill(F),vec3(0.),wp).rgb*cover,cover);
#else
#ifdef PAINTED
 vec3 e1=dFdx(lp),e2=dFdy(lp),x1=cross(e2,n),x2=cross(n,e1);vec2 a=dFdx(uvp),b=dFdy(uvp);vec3 along=x1*a.x+x2*b.x,down=x1*a.y+x2*b.y;
 vec2 lean=texture2D(bent,uvp).rg*2.-1.;float reach=inversesqrt(max(1e-20,max(dot(along,along),dot(down,down))));
 vec3 skin=lin(texture2D(paint,uvp).rgb),wear=texture2D(worn,uvp).rgb;
 // It chars from the fires outwards, unevenly, and is all one black hull a moment later.
 if(burnt>0.){float k=max(step(1.,burnt),smoothstep(0.,1.,burnt*1.9-.45-.45*noise(lp.xz*.35+lp.y*.3)));skin=mix(skin,lin(texture2D(paint2,uvp).rgb),k);wear=mix(wear,texture2D(worn2,uvp).rgb,k);own+=lin(texture2D(glow2,uvp).rgb)*embers*k;}
 if(lamps>0.)own+=lin(texture2D(glow,uvp).rgb)*lamps;
 n=normalize((along*lean.x-down*lean.y)*reach+n*sqrt(max(.05,1.-dot(lean,lean))));ao=wear.r;ro=wear.g;bare=wear.b;c*=skin*shade;
#else
 // Paint that has stood in the weather: streaks down it, rust in some of them, and dirt all over.
 float streak=.5+.5*noise(vec2(lp.x+lp.z,lp.y*.16)*1.9),dirt=.5+.3*noise(lp.xz*.4+lp.y*.6)+.2*noise(lp.xz*2.1-lp.y*1.7);c*=.36+.38*dirt+.16*streak;c=mix(c,vec3(.085,.04,.02),smoothstep(.62,.95,streak)*.55*step(.3,abs(ln.x)+abs(ln.z)));
 c=mix(c,charred,burnt);ao=shade.r;
 if(embers>0.)own+=vec3(1.,.20,.025)*embers*.06*smoothstep(.25,.8,noise(lp.xz*4.3+lp.y*5.1)+.3*noise(lp.xz*13.))*(1.-smoothstep(.3,1.7,lp.y));
#endif
 vec3 N=normalize(turn*n),G=normalize(turn*ln),R=reflect(V,N);float open_=ao*ao,facing=sat(-dot(V,N));
#ifdef GLASS
 float o_=mix(opacity,.72,burnt);DayLight pane=dayLight(c,N,G,-V,mix(ro,.7,burnt),0.,1.);float cover=mix(o_,1.,pow(1.-facing,4.)*.8);
 gl_FragColor=vec4(sent(pane.diffuse*o_+pane.specular,vec3(0.),wp).rgb,cover);
#else
 DayLight day=dayLight(min(c,vec3(.95)),N,G,-V,ro,bare,mix(.16,1.,open_));
 const vec3 EAST=vec3(.386,.309,-.869),WEST=vec3(-.904,.309,.294);float e=sat(dot(N,EAST)*.8+.2),w=sat(dot(N,WEST)*.8+.2);
 vec3 falls=fill(N)*.85+.60*(skyAt(normalize(vec3(EAST.x,.045,EAST.z)),6.2)*e*e*1.05+skyAt(normalize(vec3(WEST.x,.045,WEST.z)),6.2)*w*w*.70)+fill(vec3(0.,1.,0.))*.26*sat(.25-N.y);
 falls*=mix(.16,1.,open_)*(1.+.75*sat(.35+.75*N.y));
 vec3 o=min(c,vec3(.95))*falls*(1.-bare*.75)+day.specular*(1.+.5*bare);
 // Matt paint has a broad sheen, widest where it looks towards an opening.
 vec3 wide=skyAt(normalize(vec3(R.x,abs(R.y)*.55+.03,R.z)),5.6);o+=wide*(.03+.36*pow(1.-facing,2.4))*(1.25-.75*ro)*smoothstep(-.5,.2,N.y+.3)*.65*ro*mix(.25,1.,open_)*(1.-bare);
 if(blaze.w>.01){vec3 to=blaze.xyz-wp;float r2=dot(to,to);own+=(min(c,vec3(.8))+.02)*vec3(1.,.42,.13)*blaze.w*(.25+.75*sat(dot(N,to)*inversesqrt(r2+.01)))/(1.+r2*.3);}
 gl_FragColor=sent(o,own,wp);
#endif
#endif
}`;
const CLEAR = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };

// `state` holds the uniforms that change, shared by every material of one body: burnt, embers and the fire beside it.
export const bodyState = () => ({ burnt: { value: 0 }, embers: { value: 0 }, blaze: { value: new THREE.Vector4() } });
export function hull({ colour = [1, 1, 1], charred = [.012, .011, .01], metal = 0, rough = .8, opacity = 1, blades = false, lamps = 0, maps = null, state = bodyState() }) {
  const glass = opacity < 1 && !blades, blank = { value: null };
  return material({
    defines: { ...(maps && !blades ? { PAINTED: 1 } : {}), ...(glass ? { GLASS: 1 } : {}), ...(blades ? { BLADES: 1 } : {}) }, side: blades ? THREE.DoubleSide : THREE.FrontSide, ...(glass || blades ? CLEAR : {}), vertexShader: HULL_VERTEX, fragmentShader: HULL_FRAGMENT,
    uniforms: { ...state, base: { value: V3(...colour) }, charred: { value: V3(...charred) }, metal: { value: metal }, rough: { value: rough }, opacity: { value: opacity }, lamps: { value: lamps },
      ...Object.fromEntries(['paint', 'bent', 'worn', 'glow', 'paint2', 'worn2', 'glow2'].map((n) => [n, maps?.[n] ? { value: maps[n] } : blank])) },
  });
}

// ---- one aircraft ----------------------------------------------------------------------------------
const LEVELS = ['near', 'middle', 'far'];
// Which of a model's parts another flies with: a wing takes its propellers along.
export const stem = (name) => name.replace(/^(mid|far)_/, '');

// Paint, then how open, rough and metallic, on the whole of each.
const TONES = { mig15: ['172,172,172', '226,50,162'], tu95: ['158,159,160', '217,55,136'], mi24: ['111,112,96', '192,65,27'] };

export async function loadEnemies(renderer, { phone = false, textures = [], later = null, base = new URL('../../assets/enemies/', import.meta.url).href, small = new URL('./data/', import.meta.url).href } = {}) {
  const half = phone ? '_half' : '';
  // Sheets with no half of their own are halved as they are opened: light and soot are soft, and it is a quarter of the memory.
  const open = async (name, soft) => {
    const r = await fetch(`${base}${name}.webp`); if (!r.ok) throw Object.assign(new Error(`${name}.webp did not arrive (${r.status})`), { status: r.status, file: name });
    const file = await r.blob(), plain = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }, image = await createImageBitmap(file, plain); if (!phone || !soft) return image;
    try { return await createImageBitmap(image, { ...plain, resizeWidth: image.width / 2, resizeHeight: image.height / 2, resizeQuality: 'medium' }); } finally { image.close?.(); }
  };
  // `tone` is the sheet's usual colour, worn until it comes: the nearest of these aircraft is minutes off when the game is entered.
  const sheet = async (name, { two = false, soft = false, pack = false, tone = null } = {}) => {
    const t = new THREE.Texture(); t.flipY = false; if (two) t.format = THREE.RGFormat; t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
    if (later && tone) return later(t, tone, () => open(name, soft), { pack, name, part: two ? 2 : 4 });
    const image = t.image = await open(name, soft); t.needsUpdate = true; renderer.initTexture(t);
    textures.push([name, image.width * image.height * (two ? 2 : 4) * 4 / 3]); return t;
  };
  return Object.fromEntries(await Promise.all(Object.entries(FILES).map(async ([asset, file]) => {
    const { manifest, parts } = await openModel(phone ? small : base, phone ? `${file}_phone` : file), names = new Set(Object.values(manifest.materials).map((m) => m.map).filter(Boolean)), own = `${file}_colour`;
    const [paint, bent, worn, glow, paint2, worn2, glow2, ...blades] = await Promise.all([
      sheet(own + half, { pack: true, tone: TONES[file][0] }), sheet(`${file}_normal${half}`, { two: true, tone: '128,128,255' }), sheet(`${file}_orm_wet${half}`, { pack: true, tone: TONES[file][1] }), sheet(`${file}_glow`, { soft: true, tone: '0,0,0' }), sheet(`${file}_scorched`, { soft: true, pack: true, tone: '57,55,53' }), sheet(`${file}_scorched_orm`, { soft: true, pack: true, tone: '212,220,7' }), sheet(`${file}_scorched_glow`, { soft: true, tone: '0,0,0' }),
      ...[...names].filter((n) => n !== own).map((n) => sheet(n).then((t) => [n, t])),
    ]);
    return [asset, { manifest, parts, maps: { paint, bent, worn, glow, paint2, worn2, glow2 }, blades: Object.fromEntries(blades) }];
  })));
}

export class Enemy {
  constructor(scene, model, { finish = null } = {}) {
    const { manifest, parts, maps, blades } = model; this.manifest = manifest; this.state = bodyState(); this.root = new THREE.Group(); this.root.visible = false; scene.add(this.root); this.levels = {}; this.angle = 0; this.speed = 1; this.shown = null; this.axis = V3(); this.hub = V3();
    const made = {}, pick = (name) => {
      if (made[name]) return made[name]; const m = manifest.materials[name], swept = blades[m.map];
      return made[name] = hull({ state: this.state, colour: m.colour, metal: m.metallic || 0, rough: m.roughness ?? 1, opacity: m.opacity ?? 1, blades: !!swept, maps: swept ? { paint: swept } : m.map ? maps : null, lamps: m.emissiveMap ? m.emissiveIntensity ?? 1 : 0 });
    };
    this.materials = made; this.lamps = () => Object.entries(manifest.materials).filter(([n, m]) => m.emissiveMap && made[n]).map(([n]) => made[n].uniforms.lamps);
    const { carried = {} } = manifest.attachments;
    this.carried = carried; this.build = (name) => { const g = new THREE.Group(); g.name = name; for (const p of parts[name]) { const mesh = new THREE.Mesh(p.geometry, pick(p.material)); mesh.name = p.material; mesh.renderOrder = p.material.includes('glass') ? 2 : /blur|disc/.test(p.material) ? 3 : 1; g.add(mesh); } return g; };
    const { pivots } = manifest, place = (name) => V3(...(pivots[name]?.point || [0, 0, 0]));
    // Only solid parts are followed from frame to frame: a disc of blades would smear what is seen through it.
    const follow = (g) => finish?.add && g.traverse((o) => { if (o.isMesh && o.material.depthWrite) finish.add(o, { moves: true }); });
    for (const level of LEVELS) {
      if (!manifest.levels[level]) continue; const body = new THREE.Group(); body.name = level; body.visible = false; this.root.add(body); const pieces = {};
      for (const name of manifest.levels[level]) { const g = this.build(name), at = place(name); if (carried[name]) at.sub(place(carried[name])); g.position.copy(at); pieces[name] = g; }
      for (const [name, g] of Object.entries(pieces)) (pieces[carried[name]] || body).add(g);
      follow(body); this.levels[level] = { body, pieces };
    }
    // Parts let go of are drawn by copies made beforehand, one to each part that can come off, so that nothing is built at a kill.
    const best = this.levels.near ? 'near' : 'middle'; this.loose = {};
    for (const name of manifest.levels[best]) if (manifest.parts[name].away) { const g = this.levels[best].pieces[name].clone(true); g.position.set(0, 0, 0); g.traverse((o) => { if (manifest.parts[o.name]?.show === 'spin') o.visible = false; }); g.visible = false; scene.add(g); follow(g); this.loose[stem(name)] = g; }
    this.stems = Object.keys(this.loose);
  }

  // Marks in the simulation's own mesh for what can come off, at the joints, for `shed` to throw and `mend` to put back.
  mark(mesh) {
    this.marks = {}; const best = this.levels.near ? 'near' : 'middle';
    for (const name of this.manifest.levels[best]) if (this.loose[stem(name)]) { const o = new THREE.Object3D(); o.name = stem(name); o.userData.breakaway = true; o.position.fromArray(this.manifest.pivots[name].point); mesh.add(o); this.marks[o.name] = o; }
  }

  // A longer lens brings a thing nearer. A hurt one is never the furthest level, which does not come apart.
  choose(distance, hurt) {
    const far = this.manifest.attachments.viewing.far, slack = this.shown === 'far' ? .94 : 1, close = this.shown === 'near' ? .30 : .27;
    if (!hurt && distance > far * slack) return 'far'; return this.levels.near && distance < far * close ? 'near' : 'middle';
  }

  update(target, camera, dt, dead) {
    const { mesh } = target, zoom = shared.pixel.value * shared.resolution.value.y; this.root.visible = mesh.visible; if (!mesh.visible) return;
    this.root.position.copy(mesh.position); this.root.quaternion.copy(mesh.quaternion);
    const distance = camera.position.distanceTo(mesh.position) * zoom, level = this.choose(distance, dead); this.distance = distance;
    if (level !== this.shown) { this.shown = level; for (const [n, l] of Object.entries(this.levels)) l.body.visible = n === level; }
    // The blades run down once nothing drives them, and are seen as blades again when they are slow.
    this.speed = dead ? this.speed * Math.exp(-dt * .55) : 1; this.angle = (this.angle + dt * 6.3 * this.speed) % (Math.PI * 200);
    const swept = this.speed > .32, { parts, pivots } = this.manifest;
    for (const [name, g] of Object.entries(this.levels[level].pieces)) {
      const { show } = parts[name], mark = this.marks?.[/_disc$/.test(name) ? stem(name).replace(/(_tail)?_disc$/, '_rotor') : stem(name)], turning = show === 'spin' || show === 'still';
      g.visible = (!turning || (show === 'spin') === swept) && (!mark || mark.visible); if (!g.visible || !turning || !pivots[name]) continue;
      // The main rotor goes to the left seen from below. Which way a pair of propellers goes cannot be told from its blur.
      const turn = this.angle * (/tail/.test(name) ? 4.6 : /tu95/.test(name) ? 3 : -1), hub = pivots[name.replace(/_blade_.$/, '_rotor')]; g.quaternion.setFromAxisAngle(this.axis.fromArray(hub.axis).normalize(), turn);
      if (hub !== pivots[name]) g.position.fromArray(pivots[name].point).sub(this.hub.fromArray(hub.point)).applyQuaternion(g.quaternion).add(this.hub);
    }
    this.state.burnt.value = dead ? clamp(this.state.burnt.value + dt / .7, 0, 1) : 0;
    this.state.embers.value = dead ? 2.6 * Math.exp(-target.age * .10) : 0;
    for (const l of this.lampList ||= this.lamps()) l.value = dead ? 0 : (l.whole ??= l.value);
  }
  hide() { this.root.visible = false; for (const g of Object.values(this.loose)) g.visible = false; this.shown = null; for (const l of Object.values(this.levels)) l.body.visible = false; this.speed = 1; this.state.burnt.value = 0; }
}
