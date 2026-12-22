// The figures and sums of the finished frame that need no graphics card: levels, sizes, the camera's small
// shifts, where a point was a frame ago, exposure and the tone curve. The shaders are built from the same numbers.

// What each level draws. `samples` is how many the drawn scene takes; the rest are the effects and their strength.
export const LEVELS = {
  high: { samples: 4, shade: true, reflect: true, temporal: true, blur: true, bloom: true, exposure: true, walk: 56, gather: 8, taps: 12, halvings: 6 },
  normal: { samples: 4, shade: true, reflect: true, temporal: true, blur: true, bloom: true, exposure: true, walk: 36, gather: 5, taps: 8, halvings: 6 },
  phone: { samples: 4, shade: true, reflect: false, temporal: false, blur: false, bloom: true, exposure: true, walk: 0, gather: 0, taps: 0, halvings: 5 },
};
export const EFFECTS = ['shade', 'reflect', 'temporal', 'blur', 'bloom', 'exposure'];

// The look, all of it open to change through `frame.look`.
export const LOOK = {
  // Exposure in stops: how much of the way to an even picture it goes, its bounds, and the seconds it takes. `key` is
  // the mean of log2 brightness at which nothing changes.
  key: -3.9, follow: .3, darkest: -.3, brightest: .3, seconds: 2.5,
  // Bloom: the linear brightness it starts from, how softly, and how much of it is laid back.
  from: 1.1, knee: .5, strength: .085, spread: .8,
  // Motion blur: the time the shutter stands open, in seconds, and the longest smear as a share of the height.
  shutter: 1 / 110, longest: .036,
  // How much of each new frame goes into the history: at rest, and where things move fast across the picture.
  fresh: .09, quick: .3,
  // How much of the edge the history softened is given back.
  crisp: .6,
  // Corners, grain.
  corners: .20, grain: .010,
};

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Points spread evenly over a pixel, from -.5 to .5.
export function halton(i, base) { let f = 1, r = 0; for (i++; i > 0; i = Math.floor(i / base)) { f /= base; r += f * (i % base); } return r; }
export const SHIFTS = Array.from({ length: 16 }, (_, i) => [halton(i, 2) - .5 + .029297, halton(i, 3) - .5 + .036523]).map((v) => v.map((x) => clamp(x, -.5, .5)));

// Sizes of the halved pictures, the largest first; none falls under eight pixels.
export function halvings(width, height, most) {
  const out = [];
  for (let i = 0; i < most; i++) { width = Math.max(1, width >> 1); height = Math.max(1, height >> 1); if (Math.min(width, height) < 8 && out.length) break; out.push([width, height]); }
  return out;
}

// The stops an even brightness asks for, within bounds, and one step of the slow move towards them.
export const wanted = (mean, look = LOOK) => clamp((look.key - mean) * look.follow, look.darkest, look.brightest);
export const share = (dt, look = LOOK) => 1 - Math.exp(-Math.max(0, dt) / look.seconds);

// Longest smear, in pixels each side of the centre, and the side of the blocks that look for it, in quarter pixels.
export const reach = (height, look = LOOK) => Math.max(4, height * look.longest * .5);
export const block = (height, look = LOOK) => Math.max(1, Math.ceil(reach(height, look) / 4));

// Has the camera jumped rather than flown? Positions in metres, directions as unit vectors.
export function jumped(from, to, dt) {
  const d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z), turn = to.fx * from.fx + to.fy * from.fy + to.fz * from.fz;
  return d > Math.max(60, 1200 * dt) || turn < .9 || Math.abs(to.wide / from.wide - 1) > .2;
}

// The tone curve of one channel: the grade the materials used to carry, unchanged up to `HOLD`, then a shoulder that
// reaches white slowly where the old one stopped dead at 1.
export const HOLD = .55;
export function tone(c) {
  c = Math.min(c * 1.05, 400); c = c * (1 + c * .12) / (1 + c * .24);
  return c < HOLD ? c : HOLD + (1 - HOLD) * (1 - Math.exp((HOLD - c) / (1 - HOLD)));
}
export const TONE = `
vec3 f_tone(vec3 c){
 c=min(c*1.05,vec3(400.));c=c*(1.+c*.12)/(1.+c*.24);
 return mix(c,${HOLD.toFixed(3)}+${(1 - HOLD).toFixed(3)}*(1.-exp((${HOLD.toFixed(3)}-c)/${(1 - HOLD).toFixed(3)})),step(${HOLD.toFixed(3)},c));}
vec3 f_grade(vec3 c){
 c=f_tone(c);float l=dot(c,vec3(.25,.6,.15));
 c=mix(vec3(l),c,1.05)*mix(vec3(.98,1.,1.03),vec3(1.),clamp(l*3.2,0.,1.));
 c=pow(clamp(c,0.,1.),vec3(1./2.2));
 return mix(c,c*c*(3.-2.*c),.42);}`;
// The whole grade for a colour, for tests and for matching a page's own colours to the picture.
export function grade(rgb) {
  const c = rgb.map(tone), l = c[0] * .25 + c[1] * .6 + c[2] * .15, k = clamp(l * 3.2, 0, 1);
  return c.map((v, i) => { v = (l + (v - l) * 1.05) * ([.98, 1, 1.03][i] * (1 - k) + k); v = clamp(v, 0, 1) ** (1 / 2.2); return v + (v * v * (3 - 2 * v) - v) * .42; });
}
