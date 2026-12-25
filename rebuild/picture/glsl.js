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
vec3 daylight(vec3 n,float side){return dayFall(n);}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y)*2.-1.;}
const mat2 TURN=mat2(1.62,1.21,-1.21,1.62);
float fbm(vec2 p,int n){float s=0.,a=.5;for(int i=0;i<n;i++){s+=a*noise(p);p=TURN*p+7.3;a*=.5;}return s;}
// The same, with every octave taken out as it falls under a footprint of w (in the units of p).
float fbmOver(vec2 p,int n,float w){float s=0.,a=.5;for(int i=0;i<n;i++){float k=sat(1.7-2.4*w);if(k<=0.)break;s+=a*k*noise(p);p=TURN*p+7.3;a*=.5;w*=2.02;}return s;}
// The further the eye looks down, the wider the piece of sky that lights the air it looks through: read as narrowly as at the
// horizon, one short gap in the cloud laid a bright upright band over the land below it.
vec3 airColour(vec3 d){
 vec3 low=skyAt(normalize(vec3(d.x,.010+.03*sat(-d.y*4.),d.z)),mix(5.2,8.,smoothstep(-.004,.02,-d.y))),high=skyAt(normalize(vec3(d.x,.16,d.z)),6.5);
 low=mix(vec3(dot(low,vec3(.25,.6,.15)))*vec3(.92,1.,1.12),low,.45);
 return mix(low,high,.42)*vec3(.82,.87,.93);}
vec3 airThrough(vec3 a,vec3 b){
 float d=distance(a,b),H=1500.;float u=(a.y-SEA)/H,v=(b.y-SEA)/H,k=v-u;
 float m=abs(k)<1e-3?exp(-u):(exp(-u)-exp(-v))/k;
 // A second, shallower layer lies on the low ground and thickens in the valleys, so that one ridge stands clear of the next.
 float g=(a.y-SEA-20.)/95.,h=(b.y-SEA-20.)/95.,o=h-g,q=abs(o)<1e-3?exp(-max(g,-.2)):(exp(-max(g,-.2))-exp(-max(h,-.2)))/o;q=clamp(q,0.,1.2);
 return exp(-d*(m*vec3(1./25000.,1./21000.,1./17000.)+q*smoothstep(400.,3000.,d)*vec3(1./9500.,1./9000.,1./8400.)));}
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

// How far the waterline is, sea positive, how rocky the shore is there and how open to the swell.
export const SHORE = `uniform sampler2D shoreFar,shoreNear;
vec3 shoreAt(vec2 p){
 vec2 a=(p-vec2(-7000.,-14000.))/20000.,b=(p-vec2(-4200.,-1000.))/8192.;
 vec2 e=min(b,1.-b),g=min(a,1.-a);float inner=smoothstep(.001,.014,min(e.x,e.y));
 // The two run into each other over a hundred metres along the inner one's edge.
 vec3 t=vec3(1.,0.,1.),u;float s;if(inner<1.&&min(g.x,g.y)>=0.)t=textureLod(shoreFar,a,0.).rgb;
 s=(t.r*255.-128.)/127.;t.r=sign(s)*s*s*600.;
 if(inner>0.){u=textureLod(shoreNear,b,0.).rgb;s=(u.r*255.-128.)/127.;u.r=sign(s)*s*s*260.;t=mix(t,u,inner);}return t;}
`;

// Granite, the same on the ground and on the boulders that lie on it: blocks between joints that run on from one to the
// other, lichen above the splash, a black band, then weed.
export const GRANITE = `
vec4 blocks(vec2 p){vec2 i=floor(p),id=i;float a=9.,b=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 c=i+vec2(x,y),d=abs(p-c-.15-.7*vec2(hash(c),hash(c+17.3)));float m=max(d.x,d.y)+.35*(d.x+d.y);if(m<a){b=a;a=m;id=c;}else if(m<b)b=m;}return vec4(hash(id+3.1),hash(id+7.7),hash(id+11.9),b-a);}
// Takes the shape's normal and bends it; gives the bare colour, and in the fourth number how wet it is.
vec4 granite(vec3 p,inout vec3 n,float foot){
 vec3 a=abs(n),across,along;vec2 u,s0,s1;
 if(a.y>.62){across=vec3(1,0,0);along=vec3(0,0,1);u=mat2(.86,.51,-.51,.86)*p.xz;s0=vec2(9.5,4.6);s1=vec2(3.1,1.7);}
 else if(a.x>a.z){across=vec3(0,0,1);along=vec3(0,1,0);u=p.zy;s0=vec2(4.4,7.);s1=vec2(1.7,2.6);}else{across=vec3(1,0,0);along=vec3(0,1,0);u=p.xy;s0=vec2(4.4,7.);s1=vec2(1.7,2.6);}
 float big=fbmOver(p.xz*.11+p.y*.07,3,foot*.11),grain=fbmOver(u*2.6,4,foot*2.6);vec2 bent=u+vec2(big,noise(u*.21+9.))*1.3;
 float k0=1.-smoothstep(.5,1.8,foot),k1=1.-smoothstep(.10,.45,foot);vec4 b0=vec4(.5),b1=vec4(.5);
 if(k0>0.)b0=blocks(bent/s0);if(k1>0.)b1=blocks((bent+31.)/s1);
 float crack=mix(1.,smoothstep(0.,.10,b0.w),k0)*mix(1.,.25+.75*smoothstep(0.,.13,b1.w),k1),high=p.y-SEA+2.2*big+.8*grain;
 vec3 c=mix(vec3(.120,.112,.108),vec3(.200,.176,.160),sat(.5+big*1.2))*(1.+.40*grain)*(1.+(b0.z-.5)*.55*k0+(b1.z-.5)*.35*k1);
 c=mix(c,vec3(.150,.135,.078),smoothstep(.05,.40,grain+.5*big)*smoothstep(6.,10.,high)*sat(n.y)*.55);
 float wet=1.-smoothstep(3.2,6.2,high);float near_=1.-smoothstep(.18,1.0,foot);c=mix(c,mix(vec3(.046,.044,.043),vec3(.100,.098,.097),near_)*(1.+.6*grain),wet*.90);c=mix(c,mix(vec3(.036,.032,.016),vec3(.076,.070,.046),near_)*(1.+.8*grain),(1.-smoothstep(1.0,2.6,high))*.85);
 c*=mix(.42,1.,crack)*(1.+wet*((b0.z-.5)*.7*k0+(b1.z-.5)*.45*k1))*1.75;
 vec2 t=(b0.xy-.5)*1.15*k0+(b1.xy-.5)*.75*k1+vec2(grain,-grain)*.30*sat(1.4-foot*3.);n=normalize(n+across*t.x+along*t.y);
 return vec4(c,wet*(.6+.4*grain));}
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
