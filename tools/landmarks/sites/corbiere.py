"""La Corbiere: the lighthouse on its rock with all that stands round it, the causeway and its slip, and the keepers' house
at the landward end. The ground brings the mass of the two crags; the broken outline of both is here."""
import math

import numpy as np
from shapely.geometry import LineString, Point, Polygon
from scipy.spatial import Voronoi

from shapes import clockwise, offset_loop
from landmarks.kit import ALL, FAR, MOST, NEAR, Site, plan
from landmarks.sites._west import at, turned, unit

SIDE = 'west'
TOWER, ROCK_FOOT = (2224.4, 2592.4), 22.            # the lens stands 15.6 above the foot: rebuild/picture/lights.js has its place
STORE, HOUSE, WING = 508737254, 210756952, 210756953
CAUSEWAY = [(2243, 2557), (2242, 2541), (2231, 2516), (2225, 2502), (2212, 2465), (2189, 2427), (2183, 2419), (2143, 2359), (2107, 2304), (2101, 2280)]
SLIP = [(2101, 2280), (2094, 2255), (2088, 2234), (2085, 2221)]

WHITE = ('render', (.95, .95, .92))
SHADED = ('render', (.60, .60, .57))
BROWN = ('concrete', (.27, .215, .155))
BRICK = ('rubble', (.40, .17, .115))
MOSSY = ('concrete', (.33, .29, .20))
GREEN = ('metal', (.012, .075, .062))
PATH = ('concrete', (.37, .315, .245))
SIDES = ('rubble', (.30, .25, .20))
STONE = ('rubble', (.47, .37, .30))
ROOF = ('metal', (.30, .32, .31))
RED = ('room', (.75, .05, .03))
ROSE = [(1., .80, .70), (.96, .75, .65), (.90, .76, .69), (1., .85, .73), (.84, .72, .66)]


def way(bearing):
    """A compass bearing as a direction in the plan."""
    b = math.radians(bearing)
    return -math.cos(b), -math.sin(b)


def off(bearing, distance, y=None):
    x, z = way(bearing)
    return (x * distance, z * distance) if y is None else (x * distance, y, z * distance)


def wire(s, surface, a, b, radius):
    """A thin bar with no ends, for rails and glazing."""
    a, b = np.array(a, float), np.array(b, float)
    d = (b - a) / np.linalg.norm(b - a)
    u = np.cross(d, [0, 1, 0] if abs(d[1]) < .9 else [1, 0, 0])
    u /= np.linalg.norm(u)
    v = np.cross(d, u)
    ring = [u * math.cos(k * math.tau / 3) + v * math.sin(k * math.tau / 3) for k in range(3)]
    P = [p + radius * q for p in (a, b) for q in ring]
    return s.mesh(surface, P, [(i, (i + 1) % 3, (i + 1) % 3 + 3, i + 3) for i in range(3)], uv=np.zeros((6, 3, 2)), crease=180)


def rail(s, points, height=1.05, bars=2, surface='metal_white', closed=False, thick=.035):
    n = len(points)
    for i, (x, y, z) in enumerate(points):
        wire(s, surface, (x, y, z), (x, y + height, z), thick)
        if i < n - 1 or closed:
            a, b, c = points[(i + 1) % n]
            for k in range(bars):
                h = height * (1 - k / bars)
                wire(s, surface, (x, y + h, z), (a, b + h, c), thick * .8)


def boulder(s, x, z, foot, top, size, turn, seed, sides=5, tint=ROSE[0], crown=.42):
    """A jointed block: upright faces, a shoulder, and a crown that leans."""
    r, c, d = np.random.default_rng(seed), *unit(turn)
    a = (np.arange(sides) + r.uniform(-.28, .28, sides)) * math.tau / sides
    out = np.c_[np.cos(a) * size[0], np.sin(a) * size[1]] * r.uniform(.80, 1.12, (sides, 1))
    lean, slope = r.uniform(-.12, .12, 2) * (top - foot) * .5, r.uniform(-.28, .28, 2)
    P = []
    for k, (h, w) in enumerate(((0, 1.08), (r.uniform(.62, .80), 1.), (1, crown))):
        q = out * w * r.uniform(.93, 1.07, (sides, 1)) + lean * h
        y = foot + (top - foot) * h + (q @ slope if k == 2 else 0) + (r.uniform(-.7, .7, sides) if k == 1 else 0)
        P += [(x + u * c - v * d, float(e), z + u * d + v * c) for (u, v), e in zip(q, np.broadcast_to(y, sides))]
    F = [(k * sides + i, (k + 1) * sides + i, (k + 1) * sides + (i + 1) % sides, k * sides + (i + 1) % sides) for k in (0, 1) for i in range(sides)]
    return s.mesh(('rock', tint), P, F + [tuple(range(3 * sides - 1, 2 * sides - 1, -1))], uv=np.zeros((5 * sides - 2, 3, 2)), crease=24)


def along(line, d):
    p = LineString(line).interpolate(d)
    return p.x, p.y


# ---- the tower -------------------------------------------------------------------------------------------------------
def tower(s, f):
    for level, n in ((NEAR, 32), ('m', 14)):
        with s.only(level):
            s.revolve(WHITE, (0, 0), [(4.25, f - .1), (4.05, f + 2.2), (4.14, f + 2.25), (4.14, f + 2.5), (2.8, f + 2.5)], n, cap=False, crease=28)
            s.revolve(WHITE, (0, 0), [(2.86, f + 2.5), (2.80, f + 4.55), (2.87, f + 4.62), (2.84, f + 4.85), (2.5, f + 5.05)], n, cap=False, crease=32)
            s.revolve(WHITE, (0, 0), [(2.52, f + 5.05), (2.38, f + 6.7), (2.29, f + 8.6), (2.22, f + 10.6), (2.19, f + 12.1)], n, cap=False, crease=40)
            s.revolve(WHITE, (0, 0), [(2.19, f + 12.1), (2.31, f + 12.2), (2.31, f + 12.38), (2.50, f + 12.5), (2.66, f + 12.75), (2.70, f + 13.), (2.64, f + 13.25), (2.46, f + 13.4), (1.3, f + 13.4)], n, cap=False, crease=42)
            s.revolve(WHITE, (0, 0), [(1.36, f + 13.4), (1.36, f + 14.3), (1.46, f + 14.35), (1.46, f + 14.45), (.02, f + 14.45)], n // 2, cap=False, crease=30)
            s.revolve(WHITE, (0, 0), [(1.44, f + 16.75), (1.60, f + 16.8), (1.58, f + 16.95), (1.44, f + 17.35), (1.14, f + 17.8), (.74, f + 18.1), (.66, f + 18.15), (.66, f + 18.5), (.76, f + 18.55), (.66, f + 18.75), (.30, f + 18.95), (.04, f + 19.)], n // 2, cap=False, crease=50)
    with s.only(NEAR):
        # An open cage: the lens shows between its bars, and red panes stand towards the reefs.
        s.revolve('lantern', (0, 0), [(.30, f + 14.45), (.72, f + 14.8), (.86, f + 15.6), (.72, f + 16.4), (.30, f + 16.75)], 12, cap=False, crease=60)
        for i in range(12):
            wire(s, WHITE, at((0, 0), i * 30, 1.40, f + 14.45), at((0, 0), i * 30, 1.47, f + 16.75), .04)
            for y in (15.2, 16.):
                wire(s, WHITE, at((0, 0), i * 30, 1.43, f + y), at((0, 0), i * 30 + 30, 1.43, f + y), .025)
        for b in (75, 105, 135):
            s.pane(RED, off(b, 1.38, f + 15.6), way(b), (.66, 2.1), 0, glow=.08)
        rail(s, [at((0, 0), i * 30, 2.42, f + 13.4) for i in range(12)], closed=True)
        rail(s, [at((0, 0), i * 24, 3.98, f + 2.5) for i in range(15) if not 279 < i * 24 < 305])
        wire(s, 'metal_dark', (0, f + 19, 0), (0, f + 20.3, 0), .035)
        for a in (20, 110):
            c, d = unit(a)
            wire(s, 'metal_dark', (-c * .5, f + 19.75, -d * .5), (c * .5, f + 19.75, d * .5), .03)
        s.box('metal_dark', (.45, f + 20.15, 0), (.5, .3, .03))
        x, z = off(20, 2.45)
        wire(s, 'metal_white', (x, f + 13.4, z), (x, f + 19.6, z), .035)
        s.box('red', off(235, 2.5, f + 13.95), (.25, .5, .25))
    with s.only('m'):
        s.revolve('lantern', (0, 0), [(1.30, f + 14.45), (1.30, f + 16.75)], 9, cap=False, crease=60)
        for i in range(6):
            wire(s, WHITE, at((0, 0), i * 60, 1.36, f + 14.45), at((0, 0), i * 60, 1.40, f + 16.75), .06)
    with s.only(MOST):
        s.lid(WHITE, [(1.58 * unit(a)[0], 1.58 * unit(a)[1]) for a in range(0, 360, 30)], f + 16.74, up=False)
        # The door stands in the foot drum over the stair, and a window above it.
        s.box(WHITE, off(112, 2.42, f + 3.95), (1.25, 2.9, .96), 112 + 270, bottom=False)
        s.pane(GREEN, off(112, 2.9, f + 3.8), way(112), (.92, 2.5))
        for b, y, r in ((112, 11.2, 2.2), (202, 8.1, 2.30), (202, 5.75, 2.43), (28, 8.1, 2.30)):
            s.pane('dark', off(b, r, f + y), way(b), (.62, 1.15), .05)
    with s.only(FAR):
        s.revolve(WHITE, (0, 0), [(4.2, f - 1), (4.1, f + 2.5), (2.8, f + 2.5), (2.8, f + 4.8), (2.42, f + 5.2), (2.2, f + 12.1), (2.68, f + 12.7), (2.68, f + 13.4), (1.4, f + 13.4), (1.4, f + 14.45)], 9, cap=False, crease=50)
        s.revolve('lantern', (0, 0), [(1.4, f + 14.45), (1.4, f + 16.75)], 7, cap=False, crease=60)
        s.revolve(WHITE, (0, 0), [(1.58, f + 16.75), (1.25, f + 17.7), (.66, f + 18.2), (.66, f + 18.8), (.02, f + 19.)], 7, cap=False, crease=60)


def round_the_foot(s, f):
    """The platform's stone course, the white rooms against it, the brown block on the edge and the landing with its parapets."""
    with s.only(MOST):
        s.revolve(('rubble', (.34, .27, .22)), (0, 0), [(4.75, f - 4), (4.5, f + .02), (4.1, f + .02)], 18, cap=False)
    # The low white room on the south-east side, its door towards the stair.
    c, turn = off(150, 5.5), 150 + 270
    s.box(WHITE, (c[0], f + .75, c[1]), (4.2, 3.7, 2.7), turn, bottom=False)
    s.box(WHITE, (c[0], f + 2.68, c[1]), (4.5, .18, 3.), turn)
    with s.only(MOST):
        n, t = way(150), way(60)
        s.pane(GREEN, (c[0] + n[0] * 1.35, f + 1.45, c[1] + n[1] * 1.35), n, (.95, 1.05))
        s.pane(GREEN, (c[0] + t[0] * 2.1, f + 1.2, c[1] + t[1] * 2.1), t, (.9, 2.))
    # The square white room to the west, with a tall flue on its corner.
    c, turn = off(262, 5.9), 262
    s.box(WHITE, (c[0], f + 1.05, c[1]), (3.5, 4.7, 3.4), turn, bottom=False)
    with s.only(MOST):
        s.box(WHITE, (c[0], f + 3.32, c[1]), (3.9, .28, 3.8), turn)
        n = way(172)
        s.pane('white', (c[0] + n[0] * 1.7, f + 1.9, c[1] + n[1] * 1.7), n, (1.05, 1.25))
        s.pane('dark', (c[0] + n[0] * 1.72, f + 1.9, c[1] + n[1] * 1.72), n, (.85, 1.05))
        x, z = c[0] + way(262)[0] * .4, c[1] + way(262)[1] * .4
        s.box(WHITE, (x, f + 4.9, z), (.4, 3.1, .4), turn, bottom=False)
    # The brown block, rounded in brick at its seaward end.
    o = s.outline(STORE)
    m = np.mean(o, 0)
    side = min(range(4), key=lambda i: -(o[i][1] + o[(i + 1) % 4][1]))
    p, q = np.array(o[side]), np.array(o[(side + 1) % 4])
    low = f - 6.2
    s.prism(BROWN, o, low, f + .35, ROOF)
    e = (p + q) / 2
    with s.only(MOST):
        s.revolve(BRICK, tuple(e), [(float(np.hypot(*(p - q))) / 2 - .1, low), (float(np.hypot(*(p - q))) / 2 - .1, f - .3)], 14, crease=40)
        for i in range(4):
            a, b = np.array(o[i]), np.array(o[(i + 1) % 4])
            n = np.array([-(b - a)[1], (b - a)[0]])
            n = n / np.hypot(*n) * (1 if n @ ((a + b) / 2 - m) > 0 else -1)
            if n[0] > .7 or n[0] < -.7:
                w = lambda k: a + (b - a) * k
                s.pane('dark', (*w(.75 if n[0] > 0 else .3), 0)[:1] + (f - 3.1,) + (float(w(.75 if n[0] > 0 else .3)[1]),), n, (.8, 1.9))
                for k in (.25, .48):
                    s.pane('dark', (float(w(k)[0]), f - 2.6, float(w(k)[1])), n, (.75, .5))
                s.pane('dark', (float(w(.35)[0]), f - .5, float(w(.35)[1])), n, (2.2, .55))
    with s.only(NEAR):
        rail(s, [(x + (m[0] - x) * .1, f + .35, z + (m[1] - z) * .1) for x, z in o], closed=True)
        x, z = m
        for k in range(3):
            c, d = unit(k * 120)
            wire(s, 'metal_grey', (x + c * .45, f + .35, z + d * .45), (x + c * .15, f + 2.9, z + d * .15), .04)
        s.box('metal_white', (x, f + 3., z), (1.6, .2, .3), 30)


def stair(s, f):
    """From the tower's door down to the landing, and along the ridge to the saddle. Returns its line."""
    top, line = off(112, 3.9), [off(112, 9.), off(114, 16), off(117, 27), (19.0, -34.6)]
    a, b = np.array(top), np.array(line[0])
    u = (b - a) / np.hypot(*(b - a))
    v = np.array([-u[1], u[0]])
    with s.only(MOST):
        P = []
        for k, y in ((0, 2.5), (1, .1)):
            for w in (-.75, .75):
                x, z = a + (b - a) * k + v * w
                P += [(x, f + y, z), (x, f - 3., z)]
        s.mesh(MOSSY, P, [(0, 2, 6, 4)])
        for w in (-.95, .95):
            p = [tuple(a + (b - a) * k + v * w) for k in (0, .5, 1)]
            s.curtain(WHITE, p, f - 3., lambda x, z: f + 3.4 - 2.4 * min(1, math.hypot(x - a[0], z - a[1]) / 5.1), .28)
    run = LineString(line)
    n = 56
    ds = np.linspace(0, run.length, n + 1)
    pts = [along(line, d) for d in ds]
    want = np.array([max(s.land(*p)) + .3 for p in pts])
    ys = np.maximum.accumulate(np.maximum(want, np.linspace(f + .1, 10.6, n + 1))[::-1])[::-1]
    ys = np.convolve(np.pad(ys, 3, mode='edge'), np.ones(7) / 7, 'valid')

    def strip(cuts, stepped):
        P, F = [], []
        for i in cuts:
            j = min(n, i + 1)
            i0 = max(0, i - 1)
            t = np.array(pts[j]) - pts[i0]
            w = np.array([-t[1], t[0]]) / np.hypot(*t) * .85
            for y in ([ys[max(0, i - 1)], ys[i]] if stepped else [ys[i]]):
                P += [(pts[i][0] - w[0], y, pts[i][1] - w[1]), (pts[i][0] + w[0], y, pts[i][1] + w[1])]
        for k in range(len(P) // 2 - 1):
            F.append((2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2))
        part = s.mesh(MOSSY, P, F, crease=20)
        T = part['T']
        q = part['P']
        up = np.cross(q[T[:, 1]] - q[T[:, 0]], q[T[:, 2]] - q[T[:, 0]])[:, 1].sum()
        if up < 0:
            part['T'] = T[:, ::-1]
    with s.only(NEAR):
        strip(range(n + 1), True)
    with s.only('m'):
        strip(range(0, n + 1, 14), False)
    height = lambda x, z: float(np.interp(run.project(Point(x, z)), ds, ys))
    with s.only(MOST):
        for w in (-1.05, 1.05):
            side = list(run.offset_curve(w).simplify(.1).coords)
            q = [along(side, d) for d in np.linspace(0, LineString(side).length, 7)]
            s.curtain(STONE, q, lambda x, z: min(s.land(x, z)) - 1.2, lambda x, z: height(x, z) + (.85 if w > 0 else .45), .4)
    with s.only(FAR):
        s.curtain(STONE, [line[0], line[2], line[3]], lambda x, z: height(x, z) - 3, lambda x, z: height(x, z) + .5, 2.2)
    return run, height


def saddle(s, run):
    """The glazed hut on its store, the paved place at the causeway's head, and the small store across the path."""
    end = np.array(run.coords[-1])
    u = end - np.array(run.coords[-2])
    u = u / np.hypot(*u)
    v = np.array([-u[1], u[0]]) * (1 if -u[1] > 0 else -1)          # towards the south
    turn = math.degrees(math.atan2(u[1], u[0]))
    c = end + v * 4.3 - u * 2.6
    low = min(s.land(*(c + u * a + v * b))[0] for a in (-3, 3) for b in (-2, 2)) - 1.5
    s.box(BROWN, (c[0], (low + 11.) / 2, c[1]), (6.2, 11. - low, 4.4), turn, bottom=False)
    s.box(WHITE, (c[0], 12.5, c[1]), (6., 3., 4.2), turn, bottom=False)
    s.box(ROOF, (c[0], 14.15, c[1]), (6.6, .3, 4.8), turn)
    with s.only(MOST):
        for n, half, w in ((u, 3., 3.6), (-v, 2.1, 5.4), (v, 2.1, 5.4)):
            p = c + n * half
            s.pane('dark', (p[0], 12.75, p[1]), n, (w, 1.7), .05)
            t = np.array([n[1], -n[0]])
            for i in range(6 if half > 2.5 else 8):
                q = p + t * (i / (5 if half > 2.5 else 7) - .5) * w + n * .1
                s.box(WHITE if half < 2.5 else GREEN, (q[0], 12.75, q[1]), (.12, 1.7, .12) if half < 2.5 else (.45, 1.7, .12), math.degrees(math.atan2(t[1], t[0])), bottom=False)
        p = c + u * 3.1 - v * .8
        s.pane(GREEN, (p[0], 9.6, p[1]), u, (1., 2.1))
    # The paved place and its walls.
    m = end + u * 5.5 + v * 3.6
    low = min(s.land(*(m + u * a + v * b))[0] for a in (-4, 4) for b in (-3, 3)) - 1.5
    with s.only(MOST):
        s.box(MOSSY, (m[0], (low + 9.3) / 2, m[1]), (8.6, 9.3 - low, 5.4), turn, bottom=False)
        rim = [m + u * a + v * b for a, b in ((-4.1, 2.5), (4.1, 2.5), (4.1, -1.5))]
        s.curtain(MOSSY, [tuple(p) for p in rim], 9.2, 10.2, .35)
    k = end + u * 2.8 - v * 4.4
    low = min(s.land(*(k + u * a + v * b))[0] for a in (-2, 2) for b in (-2, 2)) - 1.5
    s.box(MOSSY, (k[0], (low + 11.7) / 2, k[1]), (3.8, 11.7 - low, 3.3), turn, bottom=False)
    with s.only(MOST):
        s.box(ROOF, (k[0], 11.8, k[1]), (4.3, .22, 3.8), turn)
        s.pane(GREEN, tuple(k + u * 1.9)[:1] + (10., float((k + u * 1.9)[1])), u, (.9, 2.))
        g = k + u * 5.8
        low = min(s.land(*(g + u * a + v * b))[0] for a in (-3, 3) for b in (-1, 1)) - 1.5
        s.box(MOSSY, (g[0], (low + 8.6) / 2, g[1]), (7.4, 8.6 - low, 2.6), turn, bottom=False)
    return [(Point(c).buffer(3.6), 8.4), (Point(m).buffer(4.4), 9.), (Point(k).buffer(2.4), 9.), (Point(g).buffer(3.), 8.4)]


# ---- the rock --------------------------------------------------------------------------------------------------------
# Peaks that a photograph shows: x, z, height, half widths, turn.
SPIRES = [
    (37, -57, 23.4, 2.4, 1.9, 20), (41, -62, 21.6, 3.2, 2.4, 60), (33, -62, 19.5, 3., 2.6, 10), (36, -51, 17.5, 3.4, 2.6, 80), (45, -69, 20.2, 2.2, 1.8, 35), (50, -73, 18.6, 3.2, 2.6, 15), (47, -64, 17.5, 3.6, 2.8, 70),
    (55, -79, 17.2, 2.2, 1.7, 50), (59, -84, 14.5, 3.4, 2.6, 5), (52, -67, 14.8, 3.6, 3., 30), (41, -74, 15.2, 3.4, 2.8, 55), (29, -55, 13.5, 3.6, 2.8, 25), (66, -80, 9.5, 4., 3., 40), (71, -72, 8.2, 3.6, 2.8, 75),
    (3.2, -19.5, 21.2, 1.9, 1.5, 25), (1.0, -23.5, 18.4, 2.4, 1.9, 60), (10.5, -30.6, 17.2, 1.3, 1.1, 15), (12.6, -26.8, 15.6, 1.8, 1.4, 70), (8.5, -33, 13.8, 2.2, 1.6, 40),
    (-12.6, 6.5, 19.4, 4., 3.2, 20), (-11.2, -4, 19.8, 4., 3.4, 75), (-9.5, -11.5, 18.8, 3.6, 3., 45), (-6.5, 12.5, 18.6, 3.8, 3.2, 10), (-18.5, 2.5, 13.6, 3.6, 3., 65), (-17, -8.5, 12.8, 3.8, 3., 30), (-24, 8, 10.4, 1.9, 1.6, 15), (-17, 13, 12., 3.6, 3., 50),
    (11.8, 6, 19.6, 3.8, 3., 60), (9.6, 11.2, 18.6, 3.4, 2.8, 25), (13.6, -2.5, 18.4, 3.8, 3., 15), (12.6, -10.5, 16.4, 3.8, 3., 80), (18.5, 2, 13.2, 3.6, 3., 35), (17.5, 11, 12.4, 3.8, 3., 70), (3.5, 20.5, 17.6, 3.6, 2.8, 30), (-4, 20, 15.4, 3.8, 3., 55),
    (3, 29, 13.4, 4., 3., 10), (-2.5, 35, 11.4, 4., 3.2, 45), (8.5, 38, 10.2, 3.8, 3., 70), (2, 46, 10.6, 4.2, 3.2, 20), (11, 52, 9.6, 4., 3., 50), (3, 58, 8.6, 4.2, 3.2, 75), (12, 64, 8.2, 3.8, 3., 15),
    (-56, 10, 9.6, 4.2, 3., 30), (-50, 13, 8.6, 4., 3.2, 65), (-62, 16, 8.4, 4., 3.2, 5), (-57, 22, 7.8, 3.8, 3., 50), (-44, 8, 7.4, 4., 3., 20), (-35, 14, 7.2, 4., 3.2, 75), (-29, 36, 6.8, 4.2, 3.2, 35),
    (26, 22, 8.6, 4., 3.2, 40), (36, 28, 8.4, 4.2, 3.4, 65), (47, 32, 7.8, 4.2, 3.2, 15), (54, 38, 6.6, 3.8, 3., 50),
]


def rocks(s, caps, run, f):
    """The rock as jointed blocks standing side by side: each has a leaning crown and sides that go down to its neighbours."""
    r = np.random.default_rng(40)
    peak = np.array([(x, z, top, (a + b) / 2) for x, z, top, a, b, _ in SPIRES])
    ridge, level = run

    def target(p, step=4.):
        d = np.hypot(peak[:, 0] - p[0], peak[:, 1] - p[1])
        want = float((peak[:, 2] - 2.1 * np.maximum(0, d - peak[:, 3])).max())
        q = Point(p)
        want = max(want, level(*p) - .4 - 1.3 * max(0., ridge.distance(q) - 2.2), f - 1.3 - 2.4 * max(0., math.hypot(*p) - 9.))
        g = s.land(*p)
        if (d.min() < 13 and g[1] > 3.6) or g[1] > 8:
            want = max(want, g[1] + .7)
        for shape, high in caps:
            k = shape.distance(q)
            if k < 6:
                want = min(want, (high(*p) if callable(high) else high) - .5 + 2. * max(0., k - .5 * step))
        near = math.hypot(*p)
        return min(want, f - .9 + .5 * max(0., near - 16.)), g[0]

    def skin(step, seed):
        r = np.random.default_rng(seed)
        c, d = unit(24)
        i, j = np.meshgrid(np.arange(-40, 41), np.arange(-40, 41), indexing='ij')
        u, v = (i + (j % 2) * .5 + r.uniform(-.27, .27, i.shape)) * step * 1.22, (j + r.uniform(-.27, .27, i.shape)) * step * .86
        X = np.c_[(u * c - v * d).ravel(), (u * d + v * c).ravel()]
        X = X[(X[:, 0] > -74) & (X[:, 0] < 84) & (X[:, 1] > -98) & (X[:, 1] < 78)]
        T = np.array([target(p, step) for p in X])
        top = T[:, 0] + r.uniform(-.09, .16, len(X)) * step
        stands = (top > T[:, 1] - .2) & (top > 6.2)
        vor = Voronoi(X)
        beside = {}
        for m, n in vor.ridge_points:
            beside.setdefault(m, []).append(n)
            beside.setdefault(n, []).append(m)
        # A block whose cell runs off the edge is left out, and its neighbours reach the ground instead.
        for k in np.nonzero(stands)[0]:
            cell = vor.regions[vor.point_region[k]]
            stands[k] = -1 not in cell and len(cell) > 2 and np.hypot(*(vor.vertices[cell] - X[k]).T).max() < 2.4 * step
        P, F = [], []
        for k in np.nonzero(stands)[0]:
            ring = vor.vertices[vor.regions[vor.point_region[k]]]
            a = np.argsort(np.arctan2(*(ring - X[k]).T[::-1]))
            ring = ring[a]
            # Corners nearer than a stride are one corner.
            ring = np.array([q for e, q in enumerate(ring) if math.dist(q, ring[e - 1]) > .42 * step])
            n = len(ring)
            if n < 3:
                continue
            low = min(min((top[m] if stands[m] else T[m, 1]) for m in beside[k]), top[k], T[k, 1] + .4) - 1.6
            lean, z = r.uniform(-.24, .24, 2), len(P)
            # Here and there one is left standing as a tooth.
            tooth = r.random() < .20 and top[k] > 8.5 and np.hypot(*X[k]) > 15
            rise = r.uniform(.25, .6) * step if tooth and all(shape.distance(Point(X[k])) > 3 for shape, _ in caps) else 0.
            crown = X[k] + (ring - X[k]) * (r.uniform(.66, .88, (n, 1)) if not rise else r.uniform(.30, .50, (n, 1)))
            P += [(x, low, y) for x, y in X[k] + (ring - X[k]) * 1.06] + [(x, min(top[k] + float((np.array((x, y)) - X[k]) @ lean) + rise + r.uniform(-.05, .05) * step, f - .5 + .5 * max(0., math.hypot(x, y) - 14.)), y) for x, y in crown]
            F.append((tuple(range(z + 2 * n - 1, z + n - 1, -1)), [(z + e, z + n + e, z + n + (e + 1) % n, z + (e + 1) % n) for e in range(n)], int(r.integers(3))))
        for tone in range(3):
            faces = [q for crown, sides, k in F if k == tone for q in [crown, *sides]]
            s.mesh(('rock', ROSE[tone]), P, faces, uv=np.zeros((sum(len(q) - 2 for q in faces), 3, 2)), crease=26)
    with s.only(NEAR):
        skin(5.5, 7)
    with s.only('m'):
        skin(8.6, 8)
    with s.only(MOST):
        for i, (x, z, top, a, b, turn) in enumerate(SPIRES):
            if a < 2.7:
                boulder(s, x, z, max(-2.5, s.land(x, z)[0] - 1.5), top + .8, (a, b), turn, 100 + i, 5, ROSE[i % 5])
    # From far off the ground is drawn in larger squares, so the whole of both crags stands here.
    with s.only(FAR):
        X, Z = np.meshgrid(np.arange(-72, 84, 8.), np.arange(-96, 76, 8.), indexing='ij')
        H = np.array([max(-3., t if t > g else g - .6) for t, g in map(target, zip(X.ravel(), Z.ravel()))]).reshape(X.shape)
        n = X.shape[1]
        F = []
        for i in range(X.shape[0] - 1):
            for j in range(n - 1):
                if H[i:i + 2, j:j + 2].max() > 5.5:
                    a, b, c, d = i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j
                    F += [(a, b, c), (a, c, d)] if abs(H[i, j] - H[i + 1, j + 1]) < abs(H[i, j + 1] - H[i + 1, j]) else [(a, b, d), (b, c, d)]
        s.mesh(('rock', ROSE[2]), np.c_[X.ravel(), H.ravel(), Z.ravel()], F, uv=np.zeros((len(F), 3, 2)), crease=180)


def lighthouse():
    s, f = Site('La Corbière lighthouse', TOWER, near=620, middle=2100), ROCK_FOOT
    tower(s, f)
    round_the_foot(s, f)
    run = stair(s, f)
    spots = saddle(s, run[0])
    head = LineString([(x - s.x, z - s.z) for x, z in CAUSEWAY])
    # What the rock must leave clear, and the level it may not pass there.
    caps = [(run[0].buffer(1.1), run[1]), (head.buffer(2.2), lambda x, z: s.land(x, z)[0]), (Polygon(s.outline(STORE)).buffer(.6), f - 3.4), (Point(0, 0).buffer(4.6), f),
            (LineString([(0, 0), off(262, 7.)]).buffer(1.9), f - .4), (LineString([(0, 0), off(150, 6.)]).buffer(1.9), f - .3), (LineString([(0, 0), off(112, 9.)]).buffer(1.2), f)] + spots
    rocks(s, caps, run, f)
    s.clear([(-3, 9), (5, 9), (5, 17), (-3, 17)])     # the map's own building where the brown block stands
    s.leave_bare(0, 0, 24)
    s.leave_bare(18, -32, 17)
    s.leave_bare(45, -66, 24)
    s.removes = ['landmark_3']
    s.sources += ['OpenStreetMap ways 499612356, 508737254, 177305478, 2957285: the tower, the block beside it, the stair and the shore',
                  'Height 19 m from the foot of the platform to the top of the dome (map tag); photographs on Wikimedia Commons and small aerial views, looked at only: widths, openings, rooms, stair, hut and the peaks of the rock']
    s.estimates += ['The hut, the stores and the paved place at the saddle', 'Heights of the peaks, against the tower in two photographs']
    return s


# ---- the causeway ----------------------------------------------------------------------------------------------------
def causeway():
    line = CAUSEWAY + SLIP[1:]
    s = Site('La Corbière causeway', (2160, 2400), near=700, middle=2600, far=9000)
    line = [(x - s.x, z - s.z) for x, z in line]
    run = LineString(line)
    ds = np.arange(0, run.length + 1, run.length / round(run.length / 2))
    pts = np.array([along(line, d) for d in ds])
    t = np.gradient(pts, axis=0)
    w = np.c_[-t[:, 1], t[:, 0]] / np.hypot(*t.T)[:, None]
    ground = np.array([max(s.land(*(p + q * k))[1] for k in (-1.75, 0, 1.75)) for p, q in zip(pts, w)])
    # A deck clear of the ground on both levels, easy from end to end.
    deck = ground + .18
    for _ in range(6):
        deck = np.maximum(ground + .18, np.convolve(np.pad(deck, 3, mode='edge'), np.ones(7) / 7, 'valid'))
    height = lambda x, z: float(np.interp(run.project(Point(x, z)), ds, deck))
    keep = [0]
    for i in range(1, len(ds)):
        # As few cuts as hold the line and the level.
        a = keep[-1]
        if i - a > 1:
            k = np.arange(a + 1, i)
            e = (ds[k] - ds[a]) / (ds[i] - ds[a])
            if (np.abs(deck[a] + (deck[i] - deck[a]) * e - deck[k]) > .10).any() or (np.hypot(*(pts[a] + (pts[i] - pts[a]) * e[:, None] - pts[k]).T) > .15).any() or i - a > 11:
                keep.append(i - 1)
    keep.append(len(ds) - 1)
    p = [tuple(pts[i]) for i in keep]
    # The sides go down into the lower of the two grounds at their foot, which is wider than the deck.
    foot = lambda x, z: min(height(x, z) - 2.6, min(s.land(x + 3.1 * c, z + 3.1 * d)[0] for c, d in map(unit, range(0, 360, 45))) - .5)
    s.curtain(SIDES, p, foot, lambda x, z: height(x, z), 3.4, coping=PATH, batter=1.35)
    with s.only(NEAR):
        for a, b, side in ((3, 17, 1), (ds[-1] - 62, ds[-1] - 48, -1)):
            k = [int(np.argmin(abs(ds - d))) for d in np.linspace(a, b, 6)]
            rail(s, [(pts[i][0] + w[i][0] * 1.55 * side, deck[i] - .02, pts[i][1] + w[i][1] * 1.55 * side) for i in k], surface='metal_dark', bars=2, thick=.04)
    for d in np.arange(6, run.length, 9.):
        q = along(line, d)
        s.leave_bare(*q, 5.2)
    s.sources += ['OpenStreetMap ways 8590985, 230930644 and 230930643: the line', 'Photographs on Wikimedia Commons, looked at only: about 4 m wide against people on it, sandy concrete with stone sides']
    s.estimates += ['Its height over the reef']
    return s


# ---- the keepers' house ----------------------------------------------------------------------------------------------
def keepers():
    s = Site('La Corbière keepers’ house', HOUSE)
    g = lambda x, z: (x - s.x, z - s.z)
    y = 10.9
    ring = [g(*p) for p in ((2052, 2203), (2051.5, 2211), (2057, 2217), (2066, 2217), (2075, 2213), (2082.5, 2206), (2083, 2194), (2081, 2186), (2068, 2186), (2062, 2196))]
    s.prism(STONE, ring, s.foot(ring), y - .05, 'turf', batter=.35)
    with s.only(MOST):
        s.curtain(STONE, [ring[i] for i in (1, 2, 3, 4, 5, 6)], y - .3, y + .75, .45)
    # Main range, its ridge to the gable that looks south; a lower return on the east.
    (x0, z0), (x1, z1), base = g(2069.2, 2195.2), g(2077.6, 2200.9), y
    c, l, w = ((x0 + x1) / 2, (z0 + z1) / 2), x1 - x0, z1 - z0
    s.box(STONE, (c[0], base + 2.4, c[1]), (l, 5.8, w), bottom=False)
    s.gable('slate', STONE, c, (l, w), 0, base + 5.2, 2.9, lap=.03)
    e = g(2075, 2193)
    s.box(STONE, (e[0], base + 2.3, e[1]), (5., 5.6, 4.6), bottom=False)
    s.gable('slate', STONE, e, (4.8, 4.8), 90, base + 5., 2.2, lap=.03, hip=1.6)
    stacks = [((c[0] - 2.9, c[1]), (1.8, .8)), ((c[0] + 1.6, c[1] + 2.), (.95, .95)), ((e[0], e[1] - 1.2), (.8, 1.3))]
    for (x, z), (a, b) in stacks:
        s.box(('rubble', (.42, .39, .36)), (x, base + 7.2, z), (a, 3.6, b), bottom=False)
        with s.only(MOST):
            s.box('white', (x, base + 8.95, z), (a + .3, .3, b + .3))
        with s.only(NEAR):
            for k in range(3 if a > 1 else 2):
                s.rod('tile', (x + (k - .5) * .45, base + 9.05, z), (x + (k - .5) * .45, base + 9.75, z), .13, .11, 5)
    with s.only(MOST):
        for x, z in ((x1, z0), (x1, z1), (x0, z1), (e[0] + 2.5, e[1] - 2.3)):
            s.box('white', (x, base + 2.55, z), (.62, 5.2, .62), bottom=False)
        lit = [(-.75, 1.5, 0), (.75, 1.5, 0), (0, 4.3, 70)]
        for d, h, on in lit:
            s.window((x1, base + h, c[1] + d), (1, 0), (.85, 1.7), on)
        s.window((e[0] + 2.5, base + 1.5, e[1]), (1, 0), (.85, 1.7), 90)
        s.window((c[0] - 1.6, base + 4.2, z1), (0, 1), (.8, 1.1))
    o = s.outline(WING)
    # The white flat-roofed wing takes the map's end nearest the house.
    p = [g(*q) for q in ((2065.9, 2200.2), (2068.8, 2204.8), (2057.8, 2211.7), (2055.0, 2207.1))]
    s.walls(WHITE, p, y - .5, y + 3.3)
    s.prism(WHITE, offset_loop(clockwise(p), .16), y + 3.3, y + 3.7, ROOF)
    with s.only(MOST):
        a, b = np.array(p[1]), np.array(p[2])
        n = np.array([(a - b)[1], -(a - b)[0]])
        n = n / np.hypot(*n)
        n = n if n[1] > 0 else -n
        for k in (.18, .42, .72):
            q = a + (b - a) * k
            s.window((float(q[0]), y + 1.9, float(q[1])), n, (1.7, 1.3), 80 if k < .3 else 0)
    # The walls that lead the slip up from the causeway.
    for q in ([(2074, 2222), (2081, 2231), (2088, 2247), (2093, 2263)], [(2091, 2221), (2096, 2236), (2101, 2252)]):
        q = [g(*v) for v in q]
        with s.only(ALL):
            s.curtain(STONE, q, lambda x, z: s.land(x, z)[0] - 1.2, lambda x, z: max(9.6, s.land(x, z)[1] + .9), .6)
    s.clear(s.outline(HOUSE), 2)
    s.clear(o, 1)
    s.leave_bare(-1, 8, 19)
    s.leave_bare(14, 40, 14)
    s.sources += ['OpenStreetMap ways 210756952 and 210756953: outlines, taken for the house and its wing by place and size', 'A photograph from the causeway on Wikimedia Commons, looked at only: gables, three stacks, white quoins, flat white wing, terrace walls']
    s.estimates += ['Eaves 5.2 m and ridge 8.1 m, against the mapped width', 'The line of the terrace and of the walls by the slip']
    return s


def build():
    return [lighthouse(), causeway(), keepers()]
