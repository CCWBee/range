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
  // Null where the card takes neither kind of block; the page then keeps its pictures as they came.
  static on(renderer) {
    const gl = renderer.getContext(), etc = gl.getExtension('WEBGL_compressed_texture_etc'), dxt = etc ? null : gl.getExtension('WEBGL_compressed_texture_s3tc');
    if (!etc && !dxt) return null;
    const s = new Squeeze(renderer, etc ? etc.COMPRESSED_RGBA8_ETC2_EAC : dxt.COMPRESSED_RGBA_S3TC_DXT5_EXT, etc ? ETC : DXT); return s.program ? s : null;
  }
  constructor(renderer, format, source) {
    const gl = renderer.getContext(); Object.assign(this, { renderer, gl, format });
    const part = (kind, text) => { const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s); return s; }, p = gl.createProgram(), parts = [part(gl.VERTEX_SHADER, VERTEX), part(gl.FRAGMENT_SHADER, source)];
    for (const s of parts) gl.attachShader(p, s); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('block packing', gl.getShaderInfoLog(parts[1])); return; }
    this.program = p; this.level = gl.getUniformLocation(p, 'level'); this.map = gl.getUniformLocation(p, 'map'); this.array = gl.createVertexArray();
    this.source = null; this.buffer = gl.createBuffer(); this.frame = gl.createFramebuffer(); this.blocks = gl.createTexture();
  }
  // Fills `texture`, which must be square and a power of two, from a decoded picture of the same size.
  fill(texture, image) {
    const { gl, renderer } = this, side = image.width, levels = Math.log2(side) - 1, state = renderer.state, slots = renderer.properties.get(texture);
    if (!this.source) {
      this.source = new THREE.Texture(image); this.source.flipY = false; this.source.colorSpace = THREE.NoColorSpace; this.source.generateMipmaps = true; this.source.minFilter = THREE.LinearMipmapLinearFilter;
      const target = this.side = side / 4; state.bindTexture(gl.TEXTURE_2D, this.blocks); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, target, target); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer); gl.bufferData(gl.PIXEL_PACK_BUFFER, target * target * 16, gl.DYNAMIC_COPY); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      state.bindFramebuffer(gl.FRAMEBUFFER, this.frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.blocks, 0);
    }
    this.source.image = image; this.source.needsUpdate = true; renderer.initTexture(this.source);
    if (!slots.squeezed) {
      const t = slots.squeezed = gl.createTexture(); state.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, levels, this.format, side, side);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameterf(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, texture.anisotropy);
      // The renderer binds whatever it finds here and, with no newer version to send, sends nothing.
      slots.__webglTexture = t; slots.__webglInit = true; slots.__version = texture.version;
    }
    state.setBlending(THREE.NoBlending); state.disable(gl.DEPTH_TEST); state.disable(gl.CULL_FACE); state.disable(gl.SCISSOR_TEST); state.buffers.color.setMask(true); state.useProgram(this.program); gl.bindVertexArray(this.array);
    state.bindFramebuffer(gl.FRAMEBUFFER, this.frame); state.bindTexture(gl.TEXTURE_2D, renderer.properties.get(this.source).__webglTexture, gl.TEXTURE0); gl.uniform1i(this.map, 0);
    for (let l = 0; l < levels; l++) {
      const n = Math.max(1, side >> l + 2); gl.viewport(0, 0, n, n); gl.uniform1i(this.level, l); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer); gl.readPixels(0, 0, n, n, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, this.buffer); state.bindTexture(gl.TEXTURE_2D, slots.squeezed, gl.TEXTURE1); gl.compressedTexSubImage2D(gl.TEXTURE_2D, l, 0, 0, side >> l, side >> l, this.format, n * n * 16, 0); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
      state.bindTexture(gl.TEXTURE_2D, renderer.properties.get(this.source).__webglTexture, gl.TEXTURE0);
    }
    gl.bindVertexArray(null); renderer.resetState();
  }
}
