// The airfield underfoot: wet concrete, its worn margin, and the grass that stands beside it.
import * as THREE from '../../vendor/three.module.js';
import { material, seeded } from './glsl.js';
import { PAVING } from './paving.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function buildPavement(scene, place, shade, verge, paving) {
  const p = [], kind = [], index = [];
  const lay = (polygons, y, k) => {
    for (const [outer, ...holes] of polygons) {
      const v = (r) => r.slice(0, -1).map(([a, b]) => new THREE.Vector2(a, b)), a = v(outer), h = holes.map(v), all = [a, ...h].flat(), s = p.length / 3;
      for (const q of all) { p.push(q.x, y, q.y); kind.push(k); }
      for (const t of THREE.ShapeUtils.triangulateShape(a, h)) { const [A, B, C] = t.map((i) => all[i]); const up = (B.y - A.y) * (C.x - A.x) - (B.x - A.x) * (C.y - A.y) > 0; index.push(s + t[0], s + (up ? t[1] : t[2]), s + (up ? t[2] : t[1])); }
    }
  };
  lay(place.shoulder, .010, 1); lay(place.pave, .022, 0);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 1)); g.setIndex(index);
  const m = material({
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -40, alphaToCoverage: true,
    uniforms: {
      ...paving.uniforms, shade: { value: shade }, verge: { value: verge }, yard: { value: V3(...place.verge) }, jet: { value: new THREE.Vector4(0, 1e5, 0, 0) }, fires: { value: [V3(0, 1e5, 0), V3(0, 1e5, 0)] }, power: { value: 0 },
    },
    vertexShader: 'attribute float kind;varying vec3 wp;varying float k;void main(){wp=position;k=kind;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 wp;varying float k;uniform sampler2D shade,verge;uniform vec4 jet;uniform vec3 fires[2],yard;uniform float power;
${PAVING}
void main(){
 vec3 V=wp-cameraPosition;float d=length(V);V/=d;float fx=d*pixel,fz=fx/max(.02,-V.y),detail=sat(1.6-fz*1.2),fine=sat(1.5-fz*14.);
 float n1=fbmOver(wp.xz*.075,4,fz*.075),n2=fbmOver(wp.xz*vec2(.62,.47)+9.,5,fz*.6);
 vec3 c;vec2 tilt=vec2(0.);float film,pool,rough,sheen,still=1.,edge=0.,grit=0.,paint=0.;
 if(k<.5){
  vec3 t,m;paving(wp.xz,fx,fz,t,m);
  c=lin(t);float grey=dot(c,vec3(.25,.6,.15));paint=smoothstep(.24,.42,grey);
  // Slabs a shade apart when dry are well apart when wet.
  c*=mix(clamp(pow(grey/.16,1.1),.4,1.7)*.78,.95,paint);
  film=min(1.,2.*m.b);float soft=clamp(max(fx*.2,fz*.03),.004,.085);pool=smoothstep(.503-soft*1.2,.503+soft*.55,m.b);
  float grain=fine>0.?noise(wp.xz*23.)*fine+.6*noise(wp.xz*61.)*sat(1.5-fz*40.):0.;c*=1.+.16*grain;
  c*=1.-mix(.6,.34,paint)*film;float damp=smoothstep(.33,.50,m.b);rough=mix(.62*m.g,.30,film)*(1.+.2*grain);
  // What the wheels have polished and what drains last runs the length of the field, so the sheen does too.
  vec2 way=vec2(wp.x-wp.z*.001,wp.z);float lane=.6*noise(vec2(way.x*.30+7.,way.y*.0014))+.5*noise(vec2(way.x*.85,way.y*.0045+3.))*sat(1.8-fx*2.);if(wp.x<-12.||wp.x>36.)lane=.45*n1+.25*n2;
  float brink=smoothstep(.44,.503,m.b);sheen=(mix(.03,.27,damp)*max(.10,1.+3.1*lane)+.95*brink*brink*max(.35,1.+1.1*lane))*mix(1.,.45,paint)+.03;
  // Standing water is stirred in some places and still in others, so no pool is one flat tone.
  still=clamp(1.+1.5*lane+.35*n2,.42,1.25);
  // The film lies over the slabs' own relief, which tips it a little one way or the other.
  float h=m.r*.08;if(detail>0.){vec3 a=dFdx(wp),b=dFdy(wp);vec2 e=vec2(dFdx(h),dFdy(h));float q=a.x*b.z-b.x*a.z;if(abs(q)>1e-9)tilt=clamp(vec2(e.x*b.z-e.y*a.z,e.y*a.x-e.x*b.x)/q,-.12,.12)*detail;}
 }else{
  // Broken asphalt giving way to gravel, mud and then grass, with water in its ruts.
  edge=texture2D(verge,(wp.xz-yard.xy)/yard.z).r*40.;float n0=fbmOver(wp.xz*.017+4.,3,fz*.017);
  grit=noise(wp.xz*9.)*sat(1.5-fz*5.)+.7*noise(wp.xz*21.)*fine;c=mix(vec3(.034,.034,.037),vec3(.062,.055,.046),smoothstep(1.2,4.6,edge+2.2*n2+1.4*n1))*(1.+.5*n2+.42*grit);
  film=sat(.62+.5*n0+.5*n1+.3*n2-.05*edge);pool=smoothstep(.40,.46+fz*.02,.55*n1+.55*n0+.35*n2-.02*edge);c*=mix(1.,.55,film);rough=mix(.55,.34,film);sheen=.62*film*film;
 }
 float occ=1.;
 {vec2 q=wp.xz-jet.xz;float cs=cos(jet.w),sn=sin(jet.w);q=vec2(q.x*cs+q.y*sn,-q.x*sn+q.y*cs);vec2 uvj=q/22.+.5;
  if(jet.y<30.&&min(min(uvj.x,uvj.y),min(1.-uvj.x,1.-uvj.y))>0.){vec3 s=texture2D(shade,uvj).rgb;occ=1.-mix(s.g*.95,s.b*.9,sat((jet.y-1.6)/5.))*exp(-max(0.,jet.y-1.6)/7.);}}
 c*=fill(vec3(0,1,0))*2.6*occ;
 // The sheen: the sky drawn out upwards by the roughness of the surface, and gathering to a mirror only
 // where water stands.
 rough=mix(rough,.02,pool);
 vec3 N=vec3(0.,1.,0.);N.xz-=tilt*(1.-pool);N.xz+=vec2(n2,n1)*.012*(1.-pool)+vec2(noise(wp.xz*2.1+time*.35),noise(wp.xz*2.1+40.-time*.3))*.004*pool*detail;N=normalize(N);
 vec3 R=reflect(V,N);R.y=max(R.y,.004);float cosine=max(.02,-dot(V,N));
 vec3 s=.42*skyAt(R,mix(5.4,2.0,pool))+.34*skyAt(normalize(R+vec3(0.,rough*.45,0.)),mix(6.,2.6,pool))+.24*skyAt(normalize(R+vec3(0.,rough*1.25,0.)),mix(6.8,3.,pool));
 float F=.022+.978*pow(1.-cosine,5.)/(1.+5.*rough*rough+1.8*rough);
 float gloss=mix(max(.05,sheen),1.6*still,pool)*(k>.5?.8:1.);
 c=c*(1.-min(1.,F*gloss))+s*min(1.,F*gloss*1.25+.010*film)*mix(.35,1.,occ);
 float wet=max(film*.8,pool);
 // Reheat on the wet: warmth close round the pipes, and each pipe's own reflection, drawn out towards the eye
 // and broken by the slabs.
 if(power>.01)for(int i=0;i<2;i++){
  vec3 q=fires[i]-wp;float r2=dot(q,q);c+=power*vec3(1.,.30,.04)*(.02+c)*5./(3.+r2)*(.5+.8*wet);
  vec3 im=vec3(fires[i].x,-fires[i].y,fires[i].z)-cameraPosition;float len=length(im);im/=len;
  float side=dot(cross(vec3(0,1,0),normalize(vec3(im.x,0.,im.z))),V)+.0045*n2,rise=V.y-im.y;
  float w=(.36+.55*rough)/len,s1=exp(-pow(side/w,2.)),low=rise<0.?exp(-pow(rise/(.055+.12*rough),2.))+.22*exp(rise/.12):exp(-pow(rise/(.030+.05*rough),2.));
  float hot=power*s1*low*(.35+1.05*wet);
  c+=hot*mix(vec3(1.,.27,.035),vec3(1.6,.44,.10),sat(hot*1.5-.35))*1.75;
 }
 // Grass and mud close over the outer margin in tongues.
 float keep=k>.5?sat((7.2-edge+2.6*n1+2.4*n2+.5*grit)/max(.35,fz*1.2)):1.;if(keep<.02)discard;
 gl_FragColor=grade(air(c,wp),keep);
}`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 2.2; scene.add(mesh); return mesh;
}

// Grass on the airfield, near the eye only: a square of tussocks that wraps round the camera as it moves, each
// one keeping its place in the world. The map of distances from the pavement keeps it off the concrete.
export function buildGrass(scene, place, verge, { count = 34000, span = 190 } = {}) {
  const random = seeded(31), p = [], tip = [], index = [];
  for (let b = 0; b < 5; b++) {
    const a = random() * 6.283, r = .05 + .20 * random(), lean = .10 + .34 * random(), h = .55 + .45 * random(), w = .016 + .012 * random(), t = random() * 6.283, x = Math.cos(a) * r, z = Math.sin(a) * r, dx = Math.cos(t) * w, dz = Math.sin(t) * w, s = p.length / 3;
    p.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x + Math.cos(a) * lean * .35 - dx * .7, h * .6, z + Math.sin(a) * lean * .35 - dz * .7, x + Math.cos(a) * lean * .35 + dx * .7, h * .6, z + Math.sin(a) * lean * .35 + dz * .7, x + Math.cos(a) * lean, h, z + Math.sin(a) * lean);
    tip.push(0, 0, .6, .6, 1); index.push(s, s + 1, s + 2, s + 1, s + 3, s + 2, s + 2, s + 3, s + 4);
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('tip', new THREE.Float32BufferAttribute(tip, 1)); g.setIndex(index);
  const at = new Float32Array(count * 4); for (let i = 0; i < count * 4; i++) at[i] = random(); g.setAttribute('seat', new THREE.InstancedBufferAttribute(at, 4)); g.instanceCount = count;
  const m = material({
    side: THREE.DoubleSide, uniforms: { verge: { value: verge }, yard: { value: V3(...place.verge) }, span: { value: span } },
    vertexShader: `attribute float tip;attribute vec4 seat;uniform float span,time,pixel;uniform vec3 yard;uniform sampler2D verge;varying vec3 wp;varying float up,tone;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y)*2.-1.;}
void main(){
 vec2 o=(floor((cameraPosition.xz-seat.xy*span)/span+.5)+seat.xy)*span;vec2 v=(o-yard.xy)/yard.z;
 float edge=min(min(v.x,v.y),min(1.-v.x,1.-v.y))>0.?textureLod(verge,v,0.).r*40.:0.,d=distance(vec3(o.x,0.,o.y),cameraPosition);
 float clump=clamp(.55+.9*noise(o*.16)+.5*noise(o*.043),0.,1.);float size=(.18+.52*seat.z*seat.z)*clump*smoothstep(1.4,6.,edge+3.*(seat.w-.5))*(1.-smoothstep(span*.34,span*.5,d));
 float c=cos(seat.w*44.),s=sin(seat.w*44.);vec3 q=position;q.xz=mat2(c,s,-s,c)*q.xz*(1.+.8*seat.z);
 // A blade narrower than a pixel is drawn a pixel wide.
 q.xz*=max(1.,d*pixel/.055);q.x+=tip*tip*(.22+.10*sin(time*1.7+o.x*.21+o.y*.13));
 wp=vec3(o.x,-.06,o.y)+q*size*vec3(1.6,1.,1.6);up=tip;tone=seat.z*.5+seat.w*.5;gl_Position=size<.01?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader: `varying vec3 wp;varying float up,tone;void main(){vec3 c=mix(vec3(.050,.046,.022),mix(vec3(.105,.105,.045),vec3(.230,.180,.092),tone),up);gl_FragColor=grade(air(c*fill(vec3(0.,1.,0.))*2.4*mix(.35,1.,up),wp),1.);}`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 2.4; scene.add(mesh);
  const [x, z, size] = place.verge;
  return { mesh, update(eye) { mesh.visible = eye.y < 90 && eye.x > x - 90 && eye.z > z - 90 && eye.x < x + size + 90 && eye.z < z + size + 90; } };
}
