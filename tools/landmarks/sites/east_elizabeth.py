"""Elizabeth Castle on its islet, and the Hermitage at the end of its breakwater."""
import math

import numpy as np
from shapely import contains_xy
from shapely.geometry import LineString, Point, Polygon

from castle_models import PARADE, UPPER_WARD
from landmarks.kit import MOST, NEAR, Site
from landmarks.sites._east_shared import AWAY, densify, floor, heights, place, plain_wall, range_of, seat, simpler, strip, thrift
from landmarks.sites._rock import joints, outcrop
from shapes import clockwise, offset_loop

SIDE = 'east'
YARD, WARD = 7.2, 20.6                     # floors of the lower ward and of the upper ward on its crag
LOW_KEEP, KEEP, TOWER = 27.2, 32.3, 35.    # crests of the keep's two steps, and the top of the wartime tower on it

# The curtain was built and mended over three hundred years, and no two lengths of it are of one colour.
CURTAIN = [('rubble', (.375, .325, .275)), ('rubble', (.335, .305, .270)), ('rubble', (.41, .345, .28))]
OLD = [('rubble', (.37, .315, .265)), ('rubble', (.325, .29, .255))]
CAP, STACK, POT = ('rubble', (.47, .43, .37)), ('render', (.255, .225, .195)), ('tile', (.46, .33, .22))
BRICK, SLATES = ('ashlar', (.345, .155, .105)), ('slate', (.125, .125, .125))
GRAVEL, STAINED = ('render', (.33, .265, .18)), ('concrete', (.235, .215, .185))
CRAG, RED_CRAG, SEA_ROCK = (.68, .56, .46), (.70, .52, .42), (.56, .52, .46)


def tint(parts, colour):
    for p in parts:
        p['own'] = colour


def finish(s):
    """The shared thrift, and then the colour of this rock, which is redder than the rest of the coast."""
    thrift(s)
    for p in s.parts:
        if 'own' in p:
            p['tint'] = p['own']
        if 'sharp' in p:                                      # broken rock keeps its edges
            p['crease'] = p['sharp']
    return s


def rampart(s, line, inside, y0, y1, thick, tones, coping=CAP, batter=0., cuts=(1.,), closed=True, back=True, patch=2.6):
    """A wall along a line, closed or not: its face, its top and its back. `tones` are the surfaces its lengths are patched with,
    and `inside` the shape it stands round."""
    p = [np.array(q, float) for q in line]
    n = len(p)
    normal = []
    for i in range(n if closed else n - 1):
        a, b = p[i], p[(i + 1) % n]
        t = (b - a) / max(1e-6, np.hypot(*(b - a)))
        normal.append(np.array([t[1], -t[0]]))
    votes = sum((-1 if contains_xy(inside, *((p[i] + p[(i + 1) % n]) / 2 + m * .6)) else 1) for i, m in enumerate(normal))
    if votes < 0:
        p, normal = p[::-1], None
        return rampart(s, p, inside, y0, y1, thick, tones, coping, batter, cuts, closed, back, patch)
    side = []
    for i in range(n):
        u = normal[i - 1] if closed or i else normal[0]
        v = normal[i % len(normal)] if closed or i < n - 1 else normal[-1]
        w = u + v
        w = w / np.hypot(*w) if np.hypot(*w) > .3 else v
        side.append(w / max(.5, float(w @ v)))
    low, high = (f if callable(f) else (lambda x, z, k=f: k) for f in (y0, y1))
    a, b = [low(*q) for q in p], [high(*q) for q in p]
    t = thick / 2
    rows = [(t + batter, 0.)] + [(t + batter * (1 - k), k) for k in cuts] + [(-t, 1.)] + ([(-t, 0.)] if back else [])
    P = [(*(q + w * o)[:1], lo + (hi - lo) * k, (q + w * o)[1]) for o, k in rows for q, w, lo, hi in zip(p, side, a, b)]
    faces, tops, m = {}, [], len(cuts)
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        mid = (p[i] + p[j]) / 2
        tone = int(abs(math.sin(math.floor(mid[0] / (patch * 9)) * 12.99 + math.floor(mid[1] / (patch * 9)) * 78.2) * 437.5)) % len(tones)
        for k in range(len(rows) - 1):
            f = (k * n + i, k * n + n + i, k * n + n + j, k * n + j)
            (tops if k == m else faces.setdefault(tone, [])).append(f)
    # The rows run up the face, over the top and down the back, so one test of the first face settles them all.
    f = faces[next(iter(faces))][0]
    q = np.array([P[v] for v in f])
    e = np.cross(q[1] - q[0], q[2] - q[0])
    flip = e @ np.array([side[0][0], 0, side[0][1]]) < 0
    turn = (lambda fs: [g[::-1] for g in fs]) if flip else (lambda fs: fs)
    for tone, fs in faces.items():
        s.mesh(tones[tone], P, turn(fs))
    s.mesh(coping, P, turn(tops))


def stack(s, x, z, y0, y1, turn, size=(1.15, 1.15)):
    """A square chimney stack with a pale pot or two on it."""
    s.box(STACK, (x, (y0 + y1) / 2, z), (size[0], y1 - y0, size[1]), turn, bottom=False)
    with s.only(MOST):
        s.box(POT, (x, y1 + .3, z), (.42, .6, .75), turn, bottom=False)


def barracks(s, outline, base, eaves, rise, pairs, top, rows, lit, seed, wall='granite_grey', roof=SLATES):
    """A long block under two roofs side by side, so that each end has two gables, with its stacks in pairs, one on each ridge."""
    c, (l, w), turn = seat(outline)
    rect = [place(c, turn, u, v) for u, v in ((-l / 2, -w / 2), (l / 2, -w / 2), (l / 2, w / 2), (-l / 2, w / 2))]
    s.walls(wall, rect, base, eaves)
    for e in (-1, 1):
        s.gable(roof, STACK, place(c, turn, 0, e * w / 4), (l, w / 2), turn, eaves, rise, .02)
        for k in range(pairs):
            u = (-.5 + k / (pairs - 1)) * (l - 1.2)
            stack(s, *place(c, turn, u, e * w / 4), eaves + rise * .35, top, turn)
    r, count = np.random.default_rng(seed), max(2, round(l / 3.4))
    for y, share in zip(rows, lit):
        for e in (-1, 1):
            f = place((0, 0), turn, 0, e)
            for k in range(count):
                q = place(c, turn, (-.5 + (k + .5) / count) * (l - 1.2), e * w / 2)
                on = r.random() < share
                with s.only(MOST):
                    s.window((q[0], y, q[1]), f, (1.0, 1.55), lit=r.uniform(60, 130) if on else 0, surround='white')


def sentry(s, x, z, y):
    """A round sentry box on a corner of the wall, under a white dome."""
    s.revolve(OLD[0], (x, z), [(.85, y + .03), (.85, y + 1.9)], 8, cap=False)
    with s.only(NEAR):
        s.revolve(OLD[0], (x, z), [(.25, y - 1.5), (.85, y)], 8, cap=False)
    s.revolve('white', (x, z), [(1.0, y + 1.85), (.85, y + 2.35), (.45, y + 2.75), (.02, y + 2.95)], 8, cap=False, crease=60)


def castle():
    s = Site('Elizabeth Castle', 'Elizabeth Castle', near=900, middle=3600)
    here = lambda pts: [(x - s.x, z - s.z) for x, z in pts]
    full = s.outline('Elizabeth Castle', .5)
    ward = simpler(here(UPPER_WARD), .7)
    whole, upper = Polygon(full).buffer(0), Polygon(ward).buffer(0)
    s.clear(full, 3)
    mapped = lambda i: s.outline(i, .5)

    # ---- the curtain, from one end of the upper ward round to the other. Its crest steps from length to length.
    def crest(x, z):
        if x < -111:
            return 13.6                                       # the blunt north bastion, the bulkiest thing on that front
        if z < -111:
            return 12.3
        if x > 66 and z > 56:
            return 9.8 + 6.4 * min(1, max(0, (z - 68) / 18))    # it climbs the crag to the ward
        if z > 21 and x > 5:
            return 9.8
        if 69 < x < 82 and -21 < z < -10:
            return 8.6                                        # a low gun platform in front of the harbour wall
        return 12.1 if x > 95 else 11.5
    foot = max(-3., min(s.foot(full), -1.))

    def course(tolerance, step):
        ring = densify(simpler(full, tolerance), step, True)
        near = [Point(q).distance(upper) < 1.6 for q in ring]
        k = next(i for i in range(len(ring)) if near[i] and not near[(i + 1) % len(ring)])
        ring, near = ring[k:] + ring[:k], near[k:] + near[:k]
        last = next(i for i in range(1, len(ring)) if near[i])
        out = []
        for a, b in zip(ring[:last], ring[1:last + 1]):
            out.append(a)
            if .7 < abs(crest(*a) - crest(*b)) and not (a[0] > 66 and a[1] > 56):
                m, d = (np.array(a) + b) / 2, (np.array(b) - a) / math.dist(a, b) * .25
                out += [tuple(m - d), tuple(m + d)]
        return out + [ring[last]]

    # A point of a step belongs to the side it is on, so the crest is asked a little way off it.
    with s.only(NEAR):
        rampart(s, course(.6, 11), whole, foot, crest, 1.5, CURTAIN, batter=.8, cuts=(.5, 1.), closed=False)
    with s.only(AWAY):
        rampart(s, course(1.5, 60), whole, foot, crest, 1.7, CURTAIN[:2], batter=.6, closed=False)
    outer = whole.difference(upper.buffer(.3))
    outer = max(getattr(outer, 'geoms', [outer]), key=lambda g: g.area)
    with s.only(NEAR):
        # The wall walk behind the parapet, a bank of turf.
        inner = outer.buffer(-2.7)
        for part in getattr(inner, 'geoms', [inner]):
            if part.area > 300:
                ring = [tuple(q) for q in part.simplify(.6).exterior.coords[:-1]]
                plain_wall(s, 'turf', densify(ring, 16, True), 6, lambda x, z: min(crest(x, z), 11.6) - 1.3, 2.2, outer=False)
    with s.only(MOST):
        for x, z in ((-96.6, -136.2), (-41.4, -80.2), (-38.8, 26.6), (21.5, -18.4)):
            sentry(s, x, z, crest(x, z))
    # The gabled turret astride the west wall.
    s.walls(OLD[0], [place((-43.6, 8), 79, u, v) for u, v in ((-3., -2.), (3., -2.), (3., 2.), (-3., 2.))], 2, 13.)
    s.gable(SLATES, OLD[0], (-43.6, 8), (6., 4.), 79, 13., 1.6, .15)

    # ---- the outer ward: grass, the pale way across it from the gate, and the works along its walls.
    grass = outer.intersection(Polygon([(-200, -200), (47, -200), (47, 200), (-200, 200)])).buffer(-.7)
    grass = max(getattr(grass, 'geoms', [grass]), key=lambda g: g.area)
    for levels, step in ((NEAR, 26), (AWAY, 200)):
        with s.only(levels):
            floor(s, 'turf', grass.simplify(.6 if step < 99 else 2.5), 6.85, step)
    way = [(-108., -103.5), (-98, -93), (-84, -72), (-70, -45), (-55, -25), (-40, -7), (-22, 7), (0, 8), (24, 14), (47, 12)]
    strip(s, GRAVEL, way, (2.1, 7.0), (-2.1, 7.0))
    # The gate beside the bastion, and the ramp from it down to the causeway.
    a, b = np.array([-110., -105.]), np.array([-97., -123.])
    t = (b - a) / np.hypot(*(b - a))
    n = np.array([t[1], -t[0]])
    n = -n if whole.contains(Point(*(a + t * 5 + n * 3))) else n
    g = a + t * 5.2 + n * 1.25
    with s.only(MOST):
        s.pane('dark', (g[0], 7.0, g[1]), n, (2.6, 3.6))
    down = [tuple(g + n * .2), tuple(g + n * 9), tuple(g + n * 17 - t * 5)]
    strip(s, 'paving', down, (1.6, lambda d: 5.4 - .19 * d), (-1.6, lambda d: 5.4 - .19 * d))
    with s.only(NEAR):
        for e in (1.9, -1.9):
            s.curtain(OLD[0], [(q[0] - t[0] * e, q[1] - t[1] * e) for q in down], lambda x, z: -1.5, lambda x, z: 6.3 - .19 * math.hypot(x - g[0], z - g[1]), .6)
    # The ring on the north bastion, with its flagstaff.
    ring = [(-134 + 5.4 * math.cos(k * math.tau / 12), -108.4 + 4.3 * math.sin(k * math.tau / 12)) for k in range(12)]
    bastion = whole.intersection(Polygon([(-200, -200), (-112, -200), (-112, 0), (-200, 0)])).buffer(-.6)
    floor(s, 'turf', bastion.simplify(.6), 12.5, 40)
    s.walls(OLD[0], ring, 11, 15.6, .3)
    s.lid('paving', ring, 15.6)
    with s.only(MOST):
        s.rod('metal_white', (-131, 14, -108), (-131, 23.5, -108), .11, .06, 4)
    # Wartime casemates of concrete let into the walls.
    for i, top in ((296679217, 11.2), (296684427, 11.2), (211387610, 11.4)):
        p = simpler(mapped(i), .5)
        s.prism('concrete', p, min(s.foot(p), 0), top, batter=.2)

    # ---- the red brick house over the gate, two full storeys above the wall, its stacks close together in the middle.
    c, (l, w), turn = seat(mapped(211387417))
    l, w = l * .93, w * .97
    rect = [place(c, turn, u, v) for u, v in ((-l / 2, -w / 2), (l / 2, -w / 2), (l / 2, w / 2), (-l / 2, w / 2))]
    s.walls(BRICK, rect, 4, 17.)
    s.gable(SLATES, BRICK, c, (l, w), turn, 17., 3.2, .35, 5.2)
    for u, v in ((-1.9, .5), (.3, -.5), (2.4, .5)):
        stack(s, *place(c, turn, u, v), 18.2, 22.2, turn, (1.2, 1.7))
    r = np.random.default_rng(4)
    for y in (12.1, 15.2):
        for (du, dv), long, across in (((0, 1), l, w), ((0, -1), l, w), ((1, 0), w, l), ((-1, 0), w, l)):
            f = place((0, 0), turn, du, dv)
            many = 5 if long == l else 3
            for k in range(many):
                e = (-.5 + (k + .5) / many) * long
                q = place(c, turn, du * across / 2 + (e if dv else 0), dv * across / 2 + (e if du else 0))
                on = r.random() < .3
                with s.only(MOST):
                    s.window((q[0], y, q[1]), f, (1.1, 1.7), lit=r.uniform(60, 120) if on else 0, surround='white')
    c2, (l2, w2), turn2 = seat(mapped(211387425))
    for e in (-1, 1):
        m = place(c2, turn2, e * l2 / 4, 0)
        range_of(s, [place(m, turn2, u, v) for u, v in ((-l2 / 4, -w2 / 2), (l2 / 4, -w2 / 2), (l2 / 4, w2 / 2), (-l2 / 4, w2 / 2))], 4, 11.6, 2.7, 'granite', SLATES, seed=8, rows=(9.4,), lit=(.3,), white=True)
    for i, eaves, rise in ((211387424, 10.6, 2.6), (211387420, 11.8, 1.8), (211387426, 11.6, 1.8), (211387427, 11.0, 3.2)):
        p = mapped(i)
        range_of(s, p, s.land(*seat(p)[0])[0] - 2, eaves, rise, 'granite', SLATES, seed=i % 97, stacks=int(i == 211387427))

    # ---- the lower ward: a parade ground of pale gravel between ranges with rows of tall chimneys.
    lower = outer.intersection(Polygon([(47, -200), (47, 200), (400, 200), (400, -200)])).buffer(-.6)
    lower = max(getattr(lower, 'geoms', [lower]), key=lambda g: g.area)
    for levels, step in ((NEAR, 22), (AWAY, 90)):
        with s.only(levels):
            floor(s, 'turf', lower.simplify(.6 if step < 50 else 2), YARD, step)
            floor(s, GRAVEL, simpler(here(PARADE), .6 if step < 50 else 1.6), YARD + .15, step)
    b = YARD - 1.4
    barracks(s, mapped(179261396), b, 13.8, 4.4, 4, 22.0, (9.3, 12.0), (.4, .25), 1)
    barracks(s, mapped(211387421), b, 13.4, 3.4, 3, 20.3, (9.2, 11.8), (.45, .3), 2)
    range_of(s, mapped(211387419), b, 12.4, 3.0, 'granite', SLATES, rows=(9.3,), lit=(.4,), seed=3, white=True)
    range_of(s, mapped(211387428), b, 12.0, 2.8, 'granite', SLATES, rows=(9.2,), lit=(.2,), seed=4)
    range_of(s, mapped(211387423), b, 11.4, 2.2, 'granite', SLATES, seed=5)
    range_of(s, mapped(211387418), b, 12.6, 3.7, 'granite', SLATES, stacks=1, rows=(9.3,), lit=(.3,), seed=6, white=True)
    range_of(s, mapped(193299238), b, 13.0, 2.6, 'granite', SLATES, stacks=2, rows=(9.3,), lit=(.4,), seed=7, white=True)

    # ---- the crag. The top of the rock at the wall's foot, read all the way round; it stands almost to the keep's crest beside the tower.
    ROUND = np.array([(99, 72, 21.5), (92, 80, 24.5), (87, 89, 26), (87, 97, 27), (90, 105, 22.5), (96, 112, 17.5), (102, 120, 19), (103, 133, 18.5), (113, 139, 18), (126, 137, 17),
                      (134, 128, 11), (136, 112, 9), (143, 102, 8), (131, 88, 6.5), (124, 74, 6.5), (110, 72, 10)], float)
    # Knuckles of bare rock: where, how high, how far their crowns reach along x and z, and how steep they fall.
    LUMPS = ((82.8, 99., 26.4, 3., 5.2, 2.3), (73., 95., 14.5, 4., 5., 1.7), (77., 113., 12., 4., 5., 1.7), (92., 128., 15.5, 3., 4., 2.), (108., 144., 16., 6., 4., 2.2), (121., 142., 14., 6., 4., 2.), (68., 82., 8.5, 3., 4., 1.5))

    def crag(x, z):
        # Granite parts along its joints, so the face goes in blocks and not in a smooth slope.
        x, z = x + .55 * (round((x + .3 * z) / 5.2) * 5.2 - .3 * z - x), z + .55 * (round((z - .3 * x) / 4.6) * 4.6 + .3 * x - z)
        p = Point(x, z)
        d = p.distance(upper)
        if d == 0:
            return 19.5, .2
        w = 1 / ((ROUND[:, 0] - x) ** 2 + (ROUND[:, 1] - z) ** 2 + 4) ** 1.5
        h = float((w * ROUND[:, 2]).sum() / w.sum())
        if outer.contains(p):                                 # rock and grass run down from the keep's foot to the back of the parade
            return h - 1.15 * min(d, 7) - 2.6 * max(0, d - 7), .8
        # A steep face, a broken shelf, and a second face into the sea.
        h -= (1.5 if z < 114 else .75) * min(d, 5.5) + .45 * min(max(d - 5.5, 0), 6) + 1.6 * max(0, d - 11.5)
        for a, b_, top, rx, rz, fall in LUMPS:
            off = math.hypot((x - a) / rx, (z - b_) / rz)
            h = max(h, top - .8 * off - fall * (rx + rz) / 2 * max(0, off - 1))
        ground = s.land(x, z)[1]
        if ground > 1.6:                                      # the whole of the south face is this rock, and not the drawn ground's beside it
            h = max(h, ground + 2.6 - 2.8 * max(0, d - 20) / 8)
        return h, min(1., .3 + d / 6)
    x0, z0, x1, z1 = upper.buffer(32).bounds
    # Grass holds on the north flank under the keep and on the ledges, and nowhere on the seaward end.
    green = lambda x, z, up, y: y > 8 and up > (.50 if z < 95 and x < 112 else .66 if z < 118 else .8)
    k = len(s.parts)
    heights(s, crag, (x0, z0, x1, z1), 2.5, 1.3, 3, green, levels=NEAR)
    heights(s, crag, (x0, z0, x1, z1), 6., .8, 3, green, levels=AWAY)
    for p in s.parts[k:]:
        if p['crease'] == 28:                                 # the seaward end is redder than the rest
            red = p['P'][p['T']].mean(1)[:, 2] > 116
            if red.any() and not red.all():
                q = dict(p, T=p['T'][red], own=RED_CRAG)
                p['T'], p['own'] = p['T'][~red], CRAG
                s.parts.append(q)
            else:
                p['own'] = CRAG

    # ---- the upper ward: a tall plain wall to the south and the sea, lower at its outer corner, on the harbour side with a terrace at its foot.
    top = lambda x, z: 18.4 if x > 134.5 and z < 109 else 23. if z > 124 else 22.4
    low = lambda x, z: max(1.5, s.land(x, z)[0] - 2)
    with s.only(NEAR):
        rampart(s, densify(simpler(ward, .7), 9, True), upper, low, top, 1.3, OLD, batter=.5, cuts=(.4, .75, 1.))
    with s.only(AWAY):
        rampart(s, densify(simpler(ward, 1.4), 13, True), upper, low, top, 1.5, OLD, batter=.4)
    nub = Polygon([(134.4, 90), (150, 90), (150, 108.4), (134.4, 108.4)])
    floor(s, 'turf', Polygon(simpler(ward, 1.)).buffer(-.9, join_style=2).difference(nub), WARD, 40)
    floor(s, 'turf', Polygon(simpler(ward, 1.)).buffer(-.5, join_style=2).intersection(nub), 17.5, 40)
    s.box(OLD[0], (134.4, 19.6, 103.5), (1.1, 5.4, 15.5), 0, bottom=False)
    terrace = Polygon([(118, 68.5), (128.6, 73), (136.8, 97), (133, 98), (126.2, 76.5), (119.5, 72)])
    s.walls(OLD[1], simpler([tuple(q) for q in terrace.exterior.coords], .1), 4.5, 16.4, .3)
    s.lid('turf', simpler([tuple(q) for q in terrace.buffer(-.25).exterior.coords], .1), 16.35)

    # ---- the keep: a long heap of rough wall that goes up in steps from the harbour end to the round tower.
    first = [(88.2, 96), (87.6, 88), (90, 83.5), (98.4, 72.4), (104.6, 75.6), (106, 79.5), (103.2, 82), (103.4, 101.6), (97, 102.4), (91, 101)]
    second = [(90.4, 79.4), (87.2, 85), (86.5, 90.5), (86.5, 95.5), (87.7, 99.8), (90.6, 102.8), (95.4, 103.6), (99.4, 101.6), (101.7, 97), (101.9, 90), (100.2, 82.5), (96., 78.8)]
    for ring, crest_, y, off in ((first, LOW_KEEP, 14., 1.2), (second, KEEP, 17., .9)):
        for levels, cuts, step in ((NEAR, (.45, .8, 1.), 6), (AWAY, (1.,), 60)):
            with s.only(levels):
                rampart(s, densify(ring, step, True), Polygon(ring), y, crest_, 1.0, OLD, batter=off, cuts=cuts, patch=.9)
        s.lid('paving', [tuple(q) for q in Polygon(ring).buffer(-.45, join_style=2).exterior.coords[:-1]], crest_ - (1.1 if ring is second else .9))
    # A round turret bulges from its north face under the tower, and a smaller one stands at the corner of the lower step.
    s.revolve(OLD[1], (90.4, 93.4), [(5.2, 18.), (4.6, KEEP + .5), (3.8, KEEP + .5), (3.8, KEEP - 1.1)], 14, cap=False)
    s.revolve(OLD[0], (91.2, 82.6), [(2.9, 18.), (2.5, KEEP - 1.3), (.02, KEEP - 1.3)], 9, cap=False)
    # Broken tops: a stub of wall on each step, and the stair that climbs from the one to the other.
    with s.only(MOST):
        s.box(OLD[1], (91.2, KEEP + .1, 82.5), (1.2, 1.5, 2.6), 35, bottom=False)
        s.box(OLD[0], (100.6, KEEP + .1, 86.), (1.1, 1.3, 3.4), 3, bottom=False)
        s.box(OLD[0], (98.6, LOW_KEEP + .3, 74.), (3.4, 1.5, 1.1), 30, bottom=False)
        s.mesh(OLD[1], [(102.4, LOW_KEEP - 1, 80), (103.6, LOW_KEEP - 1, 80), (103.6, LOW_KEEP - 1, 92), (102.4, LOW_KEEP - 1, 92), (103.6, KEEP - .4, 92), (102.4, KEEP - .4, 92)],
               [(0, 5, 4, 1), (1, 4, 2), (2, 4, 5, 3), (3, 5, 0)])
    # The round tower of the war on the highest of it: a drum, the long slit under its lid, and the lid.
    kx, kz = 95.4, 94.2
    s.revolve(STAINED, (kx, kz), [(3.5, KEEP - 2), (3.5, KEEP + .75)], 18, cap=False)
    s.revolve('dark', (kx, kz), [(3.1, KEEP + .7), (3.1, KEEP + 1.15)], 18, cap=False)
    s.revolve(STAINED, (kx, kz), [(3.1, KEEP + 1.1), (3.72, KEEP + 1.1), (3.72, TOWER)], 18, cap=True)
    s.rod('metal_white', (kx + 1.5, TOWER - .2, kz), (kx + 1.5, 43., kz), .13, .07, 5)

    # The Governor's house, long and tall under red tiles with a stack on each gable, and a lower house against its west end.
    c, (l, w), turn = seat(mapped(211387422))
    rect = [place(c, turn, u, v) for u, v in ((-l / 2, -w / 2), (l / 2, -w / 2), (l / 2, w / 2), (-l / 2, w / 2))]
    s.walls(('rubble', (.40, .285, .225)), rect, WARD - 2, 26.2)
    s.gable(('tile', (.235, .085, .055)), OLD[0], c, (l, w), turn, 26.2, 3.9, .15)
    for e in (-1, 1):
        stack(s, *place(c, turn, e * (l / 2 - .6), 0), 27.4, 31.5, turn, (1.1, 1.9))
    r = np.random.default_rng(9)
    for e in (-1, 1):
        f = place((0, 0), turn, 0, e)
        for k in range(7):
            q = place(c, turn, (-.43 + k * .143) * l, e * w / 2)
            on = r.random() < .35
            with s.only(MOST if on else NEAR):
                s.window((q[0], 25., q[1]), f, (.9, 1.), lit=r.uniform(60, 120) if on else 0, surround='white')
    # Its north wall is the ward's own, standing on the rock, with two small windows high up.
    c, turn = (99.5, 110.5), 74
    range_of(s, [place(c, turn, u, v) for u, v in ((-5.6, -3.4), (5.6, -3.4), (5.6, 3.4), (-5.6, 3.4))], 12., 25., 2.6, OLD[0], SLATES, seed=3)
    x, z = place(c, turn, -5., 0)
    stack(s, x, z, 26.4, 29.2, turn, (1.1, 1.7))
    f = place((0, 0), turn, 0, 1)
    with s.only(NEAR):
        for u in (-1.6, 2.):
            q = place(c, turn, u, 3.4)
            s.pane('dark', (q[0], 23.4, q[1]), f, (.6, .8))
        # Embrasures along the curtain, and loops round the keep.
        line = LineString(course(.6, 11))
        for d in np.arange(6, line.length, 9.5):
            a, c = np.array(line.interpolate(d - .5).coords[0]), np.array(line.interpolate(d + .5).coords[0])
            t = (c - a) / np.hypot(*(c - a))
            m, n = (a + c) / 2, np.array([t[1], -t[0]])
            n = -n if whole.contains(Point(*(m + n * 2))) else n
            if crest(*m) > 11 and abs(crest(*a) - crest(*c)) < .1:
                s.pane('dark', (m[0] + n[0] * .90, crest(*m) - 1.4, m[1] + n[1] * .90), n, (.9, .8))
        # Merlons over the beach on the west side.
        s.merlons(OLD[0], [(-9, 10.4), (40, 23.4)], crest(0, 18) - .1, 1.1, 1.0, 2.4, 1.1)

    # ---- light: washed up the crag and the walls from the ground, as it is of an evening.
    for x, z, y, tx, tz, ty, power, spread in (
            (178., 44., 5., 124., 96., 20., 7000, 46), (174., 158., 4., 118., 118., 23., 5000, 32), (40., 128., 4., 92., 97., 31., 9000, 24), (44., 72., 9., 92., 90., 31., 6500, 24),
            (106., 26., 9.6, 82., 20., 11., 1500, 70), (107., 24., 9.6, 121., 14., 11., 1200, 70),
            (35., -41., 3., 35., -10., 8., 2600, 70), (92., -47., 3., 92., -18., 8., 2600, 70), (-13., -77., 3., -28., -56., 9., 3000, 70), (150., 60., 6., 131., 60., 9., 1800, 70),
            (-60., -112., 3.5, -70., -101., 9., 2200, 74), (-122., -136., 2.5, -125., -114., 9., 2800, 74), (-168., -100., 2.5, -146., -104., 9., 2200, 74), (-122., -76., 3., -110., -98., 9., 2800, 74), (-78., 4., 3., -47., 2., 9., 2600, 74), (12., 40., 3., 12., 16., 7., 2000, 74)):
        s.flood((x, max(y, s.land(x, z)[1] + 1.2), z), (tx, ty, tz), power, spread)
    s.bare = []
    for x, z, r in ((98, 58, 95), (-7, -17, 62), (-107, -107, 45), (-57, -62, 35), (112, 118, 55)):
        s.leave_bare(x, z, r)
    s.removes = ['landmark_1']
    s.sources += ['OpenStreetMap: castle outline, upper ward 211449437, parade 211390159 and the buildings named in the module', 'Jersey historic environment record HE1426 for its parts', 'Photographs on Wikimedia Commons, looked at only: the skyline is measured from them']
    s.estimates += ['The top of the tower, 35 m above the sea; the other heights are read against it and the mapped widths', 'Which windows are lit, and the floodlights']
    return s


def hermitage():
    """The rock the saint is said to have lived on, steep as a tooth, with his small chapel on its shoulder, and the breakwater."""
    s = Site("The Hermitage", (3805., -5043.), near=700, middle=2400)
    here = lambda *q: [(x - s.x, z - s.z) for x, z in q]
    outline = s.outline(179261394, .1)
    c, (l, w), turn = seat(outline)
    if abs(turn) > 90:
        turn -= math.copysign(180, turn)
    tooth = Polygon([(-8, -2.6), (-10, -6), (-9, -13), (-5, -20), (3, -22), (10, -19), (13, -12), (12, -4), (7.5, .4), (4., -1.8)])

    def rock(x, z):
        """A leaning stack, steepest to the open sea, cleft by upright joints and stepped in ledges, lowest where the chapel stands on
        its shoulder; and the green bank along its foot on the castle's side."""
        h, loose = np.empty(x.shape), np.empty(x.shape)
        whole, stacks = joints(x, z, 4.6, 31, 74., 1.5), joints(x, z, 7., 35, 20., 1.1)
        for i, (a, b) in enumerate(zip(x.ravel(), z.ravel())):
            p = Point(a, b)
            d, e = p.distance(tooth), tooth.exterior.distance(p)
            e = e - 2 * d + 2.6 * (whole[0].flat[i] - .5)          # whole blocks stand out of the face, or have gone from it
            # Split from top to foot into three or four stacks, each with its own height, all of them below the gable.
            crown = 16.4 - .06 * max(0, -b - 11) ** 2 - .07 * max(0, a - 3) ** 1.7 - .06 * max(0, -3 - a) ** 1.8 - 4.6 * stacks[0].flat[i] - 2.6 * max(0, max(abs(stacks[2].flat[i]), abs(stacks[3].flat[i])) - .3) / .3
            face = 11.6 + 3.6 * e if e > .6 else 13.8 - .35 * (.6 - e) if e > -.4 else 13.45 + 3.3 * (e + .4)
            face = face if face > 7.8 or b > -4 else 7.8 - .75 * (-2.1 - e if e < -2.1 else 0)
            bank = 8.2 - .9 * max(0, Polygon([(-23, 3), (-9, 1), (-8, -18), (-20, -19)]).distance(p)) if a < 0 else -9
            top = min(crown, face)
            h.flat[i], loose.flat[i] = max(top, bank), 1. if top > bank else .12
        return h, loose
    x0, z0, x1, z1 = tooth.buffer(13).bounds
    box = (x0 - 12, z0, x1, z1 + 2)
    green = lambda x, z, y, up: (up > .8) & (x < -7.5) & (y < 9.6)
    k = len(s.parts)
    for levels, step in ((NEAR, 1.55), (AWAY, 2.2)):
        outcrop(s, box, rock, step, 11, 1.05, 'rock', green, levels=levels, sizes=((4.6, 2.2), (2.2, .8)), turn=74., long=1.5)
    for p in s.parts[k:]:
        if p['kind'] == 2:
            p['own'], p['sharp'] = SEA_ROCK, 20
    # The chapel, on masonry built up the flank of the rock.
    rect = [place(c, turn, u, v) for u, v in ((-l / 2, -w / 2), (l / 2, -w / 2), (l / 2, w / 2), (-l / 2, w / 2))]
    s.walls(OLD[1], [place(c, turn, u, v) for u, v in ((-l / 2 - 1.6, -w / 2), (l / 2 + .8, -w / 2), (l / 2 + .8, w / 2 + 1.0), (-l / 2 - 1.6, w / 2 + 1.0))], 3., 12.8, 1.2)
    s.walls(OLD[0], rect, 12., 17.)
    s.gable(('rubble', (.40, .33, .22)), OLD[0], c, (l, w), turn, 17., 2.9, .1)
    f = place((0, 0), turn, -1, 0)
    with s.only(MOST):
        s.pane('dark', (c[0] + f[0] * l / 2, 14.6, c[1] + f[1] * l / 2), f, (.85, 1.9))
    with s.only(MOST):
        # The stair up the bank and round the flank to its door.
        stair = [(-19., 6.8), (-13., 3.4), (-8.6, .9), (-5., -.5)]
        flight = LineString(stair)
        climb = lambda k: (lambda x, z: 5.9 + k + 7.4 * flight.project(Point(x, z)) / flight.length)
        s.curtain('coping', stair, 3., climb(0), 1.5)
        with s.only(NEAR):
            for e in (-.85, .85):
                s.curtain(OLD[0], [(x + .4 * e, z + e) for x, z in stair], 3., climb(.55), .28)

    # ---- the way out to the rock and the arm beyond it: a broad concrete deck between battered faces, with rails and no parapet.
    DECK, HALF, WAY = 5.8, 4.3, 5.2
    inner, outer = here((3629., -5012.), (3650., -5003.5), (3677., -5001.), (3771., -5028.), (3800., -5035.5), (3829., -5043.)), here((3829., -5043.), (4095.5, -5117.))
    stone, deck = ('ashlar', (.30, .275, .245)), ('concrete', (.40, .385, .355))
    for levels, step in ((NEAR, 14), (AWAY, 90)):
        with s.only(levels):
            for q, h in ((densify(inner, step), HALF), (densify(outer, step), WAY)):
                strip(s, stone, q, (h + 1.1, -5.5), (h, DECK))
                strip(s, deck, q, (h, DECK), (-h, DECK))
                strip(s, stone, q, (-h, DECK), (-h - 1.1, -5.5))
    a, b = (np.array(q) for q in outer)
    t = (b - a) / np.hypot(*(b - a))
    n = np.array([-t[1], t[0]])
    end = lambda u, y: (*(b + n * u)[:1], y, (b + n * u)[1])
    s.mesh(stone, [end(WAY + 1.1, -5.5), end(-WAY - 1.1, -5.5), end(-WAY, DECK), end(WAY, DECK)], [(0, 1, 2, 3)])
    # Where it leaves the castle, its end is closed.
    a0, a1 = (np.array(q) for q in inner[:2])
    d = (a1 - a0) / np.hypot(*(a1 - a0))
    m = np.array([-d[1], d[0]])
    first = lambda u, y: (*(a0 + m * u)[:1], y, (a0 + m * u)[1])
    s.mesh(stone, [first(HALF + 1.1, -5.5), first(-HALF - 1.1, -5.5), first(-HALF, DECK), first(HALF, DECK)], [(3, 2, 1, 0)])
    # Its outer end is painted in upright stripes of black and white, round on to both sides.
    low, slope = 2.4, 1.1 / (DECK + 5.5)
    lean = lambda y: WAY + (DECK - y) * slope + .06
    for k in range(9):
        u0, u1 = (-1 + 2 * k / 9) * WAY, (-1 + 2 * (k + 1) / 9) * WAY
        o = t * .08
        s.mesh('black' if k % 2 else 'white', [(end(u, y)[0] + o[0], y, end(u, y)[2] + o[1]) for u, y in ((u1, low), (u0, low), (u0, DECK), (u1, DECK))], [(0, 1, 2, 3)])
    for e in (-1, 1):
        for k in range(8):
            p = [b - t * v + n * e * lean(y) for v, y in ((k * 1.7, low), (k * 1.7 + 1.7, low), (k * 1.7 + 1.7, DECK), (k * 1.7, DECK))]
            q = [(p[i][0], y, p[i][1]) for i, y in enumerate((low, low, DECK, DECK))]
            s.mesh('black' if k % 2 else 'white', q, [(0, 1, 2, 3) if e > 0 else (3, 2, 1, 0)])
    with s.only(NEAR):
        for path, side, colour in ((outer, -(WAY - .3), 'metal_white'), (outer, WAY - .3, 'metal_white'), (inner[1:4], -(HALF - .3), ('metal', (.03, .12, .07)))):
            for p, q in zip(path, path[1:]):
                p, q = np.array(p), np.array(q)
                d = (q - p) / np.hypot(*(q - p))
                m = np.array([-d[1], d[0]]) * side
                for y in (.6, 1.1):
                    s.rod(colour, (p[0] + m[0], DECK + y, p[1] + m[1]), (q[0] + m[0], DECK + y, q[1] + m[1]), .05, sides=3)
                for v in np.arange(2, np.hypot(*(q - p)), 7.5):
                    g = p + d * v + m
                    s.rod(colour, (g[0], DECK, g[1]), (g[0], DECK + 1.15, g[1]), .06, sides=3)
    # The mine control post: a cube of concrete with its corners rounded off, on the deck beside the rock.
    x, z = here((3834., -5045.6))[0]
    x, z, turn = x + 1.5, z + .6, math.degrees(math.atan2(t[1], t[0]))
    r_ = lambda h, k: [place((x, z), turn, u, v) for u, v in ((-h, -h + k), (-h + k, -h), (h - k, -h), (h, -h + k), (h, h - k), (h - k, h), (-h + k, h), (-h, h - k))]
    s.walls(STAINED, r_(2.45, .5), DECK - .3, DECK + 4.4, crease=60)
    s.walls(STAINED, r_(2.45, .5), DECK + 4.4, DECK + 5., .5, crease=60)
    s.lid(STAINED, offset_loop(clockwise(r_(2.45, .5)), -.5), DECK + 5.)
    with s.only(MOST):
        f = place((0, 0), turn, -1, 0)
        s.pane('dark', (x + f[0] * 2.45, DECK + 1.7, z + f[1] * 2.45), f, (.9, 1.5))
    s.clear(outline, 3)
    s.clear(here((3745., -5085.), (3850., -5085.), (3850., -4970.), (3745., -4970.)))
    for x, z, r in ((0, 0, 48), (-55, 12, 34), (-100, 34, 34)):
        s.leave_bare(x, z, r)
    s.flood((-19., 9.4, 7.), (0., 13., -5.), 900, 60)
    s.flood((22., 7.4, 5.), (6., 12., -8.), 700, 60)
    s.sources += ['OpenStreetMap 179261394, the post 193299237, and the coastline 2957292 for both faces of the breakwater', 'Photographs on Wikimedia Commons, looked at only']
    s.estimates += ['The height of the rock, 16 m, and of the chapel, and the height of the breakwater, from photographs']
    return s


def build():
    return [finish(castle()), finish(hermitage())]
