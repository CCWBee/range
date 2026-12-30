// What a fight leaves in the air: puffs of smoke, earth and water from the shared sheets, tongues of flame, and points and
// streaks of light. Each kind is one draw. They age on the simulation's time, so a pause holds them still.
import * as THREE from '../../vendor/three.module.js';
import { GLOWING, LAST, material, seeded } from '../picture/glsl.js';
import { COVER, inCloud } from '../picture/clouds.js';

const mix = (a, b, t) => a + (b - a) * t, V3 = () => new THREE.Vector3();
const quads = (most, names) => {
  const g = new THREE.InstancedBufferGeometry(), at = {}; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const name of names) { at[name] = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4); at[name].setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, at[name]); }
  g.instanceCount = 0; return [g, at];
};
const send = (mesh, at, n) => { mesh.geometry.instanceCount = n; mesh.visible = n > 0; if (n) for (const a of Object.values(at)) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; } };
const drawn = (scene, g, m, order) => { const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = order; mesh.visible = false; scene.add(mesh); return mesh; };

// ---- smoke -----------------------------------------------------------------------------------------
// A quad that faces the eye, or one laid along `lay` (metres from its middle to its end), which seen end on is a round one again.
const PUFF = `attribute vec4 spot,way,tint,kind,foot,lay;uniform vec3 side,over;varying vec2 q;varying vec3 wp,sx,sy;varying vec4 col,k,at;
void main(){
 q=position.xy;vec3 x,y;
 if(way.w>.5){vec3 e=normalize(cameraPosition-spot.xyz),l=lay.xyz-e*dot(lay.xyz,e);float m=length(l);y=m>1e-3?l/m:over;x=cross(y,e);wp=spot.xyz+x*q.x*spot.w+y*q.y*spot.w+lay.xyz*q.y;}
 else{float c=cos(way.x),s=sin(way.x);x=side*c+over*s;y=over*c-side*s;wp=spot.xyz+(x*q.x+y*q.y*way.z)*spot.w;}
 sx=x;sy=y;col=tint;k=kind;at=foot;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`;
const PUFFED = `varying vec2 q;varying vec3 wp,sx,sy;varying vec4 col,k,at;${COVER}
uniform highp sampler2D solid;uniform vec3 ahead;uniform sampler2D a,b;uniform float deep;
void main(){
 // The number of its picture comes through a little off a whole one, and by a different amount at each pixel.
 vec2 u=vec2(q.x*k.w,-q.y)*.5+.5;float cell=floor(k.x+.5);u=(vec2(mod(cell,4.),floor(cell/4.+.01))+clamp(u,.004,.996))/vec2(4.,3.);
 vec4 A=texture2D(a,u),B=texture2D(b,u);vec3 V=wp-cameraPosition;float d=length(V);
 float cover=1.-exp(-k.y*max(0.,A.a*A.a*deep-k.z*1.6)*1.4),room=texelFetch(solid,ivec2(gl_FragCoord.xy),0).r-dot(V,ahead);
 // Thin where it meets what is solid, where cloud hangs in front, and where the eye is about to go through it.
 cover*=smoothstep(0.,1.+.12*at.w,room+.3)*unclouded(d)*smoothstep(.5,3.5+.5*at.w,d);if(cover<.003)discard;
 vec3 up=fill(vec3(0.,1.,0.))*.78,R=normalize(sx)*k.w,L=-R;
 vec3 l=up*(1.25*A.b+.35*(A.r+A.g+B.g+B.b)*.5)+1.5*(skyAt(normalize(R+vec3(0.,.12,0.)),6.4)*A.g+skyAt(normalize(L+vec3(0.,.12,0.)),6.4)*A.r)+skyAt(normalize(ahead*vec3(1.,0.,1.)+vec3(0.,.12,0.)),6.4)*B.g*.9;
 // The fire it hangs over lights it from below and from the side that looks at it.
 vec3 e=wp-at.xyz;l+=vec3(1.,.34,.07)*kindled*(B.r+.35*B.b)/(1.+dot(e,e)*.03);
 float hot=col.a*pow(B.a,1.7);vec3 glow=mix(vec3(1.,.20,.025),vec3(1.,.58,.22),sat(hot*.16))*min(hot,9.);
 gl_FragColor=vec4((air(col.rgb*l*1.05,wp)+glow)*cover,cover);}`;

export async function loadSmoke(base) { const r = await fetch(`${base}smoke.json`); if (!r.ok) throw new Error(`smoke.json did not arrive (${r.status})`); return r.json(); }

export class Smoke {
  // `share` thins every count, for a phone.
  constructor(scene, info, { most = 420, share = 1 } = {}) {
    this.info = info; this.most = most; this.share = share; this.live = []; this.dice = seeded(11); this.turn = 0;
    [this.geometry, this.at] = quads(most, ['spot', 'way', 'tint', 'kind', 'foot', 'lay']);
    this.material = material({
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...inCloud, solid: { value: null }, ahead: { value: V3() }, side: { value: V3() }, over: { value: V3() }, a: { value: null }, b: { value: null }, deep: { value: info.deep } },
      // How strongly each is lit by a fire rides in the last number of `lay`.
      vertexShader: PUFF.replace('varying vec2 q;', 'varying vec2 q;varying float kindled;').replace('sx=x;', 'kindled=lay.w;sx=x;'), fragmentShader: `varying float kindled;${PUFFED}`,
    });
    this.mesh = drawn(scene, this.geometry, this.material, 12);
  }
  get ready() { return !!this.material.uniforms.a.value; }
  // The same two sheets the picture holds already.
  sheets(a, b) { this.material.uniforms.a.value = a; this.material.uniforms.b.value = b; }
  clear() { this.live.length = 0; send(this.mesh, this.at, 0); }

  // One puff of a recipe's part. `carry` is the speed of what it came off, which the air takes from it at `hold` a second.
  puff(p, at, { away = [0, 0], push = 1, wait = 0, scale = 1, carry = null, hold = 1.1, lay = null, foot = null, kindled = 0, fire = p.fire[0], thick = p.thick, wind = 1, floor = -Infinity } = {}) {
    // With no room left, the one nearest its end makes way: it is the faintest, and a burst just thrown keeps its dust.
    if (this.live.length >= this.most * 1.25) { let last = 0; for (let i = 1; i < this.live.length; i++) if (this.live[i].age / this.live[i].life > this.live[last].age / this.live[last].life) last = i; this.live.splice(last, 1); }
    const r = this.dice, kept = carry && wait ? Math.exp(-hold * wait) : 1, gone = carry ? (1 - kept) / hold : 0, c = carry ? [carry.x, carry.y, carry.z] : [0, 0, 0];
    this.live.push({
      p, age: -wait, life: mix(p.life[0], p.life[1], r()), scale, sized: mix(.8, 1.2, r()), hold, lay, foot, kindled, fire, thick, wind, floor,
      x: at.x + c[0] * gone + away[0] * p.at[0] * scale, y: at.y + c[1] * gone + p.at[1] * mix(.5, 1.3, r()) * scale, z: at.z + c[2] * gone + away[1] * p.at[0] * scale,
      cx: c[0] * kept, cy: c[1] * kept, cz: c[2] * kept, out: [away[0] * p.speed[0] * push * scale, away[1] * p.speed[0] * push * scale], up: p.speed[1] * push * Math.sqrt(scale) * (1 - .45 * Math.hypot(...away) * (p.fall > 0)),
      shape: p.shapes[Math.floor(r() * p.shapes.length)], spin: p.upright ? (r() - .5) * .5 : r() * Math.PI * 2, turn: p.upright ? 0 : (r() - .5) * .5, mirror: r() > .5 ? -1 : 1,
    });
    return this.live[this.live.length - 1];
  }

  // The parts of a blast, all thrown at once; each puff waits for its own moment. `of` picks parts by name.
  burst(name, at, { of = null, until = Infinity, thin = 1, ...more } = {}) {
    for (const p of this.info.blasts[name].parts) {
      if (p.every || p.ride || (of && !of.includes(p.name))) continue;
      const n = Math.max(1, Math.round(p.count * this.share * thin)), bigger = Math.min(1.35, (p.count / n) ** .33), from = this.dice() * 6.28;
      for (let i = 0; i < n; i++) {
        const wait = mix(p.when[0], p.when[1], n > 1 ? (i + this.dice() * .6) / (n - .4) : 0); if (wait > until) continue;
        const a = from + (i + this.dice() * .7) * 2.39996, far = Math.sqrt((i + .5) / n);
        this.puff(p, at, { ...more, scale: (more.scale || 1) * bigger, away: [Math.cos(a) * far, Math.sin(a) * far], push: mix(p.upright ? .3 : .55, 1.1, this.dice()), wait });
      }
    }
  }

  step(dt) { let n = 0; for (const s of this.live) { s.age += dt; if (s.age < s.life) this.live[n++] = s; } this.live.length = n; }

  // Where everything is now, far to near.
  place(camera) {
    const u = this.material.uniforms, side = u.side.value, over = u.over.value, ahead = u.ahead.value, eye = camera.position, seen = this.seen ||= []; camera.matrixWorld.extractBasis(side, over, ahead); ahead.negate(); let n = 0;
    for (const s of this.live) {
      if (s.age < 0) continue; const { p, age } = s, f = age / s.life, slowed = (1 - Math.exp(-p.drag * age)) / p.drag, held = (1 - Math.exp(-s.hold * age)) / s.hold, settle = p.lift - 9.81 * p.fall / p.drag, blown = age * Math.min(1, age) * s.wind;
      s.size = mix(p.size[0], p.size[1], 1 - Math.exp(-age / p.size[2])) * s.sized * s.scale; s.f = f;
      s.px = s.x + s.cx * held + s.out[0] * slowed + 1.6 * blown; s.py = Math.max(s.floor + s.size * .35, s.y + s.cy * held + (s.up - settle) * slowed + settle * age); s.pz = s.z + s.cz * held + s.out[1] * slowed - 4.2 * blown;
      const x = s.px - eye.x, y = s.py - eye.y, z = s.pz - eye.z, reach = s.lay ? Math.hypot(...s.lay) : 0; s.far = x * ahead.x + y * ahead.y + z * ahead.z;
      if (s.far + s.size + reach < .5 || (!s.lay && x * x + y * y + z * z < s.size * s.size * .06)) continue; seen[n++] = s;
    }
    seen.length = n; seen.sort((a, b) => b.far - a.far); if (n > this.most) seen.splice(0, n - this.most); n = seen.length;
    const { spot, way, tint, kind, foot, lay } = this.at;
    for (let i = 0; i < n; i++) {
      const s = seen[i], { p, age, f } = s, k = i * 4, soft = s.lay ? 1 : Math.min(1, age / .04), stretch = p.stretch && !s.lay ? mix(p.stretch[0], p.stretch[1], Math.min(1, f * 2)) : 1, l = s.lay, o = s.foot;
      spot.array[k] = s.px; spot.array[k + 1] = s.py; spot.array[k + 2] = s.pz; spot.array[k + 3] = s.size;
      way.array[k] = s.spin + s.turn * age; way.array[k + 1] = 1; way.array[k + 2] = stretch; way.array[k + 3] = l ? 1 : 0;
      tint.array[k] = p.dark[0]; tint.array[k + 1] = p.dark[1]; tint.array[k + 2] = p.dark[2]; tint.array[k + 3] = s.fire * Math.pow(.5, age / p.fire[1]) * soft;
      kind.array[k] = s.shape; kind.array[k + 1] = s.thick * soft * (1 - f * f * .75); kind.array[k + 2] = p.wear * Math.pow(f, 1.3); kind.array[k + 3] = s.mirror;
      foot.array[k] = o ? o.x : 0; foot.array[k + 1] = o ? o.y : -9999; foot.array[k + 2] = o ? o.z : 0; foot.array[k + 3] = s.size;
      lay.array[k] = l ? l[0] : 0; lay.array[k + 1] = l ? l[1] : 0; lay.array[k + 2] = l ? l[2] : 0; lay.array[k + 3] = s.kindled * Math.exp(-age / 2.4);
    }
    send(this.mesh, this.at, n);
  }
  behind(solid) { this.material.uniforms.solid.value = solid; }
}

// ---- flame -----------------------------------------------------------------------------------------
// A tongue from its foot along `way`, torn by noise that runs up it. It is narrow at the top and open at the edges, so
// several beside each other make one fire and not a row of balls.
const TONGUE = `attribute vec4 spot,way,mood;varying vec2 q;varying vec3 wp;varying vec4 m;varying float end_,long_;
void main(){
 float v=position.y*.5+.5,l=length(way.xyz);vec3 a=way.xyz/max(l,1e-4),e=normalize(cameraPosition-spot.xyz),x=cross(a,e);float s=length(x);x=s>.02?x/s:vec3(1.,0.,0.);
 vec3 y=cross(e,x);end_=1.-s;long_=l/max(spot.w,.01);q=vec2(position.x,v);m=mood;
 wp=spot.xyz+way.xyz*v+x*position.x*spot.w+y*position.y*spot.w*end_*end_;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`;
const LICK = `varying vec2 q;varying vec3 wp;varying vec4 m;varying float end_,long_;${COVER}
uniform highp sampler2D solid;uniform vec3 ahead;uniform float when;
void main(){
 vec3 V=wp-cameraPosition;float d=length(V),v=q.y,room=texelFetch(solid,ivec2(gl_FragCoord.xy),0).r-dot(V,ahead),t=when*m.y;
 vec2 p=vec2(q.x*.95+m.x,v*max(1.2,long_*.85)-t);
 float n=fbm(p*1.35,OCTAVES),curl=noise(vec2(m.x*3.1,v*1.7-t*.8)+q.x*.3);
 // Seen from the side: wide low down, drawn to a point, swinging more the higher it is.
 float x=q.x+curl*.42*v+n*.30*(.25+v),wide=.62*pow(max(0.,1.-v),.62)*(.45+.55*smoothstep(0.,.16,v));
 float edge=(wide-abs(x))/max(.12,wide),body=smoothstep(0.,.75,edge+n*.75*(.2+v))*smoothstep(0.,.2,v+n*.06);
 // Seen along itself it is a round, ragged glow.
 float r=length(vec2(q.x,q.y*2.-1.));body=mix(body,1.-smoothstep(.1,1.,r+n*.6),smoothstep(.55,.9,end_));
 // Oil burning in the open: holes torn right through it, more of them the higher it is, and a duller, redder light.
 float oily=sat(-m.w),rag=noise(vec2(q.x*2.3+m.x*5.,v*long_*1.9-t*1.7))+.5*noise(vec2(q.x*5.1-m.x,v*long_*4.1-t*2.6));body*=mix(1.,smoothstep(-.42+.75*v,.30+.75*v,rag+.12),oily);
 float heat=body*(1.-.62*v)*(.80+.55*n)*m.z;
 if(heat<.012)discard;
 vec3 c=mix(vec3(1.05,.12,.012),vec3(1.25,.34,.045),smoothstep(.10,.50,heat));c=mix(c,vec3(1.35,.66,.20),smoothstep(.55,1.05,heat));c=mix(c,vec3(1.2,1.05,.85),sat(m.w));c=mix(c,mix(vec3(.62,.075,.008),vec3(1.15,.36,.06),smoothstep(.15,.85,heat)),oily);
 float k=smoothstep(.01,.30,heat)*smoothstep(-.4,.6,room)*unclouded(d)*smoothstep(.4,2.5,d);
 gl_FragColor=vec4(c*mix(.7+2.7*heat,.35+1.25*heat,oily)*k,k*mix(.55,.72,oily));}`;

export class Flames {
  constructor(scene, { most = 96, octaves = 3 } = {}) {
    this.most = most; [this.geometry, this.at] = quads(most, ['spot', 'way', 'mood']); this.n = 0; this.list = [];
    this.material = material({
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, ...GLOWING, blendDst: THREE.OneMinusSrcAlphaFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, defines: { OCTAVES: octaves },
      uniforms: { ...inCloud, solid: { value: null }, ahead: { value: V3() }, when: { value: 0 } }, vertexShader: TONGUE, fragmentShader: LICK,
    });
    this.mesh = drawn(scene, this.geometry, this.material, 13);
  }
  begin(now) { this.n = 0; this.material.uniforms.when.value = now; }
  // `strength` from nought to one and a little over; `white` for burning metal and rocket fuel; `quick` is how fast it runs up.
  add(x, y, z, wide, wx, wy, wz, { seed = 0, strength = 1, white = 0, quick = 1.6 } = {}) {
    if (this.n >= this.most || strength < .03) return; const k = this.n++ * 4, { spot, way, mood } = this.at;
    spot.array.set([x, y, z, wide], k); way.array.set([wx, wy, wz, 0], k); mood.array.set([seed, quick, strength, white], k);
  }
  end(camera) { camera.getWorldDirection(this.material.uniforms.ahead.value); send(this.mesh, this.at, this.n); }
  behind(solid) { this.material.uniforms.solid.value = solid; }
}

// ---- points of light -------------------------------------------------------------------------------
// Tracers, sparks, lamps and flashes. A streak runs from where the thing is back along `tail`; with no tail it is a round glow.
// None is drawn finer than a pixel or so: one that would be is widened and dimmed instead.
const GLINT = `attribute vec4 spot,tail,tint;varying vec2 q;varying vec4 c;varying float l;uniform float pixelWide;
void main(){
 float L=length(tail.xyz);vec3 e=cameraPosition-spot.xyz;float d=length(e),r=max(spot.w,d*pixel*tail.w*max(1.,resolution.y/1080.));l=L>.01?1.:0.;
 c=vec4(tint.rgb*pow(spot.w/r,.75)*exp(-d/14000.),tint.a);q=position.xy;
 // A glow is drawn a little nearer than it is, so that the ground under it does not cut it off along a line.
 vec3 o;if(l>.5){vec3 a=tail.xyz/L,x=cross(a,e/d);float s=length(x);x=s>1e-3?x/s:vec3(1.,0.,0.);vec3 y=cross(e/d,x);float v=position.y*.5+.5;o=spot.xyz+tail.xyz*v+x*position.x*r-y*r*position.y*(1.-s)*1.5;}
 else{vec3 x=normalize(cross(vec3(0.,1.,0.),e/d+vec3(1e-4,0.,0.))),y=cross(e/d,x);o=spot.xyz+e/d*min(r,d*.4)+(x*position.x+y*position.y)*r;}
 gl_Position=projectionMatrix*viewMatrix*vec4(o,1.);}`;
const GLINTED = `varying vec2 q;varying vec4 c;varying float l;
void main(){float g;if(l>.5){float v=q.y*.5+.5;g=exp(-q.x*q.x*5.)*smoothstep(0.,.05,v)*pow(1.-v,.8);}else{float r=length(q);g=(exp(-r*r*9.)+.16*exp(-r*r*2.8)*c.a)*(1.-smoothstep(.8,1.,r));}
 vec3 o=c.rgb*g;o+=vec3(1.,.9,.75)*max(0.,max(o.r,o.g)-1.)*.6;gl_FragColor=glowing(shine(o));}`;

export class Glints {
  constructor(scene, { most = 400 } = {}) {
    this.most = most; [this.geometry, this.at] = quads(most, ['spot', 'tail', 'tint']); this.n = 0;
    this.material = material({ transparent: true, depthWrite: false, side: THREE.DoubleSide, ...LAST, vertexShader: GLINT.replace('uniform float pixelWide;', 'uniform float pixel;uniform vec2 resolution;'), fragmentShader: GLINTED });
    this.mesh = drawn(scene, this.geometry, this.material, 14);
  }
  begin() { this.n = 0; }
  // `least` is its narrowest half width in pixels; `halo` how much of a soft ring a round one has.
  add(x, y, z, wide, r, g, b, { tail = null, least = .9, halo = 1 } = {}) {
    if (this.n >= this.most) return; const k = this.n++ * 4, { spot, tail: back, tint } = this.at;
    spot.array.set([x, y, z, wide], k); back.array.set(tail ? [tail[0], tail[1], tail[2], least] : [0, 0, 0, least], k); tint.array.set([r, g, b, halo], k);
  }
  end() { send(this.mesh, this.at, this.n); }
}
