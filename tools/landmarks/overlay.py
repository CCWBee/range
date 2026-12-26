"""Lays a place's plan over the satellite picture and the surveyed heights, and draws ours from a photograph's side.

    python tools/landmarks/overlay.py plan NAME [NAME ...] [--at X,Z] [--span METRES] [--ids ID,ID] [--out DIR]
    python tools/landmarks/overlay.py look NAME [NAME ...] --from BEARING,DISTANCE,HEIGHT [--to X,Z,HEIGHT | --turn DEG] [--wide DEG] [--level n|m|f]

NAME is part of a site's name in tools/landmarks/sites; several are drawn in one picture. Distances are real metres, heights
metres above the page's sea, bearings true degrees. North is up in a plan.

`plan` writes four panels: the coast at low water, the coast at high water, the surface heights, and the ground the page
draws. Yellow is the map's outlines, red what our model covers seen from above, blue the edge of the drawn ground at the
sea. It prints how far the outline would have to move to sit best on the picture.
`look` stands a camera BEARING degrees and DISTANCE from the place, as its picture's own side would be named: a camera to the
south of a place has a bearing of 180. It prints where that is in the game, and the size of a metre at the place, so that a
ratio measured in a photograph can be measured in ours. It draws the near level in plain light.

The satellite pictures (Sentinel-2, 10 m) and heights (Copernicus, 30 m, of roofs and tree tops as well as ground) are read
from ../land/out/land-src beside this worktree, or from --data. Nothing is fetched, and the pictures written are for looking at only.
"""
import argparse
import math
import re
import sys
import zlib
from pathlib import Path

import numpy as np
import tifffile
from PIL import Image, ImageDraw, ImageFont
from shapely import contains_xy
from shapely.geometry import LineString, MultiPoint, Polygon
from shapely.ops import unary_union

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from landmarks import ground  # noqa: E402
from landmarks.build import SIDES, sites  # noqa: E402
from landmarks.kit import SEA, bake, mapped  # noqa: E402
from landmarks.look import draw  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
LOW, HIGH = '20260318', '20250405'          # the clear passes with the most and the least shore showing
ANGLE, LON0, LAT0, K = math.radians(82.8), -(2 + 11 / 60 + 44 / 3600), 49 + 12 / 60 + 29 / 3600, .85
C, S = math.cos(ANGLE), math.sin(ANGLE)


# ---- the game's plan, real metres east and north, longitude and latitude, and the satellite's grid
def to_real(x, z):
    """Real metres east and north of the map's origin."""
    x, z = np.asarray(x, float), np.asarray(z, float) + 1100
    return (x * C - z * S) / K, (-x * S - z * C) / K


def to_game(e, n):
    e, n = np.asarray(e, float) * K, np.asarray(n, float) * K
    return e * C - n * S, -e * S - n * C - 1100


def to_degrees(e, n):
    return LON0 + np.asarray(e) / 73000, LAT0 + np.asarray(n) / 111320


def utm(lon, lat):
    """Zone 30 north, by the usual series; good to a few centimetres here."""
    a, f, k0 = 6378137., 1 / 298.257223563, .9996
    e2 = f * (2 - f)
    p, m = np.radians(lat), np.radians(np.asarray(lon) + 3)
    s, c, t = np.sin(p), np.cos(p), np.tan(p) ** 2
    ep, N = e2 / (1 - e2), a / np.sqrt(1 - e2 * s * s)
    q, A = ep * c * c, m * c
    M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * np.sin(2 * p) + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * np.sin(4 * p) - 35 * e2 ** 3 / 3072 * np.sin(6 * p))
    x = 500000 + k0 * N * (A + (1 - t + q) * A ** 3 / 6 + (5 - 18 * t + t * t + 72 * q - 58 * ep) * A ** 5 / 120)
    y = k0 * (M + N * np.tan(p) * (A * A / 2 + (5 - t + 9 * q + 4 * q * q) * A ** 4 / 24 + (61 - 58 * t + t * t + 600 * q - 330 * ep) * A ** 6 / 720))
    return x, y


def sample(a, row, col):
    """Bilinear, with whole numbers at the middle of a square."""
    r, c = np.clip(row, 0, a.shape[0] - 1.001), np.clip(col, 0, a.shape[1] - 1.001)
    i, j = r.astype(int), c.astype(int)
    u, v = r - i, c - j
    return (a[i, j] * (1 - v) + a[i, j + 1] * v) * (1 - u) + (a[i + 1, j] * (1 - v) + a[i + 1, j + 1] * v) * u


class Satellite:
    def __init__(self, folder):
        self.file = np.load(folder / 's2.npz')
        self.box, self.kept = self.file['bounds'], {}

    def band(self, day, name, e, n):
        key = f'{day}_{name}'
        if key not in self.kept:
            self.kept[key] = self.file[key].astype('f4')
        x, y = utm(*to_degrees(e, n))
        return sample(self.kept[key], (self.box[3] - y) / 10 - .5, (x - self.box[0]) / 10 - .5)

    def colour(self, day, e, n):
        a = np.stack([self.band(day, b, e, n) for b in ('B04', 'B03', 'B02')], -1)
        lo, hi = np.percentile(a, 1), np.percentile(a, 99.3)
        return np.clip((a - lo) / (hi - lo), 0, 1) ** .7 * 255


def surface(folder, e, n):
    """Copernicus heights at these places. The file's own compression is undone here: floats cut into planes, each a running sum."""
    lon, lat = to_degrees(e, n)
    with tifffile.TiffFile(folder / 'dem.tif') as t:
        page = t.pages[0]
        (sx, sy, _), tie = page.tags['ModelPixelScaleTag'].value, page.tags['ModelTiepointTag'].value
        col, row = (lon - tie[3]) / sx - .5, (tie[4] - lat) / sy - .5
        c0, r0 = int(col.min()) - 1, int(row.min()) - 1
        out = np.zeros((int(row.max()) + 3 - r0, int(col.max()) + 3 - c0), 'f4')
        h, w = page.tilelength, page.tilewidth
        across = -(-page.imagewidth // w)
        for i in range(r0 // h, (r0 + out.shape[0] - 1) // h + 1):
            for j in range(c0 // w, (c0 + out.shape[1] - 1) // w + 1):
                k = i * across + j
                t.filehandle.seek(page.dataoffsets[k])
                raw = np.frombuffer(zlib.decompress(t.filehandle.read(page.databytecounts[k])), 'u1').reshape(h, w * 4)
                tile = np.cumsum(raw, 1, dtype='u1').reshape(h, 4, w).transpose(0, 2, 1).copy().view('>f4')[..., 0]
                a, b = max(r0, i * h), min(r0 + out.shape[0], i * h + h)
                p, q = max(c0, j * w), min(c0 + out.shape[1], j * w + w)
                out[a - r0:b - r0, p - c0:q - c0] = tile[a - i * h:b - i * h, p - j * w:q - j * w]
    return sample(out, row - r0, col - c0)


def chosen(names):
    want = [n.lower() for n in names]
    got = [s for side in SIDES for s in sites(side) if any(n in s.name.lower() for n in want)]
    assert got, f'no site is named {names}'
    return got


def cover(site):
    """What the model covers from above, near level, only what stands clear of the sea, in the game's plan."""
    shapes = []
    for p in site.parts:
        if 'n' not in p['levels']:
            continue
        q = p['P'][p['T']]
        for t in q[q[:, :, 1].max(1) > .5]:
            shape = Polygon(t[:, [0, 2]] + (site.x, site.z))
            if shape.area > .02:
                shapes.append(shape)
    return unary_union(shapes)


def rings(shape):
    for g in getattr(shape, 'geoms', [shape]):
        if g.geom_type == 'Polygon':
            yield np.array(g.exterior.coords)


def best_move(sat, shape, day, reach=30):
    """The best fit of a shape on the picture: the move, in real metres, for which its inside differs most from the band round it,
    in wetness and in brightness together. None for a shape too small for ten metre squares."""
    shape = Polygon() if shape.is_empty else unary_union([Polygon(np.array(to_real(*r.T)).T).buffer(0) for r in rings(shape)])
    if shape.buffer(-3).area < 600:
        return None
    x0, y0, x1, y1 = shape.bounds
    E, N = np.meshgrid(np.arange(x0 - 26, x1 + 27, 3), np.arange(y0 - 26, y1 + 27, 3))
    within, about = contains_xy(shape, E, N), contains_xy(shape.buffer(24).difference(shape.buffer(6)), E, N)
    e, n = np.r_[E[within], E[about]], np.r_[N[within], N[about]]
    k = within.sum()
    room = np.meshgrid(np.arange(x0 - 60, x1 + 61, 5), np.arange(y0 - 60, y1 + 61, 5))

    def layers(e, n):
        r, g, i = (sat.band(day, b, e, n) for b in ('B04', 'B03', 'B08'))
        return (i - g) / (i + g + 1), np.sqrt(np.maximum(0, r + g))
    scale = [(a.mean(), a.std()) for a in layers(*room)]

    def score(a, b):
        return sum(abs(v[:k].mean() - v[k:].mean()) / s for v, (_, s) in zip(layers(e + a, n + b), scale))
    s, a, b = max((score(a, b), a, b) for a in range(-reach, reach + 1, 2) for b in range(-reach, reach + 1, 2))
    return a, b, s, score(0, 0)


def plan(ask):
    got = chosen(ask.names)
    outlines, ids = [], []
    for s in got:
        ids += [i for i in s.ids] + [int(q) if q.isdigit() else q for w in s.sources for q in re.findall(r'\b\d{7,10}\b', w)]
    ids += [int(i) for i in (ask.ids or '').split(',') if i]
    for i in dict.fromkeys(ids):
        if i in mapped():
            outlines.append(mapped()[i])
    covers = [cover(s) for s in got]
    corners = np.vstack([np.array(c.bounds).reshape(2, 2) for c in covers])
    c = np.array(ask.at) if ask.at else (corners.min(0) + corners.max(0)) / 2
    span = ask.span or max(260, float((corners.max(0) - corners.min(0)).max()) / K * 1.35)
    e0, n0 = to_real(*c)
    size = 900
    g = (np.arange(size) + .5) / size - .5
    E, N = np.meshgrid(e0 + g * span, n0 - g * span)
    X, Z = to_game(E, N)
    sat = Satellite(ask.data)
    dem = surface(ask.data, E, N)
    few = np.linspace(0, size - 1, 150).astype(int)
    page = np.array([[ground.height(X[i, j], Z[i, j]) - SEA for j in few] for i in few])
    page = sample(page, np.arange(size)[:, None] * 149 / (size - 1) + np.zeros((1, size)), np.arange(size)[None] * 149 / (size - 1) + np.zeros((size, 1)))

    def shade(h):
        top = max(12., float(h.max()))
        k = np.clip(h / top, 0, 1)[..., None]
        a = np.where(h[..., None] < .5, [40, 60, 90], (1 - k) * [70, 90, 60] + k * [245, 235, 215])
        return np.where((np.abs(np.gradient(np.floor(h / 5))[0]) + np.abs(np.gradient(np.floor(h / 5))[1]) > 0)[..., None] & (h[..., None] > .5), a * .72, a)
    panels = [('low water', sat.colour(LOW, E, N)), ('high water', sat.colour(HIGH, E, N)), (f'surface heights, lines each 5 m, top {dem.max():.0f} m', shade(dem)), (f'the drawn ground, lines each 5 m, top {page.max():.0f} m', shade(page))]
    font = ImageFont.load_default(20)
    put = lambda q: [(float((a - e0) / span + .5) * size, float(.5 - (b - n0) / span) * size) for a, b in zip(*to_real(*np.array(q).T))]
    sheet = Image.new('RGB', (size * 2, size * 2))
    shore = np.abs(np.gradient((page > 0).astype(float))[0]) + np.abs(np.gradient((page > 0).astype(float))[1]) > 0
    for k, (name, a) in enumerate(panels):
        a = np.array(a, float)
        a[shore] = (60, 130, 255)
        im = Image.fromarray(np.clip(a, 0, 255).astype('u1'))
        d = ImageDraw.Draw(im)
        for q in covers:
            for r in rings(q):
                d.line(put(r), fill=(255, 60, 50), width=2)
        for q in outlines:
            d.line(put(q), fill=(255, 225, 40), width=2)
        bar = 10 ** math.floor(math.log10(span / 3))
        bar *= 2 if bar * 2 < span / 3 else 1
        d.line([(30, size - 30), (30 + bar / span * size, size - 30)], fill=(255, 255, 255), width=5)
        d.text((32, size - 62), f'{bar} m', font=font, fill=(255, 255, 255))
        d.text((20, 14), name, font=font, fill=(255, 255, 255), stroke_width=2, stroke_fill=(0, 0, 0))
        sheet.paste(im, (k % 2 * size, k // 2 * size))
    ask.out.mkdir(parents=True, exist_ok=True)
    path = ask.out / f"plan_{'_'.join(n.lower().replace(' ', '_') for n in ask.names)}.jpg"
    sheet.save(path, quality=90)
    print('drawn', path, f'span {span:.0f} m, middle ({c[0]:.0f}, {c[1]:.0f})')
    for s, q in zip(got, covers):
        i, j = (np.clip(((np.array(v)) * size).astype(int), 0, size - 1) for v in (.5 - (to_real(s.x, s.z)[1] - n0) / span, .5 + (to_real(s.x, s.z)[0] - e0) / span))
        box = MultiPoint(np.vstack([np.array(to_real(*r.T)).T for r in rings(q)])).minimum_rotated_rectangle
        b = np.array(box.exterior.coords)
        l, w = np.hypot(*(b[1] - b[0])), np.hypot(*(b[2] - b[1]))
        print(f'{s.name}: middle ({s.x:.0f}, {s.z:.0f}); covers {max(l, w):.0f} x {min(l, w):.0f} real metres; surface there {dem[i, j]:.1f} m, drawn ground {page[i, j]:.1f} m')
    outer = unary_union([Polygon(q).buffer(0) if np.allclose(q[0], q[-1]) else LineString(q).buffer(5) for q in outlines]) if outlines else Polygon()
    for what, shape in (('the map', outer), ('our model', unary_union(covers))):
        for day, tide in ((LOW, 'low'), (HIGH, 'high')):
            m = best_move(sat, shape, day)
            if m:
                a, b, s, was = m
                note = ', at the end of the search, so it has found something else' if 30 in (abs(a), abs(b)) else ''
                print(f'{tide} water: {what} sits best moved {a:+d} m east, {b:+d} m north ({s:.2f}, unmoved {was:.2f}){note}')
            else:
                print(f'{tide} water: {what} is too small for ten metre squares')


def look(ask):
    got = chosen(ask.names)
    c = np.array(ask.to[:2] if ask.to else (got[0].x, got[0].z), float)
    aim = ask.to[2] if ask.to else 12.
    bearing, far, high = ask.where
    e, n = to_real(*c)
    b = math.radians(bearing)
    x, z = (float(v) for v in to_game(e + far * math.sin(b), n + far * math.cos(b)))
    # The plan is drawn at .85 of life and heights at full size, so a picture of the game is .85 as wide for its height as a photograph.
    # The camera stands at .85 of its distance and plan sizes shrink with it: heights would come out 1/.85 too tall, so they are put back.
    # `--game` leaves them as a player sees them.
    tall = 1. if ask.game else K
    eye, at = np.array([x, high * tall, z]), np.array([c[0], aim * tall, c[1]])
    f = at - eye
    f /= np.linalg.norm(f)
    s = np.array([-f[2], 0, f[0]]) / math.hypot(f[0], f[2])
    if ask.turn:
        t = math.radians(ask.turn)
        f = f * math.cos(t) + s * math.sin(t)
        s = np.array([-f[2], 0, f[0]]) / math.hypot(f[0], f[2])
    up = np.cross(s, f)
    w, h = ask.size
    zoom = w / 2 / math.tan(math.radians(ask.wide) / 2)
    P, Q = [], []
    light = np.array([.35, .8, -.45])
    if abs(light @ f) > .5:
        light = np.array([f[2] * .5 - f[0] * .4, .75, -f[0] * .5 - f[2] * .4])
    for site in got:
        m = bake(site, 20)
        T = m['T'][np.array([ask.level in v for v in m['L']], bool)]
        tone = m['K'][:, 1:4] * np.where(m['K'][:, :1] == 2, .16, 1)
        col = tone * ((.45 + .55 * np.clip(m['N'] @ light, 0, 1)) * m['sky'] * 1.7)[:, None] + tone * (m['K'][:, 4:5] > 0) * .5
        P.append((m['P'] + (site.x, 0, site.z))[T])
        Q.append(col[T])
    # The ground round about, as far as the camera and as far again.
    r = ask.ground or min(1400., 1.3 * far * K)
    g = np.linspace(-r, r, 150)
    G = np.array([[(c[0] + a, max(0., ground.height(c[0] + a, c[1] + v) - SEA), c[1] + v) for v in g] for a in g])
    q = np.concatenate([np.stack([G[:-1, :-1], G[:-1, 1:], G[1:, 1:]], 2).reshape(-1, 3, 3), np.stack([G[:-1, :-1], G[1:, 1:], G[1:, :-1]], 2).reshape(-1, 3, 3)])
    P.append(q)
    Q.append(np.where(q[:, :, 1:2].max(1, keepdims=True) > .05, [[[.09, .10, .05]]], [[[.10, .13, .16]]]) * np.ones((1, 3, 1)))
    X, Q = np.concatenate(P) * (1, tall, 1) - eye, np.concatenate(Q)
    d = X @ f
    with np.errstate(all='ignore'):
        A = np.stack([w / 2 + X @ s / d * zoom, h / 2 - X @ up / d * zoom, d], 2)
    depth, image = np.zeros((h, w)), np.tile(np.array([.42, .46, .52]), (h, w, 1))
    draw(A, Q, depth, image)
    ask.out.mkdir(parents=True, exist_ok=True)
    path = ask.out / f"{ask.save or f'look_{got[0].name.lower().replace(chr(32), chr(95))}_{bearing:.0f}'}.png"
    Image.fromarray((np.clip(image, 0, 1) ** (1 / 2.2) * 255).astype('u1')).save(path)
    near = float(np.linalg.norm(at - eye)) / K
    print(f'drawn {path}: camera ({x:.0f}, {z:.0f}) {high:.0f} m up, looking {(bearing + 180 + (ask.turn or 0)) % 360:.0f} degrees; a real metre at the place is {zoom / near:.3f} pixels, up and across')


if __name__ == '__main__':
    numbers = lambda text: [float(v) for v in text.split(',')]
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument('what', choices=('plan', 'look'))
    ask.add_argument('names', nargs='+')
    ask.add_argument('--data', type=Path, default=ROOT.parent / 'land/out/land-src')
    ask.add_argument('--out', type=Path, default=ROOT / 'out/overlay')
    ask.add_argument('--at', type=numbers, help='middle of the plan, in the game')
    ask.add_argument('--span', type=float, help='how wide the plan is, in real metres')
    ask.add_argument('--ids', help='more map ids to outline')
    ask.add_argument('--from', dest='where', type=numbers, help='bearing of the camera from the place, distance, height')
    ask.add_argument('--to', type=numbers, help='what it looks at, in the game: x, z, height')
    ask.add_argument('--turn', type=float, help='turned this far to the right of it')
    ask.add_argument('--wide', type=float, default=30.)
    ask.add_argument('--size', type=lambda t: [int(v) for v in t.split('x')], default=[1400, 800])
    ask.add_argument('--level', default='n')
    ask.add_argument('--ground', type=float, help='how far the ground is drawn round the place')
    ask.add_argument('--game', action='store_true', help='heights as a player sees them, not put back to a photograph\'s proportion')
    ask.add_argument('--save', help='name for the picture')
    ask = ask.parse_args()
    assert ask.what == 'plan' or ask.where, 'look needs --from'
    (plan if ask.what == 'plan' else look)(ask)
