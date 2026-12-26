"""La Rocco Tower off St Ouen's beach: a small round tower with a crown of four wide boxes, on a drum battery far wider than itself."""
import math

import numpy as np
from shapely.geometry import LineString, Point, Polygon

from landmarks.kit import FAR, MOST, NEAR, Site, plan
from landmarks.sites._west import at, crag, unit
from landmarks.towers import coast_tower

SIDE = 'west'
TOWER = 167176635
STONE, LOW, PALE = ('ashlar', (.47, .335, .26)), ('ashlar', (.33, .265, .17)), ('ashlar', (.58, .52, .45))
WALL, TOP, FLOOR = ('ashlar', (.43, .315, .25)), ('ashlar', (.50, .39, .31)), ('paving', (.30, .225, .18))
# The battery's wall as the map has it, from the tower: an open line, whose ends pass each other at the gateway.
SEAWARD = [(9.6, -12.4), (11., -8.8), (15.8, -4.1), (15.1, 6.3), (12., 13.9), (5., 18.), (-3.6, 16.9), (-10.5, 13.3), (-15.5, 5.3), (-15.6, -5.8), (-13.6, -16.8), (-6.6, -23.8), (1.3, -21.9), (6.4, -14.7), (7., -11.8)]


def smooth(line, step):
    """The mapped points as a curve: the drum has no corners, but its two ends stay as they are."""
    p = np.array(line)
    for _ in range(2):
        q = [p[0]]
        for a, b in zip(p, p[1:]):
            q += [a * .75 + b * .25, a * .25 + b * .75]
        p = np.array(q + [p[-1]])
    s = LineString(p)
    n = round(s.length / step)
    return [s.interpolate(i / n, normalized=True).coords[0] for i in range(n + 1)]


def battery(s, step, deck, crest):
    line = np.array(smooth(SEAWARD, step))
    way = np.gradient(line, axis=0)
    # The line runs from the gateway round by the south, so that its outside is on this hand.
    out = np.c_[way[:, 1], -way[:, 0]] / np.hypot(*way.T)[:, None]
    out *= np.sign((out * line).sum())
    run = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
    levels = [(1.35, -9.), *(((.75, 1.5), (.35, 5.8)) if step < 4 else ((.55, 3.6),)), (.05, crest - .5), (0., crest)]
    n = len(line)
    for (a, y0), (b, y1) in zip(levels, levels[1:]):
        P = [(p[0], y, p[1]) for k, y in ((a, y0), (b, y1)) for p in line + out * k]
        U = [t for i in range(n - 1) for t in ([(run[i], y0), (run[i], y1), (run[i + 1], y1)], [(run[i], y0), (run[i + 1], y1), (run[i + 1], y0)])]
        F = [(i, i + n, i + n + 1, i + 1) for i in range(n - 1)]
        s.mesh(TOP if y1 == crest else WALL, P, wound(P, F, out), U if faces_out(P, F, out) else flip(U))
    inner = line - out * 1.1
    P = [(p[0], y, p[1]) for q, y in ((line, crest), (inner, crest), (inner, deck)) for p in q]
    F = [(i, i + n, i + n + 1, i + 1) for i in range(n - 1)]
    s.mesh(TOP, P, level(P, F))
    F = [(i + n, i + 2 * n, i + 2 * n + 1, i + n + 1) for i in range(n - 1)]
    s.mesh(STONE, P, wound(P, F, -out))
    # The two ends of the wall, and the floor.
    for i, e in ((0, -1), (n - 1, 1)):
        q = line[i], inner[i]
        P = [(*(q[0] + out[i] * .75)[:1], 1.5, (q[0] + out[i] * .75)[1]), (q[0][0], crest, q[0][1]), (q[1][0], crest, q[1][1]), (q[1][0], 1.5, q[1][1])]
        w = way[i] * e
        s.mesh(WALL, P, facing(P, (0, 1, 2, 3), (w[0], 0, w[1])))
    s.lid(FLOOR, [tuple(q) for q in line - out * .6], deck)
    return line


def facing(P, face, way):
    a, b, c = (np.array(P[i], float) for i in face[:3])
    return [face if np.cross(b - a, c - a) @ np.array(way, float) > 0 else face[::-1]]


def faces_out(P, F, out):
    return facing(P, F[0], (out[0][0], 0, out[0][1]))[0] == F[0]


def wound(P, F, out):
    return F if faces_out(P, F, out) else [(d, c, b, a) for a, b, c, d in F]


def level(P, F):
    return [facing(P, f, (0, 1, 0))[0] for f in F]


def flip(U):
    """The places on the surface for faces turned round: (d, c, b) and (d, b, a) of the same corners."""
    out = []
    for (a, b, c), (_, _, d) in zip(U[::2], U[1::2]):
        out += [(d, c, b), (d, b, a)]
    return out


def build():
    s = Site('La Rocco Tower', TOWER)
    deck, crest, top = 9.4, 10.7, 23.5
    with s.only(NEAR):
        battery(s, 2.6, deck, crest)
    with s.only('m'):
        battery(s, 5.5, deck, crest)
    with s.only(FAR):
        s.prism(WALL, list(Polygon(smooth(SEAWARD, 8.)).buffer(1.7).simplify(.5).exterior.coords), -7, crest, FLOOR, batter=1.3)

    # The tower's foot spreads over the lowest three metres; from there it is all but upright. Door and steps face the beach.
    r, land = plan(12.) / 2, -62.
    skin = lambda y, a: LOW if y < deck + 2.6 else None
    coast_tower(s, (0, 0), deck, top - deck, r * 1.02, r * .98, deck - .6, land, ((4.5, 12, 0), (8.4, 12, 1), (10.7, 4, 0)), (.84, .98), (land + 45, 3.9, .95, 2.1), (4., 3.1, 1.), (45, 135, 225, 315), STONE, PALE,
                skin, None, (deck + 2.6,), flare=(r * 1.27, 2.9), brackets=4, arch=.2, cheek=PALE)
    steps(s, r, deck, land + 45)

    s.prism(LOW, [(9.9, -12.9), (6.5, -12.9), (5.8, -9.8), (9.2, -9.8)], 1.5, deck, FLOOR)
    # Steps from the gateway down the rock, with a rail.
    path = [(8.4, -11.3), (11., -16.5), (14., -22.), (18., -24.4)]
    ys = [deck, 7.6, 5.9, max(s.land(*path[-1])[1], 4.4)]
    with s.only(MOST):
        for a, b, y, z in zip(path, path[1:], ys, ys[1:]):
            d = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
            n = 3
            for i in range(n):
                k = (i + .5) / n
                h = y + (z - y) * k
                s.box(LOW, (a[0] + (b[0] - a[0]) * k, (h + 2.5) / 2, a[1] + (b[1] - a[1]) * k), (math.dist(a, b) / n + .1, h - 2.5, 1.7), d, bottom=False)
    with s.only(NEAR):
        for (a, y), (b, z) in zip(zip(path, ys), zip(path[1:], ys[1:])):
            s.rod('metal_dark', (a[0] + .7, y + 1., a[1]), (b[0] + .7, z + 1., b[1]), .035, sides=3)
            s.rod('metal_dark', (b[0] + .7, z - .3, b[1]), (b[0] + .7, z + 1., b[1]), .035, sides=3)

    # Dark rock lies against both ends of the oval and rises half way up its wall. To the east it runs up from the steps.
    drum = Polygon(smooth(SEAWARD, 8.))
    far = lambda x, z: drum.distance(Point(x, z))
    east = lambda x, z: 8.9 - .22 * far(x, z) - .24 * max(0., x - 3)
    west = lambda x, z: 6.4 - .27 * far(x, z) - .12 * abs(x)
    ends = (([(10.5, -13.), (14., -20.), (11., -31.), (4., -41.), (-8., -45.), (-18., -37.), (-22., -22.), (-19., -7.), (-14., -5.), (-9., -13.), (3., -18.), (7., -13.5)], east, (.60, .58, .56)),
            ([(10., 14.), (14., 21.), (9., 32.), (0., 40.), (-10., 35.), (-16., 22.), (-13., 10.), (0., 14.)], west, (.78, .72, .66)))
    for level, step in ((NEAR, 2.3), ('m', 5.5), (FAR, 9.)):
        with s.only(level):
            for edge, height, tint in ends:
                crag(s, edge, height, 1.6, -2., step, 1.5, 5, ('rock', tint))
    s.clear(s.outline(TOWER), 6)
    s.leave_bare(0, 0, 26)
    s.sources += ['OpenStreetMap way 167176635, the tower, and way 508026372, the line of the battery\'s wall with its open gateway', 'Photographs on Wikimedia Commons, looked at only: four boxes, a foot that spreads, loops in two rows and a few between the boxes, outside steps, rock against the landward side']
    s.estimates += ['The tower 12 m across, as mapped, and its top 12.8 m above the battery\'s wall, both from the battery\'s mapped size and four photographs', 'The battery\'s wall 10.7 m above the sea']
    return [s]


def steps(s, r, deck, turn):
    """The outside stair: it climbs along the wall to the door a storey up."""
    n = 7
    with s.only(MOST):
        for i in range(n):
            a = turn - 9 - i * 7.5
            h = 2.6 * (1 - i / n)
            c = at((0, 0), a, r * 1.12 + .55, 0)
            s.box(STONE, (c[0], deck + h / 2, c[2]), (1.5, h, .75), a, bottom=False)
