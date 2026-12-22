"""The island's parcels, hedges, roads and roofs as plain arrays for the land painter: mapped land cover is
cut into fields of a believable size, the unmapped rest is classed by where it lies, and every field edge
becomes a hedge. Also writes the tree, building and field data the page loads.
Run: python tools/picture_vectors.py OUTDIR"""
import json, pickle, sys, time
import numpy as np, cv2
from shapely.geometry import Polygon, LineString, box, MultiPolygon
from shapely.ops import unary_union, split, linemerge
from shapely import STRtree, make_valid
from shapely.affinity import translate

OUT = sys.argv[1] if len(sys.argv) > 1 else 'out/bake'
SEA = -82.6
def js(p):
    s = open(p, encoding='utf8').read(); return json.loads(s[s.index('= ') + 2:].strip().rstrip(';'))
rng = np.random.default_rng(20)
N = 4097; STEP = 20000 / 4096
h = np.fromfile(OUT + '/h.f32', '<f4').reshape(N, N); sd = np.fromfile(OUT + '/s.f32', '<f4').reshape(N, N)
def at(a, x, z): return float(a[int(np.clip(round((z + 14000) / STEP), 0, N - 1)), int(np.clip(round((x + 7000) / STEP), 0, N - 1))])
def polys(g):
    g = make_valid(g) if not g.is_valid else g
    if g.geom_type == 'Polygon': return [g] if g.area > 1 else []
    return [q for p in getattr(g, 'geoms', []) for q in polys(p)]

t0 = time.time()
R = js('src/roads.js'); L = js('src/landcover.js'); A = js('src/airport.js'); F = json.load(open('assets/settlement.json'))['features']
B = json.load(open('assets/landmarks.json'))
WIDTH = dict(primary=8.5, trunk=9, secondary=7, tertiary=6, unclassified=4.6, residential=5.2, living_street=4.5, service=3.4,
             track=2.8, pedestrian=5, cycleway=2.4, footway=1.6, path=1.3, bridleway=1.5, steps=1.4)
roads = []
for r in R:
    w = WIDTH.get(r['kind'], 4)
    if len(r['points']) > 1: roads.append((np.array(r['points'], 'f8'), w, 1 if r['kind'] in ('track', 'footway', 'path', 'bridleway', 'steps') else 0))
main = [LineString(p).buffer(w / 2 + 1.6, cap_style=2) for p, w, k in roads if w >= 3.4]
pave = unary_union([Polygon(p['points'], p['holes']).buffer(0) for p in A['pavement']])
airfield = pave.buffer(110).buffer(-30)
builds = [Polygon(f['points']).buffer(0) for f in F if f['kind'] == 'building' and len(f['points']) > 2]
town = unary_union([b.buffer(20) for b in builds]).buffer(-6)
# Land from the drawn heights, so the fields stop where the ground does.
mask = ((h > SEA + 1.2) & ~(sd < 0)).astype('u1')
cs, hier = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
land = unary_union([Polygon(c[:, 0] * STEP + [-7000, -14000]).buffer(0).simplify(3) for c in cs if len(c) > 30])
print('land', round(land.area / 1e6, 1), 'km2', round(time.time() - t0))
roadU = unary_union(main)
print('roads', round(time.time() - t0))

def fields(poly, lo, hi, out, depth=0):
    """Cut across the long side until the piece is a field."""
    target = lo * (hi / lo) ** rng.random()
    for p in polys(poly):
        if p.area < target or depth > 9:
            if p.area > 60: out.append(p)
            continue
        q = p.minimum_rotated_rectangle; c = np.array(q.exterior.coords)[:4]
        e0, e1 = c[1] - c[0], c[2] - c[1]
        long_, short = (e0, e1) if np.hypot(*e0) > np.hypot(*e1) else (e1, e0)
        f = 0.36 + 0.28 * rng.random(); mid = c.mean(0) + long_ * (f - .5)
        d = short / np.hypot(*short); u = long_ / np.hypot(*long_); a = rng.normal(0, .07); d = d * np.cos(a) + u * np.sin(a)
        n = 5; pts = [mid + d * s * 4000 / 1 for s in (-1, 1)]
        try: parts = split(p, LineString(pts))
        except Exception: out.append(p); continue
        for g in parts.geoms: fields(g, lo, hi, out, depth + 1)

KIND = dict(pasture=1, crop=2, wood=3, heath=4, beach=5, garden=6, dune=7, airfield=8)
cells = []
woods, beaches, taken = [], [], []
tree_road = STRtree(main)
def cut(p):
    near = [main[i] for i in tree_road.query(p)]
    return p.difference(unary_union(near)) if near else p
for l in L:
    if len(l['points']) < 4: continue
    p = Polygon(l['points']).buffer(0)
    if p.is_empty: continue
    if l['kind'] in ('wood', 'forest'): woods.append(p)
    elif l['kind'] == 'beach': beaches.append(p)
    else: taken.append((p, l['kind']))
woodU = unary_union(woods); beachU = unary_union(beaches)
airU = airfield
used = [woodU, beachU]
for p, k in taken:
    p = cut(p.difference(airU).difference(woodU)); out = []
    fields(p, 5500, 17000, out)
    for q in out: cells.append((q, k)); used.append(q)
print('mapped fields', len(cells), round(time.time() - t0))
rest = land.difference(unary_union(used).buffer(.5)).difference(airU).difference(roadU)
gaps = []
fields(rest.buffer(-1.0).buffer(1.0), 3500, 13000, gaps)
print('unmapped pieces', len(gaps), round(time.time() - t0))
townT = STRtree(builds)
parcels, lines = [], []
def add(p, kind):
    q = p.minimum_rotated_rectangle
    c = np.array(q.exterior.coords) if q.geom_type == 'Polygon' else np.array([[0, 0], [1, 0], [1, 1]])
    e = max((c[1] - c[0], c[2] - c[1]), key=lambda v: np.hypot(*v))
    parcels.append(([np.array(p.exterior.coords)] + [np.array(i.coords) for i in p.interiors], kind, float(np.arctan2(e[1], e[0]))))
def hedge(p, dens): lines.append((np.array(p.exterior.simplify(1.0).coords), dens))
for q, k in cells:
    c = q.representative_point(); y = at(h, c.x, c.y); s = at(sd, c.x, c.y)
    low = c.y > -300 and -3300 < c.x < 1700 and y < -58
    kind = KIND['dune'] if low and rng.random() < .55 else KIND['crop'] if (k == 'farmland') == (rng.random() < .8) else KIND['pasture']
    if k == 'orchard': kind = KIND['pasture']
    add(q, kind); hedge(q, .15 if kind == 7 else .5 if low else .8)
for q in gaps:
    c = q.representative_point(); y = at(h, c.x, c.y); s = at(sd, c.x, c.y)
    nb = len(townT.query(q.buffer(12)))
    low = c.y > -300 and -3300 < c.x < 1800 and y < -50
    if np.hypot(c.x - 2224, c.y - 2592) < 480: kind = 4
    elif nb >= 1 + q.area / 6000: kind = 6
    elif low: kind = 7
    elif np.isfinite(s) and s < 230: kind = 4
    elif (c.x > 1500 and c.y > 1500) or (c.x < -3000 and c.y > 900): kind = 4
    else: kind = 2 if rng.random() < .4 else 1
    add(q, kind)
    if kind == 7: hedge(q, .08)
    if kind in (1, 2): hedge(q, .7)
    if kind == 6: hedge(q, .45)
for p in polys(woodU): add(p, 3)
for p in polys(beachU): add(p, 5)
for p in polys(airU): add(p, 8)
print('parcels', len(parcels), 'hedges', len(lines), round(time.time() - t0))

# Trees and bushes: x, z, height, kind (0 crown, 1 bush, 2 gorse).
T = []
FINE = box(-3700, -2700, 4300, 3300)
paveB = pave.buffer(45)
from shapely.prepared import prep
pv, tw, rd = prep(paveB), prep(unary_union([b.buffer(1.5) for b in builds])), prep(roadU)
from shapely.geometry import Point
def ok(x, z, wide=0): p = Point(x, z); return not pv.contains(p) and not tw.contains(p) and not rd.contains(p) and at(h, x, z) > SEA + 2.4
seen = set()
def key(x, z, s): return (round(x / s), round(z / s))
for pts, dens in lines:
    seg = np.diff(pts, axis=0); L1 = np.hypot(seg[:, 0], seg[:, 1]); tot = L1.sum()
    fine = FINE.contains(Point(pts[0])); s = rng.random() * 8; cum = np.r_[0, np.cumsum(L1)]
    run = rng.random() < dens * 1.15
    while s < tot:
        i = min(len(L1) - 1, np.searchsorted(cum, s, 'right') - 1); f = (s - cum[i]) / max(L1[i], 1e-6); x, z = pts[i] + seg[i] * f + rng.normal(0, .7, 2)
        if rng.random() < .10: run = rng.random() < dens * 1.15
        tree = rng.random() < (.11 if dens > .3 else .02)
        if run and (fine or tree):
            k = key(x, z, 3.2)
            if k not in seen and ok(x, z):
                seen.add(k); T.append((x, z, rng.uniform(6, 11.5) if tree else rng.uniform(1.8, 3.6), 0 if tree else 1))
        s += rng.uniform(3.2, 6.0) if fine else rng.uniform(5, 12)
print('hedge plants', len(T), round(time.time() - t0))
for p in polys(woodU):
    x0, y0, x1, y1 = p.bounds; fine = p.intersects(FINE); st = 7.6 if fine else 15.0; pp = prep(p)
    for x in np.arange(x0, x1, st):
        for z in np.arange(y0, y1, st):
            u, v = x + rng.uniform(-.45, .45) * st, z + rng.uniform(-.45, .45) * st
            if pp.contains(Point(u, v)) and ok(u, v): T.append((u, v, rng.uniform(7.5, 13), 0))
print('with woods', len(T), round(time.time() - t0))
for q, kind, _ in parcels:
    if kind in (4, 7, 6):
        p = Polygon(q[0])
        if not p.intersects(FINE) and kind != 6: continue
        x0, y0, x1, y1 = p.bounds; n = int((x1 - x0) * (y1 - y0) / {4: 170, 7: 420, 6: 260}[kind]); pp = prep(p)
        for x, z in np.c_[rng.uniform(x0, x1, n), rng.uniform(y0, y1, n)]:
            if kind != 6 and np.sin(x / 41 + 2 * np.sin(z / 67)) + np.sin(z / 37 + 1.3 * np.sin(x / 53)) < .35: continue
            if pp.contains(Point(x, z)) and ok(x, z): T.append((x, z, rng.uniform(1.0, 2.3) if kind != 6 else rng.uniform(2, 7.5), 2 if kind != 6 else 0 if rng.random() < .5 else 1))
T = np.array(T, 'f4'); print('all plants', len(T), np.bincount(T[:, 3].astype(int)), round(time.time() - t0))
pickle.dump(dict(parcels=parcels, lines=lines, roads=roads, builds=[np.array(b.exterior.coords) for b in builds if b.geom_type == 'Polygon'],
                 pave=[[np.array(p.exterior.coords)] + [np.array(i.coords) for i in p.interiors] for p in polys(pave)],
                 shoulder=[[np.array(p.exterior.coords)] + [np.array(i.coords) for i in p.interiors] for p in polys(pave.buffer(7.5, join_style=2))],
                 plants=T), open(OUT + '/vectors.pkl', 'wb'))
