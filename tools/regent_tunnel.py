"""The road tunnel under Fort Regent: where it runs, how high its road lies, and the cutting at each of its mouths.

The survey the ground is made of has no cutting, and its hill stands over the mapped road at both ends. Here a slot with upright
sides is let into the hill in front of each mouth, and the road down to the town is laid level through what the survey heaps on it.
The ground has one height for every point, so where a slot's sides are upright the squares it cuts through are taken out of the tile
and pieces cut along its edge are laid in their place: a floor on one side of the line and the hill on the other. The painter,
the town, the cars and the landmark all read this file, so that they agree.

A distance here is along the tunnel from its west mouth, or out from a mouth's face; heights are metres over the page's sea.
From the map: the line, 213 m as drawn, with a lane each way, and the roads that meet it. From two written accounts: a single bore 253 m long, almost 9 m wide and 7 m
high, lined with concrete, with a fenced footway along each wall. Estimates: the road's height all the way through (5 m at the harbour, 21 m at the
roundabout, taken from the ground where the roads meet it), the length and splay of the cuttings and the height of their sides."""
import numpy as np
from scipy.interpolate import PchipInterpolator
from shapely.geometry import LineString, Polygon

SEA = -82.6
WEST, EAST = np.array([3174.24, -6213.65]), np.array([3288.63, -6393.28])
LONG = float(np.hypot(*(EAST - WEST))); ALONG = (EAST - WEST) / LONG; ACROSS = np.array([-ALONG[1], ALONG[0]])
# The faces of the two portals. The east one stands 4 m out from where the map has it, so that the street over it keeps its width.
FACES = (0., 217.)
HALF, LANE, CROWN = 4.0, 2.1, 6.4                      # half the bore's width, and how far each lane lies from the middle, and the height of the vault over the road
DEEP = 27.                                 # how much of the bore is built behind each face
LOW, HIGH = -95., 275.                     # nothing past these is changed
_level = PchipInterpolator([-95, -70, -60, -30, 0, 14, 203, 217, 235, 250, 262, 275], [3.9, 4.0, 4.05, 4.3, 5.0, 5.8, 20.2, 20.9, 20.8, 20.5, 19.6, 18.5])
level = lambda t: _level(np.clip(t, LOW, HIGH))
# Each slot as (distance along, distance across), from the end of one side round by the face to the end of the other.
SLOTS = ([(-26., -5.6), (0., -5.), (0., 5.), (-26., 7.8)], [(245., 6.6), (217., 5.), (217., -5.), (245., -11.4)])
# How far to each side the road lies level, and the shoulder beyond it: on the way down from the west mouth that is wide enough for the
# phone's squares of ten metres, which would otherwise lean the bank out over the outer lane.
_ROAD = ([-95, -70, -60, -50, -26, 0, 217, 245, 260, 275], [-12.5, -8.2, -7., -5.8, -5.6, -5., -5., -11.4, -14.8, -25.], [40., 12., 10.6, 7.8, 7.8, 5., 5., 6.6, 7.6, 12.])
_EDGE = ([-95, -70, -60, -50, -36, -26, 0, 217, 245, 260, 275], [-12.5, -8.8, -8.8, -8.8, -8.8, -5.6, -5., -5., -11.4, -14.8, -25.], [40., 17., 15., 14.5, 13., 7.8, 5., 5., 6.6, 7.6, 12.])

def to(x, z): return (np.asarray(x) - WEST[0]) * ALONG[0] + (np.asarray(z) - WEST[1]) * ALONG[1], (np.asarray(x) - WEST[0]) * ACROSS[0] + (np.asarray(z) - WEST[1]) * ACROSS[1]
def at(t, s): return WEST[0] + ALONG[0] * t + ACROSS[0] * s, WEST[1] + ALONG[1] * t + ACROSS[1] * s
slots = [Polygon([at(*p) for p in s]) for s in SLOTS]
# Each mouth with the bore that is built behind it, and the height its vault stays under.
mouths = [(float(level(f + e * DEEP)) + CROWN + 1, Polygon([at(f + e * a, s) for a, s in ((-12, -HALF - 1), (-12, HALF + 1), (DEEP, HALF + 1), (DEEP, -HALF - 1))])) for f, e in zip(FACES, (1, -1))]

def cut(x, z, y, within=None):
    """The hill `y` with the cuttings let into it. `within` says that every point counts as in a slot, or that none does."""
    t, s = to(x, z); lo, hi = np.interp(t, _EDGE[0], _EDGE[1]), np.interp(t, _EDGE[0], _EDGE[2]); road = level(t)
    beside = np.maximum(np.maximum(lo - s, s - hi), 0)
    out = np.maximum(FACES[0] - t, t - FACES[1]); back = np.where(t < 100, 26., 28.) - out
    # A bank on each side beyond the walls, which climbs back to the hill's own height beside them.
    bank = np.where((out > 0) & (t > LOW) & (t < HIGH), np.minimum(y, road + 1.1 * beside + np.maximum(0, back)), y)
    slot = (out >= 0) & (back >= 0) & (beside <= 0) if within is None else within
    return np.where(slot, road, bank)

def harbour(x, z, y, ground, quay):
    """The height of the roads and lamps round the harbour. Its ground is drawn lower than the survey the roads were measured on, by three
    metres before the west mouth and by more to the south, and no bridge stands there: cars and lamps stand on what is drawn, or on the quays' own paving."""
    here = (x > 2860) & (x < 3930) & (z > -6300) & (z < -5780); return np.where(here, np.maximum(ground, np.minimum(y, quay)), y)

def cars(x, z, heading, y, ground):
    """The height of each car's road: the tunnel's own inside it, the ground as drawn in the cuttings and along the roads that lead to them, and `y` anywhere
    else. The streets over the hill cross the line, and are told apart by the way they run."""
    t, s = to(x, z); way = np.abs(np.cos(heading) * ALONG[0] + np.sin(heading) * ALONG[1]); lo, hi = np.interp(t, _EDGE[0], _EDGE[1]), np.interp(t, _EDGE[0], _EDGE[2])
    bore = (t >= FACES[0]) & (t <= FACES[1]) & (np.abs(s) < HALF) & (way > .9); out = np.maximum(FACES[0] - t, t - FACES[1])
    return np.where(bore, level(t) + SEA, np.where((out > 0) & (out < 60) & (s > lo) & (s < hi), ground, y)), bore

def bore():
    """What the page needs to hide a car in the tunnel: the west face and the way in from it; the length between the faces, half the width, the height
    and how far in a lamp still shows; the road's height at each face, and one that every road over the tunnel is above."""
    return dict(at=[*(round(float(v), 4) for v in (*WEST, *ALONG))], size=[FACES[1], HALF, CROWN, DEEP - 5], high=[round(float(level(f)) + SEA, 2) for f in FACES] + [float(level(FACES[1])) + SEA + 1.4, 0])

def road(x, z, wide=4.):
    """Whether a point is on the road down from the west mouth, or so far beside it."""
    t, s = to(x, z); return (t > LOW) & (t < 2) & (s > np.interp(t, _ROAD[0], _ROAD[1]) + 3 - wide) & (s < np.minimum(np.interp(t, _ROAD[0], _ROAD[2]), 14) - 3 + wide)

def painted(points):
    """Whether a mapped way is the tunnel's own road or one of its footways, which nothing on the hill shows."""
    t, s = to(*np.asarray(points, float).T); return bool((np.abs(s) < 1.).all() and t.min() > -1 and t.max() < LONG + 1 and np.ptp(t) > 100)

def pieces(x0, z0, size, n, heights):
    """What a tile of n by n points needs in place of the squares that a slot's upright sides cross: the squares' numbers, then corners (x and z from
    the tile's own corner in parts of its side, and height) and triangles, those of the slots' floors first. `heights` gives the ground with `within` set."""
    step = size / (n - 1); gone, floor, hill = [], [], []
    for quad in slots:
        ring = np.array(quad.exterior.coords)[:-1]; sides = [(ring[k], ring[k + 1]) for k in range(3)]; line = quad.exterior.difference(LineString([ring[3], ring[0]]).buffer(1e-6))
        a, b, c, d = quad.bounds; I = range(max(0, int((a - x0) / step) - 1), min(n - 1, int((c - x0) / step) + 2)); J = range(max(0, int((b - z0) / step) - 1), min(n - 1, int((d - z0) / step) + 2))
        turn = np.sign((ring[1] - ring[0])[0] * (ring[2] - ring[0])[1] - (ring[1] - ring[0])[1] * (ring[2] - ring[0])[0])
        for j in J:
            for i in I:
                q = [(x0 + i * step, z0 + j * step), (x0 + i * step, z0 + (j + 1) * step), (x0 + (i + 1) * step, z0 + j * step), (x0 + (i + 1) * step, z0 + (j + 1) * step)]
                if not Polygon([q[0], q[1], q[3], q[2]]).intersects(line): continue
                gone.append(j * (n - 1) + i); X, Z = np.array(q).T; low, high = heights(X, Z, True), heights(X, Z, False)
                for tri in ((0, 1, 2), (2, 1, 3)):
                    p = np.array([q[k] for k in tri]); M = np.linalg.inv(np.c_[p, np.ones(3)]); planes = [M @ np.array(h)[list(tri)] for h in (low, high)]; rest = p
                    # The hill keeps its own triangles, cut off along the edge, so nothing shows where a whole square meets a cut one.
                    for e in range(4):
                        o, v = ring[e], ring[(e + 1) % 4] - ring[e]; inside = lambda k: turn * (v[0] * (k[1] - o[1]) - v[1] * (k[0] - o[0])); keep, cast = [], []
                        for k in range(len(rest)):
                            g, h = rest[k], rest[(k + 1) % len(rest)]; a_, b_ = inside(g), inside(h); (keep if a_ >= 0 else cast).append(g)
                            if a_ * b_ < 0: m = g + (h - g) * a_ / (a_ - b_); keep.append(m); cast.append(m)
                        # Past the open end the road goes on, so what is cut off there lies as low as the floor.
                        if len(cast) > 2: (floor if e == 3 else hill).append((np.array(cast), planes[0 if e == 3 else 1]))
                        rest = np.array(keep)
                        if len(rest) < 3: break
                    else: floor.append((rest, planes[0]))
    if not gone: return None
    corners, tri, count = {}, [], 0
    for k, (p, m) in enumerate(floor + hill):
        area = sum((p[i][0] - p[0][0]) * (p[i + 1][1] - p[0][1]) - (p[i][1] - p[0][1]) * (p[i + 1][0] - p[0][0]) for i in range(1, len(p) - 1))
        if abs(area) < 1e-3: continue
        p = p[::-1] if area > 0 else p; f = [corners.setdefault((round(float((x - x0) / size), 5), round(float((z - z0) / size), 5), round(float(m @ (x, z, 1)), 2)), len(corners)) for x, z in p]; tri += [i for c in range(1, len(p) - 1) for i in (f[0], f[c], f[c + 1])]
        if k < len(floor): count += len(p) - 2
    return dict(gone=sorted(set(gone)), at=[v for c in corners for v in c], tri=tri, floor=count)
