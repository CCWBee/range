"""The walled harbour and the roads as the page needs them close to.
harbour.bin: a count of corners and of indices, then x, y, z as floats, then normal and kind as four signed bytes, then the
indices. Kinds: 0 wall, 1 quay, 2 coping, 3 pontoon.
lanes.webp: for every point near a road, how far it is across it (red, signed, a tenth of a metre a step about 128), and how
wide the road is (green, a tenth of a metre). Tracks, footpaths and narrow cycle ways are left to the painted ground: the page draws
what is in here as one solid strip, and they are two worn lines with grass between.
Run after picture_land.py: python tools/picture_harbour.py BAKE OUT"""
import sys, os, json, gzip, struct, tempfile
os.environ['NUMBA_CACHE_DIR'] = os.path.join(tempfile.gettempdir(), 'picture_harbour')
import numpy as np, cv2, shapely
from PIL import Image
from shapely.geometry import Polygon, LineString, box
from shapely.ops import polygonize, unary_union
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from picture_land import World, SEA, QUAY
BAKE, OUT = sys.argv[1], sys.argv[2]; w = World(BAKE)

land = json.load(gzip.open('rebuild/shared/town/extract.json.gz'))['land']; zone = box(2872, -6135, 3970, -5452)
lines, solid, floats, decks = [zone.exterior], [], [], []
for f in land:
    t, p = f['t'], f['p'];
    if isinstance(p[0][0], list): p = p[0]
    a = np.array(p)
    if a[:, 0].max() < 2850 or a[:, 0].min() > 4000 or a[:, 1].max() < -6200 or a[:, 1].min() > -5400: continue
    if t.get('natural') == 'coastline' or t.get('leisure') == 'marina': lines.append(LineString(p + [p[0]] if f['closed'] else p))
    if t.get('man_made') == 'pier' and f['closed'] and len(p) > 3: (floats if t.get('floating') == 'yes' else solid).append(Polygon(p).buffer(0))
    if t.get('man_made') == 'breakwater' and f['closed']: solid.append(Polygon(p).buffer(0))
    if t.get('man_made') == 'pier' and not f['closed']: decks.append(LineString(p).buffer(1.25, cap_style='flat', join_style='mitre'))
for q in polygonize(unary_union(lines)):
    if not zone.buffer(1).contains(q) or q.area < 20: continue
    m = q.representative_point(); g = [m] + [k for k in (shapely.Point(*c) for c in np.random.default_rng(3).uniform(q.bounds[:2], q.bounds[2:], (60, 2))) if q.contains(k)]
    sd = [w.sample(w.sd, np.array([[k.x]]), np.array([[k.y]]))[0, 0] for k in g]
    if np.mean(np.array(sd) > 0) > .5: solid.append(q)
solid = unary_union([s.buffer(.05) for s in solid]).intersection(zone).buffer(-.05).simplify(.15)
polys = [g for g in getattr(solid, 'geoms', [solid]) if g.geom_type == 'Polygon' and g.area > 30]
P, N, X = [], [], []
def quad(a, b, y0, y1, n, k):
    s = len(P); P.extend([(a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1])]); N.extend([(*n, k)] * 4); X.extend([s, s + 1, s + 2, s, s + 2, s + 3])
def sides(g, y0, y1, k):
    for ring in (g.exterior, *g.interiors):
        c = np.array(ring.coords); out = shapely.is_ccw(ring) != (ring is not g.exterior)
        for a, b in zip(c[:-1], c[1:]):
            d = b - a; l = np.hypot(*d)
            if l < .05: continue
            m = (a + b) / 2
            n = np.array([d[1], -d[0]]) / l
            if g.buffer(.001).contains(shapely.Point(*(m + n * .05))): n = -n
            for i in range(max(1, int(l / 40))):
                e = max(1, int(l / 40)); quad(a + d * i / e, a + d * (i + 1) / e, y0, y1, (n[0], 0, n[1]), k)
def top(g, y, k):
    for t in shapely.constrained_delaunay_triangles(g).geoms:
        c = np.array(t.exterior.coords)[:3]; s = len(P); P.extend([(a[0], y, a[1]) for a in c]); N.extend([(0, 1, 0, k)] * 3); X.extend([s, s + 1, s + 2])
def each(g): return [q for q in getattr(g, 'geoms', [g]) if q.geom_type == 'Polygon' and q.area > .05]
for g in polys:
    sides(g, SEA - 3, QUAY + .06, 0)
    edge = g.boundary.difference(zone.exterior.buffer(.4))
    for q in each(g.intersection(edge.buffer(29))): top(q, QUAY + .06, 1)
    for q in each(g.intersection(edge.buffer(.75, join_style='mitre'))): sides(q, QUAY, QUAY + .34, 2); top(q, QUAY + .34, 2)
for q in each(unary_union(decks + floats).difference(solid.buffer(.3))): sides(q, SEA - .3, SEA + .55, 3); top(q, SEA + .55, 3)
p = np.array(P, '<f4'); n = np.round(np.array(N, 'f8') * [127, 127, 127, 1]).astype('i1'); x = np.array(X, '<u4')
open(f'{OUT}/harbour.bin', 'wb').write(struct.pack('<II', len(p), len(x)) + p.tobytes() + n.tobytes() + x.tobytes()); print('harbour', len(p), 'corners', len(x) // 3, 'triangles', len(polys), 'pieces')

# --- roads: each drawn from its widest reach inwards, so that the nearest line has the last word
x0, z0, px, W, H = -2700.0, -2700.0, 1.6, 4096, 3840; best = np.full((H, W), 1e9, 'f4'); side = np.zeros((H, W), 'f4'); wide = np.zeros((H, W), 'u1')
for pts, width, track in w.v['roads']:
    if track or width < 3: continue
    pts = np.asarray(pts, 'f8'); reach = width / 2 + 4
    for a, b in zip(pts[:-1], pts[1:]):
        lo, hi = np.minimum(a, b) - reach, np.maximum(a, b) + reach; i0, j0 = int((lo[0] - x0) / px), int((lo[1] - z0) / px); i1, j1 = int((hi[0] - x0) / px) + 2, int((hi[1] - z0) / px) + 2
        i0, j0, i1, j1 = max(i0, 0), max(j0, 0), min(i1, W), min(j1, H)
        if i0 >= i1 or j0 >= j1: continue
        xs, zs = np.meshgrid(x0 + (np.arange(i0, i1) + .5) * px, z0 + (np.arange(j0, j1) + .5) * px); d = b - a; q = max(d @ d, 1e-9)
        t = np.clip(((xs - a[0]) * d[0] + (zs - a[1]) * d[1]) / q, 0, 1); ex, ez = xs - a[0] - t * d[0], zs - a[1] - t * d[1]; r = np.hypot(ex, ez); s = np.where(ex * d[1] - ez * d[0] > 0, 1, -1)
        v = (best[j0:j1, i0:i1], side[j0:j1, i0:i1], wide[j0:j1, i0:i1]); k = (r < reach) & (r - width / 2 < v[0])
        v[0][k] = (r - width / 2)[k]; v[1][k] = (r * s)[k]; v[2][k] = min(127, round(width * 10))
im = np.zeros((H, W, 3), 'u1'); im[..., 0] = np.where(wide > 0, np.clip(np.round(side * 10 + 128), 1, 255), 0); im[..., 1] = wide
Image.fromarray(im).save(f'{OUT}/lanes.webp', lossless=True, method=6); print('lanes', os.path.getsize(f'{OUT}/lanes.webp'))
