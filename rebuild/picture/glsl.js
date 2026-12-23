// The code every material shares: how the sky is looked up, what the air does to a colour on its way to
// the eye. Everything is lit by the same panorama, so everything sits in one picture.
import * as THREE from '../../vendor/three.module.js';
import { GLSL } from '../shared/finish/light/light.js';

export const SEA = -82.6;
// The light's own uniforms join these before the first material is made.
export const shared = {
  time: { value: 0 }, resolution: { value: new THREE.Vector2(1920, 1080) }, pixel: { value: 1 / 1158 }, laid: { value: 1 },
};

export const COMMON = `${GLSL}
#define SEA ${SEA.toFixed(1)}
uniform float time, pixel, laid; uniform vec2 resolution;
// Along an edge with several samples a value read off a corner can run a little below nothing.
vec3 lin(vec3 c){return pow(max(c,0.),vec3(2.2));}
float sat(float x){return clamp(x,0.,1.);}
// The sky towards d, softened over a patch as wide as 2^lod steps of a panorama 8192 across.
vec3 skyAt(vec3 d,float lod){return dayAt(d,max(0.,lod+log2(dayWide/8192.)));}
// Light arriving on a surface that faces n.
vec3 fill(vec3 n){return dayFall(n);}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y)*2.-1.;}
const mat2 TURN=mat2(1.62,1.21,-1.21,1.62);
float fbm(vec2 p,int n){float s=0.,a=.5;for(int i=0;i<n;i++){s+=a*noise(p);p=TURN*p+7.3;a*=.5;}return s;}
// The same, with every octave taken out as it falls under a footprint of w (in the units of p).
float fbmOver(vec2 p,int n,float w){float s=0.,a=.5;for(int i=0;i<n;i++){float k=sat(1.7-2.4*w);if(k<=0.)break;s+=a*k*noise(p);p=TURN*p+7.3;a*=.5;w*=2.02;}return s;}
vec3 airColour(vec3 d){
 vec3 low=skyAt(normalize(vec3(d.x,.010,d.z)),5.2),high=skyAt(normalize(vec3(d.x,.16,d.z)),6.5);
 low=mix(vec3(dot(low,vec3(.25,.6,.15)))*vec3(.92,1.,1.12),low,.45);
 return mix(low,high,.42)*vec3(.82,.87,.93);}
vec3 airThrough(vec3 a,vec3 b){
 float d=distance(a,b),H=1500.;float u=(a.y-SEA)/H,v=(b.y-SEA)/H,k=v-u;
 float m=abs(k)<1e-3?exp(-u):(exp(-u)-exp(-v))/k;
 return exp(-d*m*vec3(1./25000.,1./21000.,1./17000.));}
vec3 air(vec3 c,vec3 p){
 vec3 d=p-cameraPosition;float r=length(d);d/=r;vec3 T=airThrough(cameraPosition,p);
 return c*T+airColour(d)*(1.-T);}
// What a solid thing sends to the eye from p: light that came from the sky, light of its own or from lamps, and the air
// between. Alpha says how much of it all came from the sky, which is the part that shade may take away.
vec4 sent(vec3 day,vec3 own,vec3 p){
 vec3 d=p-cameraPosition;d/=max(1e-4,length(d));vec3 T=airThrough(cameraPosition,p),c=(day+own)*T,o=c+airColour(d)*(1.-T);
 return vec4(o,sat(dot(day*T,vec3(.25,.6,.15))/max(1e-5,dot(o,vec3(.25,.6,.15)))));}
vec4 glowing(vec3 c){return vec4(c,sat(2.5*max(c.r,max(c.g,c.b))));}
// A glow is judged by what it adds to a dusk picture on the screen: this is the light that adds so much, and past white
// it goes on rising.
vec3 shine(vec3 o){return max(vec3(0.),1.5*(pow(max(o,0.)+.25,vec3(2.2))-.04737));}
`;

// The surface sets, once they are here: their shader code and uniforms go to the materials that ask for them.
export const sets = { glsl: '', uniforms: {} };
export function material({ surfaced = false, ...options }) {
  return new THREE.ShaderMaterial({
    ...options, uniforms: { ...shared, ...(surfaced ? sets.uniforms : {}), ...(options.uniforms || {}) },
    fragmentShader: (surfaced ? sets.glsl : '') + COMMON + options.fragmentShader,
  });
}
// Light laid over the solid picture by something with no depth of its own. The shader's alpha is how much of the pixel it
// makes its own, and that share of the sky's part goes with it, so that no shade falls on a lamp.
export const OVER = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
// Lamps, laid over the picture once cloud and smoke are in it: its alpha is how much of them hangs in front, and they come
// through what is left.
export const LAST = { ...OVER, blendSrc: THREE.OneMinusDstAlphaFactor, blendDstAlpha: THREE.OneFactor };
// The same in the air, where alpha is how much of the pixel is covered.
export const GLOWING = { ...OVER, blendSrcAlpha: THREE.OneFactor };

export const seeded = (a) => () => { a |= 0; a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
