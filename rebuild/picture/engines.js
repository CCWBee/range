// The engines: how hot the pipes are, the flames behind them, and the light they throw on the aircraft and into cloud.
// A flame only adds light, and only where the eye has nothing solid in front of it. Nothing here shines through metal: the
// corners of the skin carry how much of each flame they can see, worked out beforehand by tools/picture_firelight.py.
import * as THREE from '../../vendor/three.module.js';
import { GLOWING, material } from './glsl.js';
import { COVER, inCloud } from './clouds.js';
import { MOUNTS } from './mounts.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, mix = THREE.MathUtils.lerp;
const ease = (from, to, dt, time) => (dt > 0 ? from + (to - from) * (1 - Math.exp(-dt / time)) : to);

// Where the mouths are and which way they look, in the world; how strongly the flames shine; and how hot the flame holder
// (x) and the pipe behind it (y) are, from nought to one.
export const fire = { pipes: { value: [V3(0, 1e5, 0), V3(0, 1e5, 0)] }, aftward: { value: V3(0, 0, 1) }, shines: { value: 0 }, heat: { value: new THREE.Vector2() } };

// The light of both flames on a surface at p that faces n. The points and their shares are those of picture_firelight.py.
export const FIRELIGHT = `
uniform vec3 pipes[2],aftward;uniform float shines;uniform vec2 heat;
vec3 firelight(vec3 p,vec3 n){
 float l=0.;for(int i=0;i<2;i++)for(int j=0;j<3;j++){
  vec3 q=pipes[i]+aftward*(j==0?.35:j==1?1.1:2.3)-p;float r2=dot(q,q),near_=max(0.,1.-r2/12.);
  l+=(j==0?.50:j==1?.32:.18)*max(0.,dot(n,q)*inversesqrt(r2)-.06)/(r2+.25)*near_*near_;}
 l*=shines*3.;return vec3(1.,.40,.16)*l/(1.+.8*l);}
// The inside of a pipe. Its picture holds how hot each place runs beside the rest: the flame at the far end, the holder's vanes
// dark against it, the liner, and next to nothing at the lip. What glows goes from black through deep red and orange to near white.
// own is the place in the part's own axes, round which the fifteen petals stand; the joints between them are dark.
vec3 inside(vec3 p,vec3 own,vec3 picture){
 float far_=pipes[0].y>9e4?0.:-max(dot(p-pipes[0],aftward),dot(p-pipes[1],aftward)),deep=smoothstep(.1,1.35,far_);
 float t=picture.r*mix(.72,1.06,deep)*mix(heat.y,heat.x,smoothstep(.9,1.4,far_));
 t*=1.-.30*smoothstep(.55,.97,sin(15.*atan(own.y,own.x)))*(1.-smoothstep(.45,.62,far_));t*=mix(.55,1.,smoothstep(-.02,.22,far_));
 return vec3(3.0,1.62,.84)*pow(t,3.9)*vec3(1.,pow(t,1.0),pow(t,2.2))+vec3(.34,.030,.005)*smoothstep(.10,.75,t);}
`;

// ---- the flame -------------------------------------------------------------------------------------
// Drawn in metres from the middle of the mouth, z towards the tail. Along each ray the light is added up in closed form and not
// sampled, so nothing bands or crawls: the clear gas and the sheath round it piece by piece, with the tearing of each piece read
// from the cloud's own cube of noise, and the bright diamonds one by one.
const PLUME = `
precision highp sampler3D;${COVER}
varying vec3 lp,wp;uniform vec3 eye,ahead;uniform float power,long_,step_,mouth;uniform highp sampler2D solid;uniform sampler3D volume;
const float FROM=-1.25;
float area(float x){x=clamp(x,-3.,3.);return tanh(x*(1.12838+.10277*x*x));}
void main(){
 vec3 d=normalize(lp-eye);
 // The stretch of the ray inside the tube the flame lies in, up to the first solid thing.
 float A=dot(d.xy,d.xy)+1e-5,B=dot(eye.xy,d.xy),C=dot(eye.xy,eye.xy),D=B*B-A*(C-.5476);if(D<=0.)discard;
 float q=sqrt(D),s=abs(d.z)<1e-5?1e-5:d.z,za=(FROM-eye.z)/s,zb=(long_-eye.z)/s;
 float stop=texelFetch(solid,ivec2(gl_FragCoord.xy),0).r/max(1e-3,dot(normalize(wp-cameraPosition),ahead));
 float t0=max(max(0.,(-B-q)/A),min(za,zb)),t1=min(min((-B+q)/A,stop),max(za,zb));if(t1<=t0)discard;
 float root=sqrt(A),off=C-B*B/A,mid=B/A;vec3 sum=vec3(0.);
 // Seen well along the flame a ray runs through several steps of it at once, and the light of them all would make one smooth bar.
 // There the gas is held to what it gives from the side and dims between one diamond and the next, by where the ray passes the middle.
 float slant=smoothstep(.12,.8,A),cross_=eye.z-d.z*mid,beat=(cross_-mouth*.95)/step_,gap=.5-.5*cos(6.28318*beat);
 float thin=mix(min(1.,root*2.4)*(1.-.58*gap*smoothstep(-.1,.35,beat)),1.,slant),sleeve=mix(1.08,1.27,slant);
 float run=(t1-t0)/float(PIECES);
 for(int i=0;i<PIECES;i++){
  float a=t0+run*float(i),b=a+run;vec3 p=eye+d*(.5*(a+b));float z=p.z,k=max(z,0.)/long_;
  // The gas goes aft fast; the noise is stretched along it and drawn finer near the mouth.
  vec3 w=vec3(p.xy*.55,z*.16-time*2.3);float n=textureLod(volume,w,1.).r,torn=textureLod(volume,w*1.35+.37,1.5).g;
  float wide=mouth*(z<0.?.80:.86+.30*smoothstep(0.,.35,k)-.25*smoothstep(.45,1.,k))*(1.+(n-.5)*mix(.12,.8,sat(k*2.))),rim=wide*sleeve*(1.+(torn-.5)*.5);
  float core=exp(-off/(wide*wide*.42))*wide*.648*(area((b+mid)*root/(wide*.648))-area((a+mid)*root/(wide*.648)));
  float hull_=exp(-off/(rim*rim))*rim*(area((b+mid)*root/rim)-area((a+mid)*root/rim))-exp(-off/(wide*wide))*wide*(area((b+mid)*root/wide)-area((a+mid)*root/wide))*.92;
  float fade=pow(max(0.,1.-max(z,0.)/long_),.95),begin=smoothstep(FROM,-.7,z)*mix(.12,1.,smoothstep(-.35,.12,z));
  float young=exp(-max(z,0.)/(mouth*1.5));
  sum+=thin*(core/root)*.886*begin*fade*(.65+.7*n)*(vec3(.92,.49,.18)*young+vec3(.64,.205,.137)*(1.-young)*mix(1.,.55,k));
  sum+=thin*mix(.7,1.,slant)*max(0.,hull_/root)*.886*fade*smoothstep(-.05,.5,z)*(1.-.5*k)*vec3(.33,.070,.026)*smoothstep(.30,.72,torn*.6+n*.5);
 }
 // The diamonds: two cones base to base, brightest in the middle, each smaller, dimmer and redder than the one before.
 for(int i=0;i<9;i++){
  float k=float(i),at=mouth*.95+step_*k*(1.-.012*k),left=sat((long_*.93-at)/step_);if(left<=0.)break;
  float shake=sin(time*(31.+k*3.7)+k*2.1),r=mouth*(1.10-.045*k)*mix(.74,1.,slant),h=step_*(.56-.016*k)*mix(.66,1.,slant);
  vec3 c=vec3(vec2(shake,sin(time*(27.+k*5.1)+k))*.006*k,at+.012*k*shake),size=vec3(r,r,h),u=(eye-c)/size,v=d/size;
  float vv=dot(v,v),t=-dot(u,v)/vv;if(t<=0.&&dot(u,u)>=1.)continue;vec3 p=u+v*t;
  // Seen well along the flame its outline is round, not pointed. A ray going away from one the eye is outside has none of it. One the
  // eye is inside is left to the share of it the ray passes through: dropping it at a stroke would cut the picture in two.
  float e=sat(1.-mix(length(p),pow(pow(abs(p.z),1.2)+pow(length(p.xy)+1e-5,1.2),.8333),smoothstep(.15,.85,A)));if(e<=0.)continue;
  float shown=sat(.5+(t1-t)*sqrt(vv)*.5)*sat(.5+(t-t0)*sqrt(vv)*.5),old=k/8.;
  // How long the ray is in it, held so that one seen end on is not a lamp.
  float through=min(1./sqrt(vv),r*2.2)/r;
  sum+=mix(1.55*e*e*sqrt(e),.60*e*e*(3.-2.*e)+.16*e*e*e,slant)*through*shown*left*pow(.82,k)*(1.+.10*shake)*mix(vec3(.80,.46,.22),vec3(.62,.185,.115),smoothstep(0.,.45,old));
 }
 // Looked along, the flame is long: it is held short of a flat white, so that the holder and the liner still read through it.
 sum*=mix(.22,1.,smoothstep(0.,.07,A));
 float top=max(sum.r,sum.g);sum/=1.+.45*top;top/=1.+.45*top;
 // Where the pipe is hidden, from the side and from ahead, it stays under what the eye spreads, or its glare would lie on the
 // outside of the petals.
 sum*=mix(1.,(min(top,HELD)+HELD*.52*(1.-exp(-max(0.,top-HELD)/(HELD*.52))))/max(1e-4,top),max(smoothstep(.25,.7,A),smoothstep(-.15,.15,d.z)));
 sum*=power*unclouded(distance(wp,cameraPosition));
 // Very little of the pixel is its own: lamps and the horizon come through it.
 gl_FragColor=vec4(sum,min(.45,.6*max(sum.r,sum.g)));
}`;

// Light the flames throw into the cloud they fly through: thin even mist round a few bright points, added up in closed form.
const HAZE = `${COVER}
varying vec3 wp;uniform vec3 ahead,points[4];uniform float mist;uniform highp sampler2D solid;
void main(){
 vec3 d=normalize(wp-cameraPosition);float stop=min(distance(wp,cameraPosition),texelFetch(solid,ivec2(gl_FragCoord.xy),0).r/max(1e-3,dot(d,ahead))),l=0.;
 for(int i=0;i<4;i++){vec3 q=points[i]-cameraPosition;float t=dot(q,d),off=sqrt(max(0.,dot(q,q)-t*t)+.30);l+=(i<2?1.:.6)*(atan((stop-t)/off)+atan(t/off))/off*exp(-off*.28)*(1.-smoothstep(5.,11.,off));}
 vec3 c=vec3(1.,.34,.13)*l*mist;c/=1.+.6*c.r;gl_FragColor=glowing(c);
}`;

// Both lights are drawn on the far walls of a shell round them, and an eye may stand inside one or a step from its wall. A wall
// cut off by the near plane would leave its light out along a straight edge; nothing here tests depth, so no wall is cut off.
const UNCLIPPED = 'gl_Position.z=0.;';

export class Engines {
  // `air` is drawn after the cloud. A phone adds the gas up in fewer pieces.
  constructor(air, { volume = null, phone = false } = {}) {
    this.group = new THREE.Group(); air.add(this.group); this.heat = { holder: 0, liner: 0 }; this.length = 0;
    this.behind_ = { solid: { value: null }, ahead: { value: V3(0, 0, -1) } };
    const tube = new THREE.CylinderGeometry(.76, .76, 1, 14, 1, false); tube.rotateX(Math.PI / 2); tube.translate(0, 0, .5);
    this.plumes = MOUNTS.pipes.map((at) => {
      const u = { ...inCloud, ...this.behind_, volume: { value: volume }, eye: { value: V3() }, power: { value: 0 }, long_: { value: 1 }, step_: { value: 1 }, mouth: { value: .37 } };
      const m = new THREE.Mesh(tube, material({
        transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, ...GLOWING, defines: { PIECES: phone ? 3 : 8, HELD: phone ? '.20' : '.40' }, uniforms: u, fragmentShader: PLUME,
        vertexShader: 'uniform float long_;varying vec3 lp,wp;void main(){lp=vec3(position.xy,mix(-1.25,long_,position.z));wp=(modelMatrix*vec4(lp,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(lp,1.);' + UNCLIPPED + '}',
      }));
      m.position.set(...at); m.renderOrder = 22; m.frustumCulled = false; m.visible = false; this.group.add(m);
      m.onBeforeRender = (r, s, camera) => { m.worldToLocal(u.eye.value.setFromMatrixPosition(camera.matrixWorld)); m.material.uniformsNeedUpdate = true; };
      return m;
    });
    this.points = [V3(), V3(), V3(), V3()];
    this.haze = new THREE.Mesh(new THREE.IcosahedronGeometry(13, 2), material({
      transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, ...GLOWING, uniforms: { ...inCloud, ...this.behind_, points: { value: this.points }, mist: { value: 0 } }, fragmentShader: HAZE,
      vertexShader: 'varying vec3 wp;void main(){vec4 w=modelMatrix*vec4(position,1.);wp=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;' + UNCLIPPED + '}',
    }));
    this.haze.position.set(0, -.06, 8); this.haze.renderOrder = 21; this.haze.frustumCulled = false; this.haze.visible = false; this.group.add(this.haze);
  }

  // `whole`: the aircraft is drawn. `mist`: how thick the cloud is round the tail. With no time gone by it is as it would be once settled.
  update(flight, dt, { whole = true, mist = 0 } = {}) {
    this.group.position.copy(flight.position); this.group.quaternion.copy(flight.attitude); this.group.visible = whole;
    const lit = flight.crashed ? 0 : flight.reheat, dry = flight.crashed ? 0 : clamp(flight.spool - .45, 0, .55) / .55, h = this.heat, holder = Math.max(clamp(lit * 1.6, 0, 1), .46 * dry), liner = Math.max(mix(.62, 1, lit) * clamp(lit * 4, 0, 1), .40 * dry);
    // The holder takes light at once and the liner after it; both are slower to cool.
    h.holder = ease(h.holder, holder, dt, holder > h.holder ? .07 : .5); h.liner = ease(h.liner, liner, dt, liner > h.liner ? .45 : 1.6);
    fire.heat.value.set(h.holder, h.liner); fire.shines.value = lit; fire.aftward.value.set(0, 0, 1).applyQuaternion(flight.attitude);
    MOUNTS.pipes.forEach((at, i) => fire.pipes.value[i].set(...at).applyQuaternion(flight.attitude).add(flight.position));
    // The steps between the diamonds lengthen with speed and thrust; the flame holds fewer of them at less.
    const speed = flight.velocity.length(), step = (.80 + .16 * clamp(speed / 250, 0, 1)) * mix(.80, 1, lit), long = Math.max(.05, step * 9.4 * mix(.28, 1, lit) * clamp(lit * 5, 0, 1)), wide = mix(.27, .37, flight.surfaces.nozzle);
    for (const m of this.plumes) { const u = m.material.uniforms; m.visible = lit > .02; u.power.value = Math.min(1, lit * 2.2) * mix(.75, 1, lit); u.long_.value = long; u.step_.value = step; u.mouth.value = wide; }
    this.haze.visible = lit > .02 && mist > .0005; this.haze.material.uniforms.mist.value = Math.min(mist * 2.5, .045) * lit;
    if (this.haze.visible) this.points.forEach((p, i) => p.copy(fire.pipes.value[i & 1]).addScaledVector(fire.aftward.value, i < 2 ? .7 : 2.8));
  }

  // The distance of everything solid from the eye, and the way the eye looks.
  behind(depth, camera) { this.behind_.solid.value = depth; camera.getWorldDirection(this.behind_.ahead.value); }
}
