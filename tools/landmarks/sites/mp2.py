"""The watch tower above La Corbiere: the drum with five slits to seaward, the glazed room put on it later, the cage of
ladders up its back and the low block it stands against."""
import math

import numpy as np

from landmarks.kit import FAR, MOST, NEAR, Site, plan
from landmarks.sites._west import at, turned, unit
from landmarks.sites.corbiere import wire

SIDE = 'west'
TOWER = 179749031
SHELL = ('concrete', (.275, .245, .195))
STAINED = ('concrete', (.20, .175, .135))
SHED = ('render', (.40, .41, .31))
AERIAL = ('metal', (.50, .055, .03))
# Degrees from x towards z, as the page has them: the slits look out to sea, the block stands inland and the cage beside it.
SEAWARD, INLAND, CAGE = 60., 240., 215.


def drum(s, r, top, low):
    """Five long slits, the first well below the rim, with the wall whole on the landward side."""
    sides, n = 28, 13
    step = 360 / sides
    start, heads, gap = SEAWARD - n * step / 2, [top - 5.1 - 3.05 * i for i in range(5)], .64
    edges = [top] + [y for h in heads for y in (h, h - gap)] + [low]
    with s.only(MOST):
        for high, foot in zip(edges[::2], edges[1::2]):
            s.revolve(SHELL, (0, 0), [(r, foot), (r, high)], n, start, n * step, cap=False)
        for y in heads:
            inner = r - 1.1
            s.revolve('dark', (0, 0), [(inner, y - gap), (inner, y)], n, start, n * step, cap=False)
            s.revolve(STAINED, (0, 0), [(r, y - gap), (inner, y - gap)], n, start, n * step, cap=False)
            s.revolve(STAINED, (0, 0), [(inner, y), (r, y)], n, start, n * step, cap=False)
            for a, way in ((start, 1), (start + n * step, -1)):
                (px, pz), (qx, qz) = (at((0, 0), a, k, 0)[::2] for k in (inner, r))
                s.mesh(SHELL, [(px, y - gap, pz), (qx, y - gap, qz), (qx, y, qz), (px, y, pz)], [(0, 1, 2, 3)[::way]])
        s.revolve(SHELL, (0, 0), [(r, low), (r, top)], sides - n, start + n * step, 360 - n * step, cap=False)
        # Two short slits towards the land, each at a height of its own.
        for a, y, wide in ((282, 12.6, 3.3), (246, 8.9, 2.6)):
            for k in (-1, 1):
                b = a + k * math.degrees(wide / 4 / r)
                s.pane('dark', at((0, 0), b, r * math.cos(math.radians(step / 2)) + .03, top - y), unit(b), (wide / 2 + .05, .7), .05)
    with s.only(FAR):
        s.revolve(SHELL, (0, 0), [(r, low), (r, top)], 12, cap=False)
        for y in heads:
            s.revolve('dark', (0, 0), [(r + .12, y - gap - .1), (r + .12, y + .1)], 6, SEAWARD - 90, 180, cap=False)
    s.lid(SHELL, [(r * unit(a)[0], r * unit(a)[1]) for a in (start + step * i for i in range(sides))], top)


def room(s, r, top):
    """Eight sides of glass that lean out from a white sill to a thick white roof as wide as the drum."""
    turn, foot, head = SEAWARD - 22.5, 4.75, 5.15
    s.revolve('metal_white', (0, 0), [(foot, top - .1), (foot, top + .75)], 8, turn, cap=False)
    s.revolve(('glass', (.05, .06, .07)), (0, 0), [(foot, top + .75), (head, top + 3.05)], 6, turn - 45, 270, cap=False, crease=20)
    # The two sides at the back are boarded white, with a red door between them and the cage.
    s.revolve('metal_white', (0, 0), [(foot, top + .75), (head, top + 3.05)], 2, turn + 225, 90, cap=False, crease=20)
    s.revolve('metal_white', (0, 0), [(head, top + 3.05), (5.55, top + 3.1), (5.55, top + 3.6), (.45, top + 4.)], 8, turn, crease=20)
    with s.only(MOST):
        for i in range(8):
            wire(s, 'metal_white', at((0, 0), turn + i * 45, foot + .03, top + .7), at((0, 0), turn + i * 45, head + .03, top + 3.1), .13)
        a = turn + 225 + 22.5
        s.pane('red', at((0, 0), a - 5, 4.62, top + 1.6), unit(a), (.9, 2.1), .12)
    with s.only(NEAR):
        for i in range(8):
            a = turn + 22.5 + i * 45
            if i < 5 or i == 7:
                wire(s, 'metal_white', at((0, 0), a, foot * .924 + .05, top + .75), at((0, 0), a, head * .924 + .05, top + 3.05), .06)
    s.lamp((0, top + 1.9, 0), 90, (1., .74, .45))
    with s.only(NEAR):
        # A dim room behind the panes: a warm band low in the glass.
        s.revolve(('room', (.8, .55, .30)), (0, 0), [(foot + .06, top + .95), (foot + .13, top + 1.35)], 6, turn - 45, 270, cap=False, crease=20)
        s.parts[-1]['glow'] = .06


def rails(s, r, top):
    with s.only(NEAR):
        n = 20
        for i in range(n):
            p, q = (at((0, 0), k * 360 / n, r + .1, top) for k in (i, i + 1))
            wire(s, 'metal_white', p, (p[0], top + 1.05, p[2]), .035)
            for h in (.55, 1.05):
                wire(s, 'metal_white', (p[0], top + h, p[2]), (q[0], top + h, q[2]), .03)


def cage(s, r, top, foot):
    """Open metal from the block's roof to the balcony, with a landing half way."""
    c, d = unit(CAGE)
    post = [(c * u - d * v, d * u + c * v) for u, v in ((r + .25, -.75), (r + 1.45, -.75), (r + 1.45, .75), (r + .25, .75))]
    with s.only(MOST):
        for x, z in post[1:3]:
            wire(s, 'metal_grey', (x, foot, z), (x, top + 1.1, z), .07)
        for y in (top, top - 7.):
            s.box('metal_grey', ((r + .95) * c, y, (r + .95) * d), (1.9, .14, 2.5), CAGE)
    with s.only(NEAR):
        for x, z in (post[0], post[3]):
            wire(s, 'metal_grey', (x, foot, z), (x, top, z), .05)
        n = max(3, round((top - foot) / 1.9))
        for i in range(n):
            y = foot + (top - foot) * (i + .5) / n
            for k in range(3):
                (x, z), (u, v) = post[k], post[k + 1]
                wire(s, 'metal_grey', (x, y, z), (u, y, v), .035)
        for y in (top, top - 7.):
            edge = [((r + a) * c - b * d, (r + a) * d + b * c) for a, b in ((0, -1.25), (1.9, -1.25), (1.9, 1.25), (0, 1.25))]
            for (x, z), (u, v) in zip(edge, edge[1:]):
                wire(s, 'metal_grey', (u, y, v), (u, y + 1.05, v), .035)
                for h in (.55, 1.05):
                    wire(s, 'metal_grey', (x, y + h, z), (u, y + h, v), .03)


def block(s, base):
    """Rounded concrete running inland from the drum, and the pale shed beyond it."""
    c, d = unit(INLAND)
    place = lambda along, across=0.: (c * along - d * across, d * along + c * across)
    ends = [turned(place(plan(8.6)), (plan(13.6), plan(10.5)), INLAND), turned(place(plan(19.5), plan(.8)), (plan(8.8), plan(6.2)), INLAND)]
    foot = min(s.foot(o) for o in ends)
    top = max(base + 4.4, max(s.land(*p)[1] for p in ends[0]) + 2.2)
    o = np.array(ends[0])
    m = o.mean(0)
    # Its shoulders are drawn in twice, as a cast roof with a round edge is.
    ring = []
    for i in range(4):
        a, b, e = o[i - 1], o[i], o[(i + 1) % 4]
        for u in (a, e):
            ring.append(tuple(b + (u - b) / np.hypot(*(u - b)) * 1.5))
    s.walls(SHELL, ring, foot, top - 1.1)
    s.walls(SHELL, ring, top - 1.1, top - .3, batter=.5, crease=50)
    inner = [tuple(m + (np.array(p) - m) * (1 - .5 / np.hypot(*(np.array(p) - m)))) for p in ring]
    s.walls(SHELL, inner, top - .3, top, batter=.8, crease=50)
    s.lid(SHELL, [tuple(m + (np.array(p) - m) * (1 - 1.25 / np.hypot(*(np.array(p) - m)))) for p in ring], top)
    high = max(s.land(*p)[1] for p in ends[1]) + 2.9
    s.prism(SHED, ends[1], foot, high)
    return top


def build():
    s = Site('La Corbière watch tower', TOWER)
    o, r = s.outline(TOWER), 5.55
    base = s.land(0, 0)[1]
    top = base + 17.8
    drum(s, r, top, min(s.foot(o), base - 2.5))
    room(s, r, top)
    rails(s, r, top)
    cage(s, r, top, block(s, base))
    with s.only(MOST):
        s.rod('metal_white', (0, top + 4., 0), (0, top + 7.2, 0), .11, .08, 4)
        s.rod(AERIAL, (0, top + 5.9, 0), (0, top + 7.2, 0), .22, sides=5)
        s.rod('metal_white', (0, top + 7.2, 0), (0, top + 9.6, 0), .04, .02, 3)
        for a in range(0, 180, 45):
            c, d = (v * 1.45 for v in unit(a))
            wire(s, AERIAL, (-c, top + 7.75, -d), (c, top + 7.75, d), .055)
    s.clear(o, 3)
    s.leave_bare(0, 0, 11)
    s.leave_bare(*(v * 14 for v in unit(INLAND)), 10)
    s.sources += ['OpenStreetMap way 179749031: 13 m across, 17.8 m high', 'Six photographs on Wikimedia Commons, looked at only: five slits, their spacing, the room, the aerial, the cage, the block and the shed']
    s.estimates += ['The block 13.6 x 10.5 m and the shed 8.8 x 6.2 m, against the width of the drum']
    return [s]
