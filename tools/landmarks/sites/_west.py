"""Pieces that several of the west's landmarks share."""
import math

import numpy as np

from shapes import clockwise, offset_loop
from landmarks.kit import ALL, FAR, MOST, NEAR

PINK, TAN, GREY = ('rubble', (.56, .41, .34)), ('rubble', (.54, .45, .345)), ('rubble', (.49, .45, .405))
DRESSED = ('ashlar', (.55, .465, .395))
TURF = ('turf', (.21, .21, .09))
CONCRETE = ('concrete', (.31, .295, .265))


def unit(degrees):
    a = math.radians(degrees)
    return math.cos(a), math.sin(a)


def at(centre, degrees, distance, y):
    c, s = unit(degrees)
    return centre[0] + c * distance, y, centre[1] + s * distance


def oval(centre, a, b, turn=0., n=24, wave=0.):
    """An oval outline, a little uneven when `wave` is given."""
    c, s = unit(turn)
    out = []
    for i in range(n):
        t = math.tau * i / n
        k = 1 + wave * (math.sin(3 * t + 1) + .7 * math.cos(5 * t))
        u, v = a * k * math.cos(t), b * k * math.sin(t)
        out.append((centre[0] + u * c - v * s, centre[1] + u * s + v * c))
    return out


def turned(centre, size, turn):
    """The four corners of a rectangle (along, across), turned by degrees from x towards z."""
    c, s = unit(turn)
    l, w = size[0] / 2, size[1] / 2
    return [(centre[0] + u * c - v * s, centre[1] + u * s + v * c) for u, v in ((-l, -w), (l, -w), (l, w), (-l, w))]


def enclosure(s, surface, outline, low, crest, deck, thick=1.2, coping='coping', floor='paving', batter=0.):
    """A solid work with a parapet: outer walls, a coping, the parapet's inner face and the floor behind it."""
    p = clockwise(outline)
    s.walls(surface, p, low, crest, batter)
    p = clockwise(offset_loop(p, -batter)) if batter else p
    q, n = clockwise(offset_loop(p, -thick)), len(p)
    P = [(x, crest, z) for x, z in p] + [(x, crest, z) for x, z in q] + [(x, deck, z) for x, z in q]
    ring = range(n)
    s.mesh(coping, P, [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in ring])
    s.mesh(surface, P, [(i + n, i + 2 * n, (i + 1) % n + 2 * n, (i + 1) % n + n) for i in ring])
    s.lid(floor, q, deck)
    return q


def loops(s, centre, base, height, foot, head, rows=(.47, .70), around=12, start=0., size=.62):
    """The square loopholes, one row a storey."""
    with s.only(NEAR):
        for k, h in enumerate(rows):
            y = base + height * h
            r = foot + (head - foot) * h
            for i in range(around):
                a = start + (i + .5 * (k % 2)) * 360 / around
                s.pane('dark', at(centre, a, r, y), unit(a), (size, size), .06)


def cliff(s, outline, top, slope=1.3, foot=-5., rough=1., seed=1, step=2.4, surface='rock'):
    """Rock in three cuts, coarser with distance; a phone has the last two."""
    for level, size, bumps in ((NEAR, step, rough), ('m', step * 2, rough), (FAR, step * 3, rough * .4)):
        with s.only(level):
            # The far cut stands a little proud, or its shade would be read from inside the near one.
            lift = 0. if level != FAR else .8
            s.rock(outline, (lambda x, z: top(x, z) + lift) if callable(top) else top + lift, slope, foot, size, bumps, seed, surface)


def slitted(s, centre, radius, top, bottom, seaward, cuts, gap=.62, arc=200., sides=26, surface=CONCRETE, block=None):
    """A round concrete watch tower: each of `cuts` is the height of a slit's head, open over `arc` degrees to seaward."""
    n = max(4, round(sides * arc / 360))
    arc, step = n * 360 / sides, 360 / sides
    start = round((seaward - arc / 2) / step) * step
    edges = [top] + [y for c in sorted(cuts, reverse=True) for y in (c, c - gap)] + [bottom]
    with s.only(MOST):
        for high, low in zip(edges[::2], edges[1::2]):
            s.revolve(surface, centre, [(radius, low), (radius, high)], sides, start, cap=False)
        for y in cuts:
            inner = radius - .8
            s.revolve('dark', centre, [(inner, y - gap), (inner, y)], n, start, arc, cap=False)
            s.revolve(surface, centre, [(radius, y - gap), (inner, y - gap)], n, start, arc, cap=False)
            s.revolve(surface, centre, [(inner, y), (radius, y)], n, start, arc, cap=False)
            for a, way in ((start, 1), (start + arc, -1)):
                (px, pz), (qx, qz) = (at(centre, a, r, 0)[::2] for r in (inner, radius))
                s.mesh(surface, [(px, y - gap, pz), (qx, y - gap, qz), (qx, y, qz), (px, y, pz)], [(0, 1, 2, 3)[::way]])
            s.revolve(surface, centre, [(radius, y - gap), (radius, y)], sides - n, start + arc, 360 - arc, cap=False)
    with s.only(FAR):
        s.revolve(surface, centre, [(radius, bottom), (radius, top)], 12, cap=False)
        for y in cuts:
            s.revolve('dark', centre, [(radius + .15, y - gap), (radius + .15, y)], round(arc / 30), 30 * round(start / 30), 30 * round(arc / 30), cap=False)


def crag(s, *rock):
    """`Site.rock`, without the faces that lie wholly under the ground: those weigh as much as the ones in the air."""
    part = s.rock(*rock)
    P, T = part['P'], part['T']
    under = [y < s.land(x, z)[0] - .7 for x, y, z in P]
    part['T'] = np.array([t for t in T if not all(under[i] for i in t)], int).reshape(-1, 3)
    return part
