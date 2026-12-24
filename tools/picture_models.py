"""Models made for this page from plain geometry: La Corbiere lighthouse; the windsock; airfield buildings' roofs and clutter;
the range's targets; and broken granite. Each corner carries the open sky it can see.
Writes made.json and made.bin. Run: python tools/picture_models.py OUTDIR [--look]"""
import sys, json, os
import numpy as np, cv2
from numba import njit, prange, set_num_threads
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from picture_noise import n3, fbm3, fbm2, n2
OUT = sys.argv[1]; set_num_threads(4)
parts = []            # name, material, positions, normals, triangles, colour or None

def smooth(P, T, crease=40):
    """Corner normals, shared where neighbouring faces turn by less than the crease."""
    F = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); A = np.linalg.norm(F, axis=1); keep = A > 1e-9; T, F, A = T[keep], F[keep], A[keep]; U = F / A[:, None]
    key = np.round(P / 2e-4).astype('i8'); _, w = np.unique(key, axis=0, return_inverse=True); w = w.ravel()
    corner = w[T].ravel(); face = np.repeat(np.arange(len(T)), 3); order = np.argsort(corner, kind='stable'); starts = np.r_[0, np.nonzero(np.diff(corner[order]))[0] + 1, len(order)]
    N = np.zeros((len(corner), 3)); c = np.cos(np.radians(crease))
    for a, b in zip(starts[:-1], starts[1:]):
        o = order[a:b]; f = face[o]; M = (U[f] @ U[f].T) > c; N[o] = M @ F[f]
    N /= np.linalg.norm(N, axis=1)[:, None] + 1e-12
    Q = np.hstack([P[T].reshape(-1, 3), N]); _, first, inv = np.unique(np.round(Q, 4), axis=0, return_index=True, return_inverse=True)
    return Q[first, :3], Q[first, 3:], inv.ravel().reshape(-1, 3)

def add(name, material, P, T, crease=40, colour=None, normals=None):
    P = np.asarray(P, 'f8'); T = np.asarray(T, int)
    if normals is None: P, N, T = smooth(P, T, crease)
    else: N = normals
    parts.append(dict(name=name, material=material, P=P, N=N, T=T, tint=colour))

def grid(R, close=True, flip=False):
    """Rings of points, R[i, j], joined into a skin."""
    a, b = R.shape[:2]; T = []
    for i in range(a - 1):
        for j in range(b if close else b - 1):
            p, q, r, s = i * b + j, i * b + (j + 1) % b, (i + 1) * b + j, (i + 1) * b + (j + 1) % b
            T += [[p, r, q], [q, r, s]] if not flip else [[p, q, r], [q, s, r]]
    return R.reshape(-1, 3), np.array(T)
def fan(ring, flip=False):
    n = len(ring); P = np.vstack([ring, ring.mean(0)]); T = [[i, (i + 1) % n, n] for i in range(n)]
    return P, np.array(T)[:, ::-1] if flip else np.array(T)
def join(*pieces):
    P, T, k = [], [], 0
    for p, t in pieces: P.append(p); T.append(np.asarray(t) + k); k += len(p)
    return np.vstack(P), np.vstack(T)
def lathe(profile, n=24, axis='y', at=(0, 0, 0), flip=False):
    a = np.arange(n) / n * 2 * np.pi; pr = np.array(profile, float); R = np.zeros((len(pr), n, 3))
    if axis == 'y': R[..., 0] = pr[:, 0:1] * np.cos(a); R[..., 2] = pr[:, 0:1] * np.sin(a); R[..., 1] = pr[:, 1:2]
    else: R[..., 0] = pr[:, 0:1] * np.cos(a); R[..., 1] = pr[:, 0:1] * np.sin(a); R[..., 2] = pr[:, 1:2]
    P, T = grid(R, flip=(axis == 'z') ^ flip); return P + np.array(at), T
def box(x0, y0, z0, x1, y1, z1, turn=0, at=None):
    P = np.array([[x, y, z] for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)], float); T = np.array([[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]])
    if turn: c, s = np.cos(turn), np.sin(turn); P[:, [0, 2]] = P[:, [0, 2]] @ np.array([[c, s], [-s, c]])
    return P + (np.array(at) if at is not None else 0), T

def orient(P, T):
    """Faces of a closed part turned to look outwards."""
    v = np.einsum('ij,ij->i', P[T[:, 0]], np.cross(P[T[:, 1]], P[T[:, 2]])).sum(); return T if v > 0 else T[:, ::-1]

# ---- La Corbiere: rock top is y 0, tower on the origin ------------------------------------------------------
W, G, D, S, L = 'white', 'grey', 'dark', 'slate', 'glass'
add('light', 'tint', *lathe([(6.2, -3), (6.2, 1.6), (6.45, 1.6), (6.45, 2.0), (0, 2.0)], 28), crease=30, colour=(.70, .69, .65))
add('light', 'tint', *lathe([(3.55, 1.9), (3.5, 2.6), (3.28, 3.0), (3.0, 7.5), (2.78, 12), (2.62, 16.2), (2.70, 16.6), (3.25, 17.3), (3.62, 17.6), (3.62, 18.0), (0, 18.0)], 32), crease=32, colour=(.80, .79, .75))
add('light', 'tint', *lathe([(1.95, 18.0), (1.95, 19.1), (2.05, 19.15), (2.05, 19.3), (1.8, 19.3)], 20), crease=30, colour=(.76, .75, .71))
add('light', 'tint', *lathe([(2.12, 21.75), (2.15, 21.95), (1.75, 22.6), (1.05, 23.15), (.45, 23.4), (.42, 23.8), (.25, 24.1), (.05, 24.2), (.04, 25.6), (0, 25.6)], 20), crease=50, colour=(.27, .30, .30))
add('light_glass', 'lantern', *lathe([(1.82, 19.3), (1.82, 21.8)], 20), crease=60)
bars = [box(-.045, 19.3, -.045, .045, 21.8, .045, at=(1.86 * np.cos(q), 0, 1.86 * np.sin(q))) for q in np.arange(10) * .6283] + [lathe([(1.86, y), (1.90, y), (1.90, y + .08), (1.86, y + .08)], 20) for y in (20.1, 20.95)]
rail = [box(-.03, 18, -.03, .03, 19.1, .03, at=(3.52 * np.cos(q), 0, 3.52 * np.sin(q))) for q in np.arange(24) * .2618] + [lathe([(3.49, y), (3.55, y), (3.55, y + .05), (3.49, y + .05), (3.49, y)], 28) for y in (18.55, 19.05)]
add('light', 'tint', *join(*bars, *rail), crease=30, colour=(.10, .11, .115))
house = [box(-10.5, -2, -4.2, -4.8, 4.4, 4.2), box(-14.5, -2, -3.2, -10.5, 3.6, 3.2)]; trim = [box(-10.8, 4.4, -4.5, -4.6, 4.75, 4.5), box(-14.8, 3.6, -3.5, -10.4, 3.9, 3.5)]
add('light', 'tint', *join(*house), crease=20, colour=(.78, .77, .73)); add('light', 'tint', *join(*trim), crease=20, colour=(.50, .50, .48))
holes = [box(x, 1.7, z - .03, x + .8, 3.1, z + .03) for x in (-9.8, -8.2, -6.6) for z in (-4.21, 4.21)] + [box(-14.53, 1.4, z, -14.47, 2.6, z + .8) for z in (-2.2, 1.2)] + [box(-13.4, 1.3, s * 3.21 - .03, -12.6, 2.5, s * 3.21 + .03) for s in (-1, 1)]
for y, r in ((6, 3.06), (10, 2.87), (14, 2.70)):
    for q in (.6, 3.7): p, t = box(-.06, y, -.32, .06, y + 1.05, .32); c, s = np.cos(q), np.sin(q); holes.append((p @ np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]) + [r * c, 0, r * s], t))
add('light', 'tint', *join(*holes), crease=20, colour=(.035, .042, .05))
walls = [lathe([(9.6, -3), (9.6, 1.0), (9.3, 1.0), (9.3, -3)], 30)] + [box(9.0 + i * 1.6, -2.6 - i * .55, -1.1, 10.6 + i * 1.6, .1 - i * .55, 1.1) for i in range(14)]
add('light', 'tint', *join(*walls), crease=30, colour=(.44, .41, .37))

# ---- airfield: windsock, roof plant and clutter, range targets -----------------------------------------------
add('sock', 'tint', *join(lathe([(.09, 0), (.07, 7.6), (0, 7.62)], 10), box(-.5, 0, -.5, .5, .25, .5)), crease=30, colour=(.55, .56, .55))
rows = np.linspace(0, 1, 11); prof = [(.46 - .24 * q, 3.3 * q) for q in rows]
for k in range(5):
    q = prof[k * 2:k * 2 + 3]; P, T = lathe(q, 16, 'z'); dr = P[:, 2] / 3.3; P[:, 1] += 7.35 - .95 * dr ** 2; P[:, 0] += .10 * np.sin(dr * 7); add('sock', 'cloth', P, np.vstack([T, T[:, ::-1] ]), crease=60, colour=(.80, .23, .07) if k % 2 == 0 else (.78, .77, .74))
place = json.load(open('rebuild/picture/data/place.json')); r = np.random.default_rng(4)
from shapely.geometry import Polygon, LineString
from shapely.geometry.polygon import orient as turned
from shapely.ops import triangulate
def up_or_out(P, T, want):
    """Turns each triangle to face the way its own `want` points."""
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); back = (n * want).sum(1) < 0; T = T.copy(); T[back] = T[back][:, ::-1]; return P, T
def walls_of(ring, y0, y1):
    """The walls round an outline; `y1` may be a height or a function of the corner."""
    ring = np.asarray(turned(Polygon(ring)).exterior.coords)[:, :2]; P, T, W = [], [], []; top = y1 if callable(y1) else lambda q: y1
    for p, q in zip(ring[:-1], ring[1:]):
        k = len(P); P += [[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], top(q), q[1]], [p[0], top(p), p[1]]]; T += [[k, k + 1, k + 2], [k, k + 2, k + 3]]; W += [[q[1] - p[1], 0, p[0] - q[0]]] * 2
    return up_or_out(np.array(P, float), np.array(T), np.array(W, float))
def lid(poly, y):
    P, T = [], []
    for t in triangulate(poly):
        if poly.contains(t.representative_point()): T.append([len(P), len(P) + 1, len(P) + 2]); P += [[x, y, z] for x, z in list(t.exterior.coords)[:3]]
    P = np.array(P, float); T = np.array(T); return up_or_out(P, T, np.tile([0., 1, 0], (len(T), 1)))
def block(poly, y0, y1, kerb=.7):
    """A flat-roofed volume with a parapet, and the glazing or wall round it left to the caller."""
    inner = poly.buffer(-.4); return walls_of(poly.exterior.coords, y1, y1 + kerb), lid(poly, y1 + .1), (lambda q: (q[0], q[1][:, ::-1]))(walls_of(inner.exterior.coords, y1, y1 + kerb)), walls_of(poly.exterior.coords, y0, y1)
WHITE, STONE, GREY, DARK, PALE = (.66, .65, .61), (.50, .48, .43), (.36, .37, .38), (.075, .082, .09), (.52, .54, .55)
shape = [Polygon(t).buffer(0) for t in place['terminal']]; gates, arrivals, hall, flying = (min(shape, key=lambda q: np.hypot(q.centroid.x - x, q.centroid.y - z)) for x, z in ((264, -997), (195, -1072), (279, -1113), (476, -1227)))
def frame_of(poly):
    e = np.array(poly.minimum_rotated_rectangle.exterior.coords)[:4]; a, b = e[1] - e[0], e[2] - e[1]
    if np.hypot(*a) < np.hypot(*b): a, b = b, a
    return e.mean(0), a / np.hypot(*a), b / np.hypot(*b), np.hypot(*a) / 2, np.hypot(*b) / 2
def vaults(poly, bays, eaves, rise, out, glass, colour, name='terminal'):
    """A long hall under a row of shallow barrel roofs that run across it, each with a glazed or panelled end."""
    c, u, v, L, W = frame_of(poly); w = 2 * L / bays; q = np.linspace(0, np.pi, 11); at = lambda s, t, y: np.stack([c[0] + u[0] * s + v[0] * t, y, c[1] + u[1] * s + v[1] * t], -1)
    roofs, soffits, ends = [], [], []
    for k in range(bays):
        s = -L + w * (k + .5) - np.cos(q) * w / 2; y = eaves + rise * np.sin(q) ** .8
        for h, bag in ((.35, roofs), (0, soffits)):
            R = np.stack([at(s, np.full(11, t), y + h) for t in (-W - out, W + out)]); P, T = grid(R, close=False); bag.append(up_or_out(P, T, np.tile([0., 1 if h else -1, 0], (len(T), 1))))
        for t in (-W - out, W + out):
            R = np.stack([at(s, np.full(11, t), y + h) for h in (0, .35)]); P, T = grid(R, close=False); roofs.append(up_or_out(P, T, np.tile([v[0] * t, 0, v[1] * t], (len(T), 1))))
        for t in (-W, W):
            R = np.stack([at(s, np.full(11, t), np.full(11, 0.) if h == 0 else y) for h in (0, 1)]); P, T = grid(R, close=False); ends.append(up_or_out(P, T, np.tile([v[0] * t, 0, v[1] * t], (len(T), 1))))
    for e in (-L, L): P = at(np.array([e, e, e, e]), np.array([-W, W, W, -W]), np.array([0, 0, eaves, eaves])); ends.append(up_or_out(P, np.array([[0, 1, 2], [0, 2, 3]]), np.tile([u[0] * e, 0, u[1] * e], (2, 1))))
    add(name, 'tint', *join(*roofs), crease=35, colour=colour); add(name, 'tint', *join(*soffits), crease=35, colour=GREY); add(name, glass, *join(*ends), crease=20, colour=STONE)
    posts = [box(-.22, 0, -.22, .22, eaves, .22, np.arctan2(u[1], u[0]), tuple(at(-L + w * k, t, 0.))) for k in range(bays + 1) for t in (-W - out + .5, W + out - .5)]; add(name, 'tint', *join(*posts), crease=20, colour=PALE)
# The departures hall: six bays of roof, glass on both long sides.
vaults(hall, 6, 8.6, 3.6, 2.2, 'glazed', PALE)
# The old terminal: two storeys of white render, a taller middle set back from the front, and a rounded lookout on top.
def rendered(poly, y0, y1, kerb=.7, colour=WHITE):
    a, b, c, d = block(poly, y0, y1, kerb); add('terminal', 'tint', *join(a, c), crease=20, colour=colour); add('terminal', 'tint', *b, crease=20, colour=GREY); add('terminal', 'render', *d, crease=20, colour=colour)
rendered(arrivals.simplify(1.0), 0, 7.4)
c, u, v, L, W = frame_of(arrivals); slab = lambda s0, s1, t0, t1: Polygon([(c + u * s + v * t) for s, t in ((s0, t0), (s1, t0), (s1, t1), (s0, t1))])
rendered(slab(-L * .52, L * .10, -W * .42, W * .30), 7.4, 11.2); rendered(slab(-L * .36, -L * .08, -W * .28, W * .12), 11.2, 14.4)
m = c - u * L * .22 - v * W * .08; add('terminal', 'tint', *join(lathe([(5.2, 15.1), (5.2, 15.9)], 20, at=(m[0], 0, m[1])), lathe([(5.8, 18.2), (5.8, 18.7), (0, 19.0)], 20, at=(m[0], 0, m[1]))), crease=30, colour=WHITE)
add('terminal', 'glazed', *lathe([(4.9, 15.9), (5.1, 18.2)], 20, at=(m[0], 0, m[1])), crease=40, colour=STONE); add('terminal', 'tint', *lathe([(.10, 19), (.05, 25), (0, 25)], 6, at=(m[0], 0, m[1])), crease=30, colour=DARK)
# The gates: a low glazed walkway with a roof that oversails it, and stubs lower still.
body = gates.simplify(.8); spine = body.buffer(-2.1).buffer(2.1, join_style=2).intersection(body); spine = max(spine.geoms, key=lambda g: g.area) if spine.geom_type != 'Polygon' else spine; spine = Polygon(spine.exterior).simplify(.8)
add('terminal', 'glazed', *walls_of(spine.exterior.coords, 0, 5.4), crease=20, colour=STONE); brow = Polygon(spine.buffer(.9, join_style=2).exterior)
add('terminal', 'tint', *join(walls_of(brow.exterior.coords, 5.4, 6.0), lid(brow, 6.0)), crease=20, colour=PALE)
rest = body.difference(spine.buffer(.05)); stubs = [Polygon(g.exterior) for g in getattr(rest, 'geoms', [rest]) if g.area > 14]
for g in stubs: add('terminal', 'render', *walls_of(g.exterior.coords, 0, 4.0), crease=20, colour=PALE); add('terminal', 'tint', *lid(g, 4.0), crease=20, colour=GREY)
# The private hangars across the apron: four arched bays with tall doors.
vaults(flying, 4, 8.0, 4.6, .4, 'render', GREY)
c4, u4, v4, L4, W4 = frame_of(flying); doors = [box(-9.5, 0, -.2, 9.5, 7.2, .2, np.arctan2(u4[1], u4[0]), (c4[0] + u4[0] * L4 * s + v4[0] * W4 * t * 1.012, 0, c4[1] + u4[1] * L4 * s + v4[1] * W4 * t * 1.012)) for s in (-.75, -.25, .25, .75) for t in (-1, 1)]
add('terminal', 'tint', *join(*doors), crease=20, colour=(.17, .20, .22))
jal = next(Polygon(f['points']) for f in json.load(open('assets/airport_geometry.json'))['buildings'] if f['id'] == 209818926); vaults(jal, 2, 7.6, 3.4, .5, 'render', GREY)
# Plant on the flat roofs, in groups and not scattered.
plant = []
for s, t, w_, d_, h_ in ((.32, -.1, 7, 4, 2.0), (.42, -.1, 4, 4, 1.5), (.62, .15, 9, 3.5, 2.3), (-.72, 0, 6, 5, 1.8)):
    p = c + u * L * s + v * W * t; plant.append(box(-w_ / 2, 7.5, -d_ / 2, w_ / 2, 7.6 + h_, d_ / 2, np.arctan2(u[1], u[0]), (p[0], 0, p[1])))
add('terminal', 'tint', *join(*plant), crease=20, colour=PALE)
cars, glass, tyres = [], [], []
def van(x, z, turn, L=4.8, H=2.2):
    cars.append(box(-1, .45, -L / 2, 1, H * .62, L / 2, turn, (x, 0, z))); cars.append(box(-.92, H * .60, -L * .30, .92, H, L / 2 - .1, turn, (x, 0, z))); glass.append(box(-.94, H * .66, -L * .33, .94, H * .93, -L * .12, turn, (x, 0, z)))
    for a in (-1, 1): tyres.append(box(-1.02, 0, a * L * .3 - .36, 1.02, .72, a * L * .3 + .36, turn, (x, 0, z)))
for x, z, a in ((170, -735, .3), (176, -742, .5), (205, -860, 1.2), (150, -980, .2), (158, -984, .25), (262, -930, 1.0), (250, -1010, 2.0), (120, -690, .1)): van(x, z, a, *(4.8, 2.2) if r.random() < .6 else (7.4, 3.0))
add('yard', 'tint', *join(*cars), crease=20, colour=(.60, .61, .58)); add('yard', 'tint', *join(*glass, *tyres), crease=20, colour=(.03, .035, .04))
masts = [lathe([(.16, 0), (.10, 15), (0, 15.02)], 8, at=(x, 0, z)) for x, z in ((142, -760), (142, -860), (142, -960), (142, -1060))] + [box(-1.3, 14.8, -.3, 1.3, 15.2, .3, at=(x, 0, z)) for x, z in ((142, -760), (142, -860), (142, -960), (142, -1060))]
add('yard', 'tint', *join(*masts), crease=30, colour=(.40, .41, .42))
# One arched shelter, set down by the page wherever one stands.
q = np.linspace(0, np.pi, 25); arch = np.array([np.c_[13 * np.cos(q), 9.2 * np.sin(q) ** .85, np.full(25, z)] for z in np.linspace(-19, 19, 20)]); P, T = grid(arch, close=False, flip=True); add('shelter', 'ribbed', P, T, 60, colour=(.30, .33, .33))
face = np.vstack([arch[0] * [.97, .96, 1] + [0, 0, .8]]); P, T = fan(face); add('shelter', 'tint', np.vstack([P, P * [1, 1, -1]]), np.vstack([T[:, ::-1], T + len(P)]), 20, colour=(.16, .175, .18))
add('shelter', 'tint', *join(box(-4.6, 0, -18.42, 4.6, 6.2, -18.15), box(-4.6, 0, 18.15, 4.6, 6.2, 18.42)), crease=20, colour=(.085, .092, .10)); add('shelter', 'tint', *join(box(-14, 0, -19, -12.7, 1.1, 19), box(12.7, 0, -19, 14, 1.1, 19)), crease=20, colour=(.33, .33, .32))
# A target: a striped mast on a block, with panels round it.
for k in range(6): add('target', 'tint', *lathe([(1.15, k * 1.7 + 1.0), (1.15, k * 1.7 + 2.7), (0, k * 1.7 + 2.7)], 14), crease=30, colour=(.62, .10, .06) if k % 2 == 0 else (.80, .79, .75))
add('target', 'tint', *join(box(-2.6, 0, -2.6, 2.6, 1.0, 2.6), *[box(-1.1, 0, -.6, 1.1, 1.5, .6, a, (x, 0, z)) for x, z, a in ((9, 6, .4), (-10, 5, 1.2), (8, -8, 2.1), (-7, -9, .2), (13, -2, .9))]), crease=20, colour=(.46, .45, .42))

# ---- granite -------------------------------------------------------------------------------------------------
from skimage.measure import marching_cubes
import fast_simplification as fs
@njit(cache=True, parallel=True)
def rock_field(n, lo, hi, B, M, seed, out):
    for i in prange(n):
        for j in range(n):
            for k in range(n):
                x = lo + (hi - lo) * i / (n - 1); y = lo + (hi - lo) * j / (n - 1); z = lo + (hi - lo) * k / (n - 1)
                a = .05 * n3(x * 2.1, y * 2.1, z * 2.1, seed); x += a; z -= a; y += a * .5; best = 9.0
                for b in range(len(B)):
                    dx, dy, dz = x - B[b, 0], y - B[b, 1], z - B[b, 2]; u = abs(M[b, 0, 0] * dx + M[b, 0, 1] * dy + M[b, 0, 2] * dz) - B[b, 3]; v = abs(M[b, 1, 0] * dx + M[b, 1, 1] * dy + M[b, 1, 2] * dz) - B[b, 4]; w = abs(M[b, 2, 0] * dx + M[b, 2, 1] * dy + M[b, 2, 2] * dz) - B[b, 5]
                    c = .035; d = np.sqrt(max(u + c, 0) ** 2 + max(v + c, 0) ** 2 + max(w + c, 0) ** 2) + min(max(u, v, w) + c, 0) - c
                    # A corner knocked off at a slant.
                    d = max(d, (B[b, 6] * dx + B[b, 7] * dy + B[b, 8] * dz) - B[b, 9])
                    if d < best: best = d
                out[i, j, k] = best + .018 * fbm3(x * 5, y * 5, z * 5, seed + 9, 3.0)
def boulder(seed, tall):
    r = np.random.default_rng(seed); turn = r.uniform(0, 6.28); B, M = [], []
    for _ in range(r.integers(8, 13)):
        px, pz = r.normal(0, .36, 2); size = r.uniform(.16, .40, 3) * [1, 1.1, .85]; top = (.62 if tall else .34) * np.exp(-(px * px + pz * pz) * 2.2) * r.uniform(.65, 1.2); py = top - size[1]
        a = turn + r.normal(0, .10) + (np.pi / 2) * r.integers(0, 2); t1, t2 = r.normal(0, .13, 2); ca, sa = np.cos(a), np.sin(a); Ry = np.array([[ca, 0, sa], [0, 1, 0], [-sa, 0, ca]]); Rx = np.array([[1, 0, 0], [0, np.cos(t1), -np.sin(t1)], [0, np.sin(t1), np.cos(t1)]]); Rz = np.array([[np.cos(t2), -np.sin(t2), 0], [np.sin(t2), np.cos(t2), 0], [0, 0, 1]])
        n = r.normal(size=3); n[1] = abs(n[1]) + .35; n /= np.linalg.norm(n); B.append([px, py, pz, size[0], max(size[1], .55 * abs(py) + .2), size[2], *n, r.uniform(.72, 1.0) * np.abs(n * size).sum()]); M.append(Ry @ Rx @ Rz)
    N_ = 76; f = np.zeros((N_, N_, N_), 'f4'); rock_field(N_, -1.15, 1.15, np.array(B), np.array(M), seed, f)
    P, T, _, _ = marching_cubes(np.pad(f, 1, constant_values=1.), 0.); P = (P - 1) / (N_ - 1) * 2.3 - 1.15; T = T[:, ::-1]
    keep = P[T][:, :, 1].max(1) > -.42; T = T[keep]; u, inv = np.unique(T, return_inverse=True); return P[u], inv.reshape(-1, 3)
for k in range(8):
    P, T = boulder(500 + k * 13, k % 3 == 0)
    for tag, faces in (('a', 900), ('b', 170)):
        p, t = fs.simplify(P.astype('f4'), T.astype('i4'), target_count=faces, agg=5); add(f'rock{k}{tag}', 'rock', p, orient(p, t), 28)

# ---- the sky each corner can see ------------------------------------------------------------------------------
@njit(cache=True, parallel=True)
def open_sky(P, N, A, E1, E2, dirs, reach, out):
    for i in prange(len(P)):
        got = 0.0; tot = 0.0
        for q in range(len(dirs)):
            dx, dy, dz = dirs[q]; w = dx * N[i, 0] + dy * N[i, 1] + dz * N[i, 2]
            if w <= .02: continue
            tot += w; ox, oy, oz = P[i, 0] + N[i, 0] * reach * .004, P[i, 1] + N[i, 1] * reach * .004, P[i, 2] + N[i, 2] * reach * .004; hit = 1e9
            for t in range(len(A)):
                px = dy * E2[t, 2] - dz * E2[t, 1]; py = dz * E2[t, 0] - dx * E2[t, 2]; pz = dx * E2[t, 1] - dy * E2[t, 0]; det = E1[t, 0] * px + E1[t, 1] * py + E1[t, 2] * pz
                if abs(det) < 1e-12: continue
                s0, s1, s2 = ox - A[t, 0], oy - A[t, 1], oz - A[t, 2]; u = (s0 * px + s1 * py + s2 * pz) / det
                if u < 0 or u > 1: continue
                qx = s1 * E1[t, 2] - s2 * E1[t, 1]; qy = s2 * E1[t, 0] - s0 * E1[t, 2]; qz = s0 * E1[t, 1] - s1 * E1[t, 0]; v = (dx * qx + dy * qy + dz * qz) / det
                if v < 0 or u + v > 1: continue
                d = (E2[t, 0] * qx + E2[t, 1] * qy + E2[t, 2] * qz) / det
                if 1e-4 < d < hit: hit = d
            got += w * (1.0 if hit > reach else (hit / reach) ** .7)
        out[i] = got / max(tot, 1e-6)
n = 140; k = np.arange(n) + .5; ph = np.arccos(1 - 2 * k / n); th = np.pi * (1 + 5 ** .5) * k; DIRS = np.c_[np.cos(th) * np.sin(ph), np.cos(ph), np.sin(th) * np.sin(ph)]
def family(p): return p['name'].replace('light_glass', 'light')
groups = {}
for p in parts: groups.setdefault(family(p), []).append(p)
for fam, list_ in groups.items():
    P, T, k = [], [], 0
    for p in list_:
        if p['material'] == 'lantern': continue
        P.append(p['P']); T.append(p['T'] + k); k += len(p['P'])
    P, T = np.vstack(P), np.vstack(T); A, E1, E2 = P[T[:, 0]], P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]; reach = dict(light=8, sock=1, yard=9, shelter=9, target=5).get(fam, .55)
    for p in list_: ao = np.zeros(len(p['P'])); open_sky(p['P'], p['N'], A, E1, E2, DIRS, float(reach), ao); p['ao'] = ao
    print(fam, len(T), 'faces')

# ---- pack -------------------------------------------------------------------------------------------------------
blob = bytearray(); man = {}
def put(a):
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(a.tobytes()); return o
for p in parts:
    P = p['P']; lo, hi = P.min(0), P.max(0); hi = np.maximum(hi, lo + 1e-6); c = np.repeat((p['ao'] * 255)[:, None], 3, 1)
    if p['tint'] is not None: c = np.clip(np.array(p['tint']) ** (1 / 2.2) * (np.clip(p['ao'], 0, 1) ** .45)[:, None], 0, 1) * 255
    small = len(P) < 65536
    man.setdefault(p['name'], []).append(dict(m=p['material'], n=len(P), i=int(p['T'].size), b=[round(float(v), 5) for v in (*lo, *hi)], ib=2 if small else 4, p=put(np.round((P - lo) / (hi - lo) * 65535).astype('<u2')), no=put(np.clip(np.round(p['N'] * 127), -127, 127).astype('i1')), c=put(np.clip(c, 0, 255).round().astype('u1')), x=put(p['T'].astype('<u2' if small else '<u4'))))
json.dump(dict(assets=man), open(OUT + '/made.json', 'w'), separators=(',', ':')); open(OUT + '/made.bin', 'wb').write(blob); print('made', len(blob), {k: sum(q['i'] // 3 for q in v) for k, v in man.items()})
