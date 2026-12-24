"""Look at the Typhoon without a browser: a perspective, textured, lit picture drawn offscreen with OpenGL.

    python tools/typhoon_sheet.py --set chase|angles|close|gear|levels|compare|all --out out/typhoon
    python tools/typhoon_sheet.py --one "azimuth,elevation,distance,x,y,z,fov" --size 1600x900 --out picture.png

Reads the packed files, so what it draws is what a page would load: 16-bit positions, 8-bit normals, the
texture set, and tangents worked out from the screen as three.js does it. Azimuth 0 looks from behind.
The lighting is a stand-in: one sun with shadows, a sky that is brighter low down, and a wet grey ground.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pack_library import read_v3  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent

VERTEX = '''#version 330
in vec3 position; in vec3 normal; in vec2 uv; in vec3 colour;
uniform mat4 view; uniform mat4 model; uniform mat4 light;
out vec3 P; out vec3 N; out vec2 T; out vec3 C; out vec4 L;
void main(){ vec4 p=model*vec4(position,1); P=p.xyz; N=mat3(model)*normal; T=uv; C=colour; L=light*vec4(p.xyz+N*.012,1); gl_Position=view*p; }'''
SKY = '''
vec3 sky(vec3 d, float rough){
  float h=d.y; float w=.04+rough*.9;
  vec3 up=mix(vec3(.62,.68,.74),vec3(.20,.31,.47),smoothstep(-.1,1.,h));
  vec3 ground=vec3(.115,.122,.122);
  vec3 c=mix(ground,up,smoothstep(-w,w,h));
  float s=max(dot(d,sun),0.); float k=mix(900.,3.,sqrt(rough));
  return c*fill+sunColour*pow(s,k)*.05*mix(1.,.35,rough);
}'''
FRAGMENT = '''#version 330
in vec3 P; in vec3 N; in vec2 T; in vec3 C; in vec4 L; out vec4 o;
uniform vec3 eye; uniform vec3 sun; uniform vec3 sunColour; uniform float fill;
uniform sampler2D map; uniform sampler2D normalMap; uniform sampler2D ormMap; uniform sampler2D glowMap; uniform sampler2DShadow shadow;
uniform int hasMap; uniform int hasNormal; uniform int hasOrm; uniform int hasGlow; uniform int clay; uniform int backs;
uniform vec3 colour; uniform float metallic; uniform float roughness; uniform float opacity; uniform vec3 glow;
const float PI=3.14159265;''' + SKY + '''
float shade(){ vec3 q=L.xyz/L.w*.5+.5; float s=0.; vec2 t=1./vec2(textureSize(shadow,0));
  for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++) s+=texture(shadow,vec3(q.xy+vec2(i,j)*t*.8,q.z-.0006)); return s/25.; }
vec3 aces(vec3 x){ x*=.62; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){
  vec3 n=normalize(N), v=normalize(eye-P);
  if(!gl_FrontFacing){ if(backs==1){o=vec4(1,0,1,1);return;} discard; }
  vec3 base=colour; float r=roughness, m=metallic, ao=1.;
  if(hasMap==1) base*=pow(texture(map,T).rgb,vec3(2.2));
  base*=C;
  if(hasOrm==1){ vec3 q=texture(ormMap,T).rgb; ao=q.r; r=q.g; m=q.b; }
  if(hasNormal==1){
    vec3 e1=dFdx(P), e2=dFdy(P); vec2 a=dFdx(T), b=dFdy(T);
    vec3 x1=cross(e2,n), x2=cross(n,e1); vec3 t=x1*a.x+x2*b.x, u=x1*a.y+x2*b.y;
    float k=max(dot(t,t),dot(u,u)); if(k>0.){ float s=inversesqrt(k); vec3 q=texture(normalMap,T).xyz*2.-1.; n=normalize(t*s*q.x+u*s*q.y+n*q.z); }
  }
  if(clay==1){ base=vec3(.42)*C; r=.42; m=0.; }
  r=clamp(r,.045,1.); vec3 f0=mix(vec3(.04),base,m), d=base*(1.-m);
  vec3 h=normalize(v+sun); float nl=max(dot(n,sun),0.), nv=max(dot(n,v),1e-3), nh=max(dot(n,h),0.), vh=max(dot(v,h),0.);
  float a=r*r, a2=a*a, dn=nh*nh*(a2-1.)+1.;
  float D=a2/(PI*dn*dn), G=.5/max(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2),1e-5);
  vec3 F=f0+(1.-f0)*pow(1.-vh,5.);
  float lit=nl>0.?shade():0.;
  vec3 c=(d/PI+D*G*F)*sunColour*nl*lit;
  vec3 k=f0+(max(vec3(1.-r),f0)-f0)*pow(1.-nv,5.);
  c+=sky(n,1.)*d*ao + sky(reflect(-v,n),r)*k*mix(ao,1.,.25);
  c+=glow*(hasGlow==1?pow(texture(glowMap,T).rgb,vec3(2.2)):hasMap==1?min(pow(texture(map,T).rgb,vec3(2.2))*6.+.02,vec3(1.1)):vec3(1.));
  float alpha=opacity<1.?clamp(opacity+k.r*1.1+D*G*nl*lit*.2,0.,1.):1.;
  o=vec4(pow(aces(c),vec3(1./2.2)),alpha);
}'''
BACK = '''#version 330
in vec2 q; out vec4 o; uniform mat4 inverse_view; uniform vec3 eye; uniform vec3 sun; uniform vec3 sunColour; uniform float fill;''' + SKY + '''
vec3 aces(vec3 x){ x*=.62; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){ vec4 a=inverse_view*vec4(q,1,1); vec3 d=normalize(a.xyz/a.w-eye); vec3 c=mix(vec3(.16,.185,.19)*(1.+.8*exp(d.y*9.)),sky(vec3(d.x,max(d.y,.12),d.z),.3)*.92,smoothstep(-.004,.004,d.y)); o=vec4(pow(aces(c),vec3(1./2.2)),1); }'''

# The page's own timing, for a library that does not give one: the doors run a little ahead of the legs.
TRAVEL = {'doors': [0, 1 / 1.15], 'legs': [0, 1]}


# Where the page hangs its stores, for a library that does not say.
STORES = {'bombs': [(s * x, y, z) for x, y, z in ((2.4, -1.036, .75), (3.55, -.981, 1.85)) for s in (1, -1)], 'missiles': [(s * 4.65, -.857, 2.8) for s in (1, -1)]}


class Library:
    def __init__(self, folder, name, textures):
        self.manifest = json.loads((folder / f'{name}.json').read_text(encoding='utf-8'))
        self.binary = (folder / f'{name}.bin').read_bytes()
        self.parts = {}
        for asset, rows in read_v3(self.manifest, self.binary).items():
            self.parts[asset] = []
            for r in rows:
                opened = {'material': r['material'], 'index': r['index'], 'color': r['color'], 'normal': r['normal'].astype('f4') / 127, 'uv': None}
                for key, n, bounds in (('position', 3, 'bounds'), ('uv', 2, 'uvBounds')):
                    if r[key] is not None:
                        lo, hi = np.array(r[bounds][:n]), np.array(r[bounds][n:])
                        opened[key] = (r[key] / 65535. * np.where(hi > lo, hi - lo, 1.) + lo).astype('f4')
                self.parts[asset].append(opened)
        self.textures = textures
        self.markings = True          # national markings, where the library keeps them on a sheet of their own

    def shut(self, asset, i):
        row = self.manifest.get('shut', {}).get(asset, [])
        if i >= len(row) or not row[i]:
            return None
        n = len(self.parts[asset][i]['position'])
        q = np.frombuffer(self.binary, '<u2', n * 3, row[i]['offset']).reshape(n, 3).astype(np.float64)
        lo, hi = np.array(row[i]['bounds'][:3]), np.array(row[i]['bounds'][3:])
        return (q / 65535 * np.where(hi > lo, hi - lo, 1.) + lo).astype(np.float32)

    def picture(self, name):
        for ext in ('webp', 'png', 'jpg'):
            f = self.textures / f'{name}.{ext}'
            if f.exists():
                im = Image.open(f).convert('RGB')
                over = self.textures / 'typhoon_markings.webp'
                if self.markings and name == 'typhoon_colour' and over.exists():
                    ink = Image.open(over)
                    im.paste(ink.convert('RGB'), (0, 0), ink.getchannel('A'))
                return im
        return None


def shift(p):
    m = np.eye(4)
    m[:3, 3] = p
    return m


def turned(pivot, angle):
    a = np.array(pivot['axis'], float)
    a /= np.linalg.norm(a)
    k = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    m = shift(pivot['point'])
    m[:3, :3] = np.eye(3) + math.sin(angle) * k + (1 - math.cos(angle)) * k @ k
    return m


def aircraft(library, prefix='', gear=0., nozzle=1., airbrake=0., slats=0., stores=True, flap=0., canard=0.):
    """The page's own arrangement of the parts: [(asset, matrix, shut share)]."""
    pivots, out = library.manifest['pivots'], []
    share = lambda span: min(1., max(0., (gear - span[0]) / (span[1] - span[0])))
    travel = library.manifest.get('gearTravel', TRAVEL)
    if prefix == 'far_':
        out = [('jet_far', np.eye(4), 0)]
    for name in (n for n in library.parts if n.startswith(prefix + 'jet_') and not (prefix == '' and n == 'jet_far')) if prefix != 'far_' else ():
        bare = name[len(prefix):]
        pivot = pivots.get(name)
        m, shut = np.eye(4), 0.
        if pivot:
            lo, hi = pivot['range']
            if 'parent' in pivot:          # it hangs on a leg and opens as the leg goes down
                leg = pivots[pivot['parent']]
                m = turned(leg, leg['range'][0] + (leg['range'][1] - leg['range'][0]) * share(travel['legs'])) @ shift(-np.array(leg['point'])) @ turned(pivot, lo + (hi - lo) * share(travel['legs']))
            elif bare.startswith('jet_gear'):
                m = turned(pivot, lo + (hi - lo) * share(travel['legs']))
            elif bare.startswith('jet_door'):
                m = turned(pivot, lo + (hi - lo) * share(travel['doors']))
            elif bare == 'jet_airbrake':
                m = turned(pivot, airbrake * .9)
            elif bare.startswith('jet_slat'):
                m = turned(pivot, slats * hi)
            elif bare.startswith('jet_elevon'):
                m = turned(pivot, flap)
            elif bare.startswith('jet_canard'):
                m = turned(pivot, canard)
            elif bare.startswith('jet_nozzle'):
                m = shift(pivot['point'])
                if library.shut(name, 0) is None:
                    m = m @ np.diag([1 - .18 * (1 - nozzle)] * 2 + [1, 1])
                shut = 1 - nozzle
            else:
                m = shift(pivot['point'])
        out.append((name, m, shut))
    if stores:
        at = library.manifest.get('attachments', STORES)
        out += [(prefix + 'bomb', shift(p), 0) for p in at['bombs']] + [(prefix + 'asraam', shift(p), 0) for p in at['missiles']]
    return out


class Studio:
    def __init__(self):
        import moderngl
        self.gl = moderngl
        self.ctx = moderngl.create_standalone_context(require=330)
        self.program = self.ctx.program(vertex_shader=VERTEX, fragment_shader=FRAGMENT)
        self.back = self.ctx.program(vertex_shader='#version 330\nin vec2 p; out vec2 q; void main(){q=p;gl_Position=vec4(p,.99999,1);}', fragment_shader=BACK)
        self.quad = self.ctx.vertex_array(self.back, [(self.ctx.buffer(np.array([-1, -1, 3, -1, -1, 3], 'f4').tobytes()), '2f', 'p')])
        self.dark = self.ctx.program(vertex_shader='#version 330\nin vec3 position; uniform mat4 light; uniform mat4 model; void main(){gl_Position=light*model*vec4(position,1);}',
                                     fragment_shader='#version 330\nvoid main(){}')
        self.depth = self.ctx.depth_texture((4096, 4096))
        self.depth.compare_func = '<='
        self.shadows = self.ctx.framebuffer(depth_attachment=self.depth)
        self.images, self.buffers = {}, {}

    def image(self, library, name):
        key = (str(library.textures), name, library.markings)
        if key not in self.images:
            im = library.picture(name) if name else None
            if im is None:
                self.images[key] = None
            else:
                im = im.transpose(Image.FLIP_TOP_BOTTOM)
                t = self.ctx.texture(im.size, 3, im.tobytes(), alignment=1)
                t.build_mipmaps()
                t.filter = (self.gl.LINEAR_MIPMAP_LINEAR, self.gl.LINEAR)
                t.anisotropy = 8
                self.images[key] = t
        return self.images[key]

    def mesh(self, library, asset, i, shut):
        key = (id(library), asset, i, round(shut, 3))
        if key not in self.buffers:
            p = library.parts[asset][i]
            n = len(p['position'])
            pos = np.asarray(p['position'], 'f4')
            if shut:
                q = library.shut(asset, i)
                pos = pos if q is None else pos * (1 - shut) + q * shut
            uv = p['uv'] if p.get('uv') is not None else np.zeros((n, 2))
            col = np.asarray(p['color'], 'f4') / 255 if p.get('color') is not None else np.ones((n, 3), 'f4')
            v = self.ctx.buffer(np.column_stack([pos, p['normal'], uv, col[:, :3]]).astype('f4').tobytes())
            ix = self.ctx.buffer(np.asarray(p['index'], 'u4').tobytes())
            self.buffers[key] = (self.ctx.vertex_array(self.program, [(v, '3f 3f 2f 3f', 'position', 'normal', 'uv', 'colour')], ix),
                                 self.ctx.vertex_array(self.dark, [(v, '3f 32x', 'position')], ix))
        return self.buffers[key]

    def render(self, scene, eye, target, fov, size, sun=(-.45, .62, .50), power=3.4, fill=1., clay=False, backs=False, reheat=0., roll=0.):
        """scene: [(library, [(asset, matrix, shut)])]."""
        W, H = size
        eye, target = np.array(eye, float), np.array(target, float)
        f = target - eye
        f /= np.linalg.norm(f)
        r = np.cross(f, [0, 1, 0] if abs(f[1]) < .999 else [0, 0, -1])
        r /= np.linalg.norm(r)
        u = np.cross(r, f)
        view = np.eye(4)
        view[:3, :3] = [r, u, -f]
        view[:3, 3] = -view[:3, :3] @ eye
        n, fa = .1, 200.
        t = 1 / math.tan(math.radians(fov) / 2)
        proj = np.array([[t * H / W, 0, 0, 0], [0, t, 0, 0], [0, 0, (fa + n) / (n - fa), 2 * fa * n / (n - fa)], [0, 0, -1, 0]])
        vp = proj @ view
        sun = np.array(sun, float)
        sun /= np.linalg.norm(sun)
        lr = np.cross([0, 1, 0], sun)
        lr /= np.linalg.norm(lr)
        lu = np.cross(sun, lr)
        light = np.eye(4)
        reach = 10. if len(scene) == 1 else 24.
        light[:3, :3] = np.array([lr / reach, lu / reach, -sun / 30])
        light[:3, 3] = 0
        m4 = lambda m: np.asarray(m, 'f4').T.tobytes()
        ctx, gl = self.ctx, self.gl
        items = [(lib, asset, i, m, s) for lib, rows in scene for asset, m, s in rows if asset in lib.parts for i in range(len(lib.parts[asset]))]
        self.shadows.use()
        self.shadows.clear(depth=1.)
        ctx.enable(gl.DEPTH_TEST)
        ctx.disable(gl.CULL_FACE)
        self.dark['light'].write(m4(light))
        for lib, asset, i, m, s in items:
            if lib.parts[asset][i]['material'] == 'canopy':
                continue
            self.dark['model'].write(m4(m))
            self.mesh(lib, asset, i, s)[1].render()
        ss = 2
        colour = ctx.renderbuffer((W * ss, H * ss), 4, samples=4)
        fbo = ctx.framebuffer([colour], ctx.depth_renderbuffer((W * ss, H * ss), samples=4))
        fbo.use()
        fbo.clear(0, 0, 0, 1)
        def common(p):
            for k, v in (('eye', eye), ('sun', sun), ('sunColour', np.array([1., .95, .86]) * power)):
                if k in p:
                    p[k].value = tuple(map(float, v))
            p['fill'].value = fill
        common(self.back)
        self.back['inverse_view'].write(m4(np.linalg.inv(vp)))
        ctx.disable(gl.DEPTH_TEST)
        self.quad.render()
        ctx.enable(gl.DEPTH_TEST)
        p = self.program
        common(p)
        p['view'].write(m4(vp))
        p['light'].write(m4(light))
        self.depth.use(0)
        p['shadow'].value = 0
        p['clay'].value, p['backs'].value = int(clay), int(backs)
        ctx.enable(gl.BLEND)
        ctx.blend_func = gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA
        for glass in (False, True):
            for lib, asset, i, m, s in items:
                name = lib.parts[asset][i]['material']
                if (name == 'canopy') != glass:
                    continue
                d = lib.manifest['materials'].get(name, {})
                p['model'].write(m4(m))
                maps = [self.image(lib, d.get(k)) for k in ('map', 'normalMap', 'ormMap', 'emissiveMap')]
                for k, (key, flag) in enumerate((('map', 'hasMap'), ('normalMap', 'hasNormal'), ('ormMap', 'hasOrm'), ('glowMap', 'hasGlow'))):
                    p[flag].value = int(maps[k] is not None)
                    p[key].value = k + 1
                    if maps[k] is not None:
                        maps[k].use(k + 1)
                p['colour'].value = tuple(d.get('colour', (.5, .5, .5))) if d.get('map') is None or maps[0] is not None else (.27, .3, .3)
                p['metallic'].value = d.get('metallic', 0) if maps[2] is not None or not d.get('ormMap') else .1
                p['roughness'].value = d.get('roughness', .7) if maps[2] is not None or not d.get('ormMap') else .45
                p['opacity'].value = d.get('opacity', .62) if glass else 1.
                p['glow'].value = tuple(np.array(d.get('emissive', (0, 0, 0))) * (d['emissiveIntensity'] * reheat ** 2 if 'emissiveIntensity' in d else reheat * 3))
                self.mesh(lib, asset, i, s)[0].render()
        flat = ctx.framebuffer([ctx.renderbuffer((W * ss, H * ss), 4)])
        ctx.copy_framebuffer(flat, fbo)
        im = Image.frombytes('RGB', (W * ss, H * ss), flat.read(components=3, alignment=1)).transpose(Image.FLIP_TOP_BOTTOM)
        for x in (colour, fbo, flat):
            x.release()
        return im.resize((W, H), Image.LANCZOS)


def orbit(az, el, dist, target):
    a, e = math.radians(az), math.radians(el)
    return np.array(target, float) + dist * np.array([math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)])


def sheet(tiles, columns, out):
    font = ImageFont.load_default(18)
    w, h = tiles[0][1].size
    rows = math.ceil(len(tiles) / columns)
    im = Image.new('RGB', (w * columns, h * rows), (30, 32, 34))
    for k, (label, t) in enumerate(tiles):
        ImageDraw.Draw(t).text((10, 8), label, font=font, fill=(250, 250, 250), stroke_width=2, stroke_fill=(20, 20, 20))
        im.paste(t, (k % columns * w, k // columns * h))
    save(im, out)


def save(im, out):
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    quality = 92
    im.save(out, quality=quality)
    while out.suffix == '.jpg' and out.stat().st_size > 1_950_000:
        quality -= 5
        im.save(out, quality=quality)
    print(out, im.size, out.stat().st_size)


CLOSE = [  # label, view (azimuth, elevation, distance, target, fov), pose
    ('nozzles', (22, 8, 3.6, (0, -.05, 5.9), 32), {}), ('nozzles, seen along the jet', (3, 3, 4.2, (0, 0, 5.9), 28), {}),
    ('cockpit', (62, 24, 3.0, (0, 1.6, -4.2), 34), {}), ('cockpit from ahead', (155, 12, 3.4, (0, 1.6, -4.6), 30), {}),
    ('intake', (155, -6, 3.6, (0, .1, -3.6), 40), {}), ('intake, side', (80, 2, 4.6, (0, .5, -4.2), 40), {}),
    ('gear', (128, -6, 4.8, (.9, -.9, 1.0), 38), {'gear': 1.}), ('nose gear', (140, 2, 4.0, (0, -.9, -3.1), 34), {'gear': 1.}),
    ('wing, upper', (35, 42, 5.0, (3.0, 0, 2.2), 36), {}), ('wing, lower', (40, -36, 5.4, (3.0, -.3, 1.8), 40), {}),
    ('spine and fin', (60, 14, 5.8, (0, 1.6, 4.2), 44), {}), ('nose', (120, 8, 4.6, (0, 1.0, -6.6), 34), {}),
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--folder', default=str(ROOT / 'assets/typhoon'))
    ap.add_argument('--set', default='')
    ap.add_argument('--one', action='append', default=[])
    ap.add_argument('--size', default='1600x900')
    ap.add_argument('--out', default=str(ROOT / 'out/typhoon'))
    ap.add_argument('--clay', action='store_true')
    ap.add_argument('--backs', action='store_true', help='paint faces seen from behind magenta')
    ap.add_argument('--prefix', default='')
    ap.add_argument('--pose', default='{}')
    ap.add_argument('--before', default='', help='an earlier build, for the before and after sheet')
    ap.add_argument('--plain', action='store_true', help='leave the national markings off')
    ap.add_argument('--reheat', type=float, default=0.)
    ap.add_argument('--close', default='', help='comma separated numbers from the list of close views')
    o = ap.parse_args()
    studio = Studio()
    folder = Path(o.folder)
    new = Library(folder, 'typhoon', folder)
    new.markings = not o.plain
    out = Path(o.out)
    look = dict(clay=o.clay, backs=o.backs)
    size = tuple(map(int, o.size.split('x')))
    pose = json.loads(o.pose)
    shot = lambda az, el, d, t, fov, s=size, lib=new, prefix=o.prefix, extra={}, reheat=o.reheat, **p: studio.render(
        [(lib, aircraft(lib, prefix, **{**pose, **p}))], orbit(az, el, d, t), t, fov, s, reheat=reheat, **{**look, **extra})
    if o.one:
        tiles = []
        for v in o.one:
            az, el, d, x, y, z, fov = map(float, v.split(','))
            tiles.append(('', shot(az, el, d, (x, y, z), fov)))
        sheet(tiles, 1 if len(tiles) == 1 else 2, out)
        return
    if o.close:
        picks = [CLOSE[int(k)] for k in o.close.split(',')]
        sheet([(label, shot(*v, **p)) for label, v, p in picks], 1 if len(picks) == 1 else 2, out)
        return
    want = o.set.split(',')
    every = 'all' in want
    # The page's camera: 24 m behind and 4.8 m above, looking past the nose, 51 degrees. The spec asks for 10 m.
    chase = lambda d, h, lib=new, prefix='', s=(1920, 1080), **p: studio.render([(lib, aircraft(lib, prefix, **p))], (0, h, d), (0, h * .16, -12), 51, s, reheat=1., **look)
    if every or 'chase' in want:
        save(chase(10.5, 3.0), out / 'chase-10m.jpg')
        save(chase(24, 4.8), out / 'chase-24m.jpg')
        save(studio.render([(new, aircraft(new))], (5.5, 3.2, 10.5), (0, .3, -1), 51, (1920, 1080), reheat=1., **look), out / 'chase-turn.jpg')
    if every or 'angles' in want:
        views = [('behind', 0, 6), ('rear quarter, above', 35, 22), ('side', 90, 3), ('front quarter, above', 140, 20), ('front', 180, 3), ('front quarter, below', 215, -24), ('above', 0, 89), ('below', 180, -89)]
        sheet([(n, shot(a, e, 24, (0, .5, -.2), (26 if 20 < a % 180 < 160 else 29) if abs(e) < 80 else 40, (960, 620))) for n, a, e in views], 2, out / 'angles.jpg')
    if every or 'close' in want:
        for k in range(0, len(CLOSE), 4):
            sheet([(label, shot(*v, s=(960, 720), **p)) for label, v, p in CLOSE[k:k + 4]], 2, out / f'close-{k // 4 + 1}.jpg')
    if every or 'gear' in want:
        tiles = [(f'gear {int(g * 100)}%', shot(128, -14, 11, (0, -.2, -.8), 42, (960, 620), gear=g)) for g in (0., .5, 1.)]
        tiles += [(f'nozzle {int(n * 100)}% open', shot(18, 6, 3.4, (0, -.05, 5.95), 32, (960, 620), nozzle=n, reheat=0.)) for n in (0., .5, 1.)]
        tiles += [(f'reheat {int(h * 100)}%', shot(12, 7, 3.4, (0, -.05, 5.95), 32, (960, 620), nozzle=.6 + .4 * h, reheat=h)) for h in (0., .5, 1.)]
        sheet(tiles, 3, out / 'gear-and-nozzles.jpg')
    if every or 'levels' in want:
        tiles = []
        for label, prefix in (('hero', ''), ('middle', 'mid_'), ('far', 'far_')):
            for d in (12, 60):
                tiles.append((f'{label} at {d} m', shot(38, 16, d, (0, .4, 0), 51 if d < 20 else 12, (960, 620), prefix=prefix)))
        sheet([tiles[k] for k in (0, 2, 4, 1, 3, 5)], 3, out / 'levels.jpg')
    if o.before and (every or 'before' in want):
        earlier = Library(Path(o.before), 'typhoon', Path(o.before))
        tiles = []
        small = (960, 540)
        for label, lib in (('before', earlier), ('after', new)):
            fire = lambda h, lib=lib: shot(12, 7, 3.4, (0, -.05, 5.95), 32, small, lib=lib, nozzle=.6 + .4 * h, reheat=h)
            tiles.append([(f'{label}: chase', chase(10.5, 3.0, lib, s=small)),
                          (f'{label}: turn', studio.render([(lib, aircraft(lib))], (5.5, 3.2, 10.5), (0, .3, -1), 51, small, reheat=1., **look)),
                          (f'{label}: nozzles, full reheat', fire(1.)), (f'{label}: nozzles, half reheat', fire(.5)), (f'{label}: nozzles, dry', fire(0.)),
                          (f'{label}: side', shot(90, 3, 24, (0, .5, -.2), 26, small, lib=lib)),
                          (f'{label}: gear down', shot(128, -8, 6.4, (.6, -.7, .4), 40, small, lib=lib, gear=1.))])
        sheet([t for pair in zip(*tiles) for t in pair], 2, out / 'before-and-after.jpg')
    if every or 'markings' in want:
        tiles = []
        for label, new.markings in (('with national markings', True), ('without', False)):
            tiles += [(label, shot(a, e, 24, (0, .5, -.2), 27, (960, 620))) for a, e in ((-60, 30), (90, 6))]
        new.markings = not o.plain
        sheet([tiles[k] for k in (0, 2, 1, 3)], 2, out / 'markings.jpg')
    if every or 'compare' in want:
        old = Library(ROOT / 'assets', 'library', ROOT / 'textures')
        tiles = []
        for a, e in ((30, 16), (90, 4), (0, 89)):
            for label, lib in (('new', new), ('present', old)):
                tiles.append((label, shot(a, e, 24, (0, .5, -.2), 27 if e < 80 else 40, (960, 620), lib=lib)))
        sheet(tiles, 2, out / 'new-beside-old.jpg')


if __name__ == '__main__':
    main()
