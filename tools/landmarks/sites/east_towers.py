"""Fort Henry on Grouville Bay, and the round towers of the eastern shore."""
import math

import numpy as np
from shapely.geometry import Polygon

from landmarks.kit import FAR, MOST, NEAR, Site
from landmarks.sites._east_drum import drum, facing
from landmarks.sites._east_shared import AWAY, away, densify, floor, place, plain_wall, seat, thrift
from landmarks.towers import round_tower
from shapes import clockwise

SIDE = 'east'

# name, map id, the way its painted side looks, whether it is white there
TOWERS = (('Le Hocq Tower', 166635713, 0, True), ('Platte Rocque Tower', 177656587, 20, False),  ('Grouville Tower One', 177656581, -100, False), ('Grouville Tower Two', 177656584, -90, False), ('Grouville Tower Three', 196117690, -90, False),
          ('Grouville Tower Four', 196117696, -90, False), ('Grouville Tower Five', 177656578, -80, False))


def tower(name, i, seaward, white):
    s = Site(name, i, near=380, middle=1500)
    c = seat(s.outline(i, .05))[0]
    s.clear(s.outline(i), .3)
    ground = [s.land(c[0] + 4.4 * math.cos(a), c[1] + 4.4 * math.sin(a)) for a in np.linspace(0, math.tau, 12)]
    low, high = min(g[0] for g in ground), max(g[1] for g in ground)
    # It stands on the middle height of its slope, and goes down to the lowest.
    base = max((low + high) / 2, high - 1.6)
    n = len(s.parts)
    with s.only(NEAR):
        round_tower(s, c, base, 10.8, 4.35, 3.75, sunk=low - 1.2, seaward=seaward, paint='white' if white else None, boxes=0, loops=(3.4, 6.2) if white else (6.2,), door=seaward + 180., sides=18)
    away(s.parts[n:])
    with s.only(MOST):
        for k in range(4):
            a = math.radians(seaward + 45 + 90 * k)
            n, d = (math.cos(a), math.sin(a)), 4.25
            kind = 'white' if white and k in (0, 3) else 'granite'
            s.box(kind, (c[0] + n[0] * d, base + 9.75, c[1] + n[1] * d), (1.25, 2.6, 2.1), math.degrees(a), bottom=False)
            with s.only(NEAR):
                s.box('granite', (c[0] + n[0] * (d - .2), base + 8.1, c[1] + n[1] * (d - .2)), (1., .75, 1.6), math.degrees(a))
                s.pane('dark', (c[0] + n[0] * (d + .64), base + 10., c[1] + n[1] * (d + .64)), n, (.35, .55))
    if low < 2:
        with s.only(NEAR):
            s.rock([(c[0] + 8 * math.cos(a), c[1] + 8 * math.sin(a)) for a in np.linspace(0, math.tau, 14, endpoint=False)], base + .2, slope=1., foot=min(-3., low - 1), step=2.6, rough=1.1, seed=i % 97)
    s.lamp((c[0] - 5.2 * math.cos(math.radians(seaward)), base + 5.4, c[1] - 5.2 * math.sin(math.radians(seaward))), 45)
    s.leave_bare(*c, 9)
    s.sources += [f'OpenStreetMap {i}', 'The usual pattern of 1778 onwards, 36 ft high']
    s.estimates += ['Its height, 10.8 m, and its width, 10 m across, as the map draws several too small', 'Which way it is painted']
    return s


def white_tower():
    """St Catherine's Tower, white to the sea, with a strip of bare stone left on its landward side."""
    s = Site("St Catherine's Tower", 177655839, near=480, middle=1700)
    c = seat(s.outline(177655839, .05))[0]
    s.clear(s.outline(177655839), .3)
    ground = [s.land(c[0] + 3.7 * math.cos(a), c[1] + 3.7 * math.sin(a)) for a in np.linspace(0, math.tau, 12)]
    low, high = min(g[0] for g in ground), max(g[1] for g in ground)
    base, stone, white = max((low + high) / 2, high - 1.7), ('rubble', (.47, .35, .275)), ('render', (.84, .84, .81))
    at, turn, r = drum(s, c, base, 10.8, 3.66, 3.36, low - 1.2, (127, 91), stone, ((-1, 1.01, white),), (42, 132, 222, 312), (2.1, .42, 1.15),
                       ((6.75, 12, 172, .58), (2.95, 12, 190, .58)), ((8.1, 233, .55), (4.15, 233, .55), (9.0, 300, .5)))
    # The low sea wall and path in front of it, running along the shore.
    along, out = np.array(facing(200)), np.array(facing(110))
    p = np.array(c) + out * 5.2
    wall = [tuple(p + along * k) for k in (-22, -11, 0, 11, 22)]
    with s.only(MOST):
        s.curtain(('rubble', (.40, .32, .27)), wall, lambda x, z: s.land(x, z)[0] - 1.2, lambda x, z: s.land(x, z)[1] + .8, .7, coping=('ashlar', (.46, .39, .33)), batter=.15)
    q = np.array(c) + np.array(facing(262)) * 5.
    s.lamp((q[0], base + 3.4, q[1]), 45)
    s.leave_bare(*c, 9)
    s.sources += ['OpenStreetMap 177655839', 'Photographs on Wikimedia Commons, looked at only']
    s.estimates += ['Its height, 10.8 m, the usual one of its kind; its breadth follows from that by the photographs, 8.6 m in life', 'The side away from the sea, which no photograph shows', 'The sea wall']
    return s


def fort_henry():
    s = Site('Fort Henry', 168434377, near=500, middle=2200)
    p = clockwise([tuple(q) for q in s.outline(168434377, .5)])
    s.clear(p, .5)
    hs = [s.land(*q) for q in p]
    y, low = max(h[1] for h in hs), min(h[0] for h in hs) - 1.
    crest = y + 4.2
    sides = [(p[i], p[(i + 1) % len(p)]) for i in range(len(p))]
    west = max(range(len(p)), key=lambda i: sides[i][0][1] + sides[i][1][1])
    (a, b) = (np.array(q) for q in sides[west])
    run = math.dist(a, b)
    d = (b - a) / run
    out = np.array([d[1], -d[0]])
    mid = (a + b) / 2
    if (mid @ out) < 0:
        out = -out
    line = [tuple(mid + d * 1.5)] + [p[(west + 1 + i) % len(p)] for i in range(len(p))] + [tuple(mid - d * 1.5)]
    with s.only(NEAR):
        s.curtain('granite', densify(line, 9), low, crest, 1.1, coping='coping', batter=.6)
        inner = [tuple(np.array(q) * (1 - 3.0 / max(1., math.hypot(*q)))) for q in line]
        s.curtain('paving', densify(inner, 14), y - .5, y + 2.9, 2.6)
    with s.only(AWAY):
        plain_wall(s, 'granite', p, low, crest, 1.4, 'coping')
    s.box('granite', (mid[0], crest - .4, mid[1]), (4., 1., 1.6), math.degrees(math.atan2(d[1], d[0])))
    s.pane('dark', (mid[0], y + 1.6, mid[1]), tuple(out), (2.9, 3.2), .1)
    floor(s, 'turf', Polygon(p).buffer(-.9, join_style=2), y + .35, 11)
    # The keep by the seaward wall: square, battered, with a box on two corners and the wartime platforms on its sides.
    turn = math.degrees(math.atan2(d[1], d[0]))
    k = -out * (run * .5 * .52)
    at = lambda u, v: place(tuple(k), turn, u, v)
    h0, top = 4.4, y + 11.
    square = lambda h: [at(-h, -h), at(h, -h), at(h, h), at(-h, h)]
    s.walls('granite', square(h0), y - .5, top - .9, .3)
    s.curtain('granite', square(h0 - .65), top - 1.1, top, .7, closed=True, coping='coping')
    floor(s, 'paving', square(h0 - .35), top - .95, 4.5)
    with s.only(MOST):
        for i, j in ((-1, 1), (1, -1)):
            q = at(i * (h0 - .6), j * (h0 - .6))
            s.box('granite', (q[0], top - 1.25, q[1]), (2.4, 2.7, 2.4), turn)
        for i in (-1, 1):
            q = at(i * (h0 + .5), 0)
            s.box('concrete', (q[0], y + 7.3, q[1]), (1.9, 1.2, 3.6), turn)
            q, n = at(i * (h0 - .1), 0), np.array(at(i, 0)) - np.array(at(0, 0))
            s.pane('dark', (q[0], y + 8.5, q[1]), tuple(n), (2.3, 1.), .1)
    with s.only(NEAR):
        for u, v in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            n = np.array(at(u, v)) - np.array(at(0, 0))
            t = np.array([-n[1], n[0]])
            for h, us in ((4.9, (-2., 0, 2.)), (7.9, (-2.7, 2.7)), (8.9, (-.9, .9))):
                for e in us:
                    q = k + n * (h0 - .3 * h / 11 + .02) + t * e
                    s.pane('dark', (q[0], y + h, q[1]), tuple(n), (.35, .7), .06)
    s.rod('metal_white', (k[0], top - 1, k[1]), (k[0], top + 7, k[1]), .1, .05, 5)
    n = np.array(at(0, 1)) - np.array(at(0, 0))
    q = k + n * 13
    s.flood((q[0], y + 1.2, q[1]), (k[0], y + 7, k[1]), 700, 60)
    s.leave_bare(0, 0, 34)
    s.removes = ['landmark_4']
    s.sources += ['OpenStreetMap 168434377', 'Jersey historic environment record: about 1760, a square redoubt with a keep of 10 m a side; searchlight platforms added in the occupation']
    s.estimates += ['The keep 11 m high, the curtain 4.2 m', 'The flagpole and the light']
    return s


def build():
    return [thrift(s) for s in [fort_henry()] + [tower(*t) for t in TOWERS] + [white_tower()]]
