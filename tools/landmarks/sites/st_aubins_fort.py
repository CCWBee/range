"""St Aubin's Fort on its islet in the bay: a single keep, flat to the harbour and round to the sea, over a long low line of
walls; the casemates against them, the quay with its boats, the slip to the causeway, and the pier with its white head."""
import math

import numpy as np

from landmarks.kit import FAR, MOST, NEAR, Site, mapped
from landmarks.sites._west import enclosure, turned, unit
from landmarks.towers import flagpole
from shapes import offset_loop

SIDE = 'west'
FORT, JAGER, CASEMATE = 179257893, 296679994, 296680244
STONE, KEEP, QUAY, RIM = ('rubble', (.385, .275, .195)), ('rubble', (.40, .27, .19)), ('ashlar', (.33, .235, .165)), ('ashlar', (.42, .33, .25))
CAST, SCRUB, IVY = ('concrete', (.17, .16, .145)), ('turf', (.13, .13, .05)), ('turf', (.045, .085, .018))
WHITE, SLIT = ('render', (.74, .74, .71)), 'dark'
WARD, CREST, DECK, PIER = 11.3, 13., 6.9, 7.4


def face(p, q, u, y, out=0.):
    """A place on the wall from p to q, `u` metres along it, and the way the wall looks: away from the middle of the ward."""
    d = np.array(q, float) - p
    d /= np.hypot(*d)
    n = np.array([d[1], -d[0]])
    n = n if n @ p > 0 else -n
    c = np.array(p) + d * u + n * out
    return (c[0], y, c[1]), tuple(n)


def slits(s, p, q, count, y, size=(.16, 1.1), out=.0, levels=MOST):
    run = math.dist(p, q)
    with s.only(levels):
        for i in range(count):
            at, n = face(p, q, run * (i + .5) / count, y, out)
            s.pane(SLIT, at, n, size, .05)


def cast(s, outline, low, top, cap=SCRUB):
    """A casemate: battered concrete with a rolled edge, and earth on its back."""
    for a, b, y0, y1 in ((0, .25, low, top - .9), (.25, .6, top - .9, top - .3), (.6, 1.3, top - .3, top)):
        s.walls(CAST, offset_loop(outline, -a) if a else outline, y0, y1, b - a, crease=50)
    s.lid(cap, offset_loop(outline, -1.3), top)


def keep(s, centre, turn):
    """Ten metres across and rather less deep. Its north, west and east sides are flat, with boxes on brackets; the side to the
    sea is a full curve, and stands a metre higher."""
    h, back, top = 4.35, 3.2, 21.9
    c, d = unit(turn)
    at = lambda u, v: (centre[0] + u * c - v * d, centre[1] + u * d + v * c)
    round_ = lambda less, n: [(.3 + (3. - less) * math.sin(t), (h - less) * math.cos(t)) for t in np.linspace(0, math.pi, n)]
    line = [at(-back, -h), at(-back, h)] + [at(*p) for p in round_(0., 10)]
    with s.only(MOST):
        enclosure(s, KEEP, line, WARD - .5, top, top - 1.5, .75, RIM, batter=.28)
        inner = [at(*p) for p in round_(.62, 10)]
        s.curtain(KEEP, inner, top - .05, top + 1., .7, coping=RIM)
    with s.only(FAR):
        s.prism(KEEP, line, WARD - .5, top + .1, batter=.25)
        s.prism(KEEP, [at(*p) for p in round_(.4, 6)], top, top + 1.)
    side = lambda way, along, y, out: ((lambda p: (p[0], y, p[1]))(at(*{0: (-back - out, along), 1: (along, h + out), 2: (along, -h - out)}[way])), turn + {0: 180, 1: 90, 2: 270}[way])
    for way, along in ((0, -2.1), (0, 1.25), (1, -.2), (2, -.2)):
        with s.only(MOST):
            # The boxes make the notched line of its head: each stands a little above the parapet.
            p, a = side(way, along, top - .85, -.02)
            s.box(KEEP, p, (1.15, 2.4, 1.55), a)
        with s.only(NEAR):
            q, _ = side(way, along, top + .38, -.02)
            s.box(RIM, q, (1.2, .09, 1.6), a, bottom=False)
        p, a = side(way, along, 0, .22)
        n = unit(a)
        with s.only(NEAR):
            for e in (-.58, .58):
                s.box(RIM, (p[0] - n[1] * e, top - 2.25, p[2] + n[0] * e), (.75, .5, .32), a)
                s.box(RIM, (p[0] - n[1] * e - n[0] * .2, top - 2.7, p[2] + n[0] * e - n[1] * .2), (.4, .45, .32), a)
            s.pane(SLIT, (p[0] + n[0] * .36, top - .7, p[2] + n[1] * .36), n, (.18, .6), .05)
        with s.only('m'):
            s.pane(SLIT, (p[0] - n[0] * .22, top - 2.4, p[2] - n[1] * .22), n, (1., .7), .06)
    with s.only(MOST):
        for way, us in ((0, (-3., -.5, .4, 2.6)), (1, (-2.1, .4)), (2, (-2.1, .4))):
            for u in us:
                p, a = side(way, u, WARD + 4.6, -.1)
                s.pane(SLIT, p, unit(a), (.2, 1.1), .05)
        # Low merlons between the boxes.
        for way, us in ((0, (-3.75, -.42, 3.)), (1, (-2.2,)), (2, (-2.2,))):
            for u in us:
                p, a = side(way, u, top + .13, -.62)
                s.box(KEEP, p, (.68, .28, 1.1), a, bottom=False)
    with s.only(NEAR):
        p, q = side(0, -1.35, WARD + .3, .1)[0], side(0, -1.35, top - 2.2, -.12)[0]
        s.rod('metal_dark', p, q, .09, sides=4)
    x, z = at(.6, .4)
    flagpole(s, (x, top - 1.5, z), 7., (1.6, 1.1, WHITE), (-.4, -1.))


def boat(s, x, z, turn, length, colour, mast=0.):
    c, d = unit(turn)
    at = lambda u, v, y: (x + u * c - v * d, DECK + y, z + u * d + v * c)
    w = length * .19
    P = [at(-length / 2, -w * .8, 0.), at(-length / 2, w * .8, 0.), at(length * .2, w, 0.), at(length / 2, 0, .2), at(length * .2, -w, 0.),
         at(-length / 2, -w * .9, .95), at(-length / 2, w * .9, .95), at(length * .2, w * 1.1, .95), at(length / 2, 0, 1.15), at(length * .2, -w * 1.1, .95)]
    s.mesh(colour, P, [(i, i + 5, (i + 1) % 5 + 5, (i + 1) % 5)[::-1] for i in range(5)] + [(5, 6, 7, 8, 9)], crease=20)
    if mast:
        s.rod('metal_white', at(length * .1, 0, .9), at(length * .1 + mast * .04, mast * .03, mast), .05, .03, 3)


def pier(s, here):
    arm = [(-29.6, -76.6), (-31.4, -78.1), (-71.3, -80.1), (-102.7, -75.4), (-110.1, -74.2), (-111.0, -59.7), (-86.7, -64.5), (-82.5, -69.1), (-35.9, -68.9)]
    s.prism(QUAY, arm, -8, PIER, 'paving', batter=.55)
    # The head stands higher, sloped all round, with white paint on the corner that ships make for.
    head = [(-86.7, -64.9), (-87.4, -77.4), (-102.7, -75.1), (-109.7, -73.9), (-110.5, -60.2)]
    s.prism(QUAY, head, PIER - 1.5, PIER + 1.5, 'paving', batter=.18)
    outer = [(-32., -77.4), (-71.3, -79.3), (-87.6, -76.9)]
    s.curtain(QUAY, outer, PIER - .1, PIER + 1.5, .9, coping=RIM)
    for p, q, a, b in (((-109.7, -73.9), (-110.5, -60.2), 5.5, 13.7), ((-110.5, -60.2), (-86.7, -64.9), 0., 4.6)):
        p, q = np.array(p), np.array(q)
        d = (q - p) / np.hypot(*(q - p))
        n = np.array([d[1], -d[0]])
        n = n if n @ (p - (-98., -68.)) > 0 else -n
        # The wall leans less above the deck than below it: two pieces, one for each.
        for y0, y1 in ((PIER - 2., PIER), (PIER, PIER + 1.5)):
            lean = lambda y: .55 * (PIER - y) / (PIER + 8) if y < PIER else 0.
            P = []
            for u, y in ((a, y0), (a, y1), (b, y1), (b, y0)):
                c = p + d * u + n * (.08 + lean(y))
                P.append((c[0], y, c[1]))
            F = [(0, 1, 2, 3)]
            u, v = np.subtract(P[1], P[0]), np.subtract(P[2], P[0])
            part = s.mesh(WHITE, P, F if np.cross(u, v) @ (n[0], 0, n[1]) > 0 else [f[::-1] for f in F])
            part['thin'] = True
    # A white hut and an open mast with the light on it.
    x, z, y = -107.6, -63.4, PIER + 1.5
    s.box(WHITE, (x, y + 1., z), (1.5, 2., 1.5), 12, bottom=False)
    with s.only(MOST):
        for i in range(4):
            c, d = unit(57 + 90 * i)
            s.rod('metal_white', (x + c * .5, y + 2., z + d * .5), (x + c * .28, y + 4.6, z + d * .28), .05, sides=3)
        s.box('metal_white', (x, y + 3.4, z), (.85, .08, .85), 12)
        s.box('metal_white', (x, y + 4.65, z), (.9, .1, .9), 12)
        s.box('lantern', (x, y + 4.95, z), (.32, .45, .32))
    s.lamp((x, y + 5., z), 220)


def build():
    s = Site("St Aubin's Fort", FORT, near=560)
    here = lambda p: (p[0] - s.x, p[1] - s.z)
    # The map's outline takes in a low casemate at the west corner; the high wall cuts straight across behind it.
    whole = s.outline(FORT, .35)
    o = [p for p in whole if not (p[0] < -5 and p[1] > 12)]
    enclosure(s, STONE, o, min(s.foot(o), 2.), CREST, WARD, 1.25, RIM, 'turf', batter=.45)
    s.clear(whole, 3)
    keep(s, (5.6, -3.2), -12.)

    # The north-west bastion: a sloped foot in front of its wall, and a row of slits under its coping.
    a, b, c, d = (-23., -6.), (-28.3, 1.2), (-22.8, 6.9), (-19., 4.4)
    slits(s, b, c, 8, CREST - 1.05, (.17, 1.15), -.4)
    slits(s, a, b, 5, CREST - 1.05, (.17, 1.15), -.4, NEAR)
    # The south-west bastion carries a low gun house, and there is another by the east wall.
    cast(s, [(20., 4.6), (24.4, 6.2), (26., 9.2), (24.6, 10.4), (20.2, 10.6)], WARD, CREST + 1.2, CAST)
    with s.only(MOST):
        cast(s, turned((-9.5, -16.), (4.6, 3.2), 15.), WARD, CREST + 1., CAST)
        s.box(CAST, (14., CREST - .9, 1.5), (3.6, 1.8, 2.8), -10., bottom=False)

    # Casemates in front of the walls: the long one under the harbour wall with grass on its back, and the one at the east.
    for i, top in ((JAGER, CREST - .5), (CASEMATE, 10.4)):
        p = [here(q) for q in mapped()[i]][:-1]
        s.clear(p, 3)
        cast(s, offset_loop(p, -.2), min(s.land(*q)[0] for q in p) - 1.5, top)
    with s.only(MOST):
        s.box(CAST, (-22., 7.9, -30.8), (3.4, 3., 5.), 8., bottom=False)
        s.pane(SLIT, (-23.72, 7.7, -31.1), unit(188), (2.4, .9), .06)

    s.prism(STONE, [(-13.6, 13.1), (-9.4, 21.6), (.6, 12.3), (0., 9.8), (-14., 5.2), (-16., 7.)], 0., 9.9, SCRUB)

    # Ivy on the harbour wall below the keep.
    p, q = (-19., 4.4), (.7, 12.2)
    with s.only(MOST):
        for u, w, low, high in ((12., 3.6, 9.4, CREST + .25), (6.6, 1.6, 9.2, 11.4)):
            shape = [(-.5, 0), (-.62, .45), (-.42, .8), (-.2, 1.), (.25, .96), (.55, .7), (.4, .3), (.45, 0)]
            P = []
            for a_, k in shape:
                at, n = face(p, q, u + a_ * w, low + (high - low) * k, .22)
                P.append(at)
            u_, v_ = np.subtract(P[2], P[0]), np.subtract(P[4], P[0])
            at, n = face(p, q, u, low + (high - low) * .5, .22)
            P.append(at)
            k = len(P) - 1
            way = 1 if np.cross(u_, v_) @ (n[0], 0, n[1]) > 0 else -1
            s.mesh(IVY, P, [(i, (i + 1) % k, k)[::way] for i in range(k)])

    # The quay on the harbour side, its wall sloped, and grass where the boats lie.
    quay = [(-38.4, 56.4), (-28.4, 41.), (-17., 29.4), (-13., 21.), (-14., -20.), (-10.4, -44.), (-18.8, -58.3), (-29.6, -76.6), (-35.9, -68.9), (-36.3, -49.1), (-43.8, -10.6), (-55., 49.1), (-49.8, 57.)]
    s.prism(QUAY, quay, -6, DECK, ('paving', (.20, .175, .135)), batter=.7)
    with s.only(MOST):
        s.lid(SCRUB, [(-29., 36.), (-24.5, 24.), (-27., 8.), (-31., 0.), (-26., -10.), (-20., -27.), (-24., -44.), (-31., -52.), (-35., -44.), (-39., -10.), (-45.5, 26.), (-42., 38.)], DECK + .06)
    with s.only(NEAR):
        for i in range(9):
            k = (i + .5) / 9
            s.box(QUAY, (-42.7 - 11.2 * k, DECK + .45, -10.6 + 59.7 * k), (.5, .95, .5), 20, bottom=False)
    # The wall from the west corner to the gate, lower than the fort's, and the ragged pier where it ends.
    s.curtain(STONE, [(-9.6, 21.8), (-16.8, 29.), (-28., 40.4), (-37.6, 56.5)], -4., 9.9, 1.1, coping=RIM, batter=.4)
    with s.only(MOST):
        for x, z, h, w in ((-38.2, 57.8, 10.6, 1.4), (-38.8, 58.9, 9.8, .9), (-39.5, 60., 8.6, 1.2), (-50., 60.6, 8.6, 1.6)):
            s.box(STONE, (x, (h - 4.) / 2, z), (w, h + 4., 1.8), 60, bottom=False)

    # The cobbled slip runs down from the gate to the causeway over the sand.
    line, w = [(-45.6, 53.), (-46.4, 62.), (-53.5, 78.), (-65.6, 100.9)], 2.7
    ys = [DECK, 5.6, 2.3, -2.4]
    q = np.array(line)
    way = np.gradient(q, axis=0)
    side = np.c_[way[:, 1], -way[:, 0]] / np.hypot(*way.T)[:, None] * w
    P = [(*(v + e)[:1], y, (v + e)[1]) for e_ in (-1, 1) for v, e, y in zip(q, side * e_, ys)] + [(*(v + e * 1.12)[:1], -6., (v + e * 1.12)[1]) for e_ in (-1, 1) for v, e in zip(q, side * e_)]
    F = []
    for i in range(3):
        for f, up in (((i, i + 1, i + 5, i + 4), (0, 1, 0)), ((i, i + 1, i + 9, i + 8), (*(-side[i])[:1], 0, -side[i][1])), ((i + 4, i + 5, i + 13, i + 12), (side[i][0], 0, side[i][1]))):
            u, v = np.subtract(P[f[1]], P[f[0]]), np.subtract(P[f[2]], P[f[0]])
            F.append((f if np.cross(u, v) @ np.array(up) > 0 else f[::-1], up[1]))
    s.mesh(('paving', (.26, .19, .135)), P, [f for f, up in F if up])
    s.mesh(QUAY, P, [f for f, up in F if not up])

    pier(s, here)
    blue, yellow, white = ('render', (.05, .14, .32)), ('render', (.62, .42, .04)), ('render', (.70, .70, .68))
    for i, (x, z, t, l, c, m) in enumerate(((-31.5, 4., 85, 4.6, white, 7.5), (-33.8, 12., 70, 4.2, blue, 6.5), (-32.5, 20., 100, 4.8, yellow, 0), (-35.6, 27., 80, 4.2, white, 7.), (-30., 28.5, 60, 4., yellow, 0), (-27.5, -14., 80, 5., white, 8.),
                                           (-31.5, -22., 95, 4.4, blue, 0), (-39., 33., 75, 4.4, white, 6.8), (-29.6, -36., 88, 4.6, white, 7.2))):
        with s.only(MOST if m and i % 6 == 0 else NEAR):
            boat(s, x, z, t, l, c, m)

    s.leave_bare(-2, -2, 48)
    for x, z, r in ((2425., -3000., 48), (2458., -2884., 34), (2458., -2935., 34), (2468., -2985., 34)):
        s.leave_bare(*here((x, z)), r)
    s.removes = ['landmark_0']
    s.sources += ['OpenStreetMap ways 179257893, 296679994, 296680244, 296680245, 237442064 and 179257890: outlines, the wall to the gate and the slip', 'States of Jersey historic environment record BR0348: gun tower of 1542, curtain of the 1730s',
                  'Photographs on Wikimedia Commons, looked at only, from the west, the north-west, the quay and the sea: the keep with one round side, its boxes, the slit bastion, casemates, ivy, the white patch and the light on the pier']
    s.estimates += ['All heights: quay 6.9 m, curtain 13 m, keep 21.9 m and 22.9 m above the sea', 'The keep 10.2 m across and where it stands in the ward, from three photographs', 'Which wall the round side joins', 'The boats']
    return [s]
