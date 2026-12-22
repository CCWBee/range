// The code every material shares: how the sky is looked up, what the air does to a colour on its way to
// the eye, and the last grade. Everything is lit by the same panorama, so everything sits in one picture.
import * as THREE from '../../vendor/three.module.js';

export const SEA = -82.6;
export const shared = {
  sky: { value: null }, time: { value: 0 }, resolution: { value: new THREE.Vector2(1920, 1080) },
  veil: { value: 0 }, pixel: { value: 1 / 1158 }, skyTexel: { value: 8192 },
};

export const COMMON = `
#define SEA ${SEA.toFixed(1)}
uniform sampler2D sky; uniform float time, veil, pixel, skyTexel; uniform vec2 resolution;
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
float sat(float x){return clamp(x,0.,1.);}
vec2 skyUV(vec3 d){
 float el=degrees(asin(clamp(d.y,-1.,1.)));
 return vec2(atan(d.x,-d.z)/6.2831853,pow(clamp(el/90.,0.,1.),1./1.4));}
vec3 skyAt(vec3 d,float lod){vec2 u=skyUV(d);u.y=clamp(u.y,exp2(lod-12.),1.);return lin(textureLod(sky,u,max(0.,lod+log2(skyTexel/8192.))).rgb);}
// Light arriving on a surface that faces n: the panorama nearly averaged away, and the dark ground below.
vec3 fill(vec3 n){
 vec3 up=skyAt(normalize(vec3(n.x,max(n.y,0.)*.8+.42,n.z)),7.6);
 return mix(vec3(.030,.034,.040),up,sat(.62+.5*n.y));}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y)*2.-1.;}
const mat2 TURN=mat2(1.62,1.21,-1.21,1.62);
float fbm(vec2 p,int n){float s=0.,a=.5;for(int i=0;i<n;i++){s+=a*noise(p);p=TURN*p+7.3;a*=.5;}return s;}
// The same, with every octave taken out as it falls under a footprint of w (in the units of p).
float fbmOver(vec2 p,int n,float w){float s=0.,a=.5;for(int i=0;i<n;i++){float k=sat(1.7-2.4*w);if(k<=0.)break;s+=a*k*noise(p);p=TURN*p+7.3;a*=.5;w*=2.02;}return s;}
vec3 airColour(vec3 d){
 vec3 low=skyAt(normalize(vec3(d.x,.010,d.z)),5.2),high=skyAt(normalize(vec3(d.x,.16,d.z)),6.5);
 return mix(low,high,.42)*vec3(.80,.86,.95);}
vec3 airThrough(vec3 a,vec3 b){
 float d=distance(a,b),H=1500.;float u=(a.y-SEA)/H,v=(b.y-SEA)/H,k=v-u;
 float m=abs(k)<1e-3?exp(-u):(exp(-u)-exp(-v))/k;
 return exp(-d*m*vec3(1./25000.,1./21000.,1./17000.));}
vec3 air(vec3 c,vec3 p){
 vec3 d=p-cameraPosition;float r=length(d);d/=r;vec3 T=airThrough(cameraPosition,p);
 c=c*T+airColour(d)*(1.-T);
 float f=1.-exp(-r*veil);
 return mix(c,fill(normalize(d+vec3(0,.35,0)))*.62,f);}
vec4 grade(vec3 c,float a){
 vec2 q=gl_FragCoord.xy/resolution-.5;
 c*=1.-.20*smoothstep(.30,1.,length(q*vec2(1.12,.95)));
 c=min(c*1.05,vec3(9.));c=c*(1.+c*.12)/(1.+c*.24);
 float l=dot(c,vec3(.25,.6,.15));c=mix(vec3(l),c,1.05)*mix(vec3(.98,1.,1.03),vec3(1.),sat(l*3.2));
 c=pow(clamp(c,0.,1.),vec3(1./2.2));
 c=mix(c,c*c*(3.-2.*c),.42);
 c+=(hash(gl_FragCoord.xy+fract(time)*61.)-.5)*.010;
 return vec4(c,a);}
`;

export function material(options) {
  return new THREE.ShaderMaterial({
    ...options, uniforms: { ...shared, ...(options.uniforms || {}) },
    fragmentShader: COMMON + options.fragmentShader,
  });
}

export const seeded = (a) => () => { a |= 0; a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
