// The airfield underfoot: wet concrete, its worn margin, and the grass that stands beside it.
import * as THREE from '../../vendor/three.module.js';
import { material, seeded } from './glsl.js';
import { PAVING } from './paving.js';
import { SURFACE } from '../shared/finish/frame/frame.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function buildPavement(scene, place, verge, paving, baked = null, alone = true) {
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
      ...paving.uniforms, verge: { value: verge }, yard: { value: V3(...place.verge) }, fires: { value: [V3(0, 1e5, 0), V3(0, 1e5, 0)] }, power: { value: 0 }, aft: { value: V3(0, 0, 1) }, yardside: { value: new THREE.Vector4(280, 0, -1010, 270) }, under: { value: baked }, jet: { value: new THREE.Vector4(0, 1e5, 0, 0) },
    },
    vertexShader: 'attribute float kind;varying vec3 wp;varying float k;void main(){wp=position;k=kind;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 wp;varying float k;uniform sampler2D verge;uniform vec3 fires[2],yard,aft;uniform float power;uniform vec4 yardside,jet;uniform sampler2D under;
const float FIRE=4.0;
${PAVING}
void main(){
 vec3 V=wp-cameraPosition;float d=length(V);V/=d;float fx=d*pixel,fz=fx/max(.02,-V.y),detail=sat(1.6-fz*1.2),fine=sat(1.5-fz*14.);
 // On the slabs these two only stir the water's face, so the coarse of them is enough.
 float n1=fbmOver(wp.xz*.075,k>.5?4:2,fz*.075),n2=fbmOver(wp.xz*(k>.5&&abs(wp.x-11.)<44.?vec2(.62,.15):vec2(.62,.47))+9.,k>.5?5:3,fz*.6);
 // Slopes are taken before anything branches: inside a branch they are undefined along its edge.
 vec3 ax=dFdx(wp),ay=dFdy(wp),t=vec3(0.),m=vec3(0.);bool slabs=k<.5;if(slabs)paving(wp.xz,ax.xz,ay.xz,fx,fz,t,m);
 float h=m.r*.08;vec2 e=vec2(dFdx(h),dFdy(h));
 vec3 c;vec2 tilt=vec2(0.);float film,pool,rough,edge=0.,grit=0.,paint=0.,seam=0.,shine=0.,mirror_=0.,speckle_=0.,water=-1.,core=0.;
 // On the aprons, from here on, the water stands flatter and mirrors more plainly than on the runway.
 float parked=smoothstep(75.,105.,wp.x),away=smoothstep(45.,130.,d);
 if(slabs){
  c=lin(t);float grey=dot(c,vec3(.25,.6,.15));paint=smoothstep(.24,mix(.42,.32,away),grey);
  // Slabs a shade apart when dry are well apart when wet.
  c*=mix(clamp(pow(grey/.16,1.1),.4,1.7)*.78,mix(1.05,1.75,away),paint);c=mix(c,max(c,vec3(.50,.47,.42)*sat(grey*3.2)),paint*away);
  // The slab is the unit of wetness: each has its own level of film and its own lean, and neighbours give back different sky.
  vec2 on=vec2((wp.x-10.541)+(wp.z+391.275)*.00105,-391.275-wp.z),on_=on,bay=vec2(6.375,5.1);if(abs(on.x)>19.2||on.y<0.||on.y>1449.5){on=wp.xz;bay=vec2(6.1);}else if(on.y>260.&&on.y<929.)bay=vec2(3.1875,17.);
  vec2 g=on/bay,id=floor(g),part=(.5-abs(fract(g)-.5))*bay;float far=sat(1.35-fz/bay.y*.55),h0=hash(id+.5)-.5,h1=hash(id+61.3)-.5,h2=hash(id+113.7)-.5,group=noise(floor(g/vec2(2.,3.))*.77+3.);
  // How much of the ground one pixel takes, across the field and along it.
  vec2 span_=vec2(length(vec2(ax.x,ay.x)),length(vec2(ax.z,ay.z)));float level,thread=0.,speckle=0.,lane=.35;
  if(abs(on_.x)<23.5&&on_.y>-125.&&on_.y<1560.){
   // On the runway the wheels have worn a shallow track either side of the middle, and water stands there. It keeps to the
   // concrete: long pools combed into fibres by wheels and wind, thin bright threads along the joints that run up the runway,
   // and a bank of it held against a joint that runs across, which cuts it off straight. Nothing here bends, or the far end wriggles.
   float a=abs(on_.x),side=step(0.,on_.x),bank=on_.y>260.&&on_.y<929.?34.:25.5,row=on_.y/bank,ir=floor(row),past=(row-ir)*bank;
   bool pad=on_.y<45.9;float worn_=pad?0.:1.,close_=smoothstep(20.,85.,d);lane=(exp(-pow((a-9.7)/3.8,2.))+(.36+.18*side)*exp(-pow((a-16.6)/2.6,2.)))*worn_+(1.-worn_)*.77*(1.-smoothstep(20.,23.5,a));
   vec3 block=vec3(hash(vec2(ir+.5,floor(on_.x/6.375)+3.1)),hash(vec2(ir+17.3,floor(on_.x/6.375)+8.7)),hash(vec2(ir+41.9,side*3.+1.3)));float seen=sat(1.5-span_.y/bank*2.);
   float dam=smoothstep(.30,1.,block.x)*(.55+.45*noise(vec2(on_.x*.9,ir*3.7)))*exp(-past/(1.+6.*block.y))*smoothstep(0.,.05+span_.y*.6,past)*smoothstep(4.6,7.,a)*(1.-smoothstep(19.,21.5,a));
   float slit=.18+span_.y*.6,cut=(1.-smoothstep(slit*.4,slit,min(past,bank-past)))*min(1.,.4/slit)*(.4+.6*block.z);
   // On the pad before the threshold nothing has run up and down: there it lies slab by slab, each a little its own way, in torn patches.
   vec2 s0=pad?vec2(.09,.14):vec2(.17,.043),s1=pad?vec2(.26,.44):vec2(.66,.15),s2=pad?vec2(.75,1.25):vec2(1.9,.036);
   vec2 lie=pad?on_+vec2(h1,h2)*5.+40.:on_;float sheet=fbmOver(lie*s0+31.,4,max(span_.x*s0.x,span_.y*s0.y)),torn=fbmOver(lie*s1+7.,4,max(span_.x*s1.x,span_.y*s1.y)),comb=fbmOver(on_*s2+51.,3,max(span_.x*s2.x,span_.y*s2.y));
   // The threads. They lie on the joints, or half way between two, and each is broken by its own noise.
   float q=on_.x/3.1875+.05*noise(vec2(on_.y*.021,5.5)),line=floor(q+.5),off=abs(q-line)*3.1875,rank=abs(line),share=(rank<1.5?0.:rank<2.5?.55:rank<4.5?.9:rank<5.5?.6:rank<6.5?.55:0.)*(.75+.5*hash(vec2(line,3.7)))*worn_;
   float carry=noise(vec2(on_.y*.034,line*7.7+2.)),bead=noise(vec2(on_.y*.17,line*3.3+9.))+.5*noise(vec2(on_.y*.61,line*5.1+2.)),wide=.09+.20*sat(.5+carry+.5*bead),w_=wide+span_.x*.6;
   thread=share*(1.-smoothstep(w_*.35,w_,off))*min(1.,wide*1.7/w_)*smoothstep(-.25,.65,carry+.7*bead+.7*(share-.7))*mix(.45,1.,close_);
   float dry_=.38*smoothstep(560.,820.,on_.y)+(pad?0.:.42*(1.-smoothstep(82.,98.,on_.y)));
   float stand=.86*lane-.10+.74*sheet+mix(.62,.42,close_)*torn+(.30+.72*lane)*(pad?.55:mix(.78,1.,close_))*comb+mix(.45,1.05,close_)*dam-.55*cut+.34*(block.z-.5)*seen*smoothstep(3.,7.,a)+(pad?.52*h1*far:0.)+.30*(m.b-.42)+far*.14*h0-dry_;
   // Close to, a pool has an edge, frayed by the grain of the concrete; from a distance it goes over by degrees.
   if(close_<1.)stand+=(1.-close_)*.10*(noise(on_*vec2(2.7,.9))+.35*noise(on_*vec2(8.3,2.9)))*sat(1.4-span_.y*2.);
   float soft=mix(.42,1.,close_);
   water=(.30-.42*min(dry_,.4))*smoothstep(-.40,.25,stand)+.40*smoothstep(.49-.31*soft,.49+.31*soft,stand)+.30*smoothstep(.62,1.1,stand);core=smoothstep(.72-.12*soft,.72+.58*soft,stand);speckle=.6*torn+.5*comb;
   thread*=1.-dry_*1.6;water=max(water-.12*cut,.80*thread);core=max(core,.72*thread);
   level=.20+.10*smoothstep(-.5,.1,stand)+.34*water;
  }else{
  // Water is dragged down the field by wheels and wind, in torn threads a few metres long, never in one long band.
  vec2 way=on+vec2(noise(on*.12+5.),noise(on*.10+45.))*.5+vec2(h1*9.,h0*30.)*far*.35;thread=fbmOver(way*vec2(.36,.075),6,max(fx*.36,fz*.075));speckle=fbmOver(way*vec2(1.9,.8)+9.,4,max(fx*1.9,fz*.8));
  level=m.b+far*(.07*h0+.09*group)+.17*thread+.05*speckle+.09*(lane-.45);
  }
  film=sat(level*1.9+.05);
  // Round each pool a wide margin only darkens; the mirror comes in over it slowly, and is uneven all the way through.
  shine=smoothstep(.27,.58,level);pool=smoothstep(.485,.575,m.b+.045*speckle+.03*thread);pool=max(pool,parked*smoothstep(.47,.55,level));mirror_=clamp(.72+.58*thread+.28*speckle+.20*h1*far+.25*(lane-.4),.22,1.35);
  if(water>=0.){shine=water;pool=core*.85;mirror_=mix(.62+.22*speckle+.16*h1*far,1.08+.30*speckle,water);}
  float grain=fine>0.?noise(wp.xz*23.)*fine+.6*noise(wp.xz*61.)*sat(1.5-fz*40.):0.;c*=1.+.16*grain;
  c*=(1.-mix(.55,.20,paint)*smoothstep(.12,.42,level))*(1.+.15*h2*far);rough=mix(.34,.10,shine)*(1.+.2*grain);speckle_=speckle+(water<0.?.5*grain:0.);
  // A joint is open and lets the water down.
  // No two are open alike: a third are nearly closed, the ones across are weaker, and water lies over most of them.
  vec2 wide_=.014+span_*.65,open2=(1.-smoothstep(wide_*.35,wide_,part))*min(vec2(1.),.055/wide_)*vec2(hash(vec2(floor(g.x+.5),id.y)+7.3),hash(vec2(id.x,floor(g.y+.5))+91.7)*.7);
  seam=max((1.-smoothstep(.30,.46,m.g))*(1.-paint)*.6,max(open2.x,open2.y))*(1.-.85*max(pool,max(water,0.)));
  tilt=vec2(h1,h2)*.022*far*(1.-pool*.8);
  // The film lies over the slabs' own relief, which tips it a little one way or the other.
  if(detail>0.){float q=ax.x*ay.z-ay.x*ax.z;if(abs(q)>1e-9)tilt+=clamp(vec2(e.x*ay.z-e.y*ax.z,e.y*ax.x-e.x*ay.x)/q,-.10,.10)*detail*(1.-pool);}
 }else{
  // Broken asphalt giving way to gravel, mud and then grass, with water in its ruts.
  edge=textureLod(verge,(wp.xz-yard.xy)/yard.z,0.).r*40.;float n0=fbmOver(wp.xz*.017+4.,3,fz*.017);
  grit=noise(wp.xz*9.)*sat(1.5-fz*5.)+.7*noise(wp.xz*21.)*fine;vec2 bay=abs(fract(wp.xz/vec2(3.9,7.5)+.5)-.5)*vec2(3.9,7.5);vec2 wide_=.035+vec2(length(vec2(ax.x,ay.x)),length(vec2(ax.z,ay.z)))*.7,at_=floor(wp.xz/vec2(3.9,7.5)+.5),crack=(1.-smoothstep(wide_*.3,wide_,bay+.02*n2))*min(vec2(1.),.07/wide_)*vec2(hash(vec2(at_.x,floor(wp.z/7.5))+3.7),hash(vec2(floor(wp.x/3.9),at_.y)+51.3));float open_=max(crack.x,crack.y)*sat(1.5-fz*3.),worn=smoothstep(2.6,6.2,edge+1.8*n2+1.6*n1),slab=hash(floor(wp.xz/vec2(3.9,7.5)+.5));
  c=mix(vec3(.074,.073,.071)*(.78+.44*slab),vec3(.070,.058,.036),worn)*(1.+.42*n2+.36*grit);c=mix(c,vec3(.020,.024,.012),open_*(1.-worn*.6)*.85);seam=open_;
  film=sat(.62+.5*n0+.5*n1+.3*n2-.05*edge);pool=smoothstep(.40,.46+fz*.02,.55*n1+.55*n0+.35*n2-.02*edge);c*=mix(1.,.55,film);rough=mix(.45,.16,film);shine=smoothstep(.45,1.,film+.35*n2+.45*(slab-.5))*(1.-.7*worn)*1.05;mirror_=clamp(.6+.6*n2+.4*n1,.15,1.1);
 }
 // Grass and mud close over the outer margin in tongues.
 float keep=k>.5?sat((7.2-edge+2.6*n1+2.4*n2+.5*grit)/max(.35,fz*1.2)):1.;if(keep<.02)discard;
 // The surface itself, under whatever the map says of the place. Its painted page is as fine as the grain that shows from
 // the air, so the mean of the set is enough.
 int what=k>.5?MAT_ASPHALT:MAT_CONCRETE;Surface own_=matOver(matMean(what),what,min(c,vec3(.95)),mix(.62,.9,sat(rough*2.)));
 // The level is made up on the light and not on the colour, where bright paint would run into white and lose its wear.
 vec3 lift=mix(vec3(2.05),mix(2.3,5.6,away)*vec3(1.30,1.,.90),paint);
 // Close behind the fires paint shines no more than the wet it lies in, or a white line stands between their two streaks.
 float heat=0.;if(power>.01){vec3 q=.5*(fires[0]+fires[1])+aft*11.-wp;heat=power*exp(-dot(q,q)/220.);lift*=mix(1.,min(1.,.085/max(.01,dot(own_.base,vec3(.25,.6,.15)))),power*exp(-dot(q,q)/900.-dot(q.xz,vec2(aft.z,-aft.x))*dot(q.xz,vec2(aft.z,-aft.x))/40.));}
 vec3 up=vec3(0.,1.,0.);
 // What the water gives back: the sky, drawn out by the roughness of the film and gathering to a mirror where water stands.
 rough=mix(rough,.02,pool);
 vec3 N=vec3(0.,1.,0.);N.xz-=tilt;N.xz+=vec2(n2,n1)*.012*(1.-pool)+vec2(noise(wp.xz*2.1+time*.35),noise(wp.xz*2.1+40.-time*.3))*.004*pool*detail;N=normalize(N);
 float cosine=max(.02,-dot(V,N)),gloss=mix(.50,1.,shine)*mirror_*(1.-.60*seam)*mix(1.,.55,paint),still=mix(.16,.03,parked),sleek=clamp(mix(mix(.16+.42*rough,.10+.30*rough,parked),still,pool),.03,1.);
 // Standing water on the runway is ruffled, so it takes a patch of sky and never one bright gap in the cloud.
 vec2 split_=daySplit(cosine,sleek);float F=min(1.,(.022*split_.x+split_.y)*gloss*1.55);
// How much of the pixel is sky laid on. What puts a reflection in its place has to take out as much, so both read it here.
 float laid_=min(1.,F*1.5);
#ifdef MIRROR
 if(keep<.5||wp.x<90.)discard;gl_FragColor=frameSurface(N,sleek,laid_*(1.-smoothstep(yardside.w+90.,yardside.w+200.,distance(cameraPosition,yardside.xyz))));return;
#endif
 float covered=own_.occ;
#ifdef BAKED
 // The shade under the aircraft is a picture of it, softer as it climbs. Where the card measures what stands near as well, its
 // measure is too thin under a high belly, and the picture is laid over it while the wheels are on the ground or nearly so.
 {vec2 q=wp.xz-jet.xz;float cs=cos(jet.w),sn=sin(jet.w);q=vec2(q.x*cs+q.y*sn,-q.x*sn+q.y*cs)/22.+.5;
  if(jet.y<30.&&min(min(q.x,q.y),min(1.-q.x,1.-q.y))>0.){vec3 u=textureLod(under,q,log2(max(1.,fz*float(textureSize(under,0).x)/22.))).rgb;covered*=1.-mix(u.g*.86,u.b*.82,sat((jet.y-1.6)/5.))*exp(-max(0.,jet.y-1.6)/7.)*SHADED;}}
#endif
 DayLight dry=dayLight(own_.base,up,up,-V,matRough(own_),0.,own_.occ),over=dayLight(vec3(0.),N,up,-V,sleek,0.,1.);
 vec3 s=over.specular/max(1e-4,.04*split_.x+split_.y);
 // A film seen at a low angle leans its facets towards the eye's far side, so it takes in the bright sky lying low. Not on the
 // aprons: they mirror the plain sky with its own colours, and buildings stand in it.
 vec3 R=reflect(V,N),band=skyAt(normalize(vec3(R.x,length(R.xz)*.05,R.z)),5.4);band=mix(vec3(dot(band,vec3(.25,.6,.15)))*vec3(.95,1.,1.08),band,.35);
 s=mix(s,max(s,band),.55*(1.-parked)*(1.-smoothstep(.06,.55,cosine)));
 // Where water stands, or lies in the lanes the wheels keep smooth, it gives back the low sky at its full range, and those few
 // places are far brighter than the damp concrete round them.
 float bright_=water>=0.?(.34*water+.50*core)*(1.+.7*speckle_)*(1.-.6*paint)*mix(.22,1.,smoothstep(22.,120.,d))*mix(1.,.16,smoothstep(.07,.42,cosine)):(1.-parked)*(1.-paint*.6)*smoothstep(.84,1.16,mirror_*mix(.72,1.12,max(shine*.8,pool))+.16*speckle_)*max(shine*.75,pool)*mix(.30,1.,smoothstep(35.,170.,d));
 s*=1.+1.9*bright_*vec3(1.09,1.,.88);
 c=(dry.diffuse*lift+dry.specular*.35*(1.-film))*(1.-F)+s*laid_;c*=covered/max(1e-3,own_.occ);
 c*=1.-.24*seam*(1.-paint);
 vec3 lamp=vec3(0.);float wet=max(film*.8,pool);
 // Reheat on the wet. Every facet that stands halfway between the eye and the fire returns it, so each pipe lays its own
 // streak: long towards the eye and narrow across, bright and close in standing water, wide and dim on the damp skin,
 // cut where a joint is open. The flame behind the pipe is a fainter lamp of the same kind.
 if(power>.01){
  // On the runway it gathers in the same fibres and torn patches as the water, so that it breaks up along them even on the damp strip in the middle.
  float held=water>=0.?sat(pool+.55*smoothstep(-.08,.40,speckle_)):pool;
  float lie=clamp(wet*1.1,.25,1.);float pale=dot(own_.base,vec3(.25,.6,.15)),c0=1.6*pale/sqrt(1.+pale*pale/.00028);vec3 E=-V,own=vec3(0.);
  // The film is never flat: a fine ripple, combed across the streak by the blast, breaks it into glints.
  vec2 ripple=(vec2(noise(wp.xz*vec2(2.3,3.7)+vec2(0.,time*7.)),noise(wp.xz*vec2(2.9,4.6)+vec2(time*3.,time*11.)))*sat(1.5-fz*4.)+.6*vec2(noise(wp.xz*vec2(9.,12.)),noise(wp.xz*vec2(11.,14.)+time*9.))*fine)*mix(.024,.030,pool);
  for(int i=0;i<2;i++)for(int j=0;j<3;j++){
   float far=float(j);vec3 q=fires[i]+aft*(far*2.3+.2)-wp;float r2=dot(q,q),r=sqrt(r2);vec3 L=q/r,H=normalize(E+L);
   vec2 flat_=cameraPosition.xz-fires[i].xz,axis=flat_/max(1.,length(flat_)),side=vec2(-axis.y,axis.x),lean=H.xz/max(.08,H.y)+tilt*(1.-pool)*.8+ripple;
   vec2 v=vec2(dot(lean,side),dot(lean,axis));float bulb=.40/r*.5;
   vec2 tight=vec2(.016+bulb,.060+bulb),loose=vec2(.048+bulb,.21+bulb);vec2 a_=v/tight,b_=v/loose;
   float sharp=1./pow(1.+dot(a_,a_),2.),broad=1./pow(1.+dot(b_,b_),2.),facing=.12+.88*pow(1.-sat(dot(E,H)),2.);
   float give=j==0?1.:j==1?.30:.12;
   own+=give*facing*(mix(.62*lie,1.6,held)*sharp+.46*lie*broad)*(.45+.55*mirror_)*(1.-.8*seam)*(1.-mix(.55,0.,min(1.,heat*2.5))*paint)*mix(vec3(1.,.245,.080),vec3(1.,.42,.19),sat(sharp*held*1.6-.6));
   if(j<2){
    // On the dry the light of the fire itself, which goes no wider than the tail. Paint takes little more of it than the
    // concrete beside it, whatever its colour, or a white or yellow line becomes a third streak.
    float wide=dot(q.xz,side);own+=give*vec3(1.,.27,.035)*c0*1.75*max(.05,L.y)/(1.+r2*.11+wide*wide*.10);}
  }
  // Towards the eye the streak breaks up and is gone before the foot of the picture.
  lamp=power*own*FIRE*smoothstep(8.,14.,d)*smoothstep(-.03,.07,gl_FragCoord.y/resolution.y);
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
    const mesh = new THREE.Mesh(g, material({ ...options, defines: { ...defines, ...(baked && { BAKED: 1, SHADED: alone ? '1.' : '(.80*(1.-smoothstep(1.8,4.5,jet.y)))' }) }, ...more })); mesh.frustumCulled = false; mesh.renderOrder = order; group.add(mesh);
    // Only the slabs hold water still enough for the picture to be seen in it.
    // Only the aprons have anything tall beside them, so the frame is told of a ball round those and draws no reflections elsewhere.
    if (defines.MARGIN) return; g.boundingSphere = new THREE.Sphere(V3(280, 0, -1010), 270); const mirror = material({ ...options, defines: { ...defines, MIRROR: 1 } }); mirror.fragmentShader = SURFACE + mirror.fragmentShader; mirrors.push([mesh, mirror]);
  };
  make(margin, { MARGIN: 1 }, 2.2, { alphaToCoverage: true }); make(slabs, {}, 2.21);
  scene.add(group); return { group, mirrors, uniforms: options.uniforms };
}

// Grass on the airfield, near the eye only: a square of tussocks that wraps round the camera as it moves, each
// one keeping its place in the world. The map of distances from the pavement keeps it off the concrete.
export function buildGrass(scene, place, verge, { count = 48000, span = 96 } = {}) {
  const random = seeded(31), p = [], tip = [], index = [];
  for (let b = 0; b < 7; b++) {
    const a = random() * 6.283, r = .04 + .30 * random(), lean = .22 + .50 * random(), h = .55 + .45 * random(), w = .022 + .014 * random(), t = random() * 6.283, x = Math.cos(a) * r, z = Math.sin(a) * r, dx = Math.cos(t) * w, dz = Math.sin(t) * w, s = p.length / 3;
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
 float clump=clamp(.55+.9*noise(o*.16)+.5*noise(o*.043),0.,1.);float size=(.24+.46*seat.z*seat.z)*clump*smoothstep(7.4,10.,edge+2.*(seat.w-.5))*(1.-smoothstep(span*.34,span*.5,d));
 float c=cos(seat.w*44.),s=sin(seat.w*44.);vec3 q=position;q.xz=mat2(c,s,-s,c)*q.xz*(1.+.8*seat.z);
 // A blade narrower than a pixel is drawn a pixel wide.
 q.xz*=max(1.,d*pixel/.055);q.x+=tip*tip*(.22+.10*sin(time*1.7+o.x*.21+o.y*.13));
 wp=vec3(o.x,-.06,o.y)+q*size*vec3(1.6,1.,1.6);up=tip;tone=seat.z*.5+seat.w*.5;gl_Position=size<.01?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader: `varying vec3 wp;varying float up,tone;void main(){vec3 c=mix(vec3(.084,.073,.038),mix(vec3(.100,.090,.043),vec3(.158,.134,.073),tone*tone),up);gl_FragColor=vec4(air(c*vec3(1.12,1.,.82)*fill(vec3(0.,1.,0.))*2.75*mix(.62,1.,up),wp),1.);}`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 2.4; scene.add(mesh);
  const [x, z, size] = place.verge;
  return { mesh, update(eye) { mesh.visible = eye.y < 90 && eye.x > x - 90 && eye.z > z - 90 && eye.x < x + size + 90 && eye.z < z + size + 90; } };
}
