// The airfield underfoot: wet concrete, its worn margin, and the grass that stands beside it.
import * as THREE from '../../vendor/three.module.js';
import { material, seeded } from './glsl.js';
import { PAVING } from './paving.js';
import { SURFACE } from '../shared/finish/frame/frame.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function buildPavement(scene, place, verge, paving) {
  const p = [], kind = [];
  const lay = (polygons, y, k, index = []) => {
    for (const [outer, ...holes] of polygons) {
      const v = (r) => r.slice(0, -1).map(([a, b]) => new THREE.Vector2(a, b)), a = v(outer), h = holes.map(v), all = [a, ...h].flat(), s = p.length / 3;
      for (const q of all) { p.push(q.x, y, q.y); kind.push(k); }
      for (const t of THREE.ShapeUtils.triangulateShape(a, h)) { const [A, B, C] = t.map((i) => all[i]); const up = (B.y - A.y) * (C.x - A.x) - (B.x - A.x) * (C.y - A.y) > 0; index.push(s + t[0], s + (up ? t[1] : t[2]), s + (up ? t[2] : t[1])); }
    }
    return index;
  };
  const margin = lay(place.shoulder, .010, 1), slabs = lay(place.pave, .022, 0), at = new THREE.Float32BufferAttribute(p, 3), kinds = new THREE.Float32BufferAttribute(kind, 1);
  const options = {
    surfaced: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -40,
    uniforms: {
      ...paving.uniforms, verge: { value: verge }, yard: { value: V3(...place.verge) }, fires: { value: [V3(0, 1e5, 0), V3(0, 1e5, 0)] }, power: { value: 0 }, aft: { value: V3(0, 0, 1) }, yardside: { value: new THREE.Vector4(280, 0, -1010, 270) },
    },
    vertexShader: 'attribute float kind;varying vec3 wp;varying float k;void main(){wp=position;k=kind;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 wp;varying float k;uniform sampler2D verge;uniform vec3 fires[2],yard,aft;uniform float power;uniform vec4 yardside;
const float FIRE=3.2;
${PAVING}
void main(){
 vec3 V=wp-cameraPosition;float d=length(V);V/=d;float fx=d*pixel,fz=fx/max(.02,-V.y),detail=sat(1.6-fz*1.2),fine=sat(1.5-fz*14.);
 float n1=fbmOver(wp.xz*.075,4,fz*.075),n2=fbmOver(wp.xz*vec2(.62,.47)+9.,5,fz*.6);
 vec3 c;vec2 tilt=vec2(0.);float film,pool,rough,sheen,still=1.,edge=0.,grit=0.,paint=0.,skin=0.,seam=0.,brim=0.;
 if(k<.5){
  vec3 t,m;paving(wp.xz,fx,fz,t,m);
  c=lin(t);float grey=dot(c,vec3(.25,.6,.15));paint=smoothstep(.24,.42,grey);
  // Slabs a shade apart when dry are well apart when wet.
  c*=mix(clamp(pow(grey/.16,1.1),.4,1.7)*.78,.95,paint);
  film=min(1.,2.*m.b);float soft=clamp(max(fx*.2,fz*.03),.004,.085);pool=smoothstep(.503-soft*1.2,.503+soft*.55,m.b);brim=smoothstep(.455,.515,m.b);
  c*=1.-mix(.6,.34,paint)*film;float damp=smoothstep(.33,.50,m.b);rough=mix(.62*m.g,.30,film);
  // What the wheels have polished and what drains last runs the length of the field, so the sheen does too.
  vec2 way=vec2(wp.x-wp.z*.001,wp.z);float lane=.6*noise(vec2(way.x*.30+7.,way.y*.0014))+.5*noise(vec2(way.x*.85,way.y*.0045+3.))*sat(1.8-fx*2.);if(wp.x<-12.||wp.x>36.)lane=.45*n1+.25*n2;
  float brink=smoothstep(.44,.503,m.b);sheen=(mix(.03,.27,damp)*max(.10,1.+3.1*lane)+.95*brink*brink*max(.35,1.+1.1*lane))*mix(1.,.45,paint)+.03;
  // Rain still lies on all of it as a skin, thicker where the map is wetter and in the lanes: at a low angle that skin is a
  // mirror of the sky, broken by whatever breaks the skin.
  skin=clamp(mix(.30,1.,smoothstep(.10,.46,m.b))*(1.+1.5*lane+.45*n2),.06,1.6)*mix(1.,.55,paint);
  // A joint is open and lets the water down.
  seam=(1.-smoothstep(.30,.46,m.g))*(1.-paint)*(1.-.75*pool);
  // Standing water is stirred in some places and still in others, so no pool is one flat tone.
  still=clamp(1.+1.5*lane+.35*n2,.42,1.25);
  // The film lies over the slabs' own relief, which tips it a little one way or the other.
  float h=m.r*.08;if(detail>0.){vec3 a=dFdx(wp),b=dFdy(wp);vec2 e=vec2(dFdx(h),dFdy(h));float q=a.x*b.z-b.x*a.z;if(abs(q)>1e-9)tilt=clamp(vec2(e.x*b.z-e.y*a.z,e.y*a.x-e.x*b.x)/q,-.12,.12)*detail;}
 }else{
  // Broken asphalt giving way to gravel, mud and then grass, with water in its ruts.
  edge=texture2D(verge,(wp.xz-yard.xy)/yard.z).r*40.;float n0=fbmOver(wp.xz*.017+4.,3,fz*.017);
  grit=noise(wp.xz*9.)*sat(1.5-fz*5.)+.7*noise(wp.xz*21.)*fine;c=mix(vec3(.034,.034,.037),vec3(.062,.055,.046),smoothstep(1.2,4.6,edge+2.2*n2+1.4*n1))*(1.+.5*n2);
  film=sat(.62+.5*n0+.5*n1+.3*n2-.05*edge);pool=smoothstep(.40,.46+fz*.02,.55*n1+.55*n0+.35*n2-.02*edge);c*=mix(1.,.55,film);rough=mix(.55,.34,film);sheen=.62*film*film;
 }
 // Grass and mud close over the outer margin in tongues.
 float keep=k>.5?sat((7.2-edge+2.6*n1+2.4*n2+.5*grit)/max(.35,fz*1.2)):1.;if(keep<.02)discard;
 // The surface itself, under whatever the map says of the place. Its painted page is as fine as the grain that shows from
 // the air, so the mean of the set is enough.
 int what=k>.5?MAT_ASPHALT:MAT_CONCRETE;Surface own_=matMean(what);
 // Water fills the pits, and stands deepest in the lowest of them.
 float sunk=sat(.5+(own_.height-MAT_FACT[what*11+10].x*.4)/max(1e-5,own_.deep)*.25);film=sat(film+(.5-sunk)*.35*film);
 own_=matOver(own_,what,min(c*mix(2.,3.1,paint),vec3(.9)),mix(.62,.9,sat(rough)));own_.grad*=1.-.8*pool;
 vec3 up=vec3(0.,1.,0.),bare=matNormal(own_,up);
 // The film over it: long lanes of thin water that mirror the sky roughly, gathering to a mirror where water stands.
 rough=mix(rough,.02,pool);
 vec3 N=vec3(0.,1.,0.);N.xz-=tilt*(1.-pool);N.xz+=vec2(n2,n1)*.012*(1.-pool)+vec2(noise(wp.xz*2.1+time*.35),noise(wp.xz*2.1+40.-time*.3))*.004*pool*detail;N=normalize(N);
 N=normalize(N-own_.grad*.30*(1.-pool)*(1.-.6*film));
 float cosine_=-V.y,gloss=mix(max(max(.05,sheen),skin*(1.-smoothstep(.16,.50,cosine_))*(1.-.7*seam)),1.25*still,max(pool,brim*.8))*(k>.5?.8:1.)*mix(1.,.6,paint*(1.-pool)),sleek=clamp(mix(.16+.42*rough,.03,max(pool,brim*.6)),.03,1.);
 vec2 split_=daySplit(max(.02,-dot(V,N)),sleek);float F=min(1.,(.022*split_.x+split_.y)*gloss*1.3);
#ifdef MIRROR
 if(keep<.5||wp.x<90.)discard;gl_FragColor=frameSurface(N,sleek,F*(1.-smoothstep(yardside.w+90.,yardside.w+200.,distance(cameraPosition,yardside.xyz))));return;
#endif
 DayLight dry=dayLight(own_.base,bare,up,-V,matRough(own_),0.,own_.occ),over=dayLight(vec3(0.),N,up,-V,sleek,0.,1.);
 c=(dry.diffuse+dry.specular*(1.-film))*(1.-F)+over.specular/max(1e-4,.04*split_.x+split_.y)*F;
 vec3 lamp=vec3(0.);float wet=max(film*.8,pool);
 // Reheat on the wet. Every facet that stands halfway between the eye and the fire returns it, so each pipe lays its own
 // streak: long towards the eye and narrow across, bright and close in standing water, wide and dim on the damp skin,
 // cut where a joint is open. The flame behind the pipe is a fainter lamp of the same kind.
 if(power>.01){
  float lie=clamp(wet*1.1,.25,1.);vec3 E=-V,own=vec3(0.);
  // The film is never flat: a fine ripple, combed across the streak by the blast, breaks it into glints.
  vec2 ripple=(vec2(noise(wp.xz*vec2(2.3,5.1)+vec2(0.,time*7.)),noise(wp.xz*vec2(2.9,7.7)+vec2(time*3.,time*11.)))*sat(1.5-fz*4.)+.6*vec2(noise(wp.xz*vec2(9.,17.)),noise(wp.xz*vec2(11.,23.)+time*9.))*fine)*mix(.020,.030,pool);
  for(int i=0;i<2;i++)for(int j=0;j<3;j++){
   float far=float(j);vec3 q=fires[i]+aft*(far*2.3+.2)-wp;float r2=dot(q,q),r=sqrt(r2);vec3 L=q/r,H=normalize(E+L);
   vec2 flat_=cameraPosition.xz-fires[i].xz,axis=flat_/max(1.,length(flat_)),side=vec2(-axis.y,axis.x),lean=H.xz/max(.08,H.y)+tilt*(1.-pool)*.8+ripple;
   vec2 v=vec2(dot(lean,side),dot(lean,axis));float bulb=.40/r*.5;
   vec2 tight=vec2(.010+bulb,.055+bulb),loose=vec2(.030+bulb,.20+bulb);vec2 a_=v/tight,b_=v/loose;
   float sharp=1./pow(1.+dot(a_,a_),2.),broad=1./pow(1.+dot(b_,b_),2.),facing=.12+.88*pow(1.-sat(dot(E,H)),2.);
   float give=j==0?1.:j==1?.30:.12;
   own+=give*facing*(mix(.45*lie,2.3,pool)*sharp+.30*lie*broad)*(1.-.8*seam)*mix(vec3(1.,.235,.035),vec3(1.,.40,.10),sat(sharp*pool*1.6-.6));
   if(j<2){
    // On the dry the light of the fire itself, which goes no wider than a pipe or two.
    float wide=dot(q.xz,side);own+=give*vec3(1.,.27,.035)*min(own_.base,vec3(.22))*.30*max(.05,dot(L,bare))/(1.+r2*.16+wide*wide*.35);}
  }
  // Towards the eye the streak breaks up and is gone before the foot of the picture.
  lamp=power*own*FIRE*smoothstep(12.5,17.,d)*smoothstep(-.01,.13,gl_FragCoord.y/resolution.y);
 }
 gl_FragColor=sent(c,lamp,wp);
#ifdef MARGIN
 gl_FragColor.a=keep;
#endif
}`,
  };
  // The margin uses alpha for how much of it is there; the slabs use it for how much of their light is the sky's.
  const group = new THREE.Group(), mirrors = [], make = (index, defines, order, more) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', at); g.setAttribute('kind', kinds); g.setIndex(index);
    const mesh = new THREE.Mesh(g, material({ ...options, defines, ...more })); mesh.frustumCulled = false; mesh.renderOrder = order; group.add(mesh);
    // Only the slabs hold water still enough for the picture to be seen in it.
    // Only the aprons have anything tall beside them, so the frame is told of a ball round those and draws no reflections elsewhere.
    if (defines.MARGIN) return; g.boundingSphere = new THREE.Sphere(V3(280, 0, -1010), 270); const mirror = material({ ...options, defines: { ...defines, MIRROR: 1 } }); mirror.fragmentShader = SURFACE + mirror.fragmentShader; mirrors.push([mesh, mirror]);
  };
  make(margin, { MARGIN: 1 }, 2.2, { alphaToCoverage: true }); make(slabs, {}, 2.21);
  scene.add(group); return { group, mirrors, uniforms: options.uniforms };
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
    fragmentShader: `varying vec3 wp;varying float up,tone;void main(){vec3 c=mix(vec3(.085,.080,.034),mix(vec3(.135,.130,.054),vec3(.230,.185,.092),tone),up);gl_FragColor=vec4(air(c*fill(vec3(0.,1.,0.))*1.8*mix(.70,1.,up),wp),1.);}`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 2.4; scene.add(mesh);
  const [x, z, size] = place.verge;
  return { mesh, update(eye) { mesh.visible = eye.y < 90 && eye.x > x - 90 && eye.z > z - 90 && eye.x < x + size + 90 && eye.z < z + size + 90; } };
}
