// Cloud with an inside. The banks are laid by hand into a coarse grid that carries, besides how much cloud is
// there, how much light reaches each part of it from above and from the two bright quarters. A picture at half
// the size of the screen walks a ray through that grid, tearing its edges with a baked cube of cloud structure. Each ray
// stops at the first solid thing on its pixel, whatever that is and wherever it flies, so cloud lies in front of a thing,
// round it or behind it as it does in the air. The picture is then laid over the world, and what is drawn later
// and has no depth of its own, such as a flame, asks `unclouded` how much of it is left.
import * as THREE from '../../vendor/three.module.js';
import { material, seeded } from './glsl.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const NX = 256, NY = 32, NZ = 256, CELL = 100, RISE = 40, ORIGIN = [-12200, 440, -13800];
// Headings of the two bright quarters, as x and z of a unit step towards each.
const SUNWARD = [Math.sin(24 * Math.PI / 180), -Math.cos(24 * Math.PI / 180)], WESTWARD = [Math.sin(-108 * Math.PI / 180), -Math.cos(-108 * Math.PI / 180)];

// The structure cube arrives as sixteen by eight pictures of its slices.
export async function loadVolume(url) {
  const image = await new THREE.ImageLoader().loadAsync(url), n = 128, c = document.createElement('canvas'); c.width = 16 * n; c.height = 8 * n;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0); const s = g.getImageData(0, 0, c.width, c.height).data, out = new Uint8Array(n * n * n * 2);
  for (let k = 0, q = 0; k < n; k++) { const ox = k % 16 * n, oy = (k >> 4) * n; for (let j = 0; j < n; j++) for (let i = 0, p = ((oy + j) * c.width + ox) * 4; i < n; i++, p += 4) { out[q++] = s[p]; out[q++] = s[p + 1]; } }
  return volumeTexture(out, n);
}
export function volumeTexture(data, n) {
  const t = new THREE.Data3DTexture(data, n, n, n); t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.unpackAlignment = 1;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// Where the cloud lies: middle, half extents, how solid it is, and whether it hangs from the deck. The first four are the
// left-hand mass the climb comes out of. The right-hand one is made of the same lobes and reaches towards it over the gap.
export function layBanks() {
  const r = seeded(9), list = [
    [-1250, 960, 8250, 1000, 430, 1250, 1.25], [-700, 690, 9080, 460, 300, 520, .74], [-1950, 1290, 6300, 1500, 260, 900, 1.25], [-3300, 1100, 6600, 1500, 380, 1700, 1.25],
    [640, 620, 9020, 620, 170, 460, .72], [2250, 930, 7250, 760, 150, 480, .9],
    [1560, 1240, 7850, 640, 360, 820, 1.25], [2500, 1290, 6500, 900, 340, 900, 1.25], [3500, 1290, 5300, 1200, 320, 1200, 1.2], [2000, 1300, 5500, 1150, 170, 520, 1.25],
    [1330, 960, 8150, 360, 150, 330, .95], [2050, 1030, 6900, 520, 140, 330, .95], [2900, 1010, 5900, 620, 130, 360, .9],
    [900, 1290, 4900, 900, 130, 260, .95], [-250, 1330, 4500, 760, 120, 250, .9],
    // Thin sheets under the deck that join the two and run out to the sides, and loose scraps below and between them.
    [-3900, 1330, 8900, 1500, 120, 900, .8], [3900, 1330, 7900, 1500, 110, 1000, .78], [200, 1360, 6900, 1300, 90, 800, .72], [-1300, 1350, 10300, 1200, 100, 520, .74], [1500, 1350, 9900, 900, 90, 520, .7],
    [2350, 700, 6300, 620, 110, 380, .68], [-1500, 560, 7700, 620, 130, 480, .7], [2300, 540, 8900, 460, 120, 420, .68], [-2500, 700, 9400, 640, 110, 420, .76], [3300, 800, 6900, 700, 90, 340, .72], [350, 1130, 6300, 560, 70, 240, .72],
  ];
  // Then three large systems hanging out of the deck well to the sides, each a chain of pieces that run into one another.
  // All keep clear of the sky ahead of the runway.
  for (const [x, z, turn, long] of [[-6900, -7600, .5, 5200], [7600, 4600, 1.9, 4600], [-6300, 3300, 1.2, 4200]]) {
    const ax = Math.cos(turn), az = Math.sin(turn);
    for (let k = 0; k < 9; k++) { const t = k / 8 - .5, thick = 1 - 1.5 * t * t, off = (r() - .5) * 620; list.push([x + ax * t * long - az * off, 1400 + 60 * r(), z + az * t * long + ax * off, 1250 * thick + 300 * r(), 300 * thick + 60 * r(), 900 * thick + 200 * r(), 1.45, 1]); }
  }
  return list;
}

// A bank is a heap of round lobes: large ones through its middle, smaller ones over its shoulders, torn pieces hanging
// under it and thin scraps beside it. One that hangs has no shoulders: curtains fall out of its middle instead.
export function heap([x, y, z, lx, ly, lz, solid, hung], seed) {
  const r = seeded(seed * 77 + 5), out = [], wide = Math.min(lx, lz), way = r() * 6.283, lean = 40 + 90 * r();
  const put = (a, d, h, size, tall, s) => out.push([x + Math.cos(a) * d * lx, y + h * ly + lean * Math.cos(a - way) * d, z + Math.sin(a) * d * lz, Math.max(210, size), Math.max(95, tall), s]);
  for (let k = 0, n = Math.round(5 + lx * lz / 160000); k < n; k++) { const d = Math.sqrt(r()) * .78, size = wide * (.42 + .30 * r()) * (1.1 - .45 * d); put(r() * 6.283, d, -.42 + .75 * r(), size, Math.min(size * .8, ly * (.62 + .62 * r())), solid * (.72 + .38 * r())); }
  if (hung) { for (let k = 0, n = Math.round(5 + lx * lz / 190000); k < n; k++) { const size = 210 + 190 * r(); put(r() * 6.283, .8 * Math.sqrt(r()), -.75 - .55 * r(), size, 170 + 150 * r(), solid * .72); } return out; }
  for (let k = 0, n = Math.round(6 + lx * lz / 110000); k < n; k++) { const d = .22 + .64 * r(), size = wide * (.16 + .22 * r()); put(r() * 6.283, d, .15 + .75 * r() * (1.15 - d), size, size * .75, solid * .9); }
  for (let k = 0, n = Math.round(4 + lx * lz / 150000); k < n; k++) { const size = 180 + 170 * r(); put(r() * 6.283, .95 * Math.sqrt(r()), -.62 - .45 * r(), size, size * (.45 + .4 * r()), solid * .62); }
  for (let k = 0; k < 6; k++) { const size = 220 + 240 * r(); put(r() * 6.283, .88 + .30 * r(), -.7 + 1.1 * r(), size, size * .38, solid * .50); }
  return out;
}

function lattice(seed) {
  const r = seeded(seed), v = new Float32Array(64 * 64).map(() => r() * 2 - 1);
  return (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, w = y - j; u = u * u * (3 - 2 * u); w = w * w * (3 - 2 * w); const at = (a, b) => v[((b % 64 + 64) % 64) * 64 + (a % 64 + 64) % 64]; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - w) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * w; };
}

export function gridOf(banks) {
  const m = new Float32Array(NX * NY * NZ), at = (i, j, k) => (k * NY + j) * NX + i, a = lattice(3), b = lattice(4), N = [NX, NY, NZ], C = [CELL, RISE, CELL];
  banks.forEach((bank, seed) => { for (const [x, y, z, R, H, solid] of heap(bank, seed)) {
    const mid = [x, y, z], half = [R * 1.35, H * 1.35, R * 1.35], lo = mid.map((v, q) => Math.max(1, Math.floor((v - half[q] - ORIGIN[q]) / C[q]))), hi = mid.map((v, q) => Math.min(N[q] - 2, Math.ceil((v + half[q] - ORIGIN[q]) / C[q])));
    for (let k = lo[2]; k <= hi[2]; k++) for (let i = lo[0]; i <= hi[0]; i++) {
      const X = ORIGIN[0] + (i + .5) * CELL, Z = ORIGIN[2] + (k + .5) * CELL, reach = Math.hypot(X - x, Z - z) - 190; if (reach > R * 1.23) continue;
      // It thins out before the grid's own border, which would cut it straight.
      const rim = Math.min(1, Math.min(i, k, NX - 1 - i, NZ - 1 - k) / 9);
      const sag = 35 * b(X / 700, Z / 700) + 55 * a(X / 290 + 9, Z / 290);
      for (let j = lo[1]; j <= hi[1]; j++) {
        // The bend turns with height, so that no side of a bank stands as a straight curtain.
        const Y = ORIGIN[1] + (j + .5) * RISE, u = (X - x + 130 * a(X / 430 + Y / 260, Z / 430 - Y / 390)) / R, w = (Z - z + 130 * b(X / 430 - Y / 330, Z / 430 + Y / 280)) / R, flat = u * u + w * w; if (flat >= 1.5) continue;
        const v = (q => (q > 0 ? q : q * 1.1))((Y - y + sag) / H), e = 1.12 - Math.sqrt(flat + v * v); if (e <= 0) continue;
        const q = at(i, j, k), was = m[q] / 1.25, more = Math.min(1, e * 1.15) * solid / 1.25 * rim * Math.min(1, j / 3, (NY - 1 - j) / 3); m[q] = 1.25 * (was + more * (1 - was));
      }
    }
  } });
  // Light left after the cloud on the way in: down from the sky, and in level from each bright quarter.
  const out = new Uint8Array(NX * NY * NZ * 4), up = new Float32Array(NX * NZ);
  for (let j = NY - 1; j >= 0; j--) for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) { const q = at(i, j, k), c = k * NX + i; up[c] = up[c] * .985 + m[q] * .5; out[q * 4] = Math.min(255, m[q] * 204); out[q * 4 + 1] = 255 * Math.exp(-.30 * up[c]); up[c] += m[q] * .5; }
  const level = (dir, channel) => {
    const alongZ = Math.abs(dir[1]) > Math.abs(dir[0]), long = alongZ ? NZ : NX, wide = alongZ ? NX : NZ, sign = Math.sign(alongZ ? dir[1] : dir[0]), lean = (alongZ ? dir[0] / dir[1] : dir[1] / dir[0]) * sign;
    for (let j = 0; j < NY; j++) {
      let was = new Float32Array(wide), now = new Float32Array(wide);
      for (let s = 0; s < long; s++) {
        const l = sign > 0 ? long - 1 - s : s;
        for (let w = 0; w < wide; w++) { const f = Math.min(wide - 1.001, Math.max(0, w + lean)), f0 = Math.floor(f), before = was[f0] * (1 - f + f0) + was[f0 + 1] * (f - f0), q = alongZ ? at(w, j, l) : at(l, j, w); now[w] = before * .97 + m[q]; out[q * 4 + channel] = 255 * Math.exp(-.55 * (before + m[q] * .4)); }
        [was, now] = [now, was];
      }
    }
  };
  level(SUNWARD, 2); level(WESTWARD, 3);
  return { m, out };
}

// How much of the cloud on this pixel lies in front of something that far off, for what is drawn after it.
export const inCloud = { cloudSheet: { value: null }, cloudReach: { value: null } };
export const COVER = `uniform sampler2D cloudSheet,cloudReach;
float unclouded(float t){vec2 q=gl_FragCoord.xy/resolution,r=textureLod(cloudReach,q,0.).rg;return 1.-textureLod(cloudSheet,q,0.).a*smoothstep(r.x,max(r.x+1.,2.*r.y-r.x),t);}`;

// How far a ray may go: four pixels of the picture lie under this one. Take the nearest solid thing in them and the furthest by turns, so that
// along an edge there is always one of each to lay the cloud back from.
const STOP = `uniform highp sampler2D solid;uniform vec3 ahead;uniform vec2 share;
float stop(vec2 spot,vec3 d){
 vec2 most=vec2(textureSize(solid,0))-1.,at=spot*share;float z=0.;bool near=mod(floor(spot.x)+floor(spot.y),2.)<1.;if(near)z=1e9;
 for(int i=0;i<4;i++){float s=texelFetch(solid,ivec2(min(at+(vec2(i&1,i>>1)-.5)*share*.5,most)),0).r;z=near?min(z,s):max(z,s);}
 return min(17000.,z/dot(d,ahead));}`;

const WALK = (steps) => `precision highp sampler3D;
layout(location=0) out highp vec4 sheet;layout(location=1) out highp vec4 far_;
varying vec3 ray;uniform sampler3D bank,volume;uniform vec3 rough,lane;uniform float still,begin;${STOP}
const vec3 LO=vec3(${ORIGIN.map((v) => v.toFixed(1)).join()}),SIZE=vec3(${[NX * CELL, NY * RISE, NZ * CELL].map((v) => v.toFixed(1)).join()});
const mat3 T1=mat3(.80,.36,-.48,-.60,.48,-.64,0.,.80,.60),T2=mat3(.36,.48,-.80,-.80,.60,0.,.48,.64,.60);
float shape(vec3 p,float lod){float k=textureLod(bank,(p-LO)/SIZE,0.).r*1.25;return k<.03?0.:sat((k*1.34-(1.-textureLod(volume,T1*p/1310.+vec3(time*.0006),lod).r)*.95-(1.-textureLod(volume,T2*p/610.,lod+1.).r)*.62)*1.7);}
void main(){
 vec3 d=normalize(ray),e=cameraPosition;vec3 inv=1./(abs(d)+1e-6)*mix(vec3(-1.),vec3(1.),step(0.,d));vec3 a=(LO-e)*inv,b=(LO+SIZE-e)*inv,n=min(a,b),f=max(a,b);
 float t0=max(max(n.x,n.y),max(n.z,0.)),t1=min(min(f.x,f.y),min(f.z,17000.));
 vec2 spot=floor(gl_FragCoord.xy)*lane.x+lane.yz+.5;float z=stop(spot,d);t1=min(t1,z);sheet=vec4(0.);far_=vec4(17000.,17000.,z,0.);if(t1<=t0)return;
 vec3 warm=skyAt(normalize(vec3(${SUNWARD[0].toFixed(3)},.035,${SUNWARD[1].toFixed(3)})),4.6),west=skyAt(normalize(vec3(${WESTWARD[0].toFixed(3)},.035,${WESTWARD[1].toFixed(3)})),4.6),over=fill(vec3(0.,1.,0.))*vec3(.73,.78,.81),under=fill(vec3(d.x,-.5,d.z))*vec3(1.16,1.32,1.46);
 float cw=dot(d,vec3(${SUNWARD[0].toFixed(3)},0.,${SUNWARD[1].toFixed(3)})),ce=dot(d,vec3(${WESTWARD[0].toFixed(3)},0.,${WESTWARD[1].toFixed(3)}));
 // Cloud passes light on mostly forwards, so an edge between the eye and the slot glows.
 float pw=.085+.55*pow(sat(cw),8.),pe=.085+.55*pow(sat(ce),8.);
 vec3 aim=normalize(vec3(${(SUNWARD[0] * .7 + WESTWARD[0] * .3).toFixed(3)},.16,${(SUNWARD[1] * .7 + WESTWARD[1] * .3).toFixed(3)}));
 // The starts are scattered over the pixels that are walked together, since every second one of a finer scatter falls into stripes; each of the four turns begins a quarter step on, and each four somewhere new.
 // A view that stands still is filled in completely, and has the finer scatter as before.
 bool spread=lane.x>1.&&still<.5;float jitter=fract(fract(52.9829189*fract(dot(spread?gl_FragCoord.xy:spot,vec2(.06711056,.00583715))))+(spread?dot(lane.yz,vec2(.5,.25))+begin:0.));
 // Deep in a bank its rooms reach further off and stand wider open; from outside the same bank stays closed.
 float deep=smoothstep(.25,.9,textureLod(bank,(e-LO)/SIZE,0.).r*1.25);
 // What hangs from the deck to the sides is gone before the eye is level with it and could see round it.
 float under_=1.-smoothstep(900.,1500.,e.y);
 // In the thick of it the sky is a few hundred metres of cloud away on every side, and what reaches the eye is slate.
 vec3 slate=mix(.76,.70,deep)*vec3(1.05,1.,.93);
 float u=t0,T=1.,reach=0.,sum=0.,front=0.,roof=1.,wall=1.,care=1.,past=0.;int stale=0;vec3 c=vec3(0.);
 for(int i=0;i<${steps};i++){
  if(u>=t1||T<.06)break;
  // A step stands for its own stretch of the ray and for no more of it than there is before the solid thing.
  float s=max(rough.x*mix(1.,.8,deep),u*rough.y)*care,t=min(u+s*jitter,t1),run=min(s,t1-u);
  vec3 p=e+d*t;vec4 m=textureLod(bank,(p-LO)/SIZE,0.);float k=m.r*1.25;
  if(k<.03){care=1.;past=s*2.4;u+=past;continue;}
  // Out to the sides there is nothing for an eye that is up beside the deck.
  vec2 off=(p.xz-vec2(0.,7400.))/vec2(5800.,4200.);float ours=1.-smoothstep(.85,1.15,dot(off,off));
  if(under_*(1.-ours)+ours<.01){u+=s*2.4;continue;}
  // Long steps find only what is large enough to be met twice, or each ray would tell its own story and the cloud would be grain.
  float foot=max(t*pixel*2.,s*rough.z);vec2 big=textureLod(volume,T1*p/1310.+vec3(time*.0006),log2(max(1.,foot/10.2))).rg;
  float q=k*1.42+.10-(1.-big.r)*1.05;
  // Cloud goes up into the deck, which is drawn behind it and has no edge, so it thins out upwards into whatever is there,
  // by a torn line and not a level one, so that no height can be read off it.
  float y_=p.y+500.*(big.r-.5),hang=sat((1450.-y_)/560.);
  float veil=mix(under_*.95*hang*sqrt(hang),1.-smoothstep(1210.,1540.,y_),ours);
  if(veil<.01||q<=0.){past=s*(1.+sat(-2.*q));u+=past;continue;}
  vec2 mid=textureLod(volume,T2*p/610.,log2(max(1.,foot/4.8))).rg;q-=(1.-mid.r)*.58;
  if(q>0.){
   // The finer structure is read at a place pushed about by the larger, by more than its own size: that winds its lumps up
   // and draws them out into strands, and it lies along the wind.
   vec3 pull=(vec3(big.g,mid.g,mid.r)-.5)*vec3(210.,120.,210.),w_=(p+pull)*vec3(.62,1.15,.80);
   float fine=textureLod(volume,T2*w_/330.-vec3(0.,time*.0011,0.),log2(max(1.,foot/2.6))).g;
   if(t<1400.)fine=mix(textureLod(volume,T1*(w_+pull*.35)/120.,log2(max(1.,foot/.94))).g*.62+fine*.50,fine,smoothstep(500.,1400.,t));
   // It eats in from outside: nothing is left of the rim but threads, and the thick is not touched.
   float in_=sat(q*1.05);q-=fine*(.95+.45*(1.-m.g))*(1.-in_)*(1.-in_*.4);
   if(q>0.){
    // Far off one step is as long as a lobe is wide and all but closes the cloud, so rays side by side would each show a different
    // part of it, in rows. The first cloud a far ray meets is gone back to and entered in short steps, which lengthen again.
    if(care==1.&&s>90.){care=.36;u=max(t0,u-past*.8);past=0.;continue;}
    // There is no skin: cloud gathers from nothing to its full weight over some hundreds of metres.
    // What there is of it lies in the strands first, and fills the space between them further in.
    float full=sat(q*1.35),thread=1.-smoothstep(.16,.60,fine),body=full*full*(1.6-.6*full)*mix(.05+2.0*thread,1.,smoothstep(.15,.95,full)*mix(.45,1.,smoothstep(700.,2600.,t)));
    // What stands between here and the light: the grid knows the bank as a whole, these its own lobes.
    // Near the eye the steps are short and this changes little between them, so there it is asked for at every third, further off at every second, and
    // in the thinnest of the fringe not at all.
    if(full>.12&&stale<=0){stale=t>900.?2:3;roof=shape(p+vec3(18.,70.,-24.),1.5)*70.+shape(p+vec3(60.,235.,-82.),2.5)*150.;wall=shape(p+aim*150.,2.)*230.;
    roof=exp(-roof*.0105);wall=exp(-wall*.0085);}else if(full<=.12){roof=mix(roof,1.,.25);wall=mix(wall,1.,.25);}stale--;
    // Close to, torn structure streams past even in the thick of it.
    float torn=1.;if(t<900.)torn=mix(.35+1.45*textureLod(volume,T1*(p+pull*.5)/140.,log2(max(1.,foot/1.1))).g,1.,smoothstep(250.,900.,t));body*=torn;
    // Round the eye the bank opens into rooms with walls of cloud between them, so there is something to pass and somewhere to go.
    float by=1.-smoothstep(mix(250.,160.,deep),mix(900.,620.,deep),t),room=1.;if(by>0.){room=smoothstep(mix(.30,.38,deep),mix(.74,.80,deep),textureLod(volume,T2*p/520.,log2(max(1.,foot/4.))).r);body*=mix(1.,mix(.07,.03,deep)+1.25*room,by);}
    float A=1.-exp(-body*run*.017),thin=exp(-body*3.5);
    vec3 l=over*vec3(1.22,1.15,1.10)*(.40+.66*m.g)*(.40+1.25*roof)+(warm*m.b*pw+west*m.a*pe)*(.10+.90*wall)*(.30+.80*thin)+under*.24+over*1.0*m.b*m.b*wall*(1.-.7*sat(cw));
    // Low down, under the masses, less of the sky is open.
    l*=mix(.84,1.18,smoothstep(620.,1000.,p.y));
    // Inside, the light comes from all round and most from where the sky is open.
    l*=(1.12-.34*fine)*mix((.80+.35*torn)*(1.35+.75*max(cw,ce)*max(m.b,m.a)+.25*d.y),1.,smoothstep(150.,900.,t));
    l*=mix(1.,(.55+.50*torn)*(1.+.50*max(cw,ce)),deep*by);l+=by*(1.-.75*room)*(over*(.30-.12*deep+.22*sat(d.y+.35))+(warm*pow(sat(cw),3.)+west*pow(sat(ce),3.))*.08)*(.6+.6*torn)*(1.-.25*deep);
    l*=mix(vec3(1.),slate,by);if(sum<=0.)front=u;float B=T*A*veil;c+=B*l;reach+=B*t;sum+=B;T*=1.-A;
   }
  }
  past=s;u+=s;if(care<1.)care=min(.99,care*1.2);
 }
 if(sum<.002)return;
 // The light in the openings is many times brighter than any cloud, so what is all but closed is closed.
 // Before the gold itself that begins sooner, or the last tenth of it stains the cloud orange.
 float gold=(1.-smoothstep(.02,.09,abs(d.y)))*smoothstep(.55,.85,max(cw,ce)),shut=smoothstep(mix(.88,.62,gold),mix(.94,.90,gold),sum);c*=mix(1.,1./sum,shut);sum=mix(sum,1.,shut);T*=1.-shut;
 // A ray that comes out of the far side brings the light behind the cloud with it: the bright rim.
 c+=sum*T*(warm*pow(sat(cw),5.)+west*pow(sat(ce),5.))*.16*(1.-smoothstep(.1,.5,abs(d.y)));
 vec3 P=e+d*(reach/sum);vec3 thru=airThrough(e,P);
 // A bank seen across the island from its dark side is one shade of grey on another: it takes on the sky it hangs before.
 float off_=smoothstep(2600.,7000.,reach/sum)*(1.-sat(1.6*max(cw,ce)));if(off_>0.)c=mix(c,skyAt(normalize(vec3(d.x,max(d.y,.03),d.z)),5.5)*sum,.68*off_);
 c=c*thru+airColour(d)*(1.-thru)*sum;
 sheet=vec4(c,sum)*smoothstep(0.,.02,sum);far_=vec4(front,reach/sum,z,0.);
}`;

const FULL = 'varying vec3 ray;uniform mat4 corner;uniform vec4 grid;void main(){vec4 p=corner*vec4(position.xy*grid.xy+grid.zw,1.,1.);ray=p.xyz/p.w-cameraPosition;gl_Position=vec4(position.xy,1.,1.);}';
// Near a bank most rays meet cloud from their first step to their last. There one in four is walked each frame, and the others are what the last
// frame had at that place in the air, held within what the new rays beside them show. A view that stands still ends as every ray would have it.
const FILL = `layout(location=0) out highp vec4 sheet;layout(location=1) out highp vec4 far_;
varying vec3 ray;uniform sampler2D few,fewReach,old,oldReach;uniform vec3 lane;uniform mat4 before;uniform float still;${STOP}
float same(float a,float b){return exp(-9.*abs(log2(max(a,1.)/max(b,1.))));}
void main(){
 ivec2 p=ivec2(gl_FragCoord.xy),k=p-ivec2(lane.yz),most=textureSize(few,0)-1;
 if(still>.5&&(k.x&1)==0&&(k.y&1)==0){sheet=texelFetch(few,k>>1,0);far_=texelFetch(fewReach,k>>1,0);return;}
 vec3 d=normalize(ray);float z=stop(gl_FragCoord.xy,d);
 if(still>.5){sheet=texelFetch(old,p,0);far_=texelFetch(oldReach,p,0);if(same(z,far_.z)>.5)return;}
 vec2 u=vec2(k)*.5,o=floor(u+.5);vec4 s=vec4(0.),lo=vec4(1e9),hi=vec4(-1e9);vec3 r=vec3(1e-6);float w=0.;
 for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){
  ivec2 n=clamp(ivec2(o)+ivec2(i,j),ivec2(0),most);vec2 e=1.5-abs(o+vec2(i,j)-u);vec4 c=texelFetch(few,n,0),f=texelFetch(fewReach,n,0);float like=same(z,f.z),a=e.x*e.y*(like+1e-4);
  s+=a*c;w+=a;r+=vec3(f.xy,1.)*a*(c.a+1e-5);if(like>.3){lo=min(lo,c);hi=max(hi,c);}}
 s/=w;r.xy/=r.z;sheet=s;far_=vec4(r.xy,z,0.);if(lo.a>1e8)return;
 vec4 q=before*vec4(cameraPosition+d*min(r.y,z),1.);if(q.w<=0.)return;vec2 at=q.xy/q.w*.5+.5;if(min(min(at.x,at.y),min(1.-at.x,1.-at.y))<0.)return;
 if(same(z,texelFetch(oldReach,ivec2(at*vec2(textureSize(oldReach,0))),0).z)<.3)return;
 // In motion a new ray is never shown bare, since the scatter is regular and shows as stripes: every pixel is the nine rays about it and what was kept.
 sheet=mix(clamp(textureLod(old,at,0.),lo,hi),s,.4);}`;
const ORDER = [[0, 0], [1, 1], [1, 0], [0, 1]], BLOCK = 16;
export class Clouds {
  constructor(volume, { part = .5, steps = 112, near = 19, growth = .026, soft = .03 } = {}) {
    const { m, out } = gridOf(layBanks()); this.m = m; this.part = part;
    const grid = new THREE.Data3DTexture(out, NX, NY, NZ); grid.format = THREE.RGBAFormat; grid.magFilter = grid.minFilter = THREE.LinearFilter; grid.needsUpdate = true; this.grid = grid;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, 3, -1, 1, -1, 3, 1]), 3));
    this.walk = new THREE.Mesh(g, material({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { corner: { value: new THREE.Matrix4() }, bank: { value: grid }, grid: { value: new THREE.Vector4(1, 1, 0, 0) }, lane: { value: V3(1) }, begin: { value: 0 }, still: { value: 0 }, volume: { value: volume }, rough: { value: new THREE.Vector3(near, growth, soft) }, solid: { value: null }, ahead: { value: V3() }, share: { value: new THREE.Vector2(2, 2) } }, vertexShader: FULL, fragmentShader: WALK(steps) }));
    this.walk.frustumCulled = false; this.stage = new THREE.Scene(); this.stage.add(this.walk);
    const two = () => new THREE.WebGLMultipleRenderTargets(4, 4, 2, { depthBuffer: false, type: THREE.HalfFloatType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false });
    this.sheet = two(); this.last = two(); this.few = two(); this.turn = 0; this.sparing = this.near = this.plenty = false; this.before = new THREE.Matrix4(); this.stood = new THREE.Matrix4(); this.lens = new THREE.Vector2();
    const of = this.walk.material.uniforms;
    this.fill = new THREE.Mesh(g, material({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: FULL, fragmentShader: FILL,
      uniforms: { few: { value: this.few.texture[0] }, fewReach: { value: this.few.texture[1] }, old: { value: null }, oldReach: { value: null }, before: { value: this.before }, still: of.still, corner: of.corner, grid: { value: new THREE.Vector4(1, 1, 0, 0) }, lane: of.lane, solid: of.solid, ahead: of.ahead, share: of.share } }));
    this.fill.frustumCulled = false; this.filling = new THREE.Scene(); this.filling.add(this.fill);
    [inCloud.cloudSheet.value, inCloud.cloudReach.value] = this.sheet.texture;
    // Which blocks of the small picture have any cloud in them. Each looks two pixels past its own edge, which is further than the laying over reads.
    this.held = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    this.find = new THREE.Mesh(g, material({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { ...inCloud }, vertexShader: 'void main(){gl_Position=vec4(position.xy,1.,1.);}',
      fragmentShader: `uniform highp sampler2D cloudSheet;void main(){vec2 n=vec2(textureSize(cloudSheet,0)),o=floor(gl_FragCoord.xy)*${BLOCK}.-1.;float m=0.;
 for(int j=0;j<${BLOCK / 2 + 2};j++)for(int i=0;i<${BLOCK / 2 + 2};i++)m=max(m,textureLod(cloudSheet,(o+2.*vec2(i,j))/n,0.).a);gl_FragColor=vec4(m>0.?1.:0.);}` }));
    this.find.frustumCulled = false; this.finding = new THREE.Scene(); this.finding.add(this.find);
    const square = new THREE.InstancedBufferGeometry(); square.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3)); square.setIndex([0, 1, 2, 0, 2, 3]);
    this.lay = new THREE.Mesh(square, material({
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...inCloud, held: { value: this.held.texture }, solid: this.walk.material.uniforms.solid, corner: this.walk.material.uniforms.corner, ahead: this.walk.material.uniforms.ahead },
      // One square for each block of the small picture, and one with no cloud in it is folded away to nothing.
      vertexShader: `varying vec3 ray;uniform mat4 corner;uniform highp sampler2D held;uniform sampler2D cloudSheet;void main(){
 ivec2 n=textureSize(held,0),b=ivec2(gl_InstanceID%n.x,gl_InstanceID/n.x);vec2 at=min(vec2(1.),(vec2(b)+position.xy)*${BLOCK}./vec2(textureSize(cloudSheet,0)))*2.-1.;
 vec4 p=corner*vec4(at,1.,1.);ray=p.xyz/p.w-cameraPosition;gl_Position=texelFetch(held,b,0).r>0.?vec4(at,1.,1.):vec4(2.,2.,2.,1.);}`,
      fragmentShader: `varying vec3 ray;uniform sampler2D cloudSheet,cloudReach;uniform highp sampler2D solid;uniform vec3 ahead;void main(){
 float z=min(17000.,texelFetch(solid,ivec2(gl_FragCoord.xy),0).r/dot(normalize(ray),ahead));ivec2 most=textureSize(cloudSheet,0)-1;vec2 u=gl_FragCoord.xy/resolution*vec2(textureSize(cloudSheet,0))-.5,o=floor(u+.5),f=u-o;
 // Nine small pixels round this one, each counted by how near it lies and by whether it stopped at the same thing.
 vec4 s=vec4(0.);float w=0.;
 for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){ivec2 k=clamp(ivec2(o)+ivec2(i,j),ivec2(0),most);vec2 e=1.5-abs(vec2(i,j)-f);float a=e.x*e.y,l=texelFetch(cloudReach,k,0).b;a*=exp(-9.*abs(log2(max(z,1.)/max(l,1.))))+1e-4;s+=a*texelFetch(cloudSheet,k,0);w+=a;}
 s/=w;if(s.a<.002)discard;gl_FragColor=s;}`,
    }));
    this.lay.frustumCulled = false; this.over = new THREE.Scene(); this.over.add(this.lay); this.size = new THREE.Vector2();
  }

  // Walks the rays for this view into the small picture, each as far as the first solid thing, and lays it over the world.
  render({ renderer, camera, depth, target, size, fresh = true, all = false }) {
    const u = this.walk.material.uniforms, w = Math.ceil(size.x * this.part), h = Math.ceil(size.y * this.part), P = camera.projectionMatrix; u.corner.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    camera.getWorldDirection(u.ahead.value); u.solid.value = depth; u.share.value.set(size.x / w, size.y / h);
    if (this.sheet.width !== w || this.sheet.height !== h) {
      for (const t of [this.sheet, this.last]) t.setSize(w, h); this.few.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); fresh = true;
      this.held.setSize(Math.ceil(w / BLOCK), Math.ceil(h / BLOCK)); this.lay.geometry.instanceCount = this.held.width * this.held.height;
    }
    // With `plenty` the card has room, and every ray is walked near cloud as well.
    this.near = this.crowd(camera) > (this.near ? .16 : .24); this.sparing = this.near && !this.plenty;
    if (all || (this.sparing && !fresh)) {
      const [x, y] = ORDER[this.turn++ % 4], { width: a, height: b } = this.few, f = this.fill.material.uniforms;
      u.still.value = this.stood.equals(camera.matrixWorld) && this.lens.x === P.elements[0] && this.lens.y === P.elements[5] ? 1 : 0;
      u.lane.value.set(2, x, y); u.begin.value = (this.turn - 1 >> 2) % 16 * .6180339887 % 1; u.grid.value.set(2 * a / w, 2 * b / h, 2 * a / w + (2 * x - 1) / w - 1, 2 * b / h + (2 * y - 1) / h - 1);
      renderer.setRenderTarget(this.few); renderer.render(this.stage, camera);
      [this.sheet, this.last] = [this.last, this.sheet]; [inCloud.cloudSheet.value, inCloud.cloudReach.value] = this.sheet.texture; [f.old.value, f.oldReach.value] = this.last.texture;
      renderer.setRenderTarget(this.sheet); renderer.render(this.filling, camera);
    }
    // With `all` both ways are drawn, so that every shader is built; of a picture that keeps nothing the whole walk is what shows.
    if (fresh || !(all || this.sparing)) { u.lane.value.set(1, 0, 0); u.grid.value.set(1, 1, 0, 0); renderer.setRenderTarget(this.sheet); renderer.render(this.stage, camera); }
    this.before.multiplyMatrices(P, camera.matrixWorldInverse); this.stood.copy(camera.matrixWorld); this.lens.set(P.elements[0], P.elements[5]);
    renderer.setRenderTarget(this.held); renderer.render(this.finding, camera); renderer.setRenderTarget(target); renderer.render(this.over, camera);
  }

  // How much of the view has cloud within a kilometre or so, from nought to one: the measure of what the rays will cost.
  crowd(camera) {
    const e = camera.matrixWorld.elements, P = camera.projectionMatrix.elements, wide = .8 / P[0], high = .8 / P[5]; let met = 0;
    for (let n = 0; n < 35; n++) {
      const a = (n % 7 / 3 - 1) * wide, b = ((n / 7 | 0) / 2 - 1) * high, x = e[0] * a + e[4] * b - e[8], y = e[1] * a + e[5] * b - e[9], z = e[2] * a + e[6] * b - e[10]; let thick = 0;
      for (let t = 80; t < 1300; t *= 1.6) {
        const i = Math.floor((e[12] + x * t - ORIGIN[0]) / CELL), j = Math.floor((e[13] + y * t - ORIGIN[1]) / RISE), k = Math.floor((e[14] + z * t - ORIGIN[2]) / CELL);
        if (i >= 0 && j >= 0 && k >= 0 && i < NX && j < NY && k < NZ) thick = Math.max(thick, this.m[(k * NY + j) * NX + i]);
      }
      met += Math.min(1, thick * 2);
    }
    return met / 35;
  }

  // How thick the cloud is at a point, for the few metres of it that lie in front of the aircraft.
  thickness(p) {
    // Between the middles of eight cells: read from one cell alone, a light in the cloud would jump where the next begins.
    const x = (p.x - ORIGIN[0]) / CELL - .5, y = (p.y - ORIGIN[1]) / RISE - .5, z = (p.z - ORIGIN[2]) / CELL - .5, i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    if (i < 0 || j < 0 || k < 0 || i > NX - 2 || j > NY - 2 || k > NZ - 2) return 0;
    let m = 0; for (let n = 0; n < 8; n++) { const a = n & 1, b = n >> 1 & 1, c = n >> 2; m += this.m[((k + c) * NY + j + b) * NX + i + a] * (a ? x - i : 1 - x + i) * (b ? y - j : 1 - y + j) * (c ? z - k : 1 - z + k); }
    return Math.max(0, m - .35) * .02;
  }
}

// Water thrown up behind the pipes: a box of torn mist lying on the runway, walked in its own space.
export function buildSpray(scene, volume, steps = 16) {
  const box = new THREE.BoxGeometry(34, 7.5, 58); box.translate(0, 3.75, 31);
  const m = material({
    transparent: true, depthTest: false, depthWrite: false, side: THREE.BackSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { ...inCloud, solid: { value: null }, ahead: { value: V3() }, volume: { value: volume }, eye: { value: V3() }, power: { value: 0 }, fires: { value: [V3(), V3()] }, aft: { value: V3(0, 0, 1) } },
    vertexShader: 'varying vec3 lp,wp;void main(){lp=position;wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `precision highp sampler3D;varying vec3 lp,wp;${COVER}
uniform highp sampler2D solid;uniform vec3 ahead;uniform sampler3D volume;uniform vec3 eye,fires[2],aft;uniform float power;
// Light from each pipe and the flame behind it: from the nearest point of that short line, less what mist it has crossed.
float fire(vec3 p,float thick){float l=0.;for(int i=0;i<2;i++){vec3 q=p-fires[i];float t=clamp(dot(q,aft),0.,5.5);q-=aft*t;float r2=dot(q,q);l+=(1.-.13*t)*exp(-sqrt(r2)*(.10+.30*thick))/(.35+r2);}return l;}
void main(){
 vec3 d=normalize(lp-eye),inv=1./(abs(d)+1e-6)*mix(vec3(-1.),vec3(1.),step(0.,d)),a=(vec3(-17.,0.,3.3)-eye)*inv,b=(vec3(17.,7.5,54.3)-eye)*inv,n=min(a,b),f=max(a,b);
 float t0=max(max(n.x,n.y),max(n.z,0.)),t1=min(min(f.x,texelFetch(solid,ivec2(gl_FragCoord.xy),0).r/dot(normalize(wp-cameraPosition),ahead)),min(f.y,f.z));
 // The mist widens and rises as it goes: outside three leaning planes there is none, so the ray is cut to them and its steps are spent inside.
 vec3 lean=vec3(.2745,.2745,.2118),o_=vec3(eye.x,-eye.x,eye.y)-lean*eye.z-vec3(2.379,2.379,1.842),b_=vec3(d.x,-d.x,d.y)-lean*d.z;b_+=mix(vec3(-1e-6),vec3(1e-6),step(0.,b_));vec3 cut=-o_/b_,in_=mix(cut,vec3(0.),step(0.,b_)),out_=mix(vec3(1e6),cut,step(0.,b_));
 t0=max(t0,max(in_.x,max(in_.y,in_.z)));t1=min(t1,min(out_.x,min(out_.y,out_.z)));if(t1<=t0)discard;
 float s=(t1-t0)/${steps}.,T=1.;vec3 c=vec3(0.),sky_=fill(vec3(0.,1.,0.))*.78;
 for(int i=0;i<${steps};i++){
  // Even steps, with the mist read as softly as a step is long: no pattern, and nothing between two steps to miss.
  vec3 p=eye+d*(t0+(float(i)+.5)*s);float z=p.z,wide=2.6+z*.30,high=1.0+z*.115;
  // Two jets lie close together and roll outwards from the line between them as they slow.
  float x=abs(p.x),curl=x/wide,body=exp(-pow(max(0.,curl-.35)*1.9,2.)*2.)*exp(-p.y/high*1.25)*smoothstep(2.,9.,z)*(1.-smoothstep(30.,60.,z));body*=.80+.20*smoothstep(.0,2.2,x);body-=.10;if(body<0.)continue;
  vec3 w=vec3(p.x*.085-p.x/sqrt(1.+p.x*p.x)*p.y*.07,p.y*.13-time*.10+x*x/(1.+x)*.05,p.z*.046-time*1.05);
  float soft=log2(max(1.,s*2.6)),m=textureLod(volume,w,soft).r*.72;
  // Air with no mist in it adds nothing: leave it before the second reading and the light of the fires, which are the dear parts.
  if(body*1.62<(.5-m)*2.15)continue;
  float q=sat((body*1.62-(1.-m-textureLod(volume,w*2.7+.3,soft+1.2).g*.5)*2.15)*1.5);if(q<=0.)continue;
  float A=1.-exp(-q*s*.62*power);
  vec3 l=sky_*(.95+.50*exp(-q*2.))+vec3(1.,.27,.05)*.50*fire(p,q);
  c+=T*A*l;T*=1.-A;if(T<.004)break;
 }
 float a_=1.-T;if(a_<.004)discard;gl_FragColor=vec4(c,a_)*unclouded(distance(wp,cameraPosition));}`,
  });
  const mesh = new THREE.Mesh(box, m); mesh.renderOrder = 13; mesh.visible = false; mesh.frustumCulled = false; scene.add(mesh);
  mesh.onBeforeRender = (r, s, camera) => { m.uniforms.eye.value.copy(camera.position); mesh.worldToLocal(m.uniforms.eye.value); m.uniformsNeedUpdate = true; };
  return mesh;
}
