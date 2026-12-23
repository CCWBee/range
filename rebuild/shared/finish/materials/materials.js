// The surface sets: loads them into two texture arrays, and gives the shader code that lays them on anything.
// How to use it is in NOTES.md.
import * as THREE from '../../../../vendor/three.module.js';

const FULL = 1024, plain = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
const num = (v) => { const s = String(+(+v).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.'; };

// The stored sheets hold their numbers as grey planes, one under another, so that none is thinned as a colour is. This
// puts them together into one layer and one level of the two arrays.
const PACK = `precision highp float;precision highp int;uniform sampler2D colour,planes;uniform int part,left,rows;out vec4 o;
float plane(ivec2 p,int k){return texelFetch(planes,p+ivec2(left,rows*k),0).g;}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);
 if(part==0){vec3 c=texelFetch(colour,p+ivec2(left,0),0).rgb;o=vec4(mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)),plane(p,0));}
 else o=vec4(plane(p,1),plane(p,2),plane(p,3),plane(p,4));}`;

export class Materials {
  // `size` is 1024 or 512, the side of a set in texels. `only` names the sets to hold, for a page that needs few.
  // Resolves once every set can be drawn, from the small levels; `whole` resolves when the sharpest have come.
  static async load(renderer, { base = new URL('./', import.meta.url).href, size = FULL, only = null, anisotropy = 8 } = {}) {
    const get = async (n) => { const r = await fetch(base + n); if (!r.ok) throw new Error(`${n}: status ${r.status}`); return r; };
    const [map, packed] = await Promise.all([get('materials.json').then((r) => r.json()), get('small.bin.gz').then((r) => r.arrayBuffer())]);
    const small = new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    const m = new Materials(); Object.assign(m, { base, map, size, small, renderer, get, sets: map.sets.filter((s) => !only || only.includes(s.name)) });
    m.kinds = Object.fromEntries(m.sets.map((s, i) => [s.name, i])); m.levels = Math.log2(size) + 1;
    const array = (space) => {
      const t = new THREE.WebGLArrayRenderTarget(size, size, m.sets.length, { depthBuffer: false });
      // This release makes a plain texture for an array target whatever options it is given.
      Object.assign(t.texture, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy, colorSpace: space });
      t.texture.mipmaps = Array.from({ length: m.levels }, () => ({})); t.texture.generateMipmaps = false; return t;
    };
    m.arrays = [array(THREE.SRGBColorSpace), array(THREE.NoColorSpace)]; m.bytes = 2 * m.sets.length * 4 * Array.from({ length: m.levels }, (_, i) => (size >> i) ** 2).reduce((a, b) => a + b);
    m.uniforms = { matColour: { value: m.arrays[0].texture }, matData: { value: m.arrays[1].texture }, matLevel: { value: 0 } };
    m.glsl = materialsGLSL(m.sets);
    await m.fill(); return m;
  }

  // Sends everything to the card. Call it again after a lost context has come back.
  async fill() {
    this.sendSmall(); const turn = this.turn = (this.turn || 0) + 1; let done; this.whole = new Promise((r) => { done = r; });
    const rest = async () => {
      for (const part of this.size === FULL ? ['half', 'full'] : ['half']) {
        for (const s of this.sets) { await this.sendSheet(part, s); if (turn !== this.turn) return done(false); }
        this.from(part === 'full' ? 0 : 1);
      }
      done(true);
    };
    rest().catch((error) => { console.warn('surface sets', error.message); done(false); });
  }

  // The sharpest level that may be read, counted from a side of 1024; those above it have not come yet.
  from(level) {
    this.uniforms.matLevel.value = level; this.floor(level - Math.log2(FULL / this.size));
  }

  // A limit on what is read, not on what the texture is: a change of its base level makes some drivers copy the whole of it.
  floor(first) {
    const gl = this.renderer.getContext();
    for (const t of this.arrays) { this.renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, this.renderer.properties.get(t.texture).__webglTexture); gl.texParameterf(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_LOD, first); }
  }

  sendSmall() {
    const { renderer, map, small } = this, gl = renderer.getContext(), was = renderer.getRenderTarget(), side = map.small, pixels = small.length / map.sets.length / 8;
    for (const t of this.arrays) renderer.setRenderTarget(t); renderer.setRenderTarget(was);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    this.sets.forEach((s, layer) => {
      const at = map.sets.indexOf(s) * 8 * pixels; let from = 0;
      for (let n = side; n >= 1; n >>= 1) {
        for (const [k, planes] of [[0, [0, 1, 2, 3]], [1, [4, 5, 6, 7]]]) {
          const d = new Uint8Array(n * n * 4); planes.forEach((p, c) => { for (let i = 0; i < n * n; i++) d[i * 4 + c] = small[at + p * pixels + from + i]; });
          renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(this.arrays[k].texture).__webglTexture);
          gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, Math.log2(this.size / n), 0, 0, layer, n, n, 1, gl.RGBA, gl.UNSIGNED_BYTE, d);
        }
        from += n * n;
      }
    });
    this.from(Math.log2(FULL / side));
  }

  async sendSheet(part, s) {
    const { renderer, map } = this, [colour, planes] = await Promise.all(['colour', 'data'].map(async (k) => {
      const t = new THREE.Texture(await createImageBitmap(await (await this.get(`${part}/${s.name}.${k}.webp`)).blob(), plain));
      t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; return t;
    }));
    if (!this.pass) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
      const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { colour: { value: null }, planes: { value: null }, part: { value: 0 }, left: { value: 0 }, rows: { value: 0 } }, vertexShader: 'in vec3 position;void main(){gl_Position=vec4(position,1.);}', fragmentShader: PACK });
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; this.pass = { scene: new THREE.Scene().add(mesh), camera: new THREE.Camera(), u: m.uniforms };
    }
    const { scene, camera, u } = this.pass, was = renderer.getRenderTarget(), clear = renderer.autoClear, first = part === 'full' ? FULL : FULL / 2; let left = 0;
    u.colour.value = colour; u.planes.value = planes; u.rows.value = first; renderer.autoClear = false;
    for (let n = first; n > (part === 'full' ? first / 2 : map.small); n >>= 1) {
      u.left.value = left; left += n;
      this.arrays.forEach((t, k) => { u.part.value = k; t.viewport.set(0, 0, n, n); renderer.setRenderTarget(t, this.kinds[s.name], Math.log2(this.size / n)); renderer.render(scene, camera); });
    }
    renderer.setRenderTarget(was); renderer.autoClear = clear; u.colour.value = u.planes.value = null;
    for (const t of [colour, planes]) { t.image.close?.(); t.dispose(); }
  }

  dispose() { this.turn++; for (const t of this.arrays) t.dispose(); }
}

// The shader code for these sets, in this order. Each set's number is defined by its name: MAT_CONCRETE and so on.
export function materialsGLSL(sets) {
  const table = (type, name, rows) => `const ${type} ${name}[${rows.length}]=${type}[${rows.length}](${rows.map((r) => `${type}(${r.map(num).join(',')})`).join(',')});\n`;
  return sets.map((s, i) => `#define MAT_${s.name.toUpperCase()} ${i}\n`).join('')
    + table('vec4', 'MAT_FORM', sets.map((s) => [s.size, s.low, s.relief, s.tilt])) + table('vec4', 'MAT_LAY', sets.map((s) => [s.turn, ...s.snap, s.soak]))
    + table('vec4', 'MAT_MEAN', sets.map((s) => [...s.mean, s.metal])) + table('vec2', 'MAT_WET', sets.map((s) => [s.film, s.occlusion])) + table('vec3', 'MAT_FACT', sets.flatMap((s) => s.facts)) + CODE;
}

const CODE = `
precision highp sampler2DArray;
uniform sampler2DArray matColour,matData;uniform float matLevel;
// rough4 is the fourth power of roughness, which is what adds up; spread is the share of it that is slope too fine to see.
// grad is the climb of the surface in the space of the axes given, height is metres from the set's mean, lost and deep are
// one deviation of the height this pixel cannot show and of all of it. water is how much of the pixel stands under water.
struct Surface{vec3 base,grad;float rough4,spread,metal,occ,height,lost,deep,water;};
uvec3 matHash(ivec2 c,int k){uvec3 v=uvec3(uvec2(c),uint(k))*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return v;}
vec3 matFact(int kind,float level){level=clamp(level,matLevel,10.);int i=min(int(level),9);return mix(MAT_FACT[kind*11+i],MAT_FACT[kind*11+i+1],level-float(i));}
// Which level a pixel of these steps reads, counted from the sharpest there is.
float matLevelOf(int kind,vec2 dx,vec2 dy){float a=length(dx),b=length(dy);return log2(max(min(a,b),max(a,b)*.125)*1024./MAT_FORM[kind].x+1e-9);}
Surface matMean(int kind){vec3 f=MAT_FACT[kind*11+10];return Surface(MAT_MEAN[kind].rgb,vec3(0.),pow(f.z,4.),f.y,MAT_MEAN[kind].w,MAT_MEAN[kind].w>0.?1.:MAT_WET[kind].y,0.,f.x,f.x,0.);}
// The three corners of the patch a point lies in, and how near it is to each.
void matCorners(vec2 q,out ivec2 v[3],out vec3 near){
 vec2 s=vec2(q.x-.57735027*q.y,1.15470054*q.y),f=fract(s);ivec2 c=ivec2(floor(s));float t=1.-f.x-f.y;
 if(t>0.){near=vec3(t,f.y,f.x);v[0]=c;v[1]=c+ivec2(0,1);v[2]=c+ivec2(1,0);}else{near=vec3(-t,1.-f.y,1.-f.x);v[0]=c+1;v[1]=c+ivec2(1,0);v[2]=c+ivec2(0,1);}}
// A set laid on a plane: p in metres, its steps from pixel to pixel, and the plane's two axes. Patches a little over half
// a square across are each taken from a place and a turn of their own, and where they meet the higher one shows.
Surface matAt(int kind,vec2 p,vec2 dx,vec2 dy,vec3 X,vec3 Y){
 Surface s=matMean(kind);float level=matLevelOf(kind,dx,dy);if(level<=9.6){
 vec4 form=MAT_FORM[kind],lay=MAT_LAY[kind];float size=form.x;vec3 fact=matFact(kind,level);
#ifdef MAT_PLAIN_TILES
 vec4 a=textureGrad(matColour,vec3(p/size,kind),dx/size,dy/size),b=textureGrad(matData,vec3(p/size,kind),dx/size,dy/size);vec2 slope=(b.xy-128./255.)*2.*form.w;b.z*=b.z;b.z*=b.z;
#else
 ivec2 v[3];vec3 near;matCorners(p/(size*.6),v,near);vec4 c[3];vec3 uv[3];vec2 way[3];vec3 w=vec3(0.);
 for(int i=0;i<3;i++){
  if(near[i]<.07)continue;
  vec3 r=vec3(matHash(v[i],kind)&65535u)/65536.;float t=(r.z-.5)*6.2831853*lay.x;way[i]=vec2(cos(t),sin(t));
  if(lay.y>0.)uv[i]=vec3(p/size+floor(r.xy/max(lay.yz,vec2(1e-4)))*lay.yz,kind);
  else{vec2 q=p-vec2(float(v[i].x)+.5*float(v[i].y),float(v[i].y)*.8660254)*size*.6;uv[i]=vec3(vec2(way[i].x*q.x-way[i].y*q.y,way[i].y*q.x+way[i].x*q.y)/size+r.xy,kind);}
  vec2 u=vec2(way[i].x*dx.x-way[i].y*dx.y,way[i].y*dx.x+way[i].x*dx.y)/size,o=vec2(way[i].x*dy.x-way[i].y*dy.y,way[i].y*dy.x+way[i].x*dy.y)/size;
  c[i]=textureGrad(matColour,uv[i],u,o);float n=near[i]-.07;w[i]=n*n*n*exp2(7.*(c[i].a-.5));
 }
 w/=w.x+w.y+w.z;w*=step(.03,w);w/=w.x+w.y+w.z;vec4 a=vec4(0.),b=vec4(0.);vec2 slope=vec2(0.);
 for(int i=0;i<3;i++){
  if(w[i]<=0.)continue;
  vec2 u=vec2(way[i].x*dx.x-way[i].y*dx.y,way[i].y*dx.x+way[i].x*dx.y)/size,o=vec2(way[i].x*dy.x-way[i].y*dy.y,way[i].y*dy.x+way[i].x*dy.y)/size;
  vec4 d=textureGrad(matData,uv[i],u,o);vec2 g=(d.xy-128./255.)*2.*form.w;d.z*=d.z;d.z*=d.z;a+=w[i]*c[i];b+=w[i]*d;slope+=w[i]*vec2(way[i].x*g.x+way[i].y*g.y,way[i].x*g.y-way[i].y*g.x);
 }
#endif
  // A painted sheet keeps where its paint is gone in the place of occlusion.
 float chip=0.;if(MAT_MEAN[kind].w>0.){chip=1.-b.w;b.w=1.;}
#ifdef MAT_NO_SPREAD
 b.z=max(b.z-fact.y,.0004);fact.y=0.;
#endif
 s=Surface(a.rgb,X*slope.x+Y*slope.y,b.z,fact.y,chip,b.w,form.y+a.a*form.z,fact.x,MAT_FACT[kind*11+10].x,0.);}
 return s;}
// On level ground, with x and z of the world.
Surface matGround(int kind,vec2 p){return matAt(kind,p,dFdx(p),dFdy(p),vec3(1,0,0),vec3(0,0,1));}
Surface matMix(Surface a,Surface b,float w){return Surface(mix(a.base,b.base,w),mix(a.grad,b.grad,w),mix(a.rough4,b.rough4,w),mix(a.spread,b.spread,w),mix(a.metal,b.metal,w),mix(a.occ,b.occ,w),mix(a.height,b.height,w),mix(a.lost,b.lost,w),mix(a.deep,b.deep,w),mix(a.water,b.water,w));}
// On a shape that faces every way: from up to three sides, by the way the surface faces. y is up.
Surface matRound(int kind,vec3 p,vec3 n){
 vec3 dx=dFdx(p),dy=dFdy(p),w=max(abs(n)-.22,0.);w*=w*w;w/=w.x+w.y+w.z;Surface s=matMean(kind);float sum=0.;
 if(w.y>.02){s=matAt(kind,p.xz,dx.xz,dy.xz,vec3(1,0,0),vec3(0,0,1));sum=w.y;}
 if(w.x>.02){Surface t=matAt(kind,p.zy+37.,dx.zy,dy.zy,vec3(0,0,1),vec3(0,1,0));sum+=w.x;if(sum>w.x)s=matMix(s,t,w.x/sum);else s=t;}
 if(w.z>.02){Surface t=matAt(kind,p.xy+71.,dx.xy,dy.xy,vec3(1,0,0),vec3(0,1,0));sum+=w.z;if(sum>w.z)s=matMix(s,t,w.z/sum);else s=t;}
 s.grad-=n*dot(n,s.grad);return s;}
// Keeps a colour and a roughness already painted for the whole area, and gives them this set's detail. The set's own mean is
// divided out, so from far off nothing but the painted colour is left.
Surface matOver(Surface s,int kind,vec3 area,float rough){
 s.base=min(area*clamp(s.base/MAT_MEAN[kind].rgb,.15,4.),vec3(.95));vec3 f=MAT_FACT[kind*11+10];float r=rough*rough;s.rough4=clamp(r*r+s.rough4-(pow(f.z,4.)-f.y),.0002,1.);return s;}
// b over a where k is 1. Between, the one that stands higher shows, as grass stands through sand.
Surface matBlend(Surface a,Surface b,float k){
 if(k<=0.)return a;if(k>=1.)return b;
 float deep=a.deep+b.deep,sd=1.6*sqrt(a.lost*a.lost+b.lost*b.lost)+.12*deep,w=smoothstep(-sd,sd,b.height-a.height+(2.*k-1.)*2.2*deep);
 return matMix(a,b,mix(w*smoothstep(0.,.05,k),1.,smoothstep(.95,1.,k)));}
// Slow change from place to place, about -1 to 1, over 7 to 160 m, for ground that has no painted map. Gone where a pixel is wider.
float matSlow(vec2 p,float across){
 float s=0.,l=7.;mat2 turn=mat2(.8,.6,-.6,.8);
 for(int i=0;i<4;i++){p=turn*p+31.7;float k=clamp(1.6-3.*across/l,0.,1.);if(k>0.){vec2 q=p/l,f=fract(q);ivec2 c=ivec2(floor(q));f=f*f*(3.-2.*f);
  vec2 a=vec2(matHash(c,91+i).x&65535u,matHash(c+ivec2(1,0),91+i).x&65535u)/65535.,b=vec2(matHash(c+ivec2(0,1),91+i).x&65535u,matHash(c+1,91+i).x&65535u)/65535.;
  s+=k*(mix(mix(a.x,a.y,f.x),mix(b.x,b.y,f.x),f.y)*2.-1.);}l*=2.83;}
 return s*.6;}
// Rain on it. wet runs as the pavement map's does: to a half the surface soaks and films over and its lowest parts fill; from
// a half up it stands under water, 16 mm at 1. n is the way the surface faces, since a slope sheds what a floor holds.
Surface matWet(Surface s,int kind,float wet,vec3 n){
 if(wet<=0.)return s;
 float film=min(1.,2.*wet),level=wet<.5?-3.*s.deep*(1.-film):(wet-.5)*.032,sd=1.6*s.lost+.05*s.deep+.00015;
 float pool=smoothstep(.95,.995,n.y)*smoothstep(-sd,sd,level-s.height)*smoothstep(0.,.1,film);
 float skin=MAT_WET[kind].x;skin*=skin;skin*=skin;float fine=max(s.rough4-s.spread,.0002);
 s.base*=1.-MAT_LAY[kind].w*film*(1.-s.metal);s.base*=1.-.25*pool;
 // The film fills the finest slopes first and leaves the shape under it.
 s.spread*=mix(1.,.45,film);s.rough4=mix(fine,min(fine,skin),film)+s.spread;s.grad*=1.-.30*film;
 s.rough4=mix(s.rough4,.00001,pool);s.spread*=1.-pool;s.grad*=1.-pool;s.occ=mix(s.occ,1.,pool);s.metal*=1.-pool;s.height=mix(s.height,max(level,s.height),pool);s.water=pool;return s;}
float matRough(Surface s){return clamp(sqrt(sqrt(s.rough4)),.045,1.);}
vec3 matNormal(Surface s,vec3 n){return normalize(n-s.grad);}
`;
