"""Two towers that stand in the sea: Archirondel on its outcrop, and Seymour Tower on a reef two kilometres out."""
import math

import numpy as np

from landmarks.kit import FAR, MOST, NEAR, Site
from landmarks.sites._east_shared import AWAY, away, floor, plain_wall, thrift
from landmarks.towers import round_tower
from shapes import offset_loop

SIDE = 'east'
SEAWARD = -90.
ellipse = lambda a, b, n, turn=0., at=(0, 0): [(at[0] + a * math.cos(t) * math.cos(turn) - b * math.sin(t) * math.sin(turn), at[1] + a * math.cos(t) * math.sin(turn) + b * math.sin(t) * math.cos(turn)) for t in np.linspace(0, math.tau, n, endpoint=False)]


def archirondel():
    s = Site('Archirondel Tower', 177655837, near=500, middle=2400)
    s.clear(ellipse(8, 9, 16), 0)
    for levels, step in ((NEAR, 2.2), (AWAY, 5.)):
        with s.only(levels):
            s.rock(ellipse(14, 15, 24, at=(1, -4)), 3.3, slope=.9, foot=-9., step=step, rough=1.5, seed=31)
    base, wall = 3.3, 7.4
    # The battery round its foot: an oval, its parapet cut for guns to seaward.
    for levels, n in ((NEAR, 26), (AWAY, 12)):
        with s.only(levels):
            s.curtain('granite', ellipse(9.4, 8.2, n, math.pi / 2, (0, -.8)), -1.5, wall, 1.2, closed=True, coping='coping', batter=.5)
    floor(s, 'paving', ellipse(8.8, 7.6, 20, math.pi / 2, (0, -.8)), 6.2, 4.5)
    with s.only(NEAR):
        for a in (-150, -120, -90, -60, -30):
            q = math.radians(a)
            x, z = 8.75 * math.cos(q), -.8 + 9.9 * math.sin(q)
            s.pane('dark', (x, wall - .55, z), (math.cos(q) * 1.1, math.sin(q)), (1.2, .8), .08)
    n = len(s.parts)
    with s.only(NEAR):
        round_tower(s, (0, 0), base, 12.65, 4.6, 3.95, sunk=2., seaward=SEAWARD, boxes=3, bands=((3.1, 5.6, 'red'), (5.6, 8.8, 'white'), (8.8, 12.6, 'red')), door=90., sides=22, loops=(6.2,))
    away(s.parts[n:])
    with s.only(AWAY):
        for k in range(3):
            a = math.radians(SEAWARD + 120 * k)
            s.box('red' if k == 0 else 'granite', (4.35 * math.cos(a), base + 11.3, 4.35 * math.sin(a)), (1.25, 2.7, 2.1), math.degrees(a), bottom=False)
    s.flood((-3.5, 6.6, -7.6), (0, 11, -3), 420, 60)
    s.lamp((0, 9.2, 5.4), 60)
    s.leave_bare(0, 0, 15)
    s.sources += ['OpenStreetMap 177655837', 'Published height 41 ft 6 in, 12.65 m; built 1793 to 1794, the first with a battery round its foot', 'Photographs on Wikimedia Commons, looked at only']
    s.estimates += ['The battery, 19 x 16 m and 4 m high, and the outcrop', 'The heights of the red and white bands', 'The lights']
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
