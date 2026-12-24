// The painted island: a quadtree of tiles, each with its own heights and its own picture, fetched as the
// view needs them. A tile stays on screen until every tile that replaces it has arrived.
import * as THREE from '../../vendor/three.module.js';
import { GRANITE, SHORE, material } from './glsl.js';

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
void main(){
 vec4 t=texture2D(map,mix(vec2(.5/512.),vec2(511.5/512.),uvp));vec3 c=lin(t.rgb)*DAY;float wet=t.a;
 // The slope is taken here, before anything branches: taken inside a branch it is undefined along the branch's own edge.
 vec3 qx=dFdx(wp),qy=dFdy(wp),slope=cross(qx,qy);slope=dot(slope,slope)>0.?normalize(slope):vec3(0.,1.,0.);if(slope.y<0.)slope=-slope;
 vec3 V=wp-cameraPosition;float d=length(V);V/=d;float foot=d*pixel/sqrt(max(.02,-V.y));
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
  float k=rock*(1.-smoothstep(1.2,2.4,foot));c=mix(c,r.rgb*fill(m)*1.6*open_,k);wet=mix(wet,max(wet*.6,r.a*.85),k);n=normalize(mix(n,m,k*.5));
 }
 // Grass lies in tussocks, combed over one way by the wind: pale along the top of each and dark where one ends.
 if(grown>0.&&foot<.55){
  // The wind combs it, but no two tussocks lean quite the same way.
  vec2 q=mat2(.76,-.65,.65,.76)*wp.xz;q+=vec2(noise(q*.33+3.),noise(q*.33+40.))*.55+vec2(noise(q*1.3),noise(q*1.3+20.))*.16;
  float mound=noise(q*vec2(.95,.62)),s=.62*mound*(1.-smoothstep(.25,.6,foot));
  s+=.62*noise(q*vec2(2.3,1.7)+mound*.4)*sat(1.5-foot*4.);
  s+=.55*noise(q*vec2(7.,4.4)+mound*.5)*sat(1.5-foot*11.);
  s+=.50*noise(q*vec2(21.,12.)+mound*.6)*sat(1.5-foot*31.);
  s*=grown;s=min(s,s*.55+.10);c*=max(.30,1.+.85*s);c=mix(c,c*vec3(1.16,1.10,1.04)+vec3(.004,.004,.003),sat(s*1.2));
 }
 // Under the size of a painted pixel the ground goes on in noise, down to the size of a screen pixel.
 if(d<1400.){
  // Close to, the ground is one of the surface sets, picked by the painted colour round about: turf, heath, bare sand or a
  // made surface. Rock is drawn above, and has no set of its own. The paint keeps its colour and its light, and the set gives it grain, pits and tufts.
  if(laid>.5&&d*pixel<.07){
   vec3 wide=textureLod(map,mix(vec2(.5/512.),vec2(511.5/512.),uvp),max(0.,log2(1.6/texel))).rgb;float lead=max(wide.r,max(wide.g,wide.b)),green=(wide.g-wide.r)/lead,dull=1.-min(wide.r,min(wide.g,wide.b))/lead;
   // On a steep face the set is laid from the side it looks to.
   vec3 w=abs(slope);bool ax=w.x>w.y&&w.x>w.z,az=!ax&&w.z>w.y;vec2 at=ax?wp.zy:az?wp.xy:wp.xz,ux=ax?qx.zy:az?qx.xy:qx.xz,uy=ax?qy.zy:az?qy.xy:qy.xz;
   int what=dull<.16?MAT_ASPHALT:wp.y<SEA+9.&&lead>.36&&green<.0?MAT_SAND:MAT_GRASS;
   bool stone=wp.y<SEA+45.&&(w.y<.72||dull<.30&&w.y<.97);Surface s=matMean(what);
   if(stone);else if(what==MAT_GRASS){float k=1.-smoothstep(-.03,.05,green+.03*noise(wp.xz*.21));if(k<1.)s=matAt(MAT_GRASS,at,ux,uy,vec3(1,0,0),vec3(0,0,1));if(k>0.){Surface b=matAt(MAT_HEATH,at,ux,uy,vec3(1,0,0),vec3(0,0,1));b.base*=MAT_MEAN[MAT_GRASS].rgb/MAT_MEAN[MAT_HEATH].rgb;s=matBlend(s,b,k);}}
   else s=matAt(what,at,ux,uy,vec3(1,0,0),vec3(0,0,1));
   float dry=1.-smoothstep(.3,.8,wet);vec3 tone=clamp(s.base/MAT_MEAN[what].rgb,.15,4.)*dayFall(matNormal(s,n))/dayFall(n)*s.occ/MAT_WET[what].y;
   c*=mix(vec3(1.),tone,stone?0.:(1.-rock)*dry*(1.-smoothstep(.035,.07,d*pixel))*(what==MAT_GRASS?.75:1.));
  }
  if(foot<texel*1.3){
  vec2 p=wp.xz;float s=0.,a=.60,w=texel*2.2;
  for(int i=0;i<6;i++){float k=sat(1.6-2.2*foot/w);if(k<=0.||laid>.5&&w<.06)break;s+=a*k*noise(p/w+float(i)*9.7);w*=.47;a*=.88;}
  s*=mix(1.,.4,max(grown*(1.-smoothstep(.2,.55,foot)),rock));c*=max(.25,1.+s*(1.-.75*wet));c*=mix(vec3(1),vec3(1.06,1.,.90),sat(s));
  n.xz+=vec2(noise(p*1.7+time*.6),noise(p*1.7+31.-time*.5))*.010*wet;n=normalize(n);}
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
    w2=.34+.10*run+.55*smoothstep(hw-1.05,hw-.25,a+.35*e0)*smoothstep(-.35,.25,noise(wp.xz*.16+11.)+.3*e1);
    r=mix(vec3(.046,.038,.027)*(1.+.4*e2+.3*grit),r,in_);w2=mix(.45+.4*e0,w2,in_);
   }
   on*=near;c=mix(c,r*fill(vec3(0.,1.,0.))*1.55,on);wet=mix(wet,sat(w2),on);n=normalize(mix(n,vec3((e1+.5*grit)*.02,1.,(e0-.5*grit)*.02),on));
  }
 }
 // A pool lies in a dark margin of soaked ground before it mirrors anything.
 c*=1.-.42*smoothstep(.12,.45,wet)*(1.-smoothstep(.70,.95,wet));
 if(wet>.03){
  vec3 R=reflect(V,n);R.y=abs(R.y)+.02;float F=.03+.97*pow(1.-sat(-dot(V,n)),5.);
  float gloss=smoothstep(.62,1.,wet);F=min(1.,F*(1.+1.5*gloss)+.03*gloss);
  vec3 s=skyAt(normalize(R+vec3(0,.22*(1.-gloss),0)),mix(6.4,2.4,gloss));
  c=mix(c,s,F*mix(wet*.55,1.,gloss)*smoothstep(.03,.2,wet));
 }
 vec3 lamp=(c*.55+.006)*lamplight(wp.xz)*luxBox.w*(1.-smoothstep(5000.,12000.,d));
 if(wp.y<SEA+.6)c*=mix(.55,1.,sat(wp.y-SEA+.4));
 // The cover lets more of the day through in one place than in the next, over kilometres.
 c*=1.+.42*fbm(wp.xz*.00031+2.,3);
 // Wet heath and turf soak up what light there is near the eye; far off the damp air between has lifted them.
 c*=mix(1.,mix(.62,1.10,smoothstep(300.,2600.,d)),smoothstep(.30,.52,chroma)*(1.-smoothstep(.45,.8,wet)));
 c=mix(vec3(dot(c,vec3(.25,.6,.15))),c,.66);lamp=mix(vec3(dot(lamp,vec3(.25,.6,.15))),lamp,.66);
 gl_FragColor=sent(c,lamp,wp);
}`;

export class Land {
  constructor(scene, base, { deepest = 7, keep = 190, coarse = false, detail = 1, round = 900 } = {}) {
    Object.assign(this, { base, deepest, keep, coarse, detail, round });
    this.group = new THREE.Group(); scene.add(this.group);
    this.tiles = new Map(); this.active = 0; this.ready = []; this.spare = []; this.dropped = 0; this.bytes = 0; this.loaded = 0; this.frame = 0; this.missing = 1;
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

  // Which tiles this view wants, and which it can draw now.
  choose(eye) {
    const want = [], draw = [];
    const visit = (L, i, j) => {
      const key = `${L}_${i}_${j}`; if (!this.index[key]) return true;
      const [x, z, s] = this.rect(L, i, j), [lo, hi] = this.index[key];
      const d = Math.max(1, Math.hypot(Math.max(x - eye.x, 0, eye.x - x - s), Math.max(z - eye.z, 0, eye.z - z - s), Math.max(lo - eye.y, 0, eye.y - hi)));
      this.box.min.set(x, lo - 12, z); this.box.max.set(x + s, hi + 14, z + s);
      const seen = this.frustum.intersectsBox(this.box), tile = this.tiles.get(key);
      let split = L < this.deepest && s / d > .5 / this.detail && (seen || d < this.round);
      if (split) { split = false; for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) if (this.index[`${L + 1}_${i * 2 + a}_${j * 2 + b}`]) split = true; }
      if (tile) tile.used = this.frame;
      else want.push([key, (seen ? 1 : .12) * s / d * (L < 4 ? 6 : 1)]);
      if (split) {
        const mark = draw.length; let all = true;
        for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) all = visit(L + 1, i * 2 + a, j * 2 + b) && all;
        if (all) return true;
        if (tile?.mesh) { draw.length = mark; if (seen) draw.push(tile); return true; }
        return false;
      }
      if (!tile?.mesh) return false;
      if (seen) draw.push(tile);
      return true;
    };
    visit(0, 0, 0);
    want.sort((a, b) => b[1] - a[1]);
    return { want, draw };
  }

  async fetchTile(key) {
    const tile = { key, mesh: null, used: this.frame }; this.tiles.set(key, tile); this.active++;
    try {
      const data = await fetch(`${this.base}${key}.tile`).then((r) => { if (!r.ok) throw new Error(`status ${r.status}`); return r.arrayBuffer(); });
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
      this.ready.push({ tile, h, image, L });
    } catch (error) {
      this.tiles.delete(key); this.failed = (this.failed || 0) + 1;
      if (this.failed < 4) console.warn('tile', key, error.message);
    }
    this.active--;
  }

  finish({ tile, h, image, L }, renderer) {
    const [, i, j] = tile.key.split('_').map(Number), [x, z, s] = this.rect(L, i, j);
    const face = L >= 5 && !this.coarse ? this.fine : L >= 6 ? this.middle : this.rough, k = this.spare.findIndex((m) => m.geometry.index === face);
    if (k >= 0) {
      // A tile let go of earlier hands its buffers over, so flying on makes no new ones.
      const mesh = this.spare.splice(k, 1)[0], map = mesh.material.uniforms.map.value, a = mesh.geometry.attributes.h;
      this.send(map, image, renderer); a.array.set(h); a.needsUpdate = true;
      mesh.material.uniforms.place.value.set(x, z, s); tile.mesh = mesh; this.loaded++; return;
    }
    const map = new THREE.Texture(); map.flipY = false; map.generateMipmaps = true;
    map.minFilter = THREE.LinearMipmapLinearFilter; map.anisotropy = this.coarse ? 2 : 8; map.colorSpace = THREE.NoColorSpace; this.send(map, image, renderer);
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', this.position); geometry.setAttribute('h', new THREE.BufferAttribute(h, 1));
    geometry.setIndex(face);
    // Only the uniforms differ between tiles, so they share one program.
    const m = material({ surfaced: true, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { ...this.lamplight, map: { value: map }, place: { value: new THREE.Vector3(x, z, s) } } });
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

  // The graphics card has lost everything: each tile is let go, to be fetched and sent again as it is wanted.
  lost() { for (const t of [...this.tiles.values()]) if (t.mesh) this.drop(t); this.drawn = []; }

  update(camera, renderer, uploads = 1) {
    this.frame++;
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.matrix);
    for (let k = 0; k < uploads && this.ready.length; k++) this.finish(this.ready.shift(), renderer);
    const { want, draw } = this.choose(camera.position);
    for (const [key] of want) { if (this.active >= 10) break; if (!this.tiles.has(key)) this.fetchTile(key); }
    for (const t of this.drawn || []) if (t.mesh) t.mesh.visible = false;
    for (const t of draw) t.mesh.visible = true;
    this.drawn = draw; this.missing = want.length;
    if (this.frame % 6 === 0) this.trim(60);
  }

  // Lets go of the tiles that have waited longest, down to the number this device keeps.
  trim(idle) {
    if (this.tiles.size <= this.keep) return;
    const old = [...this.tiles.values()].filter((t) => t.mesh && t.used < this.frame - idle && t.key[0] > '3').sort((a, b) => a.used - b.used);
    for (const t of old.slice(0, this.tiles.size - this.keep)) this.drop(t);
  }

  get settled() { return !this.active && !this.ready.length && !this.missing; }
}
