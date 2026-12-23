// The shaders of the shade part. Distances are held as one over the depth, which is a straight line across the
// screen on any flat surface: one centre and two slopes describe the plane a pixel lies on, at any slant.
import { SLICES, MAP, SPREAD, WIDEST, HIGHEST } from './cast.js';

export const VERTEX = 'void main(){gl_Position=vec4(position.xy,0.,1.);}';

const EYE = `
precision highp int;
uniform highp sampler2D depth;uniform vec2 lens;uniform vec4 ray;uniform ivec2 size;
float near(ivec2 c){return lens.x+lens.y*texelFetch(depth,clamp(c,ivec2(0),size-1),0).r;}
vec3 place(vec2 at,float w){return vec3((at/vec2(size))*ray.xy+ray.zw,-1.)/w;}
// Which of its four full-size pixels a half-size one stands for. Always the same one: taking turns catches more
// one-pixel wires but leaves a stipple along every crease.
ivec2 full(ivec2 h){return min(h*2,size-1);}
// The slopes of the plane under a pixel, from whichever neighbour on each axis goes on in a straight line through the pixel.
// The nearer of the two in depth is the wrong one at the foot of a wall that faces the eye. A pixel that stands nearer
// than both its neighbours is a wire or a blade and is taken to face the eye.
// Pixels to a metre at that distance. Below about fifty a foot is a pixel or two, and telling its sides apart makes it crawl.
float fine(float w){return w*float(size.y)/ray.y;}
float pick(float a,float b,float a2,float b2,float w){float p=abs(a-a2),q=abs(b-b2);if(min(a,-b)>.06*w*w||min(p,q)>.03*w*w)return 0.;return(fine(w)>70.?p<q:abs(a)<abs(b))?a:b;}
vec2 slope(ivec2 c,float w){
 float l=near(c-ivec2(1,0)),r=near(c+ivec2(1,0)),d=near(c-ivec2(0,1)),u=near(c+ivec2(0,1));
 return vec2(pick(w-l,r-w,l-near(c-ivec2(2,0)),near(c+ivec2(2,0))-r,w),pick(w-d,u-w,d-near(c-ivec2(0,2)),near(c+ivec2(0,2))-u,w));}
vec3 facing(ivec2 c,float w,vec2 g){vec2 k=g*vec2(size)/ray.xy,q=(vec2(c)+.5)/vec2(size)*ray.xy+ray.zw;return -normalize(vec3(k,-(w-dot(q,k))));}
// Whether two pixels face the same way, from the two parts of the normal that are kept: the third always looks at the eye's side.
float alike(vec3 n,vec2 o,float w){return mix(1.,smoothstep(.55,.85,dot(n,vec3(o,sqrt(max(0.,1.-dot(o,o)))))),smoothstep(50.,100.,fine(w)));}
// How far, in metres along the view, another pixel lies from that plane, against what is let through: strictly in x, and in
// y anything within half a metre or so. Among blades and twigs nothing shares a plane, so there the second is used.
vec2 same(float w,vec2 g,vec2 step,float other){
 float off=abs(other-(w+dot(g,step)))/(w*w);return vec2(exp2(-pow(off/(.03+.0025/w),2.)*2.),1.-smoothstep(.3,.9,off));}
float busy(float strict){return .04+1.5*(1.-smoothstep(.2,.6,strict));}
`;

export const HALVE = `${EYE}
void main(){gl_FragColor=vec4(near(full(ivec2(gl_FragCoord.xy))),0.,0.,1.);}`;

// Occlusion as a mask of 32 sectors over each slice of the view: a thing hides the sectors between its front and an assumed
// back, so a post hides its own width and not all that lies behind it. Contact is a short march towards the opening.
export const SEARCH = `${EYE}
uniform highp sampler2D halved;uniform ivec2 halfSize;uniform vec3 toward,upward;uniform vec2 reach;uniform float radius,most,back,run,spread,zoom;uniform vec2 parts;
int count(uint v){v=v-((v>>1)&0x55555555u);v=(v&0x33333333u)+((v>>2)&0x33333333u);return int((((v+(v>>4))&0x0F0F0F0Fu)*0x01010101u)>>24);}
uint sectors(float a,float b,float j){
 int i=int(clamp(floor(min(a,b)*32.+j),0.,32.)),k=int(clamp(floor(max(a,b)*32.+j),0.,32.)),n=k-i;
 if(n<=0||i>31)return 0u;return n>31?0xFFFFFFFFu:((1u<<uint(n))-1u)<<uint(i);}
void main(){
 ivec2 h=ivec2(gl_FragCoord.xy),c=full(h);float w=near(c),z=1./w;gl_FragColor=vec4(1.,1.,0.,0.);
 if(z>max(reach.x,reach.y))return;
 vec2 g=slope(c,w),at=vec2(c)+.5;vec3 P=place(at,w),N=facing(c,w,g),V=normalize(-P);gl_FragColor.ba=N.xy;
 // Sixteen settings in a square of four by four, all averaged by the smoothing that follows.
 float turn=float(((h.x+h.y)&3)*4+(h.x&3))/16.,push=(float((h.y-h.x)&3)+.5)/4.,mixed=fract(turn*7.+push*1.37+.11);
 if(parts.x>0.&&z<reach.x){
  float wide=radius*w*zoom,span=min(wide,most),R=radius*span/wide;vec3 O=P+N*(.008+.0011*z);
  float hidden=0.,total=0.;
  if(span>1.5)for(int s=0;s<SLICES_;s++){
   float phi=(float(s)+turn)*3.14159265/float(SLICES_);vec2 way=vec2(cos(phi),sin(phi));vec3 D=vec3(way,0.),across=normalize(cross(D,V)),along=normalize(D-dot(D,V)*V),M=N-across*dot(N,across);
   float m=length(M),tilt=atan(dot(M,along),dot(M,V));uint mask=0u;
   // A sample falls on a whole pixel and so a little beside the slice: slid back into it along the surface, which keeps its height.
   vec3 slide=across-N*dot(across,N);slide/=max(dot(slide,across),.0004);
   for(int e=0;e<2;e++){float side=e==0?1.:-1.;
    for(int i=0;i<STEPS_;i++){
     float t=(float(i)+push)/float(STEPS_);ivec2 p=h+ivec2(round(way*side*(1.+pow(t,1.6)*span)));
     if(any(lessThan(p,ivec2(0)))||any(greaterThanEqual(p,halfSize)))break;
     vec3 S=place(vec2(full(p))+.5,texelFetch(halved,p,0).r)-O;float r=length(S);if(r>R*(.65+.35*mixed))continue;S-=slide*dot(S,across);
     float a=dot(S,along),b=dot(S,V),f=atan(a,b)-tilt,k=atan(a,b-back)-tilt;
     mask|=sectors(.5+.5*sin(clamp(f,-1.5708,1.5708)),.5+.5*sin(clamp(k,-1.5708,1.5708)),mixed);
    }}
   hidden+=m*float(count(mask))/32.;total+=m;
  }
  gl_FragColor.r=1.-hidden/max(total,1e-4);
 }
 if(parts.y>0.&&z<reach.y){
  vec3 O=P+N*(.012+.0008*z);float dark=0.;
  for(int s=0;s<RAYS_;s++){
   float a=((float(s)+turn)/float(RAYS_)-.5)*spread,start=fract(mixed+float(s)*.382);vec3 L=normalize(toward*cos(a)+cross(upward,toward)*sin(a)+upward*dot(upward,toward)*(1.-cos(a)));
   float face=smoothstep(.02,.2,dot(N,L));if(face<=0.)continue;
   float hit=0.;
   for(int i=0;i<MARCH_;i++){
    float t=pow((float(i)+start)/float(MARCH_),1.5)*run;vec3 X=O+L*t;if(X.z>-.2)break;
    vec2 u=((X.xy/-X.z)-ray.zw)/ray.xy;if(any(lessThan(u,vec2(0.)))||any(greaterThan(u,vec2(1.))))break;
    ivec2 p=ivec2(u*vec2(size));vec3 S=place(vec2(p)+.5,near(p));float behind=S.z-X.z;
    // Only what stands up out of this pixel's own plane can shade it.
    if(behind>.01&&behind<back&&dot(N,S-P)>.02+.0016*z){hit=1.-smoothstep(.25,1.,t/run);break;}
   }
   dark+=hit*face;
  }
  gl_FragColor.g=1.-dark/float(RAYS_);
 }
}`;

// Five taps weighted a half, one, one, one, a half: an exact mean of anything that repeats every four pixels.
export const SMOOTH = `${EYE}
uniform highp sampler2D halved;uniform sampler2D raw;uniform ivec2 halfSize,way;uniform float far;
void main(){
 ivec2 h=ivec2(gl_FragCoord.xy),c=full(h);float w=texelFetch(halved,h,0).r;if(w*far<1.){gl_FragColor=vec4(1.,1.,0.,0.);return;}
 vec2 g=slope(c,w);vec4 here=texelFetch(raw,h,0);vec3 N=facing(c,w,g),own=vec3(here.rg,1.),sum=vec3(0.),wide=vec3(0.);float level=0.;
 for(int i=-2;i<3;i++){if(i==0)continue;ivec2 p=h+way*i;if(any(lessThan(p,ivec2(0)))||any(greaterThanEqual(p,halfSize)))continue;
  vec2 k=(i*i==4?.5:1.)*same(w,g,vec2(full(p)-c),texelFetch(halved,p,0).r);vec4 t=texelFetch(raw,p,0);vec3 v=vec3(t.rg,1.);sum+=v*k.x*alike(N,t.ba,w);wide+=v*k.y;level+=k.x;}
 sum=own+sum+wide*busy(level/3.);gl_FragColor=vec4(sum.xy/sum.z,here.ba);}`;

// How much of a pixel's light came from the sky.
const SPARE = `
uniform sampler2D colour;uniform float white;
float skylit(ivec2 c){
#if SPARE_==1
 return clamp(texelFetch(colour,c,0).a,0.,1.);
#elif SPARE_==2
 vec3 v=texelFetch(colour,c,0).rgb;return 1.-smoothstep(white,white*2.,max(v.r,max(v.g,v.b)));
#else
 return 1.;
#endif
}
float grain(ivec2 c){return fract(52.9829189*fract(dot(vec2(c),vec2(.06711056,.00583715))))-.5;}
`;

export const ENLARGE = `${EYE}${SPARE}
uniform highp sampler2D halved;uniform sampler2D raw;uniform ivec2 halfSize;uniform vec2 reach,parts;
void main(){
 ivec2 c=ivec2(gl_FragCoord.xy);float w=near(c),z=1./w;gl_FragColor=vec4(1.);if(z>=max(reach.x,reach.y))return;
 vec2 g=slope(c,w),at=vec2(c)*.5;vec3 N=facing(c,w,g);ivec2 b=ivec2(floor(at));vec2 f=at-vec2(b);
 // Where none of the four belongs to this surface the pixel is left alone, never given its neighbour's shade.
 vec3 sum=vec3(0.),wide=vec3(0.);float level=0.;
 for(int i=0;i<4;i++){ivec2 o=ivec2(i&1,i>>1),p=clamp(b+o,ivec2(0),halfSize-1);
  vec2 k=same(w,g,vec2(full(p)-c),texelFetch(halved,p,0).r);vec4 t=texelFetch(raw,p,0);vec3 v=vec3(t.rg,1.);k.x*=(o.x==1?f.x:1.-f.x)*(o.y==1?f.y:1.-f.y);sum+=v*k.x*alike(N,t.ba,w);wide+=v*k.y*.25;level+=k.x;}
 sum+=wide*busy(level)+.004;
 vec2 v=sum.xy/sum.z,fade=parts*(1.-smoothstep(reach*.5,reach,vec2(z)));
 float shade=(1.-(1.-v.x)*fade.x)*(1.-(1.-v.y)*fade.y);
 shade=1.-(1.-shade)*skylit(c);gl_FragColor=vec4(vec3(shade>.998?1.:shade+grain(c)/255.),1.);}`;

export const CAST_VERTEX = 'uniform mat4 box;void main(){gl_Position=box*vec4(position,1.);}';
export const CAST = `${EYE}${SPARE}
precision highp sampler2DArray;
uniform sampler2DArray pool;uniform highp sampler2D under;uniform mat4 eye,back;uniform vec4 shape;uniform vec3 opening,upLocal;uniform float deep,lowest,share,lean;
float hides(vec2 q,float H){
 float s=clamp(log(H/shape.w)/log(lean),0.,float(${SLICES - 1})),i=min(floor(s),float(${SLICES - 2}));float a=shape.w*pow(lean,i),b=a*lean;
 vec2 u=q/(shape.z+${SPREAD}*min(a,${WIDEST.toFixed(1)}))*.5+.5,v=q/(shape.z+${SPREAD}*min(b,${WIDEST.toFixed(1)}))*.5+.5;
 return mix(textureLod(pool,vec3(u,i),0.).r,textureLod(pool,vec3(v,i+1.),0.).r,s-i);}
void main(){
 ivec2 c=ivec2(gl_FragCoord.xy);float d=texelFetch(depth,c,0).r;if(d>=1.)discard;
 vec3 p=(eye*vec4(place(vec2(c)+.5,lens.x+lens.y*d),1.)).xyz,q=(back*vec4(p,1.)).xyz;
 float climb=(upLocal.y<0.?-1.:1.)*max(abs(upLocal.y),.25),H=-q.y/climb;if(H<=0.||H>${HIGHEST.toFixed(1)})discard;
 // Skin is what lies at or above the underside in its own column; the ground is everything else, and all that lies no higher than the wheels.
 vec2 m=(q.xz-shape.xy)/shape.z*.5+.5;
 if(p.y>lowest+.12&&all(greaterThan(m,vec2(0.)))&&all(lessThan(m,vec2(1.)))&&(q.y>texelFetch(under,ivec2(m*${MAP}.),0).r-.06||upLocal.y<.25&&H<4.))discard;
 vec2 at=q.xz+upLocal.xz*H-shape.xy;
 // Most of the light is the whole sky's; the rest comes low from the opening, so its shadow falls on the other side.
 float dark=mix(hides(at,H),hides(at+opening.xz*H,H),share)*smoothstep(${HIGHEST.toFixed(1)},${(HIGHEST * .5).toFixed(1)},H);
 float shade=1.-dark*deep*skylit(c);gl_FragColor=vec4(vec3(shade>.998?1.:shade+grain(c+7)/255.),1.);}`;
