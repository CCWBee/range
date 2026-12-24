// GLSL text that more than one module splices in. It stands alone so that a page can take the effects without the old world.
// Value noise and the layered sky, shared by the terrain, ocean, cloud and smoke shaders.
export const NOISE_GLSL = `
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float f=0.;float a=.5;for(int i=0;i<5;i++){f+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+13.4;a*=.5;}return f;}
vec3 atmosphere(vec3 d){
 float h=max(d.y,0.);vec3 top=vec3(.09,.24,.43);vec3 horizon=vec3(.48,.62,.73);
 vec3 col=mix(horizon,top,smoothstep(0.,.7,h));
 // Squares are written as products: GLSL ES leaves pow() undefined for a negative base, and a
 // driver that evaluates it as exp2(y*log2(x)) returns NaN. The xz epsilon keeps normalize away
 // from a zero vector at the zenith.
 float warmY=(d.y-.025)*17.;
 float warm=exp(-warmY*warmY)*pow(max(0.,dot(normalize(d.xz+vec2(1e-5,0.)),normalize(vec2(-.35,-1.)))),7.);
 col+=vec3(.30,.195,.085)*warm;
 return col;
}
vec3 skyColour(vec3 d,vec2 offset){
 vec3 col=atmosphere(d);float h=max(.025,d.y+.045);
 vec2 p=d.xz/h*.82+offset;
 // The phone tier drops the domain warp and the second fbm: the sky is drawn on every pixel before
 // anything can occlude it, so this was the largest per-pixel cost on the phone.
 #ifdef SKY_LO
 float n=fbm(p);
 #else
 float n=fbm(p+fbm(p*.5)*1.5);
 #endif
 float cover=smoothstep(.39,.66,n);
 #ifdef SKY_LO
 float layer=noise(p*2.7+vec2(11.3));
 #else
 float layer=fbm(p*2.7+vec2(11.3));
 #endif
 vec3 cloud=mix(vec3(.18,.23,.30),vec3(.55,.61,.67),layer*.8+max(0.,d.y)*.22);
 cloud+=vec3(.12,.10,.075)*pow(max(0.,-d.z),4.)*exp(-h*4.);
 col=mix(col,cloud,cover*smoothstep(-.012,.10,d.y));
 col=mix(col,vec3(.50,.55,.59),exp(-abs(d.y)*85.)*.34);
 return col;
}`;
