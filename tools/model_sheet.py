"""Contact sheet of packed library assets, one tile per asset and view, for a look before and after.

    python tools/model_sheet.py --out sheet.png [--library assets/library.json] [--size 480]
        --tile "label|asset[,asset...]|azimuth,elevation[,zoom]" [--tile ...]
        [--columns 4] [--textures textures]

Draws the version 3 library itself, the bytes the page loads, with an offscreen OpenGL context: a key
light, a sky fill and the vertex colour, and with --textures the materials' colour, bump and orm sheets. A face seen from behind is painted magenta, so a
hole or a flipped face cannot hide. Azimuth 0 looks along -Z (at the tail of an aircraft), 90 along -X;
zoom above 1 moves in. `label|...|az,el,zoom,x,y,z` frames that point instead of the bounds' centre.
Needs numpy, Pillow and moderngl.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import moderngl
import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pack_library import read_v3  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
VERTEX = '''#version 330
uniform mat4 mvp; in vec3 p; in vec3 n; in vec3 c; out vec3 vn; out vec3 vc;
void main(){gl_Position=mvp*vec4(p,1.);vn=n;vc=c;}'''
FRAGMENT = '''#version 330
uniform vec3 key; in vec3 vn; in vec3 vc; out vec4 o;
void main(){vec3 n=normalize(vn);if(!gl_FrontFacing){o=vec4(1.,0.,.8,1.);return;}
 float d=max(dot(n,key),0.);vec3 l=vec3(.78,.72,.64)*d+mix(vec3(.14,.13,.12),vec3(.32,.35,.4),n.y*.5+.5);
 o=vec4(pow(clamp(vc*l,0.,1.),vec3(1./2.2)),1.);}'''
PAINTED = '''#version 330
uniform mat4 mvp; in vec3 p; in vec3 n; in vec3 c; in vec2 t; out vec3 vn; out vec3 vc; out vec2 vt; out vec3 vp;
void main(){gl_Position=mvp*vec4(p,1.);vn=n;vc=c;vt=t;vp=p;}'''
SHADED = '''#version 330
uniform vec3 key, away; uniform sampler2D map, bump, orm; uniform vec4 has; uniform vec2 plain;
in vec3 vn; in vec3 vc; in vec2 vt; in vec3 vp; out vec4 o;
void main(){vec3 n=normalize(vn);if(!gl_FrontFacing){o=vec4(1.,0.,.8,1.);return;}
 vec3 a=vc;if(has.x>0.)a*=pow(texture(map,vt).rgb,vec3(2.2));
 if(has.y>0.){vec3 x=dFdx(vp),y=dFdy(vp);float h=texture(bump,vt).r;
  float hx=(texture(bump,vt+dFdx(vt)).r-h)*has.y,hy=(texture(bump,vt+dFdy(vt)).r-h)*has.y;
  vec3 r1=cross(y,n),r2=cross(n,x);float d=dot(x,r1);n=normalize(abs(d)*n-sign(d)*(hx*r1+hy*r2));}
 vec3 m=vec3(1.,plain);if(has.z>0.)m=texture(orm,vt).rgb;
 float d=max(dot(n,key),0.);vec3 h=normalize(key+away);float e=2./pow(max(m.g,.08),4.);
 vec3 f=mix(vec3(.04),a,m.b);vec3 sky=mix(vec3(.14,.13,.12),vec3(.32,.35,.4),n.y*.5+.5)*m.r;
 vec3 shine=reflect(-away,n);sky*=1.;
 vec3 l=a*(1.-m.b)*(vec3(.78,.72,.64)*d+sky)+f*(vec3(.78,.72,.64)*pow(max(dot(n,h),0.),e)*(e+2.)/8.*d
  +mix(vec3(.16,.15,.13),vec3(.5,.56,.64),smoothstep(-.2,.5,shine.y))*m.r*(1.+4.*pow(1.-max(dot(n,away),0.),5.))*(1.2-m.g));
 o=vec4(pow(clamp(l,0.,1.),vec3(1./2.2)),1.);}'''


class Skins:
    """The sheets the manifest's materials name, on the card as they are asked for."""

    def __init__(self, ctx, folder):
        self.ctx, self.folder, self.held = ctx, Path(folder), {}
        self.program = ctx.program(vertex_shader=PAINTED, fragment_shader=SHADED)

    def sheet(self, stem):
        if stem not in self.held:
            path = next((self.folder / (stem + e) for e in ('.png', '.jpg') if (self.folder / (stem + e)).exists()), None)
            image = Image.open(path).convert('RGB').transpose(Image.FLIP_TOP_BOTTOM) if path else Image.new('RGB', (1, 1), (255, 255, 255))
            t = self.ctx.texture(image.size, 3, image.tobytes(), alignment=1)
            t.build_mipmaps()
            t.filter, t.anisotropy = (moderngl.LINEAR_MIPMAP_LINEAR, moderngl.LINEAR), 8
            self.held[stem] = t
        return self.held[stem]

    def draw(self, groups, mvp, key, away):
        p = self.program
        p['mvp'].write(mvp)
        p['key'].value, p['away'].value = key, tuple(away)
        for i, name in enumerate(('map', 'bump', 'orm')):
            p[name].value = i
        for material, data in groups:
            stems = [material.get(k) for k in ('map', 'bumpMap', 'ormMap')]
            for i, stem in enumerate(stems):
                if stem:
                    self.sheet(stem).use(i)
            p['has'].value = (1. if stems[0] else 0., material.get('bumpScale', .018) if stems[1] else 0., 1. if stems[2] else 0., 0.)
            p['plain'].value = (material.get('roughness', .7), material.get('metallic', 0))
            buffer = self.ctx.buffer(data.tobytes())
            self.ctx.vertex_array(p, [(buffer, '3f 3f 3f 2f', 'p', 'n', 'c', 't')]).render()
            buffer.release()


def painted(library, assets):
    """[(material, flat position, normal, colour and uv array)] of the named assets."""
    manifest, out = library['manifest'], []
    for name in assets:
        for part in library['assets'][name]:
            data = triangles({'manifest': manifest, 'assets': {name: [part]}}, [name])
            lo, hi = np.array(part['uvBounds'][:2]), np.array(part['uvBounds'][2:])
            uv = lo + part['uv'] / 65535 * (hi - lo) if part.get('uv') is not None else np.zeros((len(part['position']), 2))
            material = manifest['materials'][part['material']]
            out.append((material, np.hstack([data, uv[part['index']] * (material.get('uvScale') or 1)]).astype('f4')))
    return out


def triangles(library, assets):
    """Flat position, normal and colour arrays of the named assets, three vertices a triangle."""
    manifest = library['manifest']
    out = []
    for name in assets:
        # Hinged parts are packed about their pivot.
        at = np.array(manifest['pivots'].get(name, {}).get('point', [0, 0, 0]))
        for part in library['assets'][name]:
            lo, hi = np.array(part['bounds'][:3]), np.array(part['bounds'][3:])
            p = at + lo + part['position'] / 65535 * np.where(hi > lo, hi - lo, 1.0)
            tint = np.array(manifest['materials'][part['material']]['colour'])
            shade = part['color'] / 255 if part['color'] is not None else np.ones((len(p), 3))
            block = np.hstack([p, part['normal'] / 127, shade * tint])
            out.append(block[part['index']])
    return np.vstack(out).astype('f4')


def look(eye, at):
    f = at - eye
    f /= np.linalg.norm(f)
    s = np.cross(f, [0, 1, 0])
    s /= np.linalg.norm(s)
    u = np.cross(s, f)
    m = np.eye(4)
    m[0, :3], m[1, :3], m[2, :3] = s, u, -f
    m[:3, 3] = -m[:3, :3] @ eye
    return m


def tile(ctx, program, data, view, size, skins=None, groups=None):
    azimuth, elevation, *rest = view
    zoom = rest[0] if rest else 1.0
    p = data[:, :3]
    a, e = math.radians(azimuth), math.radians(elevation)
    away = np.array([math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)])
    # Parallel projection, so a proportion can be read off the tile; fitted to what the view shows.
    centre = (p.min(0) + p.max(0)) / 2
    radius = float(np.linalg.norm(p - centre, axis=1).max()) + 1
    view_matrix = look(centre + away * radius * 2, centre)
    seen = p @ view_matrix[:3, :3].T + view_matrix[:3, 3]
    lo, hi = seen.min(0), seen.max(0)
    middle = (lo + hi) / 2
    if len(rest) >= 4:
        middle = view_matrix[:3, :3] @ np.array(rest[1:4]) + view_matrix[:3, 3]
    half = max((hi - lo)[:2]) / 2 * 1.06 / zoom
    near, far = -hi[2] - 1, -lo[2] + 1
    projection = np.array([[1 / half, 0, 0, -middle[0] / half], [0, 1 / half, 0, -middle[1] / half],
                           [0, 0, -2 / (far - near), -(far + near) / (far - near)], [0, 0, 0, 1]])
    program['mvp'].write((projection @ view_matrix).T.astype('f4').tobytes())
    ka, ke = a - math.radians(50), math.radians(38)
    key = (math.sin(ka) * math.cos(ke), math.sin(ke), math.cos(ka) * math.cos(ke))
    program['key'].value = key
    samples = min(4, ctx.max_samples)
    target = ctx.framebuffer([ctx.renderbuffer((size, size), samples=samples)], ctx.depth_renderbuffer((size, size), samples=samples))
    resolved = ctx.framebuffer([ctx.renderbuffer((size, size))])
    target.use()
    ctx.clear(.62, .68, .74)
    buffer = ctx.buffer(data.tobytes())
    if skins:
        skins.draw(groups, (projection @ view_matrix).T.astype('f4').tobytes(), key, away)
    else:
        ctx.vertex_array(program, [(buffer, '3f 3f 3f', 'p', 'n', 'c')]).render()
    ctx.copy_framebuffer(resolved, target)
    image = Image.frombytes('RGB', (size, size), resolved.read(components=3)).transpose(Image.FLIP_TOP_BOTTOM)
    for thing in (buffer, target, resolved):
        thing.release()
    return image


def open_library(path):
    path = Path(path)
    manifest = json.loads(path.read_text(encoding='utf-8'))
    return {'manifest': manifest, 'assets': read_v3(manifest, path.with_suffix('.bin').read_bytes())}


def sheet(rows, out, size=480, columns=4, textures=None):
    """rows: (label, flat triangle array, view[, painted groups])."""
    ctx = moderngl.create_standalone_context()
    ctx.enable(moderngl.DEPTH_TEST)
    program = ctx.program(vertex_shader=VERTEX, fragment_shader=FRAGMENT)
    columns = min(columns, len(rows))
    page = Image.new('RGB', (columns * size, math.ceil(len(rows) / columns) * (size + 22)), (24, 28, 32))
    draw = ImageDraw.Draw(page)
    try:
        font = ImageFont.truetype('arial.ttf', 15)
    except OSError:
        font = None
    skins = Skins(ctx, textures) if textures else None
    for i, (label, data, view, *groups) in enumerate(rows):
        x, y = i % columns * size, i // columns * (size + 22)
        page.paste(tile(ctx, program, data, view, size, skins, *groups), (x, y + 22))
        draw.text((x + 6, y + 3), f'{label}  ({len(data) // 3} triangles)', fill=(230, 232, 234), font=font)
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    page.save(out, **({'quality': 88} if str(out).endswith('.jpg') else {}))
    print(out, page.size, Path(out).stat().st_size)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--library', default=str(ROOT / 'assets/library.json'))
    parser.add_argument('--out', required=True)
    parser.add_argument('--size', type=int, default=480)
    parser.add_argument('--columns', type=int, default=4)
    parser.add_argument('--textures', help='a folder of texture sheets to draw the materials with')
    parser.add_argument('--tile', action='append', required=True)
    options = parser.parse_args()
    library = open_library(options.library)
    rows = []
    for text in options.tile:
        label, names, view = text.split('|')
        names = names.split(',')
        rows.append((label, triangles(library, names), [float(v) for v in view.split(',')], *([painted(library, names)] if options.textures else [])))
    sheet(rows, options.out, options.size, options.columns, options.textures)


if __name__ == '__main__':
    main()
