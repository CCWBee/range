"""Elizabeth Castle on its islet, and the Hermitage."""
import math

import numpy as np
from shapely.geometry import LineString, Point, Polygon

from castle_models import PARADE, UPPER_WARD
from landmarks.kit import FAR, MOST, NEAR, Site
from landmarks.sites._east_shared import AWAY, densify, floor, heights, place, plain_wall, range_of, seat, simpler, strip, thrift

SIDE = 'east'
YARD, WARD = 7.2, 23.                      # floors of the lower ward and of the upper ward on its crag


def castle():
    s = Site('Elizabeth Castle', 'Elizabeth Castle', near=900, middle=3600)
    here = lambda pts: [(x - s.x, z - s.z) for x, z in pts]
    full = s.outline('Elizabeth Castle', .5)
    ward = simpler(here(UPPER_WARD), .7)
    whole, upper = Polygon(full), Polygon(ward).buffer(0)
    s.clear(full, 3)

    # ---- the curtain. The outer ward stands on ground that rises to ten metres, so its wall is no lower than that.
    crest = lambda x, z: 11.2 + 1.0 * min(1, max(0, (-20 - x) / 60)) + 1.0 * min(1, max(0, (x - 45) / 30))
    foot = min(s.foot(full), -1.)
    with s.only(NEAR):
        plain_wall(s, 'granite', densify(simpler(full, .6), 16, True), foot, crest, 1.5, 'coping', .7, (.45, 1.))
    with s.only(AWAY):
        plain_wall(s, 'granite', simpler(full, 1.6), foot, crest, 1.8, 'coping')
    # The wall walk behind the parapet, and lookouts at the corners of the bastions.
    with s.only(NEAR):
        inner = whole.buffer(-3.2)
        for part in getattr(inner, 'geoms', [inner]):
            if part.area > 400:
                line = [tuple(q) for q in part.simplify(.5).exterior.coords[:-1]]
                plain_wall(s, 'granite', densify(line, 18, True), lambda x, z: s.land(x, z)[0] - 1, lambda x, z: crest(x, z) - 1.3, 2.4, 'turf', outer=False)
    with s.only(MOST):
        for x, z in here([(3594.6, -5054.2), (3564.1, -5104.1), (3350.1, -5190.7), (3300.2, -5175.3), (3472, -5086.)]):
            y = crest(x, z)
            s.revolve('granite', (x, z), [(.5, y - 1.8), (1.05, y - .6), (1.05, y + 1.7)], 8, cap=False)
            s.revolve('coping', (x, z), [(1.25, y + 1.7), (.05, y + 2.9)], 8, cap=False)

    # ---- the lower ward: a parade ground between ranges with rows of chimneys.
    lower = whole.buffer(-.6).intersection(Polygon([(47, -200), (47, 200), (400, 200), (400, -200)]))
    lower = max(getattr(lower, 'geoms', [lower]), key=lambda g: g.area)
    floor(s, 'turf', lower.simplify(.6), YARD, 18)
    floor(s, 'paving', simpler(here(PARADE), .6), YARD + .12, 18)
    b = YARD - 1
    mapped = lambda i: s.outline(i, .5)
    range_of(s, mapped(179261396), b, 14.2, 3.6, 'granite_grey', stacks=7, rows=(9.4, 12.4), lit=(.45, .25), seed=1, white=True)
    range_of(s, mapped(211387421), b, 14.0, 3.6, 'granite_grey', stacks=5, rows=(9.4, 12.2), lit=(.5, .3), seed=2, white=True)
    range_of(s, mapped(211387419), b, 13.4, 3.2, 'granite', stacks=4, rows=(9.3, 11.8), lit=(.4, .2), seed=3, white=True)
    range_of(s, mapped(211387428), b, 11.6, 2.6, 'granite', rows=(9.2,), lit=(.2,), seed=4)
    range_of(s, mapped(211387423), b, 11.4, 2.2, 'granite', seed=5)
    range_of(s, mapped(211387418), b, 12.4, 2.6, 'granite', stacks=2, rows=(9.3,), lit=(.3,), seed=6, white=True)
    range_of(s, mapped(193299238), b, 11., 2., 'granite', seed=7)
    # The outer ward's, each on the ground it has.
    for i, eaves, rise, stacks, hip, lit in ((211387425, 13.6, 3.2, 3, 3.5, .35), (211387417, 11.6, 2.6, 0, 0, 0), (211387424, 10.4, 2.2, 0, 0, 0), (211387420, 11., 1.6, 0, 0, 0), (211387426, 11., 1.8, 0, 0, 0), (211387427, 11., 2.4, 0, 0, 0)):
        p = mapped(i)
        c = seat(p)[0]
        range_of(s, p, s.land(*c)[0] - 2.5, eaves, rise, ('ashlar', (.33, .13, .085)) if i == 211387425 else 'granite', stacks=stacks, hip=hip, rows=(8.6, 11.8) if i == 211387425 else (), lit=(lit, lit * .6), seed=i % 97, white=True)
    # Wartime casemates of concrete let into the walls, and the small early fort at the north end.
    for i, top in ((296679217, 10.2), (296684427, 11.4), (211387610, 11.4)):
        p = mapped(i)
        s.prism('concrete', p, min(s.foot(p), 0), top, batter=.2)
        x, z = seat(p)[0]
    fort = mapped(211388801)
    s.prism('granite', fort, s.foot(fort), 13.4, 'paving', batter=.3)

    # ---- the crag and the upper ward.
    def crag(x, z):
        p = Point(x, z)
        d = p.distance(upper)
        if d == 0:
            return 20.5, .25
        # It falls in shelves to the shore, the wall's foot showing more in some places than in others; behind the parade it is cut short.
        if whole.contains(p):
            return 19.5 - 2.3 * max(0, d - 1.2), min(1., .35 + d / 6)
        lift = 2.2 * math.sin(x * .19 + 1.3) * math.cos(z * .16)
        return 18.2 + lift - 1.45 * d + 1.1 * math.sin(d * 1.15 + x * .3), min(1., .55 + d / 6)
    x0, z0, x1, z1 = upper.buffer(17).bounds
    green = lambda x, z, up, y: up > .56 and y > 8
    heights(s, crag, (x0, z0, x1, z1), 2.5, 1.35, 3, green, levels=NEAR)
    heights(s, crag, (x0, z0, x1, z1), 8., .9, 3, green, levels=AWAY)
    top = lambda x, z: 25.2 + 1.6 * min(1, max(0, (z - 95) / 25))
    with s.only(NEAR):
        plain_wall(s, 'rubble', densify(simpler(ward, .7), 10, True), 12.5, top, 1.3, 'granite', .5, (.4, .75, 1.))
    with s.only(AWAY):
        plain_wall(s, 'rubble', simpler(ward, 1.4), 12.5, top, 1.5, 'granite')
    floor(s, 'turf', Polygon(simpler(ward, 1.)).buffer(-.9, join_style=2), WARD, 13)

    # The Governor's house in the upper ward, long and tall under red tiles, a stack at each end.
    range_of(s, mapped(211387422), WARD - 1, 28.6, 3.6, 'rubble', 'tile', stacks=2, rows=(25.0, 27.4), lit=(.35, .3), pitch=2.6, seed=9, white=True)
    # The older keep, a ragged drum of granite with the round concrete tower of the war standing in it.
    kx, kz = here([(3543.6, -4977.5)])[0]
    s.revolve('rubble', (kx, kz), [(7.9, WARD - 3), (7.0, 31.2), (5.9, 31.2), (5.9, 30.2)], 18, cap=False)
    s.lid('paving', [(kx + 6 * math.cos(a), kz + 6 * math.sin(a)) for a in np.arange(18) * math.tau / 18], 30.2)
    s.revolve('concrete_dark', (kx, kz), [(4.0, 30), (4.0, 33.0)], 16, cap=True)
    s.revolve('dark', (kx, kz), [(3.4, 33.0), (3.4, 33.7)], 16, cap=False)
    s.revolve('concrete_dark', (kx, kz), [(3.4, 33.7), (4.2, 33.7), (4.2, 35.0)], 16, cap=True)
    with s.only(MOST):
        s.rod('metal_white', (kx + 1.5, 34.8, kz), (kx + 1.5, 42.5, kz), .12, .06, 5)
    # A second broken drum on the seaward side, and the block between the two.
    x, z = here([(3561.0, -4944.0)])[0]
    s.revolve('rubble', (x, z), [(6.4, WARD - 4), (5.9, 28.6), (4.9, 28.6), (4.9, WARD)], 14, cap=False)
    x, z = here([(3549., -4957.5)])[0]
    s.box('rubble', (x, 25.6, z), (8., 6., 13.), -20, bottom=False)

    with s.only(NEAR):
        # Embrasures along the harbour front, the gate and its slip.
        line = LineString(full + full[:1])
        for k, d in enumerate(np.arange(6, line.length, 13.)):
            a, c = np.array(line.interpolate(d - .5).coords[0]), np.array(line.interpolate(d + .5).coords[0])
            t = (c - a) / np.hypot(*(c - a))
            m = (a + c) / 2
            n = np.array([t[1], -t[0]])
            if whole.contains(Point(*(m + n))):
                n = -n
            s.pane('dark', (m[0] + n[0] * .82, crest(*m) - 1.5, m[1] + n[1] * .82), n, (.8, .6))

    # ---- light: washed up the crag and the walls from the ground, as it is of an evening.
    for x, z, y, tx, tz, ty, power, spread in (
            (3634., -5016., 5., 3570., -4966., 24., 7500, 46), (3624., -4892., 5., 3566., -4948., 24., 7500, 46), (3512., -4892., 5., 3546., -4948., 24., 7500, 46), (3484., -4986., 7., 3540., -4974., 24., 6500, 46),
            (3512., -5025., 9.5, 3528., -5048., 10., 1500, 70), (3560., -5072., 9.5, 3560., -5052., 11., 1200, 70),
            (3482., -5108., 3., 3482., -5078., 8., 2600, 70), (3540., -5118., 3., 3540., -5086., 8., 2600, 70), (3425., -5146., 3., 3410., -5122., 8., 2600, 70), (3612., -5030., 3., 3580., -5030., 8., 2600, 70)):
        (a, b_), (c, d) = here([(x, z), (tx, tz)])
        s.flood((a, y, b_), (c, ty, d), power, spread)
    s.bare = []
    for x, z, r in ((3545, -5010, 95), (3440, -5085, 62), (3340, -5175, 45), (3390, -5130, 35)):
        s.leave_bare(x - s.x, z - s.z, r)
    s.removes = ['landmark_1']
    s.sources += ['OpenStreetMap: castle outline, upper ward 211449437, parade 211390159 and the buildings named in the module', 'Jersey historic environment record HE1426 for its parts', 'Photographs on Wikimedia Commons, looked at only']
    s.estimates += ['All heights: the keep about 35 m above the sea, the curtain 11 to 13 m', 'Which windows are lit, and the floodlights']
    return s


def hermitage():
    """The rock the saint is said to have lived on, his small chapel, and the breakwater from the castle to it."""
    s = Site("The Hermitage", (3805., -5043.), near=700, middle=2400)
    top = [(3812., -5052.), (3818., -5043.), (3808., -5032.), (3796., -5030.), (3786., -5038.), (3789., -5050.), (3800., -5056.)]
    p = Polygon([(x - s.x, z - s.z) for x, z in top])

    def rock(x, z):
        d = p.distance(Point(x, z))
        # Steep under the chapel, then lower shelves out to the tide.
        return max((12.6 - 1.7 * d if d else 13.2) - .03 * d * d, 6.4 - .42 * d), min(1., .5 + d / 8)
    box = p.buffer(17).bounds
    green = lambda x, z, up, y: up > .8 and y > 9
    heights(s, rock, box, 2.6, 1.5, 11, green, levels=NEAR)
    heights(s, rock, box, 8., 1.2, 11, green, levels=AWAY)
    outline = s.outline(179261394, .1)
    c, (l, w), turn = seat(outline)
    s.walls('rubble', [place(c, turn, u, v) for u, v in ((-l / 2, -w / 2), (l / 2, -w / 2), (l / 2, w / 2), (-l / 2, w / 2))], 10.5, 15.8)
    s.gable('rubble', 'rubble', c, (l, w), turn, 15.8, 1.7, .1)
    f = place((0, 0), turn, -1, 0)
    with s.only(NEAR):
        s.pane('dark', (c[0] + f[0] * l / 2, 14.4, c[1] + f[1] * l / 2), f, (.9, 1.8))
    # The breakwater on its mapped line: from the castle to the rock, and on beyond it to its head.
    here = lambda *q: [(x - s.x, z - s.z) for x, z in q]
    inner, outer = here((3588., -5043.), (3642., -5011.), (3677.5, -5000.5), (3767.5, -5027.), (3792., -5034.)), here((3818., -5040.5), (4096., -5117.))
    for levels, step in ((NEAR, 12), (AWAY, 60)):
        with s.only(levels):
            for q in (densify(inner, step), densify(outer, step)):
                strip(s, 'granite', q, (3.2, -3.), (2.4, 5.8))
                strip(s, 'paving', q, (2.4, 5.8), (-1.4, 5.8))
                strip(s, 'granite', q, (-1.4, 5.8), (-1.4, 6.9))
                strip(s, 'coping', q, (-1.4, 6.9), (-2.5, 6.9))
                strip(s, 'granite', q, (-2.5, 6.9), (-3.3, -3.))
            # Its head: the end of the mass, and of the parapet on it.
            a, b = (np.array(q) for q in outer)
            t = (b - a) / np.hypot(*(b - a))
            n = np.array([-t[1], t[0]])
            for w, y0, y1 in (((3.2, -3.3), -3., 5.8), ((-1.4, -2.5), 5.8, 6.9)):
                s.mesh('granite', [(*(b + n * u)[:1], y, (b + n * u)[1]) for u, y in ((w[0], y0), (w[1], y0), (w[1], y1), (w[0], y1))], [(0, 1, 2, 3)])
    s.clear(s.outline(179261394), 3)
    s.clear(here((3745., -5085.), (3850., -5085.), (3850., -4970.), (3745., -4970.)))
    for x, r in ((0, 48), (-55, 34), (-100, 34)):
        s.leave_bare(x, 12 if x else 0, r)
    s.flood((26., 3., -8.), (0., 11., 0.), 2600, 60)
    s.sources += ['OpenStreetMap 179261394, and the coastline 2957292 for the line of the breakwater']
    s.estimates += ['The height of the rock (13 m) and of the chapel, and the height of the breakwater, from photographs']
    return s


def build():
    return [thrift(castle()), thrift(hermitage())]
