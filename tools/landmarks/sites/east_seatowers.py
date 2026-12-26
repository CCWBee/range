"""Two towers that stand in the sea: Archirondel on its outcrop, and Seymour Tower on a reef two kilometres out."""
import math

import numpy as np

from landmarks.kit import FAR, MOST, NEAR, Site
from landmarks.sites._east_drum import drum, facing
from landmarks.sites._east_shared import AWAY, floor, place, plain_wall, thrift
from shapes import offset_loop

SIDE = 'east'
ellipse = lambda a, b, n, turn=0., at=(0, 0): [(at[0] + a * math.cos(t) * math.cos(turn) - b * math.sin(t) * math.sin(turn), at[1] + a * math.cos(t) * math.sin(turn) + b * math.sin(t) * math.cos(turn)) for t in np.linspace(0, math.tau, n, endpoint=False)]


def archirondel():
    """A tall banded drum standing on a broad low battery, out on dark rock at the end of its neck of land."""
    s = Site('Archirondel Tower', 177655837, near=560, middle=2600)
    s.clear(ellipse(11, 10, 16, 0, (0, -2)), 0)
    away_from = lambda b, d, at=(0, 0): (at[0] + facing(b)[0] * d, at[1] + facing(b)[1] * d)
    stone, wall, top = ('rubble', (.40, .315, .245)), ('ashlar', (.40, .30, .23)), 8.4
    red, white = ('ashlar', (.60, .075, .038)), ('ashlar', (.78, .78, .75))
    middle = (0, -2.3)
    # The battery: large brown blocks, battered, with a thick flat rim and a paved floor a step below it.
    for levels, n in ((NEAR, 30), (AWAY, 14)):
        ring = ellipse(10., 8.9, n, math.pi / 2, middle)
        low = min(s.land(*q)[0] for q in ring) - 1.2
        with s.only(levels):
            plain_wall(s, wall, ring, low, top, 1.5, ('ashlar', (.44, .37, .31)), .7, (.4, .75, 1.) if levels == NEAR else (1.,))
    floor(s, 'paving', ellipse(9.5, 8.4, 20, math.pi / 2, middle), top - .6, 5.)
    foot = top - .6
    # Red, white and red to the sea, bare stone to the land.
    at, turn, r = drum(s, (0, 0), foot, 12.65, 4.45, 4.02, foot - .3, (135, 90), stone, ((-1, .43, red), (.43, .74, white), (.74, 1.01, red)), (28, 118, 208, 298), (2.75, .55, 1.45),
                       ((6.75, 14, 178, .72), (3.0, 14, 166, .72)), ((8.75, 198, .7), (4.9, 198, .7), (8.75, 22, .7), (4.9, 22, .7), (8.6, 247, .7)))
    # The raised block by the door, its rail and stair, and the pale steps up from the beach.
    c, a = away_from(222, 5.9), math.degrees(math.atan2(*facing(222)[::-1]))
    s.box(wall, (c[0], foot + .7, c[1]), (2.6, 1.7, 5.6), a, bottom=False)
    q = at(turn(240), r(foot + 2.7) + .02, foot + 2.7)
    with s.only(MOST):
        s.pane('dark', q, facing(240), (1., 1.9), .08)
    with s.only(NEAR):
        rail = [place(c, a, 1.2, v) for v in (-2.7, -.9, .9, 2.7)]
        for p in rail:
            s.rod('metal_grey', (p[0], foot + 1.5, p[1]), (p[0], foot + 2.6, p[1]), .04, sides=3)
        s.rod('metal_grey', (rail[0][0], foot + 2.6, rail[0][1]), (rail[-1][0], foot + 2.6, rail[-1][1]), .04, sides=3)
    head = away_from(236, 9.4, middle)
    for k in range(8):
        p = away_from(236, 9.3 + k * .62, middle)
        y = top - .5 - k * .62
        if y > s.land(*p)[1] - .3:
            with s.only(NEAR):
                s.box(('ashlar', (.52, .43, .35)), (p[0], y - .9, p[1]), (.68, 1.8, 1.7), math.degrees(math.atan2(*facing(236)[::-1])), bottom=False)
    with s.only(NEAR):
        s.pane('dark', (head[0], top - 1.3, head[1]), facing(236), (1.5, 1.9), .75)
    # The jagged rock it stands on, only as wide as it needs to be: the reef beyond is the ground's.
    for levels, step, rough in ((NEAR, 2.1, 1.5), (AWAY, 5.5, .8)):
        with s.only(levels):
            s.rock(ellipse(14.5, 12.5, 22, math.pi / 2, (.6, -3)), lambda x, z: 3.9 + .9 * math.sin(x * .6 + z * .35), slope=.95, foot=-3., step=step, rough=rough, seed=31)
    p = away_from(150, 13, middle)
    s.flood((p[0], max(4., s.land(*p)[1] + 1.2), p[1]), (0, 13, 0), 900, 60)
    p = away_from(236, 8.5, middle)
    s.lamp((p[0], top + 1.6, p[1]), 60)
    s.leave_bare(0, -2, 17)
    s.sources += ['OpenStreetMap 177655837, and its battery wall', 'Published height 41 ft 6 in, 12.65 m; built 1793 to 1794, the first with a battery round its foot', 'Photographs on Wikimedia Commons, looked at only']
    s.estimates += ['The battery, 23.7 x 21 m in life by the map, 8.4 m above the sea, which shows as much wall as the photographs do', 'The heights of the bands, the openings and how far round the paint goes, from photographs', 'The lights']
    return s


def seymour():
    s = Site('Seymour Tower', 167176146, near=500, middle=2600)
    s.clear(ellipse(12, 12, 12), 0)
    for levels, step in ((NEAR, 2.6), (AWAY, 6.)):
        with s.only(levels):
            s.rock(ellipse(25, 18, 26, .5, (2, -1)), 4.4, slope=.62, foot=-7., step=step, rough=1.9, seed=17)
    turn = .30
    at = lambda u, v: (u * math.cos(turn) - v * math.sin(turn), u * math.sin(turn) + v * math.cos(turn))
    square = lambda h, u=0, v=0: [at(u - h, v - h), at(u + h, v - h), at(u + h, v + h), at(u - h, v + h)]
    # The battery: a granite platform with a low parapet, the tower at its landward end.
    plan = [at(-5.4, -5.4), at(9.6, -5.4), at(11.6, -2.8), at(11.6, 2.8), at(9.6, 5.4), at(-5.4, 5.4)]
    with s.only(NEAR):
        s.curtain('granite', plan, 1.5, 8.1, .9, closed=True, coping='coping', batter=.6)
    with s.only(AWAY):
        plain_wall(s, 'granite', plan, 4.1, 8.1, 1.)
    floor(s, 'paving', plan, 7.1, 4.5)
    # The tower: square and tapering, plain, with its openings in three rows and a turret on each corner.
    y0, y1, h0, h1 = 6.4, 17.6, 3.75, 3.15
    lean = lambda y: h0 + (h1 - h0) * (y - y0) / (y1 - y0)
    s.walls('granite', square(h0), y0, y1, h0 - h1)
    with s.only(MOST):
        s.curtain('granite', offset_loop(square(h1), -.25), y1 - .1, y1 + .95, .5, closed=True, coping='coping')
        for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            c = at(i * (h1 - .1), j * (h1 - .1))
            s.revolve('granite', c, [(.35, y1 - 2.3), (.85, y1 - 1.4), (.85, y1 + 1.5), (.02, y1 + 2.1)], 6, cap=False)
    floor(s, 'paving', square(h1), y1 - .05, 3.2)
    for k in range(4):
        q = turn + k * math.pi / 2
        n = (math.cos(q), math.sin(q))
        t = (-n[1], n[0])
        # Whitewashed on the two sides that look out to sea, as a mark.
        if k in (0, 3):
            a, b = y0 + 3.4, y1 - .5
            e = [(n[0] * (lean(y) + .05) + t[0] * f * (lean(y) - .3), y, n[1] * (lean(y) + .05) + t[1] * f * (lean(y) - .3)) for y, f in ((a, -1), (a, 1), (b, 1), (b, -1))]
            s.mesh('white', e, [(3, 2, 1, 0)])
        with s.only(NEAR):
            for y, us in ((9.6, (-1.5, 1.5)), (12.2, (-1.7, 0, 1.7)), (14.8, (-1.5, 0, 1.5))):
                for u in us:
                    d = lean(y) + .07
                    s.pane('dark', (n[0] * d + t[0] * u, y, n[1] * d + t[1] * u), n, (.5, .8), .05)
    n = (math.cos(turn + math.pi), math.sin(turn + math.pi))
    with s.only(MOST):
        s.window((n[0] * (lean(12.2) + .08), 12.2, n[1] * (lean(12.2) + .08)), n, (.7, 1.), lit=70)
        s.window((n[0] * (lean(9.6) + .08), 9.6, n[1] * (lean(9.6) + .08)), n, (1., 1.9), lit=0)
    s.rod('metal_white', (0, y1, 0), (0, y1 + 5.5, 0), .08, .04, 5)
    s.leave_bare(0, 0, 26)
    s.sources += ['OpenStreetMap 167176146', 'Built 1782, square, on a battery', 'Photographs on Wikimedia Commons, looked at only']
    s.estimates += ['Every height: the battery 8 m above the sea, the tower 13 m above its rock', 'The reef it stands on, which the drawn sea bed has too low', 'Which faces are white, and the lit window']
    return s


def build():
    return [thrift(archirondel()), thrift(seymour())]
