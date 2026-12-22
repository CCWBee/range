"""An offscreen night view of the packed town data, for judging it by eye. Simple shading, not the game's.

Everything drawn comes out of rebuild/shared/town, and the window shader is the one described in NOTES.md there.
Needs moderngl; used by shared_town_preview.py.
"""
import gzip
import json
import math

import moderngl
import numpy as np
from PIL import Image
from shapely.geometry import Point

from shapes import clockwise, triangulate
from shared_town_common import OUT, SEA, ground
from shared_town_light import read_table
from shared_town_map import world

COMMON = '''#version 330
uniform mat4 view; uniform vec3 eye;
'''
SKY = '''
vec3 sky(vec3 d) {
  float up = clamp(d.y, 0., 1.), west = .5 + .5 * d.z;
  return mix(mix(vec3(.012, .017, .028), vec3(.046, .027, .020), west), vec3(.004, .007, .016), pow(up, .45));
}
vec3 haze(vec3 c, vec3 at) { float d = distance(at, eye); vec3 v = (at - eye) / d; v.y = 0.; return mix(sky(v), c, exp(-d / 14000.)); }
'''
LAND_V = COMMON + 'in vec3 p; in vec3 n; in vec3 tint; out vec3 at, no, co; void main() { at = p; no = n; co = tint; gl_Position = view * vec4(p, 1.); }'
LAND_F = COMMON + SKY + '''
in vec3 at, no, co; out vec4 o; uniform sampler2D lux; uniform sampler2D warm; uniform vec4 luxBox, warmBox; uniform float pooled;
void main() {
  vec3 n = normalize(no);
  vec3 lamp = texture(lux, (at.xz - luxBox.xy) / luxBox.zw).r * texture(warm, (at.xz - warmBox.xy) / warmBox.zw).rgb;
  vec3 c = co * (sky(vec3(0., 1., 0.)) * (.7 + .5 * n.y) + sky(vec3(0., .1, 1.)) * max(0., .25 + .75 * dot(n, vec3(0., .35, .94))) + lamp / 3.14159 * pooled * max(0., n.y));
  o = vec4(haze(c, at), 1.);
}'''
WALL_V = COMMON + '''in vec3 p; in vec3 n; in vec3 tint; in vec2 place; in vec4 size; in uvec4 a; in uvec4 b; in vec2 heat;
out vec3 at, no, co; out vec2 pl; flat out vec4 sz; flat out uvec4 fa, fb; flat out vec2 he;
void main() { at = p; no = n; co = tint; pl = place; sz = size; fa = a; fb = b; he = heat; gl_Position = view * vec4(p, 1.); }'''
WALL_F = COMMON + SKY + '''
in vec3 at, no, co; in vec2 pl; flat in vec4 sz; flat in uvec4 fa, fb; flat in vec2 he; out vec4 o;
uniform usampler2D storeyLight; uniform vec4 fades; uniform float unit; uniform vec3 ramp[4];
uint hash(uint s, uint a, uint b) { uint h = s ^ (a * 0x85EBCA6Bu) ^ (b * 0xC2B2AE35u); h = (h ^ (h >> 15)) * 0x2C1B3C6Du; h = (h ^ (h >> 12)) * 0x297A2D39u; return h ^ (h >> 15); }
vec3 heat(float t) { t = clamp(t, 0., 1.) * 3.; int i = min(int(t), 2); return mix(ramp[i], ramp[i + 1], t - float(i)); }
void main() {
  // sz: wall, height, columns, storeys. fa: seed, glow, first storey row, spare. fb: lit, level, lit0, level0.
  vec3 light = vec3(0.);
  if (sz.z > 0. && pl.x >= 0. && pl.x < sz.x && pl.y >= 0. && pl.y < sz.y) {
    float bay = sz.x / sz.z, rise = sz.y / sz.w, d = distance(at, eye);
    float s1 = smoothstep(fades.x, fades.y, d), s2 = smoothstep(fades.z, fades.w, d);
    uint column = uint(min(sz.z - 1., floor(pl.x / bay))), storey = uint(min(sz.w - 1., floor(pl.y / rise)));
    float u = pl.x / bay - float(column), v = pl.y / rise - float(storey);
    int row = int(fa.z + storey);
    float band = step(.32, v) * step(v, .8) / .48;
    float waves = float(max(1u, uint(sz.z) >> 2)), phase = float(hash(fa.x, storey, 65536u) & 1023u) / 1024.;
    float broken = 1. + .8 * cos(6.2831853 * (waves * pl.x / sz.x + phase));
    light = heat(he.x) * (s1 * s2 * float(fa.y) / (sz.x * sz.y) + s1 * (1. - s2) * band * broken * float(texelFetch(storeyLight, ivec2(row % 1024, row / 1024), 0).r) / (sz.x * rise));
    uint h = hash(fa.x, storey, column >> 1);
    uint share = storey == 0u ? fb.z : fb.x, level = storey == 0u ? fb.w : fb.y;
    if (s1 < 1. && u >= .3 && u < .7 && v >= .32 && v < .8 && (h & 255u) < share)
      light += (1. - s1) * float(1u + (level * (80u + ((h >> 8) & 127u)) >> 7)) / (bay * .4 * rise * .48) * heat(he.x + he.y * (float((h >> 15) & 255u) / 127.5 - 1.));
  }
  vec3 n = normalize(no);
  vec3 c = co * (.55 * sky(vec3(0., 1., 0.)) + .6 * sky(vec3(0., .1, 1.)) * max(0., .2 + .8 * n.z));
  o = vec4(haze(c + light * unit * WINDOW, at), 1.);
}'''.replace('WINDOW', '.075')
SEA_F = COMMON + SKY + '''
in vec3 at, no, co; out vec4 o;
void main() { vec3 v = normalize(at - eye); float f = .02 + .98 * pow(1. - clamp(-v.y, 0., 1.), 5.); o = vec4(haze(vec3(.004, .009, .014) + sky(vec3(v.x, -v.y, v.z)) * f * .8, at), 1.); }'''
POINT_V = COMMON + '''in vec3 p; in vec3 tint; in float candela; out vec3 co; uniform float tall;
void main() { co = vec3(0.); gl_Position = view * vec4(p, 1.); float d = distance(p, eye); float e = candela / (d * d) * tall;
  // One gaussian of three pixels carries the light; a near lamp spreads instead of clipping.
  float s = clamp(sqrt(e / 1.6), 1., 5.); gl_PointSize = 6. * s; co = tint * e / (s * s) * exp(-d / 14000.); }'''
POINT_F = '#version 330\nin vec3 co; out vec4 o; void main() { vec2 q = gl_PointCoord * 2. - 1.; o = vec4(co * exp(-4.5 * dot(q, q)), 1.); }'
STREAK_V = COMMON + 'in vec3 p; in vec3 tint; in vec2 uv; out vec3 co; out vec2 w; void main() { co = tint; w = uv; gl_Position = view * vec4(p, 1.); }'
STREAK_F = '#version 330\nin vec3 co; in vec2 w; out vec4 o; void main() { o = vec4(co * exp(-3. * w.x * w.x) * pow(max(0., 1. - w.y * w.y), 1.5), 1.); }'


def camera(eye, at, fov, aspect):
    f = np.array(at, float) - eye
    f /= np.linalg.norm(f)
    s = np.cross(f, [0, 1, 0])
    s /= np.linalg.norm(s)
    u = np.cross(s, f)
    m = np.eye(4)
    m[0, :3], m[1, :3], m[2, :3] = s, u, -f
    m[:3, 3] = -m[:3, :3] @ np.array(eye, float)
    near, far = 2., 30000.
    t = 1 / math.tan(math.radians(fov) / 2)
    q = np.array([[t / aspect, 0, 0, 0], [0, t, 0, 0], [0, 0, (far + near) / (near - far), 2 * far * near / (near - far)], [0, 0, -1, 0]])
    return (q @ m).T.astype('f4').tobytes()


def terrain(box, step):
    x, z = np.arange(box[0], box[1], step), np.arange(box[2], box[3], step)
    gx, gz = np.meshgrid(x, z)
    y = ground(np.stack([gx.ravel(), gz.ravel()], -1))[:, 0].reshape(gx.shape).astype(float)
    dy = np.gradient(y, step)
    n = np.stack([-dy[1], np.ones_like(y), -dy[0]], -1)
    noise = np.random.default_rng(3).random(y.shape)[..., None] * .02
    v = np.concatenate([np.stack([gx, y, gz], -1), n, np.array([.075, .085, .055]) + noise], -1).reshape(-1, 9).astype('f4')
    k = np.arange(len(x) * len(z)).reshape(len(z), len(x))
    a, b, c, d = k[:-1, :-1].ravel(), k[:-1, 1:].ravel(), k[1:, :-1].ravel(), k[1:, 1:].ravel()
    return v, np.stack([a, c, b, b, c, d], -1).astype('u4')


def flat_piece(rows, faces, points, tint):
    """Triangles of one flat face each, as plain land vertices."""
    for f in faces:
        q = np.array([points[k] for k in f], float)
        n = np.cross(q[1] - q[0], q[2] - q[0])
        rows += [(*p, *n, *tint) for p in q]


def town(box, landmarks=True):
    """Walls with window data, and roofs, inside a box."""
    w, b = world(), read_table('buildings')
    m = json.loads((OUT / 'town.json').read_text(encoding='utf-8'))
    walls = list(json.loads((OUT / 'districts.json').read_text(encoding='utf-8'))['walls'].values())
    rows, roofs = [], []
    for i, o in enumerate(w.outlines):
        if not (box[0] < b['x'][i] < box[1] and box[2] < b['z'][i] < box[3]):
            continue
        if int(b['flags'][i]) & 16:           # the game's own models stand here
            continue
        near = [w.outlines[j] for j in w.outline_tree.query(o.buffer(.5)) if j != i and w.areas[j] > 10]
        model = landmarks and int(b['flags'][i]) & 8
        base, height = float(b['ground'][i]), float(b['height'][i])
        o = o.simplify(.25)
        for part in getattr(o, 'geoms', [o]):
            p = clockwise(list(part.exterior.coords))
            along, edges = 0., []
            for k in range(len(p)):
                q, r = np.array(p[k]), np.array(p[(k + 1) % len(p)])
                long = np.hypot(*(r - q))
                if long < .05:
                    continue
                out = np.array([(r - q)[1], -(r - q)[0]]) / long
                middle = Point((q + r) / 2 + out * .3)
                shared = any(x.distance(middle) < .15 for x in near)
                edges.append((q, r, out, -1e6 if shared else along, long))
                along += 0 if shared else long
            stretch = float(b['wall'][i]) / along if along else 1
            tint = np.array(walls[int(b['colour'][i])])
            data = (float(b['wall'][i]), height, float(b['columns'][i]), float(b['storeys'][i]), int(b['seed'][i]), int(b['glow'][i]), int(b['first'][i]), 0, int(b['lit'][i]), int(b['level'][i]), int(b['lit0'][i]), int(b['level0'][i]), float(b['warmth'][i]), float(b['spread'][i]))
            for q, r, out, start, long in edges:
                corner = [(q, 0, base - 3), (q, 0, base + height), (r, long, base + height), (r, long, base - 3)]
                lift = .06 if model else 0            # just proud of the landmark's own wall
                v = [((c + out * lift)[0], y, (c + out * lift)[1], out[0], 0, out[1], *tint, (start + s) * stretch, y - base, *data) for c, s, y in corner]
                rows += [v[0], v[1], v[2], v[0], v[2], v[3]]
            if model:
                continue
            slate = (.075, .08, .09) if m['districts']['roofs'][int(b['roof'][i])] != 'low metal' else (.2, .21, .22)
            points = [(x, base + height, z) for x, z in p]
            flat_piece(roofs, triangulate(p), points, slate)
            kind = m['districts']['roofs'][int(b['roof'][i])]
            box_ = part.minimum_rotated_rectangle
            if kind.startswith(('slate', 'tile', 'mansard')) and part.area / box_.area > .72:
                c = np.array(box_.exterior.coords[:4])
                if np.hypot(*(c[1] - c[0])) < np.hypot(*(c[2] - c[1])):
                    c = np.roll(c, -1, 0)
                wide = np.hypot(*(c[2] - c[1]))
                e, t = base + height, base + height + min(4.5, wide * .36)
                hip = (c[1] - c[0]) / np.hypot(*(c[1] - c[0])) * (wide * .45 if 'hip' in kind else .01)
                r0, r1 = (c[0] + c[3]) / 2 + hip, (c[1] + c[2]) / 2 - hip
                v = [(c[0][0], e, c[0][1]), (c[1][0], e, c[1][1]), (c[2][0], e, c[2][1]), (c[3][0], e, c[3][1]), (r0[0], t, r0[1]), (r1[0], t, r1[1])]
                tile = (.16, .07, .045) if kind.startswith('tile') else slate
                faces = [(0, 1, 5), (0, 5, 4), (2, 3, 4), (2, 4, 5), (3, 0, 4), (1, 2, 5)]
                turn = np.cross(np.array(v[1]) - v[0], np.array(v[5]) - v[0])[1] < 0
                flat_piece(roofs, [f[::-1] if turn else f for f in faces], v, tile)
    return rows, roofs


def landmark_rows(sites=None):
    meta = json.loads((OUT / 'landmarks.json').read_text(encoding='utf-8'))
    m = json.loads((OUT / 'town.json').read_text(encoding='utf-8'))['landmarks']
    raw = gzip.decompress((OUT / m['file']).read_bytes())
    v = np.frombuffer(raw, np.dtype([('p', '<f4', 3), ('n', 'i1', 3), ('m', 'u1')]), m['vertices'])
    index = np.frombuffer(raw, '<u2', offset=m['indexOffset'])
    colours = np.array([q['colour'] for q in meta['materials']])
    out = []
    for s in meta['sites']:
        if sites and s['name'] not in sites:
            continue
        k = index[s['firstIndex']:s['firstIndex'] + s['indices']].astype(int) + s['baseVertex']
        out.append(np.concatenate([v['p'][k] + np.array(s['position']), v['n'][k] / 127., colours[v['m'][k]]], 1))
    return np.vstack(out).astype('f4')


WALL_TYPE = np.dtype([('p', '<f4', 3), ('n', '<f4', 3), ('tint', '<f4', 3), ('place', '<f4', 2), ('size', '<f4', 4), ('a', '<u4', 4), ('b', '<u4', 4), ('heat', '<f4', 2)])


class Scene:
    def __init__(self, size):
        self.ctx = moderngl.create_standalone_context()
        self.ctx.enable(moderngl.DEPTH_TEST | moderngl.PROGRAM_POINT_SIZE)
        self.size = size
        hdr = lambda samples: self.ctx.framebuffer([self.ctx.renderbuffer(size, 4, samples=samples, dtype='f2')], self.ctx.depth_renderbuffer(size, samples=samples))
        self.target, self.flat = hdr(4), hdr(0)
        self.land = self.ctx.program(vertex_shader=LAND_V, fragment_shader=LAND_F)
        self.walls = self.ctx.program(vertex_shader=WALL_V, fragment_shader=WALL_F)
        self.sea = self.ctx.program(vertex_shader=LAND_V, fragment_shader=SEA_F)
        self.points = self.ctx.program(vertex_shader=POINT_V, fragment_shader=POINT_F)
        self.streaks = self.ctx.program(vertex_shader=STREAK_V, fragment_shader=STREAK_F)

    def textures(self, light_map, ramp, warm, warm_box):
        lux, m = light_map
        self.lux = self.ctx.texture(lux.shape[::-1], 1, lux.astype('f4').tobytes(), dtype='f4')
        self.warm = self.ctx.texture(warm.shape[1::-1], 3, warm.astype('f4').tobytes(), dtype='f4')
        self.lux.repeat_x = self.lux.repeat_y = self.warm.repeat_x = self.warm.repeat_y = False
        self.boxes = (*m['origin'], lux.shape[1] * m['step'], lux.shape[0] * m['step']), warm_box
        rows = np.frombuffer(gzip.decompress((OUT / 'storeys.bin.gz').read_bytes()), '<u2')
        rows = np.append(rows, np.zeros(-len(rows) % 1024, '<u2'))
        self.rows = self.ctx.texture((1024, len(rows) // 1024), 1, rows.tobytes(), dtype='u2')
        self.rows.filter = moderngl.NEAREST, moderngl.NEAREST
        self.ramp = np.array(ramp, 'f4')

    def draw(self, program, data, layout, names, index=None, mode=moderngl.TRIANGLES, **uniforms):
        for k, v in {'view': self.view, 'eye': self.eye, **uniforms}.items():
            if k in program:
                if isinstance(v, bytes):
                    program[k].write(v)
                else:
                    program[k].value = v
        buffers = [(self.ctx.buffer(data.tobytes()), layout, *names)]
        self.ctx.vertex_array(program, buffers, self.ctx.buffer(index.tobytes()) if index is not None else None, skip_errors=True).render(mode)

    def look(self, eye, at, fov=50):
        self.eye = tuple(map(float, eye))
        self.view = camera(eye, at, fov, self.size[0] / self.size[1])
        self.target.use()
        d = np.array(at, float) - eye
        self.target.clear(.011, .015, .025, 1.)

    def shade(self, data, index=None, pooled=1.):
        self.lux.use(0)
        self.warm.use(1)
        self.draw(self.land, data, '3f 3f 3f', ('p', 'n', 'tint'), index, lux=0, warm=1, luxBox=self.boxes[0], warmBox=self.boxes[1], pooled=pooled)

    def water(self):
        x, z = self.eye[0], self.eye[2]
        q = np.array([(x + a * 25000, SEA, z + b * 25000, 0, 1, 0, 0, 0, 0) for a, b in ((-1, -1), (-1, 1), (1, 1), (-1, -1), (1, 1), (1, -1))], 'f4')
        self.draw(self.sea, q, '3f 3f 3f', ('p', 'n', 'tint'))

    def windows(self, rows, merge, unit):
        data = np.array([(r[0:3], r[3:6], r[6:9], r[9:11], r[11:15], r[15:19], r[19:23], r[23:25]) for r in rows], WALL_TYPE)
        self.rows.use(2)
        self.draw(self.walls, data, '3f 3f 3f 2f 4f 4u4 4u4 2f', ('p', 'n', 'tint', 'place', 'size', 'a', 'b', 'heat'), storeyLight=2, fades=(*merge['panes'], *merge['storeys']), unit=unit, ramp=self.ramp.tobytes())

    def lights(self, p, tint, candela, tall=90.):
        self.ctx.enable(moderngl.BLEND)
        self.ctx.blend_func = moderngl.ONE, moderngl.ONE
        self.target.depth_mask = False
        self.draw(self.points, np.concatenate([p, tint, np.asarray(candela)[:, None]], 1).astype('f4'), '3f 3f 1f', ('p', 'tint', 'candela'), mode=moderngl.POINTS, tall=tall)
        self.target.depth_mask = True
        self.ctx.disable(moderngl.BLEND)

    def reflections(self, s):
        """One quad on the water for each lamp that has a streak for this eye, by the rule of `streakAt`."""
        rows = []
        eye = np.array(self.eye)
        for i in range(len(s['x'])):
            x, z, h = float(s['x'][i]), float(s['z'][i]), float(s['height'][i])
            d = eye[[0, 2]] - (x, z)
            way, up = np.hypot(*d), eye[1] - SEA
            if up <= 0 or way == 0:
                continue
            k = math.floor(math.atan2(d[1], d[0]) / (math.pi / 8) + .5) & 15
            near, far, mirror = float(s['near'][i][k]), float(s['far'][i][k]), h / (h + up) * way
            if not far or near >= way or far < .55 * mirror:
                continue
            at = max(near, min(far, way, mirror))
            u = d / way
            v = np.array([-u[1], u[0]])
            a, b = max(near, .55 * at), min(far, way, at + .9 * min(at, mirror) + 14)
            middle, half = (a + b) / 2, (b - a) / 2
            wide = .8 + way * .0011
            tint = s['colour'][i] * float(s['intensity'][i]) * 2.1e-4 * (.25 + .75 * math.exp(-up / 500))
            q = [(*((np.array([x, z]) + u * (middle + half * t) + v * wide * k)[[0]]), SEA + .15, (np.array([x, z]) + u * (middle + half * t) + v * wide * k)[1], *tint, k, t) for k, t in ((-1, -1), (-1, 1), (1, 1), (-1, -1), (1, 1), (1, -1))]
            rows += q
        if not rows:
            return 0
        self.ctx.enable(moderngl.BLEND)
        self.ctx.blend_func = moderngl.ONE, moderngl.ONE
        self.target.depth_mask = False
        self.draw(self.streaks, np.array(rows, 'f4'), '3f 3f 2f', ('p', 'tint', 'uv'))
        self.target.depth_mask = True
        self.ctx.disable(moderngl.BLEND)
        return len(rows) // 6

    def picture(self):
        self.ctx.copy_framebuffer(self.flat, self.target)
        data = np.frombuffer(self.flat.read(components=3, dtype='f2'), 'f2').reshape(self.size[1], self.size[0], 3)
        return data[::-1].astype('f4')
