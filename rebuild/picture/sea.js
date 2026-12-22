// The sea and the sky behind everything. The water is a sum of waves in unrelated directions, so it never
// repeats; a wave too short for the pixel it falls in is taken out and given back as roughness.
import * as THREE from '../../vendor/three.module.js';
import { material, seeded, SEA } from './glsl.js';

export function buildSky(scene) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, 3, -1, 1, -1, 3, 1]), 3));
  const m = material({
    depthWrite: false, uniforms: { corner: { value: new THREE.Matrix4() } },
    vertexShader: 'varying vec3 ray;uniform mat4 corner;void main(){vec4 p=corner*vec4(position.xy,1.,1.);ray=p.xyz/p.w-cameraPosition;gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader: `varying vec3 ray;void main(){vec3 d=normalize(ray);
 vec3 c=skyAt(d,0.);
 c=mix(c,airColour(d),smoothstep(.012,-.002,d.y));
 // Inside a bank the sky goes with everything else.
 c=mix(c,fill(normalize(d+vec3(0,.35,0)))*.62,1.-exp(-veil*2600.));
 gl_FragColor=grade(c,1.);}`,
  });
  const mesh = new THREE.Mesh(geometry, m); mesh.frustumCulled = false; mesh.renderOrder = 9;
  mesh.onBeforeRender = (r, s, camera) => { m.uniforms.corner.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); m.uniformsNeedUpdate = true; };
  scene.add(mesh); return mesh;
}

export function buildSea(scene, far, near, { waves = 24 } = {}) {
  const rings = 26, segments = 72, p = [0, 0, 0], index = [];
  for (let r = 1; r <= rings; r++) {
    const d = 40 * Math.pow(90000 / 40, (r - 1) / (rings - 1));
    for (let s = 0; s < segments; s++) { const a = s / segments * Math.PI * 2; p.push(Math.cos(a) * d, 0, Math.sin(a) * d); }
  }
  const at = (r, s) => r ? 1 + (r - 1) * segments + (s % segments) : 0;
  for (let s = 0; s < segments; s++) index.push(0, at(1, s + 1), at(1, s));
  for (let r = 1; r < rings; r++) for (let s = 0; s < segments; s++) index.push(at(r, s), at(r, s + 1), at(r + 1, s), at(r, s + 1), at(r + 1, s + 1), at(r + 1, s));
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); geometry.setIndex(index);
  // Each wave: direction times wave number, steepness, speed, phase. Long swell from the open west (+z), chop
  // spread more and more widely about it.
  const random = seeded(77), sum = [];
  for (let i = 0; i < waves; i++) {
    const t = i / (waves - 1), length = 165 * Math.pow(.62 / 165, t) * (.85 + .3 * random()), k = 2 * Math.PI / length;
    const angle = -Math.PI / 2 + .22 + (random() + random() - 1) * (.35 + 1.35 * t);
    const steep = (.026 + .030 * Math.sin(Math.PI * Math.min(1, t * 1.15))) * (i < 3 ? .8 : 1);
    sum.push(`wave(vec2(${(Math.cos(angle) * k).toFixed(5)},${(Math.sin(angle) * k).toFixed(5)}),${steep.toFixed(4)}*${t > .35 ? 'gust' : '1.'},${Math.sqrt(9.81 * k).toFixed(3)},${(random() * 6.28).toFixed(2)});`);
  }
  const m = material({
    uniforms: { shoreFar: { value: far }, shoreNear: { value: near }, centre: { value: new THREE.Vector2() } },
    vertexShader: `varying vec3 wp;uniform vec2 centre;void main(){wp=vec3(position.x+centre.x,${SEA.toFixed(1)},position.z+centre.y);gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader: `varying vec3 wp;uniform sampler2D shoreFar,shoreNear;
vec3 shoreAt(vec2 p){
 vec2 a=(p-vec2(-7000.,-14000.))/20000.,b=(p-vec2(-4200.,-1000.))/8192.;
 vec2 e=min(b,1.-b);
 if(min(e.x,e.y)>.004){vec3 t=textureLod(shoreNear,b,0.).rgb;float s=(t.r*255.-128.)/127.;return vec3(sign(s)*s*s*260.,t.gb);}
 e=min(a,1.-a);if(min(e.x,e.y)<0.)return vec3(600.,0.,1.);
 vec3 t=textureLod(shoreFar,a,0.).rgb;float s=(t.r*255.-128.)/127.;return vec3(sign(s)*s*s*600.,t.gb);}
vec2 slope=vec2(0.),q,vh;float lost=0.,crest=0.,along,across,group;
void wave(vec2 k,float A,float om,float ph){
 float l=length(k),f=abs(dot(k,vh))*along,s=abs(k.x*vh.y-k.y*vh.x)*across,w=exp(-.28*(f*f+s*s)),a=dot(k,q)-om*time+ph;
 slope+=k/l*A*cos(a)*w*group;lost+=.5*A*A*(1.-w*w);crest+=sin(a)*A*w;}
void main(){
 vec3 V=wp-cameraPosition;float d=length(V);V/=d;vec2 p=wp.xz;
 across=d*pixel;along=across/max(.004,-V.y);vh=normalize(V.xz+1e-5);
 vec3 sh=shoreAt(p);float off=sh.x,rocky=sh.y;
 // Wind lies unevenly on the water: long lanes and patches of rougher and smoother sea.
 float lane=fbm(vec2(p.x*.00042+p.y*.0001,p.y*.0013)+3.,3)+.6*noise(p*.0052);
 float gust=clamp(1.+1.15*lane,.35,1.9)*mix(.55,1.,smoothstep(20.,260.,off));
 q=p+vec2(noise(p*.011),noise(p*.011+50.))*9.+vec2(noise(p*.07+9.),noise(p*.07-9.))*1.1;
 group=1.+.55*noise(p*.0067+vec2(0.,time*.02));
 ${sum.join('\n ')}
 float sigma=sqrt(lost+.00012);
 vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
 float cosine=max(.001,-dot(V,n));
 // Of the facets inside a pixel, the ones leaning towards the eye show most, so rough water mirrors higher sky.
 vec3 R=reflect(V,n);R.y=abs(R.y);float lift=sigma*(1.15+.9*sat(1.-cosine*3.));
 float F=.02+.98*pow(1.-min(1.,cosine),5.*exp(-2.69*sigma))/(1.+22.7*pow(sigma,1.5));
 vec3 R1=normalize(R+vec3(0,lift*.7,0)),R2=normalize(R+vec3(0,lift*2.4+.015,0));
 float lod=clamp(log2(sigma*820.+1.),0.,7.);
 vec3 mirror=.55*skyAt(R1,lod)+.45*skyAt(R2,lod+.7);
 vec3 body=mix(vec3(.0085,.0165,.0225),vec3(.026,.040,.040),exp(-max(off,0.)/70.)*(1.-.4*rocky));
 body*=.8+2.4*max(0.,crest);
 vec3 c=mix(body,mirror,F);
 // Surf. Sand gets ordered lines of breakers, rock a torn white edge.
 float white=0.;
 if(off<230.&&off>-30.){
  float fp=max(across,along*.35);
  float lace=fbm(p*.23+vec2(time*.10,-time*.07),fp<.7?5:fp<2.?3:2),big=noise(p*.017+4.),mid=noise(p*.052-time*.03);
  float o=off+7.*mid+10.*big;
  float beat=o/27.+time*.085+.55*big,run=fract(beat),id=floor(beat);
  float line=smoothstep(.0,.10,run)*smoothstep(.62,.10,run)*step(.0,noise(p*vec2(.012,.012)+id*7.3)+.42);
  float surf=line*smoothstep(120.,45.,o)*(1.-rocky)*(.75+.7*lace);
  surf=max(surf,(1.-rocky)*smoothstep(9.,0.,o-3.+5.*sin(time*.4+big*5.))*(.55+lace));
  float swell=.5+.5*sin(time*.5+big*6.+off*.10);
  float torn=rocky*smoothstep(26.+30.*max(0.,big),0.,off-5.*swell)*(.34+.3*swell+1.35*lace+.35*mid);
  torn+=rocky*smoothstep(95.,10.,off)*smoothstep(.10,.42,lace+.5*mid-.12)*.55;
  white=sat(max(smoothstep(.12,.75,surf),smoothstep(.16,.80,torn)))*mix(.5,1.,sh.z);
 }
 // A few crests break out at sea where the wind is strongest.
 float cap=smoothstep(.62,.80,noise(p*vec2(.055,.10)+vec2(time*.05,time*.22))+.32*lane)*smoothstep(5.,1.2,along*.5)*.55;
 white=max(white,cap*(.5+fbm(p*.6,3)));
 c=mix(c,fill(vec3(0,1,0))*1.05,sat(white)*.88);
 gl_FragColor=grade(air(c,wp),1.);
}`,
  });
  const mesh = new THREE.Mesh(geometry, m); mesh.frustumCulled = false; mesh.renderOrder = 3;
  mesh.onBeforeRender = (r, s, camera) => { m.uniforms.centre.value.set(camera.position.x, camera.position.z); m.uniformsNeedUpdate = true; };
  scene.add(mesh); return mesh;
}
