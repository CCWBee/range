// A simple light to look at the sets by, until the shared light is joined: the same five arguments, the sky's own picture
// read softer for a rougher surface, and its bright slot carried above white. Not for the finished build.
// Expects `sky`, `skyAt` and `sat` from the build's shared code, and the varying `wp`.
export const STAND_IN = `
vec3 litSky(vec3 d,float lod){vec3 c=skyAt(d,lod);float l=dot(c,vec3(.25,.6,.15));return c*(1.+5.*smoothstep(.45,.95,l));}
vec3 lit(vec3 base,vec3 normal,float rough,float metal,float occ){
 vec3 v=normalize(cameraPosition-wp);float nv=max(dot(normal,v),.02),a=rough*rough;vec3 r=reflect(-v,normal);float under=smoothstep(-.12,.10,r.y);r.y=max(r.y,.004);r=normalize(mix(r,normal,a*.6));r.y=max(r.y,.01);
 vec3 f0=mix(vec3(.04),base,metal);vec4 k=rough*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04);float e=min(k.x*k.x,exp2(-9.28*nv))*k.x+k.y;vec2 ab=vec2(-1.04,1.04)*e+k.zw;
 vec3 sheen=litSky(r,clamp(log2(2600.*a+2.),0.,7.6))*under+vec3(.03,.034,.04)*(1.-under);
 vec3 soft=mix(vec3(.030,.034,.040),litSky(normalize(vec3(normal.x,max(normal.y,0.)*.8+.42,normal.z)),7.6),sat(.62+.5*normal.y))*2.4;
 // Light from the slot low on one side is what shows the shape of a surface.
 vec3 slot=litSky(normalize(vec3(0.,.05,-1.)),6.)*sat(dot(normal,normalize(vec3(0.,.25,-1.))))*.9;
 return base*(1.-metal)*(soft*occ+slot*occ)+sheen*(f0*ab.x+ab.y)*mix(occ,1.,.4);}
`;
