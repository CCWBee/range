// The light every material shares: one sky with its true range, and one function that turns base colour, normal,
// roughness, metalness and occlusion into light sent to the eye. All of it is linear; 1.0 is the white of the old
// picture and nothing stops there. NOTES.md says how to use it.
import * as THREE from '../../../../vendor/three.module.js';

export const GLSL = `
uniform highp sampler2D daySky,dayTable;uniform highp samplerCube dayLobe;
uniform vec3 dayHarmonics[9];uniform float dayWide,dayReflect;
struct DayLight{vec3 diffuse,specular;};
float daySat(float x){return clamp(x,0.,1.);}
// The sharp sky towards d, from the horizon up. Level 0 is a texel of dayWide round the horizon.
vec3 dayAt(vec3 d,float level){
 float e=degrees(asin(clamp(d.y,0.,1.)));vec2 u=vec2(atan(d.x,1e-7-d.z)/6.2831853,pow(e/90.,1./1.4));
 u.y=max(u.y,.5*exp2(level)*4./dayWide);return textureLod(daySky,u,level).rgb;}
// The whole sphere, ground included, through the lobe of a roughness. Not sharper than roughness 0.2.
vec3 dayBlur(vec3 d,float roughness){return textureLod(dayLobe,d,clamp(1.72271*log2(max(roughness,.2)*5.),0.,4.)).rgb;}
// Light falling on a surface that faces n, over pi: times the base colour, it is what a matt surface sends out.
vec3 dayFall(vec3 n){
 return max(vec3(0),dayHarmonics[0]*.282095+.488603*(dayHarmonics[1]*n.y+dayHarmonics[2]*n.z+dayHarmonics[3]*n.x)
  +1.092548*(dayHarmonics[4]*n.x*n.y+dayHarmonics[5]*n.y*n.z+dayHarmonics[7]*n.x*n.z)+.315392*dayHarmonics[6]*(3.*n.z*n.z-1.)+.546274*dayHarmonics[8]*(n.x*n.x-n.y*n.y));}
// What a mirror-like direction sees at any roughness; foot is how far the direction turns across a pixel, in radians.
vec3 dayMirror(vec3 d,float roughness,float foot){
 float a=roughness*roughness,wide=sqrt(a*a+foot*foot*.09),r=sqrt(wide);
 float keen=1.-smoothstep(.13,.20,r),sharp=keen*smoothstep(-.5*wide-.001,.5*wide+.001,d.y);
 // Below the horizon a sharp mirror looks a little lower, clear of the bright sky the first level has mixed in.
 vec3 c=vec3(0);if(sharp<1.)c=dayBlur(vec3(d.x,d.y-.05*keen,d.z),r);
 if(sharp>0.)c=mix(c,dayAt(d,max(0.,log2(wide*1.5*dayWide/6.2831853))),sharp);
 return c;}
// Split-sum terms: x + y is the share of light a white lobe sends back at one bounce, the rest is lost between facets.
vec2 daySplit(float nv,float roughness){return textureLod(dayTable,vec2(nv,roughness),0.).rg;}
// Light that leaves after more than one bounce between facets, tinted by f0 each time.
vec3 dayAgain(vec3 f0,vec2 t){vec3 mean=f0+(1.-f0)/21.;float lost=1.-t.x-t.y;return (f0*t.x+t.y)*mean*lost/(1.-mean*lost);}
// What a surface that faces N is sent along its mirror direction R. A rough lobe leans back from the grazing angle towards
// the normal. Whatever takes this light out again, to put a reflection in its place, has to ask here too.
vec3 daySeen(vec3 N,vec3 R,float roughness,float foot){float a=roughness*roughness;return dayMirror(normalize(mix(N,R,(1.-a)*(sqrt(1.-a)+a))),roughness,foot);}
// Every material's light from the sky. N is the shading normal, G the true face normal, V points to the eye.
// occlusion 1 is open sky. Lamps and fire are added apart, with dayLamp, so occlusion never darkens them.
DayLight dayLight(vec3 base,vec3 N,vec3 G,vec3 V,float roughness,float metalness,float occlusion){
 float r=clamp(roughness,0.,1.),a=r*r,nv=clamp(abs(dot(N,V)),.001,1.);
 vec3 f0=mix(vec3(.04),base,metalness),R=reflect(-V,N);
 // Part metal is an area of paint beside an area of metal: each keeps its own energy, then the two are mixed.
 vec2 t=daySplit(nv,r);vec3 once=f0*t.x+t.y,film=dayAgain(vec3(.04),t),again=mix(film,dayAgain(base,t),metalness);
 vec3 fall=dayFall(N)*occlusion,seen=fall;
 if(dayReflect>.5){
  vec3 dx=dFdx(R),dy=dFdy(R);float foot=sqrt(max(dot(dx,dx),dot(dy,dy)));
  seen=daySeen(N,R,r,foot);
  // A bumped normal can throw the mirror direction into the surface it stands on; that light never arrives.
  float over=daySat(1.+dot(R,G));seen*=over*over;
  seen*=daySat(pow(nv+occlusion,exp2(-16.*a-1.))-1.+occlusion);}
 DayLight o;o.specular=once*seen+again*fall;o.diffuse=base*(1.-metalness)*(1.-.04*t.x-t.y-film)*fall;return o;}
// One lamp or flame. L points to it and arrives is its light at the surface, colour times strength over distance squared.
DayLight dayLamp(vec3 base,vec3 N,vec3 V,vec3 L,vec3 arrives,float roughness,float metalness){
 float r=clamp(roughness,.045,1.),a2=r*r*r*r,nl=daySat(dot(N,L)),nv=clamp(abs(dot(N,V)),.001,1.);vec3 H=normalize(L+V);
 float nh=daySat(dot(N,H)),q=nh*nh*(a2-1.)+1.,see=.5/(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2)+1e-6);
 float s=pow(1.-daySat(dot(V,H)),5.);vec2 t=daySplit(nv,r);float more=1./(t.x+t.y)-1.,film=1.+.04*more;
 vec3 F=mix(vec3(.04+.96*s)*film,(base+(1.-base)*s)*(1.+base*more),metalness);
 DayLight o;o.specular=arrives*nl*F*(a2/(3.14159265*q*q)*see);o.diffuse=arrives*nl*base*(1.-metalness)*(1.-(.04*t.x+t.y)*film)/3.14159265;return o;}
`;

// Shared-exponent words to half floats, four to a texel. Nine bits of colour always fit a half's eleven.
const HALF_ONE = 0x3c00;
export function halves(words) {
  const out = new Uint16Array(words.length * 4);
  for (let i = 0; i < words.length; i++) {
    const w = words[i], scale = 2 ** ((w >>> 27) - 24);
    out[i * 4] = THREE.DataUtils.toHalfFloat((w & 511) * scale); out[i * 4 + 1] = THREE.DataUtils.toHalfFloat((w >>> 9 & 511) * scale); out[i * 4 + 2] = THREE.DataUtils.toHalfFloat((w >>> 18 & 511) * scale); out[i * 4 + 3] = HALF_ONE;
  }
  return out;
}

// light.bin, unzipped: words for every level, face by face, then the table; each stored as planes of bytes.
export function unpackLight(bytes, facts) {
  let texels = 0; for (let i = 0; i < facts.rough.length; i++) texels += 6 * (facts.face >> i) ** 2;
  const cells = facts.table ** 2 * 2, words = new Uint32Array(texels), table = new Uint16Array(cells);
  if (bytes.length !== texels * 4 + cells * 2) throw new Error(`the light file holds ${bytes.length} bytes where ${texels * 4 + cells * 2} were expected`);
  for (let i = 0; i < texels; i++) words[i] = bytes[i] | bytes[texels + i] << 8 | bytes[texels * 2 + i] << 16 | bytes[texels * 3 + i] << 24;
  for (let i = 0; i < cells; i++) table[i] = bytes[texels * 4 + i] | bytes[texels * 4 + cells + i] << 8;
  const levels = []; let at = 0;
  for (let i = 0; i < facts.rough.length; i++) { const n = facts.face >> i, faces = []; for (let f = 0; f < 6; f++) { faces.push(words.subarray(at, at + n * n)); at += n * n; } levels.push({ size: n, roughness: facts.rough[i], faces }); }
  return { levels, table };
}

async function unzip(buffer) {
  const b = new Uint8Array(buffer); if (b[0] !== 0x1f || b[1] !== 0x8b) return b;       // Some servers unpack a .gz on the way.
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

// The panorama arrives as a picture of logarithms and is turned once into linear light on the graphics card, at four
// bytes a texel (eight where a phone cannot draw into the smaller format), so that filtering and the smaller levels are true means of light.
function openSky(gl, image, { low, stops }) {
  const format = gl.getExtension('EXT_color_buffer_float') ? gl.R11F_G11F_B10F : gl.RGBA16F;
  const say = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const program = gl.createProgram(), parts = [say(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0,1);}'), say(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;uniform highp sampler2D code;out vec4 o;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);float n=(h(gl_FragCoord.xy)+h(gl_FragCoord.yx+71.)-1.)/255.;
 o=vec4(${low.toFixed(4)}*exp2((texelFetch(code,p,0).rgb+n)*${stops.toFixed(4)}),1);}`)];
  for (const s of parts) gl.attachShader(program, s); gl.linkProgram(program);
  const code = gl.createTexture(), light = gl.createTexture(), target = gl.createFramebuffer(), blank = gl.createVertexArray(), w = image.width, h = image.height;
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, code);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.bindTexture(gl.TEXTURE_2D, light); gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(w)) + 1, format, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, light, 0);
  const whole = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  if (whole) {
    for (const c of [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST]) gl.disable(c); gl.colorMask(true, true, true, true);
    gl.bindVertexArray(blank); gl.viewport(0, 0, w, h); gl.useProgram(program); gl.bindTexture(gl.TEXTURE_2D, code); gl.uniform1i(gl.getUniformLocation(program, 'code'), 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, light); gl.generateMipmap(gl.TEXTURE_2D);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null); gl.useProgram(null); gl.deleteFramebuffer(target); gl.deleteVertexArray(blank); gl.deleteTexture(code); gl.deleteProgram(program); for (const s of parts) gl.deleteShader(s);
  if (!whole && !gl.isContextLost()) throw new Error('this graphics card cannot draw into floating point pictures');
  return light;
}

/**
 * Loads the light and hands back the uniforms GLSL reads. Give every material the same uniform objects.
 * @param {THREE.WebGLRenderer} renderer
 * @param {{phone?: boolean, base?: string}} options  phone takes the half-width sky; base is where the files are
 * @returns {Promise<{uniforms: object, facts: object, bytes: number, reflect: boolean, restore: () => void, dispose: () => void}>}
 */
export async function loadLight(renderer, { phone = false, base = new URL('./', import.meta.url).href } = {}) {
  const gl = renderer.getContext(), get = async (name) => { const r = await fetch(base + name); if (!r.ok) throw new Error(`${name}: ${r.status}`); return r; };
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('this graphics card cannot draw into floating point pictures');
  const small = phone || renderer.capabilities.maxTextureSize < 8192;
  const [facts, packed, picture] = await Promise.all([get('light.json').then((r) => r.json()), get('light.bin.gz').then((r) => r.arrayBuffer()).then(unzip), get(small ? 'sky_phone.webp' : 'sky.webp').then((r) => r.blob())]);
  const { levels, table } = unpackLight(packed, facts);
  const pixels = (words, n) => { const t = new THREE.DataTexture(halves(words), n, n, THREE.RGBAFormat, THREE.HalfFloatType); return t; };
  const cube = new THREE.CubeTexture(levels[0].faces.map((f) => pixels(f, levels[0].size)));
  cube.mipmaps = levels.slice(1).map((l) => ({ image: l.faces.map((f) => pixels(f, l.size)) }));
  Object.assign(cube, { format: THREE.RGBAFormat, type: THREE.HalfFloatType, colorSpace: THREE.NoColorSpace, generateMipmaps: false, flipY: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true });
  const split = new THREE.DataTexture(table, facts.table, facts.table, THREE.RGFormat, THREE.HalfFloatType);
  Object.assign(split, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true });
  // three.js cannot draw into this format, so its record of the texture is filled in by hand; version 0 tells it nothing waits to be sent.
  const sky = new THREE.Texture(), wide = small ? facts.sky.phone : facts.sky.wide;
  const open = (image) => { const p = renderer.properties.get(sky); p.__webglTexture = openSky(gl, image, facts.sky); p.__webglInit = true; renderer.resetState(); image.close?.(); };
  const decode = () => createImageBitmap(picture, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  open(await decode()); renderer.initTexture(cube); renderer.initTexture(split);
  const uniforms = {
    daySky: { value: sky }, dayTable: { value: split }, dayLobe: { value: cube }, dayWide: { value: wide }, dayReflect: { value: 1 },
    dayHarmonics: { value: facts.harmonics.map((c) => new THREE.Vector3(...c)) },
  };
  return {
    uniforms, facts, bytes: Math.round(wide * wide / 4 * 4 * 4 / 3 + levels.reduce((n, l) => n + l.size ** 2 * 48, 0) + table.length * 2),
    get reflect() { return uniforms.dayReflect.value > .5; }, set reflect(on) { uniforms.dayReflect.value = on ? 1 : 0; },
    async restore() { open(await decode()); },
    dispose() { const p = renderer.properties.get(sky); if (p.__webglTexture) gl.deleteTexture(p.__webglTexture); renderer.properties.remove(sky); cube.dispose(); split.dispose(); },
  };
}
