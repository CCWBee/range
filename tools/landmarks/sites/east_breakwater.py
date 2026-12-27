"""St Catherine's Breakwater: one long level line of coursed granite in deep water, a wide roadway to the bay and a high walk
to the open sea, white rails along both, and the white block with its lattice light standing on the roadway at the head."""
import math

import numpy as np

from landmarks.kit import MOST, NEAR, Site
from landmarks.sites._east_shared import AWAY, densify, strip, thrift

SIDE = 'east'
STONE, WEED, PALE, RAIL = ('ashlar', (.42, .335, .275)), ('ashlar', (.150, .125, .100)), ('ashlar', (.56, .51, .46)), ('metal', (.74, .75, .74))


def build():
    s = Site("St Catherine's Breakwater", (-44, -12397), near=800, middle=3400)
    path = [tuple(q) for q in s.line(175072229)][:9]                         # the walk; the bay is on its right
    # The light at the head is one of the chart's, which the page already flashes; the block and lattice stand under it.
    light = np.array([108. - s.x, -12662. - s.z])
    out = light - path[-1]
    out /= np.hypot(*out)
    path.append(tuple(light - out * 1.4))
    run = np.r_[0, np.cumsum([math.dist(a, b) for a, b in zip(path, path[1:])])]
    length = run[-1]

    def way(v, offset=0.):
        """A place along the walk, `offset` to the bay side of it, and the way it runs there."""
        p, q = (np.array([np.interp(u, run, [a[k] for a in path]) for k in (0, 1)]) for u in (v - .5, v + .5))
        e = (q - p) / math.dist(p, q)
        return (p + q) / 2 + np.array([-e[1], e[0]]) * offset, e
    along = lambda *points: (lambda d: float(np.interp(d, *zip(*points))))
    # Shore road at the root, then a ramp, then level from the bend to the head.
    high, deck = along((0, 4.4), (40, 5.6), (95, 11.6)), along((0, 4.0), (40, 4.8), (95, 8.6))
    edge = along((0, 6.6), (40, 9.), (95, 11.3))                              # how wide it is to the bay
    wall = lambda d: min(3.6, deck(d) - .9)                                   # up to here the wall is black with weed
    # From the open sea over the top to the bay: (offset, height) and what lies between that edge and the next.
    parapet = lambda d: high(d) + 1.15
    edges = [(-6.6, -9., WEED), (-4.7, 3.4, STONE), (-3.5, lambda d: parapet(d) - .3, PALE), (-3.5, parapet, PALE), (-2.6, parapet, STONE),
             (-2.6, high, 'paving'), (1.9, high, PALE), (2.5, high, PALE), (2.5, lambda d: high(d) - .45, STONE), (2.6, deck, 'paving'), (lambda d: edge(d) - .7, deck, PALE),
             (edge, deck, PALE), (edge, lambda d: deck(d) - .4, STONE), (lambda d: edge(d) + .7, wall, WEED), (lambda d: edge(d) + 2.4, -9., None)]
    far = [edges[k] for k in (0, 1, 3, 4, 5, 7, 9, 10, 11, 13, 14)]
    for levels, step, rows in ((NEAR, 12.5, edges), (AWAY, 75., far)):
        line = densify(path, step)
        with s.only(levels):
            for a, b in zip(rows, rows[1:]):
                strip(s, a[2], line, b[:2], a[:2], crease=30)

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
    marks = np.r_[np.arange(26, length - 7, 25.), length - 7]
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

    # ---- the slip: it leaves the shore wide, curves in to the wall and runs down beside it into the water.
    start, end = 44., 118.
    down = along((start, 4.6), (62, 3.3), (90, 1.), (end, -1.3))
    inner = lambda d: edge(d + start) + .7
    outer = lambda d: inner(d) + 6.2 + 9. * max(0., 1 - d / 26.) ** 1.8
    for levels, step in ((NEAR, 6.), (AWAY, 24.)):
        line = [tuple(way(v)[0]) for v in np.linspace(start, end, round((end - start) / step) + 1)]
        g = lambda d: down(d + start)
        with s.only(levels):
            strip(s, ('paving', (.27, .205, .165)), line, (lambda d: outer(d) - .8, g), (inner, g))
            strip(s, PALE, line, (outer, g), (lambda d: outer(d) - .8, g))
            strip(s, WEED, line, (lambda d: outer(d) + .8, -8.), (outer, g))
        p, q = (way(end, k)[0] for k in (inner(end - start), outer(end - start)))
        with s.only(levels):
            s.mesh(WEED, [(p[0], -8, p[1]), (p[0], down(end), p[1]), (q[0], down(end), q[1]), (q[0], -8, q[1])], [(0, 1, 2, 3)])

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
    s.removes = ['landmark_6']
    s.sources += ['OpenStreetMap: the footway 175072229, and the light at the head, white, 18 m above the sea', 'Jersey historic environment record: begun 1847, granite, of two levels', 'Photographs on Wikimedia Commons, looked at only']
    s.estimates += ['The levels: walk 11.6 m above the sea, parapet 12.75, roadway 8.6, and the ramp at the root', 'The block, 4.8 m high, and the lattice, 4 m to its platform', "The slip's place and length", 'Its length is the map\'s, not the 2,665 ft in print']
    return [thrift(s)]
