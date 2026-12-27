"""Noirmont Point: the black and white tower on its long low rock, and the concrete watch tower on the slope behind."""
import math

import numpy as np
from shapely.geometry import LineString, Point, Polygon

from landmarks.kit import FAR, MOST, NEAR, Site
from landmarks.sites._rock import outcrop, ragged
from landmarks.sites._west import CONCRETE, TAN, at, crag, enclosure, oval, slitted, unit
from landmarks.towers import drum
from shapes import offset_loop

SIDE = 'west'
VINDE, MP1 = 177650031, 179252301
RIDGE = Polygon([(11.9, 3.7), (9., -10.), (-3.1, -25.1), (-11.3, -22.5), (-11.5, -2.7), (-11.8, 7.3), (-4.4, 14.8), (5.5, 35.5), (11.2, 24.2)])
SPINE = LineString([(-6., -26.), (-1., -10.), (0., 0.), (1., 12.), (6., 32.)])


def vinde():
    s = Site('La Tour de Vinde', VINDE, near=420, middle=1900)
    base, height, foot, head = 4.9, 11.6, 4.55, 4.05
    black, white, cage = ('render', (.026, .027, .030)), ('render', (.74, .74, .71)), ('metal', (.72, .73, .72))
    top, land = base + height, 225.
    bands = lambda y, a: black if y > top - .30 * height or y < top - .635 * height else white
    r = lambda y: foot + (head - foot) * (y - base) / height
    drum(s, white, (0, 0), [(r(base - 2.6), base - 2.6), (head, top)], [(land + 25, top - 5.4, .7, .8), (land + 25, base + 2.9, .7, .8), (land - 80, top - 5., .6, .7)], 28, land + 25 - 180 / 28, skin=bands, breaks=(top - .30 * height, top - .635 * height), depth=.3, cheek=white)
    with s.only(MOST):
        s.revolve(black, (0, 0), [(head, top), (head - .5, top), (head - .5, top - .5)], 28, cap=False)
        s.revolve('concrete', (0, 0), [(head - .4, top - .5), (.01, top - .5)], 14, cap=False)
        # The light: an open white cage on a small white house, far too small for the tower.
        s.box(cage, (0, top + .15, 0), (1.7, 1.3, 1.7), 20)
        for i in range(4):
            a, b = at((0, 0), 65 + 90 * i, .95, top + .8), at((0, 0), 155 + 90 * i, .95, top + .8)
            s.rod(cage, a, (a[0], top + 2.5, a[2]), .06, sides=3)
            for y in (top + 1.65, top + 2.5):
                s.rod(cage, (a[0], y, a[2]), (b[0], y, b[2]), .05, sides=3)
        s.rod(cage, (0, top + 1.9, 0), (0, top + 3.5, 0), .05, sides=3)
        # The round stone platform on the landward side, with the ladder up to the roof beside it.
        enclosure(s, TAN, oval(at((0, 0), land, foot + 1.7, 0)[::2], 3.5, 3.1, land, 12), base - 3.5, base + 2.6, base + 1.6, .5)
        for e in (-3.2, 3.2):
            s.rod('metal_dark', at((0, 0), land - 8 + e, r(base + 1.6) + .25, base + 1.6), at((0, 0), land - 8 + e, head + .25, top + .9), .045, sides=3)
    with s.only(NEAR):
        for i in range(9):
            y = base + 4.2 + i * .95
            for a, b in ((-30, 0), (0, 30)):
                p, q = (at(at((0, 0), land - 8, r(y) + .2, 0)[::2], land - 8 + 2 * e, .72 if e else .8, y) for e in (a, b))
                s.rod('metal_dark', p, q, .03, sides=3)
    with s.only(FAR):
        s.box(cage, (0, top + .9, 0), (1.5, 1.9, 1.5))
        s.revolve(black, (0, 0), [(head, top), (.01, top - .2)], 10, cap=False)
    s.revolve('lantern', (0, 0), [(.22, top + 1.), (.22, top + 1.7)], 6)
    s.lamp((0, top + 1.6, 0), 900, (1., .93, .80))

    # The rock: a long low ridge, highest under the tower, falling to a point in the sea at one end and broken at the other.
    def ridge(x, z):
        d, along = SPINE.distance(Point(x, z)), SPINE.project(Point(x, z)) - SPINE.project(Point(0, 0))
        return max(1.2, 5.7 - (.075 if along > 0 else .09) * max(0., abs(along) - 5) - .15 * max(0., d - 2.5))
    for level, step in ((NEAR, 2.3), ('m', 5.2), (FAR, 8.)):
        with s.only(level):
            crag(s, list(RIDGE.buffer(1.5).exterior.coords)[::4], ridge, 1.1, -3., step, 1.05, 3, ('rock', (1.0, .82, .71)))
    s.clear(s.outline(VINDE), 3)
    s.leave_bare(0, 0, 32)
    s.removes = ['landmark_7']
    s.sources += ['OpenStreetMap way 177650031: 10.7 m across; way 682942698: the rock, 70 by 27 m', 'The light 18 m above the sea, as published', 'Photographs on Wikimedia Commons, looked at only: bands, cage, platform, ladder']
    s.estimates += ['The rock 5 m above the sea at the tower, so that the wall shows its height and the light keeps its own']
    return s


def shoulder(s, outline, low, top):
    """Cast concrete with its upper edge rolled over."""
    for a, b, y0, y1 in ((0, 0, low, top - 1.5), (0, .18, top - 1.5, top - .75), (.18, .7, top - .75, top - .2), (.7, 1.5, top - .2, top)):
        s.walls(CONCRETE, offset_loop(outline, -a) if a else outline, y0, y1, b - a, crease=60)
    s.lid(CONCRETE, offset_loop(outline, -1.5), top)


def watch_tower():
    s = Site('Noirmont watch tower', MP1)
    top, radius, sea = 35., 4.7, 45.
    # The mapped ring is the drum and the head of its block together: the drum stands to the seaward of its middle.
    middle = at((0, 0), sea, 1.3, 0)[::2]
    low = min(s.land(*at(middle, a, radius, 0)[::2])[0] for a in range(0, 360, 20)) - 1.2
    show = 13.
    slitted(s, middle, radius, top, low, sea, [top - show * k + .25 for k in (.30, .49, .67, .87)], .55, 200., 24)
    s.revolve(CONCRETE, middle, [(radius, top), (radius - .5, top), (radius - .5, top - .25), (.01, top - .25)], 28, cap=False)
    back = lambda u, v: (middle[0] + unit(sea)[0] * u - unit(sea)[1] * v, middle[1] + unit(sea)[1] * u + unit(sea)[0] * v)
    block = [back(u, v) for u, v in ((-1., 4.6), (-1., -4.6), (-9.5, -4.9), (-11.6, -4.1), (-12.4, -2.4), (-12.4, 2.4), (-11.6, 4.1), (-9.5, 4.9))]
    foot = min(low, min(s.land(*p)[0] for p in block) - 1.)
    with s.only(MOST):
        shoulder(s, block, foot, top - 2.3)
    with s.only(FAR):
        s.prism(CONCRETE, block, foot, top - 2.4, batter=.5)
    # The slope runs up against the back and sides of it, and is worn down in front. It is the hill's own line, only heaped a little where it
    # meets the concrete, with rock breaking through close to: no mound.
    away = Polygon(block).union(Point(middle).buffer(radius))
    axis = lambda x, z: (x - middle[0]) * unit(sea)[0] + (z - middle[1]) * unit(sea)[1]

    def heap(x, z):
        d = np.array([away.distance(Point(p)) for p in zip(x.ravel(), z.ravel())]).reshape(x.shape)
        hill = np.array([s.land(*p)[1] for p in zip(x.ravel(), z.ravel())]).reshape(x.shape)
        high = np.where(axis(x, z) < 0, 2.3, .7)
        return hill + high * (1 - d / 6.5) + .5 * ragged(x, z, 4, 5.), np.full(x.shape, .5)
    x0, z0, x1, z1 = away.buffer(9).bounds
    everywhere = lambda x, z, h, up: np.ones(np.shape(x), bool)
    for level, step, grass in ((NEAR, 2., lambda x, z, h, up: ragged(x, z, 14, 4.) > -.62), ('m', 4.5, everywhere), (FAR, 9., everywhere)):
        outcrop(s, (x0, z0, x1, z1), heap, step, 12, .8, ('rock', (.86, .72, .60)), grass, ('turf', (.105, .125, .045)), level, sizes=((5., 1.4),))
    # The rail round the roof, and down the steps to the block.
    with s.only(NEAR):
        for i in range(4):
            p = back(-radius * .92 - .3 - .55 * i, -2.)
            s.box(CONCRETE, (p[0], top - .55 * i - 1.4, p[1]), (.56, 2.2, 1.4), sea, bottom=False)
    with s.only(NEAR):
        ring = [at(middle, sea - 150 + i * 300 / 12, radius - .3, top) for i in range(13)]
        for p, q in zip(ring, ring[1:]):
            s.rod('metal_grey', p, (p[0], top + 1.1, p[2]), .035, sides=3)
            for y in (.55, 1.1):
                s.rod('metal_grey', (p[0], top + y, p[2]), (q[0], top + y, q[2]), .03, sides=3)
        a, b, c = ring[-1], back(-7.2, -2.8), back(-11., -2.8)
        s.rod('metal_grey', (a[0], top + 1.1, a[2]), (b[0], top - 1.2, b[1]), .03, sides=3)
        s.rod('metal_grey', (b[0], top - 1.2, b[1]), (c[0], top - 1.2, c[1]), .03, sides=3)
        for p in (b, c):
            s.rod('metal_grey', (p[0], top - 2.4, p[1]), (p[0], top - 1.2, p[1]), .035, sides=3)
    s.clear(s.outline(MP1), 3)
    s.leave_bare(0, 0, 14)
    s.sources += ['OpenStreetMap way 179252301', 'Photographs on Wikimedia Commons, looked at only: four slits to seaward, the block with its rounded edge behind and lower, the rail and its steps']
    s.estimates += ['The drum 11 m across, from people standing on its roof: the mapped 14.4 m is taken to have the head of the block in it', 'Its roof 35 m above the sea, on ground that is drawn lower than the real slope']
    return s


def build():
    return [vinde(), watch_tower()]
