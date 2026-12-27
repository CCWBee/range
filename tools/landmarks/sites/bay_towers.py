"""The round towers behind the south coast's beaches: First Tower, Beaumont, St Brelade's and Ouaisné."""
import math

import numpy as np
from shapely.geometry import Point, Polygon

from landmarks.kit import FAR, MOST, NEAR, Site
from landmarks.sites._west import at, unit
from landmarks.towers import coast_tower, flagpole
from shapes import offset_loop

SIDE = 'west'
HEIGHT = 13.5
PALE, BRICK, FILLED = ('ashlar', (.52, .48, .42)), ('rubble', (.32, .13, .085)), ('render', (.15, .145, .135))
WHITE, RED = ('render', (.76, .76, .74)), ('render', (.52, .022, .022))
PLINTH, PIPE = ('concrete', (.48, .46, .42)), ('metal', (.05, .05, .05))


def tower(name, i, foot, sea, stone, rows, box, **more):
    s = Site(name, i)
    o = s.outline(i)
    ring = [s.land(foot * unit(a)[0], foot * unit(a)[1]) for a in range(0, 360, 20)]
    base, low = sorted(g[1] for g in ring)[len(ring) // 2], min(g[0] for g in ring) - 1.5
    wide = 2 * foot * .965
    down = lambda k: HEIGHT - k * wide / .85     # so far below the top, as a share of the wall's breadth
    coast_tower(s, (0, 0), base, HEIGHT, foot, foot * .93, low, sea, [(down(k), n, t) for k, n, t in rows], (.085 * wide, .085 * wide / .85), box=(box[0] * wide, box[1] * wide / .85, box[2] * wide), surface=stone, **more)
    s.clear(o, 1)
    s.leave_bare(0, 0, 8)
    s.sources += [f'OpenStreetMap way {i}: how wide', 'Photographs on Wikimedia Commons, looked at only: heights and places of loops, boxes and bands as shares of the breadth']
    s.estimates += ['13.5 m high, from its breadth']
    return s, base, wide


def pipe(s, base, foot, a, y1):
    with s.only(NEAR):
        s.rod(PIPE, at((0, 0), a, foot * 1.01, base + .5), at((0, 0), a, foot * (1 - .07 * y1 / HEIGHT) + .06, base + y1), .07, sides=4)


def build():
    made = []
    # First Tower: grey-pink, its loops filled in and edged with brick, on a pale plinth.
    s, base, wide = tower('First Tower', 177653887, 3.75, 20., ('rubble', (.36, .30, .255)), ((.55, 12, 0), (1.08, 12, 1)), (.31, .30, .085), back=FILLED, cheek=BRICK, depth=.16, trim=PALE)
    s.revolve(PLINTH, (0, 0), [(4.1, base - 1.4), (4., base + .65), (3.7, base + .7)], 24, cap=False)
    s.clear(s.outline(177653887), 6)
    with s.only(MOST):
        c = at((0, 0), 5, 7.4, 0)
        g = s.land(c[0], c[2])
        s.box(PLINTH, (c[0], (g[0] - .5 + g[1] + 1.3) / 2, c[2]), (1.6, g[1] - g[0] + 1.8, 6.), 5, bottom=False)
    pipe(s, base, 3.75, 52, 12)
    made.append(s)

    # Beaumont: the reddest, plain stone to the ground, weeds and an aerial on its head.
    s, base, wide = tower('Beaumont Tower', 177652405, 4.5, 15., ('rubble', (.43, .27, .20)), ((.50, 12, 0), (.92, 12, 1)), (.25, .30, .08), cheek=('rubble', (.40, .23, .165)), trim=('ashlar', (.42, .30, .24)))
    pipe(s, base, 4.5, 38, 11)
    s.rod('metal_grey', (1.6, base + HEIGHT - 1.2, .8), (1.6, base + HEIGHT + 2.2, .8), .04, sides=3)
    with s.only(NEAR):
        s.rod('metal_grey', (1.1, base + HEIGHT + 1.9, .8), (2.1, base + HEIGHT + 1.9, .8), .03, sides=3)
        for a in (30, 95, 170, 260, 320):
            c = at((0, 0), a, 3.85, base + HEIGHT + .1)
            s.box(('turf', (.12, .12, .04)), c, (.35, .4, 1.1), a, bottom=False)
    made.append(s)

    # St Brelade's: neat squared blocks, the great glazed opening under the seaward box, a see-through rail and a flag.
    sea, foot = 40., 4.4
    s, base, wide = tower("St Brelade's Tower", 177647500, foot, sea, ('ashlar', (.60, .395, .30)), ((.50, 12, 0), (.96, 12, 1)), (.28, .30, .08), boxes=(0, 90, 180, 270), door=(sea, 13.5 - 1.0 * 9.99, 1., .1), trim=PALE)
    y, n, r = base + HEIGHT - 1.0 * wide / .85, unit(sea), foot * .955 * math.cos(math.radians(15))
    w, h = .29 * wide, .25 * wide / .85
    c = lambda u, v, d: (n[0] * (r + d) + n[1] * u, y + v, n[1] * (r + d) - n[0] * u)
    with s.only(MOST):
        s.box(PALE, c(0, h / 2 + .22, .12), (.3, .42, w + .7), sea)
        s.box(PALE, c(0, -h / 2 - .12, .3), (.8, .2, w + .5), sea)
        for u in (-w / 2 - .15, w / 2 + .15):
            s.box(PALE, c(u, 0, .1), (.3, h, .3), sea)
        s.window(c(0, 0, .08), n, (w, h), 90)
        with s.only(NEAR):
            for u in (-w / 3, 0, w / 3):
                s.box(('metal', (.06, .10, .16)), c(u, 0, .17), (.05, h, .09), sea)
    top = base + HEIGHT
    with s.only(MOST):
        s.revolve('glass', (0, 0), [(wide * .325, top - 1.2), (wide * .325, top + 1.)], 12, cap=False)
        s.revolve('glass', (0, 0), [(wide * .32, top + 1.), (wide * .32, top - 1.2)], 12, cap=False)
    # The cafe and the store before it, one storey each: in front of the tower is the side the beach knows.
    for i, roof, up in ((1113694139, 'slate', 3.), (1113694140, ('slate', (.12, .13, .125)), 2.8)):
        o = s.outline(i)
        level = max(s.land(*p)[1] for p in o) + up
        s.walls(WHITE, o, s.foot(o, .6), level)
        with s.only(MOST):
            s.walls(PLINTH, offset_loop(o, .35), level, level + .22)
            s.lid(roof, offset_loop(o, .35), level + .22)
            for a, b in zip(o, o[1:] + o[:1]):
                n, long = np.array([b[1] - a[1], a[0] - b[0]]), math.dist(a, b)
                if n @ np.array(unit(sea)) > .5 * long and long > 7:
                    for k in range(round(long / 4.2)):
                        q = np.array(a) + (np.array(b) - a) * (k + .5) / round(long / 4.2)
                        s.window((float(q[0]), level - 1.45, float(q[1])), n if not Polygon(o).contains(Point(q + n / long)) else -n, (2.4, 1.5), 60 if k % 2 else 0)
        with s.only(FAR):
            s.lid(roof, o, level)
        s.clear(o, .5)
    flagpole(s, (-.6, top - 1.2, -.6), 7.4, (1.7, 1., RED), (-.3, -1.))
    pipe(s, base, foot, sea - 24, 10)
    made.append(s)

    # Ouaisné: four painted hoops on the half that looks to the sea, bare stone behind and below.
    sea, foot = 55., 4.05
    edges = [HEIGHT - 2.72 * k for k in range(5)]
    ground = {}
    paint = lambda y, a: (WHITE, RED, WHITE, RED)[int((ground['top'] - y) / 2.72)] if abs((a - sea + 180) % 360 - 180) < 91 and ground['top'] - y < 2.72 * 4 else None
    probe = Site('Ouaisné Tower', 177647664)
    ground['top'] = sorted(probe.land(foot * unit(a)[0], foot * unit(a)[1])[1] for a in range(0, 360, 20))[9] + HEIGHT
    s, base, wide = tower('Ouaisné Tower', 177647664, foot, sea, ('rubble', (.46, .34, .24)), ((.47, 12, 0), (.955, 12, 1)), (.25, .27, .09), skin=paint, box_skin=lambda a: WHITE if math.cos(math.radians(a - sea)) > 0 else None,
                          breaks=[ground['top'] - 2.72 * k for k in (1, 2, 3, 4)], sweep_far=12)
    made.append(s)
    return made
