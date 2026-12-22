// The airfield underfoot: wet concrete, its worn margin, and the grass that stands beside it.
import * as THREE from '../../vendor/three.module.js';
import { material, seeded } from './glsl.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function buildPavement(scene, place, shade, verge) {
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
  const [, , c, d] = place.runway, [a, b] = place.runway, south = [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2], north = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], length = Math.hypot(north[0] - south[0], north[1] - south[1]);
  const m = material({
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -40, alphaToCoverage: true,
    uniforms: {
      start: { value: new THREE.Vector2(...south) }, axis: { value: new THREE.Vector2((north[0] - south[0]) / length, (north[1] - south[1]) / length) }, size: { value: new THREE.Vector2(Math.abs(b[0] - a[0]) / 2, length) },
      shade: { value: shade }, verge: { value: verge }, yard: { value: V3(...place.verge) }, jet: { value: new THREE.Vector4(0, 1e5, 0, 0) }, fires: { value: [V3(0, 1e5, 0), V3(0, 1e5, 0)] }, power: { value: 0 },
    },
    vertexShader: 'attribute float kind;varying vec3 wp;varying float k;void main(){wp=position;k=kind;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 wp;varying float k;uniform vec2 start,axis,size;uniform sampler2D shade,verge;uniform vec4 jet;uniform vec3 fires[2],yard;uniform float power;
float box(float x,float a,float b,float w){return sat((x-a)/w+.5)*sat((b-x)/w+.5);}
void main(){
 vec3 V=wp-cameraPosition;float d=length(V);V/=d;float fx=d*pixel,fz=fx/max(.02,-V.y);
 vec2 r=wp.xz-start;float z=dot(r,axis),x=dot(r,vec2(-axis.y,axis.x));bool runway=abs(x)<size.x+.3&&z>-1.&&z<size.y+1.&&k<.5;
 vec2 g=runway?vec2(x,z):wp.xz;vec2 bay=runway?vec2(4.78,6.1):vec2(5.6,5.6);
 vec2 cell=g/bay,id=floor(cell),u=(fract(cell)-.5)*bay;
 // Slabs too small to tell apart are averaged, or the distance would sparkle.
 float apart=sat(2.2-fz*.42),slab=mix(.5,hash(id+3.),apart),slab2=hash(id+17.),detail=sat(1.6-fz*1.2),fine=sat(1.5-fz*14.);
 float n0=fbmOver(wp.xz*.017+4.,3,fz*.017),n1=fbmOver(wp.xz*.075,4,fz*.075),n2=fbmOver(wp.xz*vec2(.62,.47)+9.,5,fz*.6),n3=fine>0.?noise(wp.xz*23.)*fine+.6*noise(wp.xz*61.)*sat(1.5-fz*40.):0.;
 vec3 c=mix(vec3(.050,.050,.053),vec3(.086,.085,.088),sat(.5+.7*(slab-.5)+n1*.5+.45*n2));
 float edge=k>.5?texture2D(verge,(wp.xz-yard.xy)/yard.z).r*40.:0.,grit=0.;
 if(k>.5){
  // Broken asphalt giving way to gravel, mud and then grass.
  grit=noise(wp.xz*9.)*sat(1.5-fz*5.)+.7*noise(wp.xz*21.)*fine;c=mix(vec3(.034,.034,.037),vec3(.062,.055,.046),smoothstep(1.2,4.6,edge+2.2*n2+1.4*n1))*(1.+.5*n2+.42*grit);
 }
 c*=1.+.20*n3;
 vec2 e=bay*.5-abs(u);float jw=.030;vec2 jf=vec2(fx,fz)*.7+.012;
 float joint=max(box(e.x,-1.,jw,jf.x)*sat(jw*2.2/jf.x),box(e.y,-1.,jw,jf.y)*sat(jw*2.2/jf.y))*step(k,.5);
 float crack=(1.-smoothstep(.0,.03+fz*.4,abs(n2+.35*n1-.06)))*step(.86,slab2)*sat(1.3-fz*8.)*step(k,.5);
 float lanes=0.,streak=0.;
 if(runway){
  float ends=exp(-pow((z-240.)/210.,2.))+.8*exp(-pow((size.y-z-240.)/210.,2.));lanes=(exp(-pow((abs(x)-2.6)/1.9,2.))+.35*exp(-pow(x/5.,2.)))*sat(ends);
  // Wheels have worn shallow lanes down its length, and the rain lies longest in them.
  streak=.9*noise(vec2(x*.34+7.,z*.0045))+.6*noise(vec2(x*.95,z*.016+3.))*sat(1.8-fx*2.);
 }
 // Damp everywhere, more or less so slab by slab, thinning to dry crowns and gathering along the joints.
 float gather=exp(-min(e.x,e.y)/.55)*apart;
 float wet=sat(.48+.66*n0+.60*n1+.30*n2+.36*(slab-.5)+.34*streak+.10*gather-.12*lanes-(k>.5?.12+.05*edge:0.));
 float pool=smoothstep(.74,1.22,wet+.20*n2+.16*gather+.22*n0)*(k>.5?.75:1.);
 c*=mix(1.,.50,wet)*(1.-.45*sat(lanes*(.8+.5*n2)));c*=1.-.55*joint-.35*crack;
 float paint=0.;vec3 pc=vec3(.30,.31,.305);
 if(runway){
  float w=fx*1.1+.01,wz=fz*1.1+.02,ax=abs(x),e0=min(z,size.y-z);
  paint=max(paint,box(ax,size.x-1.7,size.x-.9,w)*step(6.,e0));
  if(e0>70.)paint=max(paint,box(ax,-1.,.42,w)*box(abs(mod(z,48.)-24.),-1.,14.,wz));
  float bar=fract((ax-1.6)/2.9)*2.9;paint=max(paint,box(bar,.45,2.25,w)*box(ax,1.6,1.6+2.9*5.,w)*box(e0,9.,36.,wz));
  paint=max(paint,box(e0,5.4,6.6,wz)*step(ax,size.x-.9));
  paint=max(paint,box(ax,4.6,8.8,w)*box(e0,255.,292.,wz));
  for(int i=0;i<2;i++){float t=140.+float(i)*250.;paint=max(paint,box(ax,5.,5.+1.8,w)*box(e0,t,t+19.,wz)+box(ax,7.6,9.4,w)*box(e0,t,t+19.,wz)*step(float(i),.5));}
  paint*=.80+.55*fbmOver(wp.xz*vec2(3.1,1.3),4,fz*2.)+.10;paint*=1.-.45*sat(lanes);
 }
 c=mix(c,pc*mix(1.15,.85,wet),sat(paint)*.86);
 float occ=1.;
 {vec2 q=wp.xz-jet.xz;float cs=cos(jet.w),sn=sin(jet.w);q=vec2(q.x*cs+q.y*sn,-q.x*sn+q.y*cs);vec2 uvj=q/22.+.5;
  if(jet.y<30.&&min(min(uvj.x,uvj.y),min(1.-uvj.x,1.-uvj.y))>0.){vec3 s=texture2D(shade,uvj).rgb;occ=1.-mix(s.g*.95,s.b*.9,sat((jet.y-1.6)/5.))*exp(-max(0.,jet.y-1.6)/7.);}}
 c*=fill(vec3(0,1,0))*2.6*occ;
 // The sheen: the sky drawn out upwards by the roughness of the surface, and gathering to a mirror only
 // where water stands.
 float rough=mix(mix(.52,.12,wet),.012,pool)*(1.+.25*n3);
 vec3 N=vec3(0.,1.,0.);N.xz+=vec2(n2,n1)*.020*(1.-pool)+vec2(noise(wp.xz*2.1+time*.35),noise(wp.xz*2.1+40.-time*.3))*.004*pool*detail;N=normalize(N);
 vec3 R=reflect(V,N);R.y=max(R.y,.004);float cosine=max(.02,-dot(V,N));
 vec3 s=.42*skyAt(R,mix(5.6,2.4,pool))+.34*skyAt(normalize(R+vec3(0.,rough*.45,0.)),mix(6.,3.,pool))+.24*skyAt(normalize(R+vec3(0.,rough*1.25,0.)),mix(6.8,3.4,pool));
 float F=.022+.978*pow(1.-cosine,5.)/(1.+5.*rough*rough+1.8*rough);
 float gloss=mix(mix(.22,1.10,wet*wet),1.25,pool)*(1.-.45*sat(paint)*(1.-pool))*mix(1.,.45,joint*(1.-pool))*(k>.5?.6:1.);
 c=c*(1.-min(1.,F*gloss))+s*min(1.,F*gloss*1.25+.012*wet)*mix(.35,1.,occ);
 // Reheat on the wet: warmth close round the pipes, and each pipe's own reflection, drawn out towards the eye
 // and broken by the slabs.
 if(power>.01)for(int i=0;i<2;i++){
  vec3 q=fires[i]-wp;float r2=dot(q,q);c+=power*vec3(1.,.30,.04)*(.02+c)*5./(3.+r2)*(.5+.8*wet);
  vec3 im=vec3(fires[i].x,-fires[i].y,fires[i].z)-cameraPosition;float len=length(im);im/=len;
  float side=dot(cross(vec3(0,1,0),normalize(vec3(im.x,0.,im.z))),V)+.0045*n2,rise=V.y-im.y;
  float w=(.36+.55*rough)/len,s1=exp(-pow(side/w,2.)),low=rise<0.?exp(-pow(rise/(.055+.12*rough),2.))+.22*exp(rise/.12):exp(-pow(rise/(.030+.05*rough),2.));
  float hot=power*s1*low*(.35+1.05*wet)*(1.-.55*joint)*mix(.62,1.25,slab);
  c+=hot*mix(vec3(1.,.27,.035),vec3(1.5,.62,.20),sat(hot*1.5-.35))*1.75;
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
 float clump=clamp(.55+.9*noise(o*.16)+.5*noise(o*.043),0.,1.);float size=(.18+.52*seat.z*seat.z)*clump*smoothstep(1.4,6.,edge+3.*(seat.w-.5))*smoothstep(span*.5,span*.34,d);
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
