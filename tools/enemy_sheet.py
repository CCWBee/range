"""Look at a traffic aircraft without a browser: textured, lit pictures drawn offscreen with OpenGL.

    python tools/enemy_sheet.py mig15 [--set angles,close,player,hit,broken,levels,compare] [--out out/enemies]
    python tools/enemy_sheet.py mig15 --one "azimuth,elevation,distance,x,y,z,fov" --size 1600x900 --out picture.png

Reads the packed files, so what it draws is what a page would load: 16-bit positions, 8-bit normals, the texture set,
and tangents worked out from the screen as three.js does it. Azimuth 0 looks from behind, 90 from the right. The
light is a stand-in: one sun with shadows, a sky that is brighter low down, and a dark wet ground far below.
"""
import argparse
import copy
import importlib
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
uniform int cover; uniform vec3 colour; uniform float metallic; uniform float roughness; uniform float opacity; uniform vec3 glow;
const float PI=3.14159265;''' + SKY + '''
float shade(){ vec3 q=L.xyz/L.w*.5+.5; float s=0.; vec2 t=1./vec2(textureSize(shadow,0));
  for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++) s+=texture(shadow,vec3(q.xy+vec2(i,j)*t*.8,q.z-.0006)); return s/25.; }
vec3 aces(vec3 x){ x*=.62; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){
  vec3 n=normalize(N), v=normalize(eye-P);
  if(!gl_FrontFacing){ if(backs==1){o=vec4(1,0,1,1);return;} discard; }
  vec3 base=colour; float r=roughness, m=metallic, ao=1.;
  float thin=1.; if(hasMap==1){ vec4 q=texture(map,T); base*=pow(q.rgb,vec3(2.2)); if(cover==1) thin=q.a; }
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
  c+=glow*(hasGlow==1?pow(texture(glowMap,T).rgb,vec3(2.2)):vec3(1.));
  float alpha=opacity<1.?clamp(opacity+k.r*1.1+D*G*nl*lit*.2,0.,1.):1.;
  alpha*=thin;
  o=vec4(pow(aces(c),vec3(1./2.2)),alpha);
}'''
BACK = '''#version 330
in vec2 q; out vec4 o; uniform mat4 inverse_view; uniform vec3 eye; uniform vec3 sun; uniform vec3 sunColour; uniform float fill;''' + SKY + '''
vec3 aces(vec3 x){ x*=.62; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){ vec4 a=inverse_view*vec4(q,1,1); vec3 d=normalize(a.xyz/a.w-eye); vec3 c=mix(vec3(.16,.185,.19)*(1.+.8*exp(d.y*9.)),sky(vec3(d.x,max(d.y,.12),d.z),.3)*.92,smoothstep(-.004,.004,d.y)); o=vec4(pow(aces(c),vec3(1./2.2)),1); }'''


class Library:
    """A packed library opened for drawing."""

    def __init__(self, folder, name, textures=None):
        self.name = name
        self.manifest = json.loads((folder / f'{name}.json').read_text(encoding='utf-8'))
        self.parts, self.textures, self.materials = {}, textures or folder, self.manifest['materials']
        for asset, rows in read_v3(self.manifest, (folder / f'{name}.bin').read_bytes()).items():
            self.parts[asset] = []
            for r in rows:
                opened = {'material': r['material'], 'index': r['index'], 'color': r['color'], 'normal': r['normal'].astype('f4') / 127, 'uv': None}
                for key, n, bounds in (('position', 3, 'bounds'), ('uv', 2, 'uvBounds')):
                    if r[key] is not None:
                        lo, hi = np.array(r[bounds][:n]), np.array(r[bounds][n:])
                        opened[key] = (r[key] / 65535. * np.where(hi > lo, hi - lo, 1.) + lo).astype('f4')
                self.parts[asset].append(opened)

    def scorched(self):
        """The same shapes in the burnt skin, lamps out."""
        other = copy.copy(self)
        other.materials = {k: {**d, **self.manifest['scorched'].get(k, {})} for k, d in self.materials.items()}
        return other

    def picture(self, name):
        for ext in ('webp', 'png', 'jpg'):
            f = self.textures / f'{name}.{ext}'
            if f.exists():
                im = Image.open(f)
                return im if im.mode in ('RGB', 'RGBA') else im.convert('RGB')
        return None


def shift(p):
    m = np.eye(4)
    m[:3, 3] = p
    return m


def turned(point, axis, angle):
    a = np.array(axis, float)
    a /= np.linalg.norm(a)
    k = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    m = shift(point)
    m[:3, :3] = np.eye(3) + math.sin(angle) * k + (1 - math.cos(angle)) * k @ k
    return m


def standing(library, level='near', spin=True, broken=0.):
    """[(asset, matrix)] for one level. `broken` metres moves every part that comes away off along its own way, tumbling.
    `carried` in the attachments names parts, such as a propeller, that go wherever another part goes."""
    out, carried = [], library.manifest['attachments'].get('carried', {})
    spin = spin and not (broken and carried)
    for name in library.manifest['levels'][level]:
        part = library.manifest['parts'][name]
        pivot = library.manifest['pivots'].get(name)
        if part['show'] == 'broken' and not broken or part['show'] == ('still' if spin else 'spin'):
            continue
        m = shift(pivot['point']) if pivot else np.eye(4)
        if broken and part.get('away'):
            away = np.array(part['away'], float)
            m = shift(away * broken) @ turned(pivot['point'], np.cross(away, [.3, .5, -.8]), .22 * broken ** .7)
        out.append((name, m))
    placed = dict(out)
    for name in carried if broken else ():
        if name in placed:
            home = library.manifest['pivots'][carried[name]]['point']
            placed[name] = placed[carried[name]] @ shift(np.array(library.manifest['pivots'][name]['point']) - home)
    return list(placed.items())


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
        key = (str(library.textures), name)
        if key not in self.images:
            im = library.picture(name) if name else None
            if im is None:
                self.images[key] = None
            else:
                im = im.transpose(Image.FLIP_TOP_BOTTOM)
                t = self.ctx.texture(im.size, len(im.mode), im.tobytes(), alignment=1)
                t.build_mipmaps()
                t.filter = (self.gl.LINEAR_MIPMAP_LINEAR, self.gl.LINEAR)
                t.anisotropy = 8
                self.images[key] = t
        return self.images[key]

    def mesh(self, library, asset, i):
        key = (str(library.textures), library.name, asset, i)
        if key not in self.buffers:
            p = library.parts[asset][i]
            n = len(p['position'])
            pos = np.asarray(p['position'], 'f4')
            uv = p['uv'] if p.get('uv') is not None else np.zeros((n, 2))
            col = np.asarray(p['color'], 'f4') / 255 if p.get('color') is not None else np.ones((n, 3), 'f4')
            v = self.ctx.buffer(np.column_stack([pos, p['normal'], uv, col[:, :3]]).astype('f4').tobytes())
            ix = self.ctx.buffer(np.asarray(p['index'], 'u4').tobytes())
            self.buffers[key] = (self.ctx.vertex_array(self.program, [(v, '3f 3f 2f 3f', 'position', 'normal', 'uv', 'colour')], ix),
                                 self.ctx.vertex_array(self.dark, [(v, '3f 32x', 'position')], ix))
        return self.buffers[key]

    def render(self, scene, eye, target, fov, size, sun=(-.45, .62, .50), power=3.4, fill=1., clay=False, backs=False, lights=1.):
        """scene: [(library, [(asset, matrix)])]."""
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
        away = np.linalg.norm(eye - target)
        n, fa = max(.1, away * .02), away * 3 + 200
        t = 1 / math.tan(math.radians(fov) / 2)
        proj = np.array([[t * H / W, 0, 0, 0], [0, t, 0, 0], [0, 0, (fa + n) / (n - fa), 2 * fa * n / (n - fa)], [0, 0, -1, 0]])
        vp = proj @ view
        sun = np.array(sun, float)
        sun /= np.linalg.norm(sun)
        lr = np.cross([0, 1, 0], sun)
        lr /= np.linalg.norm(lr)
        lu = np.cross(sun, lr)
        light = np.eye(4)
        corners = np.array([np.abs(p['position']).max(0) + np.abs(m[:3, 3]) for lib, rows in scene for asset, m in rows for p in lib.parts.get(asset, ())])
        reach = float(np.linalg.norm(corners.max(0)))
        light[:3, :3] = np.array([lr / reach, lu / reach, -sun / (reach * 2)])
        light[:3, 3] = 0
        m4 = lambda m: np.asarray(m, 'f4').T.tobytes()
        ctx, gl = self.ctx, self.gl
        items = [(lib, asset, i, m, lib.materials.get(p['material'], {})) for lib, rows in scene for asset, m in rows for i, p in enumerate(lib.parts.get(asset, ()))]
        clear = lambda d: d.get('opacity', 1) < 1 or d.get('transparent', False)
        self.shadows.use()
        self.shadows.clear(depth=1.)
        ctx.enable(gl.DEPTH_TEST)
        ctx.disable(gl.CULL_FACE)
        self.dark['light'].write(m4(light))
        for lib, asset, i, m, d in items:
            if clear(d):
                continue
            self.dark['model'].write(m4(m))
            self.mesh(lib, asset, i)[1].render()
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
            for lib, asset, i, m, d in items:
                if clear(d) != glass:
                    continue
                p['model'].write(m4(m))
                maps = [self.image(lib, d.get(k)) for k in ('map', 'normalMap', 'ormMap', 'emissiveMap')]
                for k, (key, flag) in enumerate((('map', 'hasMap'), ('normalMap', 'hasNormal'), ('ormMap', 'hasOrm'), ('glowMap', 'hasGlow'))):
                    p[flag].value = int(maps[k] is not None)
                    p[key].value = k + 1
                    if maps[k] is not None:
                        maps[k].use(k + 1)
                p['cover'].value = int(bool(d.get('transparent')))
                p['colour'].value = tuple(d.get('colour', (.5, .5, .5)))
                p['metallic'].value, p['roughness'].value = d.get('metallic', 0), d.get('roughness', .7)
                p['opacity'].value = d.get('opacity', 1.)
                p['glow'].value = tuple(np.array(d.get('emissive', (0, 0, 0))) * d.get('emissiveIntensity', 1.) * lights)
                self.mesh(lib, asset, i)[0].render()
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('name')
    ap.add_argument('--folder', default=str(ROOT / 'assets/enemies'))
    ap.add_argument('--set', default='all')
    ap.add_argument('--one', action='append', default=[], help='azimuth,elevation,distance,x,y,z,fov')
    ap.add_argument('--size', default='1600x900')
    ap.add_argument('--out', default=str(ROOT / 'out/enemies'))
    ap.add_argument('--clay', action='store_true')
    ap.add_argument('--backs', action='store_true', help='paint faces seen from behind magenta')
    ap.add_argument('--level', default='near')
    ap.add_argument('--still', action='store_true', help='blades standing, not the blurred disc')
    ap.add_argument('--broken', type=float, default=0., help='metres the parts have moved apart')
    ap.add_argument('--scorched', action='store_true')
    ap.add_argument('--sun', default='', help='x,y,z: where the light comes from')
    ap.add_argument('--before', default='', help='a folder with an earlier build of the same aircraft: draws the two side by side and nothing else')
    ap.add_argument('--close', default='', help='comma separated numbers from the list of close views in the module')
    o = ap.parse_args()
    craft = importlib.import_module('enemy_' + o.name)
    studio, folder, out = Studio(), Path(o.folder), Path(o.out)
    new = Library(folder, o.name)
    char = new.scorched()
    look = dict(clay=o.clay, backs=o.backs, **({'sun': tuple(map(float, o.sun.split(',')))} if o.sun else {}))
    size = tuple(map(int, o.size.split('x')))
    long, span = max(craft.CHECK['length'], craft.CHECK['span']), craft.CHECK['span']
    middle = tuple(craft.MIDDLE)

    def shot(az, el, d, t, fov, s=size, lib=None, level=o.level, spin=not o.still, broken=o.broken, rows=None, **k):
        lib = lib or (char if o.scorched else new)
        return studio.render([(lib, rows or standing(lib, level, spin, broken))], orbit(az, el, d, t), t, fov, s, **{**look, **k})
    if o.one or o.close:
        views = [('', tuple(map(float, v.split(',')))) for v in o.one]
        views = [(n, (a, e, d, (x, y, z), f)) for n, (a, e, d, x, y, z, f) in views] + [craft.CLOSE[int(k)] for k in o.close.split(',') if k]
        sheet([(n, shot(*v)) for n, v in views], 1 if len(views) == 1 else 2, out)
        return
    tile, name = (960, 600), o.name
    if o.before:
        earlier, tiles = Library(Path(o.before), o.name), []
        for n, a, e in (('side', 90, 2), ('front', 180, 3), ('above', 0, 89), ('front quarter', 142, 18), ('rear quarter', 35, 16)):
            tiles += [(f'{n}, {when}', shot(a, e, long * 2.6, middle, 19 if abs(e) < 80 else 27, tile, lib=lib)) for when, lib in (('before', earlier), ('after', new))]
        sheet(tiles, 2, out / f'{name}-before-after.jpg')
        return
    want = o.set.split(',')
    on = lambda n: 'all' in want or n in want
    if on('angles'):
        views = [('behind', 0, 6), ('rear quarter, above', 35, 24), ('side', 90, 3), ('front quarter, above', 142, 20), ('front', 180, 3), ('front quarter, below', 215, -24), ('above', 0, 89), ('below', 180, -89)]
        sheet([(n, shot(a, e, long * 2.6, middle, 19 if abs(e) < 80 else 27, tile)) for n, a, e in views], 2, out / f'{name}-angles.jpg')
    if on('close'):
        for k in range(0, len(craft.CLOSE), 4):
            sheet([(n, shot(*v, s=tile)) for n, v in craft.CLOSE[k:k + 4]], 2, out / f'{name}-close-{k // 4 + 1}.jpg')
    if on('player'):
        # The page's lens is 51 degrees. One screen as it stands, and the middle of it enlarged.
        tiles = []
        for n, a, e in (('300 m, from behind', 12, 4), ('300 m, turning across', 62, -30)):
            im = shot(a, e, 300, middle, 51, (1920, 1080))
            w = max(48, int(span / 300 / math.tan(math.radians(25.5)) * 540 * .75))
            part = im.crop((960 - w, 540 - int(w * .625), 960 + w, 540 + int(w * .625))).resize(tile, Image.LANCZOS)
            tiles += [(n + ', the whole screen', im.resize((960, 540), Image.LANCZOS).crop((0, -30, 960, 570))), (f'its middle, {tile[0] / (2 * w):.1f} times larger', part)]
        sheet(tiles, 2, out / f'{name}-player-300m.jpg')
    if on('hit'):
        away = new.manifest['attachments']['viewing']['hit']
        save(shot(28, 12, away, middle, 51, (1920, 1080)), out / f'{name}-hit-{away}m.jpg')
    if on('broken'):
        b = craft.CHECK.get('apart', 1.2)
        views = [('parts away', 40, 24, new, b), ('scorched, whole', 40, 24, char, 0), ('scorched, parts away', 40, 24, char, b), ('scorched, from ahead and below', 210, -18, char, b)]
        tiles = [(n, shot(a, e, long * 1.75, middle, 31, tile, lib=lib, broken=d)) for n, a, e, lib, d in views]
        tiles += [(n, shot(*v, s=tile, lib=char, broken=b * 1.6)) for n, v in craft.BREAKS]
        sheet(tiles, 2, out / f'{name}-broken.jpg')
    if on('levels'):
        tiles = [(f'{level}, {d:.0f} m', shot(38, 16, d, middle, f, tile, level=level)) for d, f in ((long * 1.5, 45), (long * 6, 12), (300, max(3, span / 300 * 80))) for level in ('near', 'middle', 'far')]
        sheet(tiles, 3, out / f'{name}-levels.jpg')
    if on('compare'):
        before = Library(ROOT / 'assets', 'library', ROOT / 'textures')
        rows = [(a, shift(p)) for a, p in craft.OLD]
        tiles = []
        for a, e in ((30, 16), (150, 12), (90, 4)):
            tiles += [('new', shot(a, e, long * 2.2, middle, 23, tile)), ('in the game now', shot(a, e, long * 2.2, middle, 23, tile, lib=before, rows=rows))]
        sheet(tiles, 2, out / f'{name}-new-beside-old.jpg')


if __name__ == '__main__':
    main()
