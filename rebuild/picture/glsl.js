// The code every material shares: how the sky is looked up, what the air does to a colour on its way to
// the eye. Everything is lit by the same panorama, so everything sits in one picture.
import * as THREE from '../../vendor/three.module.js';

export const SEA = -82.6;
export const shared = {
  sky: { value: null }, time: { value: 0 }, resolution: { value: new THREE.Vector2(1920, 1080) },
  pixel: { value: 1 / 1158 }, skyTexel: { value: 8192 },
};

export const COMMON = `
#define SEA ${SEA.toFixed(1)}
uniform sampler2D sky; uniform float time, pixel, skyTexel; uniform vec2 resolution;
// Along an edge with several samples a value read off a corner can run a little below nothing.
vec3 lin(vec3 c){return pow(max(c,0.),vec3(2.2));}
float sat(float x){return clamp(x,0.,1.);}
vec2 skyUV(vec3 d){
 float el=degrees(asin(clamp(d.y,-1.,1.)));
 return vec2(atan(d.x,-d.z)/6.2831853,pow(clamp(el/90.,0.,1.),1./1.4));}
vec3 skyAt(vec3 d,float lod){vec2 u=skyUV(d);u.y=clamp(u.y,exp2(lod-12.),1.);return lin(textureLod(sky,u,max(0.,lod+log2(skyTexel/8192.))).rgb);}
// Light arriving on a surface that faces n: the panorama nearly averaged away, and the dark ground below.
vec3 fill(vec3 n){
 vec3 up=skyAt(normalize(vec3(n.x,max(n.y,0.)*.8+.42,n.z)),7.6);
 return mix(vec3(.030,.034,.040),up,sat(.62+.5*n.y));}
// The same light with its direction kept: the two bright openings low in the sky reach round a shape from one side and
// leave the other in its own shade. The second argument says how much of it is direction.
const vec3 EAST=vec3(.386,.309,-.869),WEST=vec3(-.904,.309,.294);
vec3 daylight(vec3 n,float side){
 vec3 even=fill(n),a=skyAt(normalize(vec3(EAST.x,.045,EAST.z)),6.2),b=skyAt(normalize(vec3(WEST.x,.045,WEST.z)),6.2);
 float ka=sat(dot(n,EAST)*.80+.20),kb=sat(dot(n,WEST)*.80+.20);
 return even*(1.-.45*side)+side*(a*ka*ka*1.05+b*kb*kb*.70);}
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
 // A second, shallower layer lies on the low ground and thickens in the valleys, so that one ridge stands clear of the next.
 float g=(a.y-SEA-20.)/95.,h=(b.y-SEA-20.)/95.,o=h-g,q=abs(o)<1e-3?exp(-max(g,-.2)):(exp(-max(g,-.2))-exp(-max(h,-.2)))/o;q=clamp(q,0.,1.2);
 return exp(-d*(m*vec3(1./25000.,1./21000.,1./17000.)+q*smoothstep(400.,3000.,d)*vec3(1./9500.,1./9000.,1./8400.)));}
vec3 air(vec3 c,vec3 p){
 vec3 d=p-cameraPosition;float r=length(d);d/=r;vec3 T=airThrough(cameraPosition,p);
 return c*T+airColour(d)*(1.-T);}
// A glow is judged by what it adds to a dusk picture on the screen: this is the light that adds so much, and past white
// it goes on rising.
vec3 shine(vec3 o){return max(vec3(0.),1.5*(pow(max(o,0.)+.25,vec3(2.2))-.04737));}
`;

// How far the waterline is, sea positive, how rocky the shore is there and how open to the swell.
export const SHORE = `uniform sampler2D shoreFar,shoreNear;
vec3 shoreAt(vec2 p){
 vec2 a=(p-vec2(-7000.,-14000.))/20000.,b=(p-vec2(-4200.,-1000.))/8192.;
 vec2 e=min(b,1.-b),g=min(a,1.-a);bool inner=min(e.x,e.y)>.004;
 vec3 t=vec3(1.,0.,1.);if(inner)t=textureLod(shoreNear,b,0.).rgb;else if(min(g.x,g.y)>=0.)t=textureLod(shoreFar,a,0.).rgb;
 float s=(t.r*255.-128.)/127.;return vec3(sign(s)*s*s*(inner?260.:600.),t.gb);}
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
 float wet=1.-smoothstep(3.2,6.2,high);c=mix(c,vec3(.046,.044,.043)*(1.+.6*grain),wet*.90);c=mix(c,vec3(.036,.032,.016)*(1.+.8*grain),(1.-smoothstep(1.0,2.6,high))*.85);
 c*=mix(.55,1.,crack)*1.75;
 vec2 t=(b0.xy-.5)*.85*k0+(b1.xy-.5)*.50*k1+vec2(grain,-grain)*.30*sat(1.4-foot*3.);n=normalize(n+across*t.x+along*t.y);
 return vec4(c,wet*(.6+.4*grain));}
`;

export function material(options) {
  return new THREE.ShaderMaterial({
    ...options, uniforms: { ...shared, ...(options.uniforms || {}) },
    fragmentShader: COMMON + options.fragmentShader,
  });
}

export const seeded = (a) => () => { a |= 0; a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
