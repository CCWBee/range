// The sea and the sky behind everything. The water is a sum of waves in unrelated directions, so it never
// repeats; a wave too short for the pixel it falls in is taken out and given back as roughness.
import * as THREE from '../../vendor/three.module.js';
import { material, seeded, SEA, SHORE } from './glsl.js';

// The middle and half size of the box each open bay lies in (tools/bays.json), and how far a place belongs to one.
export const OPEN_BAYS = [[-945, 1475, 2675, 1025], [2850, -835, 850, 665], [2750, -4050, 1550, 1850]];
const OPEN_BAY = `float openBay(vec2 p){float d=1e9;${OPEN_BAYS.map(([x, z, a, b]) => `d=min(d,length(max(abs(p-vec2(${x}.,${z}.))-vec2(${a}.,${b}.),0.)));`).join('')}return 1.-smoothstep(0.,200.,d);}
`;

export function buildSky(scene, volume = null) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, 3, -1, 1, -1, 3, 1]), 3));
  const m = material({
    depthWrite: false, uniforms: { corner: { value: new THREE.Matrix4() }, volume: { value: volume } },
    vertexShader: 'varying vec3 ray;uniform mat4 corner;void main(){vec4 p=corner*vec4(position.xy,1.,1.);ray=p.xyz/p.w-cameraPosition;gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader: `precision highp sampler3D;varying vec3 ray;uniform sampler3D volume;
 // How far the deck hangs down at a place on it, in lumps and tatters from the same baked cloud the banks are torn with.
 float lumps(vec2 p,float l){return .9*(textureLod(volume,vec3(p*.85,.17),max(0.,l-.2)).r-.5)+.40*(textureLod(volume,vec3(p.yx*2.4,.61),max(0.,l+1.3)).r-.5);}
 // How light its underside is there, about nothing: the panorama's broad shelves carried on overhead, each dark along its
 // foot and paler up to the edge of the next. An edge is crisp and torn for part of its way and melts for the rest, a
 // shelf fades out along its length, and the wisps come up as the eye nears.
 float under(vec2 p,float l,float close){
  float h=lumps(p,l),torn=smoothstep(-.30,.35,noise(p*.8+vec2(19.,71.))),fine=textureLod(volume,vec3(p*3.1,.40),max(0.,l+1.6)).r-.5;
  float q=dot(p,vec2(.86,1.12))+.75*noise(p*.8+vec2(37.,91.))+.13*noise(p*2.3+vec2(83.,12.))+.15*h+fine*(.03+.15*torn)*(1.+close);
  float f=fract(q),w=mix(.50,.15,torn),there=mix(.35,1.,smoothstep(-.30,.30,noise(p*.7+vec2(5.,33.))));
  // Heads packed side by side, dark in the thick and pale in the creases between them.
  vec2 b=p*1.15+.35*vec2(noise(p*1.9+4.),noise(p*1.9+44.));float heap=sqrt(pow(noise(b),2.)+.012)+.45*sqrt(pow(noise(b*2.3+17.),2.)+.012);
  return .75*(.36-heap)*smoothstep(-.35,.35,noise(p*.5+90.))+there*.38*(smoothstep(0.,.8,f)-smoothstep(1.-w,1.,f)-.35)+.10*noise(p*.7+vec2(61.,8.))+.05*fine+.62*clamp(h-lumps(p+vec2(.035,-.025),l),-.26,.26);}
 void main(){vec3 d=normalize(ray);
 vec3 c=skyAt(d,0.);
 // Overhead the panorama is plain, and the forms are laid in the plane the deck hangs in, so that they keep their shape right
 // up to the zenith and slide past as the eye moves.
 float up_=smoothstep(.50,.80,d.y);
 if(up_>0.){
  float high=max(260.,1250.-cameraPosition.y)/1250.,l=log2(max(pixel/(d.y*d.y)*2.*high*128.,1e-4));
  vec2 p=d.xz/d.y*high+cameraPosition.xz/1250.;p+=.12*vec2(noise(p*.9+vec2(53.,7.)),noise(p*.9+vec2(11.,64.)));
  c*=1.+up_*under(p,l,1.-high);
 }
 c=mix(c,airColour(d),(1.-smoothstep(-.002,.012,d.y)));
 // A level or so of grain, or the plain parts show the steps the panorama is stored in.
 c*=1.+.022*(hash(gl_FragCoord.xy)-.5);
 gl_FragColor=vec4(c,1.);}`,
  });
  const mesh = new THREE.Mesh(geometry, m); mesh.frustumCulled = false; mesh.renderOrder = 9;
  mesh.onBeforeRender = (r, s, camera) => { m.uniforms.corner.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); m.uniformsNeedUpdate = true; };
  scene.add(mesh); return mesh;
}

export function buildSea(scene, far, near, { waves = 24 } = {}) {
  const rings = 26, segments = 72, p = [0, 0, 0], index = [];
  for (let r = 1; r <= rings; r++) {
    const d = 40 * Math.pow(90000 / 40, (r - 1) / (rings - 1));
    for (let s = 0; s < segments; s++) { const a = s / segments * Math.PI * 2; p.push(Math.cos(a) * d, 0, Math.sin(a) * d); }
  }
  const at = (r, s) => r ? 1 + (r - 1) * segments + (s % segments) : 0;
  for (let s = 0; s < segments; s++) index.push(0, at(1, s + 1), at(1, s));
  for (let r = 1; r < rings; r++) for (let s = 0; s < segments; s++) index.push(at(r, s), at(r, s + 1), at(r + 1, s), at(r, s + 1), at(r + 1, s + 1), at(r + 1, s));
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); geometry.setIndex(index);
  // Each wave: direction times wave number, steepness, speed, phase. Long swell from the open west (+z), chop
  // spread more and more widely about it.
  const random = seeded(77), sum = []; let last = -1;
  for (let i = 0; i < waves; i++) {
    const t = i / (waves - 1), length = 120 * Math.pow(.5 / 120, t) * (.92 + .16 * random()), k = 2 * Math.PI / length;
    const angle = -Math.PI / 2 + .22 + (random() + random() - 1) * (.7 + 1.9 * t);
    const steep = i < 4 ? .015 : .024 + .066 * Math.sin(Math.PI * Math.min(1, t * .86)) ** 1.5;
    const band = length > 34 ? 0 : length > 10 ? 1 : length > 2.8 ? 2 : 3;
    if (band !== last) sum.push(`q=p+b${band}*${['7.', '9.', '2.8', '.75'][band]};group=1.+${[.45, .7, .75, .7][band]}*b${band}.x+.3*b0.y;`); last = band;
    sum.push(`wave(vec2(${(Math.cos(angle) * k).toFixed(5)},${(Math.sin(angle) * k).toFixed(5)}),${steep.toFixed(4)}*${t > .35 ? 'gust' : '1.'},${Math.sqrt(9.81 * k).toFixed(3)},${(random() * 6.28).toFixed(2)});`);
  }
  const m = material({
    uniforms: { shoreFar: { value: far }, shoreNear: { value: near }, centre: { value: new THREE.Vector2() } },
    vertexShader: `varying vec3 wp;uniform vec2 centre;void main(){wp=vec3(position.x+centre.x,${SEA.toFixed(1)},position.z+centre.y);gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader: `varying vec3 wp;
${SHORE}${OPEN_BAY}// Foam lies in a net of torn threads, not in blots.
float foamNet(vec2 p,int n){float s=0.,a=.5;p+=vec2(noise(p*.6+5.),noise(p*.6+25.))*.7;for(int i=0;i<n;i++){float k=noise(p);s+=a*(1.-3.2*abs(k));p=TURN*p+7.3;a*=.55;}return s*.9;}
vec2 slope=vec2(0.),q,vh;float lost=0.,crest=0.,along,across,group;
void wave(vec2 k,float A,float om,float ph){
 float l=length(k),f=abs(dot(k,vh))*along*.62,s=abs(k.x*vh.y-k.y*vh.x)*max(across,along*.34),w=exp(-.20*(f*f+s*s)),a=dot(k,q)-om*time+ph;
 // Crests are narrower than troughs, more so as a wave steepens.
 float s1=sin(a),e=exp(.95*(s1-1.));slope+=k/l*A*1.9*cos(a)*e*w*group;lost+=.62*A*A*(1.-w*w);crest+=(e-.45)*A*1.6*w;}
void main(){
 vec3 V=wp-cameraPosition;float d=length(V);V/=d;vec2 p=wp.xz;
 across=d*pixel;along=across/max(.004,-V.y);vh=normalize(V.xz+1e-5);
 vec3 sh=shoreAt(p);float off=sh.x,rocky=sh.y;
 // Wind lies unevenly on the water: long lanes and patches of rougher and smoother sea.
 float lane=fbm(vec2(p.x*.00042+p.y*.0001,p.y*.0013)+3.,3)+.6*noise(p*.0052);
  // Behind a harbour wall the water lies nearly still.
 float still=1.-smoothstep(.02,.30,sh.z);float gust=clamp(1.+1.15*lane,.35,1.9)*mix(.55,1.,smoothstep(20.,260.,off))*(1.-.80*still);
 // No crest runs straight for long: each band of waves is bent and broken up by drifting noise of its own size.
 vec2 b0=vec2(noise(p*.0045),noise(p*.0045+50.)),b1=vec2(noise(p*.026+time*.03),noise(p*.026+70.)),b2=vec2(0.),b3=vec2(0.);
 if(along<14.)b2=vec2(noise(p*.095-time*.05),noise(p*.095+90.));if(along<4.)b3=vec2(noise(p*.37+time*.12),noise(p*.37+30.));
 ${sum.join('\n ')}
 float sigma=sqrt(lost+.00012);
 slope*=1.-.72*still;lost*=1.-.90*still;crest*=1.-still;sigma=sqrt(lost+.00012);
 vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
 float cosine=max(.001,-dot(V,n));
 // Of the facets inside a pixel, the ones leaning towards the eye show most, so rough water mirrors higher sky.
 vec3 R=reflect(V,n);R.y=abs(R.y);float lift=sigma*(1.15+.9*sat(1.-cosine*3.));
 float F=.02+.98*pow(1.-min(1.,cosine),5.*exp(-2.69*sigma))/(1.+22.7*pow(sigma,1.5));
 vec3 R1=normalize(R+vec3(0,lift*.7,0)),R2=normalize(R+vec3(0,lift*2.4+.015,0));
 float lod=clamp(log2(sigma*820.+1.),0.,7.);
 vec3 mirror=.55*skyAt(R1,lod)+.45*skyAt(R2,lod+.7);
 vec3 body=mix(vec3(.0085,.0165,.0225),vec3(.026,.040,.040),exp(-max(off,0.)/70.)*(1.-.72*rocky));
 // Over the sand of the three open bays the bed shows through the shallows, paler towards the beach.
 float bay=openBay(p);
 body+=bay*vec3(.040,.045,.036)*exp(-max(off,0.)/95.)*(1.-rocky)*(1.-still);
 body*=.8+2.4*max(0.,crest);
 vec3 c=mix(body,mirror,F);
 // Facets that lean away from the eye mirror the bright band low in the sky instead, and lay a broad silver sheet
 // under it. How much of the band reaches a piece of water depends on the cloud between, so the sheet comes in patches.
 float up_=asin(clamp(R.y,0.,1.)),tilt=tan(max(0.,up_-.035)*.5),half_=sin((up_+.035)*.5);
 vec3 band=skyAt(normalize(vec3(R.x,length(R.xz)*.045,R.z)),7.3);band=mix(vec3(dot(band,vec3(.25,.6,.15)))*vec3(1.02,1.,.98),band,.66)*1.08;
 float gap=smoothstep(-.42,.62,noise(p*.00031+vec2(4.7,1.3))+.45*noise(p*.0011+9.));
 c+=band*band*(.02+.98*pow(1.-half_,5.))*exp(-tilt*tilt/.022)*(.29+1.21*gap)*clamp(1.+.55*lane+1.9*crest,.3,2.)*(1.-.75*still);
 // Surf. Sand gets ordered lines of breakers, rock a torn white edge.
 float white=0.;
 if(off<250.&&off>-30.){
  // A beach that faces the ocean has its lines of breakers far out, and one with some shelter has low ones.
  float ocean=bay*smoothstep(.90,.985,sh.z)*(1.-rocky),low=bay*(1.-smoothstep(.30,.46,sh.z));
  float fp=max(across,along*.35);
  float lace=foamNet(p*.16+vec2(time*.05,-time*.04),fp<.5?5:fp<1.6?4:3),big=noise(p*.017+4.),mid=noise(p*.052-time*.03);
  float o=off+7.*mid+10.*big;
  float beat=o/27.+time*.085+.55*big,run=fract(beat),id=floor(beat);
  float line=smoothstep(.0,.10,run)*(1.-smoothstep(.10,.62,run))*step(.0,noise(p*vec2(.012,.012)+id*7.3)+.42);
  float surf=line*(1.-smoothstep(mix(45.,130.,ocean),mix(120.,240.,ocean),o))*(1.-rocky)*(.75+.7*lace)*(1.-.45*low);
  surf=max(surf,(1.-rocky)*(1.-smoothstep(0.,9.,o-3.+5.*sin(time*.4+big*5.)))*(.55+lace));
  float swell=.5+.5*sin(time*.5+big*6.+off*.10);
  float torn=rocky*(1.-smoothstep(1.,11.+30.*max(0.,big+.4*mid),off-4.*swell))*(.62+.34*swell+.95*lace+.40*mid+.5*big);
  torn+=rocky*(1.-smoothstep(6.,75.,off))*smoothstep(.16,.62,lace+.75*big+.35*mid-.12)*.40;
  white=sat(max(smoothstep(.12,.75,surf),smoothstep(.24,.92,torn)))*mix(.5,1.,sh.z)*(1.-still);
 }
 // A few crests break out at sea where the wind is strongest.
 float spot=noise(p*vec2(.085,.19)+vec2(time*.04,time*.20))+.45*noise(p*.021+7.)+.30*lane;
 if(spot>.55&&along<9.){float torn=foamNet(p*vec2(.30,.55)+vec2(0.,time*.15),4);white=max(white,smoothstep(.75,1.5,spot+.6*torn)*(1.-smoothstep(2.,9.,along))*.5);}
 // Foam in three states: thin film the water shows through, lace, and at the impact a heaped crest that is nearly white.
 white=sat(white);if(white>.01){
  float fp=max(across,along*.35),heap_=smoothstep(.50,.95,white),grain=0.;if(fp<1.2)grain=foamNet(p*.62+vec2(time*.07,-time*.05),fp<.3?4:2)*sat(1.6-fp*1.4);
  vec3 day=fill(vec3(0,1,0));day=mix(vec3(dot(day,vec3(.25,.6,.15)))*vec3(.98,1.,1.03),day,.35);
  float cover=sat(white*mix(.80,1.05,heap_)*(1.+.45*grain*(1.-.6*heap_)));
  c=mix(c,day*mix(1.0,2.2,heap_)*(1.+.30*grain),cover*.95);}
 gl_FragColor=vec4(air(c,wp),1.);
}`,
  });
  const mesh = new THREE.Mesh(geometry, m); mesh.frustumCulled = false; mesh.renderOrder = 3;
  mesh.onBeforeRender = (r, s, camera) => { m.uniforms.centre.value.set(camera.position.x, camera.position.z); m.uniformsNeedUpdate = true; };
  scene.add(mesh); return mesh;
}
