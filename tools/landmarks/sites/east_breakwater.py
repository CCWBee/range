"""St Catherine's Breakwater: one long level line of coursed granite in deep water, a wide roadway to the bay and a high walk
to the open sea, white rails along both, and the white block with its lattice light standing on the roadway at the head.

It begins as a neck of made ground, 25 m wide, with the car park on it, a sea wall to one side and the slip's road to the other.
The drawn ground cannot carry the neck: the phone's squares are wider than it is, and it is under water there. So the neck is
the site's own, from the bend back under the hill, wherever the ground of any level reaches it."""
import math

import numpy as np
from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union

from landmarks import ground
from landmarks.kit import MOST, NEAR, SEA, Site
from landmarks.sites._east_shared import AWAY, heights, strip, thrift
from shapes import clockwise, triangulate

SIDE = 'east'
STONE, WEED, PALE, RAIL = ('ashlar', (.42, .335, .275)), ('ashlar', (.150, .125, .100)), ('ashlar', (.56, .51, .46)), ('metal', (.74, .75, .74))
YARD, TARMAC, SETTS = ('concrete', (.175, .168, .155)), ('concrete', (.095, .095, .098)), ('paving', (.27, .205, .165))

# On the map's roads, in the game's plan: the shore road's loop round the cafe, the aisle of the car park, and the slip's road.
SHORE = [(-239, -12004), (-235, -12027), (-230, -12042), (-222, -12057), (-196, -12104), (-192, -12111), (-188, -12113), (-183, -12114), (-179, -12112), (-175, -12109), (-170, -12102), (-160, -12084), (-150, -12064), (-131, -12021)]
AISLE = [(-192, -12111), (-191, -12132), (-182, -12131), (-179, -12112)]
SLIPWAY = [(-160, -12084), (-154, -12088), (-157, -12094), (-169, -12120), (-176, -12145), (-177, -12165)]
# The sea wall's line from the hill to where the walk begins, and the bay's edge from the hill to the foot of the slip.
SEAWARD = [(-239.5, -12022), (-230.3, -12042), (-222.4, -12057.2), (-196.6, -12104), (-195.3, -12113)]
BAYWARD = [(-150, -12020), (-132, -12028), (-131, -12038), (-134, -12050), (-138, -12064), (-143, -12078), (-150, -12091), (-158, -12105), (-165, -12119), (-170, -12136), (-173, -12161), (-171, -12178), (-166, -12194), (-154, -12212), (-148.5, -12220.5)]


def level(z):
    """The neck's own height: level, and rising a little towards the hill, which it runs in under."""
    return 3.5 + .006 * max(0., z + 12110)


def build():
    s = Site("St Catherine's Breakwater", (-44, -12397), near=800, middle=3400)
    path = [tuple(q) for q in s.line(175072229)][:9]                         # the walk; the bay is on its right
    # The light at the head is one of the chart's, which the page already flashes; the block and lattice stand under it.
    light = np.array([108. - s.x, -12662. - s.z])
    out = light - path[-1]
    out /= np.hypot(*out)
    path.append(tuple(light - out * 1.4))
    own = lambda points: [(x - s.x, z - s.z) for x, z in points]
    path = own(SEAWARD) + path
    run = np.r_[0, np.cumsum([math.dist(a, b) for a, b in zip(path, path[1:])])]
    run -= run[len(SEAWARD)]                                                  # nought where the walk begins, and less on the neck
    first, length, bend = run[0], run[-1], run[len(SEAWARD) + 1]

    def way(v, offset=0.):
        """A place along the walk, `offset` to the bay side of it, and the way it runs there."""
        p, q = (np.array([np.interp(u, run, [a[k] for a in path]) for k in (0, 1)]) for u in (v - .5, v + .5))
        e = (q - p) / math.dist(p, q)
        return (p + q) / 2 + np.array([-e[1], e[0]]) * offset, e
    along = lambda *points: (lambda d: float(np.interp(d, *zip(*points))))
    # The car park's height on the neck, then a ramp, then level from the bend to the head.
    neck = [(v, level(way(v)[0][1] + s.z)) for v in np.linspace(first, 0, 9)[:-1]]
    high, deck = along(*[(v, y + .12) for v, y in neck], (0, 3.62), (12, 4.0), (40, 5.6), (95, 11.6)), along(*neck, (0, 3.5), (40, 4.8), (95, 8.6))
    edge = along((0, 17.), (12, 15.), (26, 12.5), (40, 11.5), (60, 11.), (95, 11.3))   # how wide it is to the bay
    wall = lambda d: min(3.6, deck(d) - .9)                                   # up to here the wall is black with weed
    # From the open sea over the top to the bay: (offset, height) and what lies between that edge and the next.
    parapet = lambda d: high(d) + float(np.interp(d, [first, first + 16], [.05, 1.15]))   # it goes down into the bank by the road
    edges = [(-6.6, -9., WEED), (-4.7, 3.4, STONE), (-3.5, lambda d: parapet(d) - .3, PALE), (-3.5, parapet, PALE), (-2.6, parapet, STONE),
             (-2.6, high, 'paving'), (1.9, high, PALE), (2.5, high, PALE), (2.5, lambda d: max(deck(d) + .02, high(d) - .45), STONE), (2.6, deck, 'paving'), (lambda d: edge(d) - .7, deck, PALE),
             (edge, deck, PALE), (edge, lambda d: deck(d) - .4, STONE), (lambda d: edge(d) + .7, wall, WEED), (lambda d: edge(d) + 2.4, -9., None)]
    far = [edges[k] for k in (0, 1, 3, 4, 5, 7, 9, 10, 11, 13, 14)]
    def stations(a, b, step):
        """Where the line is cut: at its corners, where a slope changes, and at least every `step`."""
        at = sorted({float(v) for v in [a, b, 0, 12, 26, 40, 76, 95, *run] if a <= v <= b})
        return [at[0]] + [p + (q - p) * k / n for p, q in zip(at, at[1:]) if q - p > .01 for n in [max(1, math.ceil((q - p) / step))] for k in range(1, n + 1)]

    def lay(at, rows):
        """The bands between one edge of a section and the next, from the open sea over the top to the bay."""
        line, right = [(np.interp(v, run, [q[0] for q in path]), np.interp(v, run, [q[1] for q in path])) for v in at], []
        for v in at:
            e = way(v)[1]
            right.append(np.array([-e[1], e[0]]))
        for a, b in zip(rows, rows[1:]):
            strip(s, a[2], line, b[:2], a[:2], crease=30, given=(np.array(at), right))
    # On the neck there is only the wall with its parapet, and the car park's own floor behind it.
    sea_wall = edges[:5] + [(-2.6, high, STONE), (-2.6, lambda d: deck(d) - .5, None)]
    for levels, step, rows, wall_ in ((NEAR, 12.5, edges, sea_wall), (AWAY, 75., far, [sea_wall[k] for k in (0, 1, 3, 4, 5, 6)])):
        with s.only(levels):
            lay(stations(0, length, step), rows)
            lay(stations(first, 0, min(step, 20.)), wall_)
            # The step up on to the walk, and the wall's end under the hill.
            p = [way(0, o)[0] for o in (-2.6, 2.5)]
            s.mesh(STONE, [(p[0][0], 3.3, p[0][1]), (p[0][0], 3.62, p[0][1]), (p[1][0], 3.62, p[1][1]), (p[1][0], 3.3, p[1][1])], [(3, 2, 1, 0)])
            top, face = parapet(first), [np.interp(first, run, [q[k] for q in path]) for k in (0, 1)]
            n = way(first)[1]
            q = [(face[0] - n[1] * o, y, face[1] + n[0] * o) for o, y in ((-6.6, -9.), (-4.7, 3.4), (-3.5, top), (-2.6, top), (-2.6, -9.))]
            s.mesh(STONE, q, [(0, 1, 2, 3, 4)])

    q, f = np.array(path[-1]), way(length)[1]              # the walk's end, closed behind the block
    side = np.array([-f[1], f[0]])
    s.mesh(STONE, [(q[0] + side[0] * o, y, q[1] + side[1] * o) for o, y in ((-4.2, 6.), (-3.5, 12.75), (-2.6, 12.75), (-2.6, 11.6), (2.5, 11.6), (2.5, 6.))], [(0, 1, 2, 3), (0, 3, 4, 5)])

    # ---- the rounded head at the roadway's height, with the big square blocks tipped against its sea side.
    e = way(length - 3)[1]
    n = np.array([-e[1], e[0]])
    c = tuple(light + n * 3.6 + e * 2.)
    t = tuple(light)
    for levels, sides in ((NEAR, 24), (AWAY, 12)):
        with s.only(levels):
            s.revolve(WEED, c, [(10.9, -9.), (9.5, 3.4)], sides, cap=False)
            s.revolve(STONE, c, [(9.5, 3.4), (9., 8.2)], sides, cap=False)
            s.revolve(PALE, c, [(9., 8.2), (9., 8.62), (8.2, 8.62)], sides, cap=False)
            s.revolve('paving', c, [(8.3, 8.62), (.01, 8.62)], sides, cap=False)
    r = np.random.default_rng(12)
    for k in range(17):
        a = math.atan2(-n[1] * .85 + e[1] * .5, -n[0] * .85 + e[0] * .5) + r.uniform(-1.05, .8)
        d, size, y = r.uniform(10.2, 14.4), r.uniform(1.7, 2.5), r.uniform(-.5, 1.5)
        q, (u, v) = (c[0] + d * math.cos(a), y - (d - 10) * .28, c[1] + d * math.sin(a)), r.uniform(-.5, .5, 2)
        turn = r.uniform(0, math.pi)
        X, Y = np.array([math.cos(turn), u, math.sin(turn)]), np.array([-u, 1, v])
        X /= np.linalg.norm(X)
        Z = np.cross(X, Y)
        Z /= np.linalg.norm(Z)
        Y = np.cross(Z, X)
        P = [np.array(q) + size / 2 * (i * X + j * Y + m * Z * 1.25) for i in (-1, 1) for j in (-1, 1) for m in (-1, 1)]
        with s.only(NEAR if k % 3 else 'nmf'):
            s.mesh(('concrete', (.26, .235, .20)), P, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])

    # ---- the block: battered rough stone painted white, square with its outer corners rounded, a grey course round its top.
    y0, y1, w = 8.6, 13.4, 1.74
    at = lambda u, v, k=0.: (t[0] + e[0] * u + n[0] * v, t[1] + e[1] * u + n[1] * v)

    def plan(h, soft=.95, steps=3):
        got = []
        for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            if i < 0:
                got.append(at(i * h, j * h))
                continue
            turn = [(-90, 0), (0, 90)][j > 0]
            for a in np.linspace(*turn, steps + 1):
                got.append(at(i * (h - soft) + soft * math.cos(math.radians(a)), j * (h - soft) + soft * math.sin(math.radians(a))))
        return got
    white = ('render', (.84, .84, .82))
    for levels, k in ((NEAR, 3), (AWAY, 1)):
        with s.only(levels):
            s.walls(white, plan(w * 1.10, steps=k), y0 - .1, y1 - .5, w * .10, crease=40)
            s.prism(('ashlar', (.36, .32, .28)), plan(w, steps=k), y1 - .5, y1, 'concrete')
    q = at(0, w * 1.095)
    with s.only(MOST):
        s.pane('dark', (q[0], y0 + 1., q[1]), n, (.85, 1.9), .06)
    with s.only(NEAR):
        q = at(0, w * 1.03)
        s.pane(('concrete', (.26, .24, .21)), (q[0], y0 + 3.55, q[1]), n, (1.05, .75), .10)
    # The lattice on it: even in width from foot to platform, with a railed top and the lamp on it.
    b, y2, m = .66, 17.45, at(-.55, 0)
    corner = lambda k, h=b: (m[0] + h * (e[0] * (1, 1, -1, -1)[k % 4] + n[0] * (1, -1, -1, 1)[k % 4]), m[1] + h * (e[1] * (1, 1, -1, -1)[k % 4] + n[1] * (1, -1, -1, 1)[k % 4]))
    bar = lambda a, ya, c_, yb, thick, sides=3: s.rod(RAIL, (a[0], ya, a[1]), (c_[0], yb, c_[1]), thick, sides=sides)
    with s.only(MOST):
        for k in range(4):
            bar(corner(k), y1, corner(k), y2, .085, 4)
        s.box(RAIL, (m[0], y2, m[1]), (1.8, .14, 1.8), math.degrees(math.atan2(e[1], e[0])))
    with s.only(NEAR):
        for k in range(4):
            for j in range(4):
                lo, hi = (y1 + (y2 - y1) * (j + f) / 4 for f in (0, 1))
                bar(corner(k), lo, corner(k + 1), hi, .045)
                bar(corner(k + 1), lo, corner(k), hi, .045)
            bar(corner(k, .86), y2, corner(k, .86), y2 + 1.05, .035)
            for up in (.55, 1.05):
                bar(corner(k, .86), y2 + up, corner(k + 1, .86), y2 + up, .03)
        s.box(RAIL, (m[0], y1 + .55, m[1]), (1.15, 1.1, 1.15), math.degrees(math.atan2(e[1], e[0])), bottom=False)
        for u, v, y in ((-.84, .5, 16.4), (-.84, -.4, 15.7), (-.88, .1, 17.3)):          # the aerials hung on one side
            q = (m[0] + e[0] * u + n[0] * v, y, m[1] + e[1] * u + n[1] * v)
            s.box(RAIL, q, (.22, 1.2, .34), math.degrees(math.atan2(e[1], e[0])))
    with s.only('mf'):                                     # from far off the bars run together into a pale upright
        s.walls(('metal', (.50, .52, .54)), [corner(k, .48) for k in range(4)], y1, y2)
    s.revolve(RAIL, m, [(.24, y2), (.24, y2 + .55)], 7)
    s.revolve(('render', (.62, .06, .04)), m, [(.27, y2 + .55), (.27, y2 + .72), (.02, y2 + .92)], 7, cap=False)
    s.flood((t[0] + 7 * n[0] - 3 * e[0], 9.4, t[1] + 7 * n[1] - 3 * e[1]), (t[0], 13.5, t[1]), 260, 60)
    with s.only(NEAR):
        for k in range(9):                                 # steps from the walk's end down to the roadway, against its wall
            q = way(length - 7.6 + k * .42, 3.35)[0]
            h = (high(length) - 8.6) * (9 - k) / 10
            s.box(STONE, (q[0], 8.6 + h / 2, q[1]), (.42, h, 1.5), math.degrees(math.atan2(e[1], e[0])), bottom=False)

    # ---- white rails: along the roadway's edge, along the walk over the roadway, and round the head.
    def rails(points, tall=1.05, posts=True):
        with s.only(NEAR):
            for up, h in ((tall, .075), (tall * .52, .055)):
                P = [(x, y + up + k, z) for k in (-h / 2, h / 2) for x, y, z in points]
                k = len(points)
                s.mesh(RAIL, P, [(i, i + 1, i + 1 + k, i + k) for i in range(k - 1)] + [(i + k, i + 1 + k, i + 1, i) for i in range(k - 1)])
            if posts:
                for a, c_ in zip(points, points[1:]):
                    d = math.dist(a, c_)
                    for f in np.arange(0, 1, 1 / max(1, round(d / 5.))):
                        p = np.array(a) * (1 - f) + np.array(c_) * f
                        g = np.array([-(c_[2] - a[2]), c_[0] - a[0]]) / d * .05
                        u = np.array([c_[0] - a[0], c_[2] - a[2]]) / d * .05
                        P = [(p[0] + i * g[0] + j * u[0], p[1] + y, p[2] + i * g[1] + j * u[1]) for y in (0, tall + .06) for i, j in ((-1, -1), (1, -1), (0, 1))]
                        s.mesh(RAIL, P, [(1, 4, 3, 0), (2, 5, 4, 1), (0, 3, 5, 2)], crease=130)
    marks = np.r_[14, np.arange(26, length - 7, 25.), length - 7]
    rails([(way(v, edge(v) - .3)[0][0], deck(v), way(v, edge(v) - .3)[0][1]) for v in marks])
    marks = np.r_[np.arange(62, length - 9, 25.), length - 9]
    rails([(way(v, 2.2)[0][0], high(v), way(v, 2.2)[0][1]) for v in marks])
    a0 = math.atan2(n[1], n[0])
    rails([(c[0] + 8.6 * math.cos(a0 - k * math.pi / 8), 8.62, c[1] + 8.6 * math.sin(a0 - k * math.pi / 8)) for k in range(0, 9)])

    # ---- flights of steps let into the walk's wall, and arched stores in it.
    with s.only(NEAR):
        for v in (118., 300., 480.):
            p, f = way(v, 3.3)
            for k in range(6):
                q = p + f * k * .62
                s.box(STONE, (q[0], deck(v) + .25 + k * .25, q[1]), (.62, .5 + k * .5, 1.5), math.degrees(math.atan2(f[1], f[0])), bottom=False)
        for v in (205., 209., 390., 394., 398., 560.):
            p, f = way(v, 2.62)
            s.pane('dark', (p[0], deck(v) + 1., p[1]), (-f[1], f[0]), (1.6, 2.), .08)

    # ---- the bay's side: a wall from the hill along the neck, and on past the bend as the outer edge of the slip.
    bay = own(BAYWARD)
    far_out = np.r_[0, np.cumsum([math.dist(a, b) for a, b in zip(bay, bay[1:])])]
    top_of, foot_of = far_out[BAYWARD.index((-173, -12161))], far_out[-2]
    fall = lambda d: (float(np.interp(d, [top_of, foot_of], [3.5, -1.3])) if d > top_of else level(float(np.interp(d, far_out, [q[1] for q in bay])) + s.z)) - .1 * max(0., d - foot_of)
    kerb = [(-.8, fall, PALE), (0., fall, STONE), (.05, lambda d: fall(d) - .4, STONE), (.5, lambda d: min(2.2, fall(d) - .7), WEED), (2.4, -9., None)]
    for levels, step, rows in ((NEAR, 7., kerb), (AWAY, 30., [kerb[k] for k in (0, 1, 3, 4)])):
        line = [bay[0]] + [tuple(np.array(a) + (np.array(b) - a) * k / n) for a, b in zip(bay, bay[1:]) for n in [max(1, math.ceil(math.dist(a, b) / step))] for k in range(1, n + 1)]
        with s.only(levels):
            for a, b in zip(rows, rows[1:]):
                strip(s, a[2], line, b[:2], a[:2], crease=30)

    # The slip's road, level with the car park as far as the bend and then down beside the wall into the water.
    meet = [(far_out[BAYWARD.index(q)], v) for q, v in (((-170, -12136), 0.), ((-173, -12161), 26.), ((-171, -12178), 43.), ((-166, -12194), bend + 12.), ((-154, -12212), 95.))] + [(far_out[-1], 106.)]
    for levels, cuts in ((NEAR, (0, 9, 18, 26, 34, 43, bend, bend + 12, 78, 86, 95, 106)), (AWAY, (0, 26, 43, bend, bend + 12, 95, 106))):
        P, F = [], {TARMAC: [], SETTS: []}
        for v in cuts:
            d = float(np.interp(v, [m[1] for m in meet], [m[0] for m in meet]))
            i = min(len(bay) - 2, int(np.searchsorted(far_out, d, 'right')) - 1)
            u = (np.array(bay[i + 1]) - bay[i]) / math.dist(bay[i], bay[i + 1])
            outer = np.array([np.interp(d, far_out, [q[k] for q in bay]) for k in (0, 1)]) + np.array([u[1], -u[0]]) * .7
            inner = way(v, edge(v) - .1)[0]
            P += [(*(inner + (outer - inner) * k),) for k in (0, .5, 1)]
            P[-3:] = [(x, fall(d) - (.02 if k else 0), z) for k, (x, z) in enumerate(P[-3:])]
        for i, v in enumerate(cuts[:-1]):
            for k in (0, 1):
                F[TARMAC if v < 26 else SETTS].append((i * 3 + k, i * 3 + k + 3, i * 3 + k + 4, i * 3 + k + 1)[::-1])
        with s.only(levels):
            for surface, faces in F.items():
                s.mesh(surface, P, faces)
            q = [P[-3], P[-1]]
            s.mesh(WEED, [(x, y, z) for (x, _, z) in q for y in (-9., fall(far_out[-1]))], [(0, 1, 3, 2)])

    # ---- the neck's floor: the car park, the end of the shore road that goes round the cafe, and the way to the slip. It is laid
    # wherever the ground of a level that sees it is lower, and so runs in under the hill on each of them.
    front = [tuple(way(v, -2.65)[0]) for v in stations(first, 0, 20.)]
    cut = BAYWARD.index((-170, -12136))
    across = [tuple(way(0, o)[0]) for o in (6., 17.)]
    shape = Polygon(front + across + bay[:cut + 1][::-1]).buffer(0).difference(LineString(bay).buffer(.4))
    roads = unary_union([LineString(own(q)).buffer(w, cap_style='flat', join_style='round', quad_segs=3) for q, w in ((SHORE, 2.7), (AISLE, 2.1), (SLIPWAY, 2.3))])
    for levels, step, seen in ((NEAR, 7., ('desktop',)), (AWAY, 14., tuple(ground.LEVELS))):
        got = {YARD: ([], []), TARMAC: ([], [])}
        x0, z0, x1, z1 = shape.bounds
        for x in np.arange(x0, x1, step):
            for z in np.arange(z0, z1, step):
                square = box(x, z, x + step, z + step)
                spots = [(x + step * i / 3, z + step * j / 3) for i in range(4) for j in range(4)]
                if all(min(ground.mesh(a + s.x, b + s.z, k) for k in seen) - SEA > level(b + s.z) + .4 for a, b in spots):
                    continue
                for surface, part in ((YARD, shape.difference(roads)), (TARMAC, shape.intersection(roads))):
                    part = part.intersection(square)
                    P, F = got[surface]
                    for g in getattr(part, 'geoms', [part]):
                        if g.geom_type == 'Polygon' and g.area > .05:
                            p = clockwise([tuple(q) for q in g.exterior.coords])
                            F += [tuple(len(P) + k for k in t) for t in triangulate(p)]
                            P += [(a, level(b + s.z), b) for a, b in p]
        with s.only(levels):
            for surface, (P, F) in got.items():
                s.mesh(surface, P, F)
    with s.only(NEAR):                                     # white lines between the cars' places, inside the aisle
        P, F = [], []
        for z in np.arange(-12128.6, -12115, 2.1):
            k = len(P)
            P += [(x - s.x, 3.525, q - s.z) for x, q in ((-188.7, z), (-188.7, z + .1), (-184., z + .1), (-184., z))]
            F.append((k, k + 1, k + 2, k + 3))
        s.mesh(('render', (.5, .5, .48)), P, F)

    # ---- broken rock along the foot of both walls, down into the water.
    lowest = lambda how: lambda x, z: min(ground.mesh(x + s.x, z + s.z, k) for k in how) - SEA
    toe, quay = LineString([tuple(way(v, -4.4)[0]) for v in np.r_[np.arange(first + 12, 82, 9.)]]), LineString(bay[3:cut + 2])
    seaward = Polygon([tuple(way(v, -4.2)[0]) for v in np.arange(first, 95, 9.)] + [(60 - 194 - s.x, -12100 - s.z)])
    made = Polygon(front + across + [q for q in bay[:cut + 3][::-1]]).buffer(-.2)
    from shapely.geometry import Point

    def bank(x, z):
        p = Point(x, z)
        if made.contains(p) or (seaward.contains(p) and quay.distance(p) > 30):
            return -20., 0.
        a, b = toe.distance(p), quay.distance(p)
        return max(2.1 - .42 * a, 1.0 - .55 * b), 1.
    x0, z0, x1, z1 = toe.union(quay).buffer(20).bounds
    for levels, step, rough, how in ((NEAR, 4.2, .75, ('desktop',)), (AWAY, 8.5, .6, tuple(ground.LEVELS)[:2])):
        heights(s, bank, (x0, z0, x1, z1), step, rough, 5, levels=levels, land=lowest(how))

    # ---- one tall black lamp post by the root.
    p, f = way(58., edge(58.) - 1.1)
    y, g = deck(58.), np.array([f[1], -f[0]])
    with s.only(NEAR):
        s.rod('metal_dark', (p[0], y, p[1]), (p[0], y + 6.8, p[1]), .11, .06, 5)
        s.rod('metal_dark', (p[0], y + 6.5, p[1]), (p[0] + g[0] * 1.1, y + 6.5, p[1] + g[1] * 1.1), .04, sides=3)
        s.revolve('metal_dark', tuple(p + g * 1.1), [(.32, y + 6.1), (.05, y + 6.45)], 8, cap=False)
        s.revolve('lantern', tuple(p + g * 1.1), [(.14, y + 5.8), (.2, y + 6.08)], 6)
    s.lamp((p[0] + g[0] * 1.1, y + 5.9, p[1] + g[1] * 1.1), 170)
    s.flood((p[0] + g[0] * 1.1, y + 5.8, p[1] + g[1] * 1.1), (p[0] + g[0] * 3, y, p[1] + g[1] * 3), 420, 80)
    for v in np.arange(8, length, 26.):
        p = way(v)[0]
        s.leave_bare(p[0] + 4, p[1], 17)
    for x, z, r in ((-187, -12118, 15), (-196, -12101, 8), (-204, -12084, 9), (-212, -12073, 6), (-162, -12103, 11), (-153, -12086, 10), (-146, -12068, 9), (-139, -12048, 7), (-182, -12081, 9), (-160, -12069, 5)):
        s.leave_bare(x - s.x, z - s.z, r)
    s.removes = ['landmark_6']
    s.sources += ['OpenStreetMap: the footway 175072229, the slip 170333854, the shore road, the car park and its aisle, the shoreline round them, and the light at the head, white, 18 m above the sea', 'Jersey historic environment record: begun 1847, granite, of two levels', 'Photographs on Wikimedia Commons, looked at only']
    s.estimates += ['The levels: walk 11.6 m above the sea, parapet 12.75, roadway 8.6, the car park 3.5, and the ramp between', 'The block, 4.8 m high, and the lattice, 4 m to its platform', 'How steeply the slip goes down, and the rock at the foot of the walls', 'Its length is the map\'s, not the 2,665 ft in print']
    return [thrift(s)]
