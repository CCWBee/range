// Packs a picture into blocks the graphics card reads as they are, a quarter of the size, on the card itself: a pass
// works out each 4 by 4 block as four whole numbers, and those are copied into the texture without coming back to the page.
import * as THREE from '../../vendor/three.module.js';

const VERTEX = '#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);}';
const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp usampler2D;uniform sampler2D map;uniform int level;out uvec4 block;
vec4 px[16];
void read(){ivec2 at=ivec2(gl_FragCoord.xy)*4,most=textureSize(map,level)-1;for(int i=0;i<16;i++)px[i]=floor(texelFetch(map,min(at+ivec2(i&3,i>>2),most),level)*255.+.5);}
uint swap(uint v){return v<<24|(v&0xff00u)<<8|(v>>8&0xff00u)|v>>24;}
`;
// Two end colours and two steps between, along the line the block's colours lie on.
const DXT = `${HEAD}
uint pack5(vec3 c){uvec3 q=uvec3(c/255.*vec3(31.,63.,31.)+.5);return q.r<<11|q.g<<5|q.b;}
vec3 open5(uint v){return vec3(float(v>>11)/31.,float(v>>5&63u)/63.,float(v&31u)/31.)*255.;}
void main(){
 read();vec3 mean=vec3(0.);float lo=255.,hi=0.;for(int i=0;i<16;i++){mean+=px[i].rgb/16.;lo=min(lo,px[i].a);hi=max(hi,px[i].a);}
 vec3 a=vec3(0.),b=vec3(0.);for(int i=0;i<16;i++){vec3 d=px[i].rgb-mean;a+=d*d;b+=vec3(d.r*d.g,d.g*d.b,d.r*d.b);}
 vec3 axis=vec3(.6,.7,.4);for(int k=0;k<4;k++){axis=vec3(dot(axis,vec3(a.r,b.r,b.b)),dot(axis,vec3(b.r,a.g,b.g)),dot(axis,vec3(b.b,b.g,a.b)));float l=length(axis);axis=l>1e-4?axis/l:vec3(.577);}
 float from=1e9,to=-1e9;for(int i=0;i<16;i++){float t=dot(px[i].rgb-mean,axis);from=min(from,t);to=max(to,t);}float inset=(to-from)/18.;from+=inset;to-=inset;
 uint c0=pack5(clamp(mean+axis*to,0.,255.)),c1=pack5(clamp(mean+axis*from,0.,255.));if(c0<c1){uint t=c0;c0=c1;c1=t;}
 vec3 p0=open5(c0),p1=open5(c1),line=p1-p0;float l=dot(line,line);uint bits=0u;
 if(c0!=c1)for(int i=0;i<16;i++){int s=int(clamp(dot(px[i].rgb-p0,line)/l,0.,1.)*3.+.5);bits|=uint(s==0?0:s==3?1:s==1?2:3)<<(2*i);}
 uint a0=uint(hi),a1=uint(lo);uvec2 w=uvec2(a0|a1<<8,0u);
 if(a0>a1)for(int i=0;i<16;i++){int s=int((hi-px[i].a)/(hi-lo)*7.+.5);uint v=uint(s==0?0:s==7?1:s+1);int at=16+3*i;if(at<32){w.x|=v<<at;if(at>29)w.y|=v>>(32-at);}else w.y|=v<<(at-32);}
 block=uvec4(w,c0|c1<<16,bits);
}`;
// Finer blocks: end colours of eight bits, and either fifteen steps along one line through colour and the fourth number together, or
// three along a line of colour and three of the fourth number on its own. Each block has the one that lies closer.
const BC7 = `${HEAD}
const int W4[16]=int[16](0,4,9,13,17,21,26,30,34,38,43,47,51,55,60,64);const int W2[4]=int[4](0,21,43,64);
vec4 mean;
vec4 line(vec4 keep){
 mean=vec4(0.);for(int i=0;i<16;i++)mean+=px[i]/16.;mat4 m=mat4(0.);for(int i=0;i<16;i++){vec4 d=(px[i]-mean)*keep;m+=outerProduct(d,d);}
 vec4 axis=vec4(.6,.7,.4,.3)*keep;for(int k=0;k<6;k++){axis=m*axis;float l=length(axis);axis=l>1e-4?axis/l:normalize(keep);}return axis;}
void ends(vec4 axis,out vec4 lo,out vec4 hi){float from=1e9,to=-1e9;for(int i=0;i<16;i++){float t=dot(px[i]-mean,axis);from=min(from,t);to=max(to,t);}lo=clamp(mean+axis*from,0.,255.);hi=clamp(mean+axis*to,0.,255.);}
// Seven bits of each number, and one that all four share: the nearest to an end that a block can hold.
vec4 seven(vec4 e){vec4 a=clamp(floor(e*.5+.5),0.,127.)*2.,b=clamp(floor(e*.5),0.,127.)*2.+1.;return dot(a-e,a-e)<=dot(b-e,b-e)?a:b;}
float along(vec4 p,vec4 a,vec4 b){vec4 d=b-a;return clamp(dot(p-a,d)/max(dot(d,d),1e-4),0.,1.);}
void main(){
 read();
 vec4 a,b,e0=vec4(0.),e1=vec4(0.);float one=1e9;ends(line(vec4(1.)),a,b);
 // The ends are set once by the spread, then by what suits the steps that were chosen.
 for(int go=0;go<3;go++){
  vec4 c0=seven(a),c1=seven(b),xa=vec4(0.),xb=vec4(0.);float miss=0.,aa=0.,ab=0.,bb=0.;
  for(int i=0;i<16;i++){float f=float(W4[int(along(px[i],c0,c1)*15.+.5)])/64.;vec4 r=floor(mix(c0,c1,f)+.5)-px[i];miss+=dot(r,r);aa+=(1.-f)*(1.-f);ab+=f*(1.-f);bb+=f*f;xa+=(1.-f)*px[i];xb+=f*px[i];}
  if(miss<one){one=miss;e0=c0;e1=c1;}
  float k=aa*bb-ab*ab;if(k>1e-3){a=clamp((xa*bb-xb*ab)/k,0.,255.);b=clamp((xb*aa-xa*ab)/k,0.,255.);}
 }
 vec4 u,v;ends(line(vec4(1.,1.,1.,0.)),u,v);float lo=255.,hi=0.;for(int i=0;i<16;i++){lo=min(lo,px[i].a);hi=max(hi,px[i].a);}
 uvec3 m0=uvec3(u.rgb*127./255.+.5),m1=uvec3(v.rgb*127./255.+.5);vec4 g0=vec4(vec3(m0<<1|m0>>6),0.),g1=vec4(vec3(m1<<1|m1>>6),0.);float two=0.,wide=max(hi-lo,1.);
 for(int i=0;i<16;i++){float c=float(W2[int(along(vec4(px[i].rgb,0.),g0,g1)*3.+.5)])/64.,f=float(W2[int((px[i].a-lo)/wide*3.+.5)])/64.;vec4 r=vec4(floor(mix(g0.rgb,g1.rgb,c)+.5),floor(mix(lo,hi,f)+.5))-px[i];two+=dot(r,r);}
 // The first pixel's step is written without its top bit, so the ends change places where that bit is set.
 if(one<=two){
  bool turn=int(along(px[0],e0,e1)*15.+.5)>7;uvec4 q=uvec4(turn?e1:e0),r=uvec4(turn?e0:e1),s=q>>1,t=r>>1;uint z=r.r&1u,w=0u;
  for(int i=0;i<16;i++){uint g=uint(along(px[i],e0,e1)*15.+.5);if(turn)g=15u-g;if(i==0)z|=g<<1;else if(i<8)z|=g<<(4*i);else w|=g<<(4*i-32);}
  block=uvec4(64u|s.r<<7|t.r<<14|s.g<<21|t.g<<28,t.g>>4|s.b<<3|t.b<<10|s.a<<17|t.a<<24|(q.r&1u)<<31,z,w);
 }else{
  bool turn=int(along(vec4(px[0].rgb,0.),g0,g1)*3.+.5)>1,over=int((px[0].a-lo)/wide*3.+.5)>1;uvec3 s=turn?m1:m0,t=turn?m0:m1;uint l=uint(over?hi:lo),h=uint(over?lo:hi),z=h>>6,w=0u;
  for(int i=0;i<16;i++){uint g=uint(along(vec4(px[i].rgb,0.),g0,g1)*3.+.5),f=uint((px[i].a-lo)/wide*3.+.5);if(turn)g=3u-g;if(over)f=3u-f;
   if(i==0){z|=g<<2;w|=f<<1;}else{z|=g<<(1+2*i);w|=f<<(2*i);if(i==15)w|=g>>1;}}
  block=uvec4(32u|s.r<<8|t.r<<15|s.g<<22|t.g<<29,t.g>>3|s.b<<4|t.b<<11|l<<18|h<<26,z,w);
 }
}`;
// Each half of the block has one colour, and every pixel is lighter or darker than it by one of a row of steps.
const ETC = `${HEAD}
const ivec2 STEP[8]=ivec2[8](ivec2(2,8),ivec2(5,17),ivec2(9,29),ivec2(13,42),ivec2(18,60),ivec2(24,80),ivec2(33,106),ivec2(47,183));
const int EDGE[16]=int[16](-3,-6,-9,-15,2,5,8,14,-3,-7,-10,-13,2,6,9,12);
int half_(int i,int turn){return turn==0?(i&3)>>1:i>>3;}
float best(vec3 c,int part,int turn,out int row){
 float least=1e9;row=0;for(int t=0;t<8;t++){float e=0.;for(int i=0;i<16;i++)if(half_(i,turn)==part){float d=dot(px[i].rgb-c,vec3(.3,.59,.11)),s=min(abs(abs(d)-float(STEP[t].x)),abs(abs(d)-float(STEP[t].y)));e+=s*s;}if(e<least){least=e;row=t;}}return least;}
void main(){
 read();float least=1e9;uint head=0u,low=0u;
 for(int turn=0;turn<2;turn++){
  vec3 m0=vec3(0.),m1=vec3(0.);for(int i=0;i<16;i++)if(half_(i,turn)==0)m0+=px[i].rgb/8.;else m1+=px[i].rgb/8.;
  ivec3 q0=ivec3(m0/255.*31.+.5),q1=ivec3(m1/255.*31.+.5),d=q1-q0;uint h;vec3 c0,c1;
  if(all(greaterThanEqual(d,ivec3(-4)))&&all(lessThanEqual(d,ivec3(3)))){
   uvec3 u=uvec3(q0),v=uvec3(d&7);h=u.r<<27|v.r<<24|u.g<<19|v.g<<16|u.b<<11|v.b<<8|2u;c0=vec3(q0<<3|q0>>2);c1=vec3(q1<<3|q1>>2);
  }else{q0=ivec3(m0/17.+.5);q1=ivec3(m1/17.+.5);uvec3 u=uvec3(q0),v=uvec3(q1);h=u.r<<28|v.r<<24|u.g<<20|v.g<<16|u.b<<12|v.b<<8;c0=vec3(q0*17);c1=vec3(q1*17);}
  int r0,r1;float e=best(c0,0,turn,r0)+best(c1,1,turn,r1);vec3 miss0=m0-c0,miss1=m1-c1;e+=dot(miss0,miss0)*4.+dot(miss1,miss1)*4.;
  if(e<least){least=e;head=h|uint(r0)<<5|uint(r1)<<2|uint(turn);low=0u;
   for(int i=0;i<16;i++){bool one=half_(i,turn)==1;float g=dot(px[i].rgb-(one?c1:c0),vec3(.3,.59,.11));ivec2 s=STEP[one?r1:r0];int k=(i&3)*4+(i>>2);
    if(g<0.)low|=1u<<(16+k);if(abs(g)*2.>float(s.x+s.y))low|=1u<<k;}}
 }
 float lo=255.,hi=0.;for(int i=0;i<16;i++){lo=min(lo,px[i].a);hi=max(hi,px[i].a);}
 // The chosen row of steps runs from 15 under to 14 over, so its scale follows from the spread.
 int wide=clamp(int(ceil((hi-lo)/29.)),1,15);float mid=hi-lo<29.?floor((hi+lo)*.5+.5):floor(lo+15.*float(wide)+.5);mid=clamp(mid,0.,255.);
 int table=hi-lo<10.?1:0;uvec2 w=uvec2(uint(mid)<<24|uint(wide)<<20|uint(table==1?13:0)<<16,0u);
 const int FINE[8]=int[8](-1,-2,-3,-10,0,1,2,9);
 for(int i=0;i<16;i++){int k=(i&3)*4+(i>>2),pick=0;float near=1e9;for(int s=0;s<8;s++){float v=clamp(mid+float((table==1?FINE[s]:EDGE[s])*wide),0.,255.),e=abs(v-px[i].a);if(e<near){near=e;pick=s;}}
  int at=45-3*k;uint v=uint(pick);if(at>=32)w.x|=v<<(at-32);else{w.y|=v<<at;if(at>29)w.x|=v>>(32-at);}}
 block=uvec4(swap(w.x),swap(w.y),swap(head),swap(low));
}`;

export class Squeeze {
  // Null where the card does not take the blocks asked for; the page then keeps its pictures as they came. `close` asks for the finer
  // kind, for a large screen: the ground's shader tells soil from road by a level or two of blue in dark paint, which the others lose.
  static on(renderer, { close = false } = {}) {
    const gl = renderer.getContext(), fine = close && gl.getExtension('EXT_texture_compression_bptc'), etc = close ? null : gl.getExtension('WEBGL_compressed_texture_etc'), dxt = close || etc ? null : gl.getExtension('WEBGL_compressed_texture_s3tc');
    if (!fine && !etc && !dxt) return null;
    const s = fine ? new Squeeze(renderer, fine.COMPRESSED_RGBA_BPTC_UNORM_EXT, BC7) : new Squeeze(renderer, etc ? etc.COMPRESSED_RGBA8_ETC2_EAC : dxt.COMPRESSED_RGBA_S3TC_DXT5_EXT, etc ? ETC : DXT); return s.program && (!fine || s.sound()) ? s : null;
  }
  // One small picture is packed and read back. A driver that gets the blocks wrong would paint the whole ground wrong.
  sound() {
    const { gl, renderer } = this, n = 32, want = new Uint8ClampedArray(n * n * 4), got = new Uint8Array(n * n * 4), t = new THREE.Texture(); t.flipY = false;
    for (let i = 0; i < n * n; i++) { const x = i % n, y = i / n | 0, k = 40 + 24 * Math.sin(x * .31) * Math.cos(y * .23) + (x >> 4) * 30; want.set([k, k * .92 + y * .5, k * (.5 + .4 * (y >> 4)), (x >> 3) * 60 + (y >> 4 ? 9 * (x & 7) : 0)], i * 4); }
    this.fill(t, new ImageData(want, n, n)); const packed = renderer.properties.get(t).squeezed;
    const p = this.build(`#version 300 es
precision highp float;uniform sampler2D map;out vec4 seen;void main(){seen=texelFetch(map,ivec2(gl_FragCoord.xy),0);}`), target = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false }); let off = 1e9;
    if (p) {
      renderer.setRenderTarget(target); renderer.state.setBlending(THREE.NoBlending); renderer.state.useProgram(p); gl.bindVertexArray(this.array); renderer.state.bindTexture(gl.TEXTURE_2D, packed, gl.TEXTURE0); gl.uniform1i(gl.getUniformLocation(p, 'map'), 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
      renderer.readRenderTargetPixels(target, 0, 0, n, n, got); gl.bindVertexArray(null); gl.deleteProgram(p); renderer.setRenderTarget(null); off = 0; for (let i = 0; i < want.length; i++) off += Math.abs(want[i] - got[i]) / want.length;
    }
    gl.deleteTexture(packed); renderer.properties.remove(t); target.dispose(); this.clear(n); this.off = off; if (off > 4) console.info(`the ground is not kept in blocks here: ${off.toFixed(1)} levels off`); return off <= 4;
  }
  constructor(renderer, format, source) {
    const gl = renderer.getContext(); Object.assign(this, { renderer, gl, format }); const p = this.build(source); if (!p) return;
    this.program = p; this.level = gl.getUniformLocation(p, 'level'); this.map = gl.getUniformLocation(p, 'map'); this.array = gl.createVertexArray();
    this.rooms = new Map();
  }
  build(source) {
    const { gl } = this, part = (kind, text) => { const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s); return s; }, p = gl.createProgram(), parts = [part(gl.VERTEX_SHADER, VERTEX), part(gl.FRAGMENT_SHADER, source)];
    for (const s of parts) gl.attachShader(p, s); gl.linkProgram(p); if (gl.getProgramParameter(p, gl.LINK_STATUS)) return p; console.warn('block packing', gl.getShaderInfoLog(parts[1])); return null;
  }
  // What pictures of one size are worked on in: the picture as it came, its blocks, and the way from one to the other.
  room(side) {
    if (this.rooms.has(side)) return this.rooms.get(side); const { gl } = this, { state } = this.renderer, n = side / 4;
    const r = { source: new THREE.Texture(), buffer: gl.createBuffer(), frame: gl.createFramebuffer(), blocks: gl.createTexture() }; this.rooms.set(side, r);
    r.source.colorSpace = THREE.NoColorSpace; r.source.generateMipmaps = true; r.source.minFilter = THREE.LinearMipmapLinearFilter;
    state.bindTexture(gl.TEXTURE_2D, r.blocks); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, n, n); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, r.buffer); gl.bufferData(gl.PIXEL_PACK_BUFFER, n * n * 16, gl.DYNAMIC_COPY); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    state.bindFramebuffer(gl.FRAMEBUFFER, r.frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, r.blocks, 0); return r;
  }
  // Pictures that come once leave nothing behind them.
  clear(side) {
    const r = this.rooms.get(side), { gl } = this; if (!r) return; this.rooms.delete(side);
    r.source.image = null; r.source.dispose(); gl.deleteTexture(r.blocks); gl.deleteFramebuffer(r.frame); gl.deleteBuffer(r.buffer); this.renderer.resetState();
  }
  // For a picture that comes while the game is played: it goes up in strips with a `rest` after each, since a large one sent whole
  // holds the page for as long as the card is busy. Gives back what `fill` may pack from, or null once `rest` says
  // that the context has gone. The card itself is not asked: an answer from it waits for everything sent before.
  async send(image, rest, rows = Math.max(4, Math.floor(262144 / image.width))) {
    const { gl, renderer } = this, { state } = renderer, side = image.width, sent = gl.createTexture();
    state.bindTexture(gl.TEXTURE_2D, sent); gl.texStorage2D(gl.TEXTURE_2D, Math.log2(side) + 1, gl.RGBA8, side, side); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (let y = 0; y < side; y += rows) {
      state.bindTexture(gl.TEXTURE_2D, sent); for (const k of [gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL]) gl.pixelStorei(k, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, side, Math.min(rows, side - y), gl.RGBA, gl.UNSIGNED_BYTE, image); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
      if (await rest() === false) return null;
    }
    state.bindTexture(gl.TEXTURE_2D, sent); gl.generateMipmap(gl.TEXTURE_2D); return await rest() === false ? null : sent;
  }
  // Fills `texture`, which must be square and a power of two, from a decoded picture of the same size, or from what was `sent` of it.
  fill(texture, image, sent = null) {
    const { gl, renderer } = this, side = image.width, levels = Math.log2(side) - 1, state = renderer.state, slots = renderer.properties.get(texture);
    const { source, buffer, frame } = this.room(side);
    if (!sent) { source.flipY = texture.flipY; source.image = image; source.needsUpdate = true; renderer.initTexture(source); } const from = sent || renderer.properties.get(source).__webglTexture;
    if (!slots.squeezed) {
      const t = slots.squeezed = gl.createTexture(); state.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, levels, this.format, side, side);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameterf(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, texture.anisotropy);
      // The renderer binds whatever it finds here and, with no newer version to send, sends nothing.
      slots.__webglTexture = t; slots.__webglInit = true; slots.__version = texture.version;
    }
    state.setBlending(THREE.NoBlending); state.disable(gl.DEPTH_TEST); state.disable(gl.CULL_FACE); state.disable(gl.SCISSOR_TEST); state.buffers.color.setMask(true); state.useProgram(this.program); gl.bindVertexArray(this.array);
    state.bindFramebuffer(gl.FRAMEBUFFER, frame); state.bindTexture(gl.TEXTURE_2D, from, gl.TEXTURE0); gl.uniform1i(this.map, 0);
    for (let l = 0; l < levels; l++) {
      const n = Math.max(1, side >> l + 2); gl.viewport(0, 0, n, n); gl.uniform1i(this.level, l); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer); gl.readPixels(0, 0, n, n, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, buffer); state.bindTexture(gl.TEXTURE_2D, slots.squeezed, gl.TEXTURE1); gl.compressedTexSubImage2D(gl.TEXTURE_2D, l, 0, 0, side >> l, side >> l, this.format, n * n * 16, 0); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
      state.bindTexture(gl.TEXTURE_2D, from, gl.TEXTURE0);
    }
    gl.bindVertexArray(null); if (sent) gl.deleteTexture(sent); renderer.resetState();
  }
}
