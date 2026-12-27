// Smoke, thrown earth and water: puffs from the shared sheets, each lit from six sides, drawn far to near in one go.
import * as THREE from '../../vendor/three.module.js';
import { material } from './glsl.js';
import { COVER, inCloud } from './clouds.js';
import { puffsAt, lastsOf } from '../shared/ground/smoke.mjs';

const MOST = 260;
export async function loadBlasts(scene, field, { half = false, share = 1, later = async (t, tone, open) => { t.image = await open(); t.needsUpdate = true; return t; } } = {}) {
  const sheet = (n) => {
    const t = new THREE.Texture(); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter;
    // Nothing burns in the first moments. Until the sheets are here a puff is as thick as nothing.
    return later(t, '0,0,0,0', async () => { const r = await fetch(`${field}smoke/${n}${half ? '.half' : ''}.webp`); if (!r.ok) throw new Error(`${n}.webp: status ${r.status}`); return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); });
  };
  const [info, a, b] = await Promise.all([fetch(field + 'smoke.json').then((r) => r.json()), sheet('a'), sheet('b')]);
  const g = new THREE.InstancedBufferGeometry(), made = {};
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [name, n] of [['spot', 4], ['way', 4], ['tint', 4], ['kind', 4], ['foot', 4]]) { made[name] = new THREE.InstancedBufferAttribute(new Float32Array(MOST * n), n); made[name].setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, made[name]); }
  g.instanceCount = 0;
  const m = material({
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { ...inCloud, solid: { value: null }, ahead: { value: new THREE.Vector3() }, side: { value: new THREE.Vector3() }, over: { value: new THREE.Vector3() }, a: { value: a }, b: { value: b }, deep: { value: info.deep } },
    vertexShader: `attribute vec4 spot,way,tint,kind,foot;uniform vec3 side,over;varying vec2 q;varying vec3 wp,sx,sy;varying vec4 col,k,at;
void main(){q=position.xy;float c=cos(way.x),s=sin(way.x);vec3 x=side*c+over*s,y=over*c-side*s;sx=x*way.y;sy=y;
 wp=spot.xyz+(x*q.x+y*q.y*way.z)*spot.w;col=tint;k=kind;at=foot;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader: `varying vec2 q;varying vec3 wp,sx,sy;varying vec4 col,k,at;${COVER}
uniform highp sampler2D solid;uniform vec3 ahead;uniform sampler2D a,b;uniform float deep;
void main(){
 vec2 u=vec2(q.x*sign(dot(sx,sx)>0.?k.w:1.),-q.y)*.5+.5;float cell=floor(k.x+.5);u=(vec2(mod(cell,4.),floor(cell/4.+.01))+clamp(u,.004,.996))/vec2(4.,3.);
 vec4 A=texture2D(a,u),B=texture2D(b,u);vec3 V=wp-cameraPosition;float d=length(V);
 float cover=1.-exp(-k.y*max(0.,A.a*A.a*deep-k.z*1.6)*1.4),room=texelFetch(solid,ivec2(gl_FragCoord.xy),0).r-dot(V,ahead);
 cover*=smoothstep(0.,1.6+.10*at.w,room+.5)*unclouded(d);if(cover<.003)discard;
 // Six stored lights: the sky from above, the horizon on either hand, and the fire at the foot from below.
 vec3 up=fill(vec3(0.,1.,0.))*.78,R=normalize(sx),L=-R;
 vec3 l=up*(1.25*A.b+.35*(A.r+A.g+B.g+B.b)*.5)+1.5*(skyAt(normalize(R+vec3(0.,.12,0.)),6.4)*A.g+skyAt(normalize(L+vec3(0.,.12,0.)),6.4)*A.r)+skyAt(normalize(ahead*vec3(1.,0.,1.)+vec3(0.,.12,0.)),6.4)*B.g*.9;
 l+=vec3(1.,.34,.07)*at.z*(B.r+.35*B.b)/(1.+dot(wp-vec3(at.x,wp.y,at.y),wp-vec3(at.x,wp.y,at.y))*.004);
 float hot=col.a*pow(B.a,1.7);vec3 glow=mix(vec3(1.,.20,.025),vec3(1.,.58,.22),sat(hot*.16))*min(hot,9.);
 gl_FragColor=vec4((air(col.rgb*l*1.05,wp)+glow)*cover,cover);}`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 12; mesh.visible = false; scene.add(mesh);
  const live = [], right = new THREE.Vector3(), up = new THREE.Vector3(), ahead = new THREE.Vector3();
  return {
    mesh, bytes: (half ? 768 * 576 : 1536 * 1152) * 4 * 2 * 4 / 3,
    // `now` is the page's clock when it starts; `ago` lets a staged view begin part of the way through.
    start(name, at, now, ago = 0) { live.push({ name, at: [at.x, at.y, at.z], from: now - ago, seed: live.length * 7 + 3 + Math.round(Math.abs(at.x)) }); if (live.length > 5) live.shift(); },
    clear() { live.length = 0; },
    get going() { return live.length; },
    update(camera, now) {
      camera.matrixWorld.extractBasis(right, up, ahead); ahead.negate(); const all = [];
      for (let i = live.length - 1; i >= 0; i--) {
        const e = live[i], t = now - e.from; if (t > lastsOf(info, e.name)) { live.splice(i, 1); continue; }
        const burning = e.name === 'fuel' ? 7 * Math.exp(-t / 2.6) : 5 * Math.exp(-t / .06);
        for (const p of puffsAt(info, e.name, t, { seed: e.seed, share, wind: [1.6, -4.2] })) all.push([p, p.x + e.at[0], p.y + e.at[1], p.z + e.at[2], e.at, burning]);
      }
      for (const p of all) p.far = (p[1] - camera.position.x) * ahead.x + (p[2] - camera.position.y) * ahead.y + (p[3] - camera.position.z) * ahead.z;
      const seen = all.filter((p) => p.far > .5).sort((p, r) => r.far - p.far).slice(-MOST); seen.forEach(([p, x, y, z, at, burning], i) => {
        made.spot.array.set([x, y, z, p.size], i * 4); made.way.array.set([p.spin, 1, p.stretch, 0], i * 4); made.tint.array.set([...p.dark, p.fire], i * 4);
        made.kind.array.set([p.shape, p.thick, p.wear, p.mirror ? -1 : 1], i * 4); made.foot.array.set([at[0], at[2], burning, p.size], i * 4);
      });
      g.instanceCount = seen.length; mesh.visible = seen.length > 0; if (!seen.length) return;
      for (const t of Object.values(made)) { t.clearUpdateRanges(); t.addUpdateRange(0, seen.length * 4); t.needsUpdate = true; }
      m.uniforms.side.value.copy(right); m.uniforms.over.value.copy(up); m.uniforms.ahead.value.copy(ahead);
    },
    behind(solid) { m.uniforms.solid.value = solid; },
  };
}
