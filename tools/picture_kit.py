"""Everything the page loads besides the sky, the puffs and the land: the aircraft and airfield models cut
out of the packed library, tree pictures, the aircraft's shade, the distance to the waterline, and the
tables of houses, plants, lamps and pavement.
Run after picture_models.py: python tools/picture_kit.py BAKE OUT [--models]"""
import sys, os, json, pickle, struct, io
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from picture_noise import n3
BAKE, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True); SEA = -82.6
rng = np.random.default_rng(5)

# --- models: the parts this page draws, in the library's own encoding
lib = json.load(open('assets/library.json')); blob = open('assets/library.bin', 'rb').read()
want = ['jet_gear_nose', 'jet_gear_main_l', 'jet_gear_main_r', 'jet_door_nose', 'jet_door_main_l', 'jet_door_main_r', 'bomb', 'asraam', 'tower', 'fire_station', 'fuel_tank', 'jersey_airport']
out = bytearray(); assets = {}
def put(b):
    while len(out) % 4: out.append(0)
    o = len(out); out.extend(b); return o
for k in want:
    if k not in lib['assets']: print('missing', k); continue
    assets[k] = []
    for p in lib['assets'][k]:
        n = p['vertexCount']; q = dict(m=p['material'], n=n, i=p['indexCount'], b=[round(v, 5) for v in p['bounds']], ib=p['indexBytes'])
        q['p'] = put(blob[p['position']:p['position'] + n * 6]); q['no'] = put(blob[p['normal']:p['normal'] + n * 3])
        if p.get('color') is not None: q['c'] = put(blob[p['color']:p['color'] + n * 3])
        q['x'] = put(blob[p['index']:p['index'] + p['indexCount'] * p['indexBytes']]); assets[k].append(q)
mats = {p['m']: lib['materials'][p['m']] for a in assets.values() for p in a}
json.dump(dict(assets=assets, materials={k: dict(c=v['colour'], m=v.get('metallic', 0), r=v.get('roughness', .7)) for k, v in mats.items()},
               pivots={k: v for k, v in lib['pivots'].items() if k.startswith('jet_')}), open(f'{OUT}/kit.json', 'w'), separators=(',', ':'))
open(f'{OUT}/kit.bin', 'wb').write(out); print('kit', len(assets), len(out))

# --- the aircraft from above, blurred at two widths: the shade it throws on the ground under it
S = 256; img = np.zeros((S, S), 'u1'); half = 11.0
made = json.load(open(f'{OUT}/made.json'))['assets']; mb = open(f'{OUT}/made.bin', 'rb').read()
for k, a in made.items():
    if not k.startswith(('jet_body', 'jet_wing', 'jet_stub', 'jet_elevon', 'jet_canard', 'jet_pods')): continue
    for p in a:
        b = np.array(p['b']); v = np.frombuffer(mb, '<u2', p['n'] * 3, p['p']).reshape(-1, 3) / 65535 * (b[3:] - b[:3]) + b[:3]
        if k in lib['pivots']: v = v + np.array(lib['pivots'][k]['point'])
        ix = np.frombuffer(mb, '<u2' if p['ib'] == 2 else '<u4', p['i'], p['x']).reshape(-1, 3); t = np.round((v[:, [0, 2]] + half) / (2 * half) * S).astype('i4')
        for f in ix: cv2.fillConvexPoly(img, t[f], 255)
near, far = cv2.GaussianBlur(img, (0, 0), 9), cv2.GaussianBlur(img, (0, 0), 24)
Image.fromarray(np.dstack([img, near, far])).save(f'{OUT}/shade.png'); print('shade', img.mean())

if '--models' in sys.argv: sys.exit()

# --- plants: crowns heaped from leaf clusters and shaded by the open sky, from five heights
C = 192; COLS, ROWS = 8, 5; atlas = np.zeros((ROWS * C, COLS * C, 4), 'f4')
def plant(seed, form):
    r = np.random.default_rng(seed); blobs = []
    if form == 0:
        n = r.integers(16, 26); hub = .53
        for _ in range(n):
            d = r.normal(size=3); d /= np.linalg.norm(d); q = r.random() ** .4
            blobs.append(np.r_[d * [.35, .31, .35] * q + [0, hub, 0], r.uniform(.10, .20)])
    elif form == 1:
        for _ in range(16): blobs.append(np.array([r.uniform(-.38, .38), r.uniform(.16, .62), r.uniform(-.38, .38), r.uniform(.14, .27)]))
    else:
        for _ in range(18): blobs.append(np.array([r.uniform(-.42, .42), r.uniform(.05, .34), r.uniform(-.42, .42), r.uniform(.08, .18)]))
    # Each mass carries smaller sprays on its outside, which break up the round outline.
    B = np.array(blobs); sprays = []
    for b in B:
        for _ in range(9):
            d = r.normal(size=3); d[1] = abs(d[1]) * .8 - .15; d /= np.linalg.norm(d); sprays.append(np.r_[b[:3] + d * b[3] * r.uniform(.6, 1.15), b[3] * r.uniform(.22, .48)])
    B = np.vstack([B * [1, 1, 1, .8], sprays]); reach = np.abs(B[:, [0, 2]]).max(1) + B[:, 3]; B[:, [0, 2]] *= np.minimum(1, .47 / np.maximum(reach, 1e-6))[:, None]
    m = 40000 if form == 0 else 52000
    k = r.choice(len(B), m, p=B[:, 3] ** 1.6 / (B[:, 3] ** 1.6).sum()); d = r.normal(size=(m, 3)); d /= np.linalg.norm(d, axis=1)[:, None]
    P = B[k, :3] + d * B[k, 3:4] * r.uniform(.45, 1.18, (m, 1)); P[:, 1] = np.maximum(P[:, 1], .01)
    clump = r.uniform(.7, 1.25, len(B))[k]
    # Shade: how much crown lies above and outside each leaf.
    G = 28; g = np.zeros((G, G, G)); q = np.clip(((P + [.5, 0, .5]) * G).astype(int), 0, G - 1); np.add.at(g, (q[:, 0], q[:, 1], q[:, 2]), 1)
    g = np.minimum(g, 14) / 14; over = np.cumsum(g[:, ::-1], 1)[:, ::-1] - g
    import scipy.ndimage as nd
    over = nd.gaussian_filter(over, 1.0); dense = nd.gaussian_filter(g, 1.6)
    o = over[q[:, 0], q[:, 1], q[:, 2]]; e = dense[q[:, 0], q[:, 1], q[:, 2]]
    lit = (.30 + .70 * (.5 + .5 * d[:, 1])) * np.exp(-o * .42) * np.exp(-e * .55)
    return P, lit * clump * r.uniform(.8, 1.2, m), B
def draw(P, lit, form, el, size):
    a = np.radians(el); up = np.array([0, np.cos(a), -np.sin(a)]); fw = np.array([0, np.sin(a), np.cos(a)])
    S2 = size * 3; img = np.zeros((S2, S2, 2), 'f4'); zb = np.full((S2, S2), -9.0)
    cy = .5 if form == 0 else .32 if form == 1 else .22; ext = .54 if form == 0 else .56
    if form == 0:
        for t in np.linspace(0, .5, 160):
            y = (t - cy) * up[1]; w = .018 * (1.5 - t)
            i = int((.5 - y / ext / 2) * S2); j0, j1 = int((.5 - w / ext / 2) * S2), int((.5 + w / ext / 2) * S2)
            z = (t - cy) * fw[1]; img[max(0, i - 3):i + 3, j0:j1 + 1] = (.22, 1); zb[max(0, i - 3):i + 3, j0:j1 + 1] = z
    c = P - [0, cy, 0]; u = c[:, 0]; v = c @ up; z = c @ fw
    I = ((.5 - v / ext / 2) * S2).astype(int); J = ((.5 + u / ext / 2) * S2).astype(int); R = 4
    for i, j, zz, l in zip(I, J, z, lit):
        if i < R or j < R or i >= S2 - R or j >= S2 - R: continue
        s = zb[i - 2:i + 3, j - 2:j + 3]; w = (zz > s) & LEAF[(i * 7 + j * 13) % len(LEAF)]
        s[w] = zz; img[i - 2:i + 3, j - 2:j + 3][w] = (l, 1)
    return cv2.resize(img, (size, size), interpolation=cv2.INTER_AREA)
LEAF = [np.random.default_rng(i).random((5, 5)) < .74 for i in range(40)]
EL = [2, 18, 38, 60, 88]
for c in range(COLS):
    form = 0 if c < 4 else 1 if c < 7 else 2
    P, lit, _ = plant(40 + c, form)
    for r_, el in enumerate(EL):
        im = draw(P, lit, form, el, C); a = im[..., 1]; l = im[..., 0] / np.maximum(a, 1e-3)
        base = [(44, 47, 27), (52, 50, 29), (40, 44, 29), (57, 48, 30), (42, 45, 26), (50, 47, 28), (38, 42, 25), (46, 46, 25)][c]
        l = np.where(a > .02, l, l[a > .02].mean())
        atlas[r_ * C:(r_ + 1) * C, c * C:(c + 1) * C, :3] = np.clip(np.array(base) * (.42 + 2.1 * l[..., None]), 0, 255); atlas[r_ * C:(r_ + 1) * C, c * C:(c + 1) * C, 3] = np.clip(a * 1.15, 0, 1) * 255
Image.fromarray(atlas.astype('u1'), 'RGBA').save(f'{OUT}/plants.webp', quality=84, alpha_quality=90, method=6, exact=True)
bg = np.full((ROWS * C, COLS * C, 3), 95.); al = atlas[..., 3:] / 255; Image.fromarray((bg * (1 - al) + atlas[..., :3] * al).astype('u1')).save(f'{BAKE}/plants_look.png')

# --- distance to the waterline, from the drawn heights: sea positive, 128 at the line
from picture_land import World
import scipy.ndimage as nd
w = World(BAKE)
def shore(x0, z0, span, n, scale, name):
    c = (np.arange(n) + .5) * span / n; xs, zs = np.meshgrid(x0 + c, z0 + c); px = span / n
    h, sd, rk = w.heights(xs, zs); wet = h < SEA
    d = np.where(wet, nd.distance_transform_edt(wet), -nd.distance_transform_edt(~wet)) * px
    v = np.sign(d) * np.sqrt(np.minimum(np.abs(d) / scale, 1)) * 127 + 128
    # Second channel: how rocky the shore is, third: how much shelter a cove gives.
    open_ = cv2.GaussianBlur(wet.astype('f4'), (0, 0), 160 / px)
    Image.fromarray(np.dstack([v, np.clip(rk, 0, 1) * 255, np.clip(open_, 0, 1) * 255]).round().astype('u1')).save(f'{OUT}/{name}.webp', lossless=True, method=6)
shore(-7000, -14000, 20000, 2048, 600, 'shore_far'); shore(-4200, -1000, 8192, 4096, 260, 'shore_near')

# --- tables
v = w.v; T = v['plants']
from picture_land import X0, Z0
y = np.concatenate([w.heights(T[a:a + 20000, 0:1].astype('f8'), T[a:a + 20000, 1:2].astype('f8'))[0][:, 0] for a in range(0, len(T), 20000)])
cell = 1250.0; ci = ((T[:, 0] - X0) // cell).astype(int); cj = ((T[:, 1] - Z0) // cell).astype(int); order = np.lexsort((ci, cj)); buf = bytearray(); idx = []
for k in np.unique(cj * 16 + ci):
    m = np.nonzero(cj * 16 + ci == k)[0]; i, j = k % 16, k // 16; x0, z0 = X0 + i * cell, Z0 + j * cell
    a = np.zeros((len(m), 4), '<u2'); a[:, 0] = (T[m, 0] - x0) / cell * 65535; a[:, 1] = (T[m, 1] - z0) / cell * 65535; a[:, 2] = np.clip((y[m] + 100) * 256, 0, 65535)
    kind = T[m, 3].astype(int); var = np.where(kind == 0, rng.integers(0, 4, len(m)), np.where(kind == 1, 4 + rng.integers(0, 3, len(m)), 7)); a[:, 3] = var * 4096 + np.clip(T[m, 2] * 200, 0, 4095).astype(int)
    m2 = rng.permutation(len(m)); idx.append([int(i), int(j), len(buf) // 8, len(m), round(float(y[m].min()), 1), round(float(y[m].max()) + 12, 1)]); buf += a[m2].tobytes()
open(f'{OUT}/plants.bin', 'wb').write(buf)

F = json.load(open('assets/settlement.json'))['features']; H = []; heads = []
from shapely.geometry import Polygon
air = [Polygon(p[0]).buffer(30) for p in v['pave']]
AB = json.load(open('assets/map_refinement.json')); term = [Polygon(f['points']).buffer(4) for f in AB if f.get('closed') and f['tags'].get('aeroway') == 'terminal']
flat = []; meta = []
for f in F:
    if f['kind'] != 'building' or len(f['points']) < 3: continue
    p = Polygon(f['points']).buffer(0)
    if p.is_empty or p.area < 9 or any(p.intersects(t) for t in term): continue
    if p.geom_type != 'Polygon': p = max(p.geoms, key=lambda g: g.area)
    c = p.centroid
    if np.hypot(c.x - 2224, c.y - 2592) < 12: continue
    p = p.simplify(.6); r = np.array(p.exterior.coords)[:-1]
    if Polygon(r).exterior.is_ccw: r = r[::-1]
    q = p.minimum_rotated_rectangle; e = np.array(q.exterior.coords)[:4]; a, b = e[1] - e[0], e[2] - e[1]
    if np.hypot(*a) < np.hypot(*b): a, b = b, a
    rectish = p.area / q.area; L, W = np.hypot(*a), np.hypot(*b); m = e.mean(0)
    ring = np.vstack([r, e]); g = w.heights(ring[:, 0:1], ring[:, 1:2])[0]
    base, top = float(g.min()), float(g.max()); hgt = float(np.clip(f.get('height') or 6, 2.6, 60)) * .9
    if rectish > .8 or len(r) <= 4: meta.append([m[0], m[1], np.arctan2(a[1], a[0]), L, W, hgt, base, top - base, 0, 0])
    else: meta.append([m[0], m[1], np.arctan2(a[1], a[0]), L, W, hgt, base, top - base, len(r), len(flat)]); flat += [(q[0], q[1]) for q in r]
meta = np.array(meta, '<f4'); flat = np.array(flat, '<f4'); print('houses', len(meta), 'outlines', len(flat))
A = json.loads(open('src/airport.js', encoding='utf8').read().split('= ', 1)[1].strip().rstrip(';'))
open(f'{OUT}/houses.bin', 'wb').write(struct.pack('<II', len(meta), len(flat)) + meta.tobytes() + flat.tobytes())
VERGE = json.load(open('rebuild/picture/data/place.json')).get('verge') if os.path.exists('rebuild/picture/data/place.json') else None
json.dump(dict(plants=idx, verge=VERGE, pave=[[np.round(r, 2).tolist() for r in p] for p in v['pave']], shoulder=[[np.round(r, 2).tolist() for r in p] for p in v['shoulder']],
               runway=A['runway'], terminal=[np.round(np.array(t.buffer(-4).exterior.coords)[:-1], 1).tolist() for t in term if t.geom_type == 'Polygon']), open(f'{OUT}/place.json', 'w'), separators=(',', ':'))
print({f: os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT) if os.path.isfile(f'{OUT}/{f}')})
