// The painted island: a quadtree of tiles, each with its own heights and its own picture, fetched as the
// view needs them. A tile stays on screen until every tile that replaces it has arrived.
import * as THREE from '../../vendor/three.module.js';
import { GRANITE, SHORE, material } from './glsl.js';
import { Refused } from './refused.js';

const N = 65, X0 = -7000, Z0 = -14000, SPAN = 20000;

const VERTEX = `
attribute float h;varying vec3 wp;varying vec2 uvp;uniform vec3 place;
void main(){uvp=position.xz;wp=vec3(place.x+position.x*place.z,h,place.y+position.z*place.z);gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`;
export const LAMPLIGHT = `uniform sampler2D luxMap,luxTint;uniform highp usampler2D luxIndex;uniform vec4 luxBox;
// What the lamps throw on the ground here, in lux, and its colour: pages of 62 texels that carry their neighbours' border.
vec3 lamplight(vec2 p){
 vec2 u=(p-luxBox.xy)/luxBox.z,page=floor(u/62.);ivec2 n=ivec2(page),size=textureSize(luxIndex,0);if(n.x<0||n.y<0||n.x>=size.x||n.y>=size.y)return vec3(0.);
 uint k=texelFetch(luxIndex,n,0).r;if(k==65535u)return vec3(0.);
 vec2 at=vec2(float(k%32u),float(k/32u))*64.+u-page*62.+1.;float lux=textureLod(luxMap,at/vec2(textureSize(luxMap,0)),0.).r;
 float t=textureLod(luxTint,(p-luxBox.xy)/(32.*vec2(textureSize(luxTint,0))),0.).r*3.;
 return lux*(t<1.?mix(vec3(1.,.50,.13),vec3(1.,.70,.38),t):t<2.?mix(vec3(1.,.70,.38),vec3(1.,.81,.57),t-1.):mix(vec3(1.,.81,.57),vec3(1.,.92,.82),t-2.));}
`;
const FRAGMENT = GRANITE + SHORE + LAMPLIGHT + `
varying vec3 wp;varying vec2 uvp;uniform sampler2D map,lanes;uniform vec4 lanesBox;uniform vec3 place;
// The paint carries its own light, warm from the gaps in the cloud and cool from the rest. This is how bright the evening is.
const float DAY=.62;
// How high the tussocks stand here, 0 to 1.
float tuft(vec2 p){return .46+.34*noise(p*1.35)+.30*noise(p*3.7+9.);}
void main(){
 float d=distance(wp,cameraPosition),tall=cameraPosition.y-wp.y;
 // Far off the paint is read a little softly, so that walls and furrows give way to the ground they divide.
 vec4 t=texture2D(map,mix(vec2(.5/512.),vec2(511.5/512.),uvp),1.3*smoothstep(500.,1800.,d));vec3 c=lin(t.rgb)*DAY;float wet=t.a;
 // The slope is taken here, before anything branches: taken inside a branch it is undefined along the branch's own edge.
 vec3 qx=dFdx(wp),qy=dFdy(wp),slope=cross(qx,qy);slope=dot(slope,slope)>0.?normalize(slope):vec3(0.,1.,0.);if(slope.y<0.)slope=-slope;
 vec3 V=(wp-cameraPosition)/d;float foot=d*pixel/sqrt(max(.02,-V.y));
 // The ground ends in a torn line at the water, not along the straight sides of its own triangles.
 if(wp.y<SEA+1.6&&foot<.45){vec3 sh=shoreAt(wp.xz);if(sh.y>.3&&sh.z>.02&&wp.y-SEA<.55+.75*noise(wp.xz*.21)+.45*noise(wp.xz*.73+5.)+.25*noise(wp.xz*2.3))discard;}
 float texel=place.z/512.;vec3 n=vec3(0,1,0);
 // Paint with little colour in it is rock, and paint with a lot is something growing.
 float chroma=1.-c.b/max(.0001,c.r),rock=(1.-smoothstep(.34,.52,chroma))*step(-1.5,wp.y-SEA),grown=smoothstep(.50,.66,chroma)*(1.-smoothstep(.2,.6,wet));
 if(rock>0.&&foot<2.4&&wp.y<SEA+70.){vec3 sh=shoreAt(wp.xz);rock*=smoothstep(-95.,-45.,sh.x)*smoothstep(.15,.5,sh.y);}else rock=0.;
 if(rock>0.){
  vec3 m=normalize(slope+vec3(0.,.25,0.));vec4 r=granite(wp,m,foot);
  // The paint still says how much light gets into each hollow.
  float open_=clamp(pow(dot(c,vec3(.3,.6,.1))/mix(.050,.0045,1.-smoothstep(2.,6.5,wp.y-SEA)),.5),.45,1.25);
  // The wet top of a block takes a cool sheen of the sky, and its sides do not, which is what parts it from the next one.
  float sheen=pow(sat(m.y),6.)*(.25+.75*r.a)*(1.-smoothstep(.12,.9,foot));
  float k=rock*(1.-smoothstep(1.2,2.4,foot));c=mix(c,(r.rgb*1.6+vec3(.050,.058,.070)*sheen)*fill(m)*open_,k);wet=mix(wet,max(wet*.6,r.a*.85),k);n=normalize(mix(n,m,k*.75));
 }
 // Paving is painted grey or a little blue; everything that grows, and soil and sand, is warmer.
 float made=smoothstep(.80,.93,c.b/max(.0001,c.r))*(1.-rock)*(1.-smoothstep(.75,.95,wet));
 // Farmed ground is painted a duller olive than heath, nearer grey: read over a few metres, so that a field is one thing.
 vec3 wide_=lin(texture2D(map,mix(vec2(.5/512.),vec2(511.5/512.),uvp),3.).rgb);float share=wide_.b/max(.0001,wide_.r),field=smoothstep(.35,.43,share)*(1.-smoothstep(.57,.68,share))*smoothstep(.77,.84,wide_.g/max(.0001,wide_.r))*(1.-made)*(1.-rock);
 // Seen from far off the banks round the fields sink into the ground they divide.
 c=mix(c,wide_*DAY,.65*field*smoothstep(350.,1400.,d));grown=max(grown,field*(1.-smoothstep(.2,.6,wet)));
 // Grass stands in tussocks. The eye's ray is followed down through them, so that each hides the foot of the one behind it: pale at
 // the tips, dark in the gaps. Lying flat on the ground the same pattern is drawn out into smears.
 if(grown>0.&&foot<.55){
  float s=0.,close=sat(1.6-foot*14.);
  if(close>0.){
   vec2 run=V.xz/max(.10,-V.y)*.34;float h=0.,at=1.;
   for(int i=0;i<5;i++){at=1.-(float(i)+.5)/5.;h=tuft(wp.xz-run*at);if(h>at)break;}
   s=(sat(h+.13*noise((wp.xz-run*at)*11.+31.))-.42)*1.6*close;
  }
  if(foot<.5)s+=.42*noise(wp.xz*.62+3.)*sat(1.5-foot*3.)*(1.-.5*close);if(close<1.&&foot<.3)s+=.30*noise(wp.xz*2.1)*sat(1.5-foot*5.)*(1.-close);
  s*=grown;c*=max(.32,1.+.80*min(s,s*.6+.08));c=mix(c,c*vec3(1.13,1.08,1.02)+vec3(.003,.003,.002),sat(s*1.1));
 }
 // Under the size of a painted pixel the ground goes on in noise, down to the size of a screen pixel.
 if(d<1400.){
  // Close to, the ground is one of the surface sets, picked by the painted colour round about: turf, heath, bare sand or a
  // made surface. Rock is drawn above, and has no set of its own. The paint keeps its colour and its light, and the set gives it grain, pits and tufts.
  if(laid>.5&&d*pixel<.07){
   vec3 wide=textureLod(map,mix(vec2(.5/512.),vec2(511.5/512.),uvp),max(0.,log2(1.6/texel))).rgb;float lead=max(wide.r,max(wide.g,wide.b)),green=(wide.g-wide.r)/lead,dull=1.-min(wide.r,min(wide.g,wide.b))/lead;
   // On a steep face the set is laid from the side it looks to.
   vec3 w=abs(slope);bool ax=w.x>w.y&&w.x>w.z,az=!ax&&w.z>w.y;vec2 at=ax?wp.zy:az?wp.xy:wp.xz,ux=ax?qx.zy:az?qx.xy:qx.xz,uy=ax?qy.zy:az?qy.xy:qy.xz;
   int what=made>.5?MAT_ASPHALT:wp.y<SEA+9.&&lead>.36&&green<.0?MAT_SAND:MAT_GRASS;
   bool stone=wp.y<SEA+45.&&(w.y<.72||dull<.30&&w.y<.97);Surface s=matMean(what);
   if(stone);else if(what==MAT_GRASS){float k=1.-smoothstep(-.03,.05,green+.03*noise(wp.xz*.21));if(k<1.)s=matAt(MAT_GRASS,at,ux,uy,vec3(1,0,0),vec3(0,0,1));if(k>0.){Surface b=matAt(MAT_HEATH,at,ux,uy,vec3(1,0,0),vec3(0,0,1));b.base*=MAT_MEAN[MAT_GRASS].rgb/MAT_MEAN[MAT_HEATH].rgb;s=matBlend(s,b,k);}}
   else s=matAt(what,at,ux,uy,vec3(1,0,0),vec3(0,0,1));
   float dry=1.-smoothstep(.3,.8,wet);vec3 tone=clamp(s.base/MAT_MEAN[what].rgb,.15,4.)*dayFall(matNormal(s,n))/dayFall(n)*s.occ/MAT_WET[what].y;
   c*=mix(vec3(1.),tone,stone?0.:(1.-rock)*dry*(1.-smoothstep(.035,.07,d*pixel))*(what==MAT_GRASS?.75:1.));
  }
  if(foot<texel*1.3){
  vec2 p=wp.xz;float s=0.,a=.60,w=texel*2.2;
  for(int i=0;i<6;i++){float k=sat(1.6-2.2*foot/w);if(k<=0.||laid>.5&&w<.06)break;s+=a*k*noise(p/w+float(i)*9.7);w*=.47;a*=.88;}
  s*=mix(1.,.4,max(grown*(1.-smoothstep(.2,.55,foot)),rock))*(1.-.88*made);c*=max(.25,1.+s*(1.-.75*wet));c*=mix(vec3(1),vec3(1.06,1.,.90),sat(s));
  // Reeds and mud break the edge of standing water.
  if(wet>.04&&wet<.96&&rock<1.&&made<1.)wet=sat(wet+(.34*noise(p*.55+3.)*sat(1.5-foot*1.3)+.20*noise(p*2.1)*sat(1.5-foot*5.))*(1.-abs(2.*wet-1.))*(1.-made)*(1.-rock));
  if(wet>.05){n.xz+=vec2(noise(p*1.7+time*.6),noise(p*1.7+31.-time*.5))*.010*wet;n=normalize(n);}}
 }
 // Roads close to: the map says how far across the nearest one a point lies, and everything else is drawn at the pixel's size.
 vec2 lane=(wp.xz-lanesBox.xy)/lanesBox.zw;
 if(lanesBox.z>1.&&d<330.&&min(min(lane.x,lane.y),min(1.-lane.x,1.-lane.y))>0.){
  vec2 t2=textureLod(lanes,lane,0.).rg;float kind=texelFetch(lanes,ivec2(lane*vec2(textureSize(lanes,0))),0).g*255.;
  // Halfway between two roads the map turns from one to the other, and the values between them belong to neither.
  ivec2 o_=ivec2(floor(lane*vec2(textureSize(lanes,0))-.5));vec4 round_=255.*vec4(texelFetch(lanes,o_,0).r,texelFetch(lanes,o_+ivec2(1,0),0).r,texelFetch(lanes,o_+ivec2(0,1),0).r,texelFetch(lanes,o_+1,0).r);if(max(max(round_.x,round_.y),max(round_.z,round_.w))-min(min(round_.x,round_.y),min(round_.z,round_.w))>28.)kind=0.;
  if(kind>1.){
   bool track=kind>127.5;float hw=mod(kind,128.)*.05,a=abs(t2.r*255.-128.)*.1,e0=noise(wp.xz*.55),e1=noise(wp.xz*2.3+7.),e2=foot<.12?noise(wp.xz*9.):0.,soft=.05+foot*.8,near=1.-smoothstep(170.,320.,d);
   float grit=foot<.05?noise(wp.xz*47.)*sat(1.6-foot*32.)+.6*noise(wp.xz*19.):foot<.2?.5*noise(wp.xz*13.):0.;
   vec3 r;float w2,on;
   if(track){
    // Two ruts, grass between them, and mud at the sides.
    float rut=exp(-pow((a-.82)/.30,2.)),crown=exp(-pow(a/.36,2.))*(.5+.5*e0);on=1.-smoothstep(hw-.2-soft,hw+.25+soft,a+.35*e0+.22*e1+.1*e2);
    r=mix(vec3(.072,.058,.042),vec3(.040,.033,.026),rut)*(1.+.30*grit+.25*e1);r=mix(r,vec3(.040,.042,.020)*(1.+.5*e2),crown);w2=.25+rut*(.45+.6*smoothstep(-.1,.45,e0+.4*e1));
   }else{
    // Mud and drowned grass along the edge, a broken rim, then old tarmac: polished where wheels run, patched, cracked,
    // dry on the crown and holding water along the drain side.
    float rim=hw+.14*e0+.11*e1+.05*e2,verge_=1.-smoothstep(rim+.35,rim+1.15,a+.25*e1);on=verge_;
    float q=hw>2.2?abs(a-hw*.5):a,run=exp(-pow((q-.76)/.26,2.)),in_=1.-smoothstep(rim-soft,rim+soft,a);
    vec2 slab_=vec2(wp.x*.8+wp.z*.6,wp.z*.8-wp.x*.6)/vec2(5.3,2.6);vec2 cell=floor(slab_),f_=abs(fract(slab_)-.5);float patch_=step(.86,hash(cell+3.7)),line=patch_*smoothstep(.47-foot*.2,.495,max(f_.x,f_.y));
    float crack=foot<.06?(1.-smoothstep(.0,.035+foot*.3,abs(noise(wp.xz*.8+vec2(e1,e0)*.35))))*step(.05,noise(wp.xz*.13+3.))*sat(1.5-foot*22.):0.;
    r=mix(vec3(.070,.070,.072),vec3(.094,.091,.087),.5+.5*noise(wp.xz*.045))*(1.+.34*grit+.10*e1)*(1.-.20*run*(.7+.3*e0))*(1.-.30*patch_)*(1.-.5*line)*(1.-.62*crack)*(1.+.12*(1.-smoothstep(0.,hw,a)));
    // Water lies along one side only, and only where a long dip lets it.
    w2=.34+.10*run+.55*smoothstep(hw-1.05,hw-.25,a+.35*e0)*step(0.,(t2.r*255.-128.)*(noise(wp.xz*.004+5.)))*smoothstep(.30,.52,noise(wp.xz*.021+11.)+.10*e1)*(1.-smoothstep(25.,60.,tall))*mix(.40,1.,smoothstep(15.,60.,d));
    r=mix(vec3(.046,.038,.027)*(1.+.4*e2+.3*grit),r,in_);w2=mix(.45+.4*e0,w2,in_);
   }
   on*=near;c=mix(c,r*fill(vec3(0.,1.,0.))*1.55,on);wet=mix(wet,sat(w2),on);n=normalize(mix(n,vec3((e1+.5*grit)*.02,1.,(e0-.5*grit)*.02),on));
  }
 }
 // Close to, the edge of a pool runs in and out between the tufts.
 if(wet>.3&&foot<.5)wet=sat(wet+(.22*noise(wp.xz*.85+3.)+.16*noise(wp.xz*2.7))*(1.-made)*(1.-rock)*(1.-smoothstep(.2,.5,foot))*(1.-smoothstep(.985,1.,wet)));
 // A pool lies in a dark margin of soaked ground before it mirrors anything.
 c*=1.-.42*smoothstep(.12,.45,wet)*(1.-smoothstep(.70,.95,wet))*(1.-.85*made);
 if(wet>.03){
  vec3 R=reflect(V,n);R.y=abs(R.y)+.02;float F=.03+.97*pow(1.-sat(-dot(V,n)),5.);
  float gloss=smoothstep(.62,1.,wet);F=min(1.,F*(1.+1.5*gloss)+.03*gloss);
  vec3 s=skyAt(normalize(R+vec3(0,.22*(1.-gloss),0)),mix(6.4,2.4,gloss));
  // Wind roughens a pool in one place and leaves it still in the next.
  // It is dark where it is shallow, from the bed that shows there, and pale only out in the middle.
  if(gloss>0.)s*=(1.+gloss*(.42*noise(wp.xz*.045+7.)+.28*noise(wp.xz*vec2(.35,.16))))*mix(mix(.52,1.,smoothstep(.80,.985,wet)),1.,made);
  c=mix(c,s,F*mix(wet*.55,1.,gloss)*smoothstep(.03,.2,wet));
 }
 vec3 lamp=(c*.55+.006)*lamplight(wp.xz)*luxBox.w*(1.-smoothstep(5000.,12000.,d));
 if(wp.y<SEA+.6)c*=mix(.55,1.,sat(wp.y-SEA+.4));
 // The cover lets more of the day through in one place than in the next, over kilometres.
 c*=mix(mix(.96,.70,smoothstep(90.,500.,d)),1.38,smoothstep(-.26,.26,fbm(wp.xz*.00038+2.,3)));
 // A hillside that looks to either opening is lighter than one that looks away; the paint shows it close to, and this from a distance.
 c*=mix(1.,clamp(1.+1.7*dot(slope.xz,vec2(-.35,-.67)),.55,1.5),smoothstep(300.,1500.,d)*(1.-made));
 // Wet heath and turf soak up what light there is near the eye; far off the damp air between has lifted them.
 c*=mix(1.,mix(mix(.76,.60,smoothstep(60.,220.,tall)),1.22,smoothstep(300.,2600.,d)),smoothstep(.30,.52,chroma)*(1.-smoothstep(.45,.8,wet)));
 // From the air dark heather and pale grass stand further apart than the paint has them, or a hillside is one even tone.
 // Fields differ from one to the next by their crop alone, none of them black, and a scrap of heath among them is no darker.
 float tone=dot(c,vec3(.25,.6,.15));vec3 round_=lin(texture2D(map,mix(vec2(.5/512.),vec2(511.5/512.),uvp),6.).rgb);float among=smoothstep(.32,.42,round_.b/max(.0001,round_.r))*(1.-made)*(1.-rock);
 c*=mix(1.,mix(clamp(pow(tone/.0165,.68),mix(.36,.95,among),1.32),1.22*clamp(pow(tone/.0165,.22),.78,1.30),field),smoothstep(40.,180.,tall)*(1.-smoothstep(1500.,4000.,d))*(1.-made)*(1.-rock)*(1.-smoothstep(.45,.8,wet)));
 // Close to, the eye is used to the dark of heather and peat and finds the growth in it.
 c*=mix(clamp(pow(.0135/max(.001,dot(c,vec3(.25,.6,.15))),.45),1.,1.9),1.,max(smoothstep(60.,180.,tall),max(made,max(rock,smoothstep(.12,.45,wet)))));
 // Wet paving takes the blue of the sky over it, which soil and grass do not.
 c*=mix(vec3(1.),mix(vec3(1.16,1.29,1.46),vec3(.80,.88,.98),smoothstep(250.,1300.,d)),made);
 // Dead bracken and winter grass are brown from the air, under any sky.
 float up=smoothstep(40.,180.,tall)*(1.-made)*(1.-rock)*(1.-smoothstep(.45,.8,wet));c*=mix(vec3(1.),mix(vec3(1.10,.98,.84),vec3(1.02,1.,1.),field),up);
 c=mix(vec3(dot(c,vec3(.25,.6,.15))),c,.80+up*mix(.16,-.04,field));lamp=mix(vec3(dot(lamp,vec3(.25,.6,.15))),lamp,.66);
 gl_FragColor=sent(c,lamp,wp);
}`;

export class Land {
  constructor(scene, base, { deepest = 7, keep = 190, coarse = false, detail = 1, round = 900 } = {}) {
    Object.assign(this, { base, deepest, keep, coarse, detail, round });
    this.group = new THREE.Group(); scene.add(this.group);
    this.tiles = new Map(); this.active = 0; this.ready = []; this.spare = []; this.dropped = 0; this.bytes = 0; this.loaded = 0; this.frame = 0; this.missing = 1; this.refused = new Refused(); this.cuts = new Map();
    const position = new Float32Array((N * N + 4 * N) * 3), edge = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = (j * N + i) * 3; position[k] = i / (N - 1); position[k + 2] = j / (N - 1); }
    for (let i = 0; i < N; i++) edge.push(i);
    for (let i = 0; i < N; i++) edge.push(i * N + N - 1);
    for (let i = 0; i < N; i++) edge.push((N - 1) * N + N - 1 - i);
    for (let i = 0; i < N; i++) edge.push((N - 1 - i) * N);
    edge.forEach((e, q) => { for (let c = 0; c < 3; c++) position[(N * N + q) * 3 + c] = position[e * 3 + c]; });
    this.edge = edge; this.position = new THREE.BufferAttribute(position, 3);
    const index = (step) => {
      const a = [];
      for (let j = 0; j < N - 1; j += step) for (let i = 0; i < N - 1; i += step) {
        const p = j * N + i, q = p + step, r = p + step * N, s = r + step; a.push(p, r, q, q, r, s);
      }
      for (let side = 0; side < 4; side++) for (let i = 0; i < N - 1; i += step) {
        const q = side * N + i; a.push(edge[q], edge[q + step], N * N + q, edge[q + step], N * N + q + step, N * N + q);
      }
      return new THREE.BufferAttribute(new Uint16Array(a), 1);
    };
    this.fine = index(1); this.middle = index(2); this.rough = index(coarse ? 4 : 2);
    const blank = (a, format, type, internal) => { const t = new THREE.DataTexture(a, 1, 1, format, type); if (internal) t.internalFormat = internal; t.needsUpdate = true; return t; };
    this.lamplight = { luxMap: { value: blank(new Uint8Array(4)) }, luxTint: { value: blank(new Uint8Array(4)) }, luxIndex: { value: blank(new Uint32Array([65535]), THREE.RedIntegerFormat, THREE.UnsignedIntType, 'R32UI') }, luxBox: { value: new THREE.Vector4(0, 0, 4, .16) }, lanes: { value: null }, lanesBox: { value: new THREE.Vector4() }, shoreFar: { value: null }, shoreNear: { value: null } };
    this.box = new THREE.Box3(); this.frustum = new THREE.Frustum(); this.matrix = new THREE.Matrix4();
  }

  async start() { this.index = await fetch(this.base + 'index.json').then((r) => r.json()); }

  lit({ map, index, colour }, meta) { const l = this.lamplight; l.luxMap.value = map; l.luxIndex.value = index; l.luxTint.value = colour; l.luxBox.value.set(meta.origin[0], meta.origin[1], meta.step, .16); }

  // Where the roads run, for the ground close to the eye.
  roads(map, box) { this.lamplight.lanes.value = map; this.lamplight.lanesBox.value.set(...box); }
  shore(far, near) { this.lamplight.shoreFar.value = far; this.lamplight.shoreNear.value = near; }

  rect(L, i, j) { const s = SPAN / (1 << L); return [X0 + i * s, Z0 + j * s, s]; }

  // A tile's bounds and children belong to the map. Keep only the branches visited so far.
  node(L, i, j) {
    const key = `${L}_${i}_${j}`, bounds = this.index[key];
    if (!bounds) return null;
    const [x, z, s] = this.rect(L, i, j), [lo, hi] = bounds;
    return { L, i, j, key, x, z, s, lo, hi, children: null };
  }

  // How far a tile is, whether it is in sight, and whether its parts are wanted instead of it.
  look(node, eye) {
    const { L, i, j, x, z, s, lo, hi } = node;
    const dx = Math.max(x - eye.x, 0, eye.x - x - s), dz = Math.max(z - eye.z, 0, eye.z - z - s), dy = Math.max(lo - eye.y, 0, eye.y - hi), d = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz));
    this.box.min.set(x, lo - 12, z); this.box.max.set(x + s, hi + 14, z + s);
    const seen = this.frustum.intersectsBox(this.box), split = L < this.deepest && s / d > .5 / this.detail && (seen || d < this.round);
    if (split && !node.children) {
      node.children = [];
      for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
        const child = this.node(L + 1, i * 2 + a, j * 2 + b);
        if (child) node.children.push(child);
      }
    }
    return { d, seen, split };
  }

  sight(camera) { this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.matrix); }

  // Where the eye is known to be going, what it will see there is fetched before it comes, a few at a time, so that the view it has now is not kept waiting.
  foresee(camera) {
    if (!this.root) return; const want = [], eye = camera.position; this.sight(camera);
    const visit = (node) => {
      const { d, seen, split } = this.look(node, eye); if (!seen) return; const tile = this.tiles.get(node.key);
      if (tile) tile.used = this.frame; else if (!this.refused.waits(node.key)) want.push([node.key, node.s / d]);
      if (split) for (const child of node.children) visit(child);
    };
    visit(this.root); want.sort((a, b) => b[1] - a[1]);
    for (const [key] of want) { if (this.active >= 5) break; this.fetchTile(key); }
  }

  // Which tiles this view wants, and which it can draw now. With `first` set only those in sight are fetched, so that the game can
  // be entered sooner; the ones behind the eye come after, all but the coarsest, which stand in for them.
  choose(eye) {
    const want = [], draw = []; let lacking = 0; this.waiting = 0;
    const visit = (node) => {
      const { L, key, s } = node, { d, seen, split } = this.look(node, eye), tile = this.tiles.get(key);
      // Nothing is held up for one that the server goes on refusing.
      if (seen && !tile?.mesh && !this.refused.lost(key)) lacking++;
      if (tile) { tile.used = this.frame; tile.seen = seen; }
      else if (seen || !this.first || L < 4) {
        if (this.refused.waits(key)) { if (!this.refused.lost(key)) this.waiting++; } else want.push([key, (seen ? 1 : .12) * s / d * (L < 4 ? 6 : 1)]);
      }
      if (split && node.children.length) {
        const mark = draw.length; let all = true;
        for (const child of node.children) if (!visit(child)) all = false;
        if (all) return true;
        if (tile?.mesh) { draw.length = mark; if (seen) draw.push(tile); return true; }
        return false;
      }
      // One that is out of sight draws nothing, so its neighbours need not wait for it.
      if (!tile?.mesh) return !seen;
      if (seen) draw.push(tile);
      return true;
    };
    this.root ||= this.node(0, 0, 0);
    // Bare is where there is not even a coarser tile to draw.
    this.bare = !!this.root && !visit(this.root); this.lacking = lacking;
    want.sort((a, b) => b[1] - a[1]);
    return { want, draw };
  }

  async fetchTile(key) {
    const tile = { key, mesh: null, used: this.frame }; this.tiles.set(key, tile); this.active++;
    try {
      const data = await fetch(`${this.base}${key}.tile`).then((r) => { if (!r.ok) throw Object.assign(new Error(`status ${r.status}`), { status: r.status }); return r.arrayBuffer(); });
      this.bytes += data.byteLength;
      const size = new DataView(data).getUint32(0, true);
      const heights = new Response(new Blob([new Uint8Array(data, 12, size)]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
      const picture = createImageBitmap(new Blob([new Uint8Array(data, 12 + size)], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const [hb, image] = await Promise.all([heights, picture]);
      const d = new Int16Array(hb), h = new Float32Array(N * N + 4 * N), L = +key[0], drop = 3 + SPAN / (1 << L) / 60;
      let row = 0;
      for (let j = 0; j < N; j++) {
        row = (row + d[j * N]) & 65535; let v = row; h[j * N] = v / 256 - 100;
        for (let i = 1; i < N; i++) { v = (v + d[j * N + i]) & 65535; h[j * N + i] = v / 256 - 100; }
      }
      this.edge.forEach((e, q) => { h[N * N + q] = h[e] - drop; });
      this.ready.push({ tile, h, image, L }); this.refused.came(key);
    } catch (error) {
      this.lastView = null; this.tiles.delete(key); this.refused.add(key, error.status); this.failed = (this.failed || 0) + 1;
      if (this.failed < 4) console.warn('tile', key, error.message);
    }
    this.active--;
  }

  // Only the uniforms differ between tiles, so they share one program.
  stuff(map = null, place = new THREE.Vector3()) { return material({ surfaced: true, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { ...this.lamplight, map: { value: map }, place: { value: place } } }); }

  // Where the hill is cut upright, as at the mouths of a tunnel, some squares of a tile give way to pieces with their own corners. Such
  // a tile is drawn in its finest squares on every level, and has its own triangles.
  cut(key, L) {
    const p = this.index[key]?.[2]; if (!p || this.coarse && L < 6) return null; if (this.cuts.has(key)) return this.cuts.get(key);
    const gone = new Set(p.gone), all = this.fine.array, a = [], first = N * N + 4 * N, n = p.at.length / 3, position = new Float32Array((first + n) * 3), h = new Float32Array(n);
    for (let i = 0; i < all.length; i += 6) if (!gone.has(i / 6)) for (let c = 0; c < 6; c++) a.push(all[i + c]);
    for (const i of p.tri) a.push(first + i);
    position.set(this.position.array); for (let i = 0; i < n; i++) { position[(first + i) * 3] = p.at[i * 3]; position[(first + i) * 3 + 2] = p.at[i * 3 + 1]; h[i] = p.at[i * 3 + 2]; }
    const made = { position: new THREE.BufferAttribute(position, 3), index: new THREE.BufferAttribute(new Uint16Array(a), 1), h }; this.cuts.set(key, made); return made;
  }

  finish({ tile, h, image, L }, renderer) {
    const [, i, j] = tile.key.split('_').map(Number), [x, z, s] = this.rect(L, i, j), cut = this.cut(tile.key, L);
    if (cut) { const own = new Float32Array(h.length + cut.h.length); own.set(h); own.set(cut.h, h.length); h = own; }
    const face = cut ? cut.index : L >= 5 && !this.coarse ? this.fine : L >= 6 ? this.middle : this.rough, k = this.spare.findIndex((m) => m.geometry.index === face);
    if (k >= 0) {
      // A tile let go of earlier hands its buffers over, so flying on makes no new ones.
      const mesh = this.spare.splice(k, 1)[0], map = mesh.material.uniforms.map.value, a = mesh.geometry.attributes.h;
      this.send(map, image, renderer); a.array.set(h); a.needsUpdate = true;
      mesh.material.uniforms.place.value.set(x, z, s); tile.mesh = mesh; this.loaded++; return;
    }
    const map = new THREE.Texture(); map.flipY = false; map.generateMipmaps = true;
    map.minFilter = THREE.LinearMipmapLinearFilter; map.anisotropy = this.coarse ? 2 : 8; map.colorSpace = THREE.NoColorSpace; this.send(map, image, renderer);
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', cut ? cut.position : this.position); geometry.setAttribute('h', new THREE.BufferAttribute(h, 1));
    geometry.setIndex(face);
    const m = this.stuff(map, new THREE.Vector3(x, z, s));
    const mesh = new THREE.Mesh(geometry, m); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 2; mesh.visible = false;
    tile.mesh = mesh; this.group.add(mesh); this.loaded++; this.made = (this.made || 0) + 1;
  }

  // Packed on the graphics card where that was asked for and can be done, and as it came otherwise.
  send(map, image, renderer) {
    if (this.squeeze) this.squeeze.fill(map, image); else { map.image = image; map.needsUpdate = true; renderer.initTexture(map); }
    image.close?.();
  }

  drop(tile) {
    tile.mesh.visible = false; this.spare.push(tile.mesh); tile.mesh = null; this.tiles.delete(tile.key); this.dropped++;
  }

  // The place and the triangles are shared by all tiles, so they are taken out first.
  free(mesh) { this.group.remove(mesh); mesh.geometry.setIndex(null); mesh.geometry.deleteAttribute('position'); mesh.geometry.dispose(); mesh.material.uniforms.map.value.dispose(); mesh.material.dispose(); }

  // The graphics card has lost everything: each tile is let go, to be fetched and sent again as it is wanted.
  lost() { this.lastView = null; for (const t of [...this.tiles.values()]) if (t.mesh) this.drop(t); this.drawn = []; }

  update(camera, renderer, uploads = 1) {
    // At rest keep the whole selection, including the parents needed as fallbacks.
    if (this.settled && this.lastView?.equals(camera.matrixWorldInverse) && this.lastLens.equals(camera.projectionMatrix) && this.lastEye.equals(camera.position)) return;
    (this.lastView ||= new THREE.Matrix4()).copy(camera.matrixWorldInverse);
    (this.lastLens ||= new THREE.Matrix4()).copy(camera.projectionMatrix);
    (this.lastEye ||= new THREE.Vector3()).copy(camera.position);
    this.frame++;
    this.sight(camera);
    // What is in sight goes to the card first.
    for (let k = 0; k < uploads && this.ready.length; k++) this.finish(this.ready.splice(Math.max(0, this.ready.findIndex((r) => r.tile.seen)), 1)[0], renderer);
    const { want, draw } = this.choose(camera.position);
    for (const [key] of want) { if (this.active >= 10) break; if (!this.tiles.has(key)) this.fetchTile(key); }
    for (const t of this.drawn || []) if (t.mesh) t.mesh.visible = false;
    for (const t of draw) t.mesh.visible = true;
    this.drawn = draw; this.missing = want.length + this.waiting;
    if (this.frame % 6 === 0) this.trim(60);
    // What was held came on top of what this device keeps, so the buffers it took are given back once the picture is whole again.
    if (this.slim && this.settled) { this.slim = false; this.trim(0); for (const m of this.spare.splice(8)) this.free(m); }
  }

  // Keeps what is in sight now, with the coarser tiles that stand behind it, however long the eye is elsewhere, so that coming back finds it there.
  hold(on) { this.held = on ? new Set([...this.tiles.values()].filter((t) => t.mesh && t.seen && t.used === this.frame).map((t) => t.key)) : null; if (!on) this.slim = true; }

  // Lets go of the tiles that have waited longest, down to the number this device keeps.
  trim(idle) {
    const { held } = this, keep = this.keep + (held?.size || 0); if (this.tiles.size <= keep) return;
    const old = [...this.tiles.values()].filter((t) => t.mesh && t.used < this.frame - idle && t.key[0] > '3' && !held?.has(t.key)).sort((a, b) => a.used - b.used);
    for (const t of old.slice(0, this.tiles.size - keep)) this.drop(t);
  }

  get settled() { return !this.active && !this.ready.length && !this.missing; }
}
