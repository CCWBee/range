// The built island: the packed tables it is read from, its buildings with their rooms, the modelled landmarks, and the
// light its lamps throw on the ground.
import * as THREE from '../../vendor/three.module.js';
import { column } from '../shared/town/reference.mjs';
import { material, GRANITE } from './glsl.js';
import { LAMPLIGHT } from './land.js';

const KIND = { f4: Float32Array, u4: Uint32Array, u1: Uint8Array };
// Some servers unpack a .gz on the way and some do not, so the first two bytes decide.
export async function unpack(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  const b = await r.arrayBuffer(), h = new Uint8Array(b, 0, 2); if (h[0] !== 31 || h[1] !== 139) return b;
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export async function loadTown(data, town, { step = 4 } = {}) {
  const json = (u) => fetch(u).then((r) => r.json());
  const [head, body, all, districts, sea, light, tint, berths, streaks, sites, stone] = await Promise.all([json(data + 'town.json'), unpack(data + 'town.bin.gz'), json(town + 'town.json'), json(town + 'districts.json'), json(town + 'sealights.json'), unpack(`${town}light${step}.bin.gz`), unpack(town + 'lightcolour.bin.gz'), unpack(town + 'berths.bin.gz'), unpack(town + 'streaks.bin.gz'), json(town + 'landmarks.json'), unpack(town + 'landmarks.bin.gz')]);
  const part = (k) => new KIND[head[k].type](body, head[k].at, head[k].shape.reduce((a, b) => a * b));
  const table = (name, buffer, fields) => Object.fromEntries(fields.map((f) => [f, column(all[name], buffer, f)]));
  const s = table('streaks', streaks, ['x', 'z', 'height', 'intensity', 'near', 'far', 'colour']);
  return {
    all, head, districts, sea, houses: part('houses'), rooms: part('rooms'), outlines: part('outlines'), lamps: part('lamps'), tones: part('tones'), light: { meta: all[`light${step}`], data: light, tint, tintMeta: all.lightcolour }, sites, stone,
    berths: table('berths', berths, ['x', 'z', 'heading', 'length', 'beam', 'mast', 'kind', 'seed']),
    streaks: Array.from({ length: all.streaks.count }, (_, i) => ({ x: s.x[i], z: s.z[i], height: s.height[i], intensity: s.intensity[i], near: s.near.subarray(i * 16, i * 16 + 16), far: s.far.subarray(i * 16, i * 16 + 16), colour: [...s.colour.subarray(i * 3, i * 3 + 3)] })),
  };
}
export async function loadTraffic(data, town, all, head) {
  const [packed, rows] = await Promise.all([unpack(data + 'roads.bin.gz'), unpack(town + 'traffic.bin.gz')]), b = new Uint8Array(packed), n = head.roads.shape[2], roads = new Uint16Array(n * 4);
  for (let c = 0; c < 4; c++) { let v = 0; const lo = c * n, hi = (4 + c) * n; for (let i = 0; i < n; i++) { v = v + b[lo + i] + b[hi + i] * 256 & 65535; roads[i * 4 + c] = v; } }
  return { roads, bore: head.bore, rows: Object.fromEntries(['start', 'count', 'phase', 'kind', 'lamp'].map((f) => [f, column(all.traffic, rows, f)])) };
}

// ---- light on the ground ---------------------------------------------------------------------------
export function lightMap({ meta, data, tint, tintMeta }) {
  const [wide, tall] = meta.atlas.size, [across, down] = meta.index.size;
  const map = new THREE.DataTexture(new Uint16Array(data, meta.atlas.offset, wide * tall), wide, tall, THREE.RedFormat, THREE.HalfFloatType); map.minFilter = map.magFilter = THREE.LinearFilter; map.needsUpdate = true;
  const index = new THREE.DataTexture(new Uint16Array(data, meta.index.offset, across * down), across, down, THREE.RedIntegerFormat, THREE.UnsignedShortType); index.internalFormat = 'R16UI'; index.unpackAlignment = 2; index.needsUpdate = true;
  const colour = new THREE.DataTexture(new Uint8Array(tint), ...tintMeta.size, THREE.RedFormat); colour.minFilter = colour.magFilter = THREE.LinearFilter; colour.unpackAlignment = 1; colour.needsUpdate = true;
  return { map, index, colour, bytes: wide * tall * 2 + across * down * 2 + tint.byteLength };
}

// ---- buildings -------------------------------------------------------------------------------------
const HOUSE_VERTEX = `
uniform highp usampler2D rooms;attribute vec4 info;varying vec3 wp,wn;varying vec4 f;flat varying uvec4 room;
void main(){wp=position;wn=normal;f=info;int i=int(info.w/8.);room=texelFetch(rooms,ivec2(i%128,i/128),0);gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
const HOUSE_FRAGMENT = LAMPLIGHT + `
varying vec3 wp,wn;varying vec4 f;flat varying uvec4 room;uniform vec3 walls[13];
// The same sum as the table's own, so the rooms that are lit are the ones it counted.
uint dice(uint seed,uint a,uint b){uint h=seed^(a*0x85EBCA6Bu)^(b*0xC2B2AE35u);h=(h^(h>>15))*0x2C1B3C6Du;h=(h^(h>>12))*0x297A2D39u;return h^(h>>15);}
uint byte(uint v,int k){return (v>>uint(k*8))&255u;}
void main(){
 vec3 N=normalize(wn),V=wp-cameraPosition;float d=length(V);V/=d;float code=mod(f.w,8.);uint sown=room.x&65535u;float seed=float(sown);
 float a=hash(vec2(seed,1.)),b=hash(vec2(seed,2.)),foot=d*pixel;vec3 c;vec3 glow=vec3(0.);
 vec2 fx=dFdx(f.xy),fy=dFdy(f.xy);float occ=1.,rough=.85,win=0.;vec3 pane=vec3(0.);int what=MAT_RENDER;
 if(code<2.5){
  uint coat=byte(room.z,0);float big=step(1.5,code),storeys=float(byte(room.x,2)),rise=max(2.3,f.z/max(1.,storeys));c=walls[coat]*.72*(.82+.32*b);c=max(vec3(0.),mix(vec3(dot(c,vec3(.25,.6,.15))),c,1.5));
  if(coat>=6u&&coat<=8u)c*=1.+.30*noise(vec2(f.x*2.2,f.y*4.))*sat(1.5-foot*3.);
  if(big>.5)c*=1.-.12*sat(1.4-foot*3.)*step(.5,fract(f.x*1.4));
  c*=1.+.10*noise(vec2(f.x*.6,f.y*.5)+seed)-.16*sat(1.-f.y*.5);
  bool sheet=coat>=10u;vec2 bay=vec2(sheet?2.4:2.9,rise),g=vec2(f.x/bay.x,f.y/bay.y),id=floor(g),u=fract(g)-.5;
  float has=step(sheet?.02:.20,hash(id+seed*1.7))*step(f.y,f.z-.2)*step(.3,f.y);
  vec2 half_=sheet?vec2(.40,.33):vec2(.19,.24);vec2 aa=vec2(foot)/bay*.7+.012;
  vec2 e=(1.-smoothstep(half_-aa,half_+aa,abs(u-vec2(0.,.04))));win=e.x*e.y*has;
  vec2 e2=(1.-smoothstep(half_+.045-aa,half_+.045+aa,abs(u-vec2(0.,.04))));float frame=e2.x*e2.y*has-win;
  uint storey=uint(max(0.,id.y)),h=dice(sown,storey,uint(id.x+512.)>>1),share=storey>0u?byte(room.y,0):byte(room.y,2),level=storey>0u?byte(room.y,1):byte(room.y,3);
  float lit=(h&255u)<share?.35+float(level*(80u+((h>>8)&127u)))/16000.:0.,warm=float(byte(room.z,2))/255.+float(byte(room.z,3))/255.*(float((h>>15)&255u)/127.5-1.);
  if(coat>=6u&&coat<=8u)what=MAT_GRANITE;if(sheet)rough=.5;
  vec3 R=reflect(V,N);pane=skyAt(normalize(vec3(R.x,abs(R.y)+.12,R.z)),4.)*.30+vec3(.006);
  c=mix(c,vec3(.42),sat(frame)*.6*(sheet?0.:1.));
  c*=mix(.55,1.,step(rise,f.y));occ=mix(.42,1.,sat(f.y/3.))*mix(.80,1.,sat((f.z-f.y)*1.8));
  // Curtains, blinds and what stands behind them: no two panes are the same flat square of light.
  float inside=.62+.5*hash(id*5.+seed)*smoothstep(-.3,.25,u.y+.25*hash(id+7.))+.22*step(.5,hash(id*3.+floor(u.x*8.)));inside*=mix(.10,1.45,pow(hash(id*9.+seed*.3),2.));
  glow=win*lit*inside*mix(vec3(1.,.47,.15),vec3(.95,.80,.58),sat(warm))*(1.-smoothstep(520.,1000.,d));
 }else if(code<4.5){
  uint roof=byte(room.z,1);c=roof==6u?vec3(.125,.062,.044):b<.80?vec3(.052,.056,.066):vec3(.075,.074,.072);
  c*=.8+.5*hash(vec2(seed,3.));
  if(code>3.5)c=(roof==4u?vec3(.13,.135,.14):vec3(.080,.080,.080))*(.7+.7*b);
  float rows=sat(1.4-foot*7.);c*=1.+(code<3.5?.16:0.)*rows*sin(f.y*17.)+.22*noise(vec2(f.x*.7,f.y*.7)+seed)*sat(1.5-foot);
  what=code>3.5?MAT_ASPHALT:MAT_SLATE;rough=.6;
 }else c=vec3(.13,.09,.07)*(.7+.6*b);
 Surface s=matMean(what);if(laid>.5&&foot<.05){vec3 X=normalize(vec3(N.z,0.,-N.x)+vec3(1e-4,0.,0.));s=matAt(what,f.xy,fx,fy,X,cross(N,X));}
 s=matOver(s,what,c*1.1,rough);DayLight day=dayLight(s.base,matNormal(s,N),N,-V,matRough(s),0.,s.occ*occ);
 // A wet roof gives back the low sky where it is seen along its slope, and so no two slopes are alike.
 if(code>2.5&&code<4.5){vec3 R=reflect(V,N);day.specular=max(day.specular,skyAt(normalize(vec3(R.x,abs(R.y)+.05,R.z)),5.6)*(.04+.6*pow(1.-sat(-dot(V,N)),4.))*.55);}
 // The street's lamps light the foot of the wall that faces them.
 if(d<2600.&&N.y<.5)glow+=(day.diffuse*.9+.004)*lamplight(wp.xz+N.xz*2.5)*luxBox.w*1.6*exp(-max(0.,f.y)*.24)*(1.-smoothstep(1500.,2600.,d))*(1.-win*.9);
 gl_FragColor=sent(mix(day.diffuse+day.specular,pane,win*.9),glow,wp);
}`;

export function buildHouses(scene, town, { chimneys = true, lit = {}, gone = () => false } = {}) {
  const H = town.houses, P = town.outlines, count = H.length / 10, cells = new Map(), rooms = [], unit = .2;
  const cellOf = (x, z) => { const k = `${Math.floor(x / 2500)},${Math.floor(z / 2500)}`; if (!cells.has(k)) cells.set(k, { p: [], n: [], f: [], x: [] }); return cells.get(k); };
  const quad = (o, pts, n, uv, top, code) => {
    const s = o.p.length / 3; pts.forEach((q, i) => { o.p.push(...q); o.n.push(n[0] * 127, n[1] * 127, n[2] * 127); o.f.push(uv[i][0], uv[i][1], top, code); });
    o.x.push(s, s + 1, s + 2); if (pts.length === 4) o.x.push(s, s + 2, s + 3);
  };
  const ramp = town.all.lightcolour.ramp, die = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < count; i++) {
    const [x, z, turn, L, W, tall, base, drop, n, first] = H.subarray(i * 10, i * 10 + 10); if (gone(x, z)) continue;
    const o = cellOf(x, z), roofed = town.rooms[i * 4 + 2] >> 8 & 255, code = (k) => i * 8 + k;
    const ca = Math.cos(turn), sa = Math.sin(turn), at = (u, v, y) => [x + u * ca - v * sa, y, z + u * sa + v * ca], dir = (u, v, y = 0) => [u * ca - v * sa, y, u * sa + v * ca];
    const floor = base - 1.2, ground = base + Math.min(drop, 1.5), flat = roofed === 3 || roofed === 5, hall = roofed === 4, edge = []; let walk = 0;
    if (n) {
      const top = ground + tall, ring = []; for (let k = 0; k < n; k++) ring.push([P[(first + k) * 2], P[(first + k) * 2 + 1]]);
      for (let k = 0; k < n; k++) {
        const a = ring[k], b = ring[(k + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < .05) continue; edge.push([a[0], a[1], b[0], b[1], l, dz / l, -dx / l]); walk += l;
        const from = Math.round((walk - l) / 5.8) * 5.8;
        quad(o, [[a[0], floor, a[1]], [a[0], top, a[1]], [b[0], top, b[1]], [b[0], floor, b[1]]], [dz / l, 0, -dx / l], [[from, floor - ground], [from, tall], [from + l, tall], [from + l, floor - ground]], tall, code(hall ? 2 : 1));
      }
      const shape = ring.map(([a, b]) => new THREE.Vector2(a, b)), s = o.p.length / 3;
      for (const [a, b] of ring) { o.p.push(a, top, b); o.n.push(0, 127, 0); o.f.push(a - x, b - z, 0, code(4)); }
      for (const t of THREE.ShapeUtils.triangulateShape(shape, [])) { const A = ring[t[0]], B = ring[t[1]], C = ring[t[2]]; const up = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]) > 0; o.x.push(s + t[0], s + (up ? t[1] : t[2]), s + (up ? t[2] : t[1])); }
    } else {
      const shed = hall || L * W > 420, rise = flat ? 0 : shed ? Math.min(3, W * .10) : Math.min(4.2, W * .42), a = L / 2, b = W / 2, y0 = floor, y1 = ground + tall, y2 = y1 + rise, h = tall, wall = code(hall ? 2 : 1), lap = shed ? .2 : .35, hip = !shed && (roofed === 1 || roofed === 2) ? Math.min(b, a * .8) : 0;
      quad(o, [at(-a, b, y0), at(-a, b, y1), at(a, b, y1), at(a, b, y0)].reverse(), dir(0, 1), [[0, y0 - ground], [0, h], [L, h], [L, y0 - ground]].reverse(), h, wall);
      quad(o, [at(a, -b, y0), at(a, -b, y1), at(-a, -b, y1), at(-a, -b, y0)].reverse(), dir(0, -1), [[58, y0 - ground], [58, h], [58 + L, h], [58 + L, y0 - ground]].reverse(), h, wall);
      for (const e of [1, -1]) {
        const k = e > 0 ? 116 : 174; quad(o, [at(e * a, e * b, y0), at(e * a, e * b, y1), at(e * a, -e * b, y1), at(e * a, -e * b, y0)].reverse(), dir(e, 0), [[k, y0 - ground], [k, h], [k + W, h], [k + W, y0 - ground]].reverse(), h, wall);
        const p = at(e * a, 0, 0), q = at(0, e * b, 0), v = dir(0, 1), w = dir(1, 0); edge.push([p[0] - v[0] * b, p[2] - v[2] * b, p[0] + v[0] * b, p[2] + v[2] * b, W, ...[dir(e, 0)[0], dir(e, 0)[2]]], [q[0] - w[0] * a, q[2] - w[2] * a, q[0] + w[0] * a, q[2] + w[2] * a, L, ...[dir(0, e)[0], dir(0, e)[2]]]); walk += L + W;
        if (flat) continue;
        if (!hip) quad(o, [at(e * a, e * b, y1), at(e * a, 0, y2), at(e * a, -e * b, y1)].reverse(), dir(e, 0), [[k, h], [k + b, h + rise], [k + W, h]].reverse(), h, wall);
        else quad(o, [at(e * (a + lap), e * (b + lap), y1 - lap * rise / b), at(e * (a - hip), 0, y2 + .02), at(e * (a + lap), -e * (b + lap), y1 - lap * rise / b)].reverse(), dir(e * .7, 0, .7), [[0, 0], [b, W * .6], [W, 0]].reverse(), 0, code(3));
        const m = Math.hypot(b, rise), over = lap * rise / b, slope = m + lap;
        const roof = [at(-a - lap, e * (b + lap), y1 - over), at(-a - (hip ? -hip : lap), 0, y2 + .02), at(a + (hip ? -hip : lap), 0, y2 + .02), at(a + lap, e * (b + lap), y1 - over)], uv = [[0, 0], [hip, slope], [L - hip, slope], [L, 0]];
        quad(o, e > 0 ? roof.reverse() : roof, dir(0, e * rise / m, b / m), e > 0 ? uv.reverse() : uv, 0, code(shed ? 4 : 3));
      }
      if (flat) quad(o, [at(-a, -b, y1), at(-a, b, y1), at(a, b, y1), at(a, -b, y1)], [0, 1, 0], [[0, 0], [0, W], [L, W], [L, 0]], 0, code(4));
      if (chimneys && !shed && !flat && L > 6) for (const e of (i % 3 ? [1] : [1, -1])) {
        const c = e * (a - .5 - hip), t = y2 + 1.1, s = .42; const q = [[c - s, -s], [c + s, -s], [c + s, s], [c - s, s]];
        for (let k = 0; k < 4; k++) { const A = q[k], B = q[(k + 1) % 4]; quad(o, [at(A[0], A[1], y2 - 1), at(A[0], A[1], t), at(B[0], B[1], t), at(B[0], B[1], y2 - 1)], dir([0, 1, 0, -1][k], [-1, 0, 1, 0][k]), [[0, 0], [0, 1], [1, 1], [1, 0]], 0, code(5)); }
        quad(o, q.map(([u, v]) => at(u, v, t)).reverse(), [0, 1, 0], [[0, 0], [0, 1], [1, 1], [1, 0]], 0, code(5));
      }
    }
    // From far off a building is a few points of light on its walls, at rooms picked by lot, sharing out what all its rooms give.
    const glow = town.rooms[i * 4 + 3] * unit; if (glow < 1 || !edge.length) continue;
    const storeys = Math.max(1, town.rooms[i * 4] >> 16 & 255), many = Math.max(1, Math.min(9, Math.round(glow / 230)));
    let sum = 0; const share = Array.from({ length: many }, (_, k) => { const v = .35 + die(i, k + 20) ** 2 * 1.6; sum += v; return v; });
    for (let k = 0; k < many; k++) {
      let s = die(i, k) * walk, e = edge[0]; for (e of edge) { if (s < e[4]) break; s -= e[4]; } const t = Math.min(.95, Math.max(.05, s / e[4])), y = ground + (Math.floor(die(i, k + 40) * storeys) + .55) * tall / storeys;
      const warm = Math.max(0, Math.min(1, (town.rooms[i * 4 + 2] >>> 16 & 255) / 255 + (town.rooms[i * 4 + 2] >>> 24) / 255 * (die(i, k + 60) * 2 - 1))) * 3, r = Math.min(2, Math.floor(warm)), v = warm - r;
      rooms.push([e[0] + (e[2] - e[0]) * t + e[5] * .4, y, e[1] + (e[3] - e[1]) * t + e[6] * .4, glow * share[k] / sum, ...[0, 1, 2].map((c) => ramp[r][c] * (1 - v) + ramp[r + 1][c] * v)]);
    }
  }
  const tall = Math.ceil(count / 128), bits = new Uint32Array(128 * tall * 4); bits.set(town.rooms.subarray(0, count * 4));
  const map = new THREE.DataTexture(bits, 128, tall, THREE.RGBAIntegerFormat, THREE.UnsignedIntType); map.internalFormat = 'RGBA32UI'; map.needsUpdate = true;
  const coats = new Float32Array(Object.values(town.districts.walls).flat());
  const m = material({ surfaced: true, vertexShader: HOUSE_VERTEX, fragmentShader: HOUSE_FRAGMENT, side: THREE.DoubleSide, uniforms: { ...lit, rooms: { value: map }, walls: { value: coats } } }), group = new THREE.Group();
  for (const o of cells.values()) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(o.n), 3, true));
    g.setAttribute('info', new THREE.Float32BufferAttribute(o.f, 4)); g.setIndex(o.x); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, m); mesh.matrixAutoUpdate = false; mesh.renderOrder = 1; group.add(mesh);
  }
  scene.add(group); return { group, rooms };
}

// ---- the harbour -----------------------------------------------------------------------------------
// Walls standing on the mapped edge of the quays, the quays themselves, their coping, and the floating walkways.
export function buildHarbour(scene, data, lit) {
  const [n, m] = new Uint32Array(data, 0, 2), g = new THREE.BufferGeometry(), four = new Int8Array(data, 8 + n * 12, n * 4), normal = new Int8Array(n * 3), kind = new Float32Array(n);
  for (let i = 0; i < n; i++) { normal.set(four.subarray(i * 4, i * 4 + 3), i * 3); kind[i] = four[i * 4 + 3]; }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(data, 8, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(normal, 3, true)); g.setAttribute('kind', new THREE.BufferAttribute(kind, 1)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(data, 8 + n * 16, m), 1)); g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, material({
    side: THREE.DoubleSide, uniforms: { ...lit }, vertexShader: 'attribute float kind;varying vec3 wp,wn;varying float k;void main(){wp=position;wn=normal;k=kind;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragmentShader: `${GRANITE}${LAMPLIGHT}varying vec3 wp,wn;varying float k;
void main(){
 vec3 N=normalize(wn),V=wp-cameraPosition;float d=length(V),foot=d*pixel,y=wp.y-SEA,wet,run=dot(wp.xz,vec2(-N.z,N.x));V/=d;vec3 c;
 float a=fbmOver(wp.xz*.13+3.,4,foot*.13),b=fbmOver(vec2(run*.6,wp.y*.9)+wp.xz*.01,4,foot*.9),grit=foot<.12?noise(wp.xz*11.+wp.y*7.)*sat(1.6-foot*12.):0.;
 if(k<.5){
  // The old basins are dressed granite, the newer ones concrete, and below the tide line both are weed.
  bool old=wp.x>3010.&&wp.x<3570.&&wp.z<-5835.;vec2 q=vec2(run,wp.y)/(old?vec2(1.35,.52):vec2(7.5,3.));q.x+=.5*mod(floor(q.y),2.);vec2 id=floor(q),e=(.5-abs(fract(q)-.5))*(old?vec2(1.35,.52):vec2(7.5,3.));
  float joint=(1.-smoothstep(.02+foot*.4,.05+foot,min(e.x,e.y)))*sat((old?.35:2.)/max(foot,.01)*.12);
  c=(old?mix(vec3(.150,.122,.108),vec3(.215,.180,.160),hash(id)):vec3(.190,.186,.178)*(.92+.16*hash(id)))*(1.+.5*b+.2*grit)*(1.-.55*joint);
  c*=1.-.35*smoothstep(.1,.5,noise(vec2(run*.7,wp.y*.12)));float line=1.-smoothstep(1.2,2.3,y+.5*b);c=mix(c,vec3(.026,.030,.016)*(1.+.6*b),line);wet=.35+.5*line;
  // A timber fender down the wall every few metres.
  float post=abs(fract(run/9.)-.5)*9.;c=mix(c,vec3(.040,.032,.026),(1.-smoothstep(.16,.20+foot,post))*sat(1.4-foot*2.));
  c*=mix(.45,1.,sat(y*.6+.2));
 }else if(k<1.5){vec2 q=wp.xz*mat2(.83,.56,-.56,.83)/6.,e=(.5-abs(fract(q)-.5))*6.;c=vec3(.082,.081,.078)*(1.+.5*a+.22*grit)*(.88+.24*hash(floor(q)))*(1.-.4*(1.-smoothstep(.03+foot*.4,.08+foot,min(e.x,e.y)))*sat(.6-foot));wet=.45+.9*max(0.,a);}
 else if(k<2.5){c=vec3(.230,.212,.192)*(1.+.4*a+.2*grit);wet=.3;}
 else{float board=foot<.3?smoothstep(.42,.5,abs(fract((wp.x*.8+wp.z*.6)*3.)-.5))*sat(1.4-foot*6.):0.;c=vec3(.150,.140,.122)*(1.-.45*board)*(1.+.3*a);if(N.y<.5)c*=.45;wet=.35;}
 DayLight day=dayLight(min(c*(N.y>.5?vec3(2.2,2.1,1.95):vec3(3.2,2.8,2.35)),vec3(.95)),N,N,-V,mix(.80,.35,sat(wet)),0.,1.);vec3 o=day.diffuse;vec3 R=reflect(V,N);R.y=abs(R.y)+.03;float F=.04+.96*pow(1.-sat(-dot(V,N)),5.);
 if(N.y>.5){float pool=smoothstep(.42,.62,wet);o=mix(o,skyAt(normalize(R),mix(5.4,2.6,pool)),min(1.,F*1.5)*mix(.35,1.,pool));}else o+=day.specular;
 vec3 own=(c*.9+.004)*lamplight(wp.xz+N.xz*2.)*luxBox.w*(N.y>.5?1.:1.3*exp(-max(0.,3.4-y)*.35));
 gl_FragColor=sent(o,own,wp);
}`,
  })); mesh.matrixAutoUpdate = false; mesh.renderOrder = 1.4; scene.add(mesh); return mesh;
}

// ---- landmarks -------------------------------------------------------------------------------------
// The town's own tall and old buildings, modelled one by one. Their rooms are lit by the same kind of lot as the houses'.
export function buildLandmarks(scene, { sites, stone, all }, { detail = true } = {}) {
  const n = all.landmarks.vertices, view = new DataView(stone), p = new Float32Array(n * 3), no = new Int8Array(n * 3), kind = new Float32Array(n * 2), x = [], index = new Uint16Array(stone, all.landmarks.indexOffset);
  sites.sites.forEach((s, k) => {
    for (let i = s.baseVertex; i < s.baseVertex + s.vertices; i++) { for (let c = 0; c < 3; c++) { p[i * 3 + c] = view.getFloat32(i * 16 + c * 4, true) + s.position[c]; no[i * 3 + c] = view.getInt8(i * 16 + 12 + c); } kind[i * 2] = view.getUint8(i * 16 + 15); kind[i * 2 + 1] = k; }
    for (let i = 0; i < (detail ? s.indices : s.indicesWithoutDetail); i++) x.push(index[s.firstIndex + i] + s.baseVertex);
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(no, 3, true)); g.setAttribute('kind', new THREE.BufferAttribute(kind, 2)); g.setIndex(x); g.computeBoundingSphere();
  const dark = sites.sites.map((s) => (/Church|Power|waste|Quarry/.test(s.name) ? 0 : 1)), low = sites.sites.map((s) => s.position[1]);
  const m = material({
    side: THREE.DoubleSide, uniforms: { colours: { value: sites.materials.map((q) => new THREE.Vector4(...q.colour, q.roughness)) }, homes: { value: dark }, ground: { value: low } },
    vertexShader: `attribute vec2 kind;varying vec3 wp,wn;flat varying vec2 k;void main(){wp=position;wn=normal;k=kind;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 wp,wn;flat varying vec2 k;uniform vec4 colours[${sites.materials.length}];uniform float homes[${sites.sites.length}],ground[${sites.sites.length}];
void main(){
 vec3 N=normalize(wn),V=wp-cameraPosition;float d=length(V),foot=d*pixel;V/=d;if(!gl_FrontFacing)N=-N;int s=int(k.y+.5);vec4 q=colours[int(k.x+.5)];vec3 c=q.rgb*.75,glow=vec3(0.),R=reflect(V,N),pane=vec3(0.);float win=0.;
 c*=1.+.10*noise(vec2(wp.x+wp.z,wp.y)*.5);bool glass=q.a<.2;
 if(abs(N.y)<.4&&homes[s]>.5&&k.x<5.5||glass){
  vec2 g=vec2(dot(wp.xz,normalize(vec2(1e-5-N.z,N.x)))/2.7,(wp.y-ground[s])/3.0),id=floor(g),u=fract(g)-.5,aa=vec2(foot)/2.8*.7+.01,e=(1.-smoothstep(vec2(.27,.25)-aa,vec2(.27,.25)+aa,abs(u-vec2(0.,.04))));
  if(glass)e=(1.-smoothstep(vec2(.45,.40)-aa,vec2(.45,.40)+aa,abs(u)));
  // Close to, the rooms that are lit; past a kilometre only the few brightest, so that no floor draws a line.
  float far=smoothstep(600.,1500.,d),h=hash(floor(id*vec2(.5,1.))+k.y*7.);win=e.x*e.y*step(.3,wp.y-ground[s]);pane=skyAt(normalize(vec3(R.x,abs(R.y)+.12,R.z)),4.)*.34+vec3(.006);
  glow=homes[s]*win*step(mix(.68,.93,far),h)*mix(.10+1.3*pow(fract(h*31.),2.),.25+.75*fract(h*31.),far)*(1.+.8*far)*mix(vec3(1.,.50,.18),vec3(.95,.82,.62),fract(h*77.))*(1.-.7*smoothstep(1500.,4000.,d));
 }
 DayLight day=dayLight(c*1.1,N,N,-V,q.a,0.,1.);
 gl_FragColor=sent(mix(day.diffuse+day.specular,pane,win*.9),glow,wp);
}`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.matrixAutoUpdate = false; mesh.renderOrder = 1; scene.add(mesh); return mesh;
}
