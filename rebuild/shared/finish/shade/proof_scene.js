// What the shade is proved on: tyres, boxes, thin posts, grass cards and the aircraft on a plane, in linear light with
// the share of sky light in alpha, and the places it is looked at from.
import * as THREE from '../../../../vendor/three.module.js';
import { loadKit, Jet } from '../../../picture/models.js';
import { Flight } from '../../../../physics.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rad = THREE.MathUtils.degToRad;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 16 / 9, 1.2, 95000), OPEN = V3(.5, .25, -.86).normalize(), LAMP = V3(46.2, 2.6, -3); // the way to the opening, and a lamp

const SKY = `uniform vec3 opening,lamp;
vec3 dome(vec3 d){float a=clamp(dot(normalize(d.xz+1e-5),normalize(opening.xz)),-1.,1.),low=exp(-abs(d.y-.05)*16.)*smoothstep(.35,.95,a);
 return mix(vec3(.10,.115,.14),vec3(.045,.055,.075),smoothstep(0.,.7,d.y))*(1.+.35*a)+low*vec3(1.25,.72,.30);}`;
const shared = { opening: { value: OPEN }, lamp: { value: LAMP } };
const paint = (colour, { rough = .8, slabs = 0, glow = 0, blades = 0, side = THREE.FrontSide } = {}) => new THREE.ShaderMaterial({
  side, defines: { SLABS: slabs, BLADES: blades }, uniforms: { ...shared, base: { value: V3(...colour) }, rough: { value: rough }, glow: { value: glow } },
  vertexShader: `varying vec3 wp,wn;varying vec2 at;void main(){vec4 w=vec4(position,1.);vec3 n=normal;
#ifdef USE_INSTANCING
 w=instanceMatrix*w;n=mat3(instanceMatrix)*n;
#endif
 w=modelMatrix*w;wp=w.xyz;wn=mat3(modelMatrix)*n;at=uv;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader: `${SKY}varying vec3 wp,wn;varying vec2 at;uniform vec3 base;uniform float rough,glow;
void main(){vec3 N=normalize(wn),V=normalize(wp-cameraPosition),c=base;if(dot(N,V)>0.)N=-N;
#if BLADES
 float b=fract(at.x*7.),lean=(floor(at.x*7.)-3.)*.03;if(abs(b-.5-lean*at.y)>.34*(1.-at.y)+.02||at.y>.6+.4*fract(sin(floor(at.x*7.)*91.7)*43.))discard;c*=.55+.6*at.y;N=vec3(0.,1.,0.);
#endif
#if SLABS
 vec2 q=wp.xz/vec2(6.,7.5),e=abs(fract(q)-.5)*vec2(6.,7.5),w=fwidth(wp.xz)+.02;c*=1.-.35*max(smoothstep(w.x*1.5,0.,3.-e.x),smoothstep(w.y*1.5,0.,3.75-e.y))*smoothstep(1.2,.1,max(w.x,w.y));c*=.9+.2*fract(sin(dot(floor(q),vec2(12.9,78.2)))*4375.5);
#endif
 vec3 sky=c*(mix(vec3(.035,.04,.045),vec3(.11,.125,.155),.5+.5*N.y)*1.6+vec3(.42,.25,.12)*max(0.,dot(N,opening)*.7+.12));
 vec3 R=reflect(V,N);R.y=abs(R.y);float F=(.04+.96*pow(1.-max(0.,-dot(N,V)),5.))*(1.-rough);sky+=dome(R)*F;
 vec3 l=lamp-wp;float d=dot(l,l);vec3 own=c*vec3(3.2,1.7,.7)*max(0.,dot(N,normalize(l)))/(1.+d)*3.+base*glow;
 float T=exp(-distance(wp,cameraPosition)/2600.);vec3 air=dome(normalize(vec3(V.x,.12,V.z)))*(1.-T),sum=(sky+own)*T+air;
 vec3 k=vec3(.25,.6,.15);gl_FragColor=vec4(sum,dot(sky*T,k)/max(dot(sum,k),1e-5));}`,
});
const add = (geometry, material, x, y, z, turn = 0) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.rotation.y = turn; scene.add(m); return m; };
const box = (a, b, c) => new THREE.BoxGeometry(a, b, c), concrete = [.30, .30, .29];

const plane = new THREE.PlaneGeometry(9000, 9000); plane.rotateX(-Math.PI / 2); add(plane, paint(concrete, { slabs: 1, rough: .82 }), 0, 0, 0);
// The still: boxes, tyres and a lamp round x = 42.
const grey = paint([.34, .35, .34]), dark = paint([.03, .03, .032]), olive = paint([.16, .17, .10]);
add(box(1.6, 1.2, 1.6), olive, 40, .6, 0, .3); add(box(.7, .5, .9), grey, 41.9, .25, 1.2, -.4); add(box(.5, .5, .5), olive, 40.3, 1.45, .1, .7); add(box(3, .16, 1.2), grey, 44.2, .08, .2, .1);
const tyre = new THREE.TorusGeometry(.25, .11, 20, 40), hub = new THREE.CylinderGeometry(.2, .2, .12, 24); hub.rotateX(Math.PI / 2);
for (const [x, z, a] of [[42.2, -1.3, .2], [43.4, -1.7, .9], [44, 2.1, 1.4]]) { add(tyre, dark, x, .355, z, a); add(hub, grey, x, .355, z, a); add(box(.07, 1.1, .07), grey, x, .9, z, a); }
add(new THREE.SphereGeometry(.12, 16, 12), paint([1, .6, .3], { glow: 9 }), LAMP.x, LAMP.y, LAMP.z); add(new THREE.CylinderGeometry(.035, .05, 2.5, 10), grey, LAMP.x, 1.25, LAMP.z);
// A row of posts from 1 cm to 12 cm, with rails, and a wall well behind them.
for (let i = 0; i < 14; i++) { const r = .005 + i * .0042; add(new THREE.CylinderGeometry(r, r, 1.5, 10), grey, 60 + i * .8, .75, 0); }
add(box(10.4, .04, .04), grey, 65.2, 1.35, 0); add(box(24, 6, .5), grey, 66, 3, -26);
// Grass: cards in a bank.
{ const card = new THREE.PlaneGeometry(.5, .42); card.translate(0, .21, 0); const n = 2600, g = new THREE.InstancedMesh(card, paint([.12, .125, .05], { blades: 1, side: THREE.DoubleSide }), n), m = new THREE.Matrix4(), q = new THREE.Quaternion(); let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) { const k = .6 + r() * .8; m.compose(V3(84 + r() * 14, 0, -7 + r() * 9), q.setFromAxisAngle(V3(0, 1, 0), r() * 6.28), V3(k, k, k)); g.setMatrixAt(i, m); } g.frustumCulled = false; scene.add(g); }
// Far away: sheds past the reach of everything here.
for (let i = 0; i < 9; i++) add(box(40, 9 + i % 3 * 3, 24), grey, -260 + i * 70, 5, -420 - i % 2 * 180);
const sky = new THREE.Mesh(new THREE.SphereGeometry(80000, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: shared, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);}', fragmentShader: `${SKY}varying vec3 d;void main(){gl_FragColor=vec4(dome(normalize(d)),0.);}` }));
sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky);

const data = new URL('../../../picture/data/', import.meta.url).href, [kit, made] = await Promise.all([loadKit(data), loadKit(data, 'made')]);
const flight = new Flight(), jet = new Jet(scene, kit, made, null); flight.reset(); flight.gearPosition = 1; flight.reheat = 0; flight.position.set(0, 0, 0); jet.loose.visible = false; jet.update(flight);
{ const skin = paint([.42, .44, .46], { rough: .6 }), black = paint([.02, .02, .022]); jet.root.traverse((o) => { if (o.isMesh && o.material.depthWrite) o.material = /rubber|throat|black/.test(o.name) ? black : skin; }); }

// ---- views -----------------------------------------------------------------------------------------
const stands = { wheels: 2 }, heading = rad(30); // the way to the opening
const round = (x, y, z, distance, turn, above, fov = 50, tilt = null) => { const a = heading + rad(turn), e = rad(above); camera.position.set(x - Math.sin(a) * Math.cos(e) * distance, y + Math.sin(e) * distance, z + Math.cos(a) * Math.cos(e) * distance); camera.rotation.set(rad(tilt ?? -above), -a, 0, 'YXZ'); camera.fov = fov; camera.updateProjectionMatrix(); };
const jetAt = (height, { x = 0, bank = 0, pitch = 0 } = {}) => { flight.position.set(x, height + stands.wheels, 0); flight.attitude.setFromEuler(new THREE.Euler(rad(pitch), 0, rad(bank), 'YXZ')); jet.update(flight); };
const VIEWS = {
  still: () => { jetAt(0); round(42.6, .4, 0, 8.5, -25, 14, 40); }, across: () => { jetAt(0); round(42.6, .4, 0, 8.5, 80, 14, 40); }, away: () => { jetAt(0); round(42.6, .4, 0, 8.5, 170, 14, 40); },
  posts: () => { jetAt(0); round(65.2, .8, 0, 9, -30, 9, 50); }, grass: () => { jetAt(0); round(90, .2, -2, 11, -25, 13, 45); },
  ramp: () => { jetAt(0); round(0, 1.4, 0, 20.5, -30, 21, 50, -9.8); }, side: () => { jetAt(0); round(0, .8, 0, 14, 45, 9, 50); }, nose: () => { jetAt(0); round(0, .8, 0, 16, 150, 14, 50); },
  low: () => { jetAt(2.5, { pitch: 4 }); round(0, 3, 0, 23, -24, 12, 50, -6); }, landing: () => { jetAt(9, { pitch: 3.5 }); round(0, 11, 0, 23, -30, 22, 50, -20); }, bank: () => { jetAt(5, { bank: 35 }); round(0, 5, 0, 23, -10, 16, 50, -14); },
  wide: () => { jetAt(0); camera.position.set(30, 7, 40); camera.rotation.set(rad(-5), rad(-4), 0, 'YXZ'); camera.fov = 50; camera.updateProjectionMatrix(); },
  open: () => { jetAt(0); camera.position.set(-300, 1.7, 300); camera.rotation.set(rad(-7), .4, 0, 'YXZ'); camera.fov = 50; camera.updateProjectionMatrix(); },
};
export { scene, camera, jet, jetAt, round, stands, VIEWS, OPEN, LAMP };
