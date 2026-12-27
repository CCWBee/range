// The passes of the finished frame. Names that a caller's sky code could also use carry `f_`.
import { TONE } from './maths.js';

// What a reflecting surface writes about itself. The normal is kept as a slope with more steps near level, where a
// still pool would show them; the share of light it mirrors is kept as its root for the same reason.
export const SURFACE = `
vec4 frameSurface(vec3 normal,float roughness,float mirror){
 vec2 s=clamp(normal.xz/max(normal.y,.05),-1.,1.);
 return vec4((sign(s)*sqrt(abs(s))*127.+128.)/255.,clamp(roughness,0.,1.),sqrt(clamp(mirror,0.,1.)));}
`;
// What a mover writes when it places its own vertices: where the point is and was, as clip positions.
export const MOTION = `
vec2 frameMotion(vec4 now,vec4 was){return (now.xy/now.w-was.xy/was.w)*.5;}
`;

export const FULL = 'varying vec2 q;void main(){q=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';

const VIEW = `
uniform highp sampler2D f_depth;uniform vec4 f_lens,f_now,f_was;uniform mat4 f_step;uniform vec2 f_size;
// Place in front of the camera of a point on the screen, z being metres into the picture.
vec3 f_at(vec2 uv,float z){return vec3((uv*2.-1.+f_lens.zw)*z/f_lens.xy,-z);}
vec2 f_screen(vec4 lens,vec3 p){return (lens.xy*p.xy/max(1e-4,-p.z)-lens.zw)*.5+.5;}
float f_dither(vec2 p,float k){return fract(52.9829189*fract(dot(p+5.588238*k,vec2(.06711056,.00583715))));}
`;
// How far a pixel has moved since the last frame, as a share of the picture.
const TRAVEL = `
uniform highp sampler2D f_motion;
vec2 f_travel(ivec2 p,float z,vec4 m){
 if(m.w>.5)return m.xy;
 vec3 a=f_at((vec2(p)+.5)/f_size,z);vec4 b=f_step*vec4(a,1.);
 if(b.z>-.05)return vec2(0.);
 return f_screen(f_now,a)-f_screen(f_was,b.xyz);}
`;

// Metres into the picture, from the depth the scene left. Sky is FAR.
export const DISTANCE = `varying vec2 q;uniform highp sampler2D solid;uniform vec2 f_range;
void main(){float d=texelFetch(solid,ivec2(gl_FragCoord.xy),0).r;gl_FragColor=vec4(d>=1.?FAR:min(FAR,f_range.y/(d*2.-1.+f_range.x)),0.,0.,1.);}`;

// The nearest distance in each block of four by four.
export const NEAREST = `varying vec2 q;uniform highp sampler2D from;
void main(){ivec2 a=ivec2(gl_FragCoord.xy)*4,top=textureSize(from,0)-1;float n=FAR;
 for(int y=0;y<4;y++)for(int x=0;x<4;x++)n=min(n,texelFetch(from,min(a+ivec2(x,y),top),0).r);
 gl_FragColor=vec4(n,0.,0.,1.);}`;

// Reflections, at half size. One ray a pixel, tilted by one facet of the roughness; it strides over the picture in
// blocks of 64, 16, 4 and 1 pixels, whichever is still empty in front of it, so that a thin post is not stepped over.
export const TRACE = `varying vec2 q;${VIEW}
uniform highp sampler2D near4,near16,near64,surface,drawn;uniform mat4 f_view;uniform float turn;uniform vec2 thick;
// The player's aircraft is seen from behind and above, so its reflection, which is of its belly, is not in the picture.
// The scraps that are, a nozzle or a wheel, look like dirt in the water: they are passed by.
#ifdef PLAYER
uniform highp sampler2D f_motion;
#define OWN(o) (texelFetch(f_motion,o,0).z>.5)
#else
#define OWN(o) false
#endif
float cell(ivec2 p,int l){return l==0?texelFetch(f_depth,p,0).r:l==1?texelFetch(near4,p>>2,0).r:l==2?texelFetch(near16,p>>4,0).r:texelFetch(near64,p>>6,0).r;}
void main(){
 ivec2 p=min(ivec2(gl_FragCoord.xy)*2+ivec2(int(turn)&1,(int(turn)>>1)&1),ivec2(f_size)-1);
 vec4 s=texelFetch(surface,p,0);gl_FragColor=vec4(0.,0.,0.,-1.);if(s.a<=0.)return;
 vec2 e=(s.xy*255.-128.)/127.;e*=abs(e);float a=s.z*s.z;
 vec3 N=normalize(vec3(e.x,1.,e.y));float z0=cell(p,0);vec2 uv=(vec2(p)+.5)/f_size;
 vec3 P=f_at(uv,z0),G=P,up_=mat3(f_view)*vec3(0.,1.,0.),V=normalize(-P)*mat3(f_view);
 // A facet as the eye would see it, from the normal's own frame.
 vec3 T=normalize(vec3(N.y,-N.x,0.)),B=cross(N,T);vec3 v=vec3(dot(V,T),dot(V,B),max(.001,dot(V,N)));
 vec2 u=vec2(f_dither(gl_FragCoord.xy,turn),f_dither(gl_FragCoord.yx+17.3,turn*1.37+3.));u.y*=.88;
 vec3 vh=normalize(vec3(a*v.xy,v.z));float f=6.2831853*u.x,c=(1.-u.y)*(1.+vh.z)-vh.z,r=sqrt(clamp(1.-c*c,0.,1.));
 vec3 h=vec3(r*cos(f),r*sin(f),c)+vh;h=normalize(vec3(a*h.xy,max(1e-4,h.z)));
 vec3 R=reflect(-V,T*h.x+B*h.y+N*h.z);float up=dot(R,N);if(up<.002)R+=N*(.004-up*2.);R=normalize(R);
 vec3 D=mat3(f_view)*R;P+=mat3(f_view)*N*(.01+z0*.0006);
 float L=D.z>0.?min(6000.,(-P.z-.6)/D.z):6000.+z0;if(L<=0.){gl_FragColor=vec4(0.);return;}
 vec3 E=P+D*L;vec2 p0=f_screen(f_lens,P)*f_size,d=f_screen(f_lens,E)*f_size-p0;
 float i0=-1./P.z,i1=-1./E.z;
 if(max(abs(d.x),abs(d.y))<1.){gl_FragColor=vec4(0.);return;}
 vec2 inv=1./(abs(d)+1e-5)*mix(vec2(-1.),vec2(1.),step(0.,d)),edge=(step(0.,d)*f_size-p0)*inv;
 float end=min(1.,min(edge.x,edge.y)),nudge=.02/max(abs(d.x),abs(d.y)),t=1.2/max(abs(d.x),abs(d.y));int l=1;
 for(int i=0;i<WALK;i++){
  if(t>=end)break;
  vec2 at=p0+d*t;ivec2 o=clamp(ivec2(at),ivec2(0),ivec2(f_size)-1);float size=float(1<<(2*l));
  vec2 b=((floor(at/size)+step(0.,d))*size-p0)*inv;float out_=max(t,min(b.x,b.y))+nudge;
  float za=1./mix(i0,i1,t),zb=1./mix(i0,i1,min(out_,1.)),n=cell(o,l);
  if(max(za,zb)<n){t=out_;l=min(3,l+1);continue;}
  if(l>0){l--;continue;}
  // Found, unless it is only the ground itself further on.
  vec2 w=(vec2(o)+.5)/f_size;
  if(min(za,zb)<n+thick.x+thick.y*n&&dot(f_at(w,n)-G,up_)>.03+.002*n&&!OWN(o)){
   vec2 m=min(w,1.-w);float k=smoothstep(0.,.05,m.x)*smoothstep(0.,.04,m.y)*(1.-smoothstep(.0,.35,D.z));
   // Less sure the further behind the front of the thing the ray came through, and the nearer it is to its last step.
   k*=1.-smoothstep(.4,1.,(min(za,zb)-n)/(thick.x+thick.y*n));k*=1.-smoothstep(.75,1.,float(i)/float(WALK));
   vec3 hit=texelFetch(drawn,o,0).rgb;hit*=min(1.,24./max(1e-4,max(hit.r,max(hit.g,hit.b))));
   gl_FragColor=vec4(hit*k,k);return;}
  // Behind something: on in longer strides, still looking at single pixels.
  t=max(out_,t+3./max(abs(d.x),abs(d.y)));
 }
 gl_FragColor=vec4(0.);
}`;

// The drawn scene with its shade and its reflections. A reflecting surface arrives with the sky already in it, so
// where the ray found something the sky is taken out in the same measure as the found colour goes in.
export const JOIN = (sky) => `varying vec2 q;${VIEW}
uniform highp sampler2D drawn;
#ifdef SHADE
uniform highp sampler2D shade;
#endif
#ifdef GATHER
uniform highp sampler2D surface,traced;uniform mat4 f_view;uniform float turn;
${sky}
#endif
void main(){
 ivec2 p=ivec2(gl_FragCoord.xy);float wet=0.,dark=1.;vec4 c=texelFetch(drawn,p,0);c.rgb=clamp(c.rgb,0.,4000.);if(!(c.r+c.g+c.b<13000.))c.rgb=vec3(0.);
#ifdef SHADE
 dark=mix(1.,texture2D(shade,q).r,clamp(c.a,0.,1.));c.rgb*=dark;
#endif
#ifdef GATHER
 vec4 s=texelFetch(surface,p,0);vec2 e=(s.xy*255.-128.)/127.;e*=abs(e);
 vec3 N=normalize(vec3(e.x,1.,e.y)),V=normalize(f_at(q,1.))*mat3(f_view),R=reflect(V,N),rx=dFdx(R),ry=dFdy(R);float foot=min(.3,sqrt(max(dot(rx,rx),dot(ry,ry))));
 if(s.a>0.){
  vec2 px=1./vec2(textureSize(traced,0));float spin=f_dither(gl_FragCoord.xy,turn)*6.2831853,wide=.6+4.*smoothstep(.0,.35,s.z);
  vec4 sum=vec4(0.);float n=0.;
  for(int i=0;i<GATHER;i++){
   float k=float(i),r=sqrt((k+.35)/float(GATHER))*wide,a=spin+k*2.3999632;
   vec4 t=textureLod(traced,q+vec2(cos(a),sin(a))*r*px,0.);if(t.a<0.)continue;sum+=t;n+=1.;}
  if(n>0.&&sum.a>0.){wet=.03;
   // A lone ray that struck something is a speck and not a reflection. Where most rays struck, the few that lost
   // their way behind a pole are left out: the sky they would let in is many times brighter than a wall.
   sum/=n;sum*=smoothstep(.15,.7,sum.a)/sum.a;
   c.rgb=max(vec3(0.),c.rgb+dark*s.a*s.a*(sum.rgb-sum.a*max(vec3(0.),frameSky(N,R,s.z,foot))));}
 }
#endif
 gl_FragColor=vec4(c.rgb,wet);}`;

const LUMA = `float f_luma(vec3 c){return dot(c,vec3(.25,.5,.25));}
vec3 f_press(vec3 c){return c/(1.+f_luma(c));}vec3 f_release(vec3 c){return c/max(1e-3,1.-f_luma(c));}`;
// The running picture: the last one moved to where things are now, held within what the new one shows round each pixel.
export const SETTLE = `varying vec2 q;${VIEW}${TRAVEL}${LUMA}
uniform highp sampler2D fresh_,held;uniform float share,still,quick;uniform vec2 shift;
// The alpha of the running picture: frames since this pixel began, smoke or flame over it as the fraction, and below nought
// where something moves.
float note(float age,float cover,bool mover){return (min(age,31.)+.9*clamp(cover,0.,1.))*(mover?-1.:1.);}
vec3 split(vec3 c){return vec3(dot(c,vec3(.25,.5,.25)),c.r*.5-c.b*.5,-.25*c.r+.5*c.g-.25*c.b);}
vec3 whole(vec3 c){float t=c.x-c.z;return vec3(t+c.y,c.x+c.z,t-c.y);}
vec4 before(vec2 uv){
 vec2 p=uv*f_size,c=floor(p-.5)+.5,f=p-c,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),m=w1+w2;
 vec2 a=(c-1.)/f_size,b=(c+w2/m)/f_size,d=(c+2.)/f_size;
 vec4 s=textureLod(held,b,0.)*m.x*m.y+textureLod(held,vec2(b.x,a.y),0.)*m.x*w0.y+textureLod(held,vec2(a.x,b.y),0.)*w0.x*m.y+textureLod(held,vec2(d.x,b.y),0.)*w3.x*m.y+textureLod(held,vec2(b.x,d.y),0.)*m.x*w3.y;
 return s/(m.x*m.y+m.x*w0.y+w0.x*m.y+w3.x*m.y+m.x*w3.y);}
void main(){
 ivec2 p=ivec2(gl_FragCoord.xy),top=ivec2(f_size)-1,best=p;float near_=1e9;vec4 c=texelFetch(fresh_,p,0);vec3 m=vec3(0.),mm=vec3(0.),lo=vec3(1e9),hi=vec3(-1e9),here=vec3(0.);float n=0.,cover=0.,most=0.;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
  ivec2 o=clamp(p+ivec2(x,y),ivec2(0),top);vec4 raw=texelFetch(fresh_,o,0);if(!(raw.r+raw.g+raw.b<13000.))raw=vec4(0.);vec3 s=split(f_press(raw.rgb));m+=s;
  // The new picture as it would be with the camera unshifted, so that the shift itself does not show.
  vec2 d=vec2(x,y)+shift;float w=exp(-2.6*dot(d,d));here+=s*w;cover+=clamp(raw.a,0.,1.)*w;most=max(most,raw.a);n+=w;mm+=s*s;lo=min(lo,s);hi=max(hi,s);
  float z=texelFetch(f_depth,o,0).r;if(z<near_){near_=z;best=o;}}
 // An edge goes with the nearer of its two sides. Along one surface a neighbour's own speed would shift the picture a
 // little every frame, so there each pixel keeps its own.
 cover/=n;float mine=texelFetch(f_depth,p,0).r;if(near_>mine*.9){near_=mine;best=p;}
 vec4 motion=texelFetch(f_motion,best,0);bool mover=motion.w>.5;vec2 v=f_travel(best,near_,motion),uv=q-v;
 if(share>=1.||any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))){gl_FragColor=vec4(c.rgb,note(1.,cover,mover));return;}
 // What a mover has just left has no history of its own, only the mover's, so it begins again.
 float had=texelFetch(held,ivec2(uv*f_size),0).a,age=had<0.&&!mover?0.:floor(abs(had));
 // The same where smoke, a round or a raindrop was over it and has gone: its light is still in the history, and beside
 // lamps or a broken horizon the clipping alone would let it stay. Not where some is still beside it: the edge of a flame
 // that flies with the camera would lose its smoothing.
 age*=1.-clamp((fract(abs(had))/.9-most-.12)*5.,0.,1.);
 float speed=length(v*f_size);m/=9.;vec3 e=sqrt(max(vec3(0.),mm/9.-m*m))*mix(1.5,1.,min(1.,speed*.5));lo=max(lo,m-e);hi=min(hi,m+e);
 vec3 past=before(uv).rgb;if(!(past.r+past.g+past.b<13000.))past=c.rgb;
 vec3 h=split(f_press(max(past,vec3(0.)))),mid=.5*(lo+hi),half_=.5*(hi-lo)+1e-5,o=h-mid,r=abs(o/half_);
 // While the camera and everything in view stand still, a wire thinner than a pixel is missed by most frames, so the
 // history may keep most of it. Not on a reflection or behind smoke, which change with nothing moving there.
 // Nor on what moves inside its own shader, such as water, which says so in the motion picture.
 float self=texelFetch(f_motion,p,0).z,rest=still*(1.-smoothstep(.02,.15,speed));if(self>.1&&self<.4)rest=0.;
 // Nor beside smoke or a passing round, nor where one was a frame ago: that much of the history is its colour.
 if(rest>0.){float over=c.a;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ivec2 o=clamp(p+ivec2(x,y),ivec2(0),top);over=max(over,max(texelFetch(fresh_,o,0).a,fract(abs(texelFetch(held,o,0).a))));}
  rest*=1.-clamp(over*40.,0.,1.);}
 h=mix(mid+o/max(1.,max(r.x,max(r.y,r.z))),h,.75*rest);
 // Things with no depth of their own, such as smoke and flame, cannot be followed, so they lean on the new frame.
 float k=max(share,.35*clamp(c.a,0.,1.)*min(1.,speed*.25));
 // Each move of the history softens it a little, so the faster it goes the less of it is kept.
 k=max(k,mix(share,quick,smoothstep(.5,14.,speed)));
 k=max(k,1./(age+1.));
 gl_FragColor=vec4(f_release(max(vec3(0.),whole(mix(h,here/n,k)))),note(age+1.,cover,mover));}`;

// Speeds for the blur in pixels of smear each side, at a quarter size: the fastest of sixteen, near enough.
export const SPEED = `varying vec2 q;${VIEW}${TRAVEL}uniform float open_,most,near_;
void main(){ivec2 a=ivec2(gl_FragCoord.xy)*4,top=ivec2(f_size)-1;vec2 v=vec2(0.);float n=-1.;
 for(int i=0;i<4;i++){ivec2 o=min(a+ivec2((i&1)*2+(i>>1),(i>>1)*2+1-(i&1)),top);vec4 m=texelFetch(f_motion,o,0);if(m.z>.5)continue;
  float z=texelFetch(f_depth,o,0).r;vec2 s=f_travel(o,z,m)*f_size*open_*.5;
  // Ground a few metres from the eye would turn to one smear: its grain is what shows the speed.
  s*=min(1.,most*mix(near_,1.,smoothstep(4.,14.,z))/max(1e-4,length(s)));float l=dot(s,s);if(l>n){n=l;v=s;}}
 gl_FragColor=vec4(v*min(1.,most/max(1e-4,length(v))),0.,1.);}`;
export const FASTEST = `varying vec2 q;uniform highp sampler2D from;uniform int block;
void main(){ivec2 a=ivec2(gl_FragCoord.xy)*block,top=textureSize(from,0)-1;vec2 v=vec2(0.);
 for(int y=0;y<block;y++)for(int x=0;x<block;x++){vec2 s=texelFetch(from,min(a+ivec2(x,y),top),0).rg;if(dot(s,s)>dot(v,v))v=s;}
 gl_FragColor=vec4(v,0.,1.);}`;
export const AROUND = `varying vec2 q;uniform highp sampler2D from;
void main(){ivec2 a=ivec2(gl_FragCoord.xy),top=textureSize(from,0)-1;vec2 v=vec2(0.);
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 s=texelFetch(from,clamp(a+ivec2(x,y),ivec2(0),top),0).rg;if(dot(s,s)>dot(v,v))v=s;}
 gl_FragColor=vec4(v,0.,1.);}`;
// The player's aircraft neither smears nor lends its colour to what is behind it.
export const SMEAR = `varying vec2 q;${VIEW}
uniform highp sampler2D from,speed,around,f_motion;uniform float turn,tile;

#ifdef AGED
float bare(float a){return 1.-min(1.,fract(abs(a))/.9);}
#else
float bare(float a){return 1.-clamp(a,0.,1.);}
#endif

void main(){
 ivec2 p=ivec2(gl_FragCoord.xy);vec4 c=texelFetch(from,p,0);vec2 v=texelFetch(around,ivec2(gl_FragCoord.xy/tile),0).rg;float l=length(v);
 gl_FragColor=c;if(l<.5||texelFetch(f_motion,p,0).z>.5)return;
 float zc=texelFetch(f_depth,p,0).r,lc=length(textureLod(speed,q,0.).rg)*bare(c.a),j=f_dither(gl_FragCoord.xy,turn)-.5;
 // A short smear needs fewer looks: they still stand no further apart than a pixel and a half.
 int taps=l<4.5?TAPS/2:TAPS;float w0=1./max(1.,min(l,lc+1.))*float(taps)*.5;vec3 sum=c.rgb*w0;float n=w0;
 for(int i=0;i<taps;i++){
  float t=(float(i)+.5+j)/float(taps)*2.-1.;vec2 uv=q+v*t/f_size;if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))continue;
  ivec2 o=ivec2(uv*f_size);if(texelFetch(f_motion,o,0).z>.5)continue;
  float z=texelFetch(f_depth,o,0).r,far_=abs(t)*l;vec4 s=textureLod(from,uv,0.);float ls=length(textureLod(speed,uv,0.).rg)*bare(texelFetch(from,o,0).a);
  float soft=.1+.02*min(z,zc),front=clamp(1.+(zc-z)/soft,0.,1.),back=clamp(1.+(z-zc)/soft,0.,1.);
  float w=front*clamp(1.+(ls-far_)/max(1.,ls),0.,1.)*step(.5,ls)+back*clamp(1.+(lc-far_)/max(1.,lc),0.,1.)*step(.5,lc);
  // The ends of a streak fade out, so that a lamp does not end in a row of dots.
  w*=1.-.8*smoothstep(.55,1.,abs(t));sum+=s.rgb*w;n+=w;}
 gl_FragColor=vec4(sum/n,c.a);}`;
// The settled picture where lamps can be laid over it: alpha is again how much smoke or cloud hangs over each pixel.
export const COPY = 'uniform highp sampler2D from;void main(){vec4 c=texelFetch(from,ivec2(gl_FragCoord.xy),0);gl_FragColor=vec4(c.rgb,min(1.,fract(abs(c.a))/.9));}';

// Halving with thirteen soft samples. The first also keeps only what is brighter than the paper, and less of what is green,
// blue or pure red, since a row of such lamps would run together into one line. A lamp that is nearly white is drawn past white
// and looks it, so what it spreads is brought most of the way to white too, or it would stand in a ring of another colour.
export const HALVE = `varying vec2 q;uniform highp sampler2D from;uniform vec2 px;
#ifdef FIRST
uniform vec2 bright;
vec4 g(vec2 o){vec4 c=textureLod(from,q+o*px,0.);if(!(c.r+c.g+c.b<13000.))c=vec4(0.);float m=max(c.r,max(c.g,c.b)),s=clamp(m-bright.x+bright.y,0.,2.*bright.y);
 s=max(s*s/(4.*bright.y+1e-4),m-bright.x);vec3 t=c.rgb/max(m,1e-4);float pale=smoothstep(.12,.40,min(t.r,min(t.g,t.b)));t=mix(t,pow(t,vec3(.45)),pale);
 return vec4(t*s*min(1.,40./max(m,1e-4))*(1.-.65*clamp(max(t.g,t.b)-t.r,0.,1.))*(1.-.35*(1.-smoothstep(.10,.20,max(t.g,t.b)))),0.);}
#else
vec4 g(vec2 o){return textureLod(from,q+o*px,0.);}
#endif
void main(){
 vec4 a=g(vec2(-1.,-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.))+g(vec2(1.,1.)),b=g(vec2(-2.,0.))+g(vec2(2.,0.))+g(vec2(0.,-2.))+g(vec2(0.,2.)),d=g(vec2(-2.,-2.))+g(vec2(2.,-2.))+g(vec2(-2.,2.))+g(vec2(2.,2.));
 gl_FragColor=a*.125+b*.0625+d*.03125+g(vec2(0.))*.125;}`;
export const GROW = `varying vec2 q;uniform highp sampler2D from;uniform vec2 px;uniform float spread;
vec3 g(float x,float y){return textureLod(from,q+vec2(x,y)*px,0.).rgb;}
void main(){gl_FragColor=vec4((g(0.,0.)*4.+(g(-1.,0.)+g(1.,0.)+g(0.,-1.)+g(0.,1.))*2.+g(-1.,-1.)+g(1.,-1.)+g(-1.,1.)+g(1.,1.))*(spread/16.),0.);}`;

export const FINISH = `varying vec2 q;uniform highp sampler2D from;uniform vec2 f_size;uniform vec2 edge;uniform float clock;
#ifdef BLOOM
uniform highp sampler2D glow;uniform float strength;
#ifdef PLAYER
uniform highp sampler2D f_motion;
#endif
#endif
${TONE}
float f_hash(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
void main(){
 vec3 c=textureLod(from,q,0.).rgb;
#ifdef BLOOM
 vec3 spill=textureLod(glow,q,0.).rgb*strength;
#ifdef PLAYER
 // Hardly any of it on the player's own aircraft, or the fire behind it would seem to shine through its metal.
 {ivec2 p=ivec2(gl_FragCoord.xy),top=ivec2(f_size)-1;float own=0.;for(int i=0;i<4;i++)own+=step(.5,texelFetch(f_motion,min(p+ivec2(i&1,i>>1),top),0).z);spill*=1.-.92*own*.25;}
#endif
 c+=spill;
#endif
 c*=1.-edge.x*smoothstep(.30,1.,length((q-.5)*vec2(1.12,.95)));
 c=f_grade(c);c+=(f_hash(gl_FragCoord.xy+fract(clock)*61.)-.5)*edge.y;
 gl_FragColor=vec4(c,1.);}`;

export const MOVER = {
  vertexShader: `uniform mat4 frameWas,frameNow,frameWasView;varying vec4 a,b;
void main(){vec4 p=vec4(position,1.);
#ifdef USE_INSTANCING
 p=instanceMatrix*p;
#endif
 vec4 v=modelViewMatrix*p;gl_Position=projectionMatrix*v;a=frameNow*v;b=frameWas*(frameWasView*p);}`,
  fragmentShader: `varying vec4 a,b;uniform float framePlayer;${MOTION}void main(){gl_FragColor=vec4(b.w>.01?frameMotion(a,b):vec2(0.),framePlayer,1.);}`,
};
// What moves inside its own shader, drawn with that shader's own vertices: it only leaves word that it does.
export const STIR = 'void main(){gl_FragColor=vec4(0.,0.,.25,0.);}';
