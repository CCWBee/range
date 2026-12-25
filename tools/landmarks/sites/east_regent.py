"""Fort Regent on its hill over the town: granite ramparts, and the white roof of the leisure centre inside them."""
import math

import numpy as np
from shapely.geometry import LineString, Point, Polygon

from landmarks.kit import FAR, MOST, NEAR, Site
from landmarks.sites._east_shared import AWAY, densify, floor, heights, plain_wall, simpler, thrift

SIDE = 'east'
DECK, CREST = 51.9, 53.6                                    # the level inside the walls, and the top of them
WAY = np.array([.8137, .5813])                              # along the roof, towards its south-west end
MIDDLE_OF = (3204.2, -6311.6)
DOME, HALF = 28., 107.


def side(u, corners):
    a, b = zip(*corners)
    return float(np.interp(u, a, b))


# Half widths of the roof on either hand of its long axis, read off the mapped outline, its corners eased.
RIGHT = [(-107, 2.2), (-70, 9.6), (-40, 15.6), (-10, 21.2), (10, 24.6), (32, 26.6), (55, 22.6), (80, 13.6), (107, 2.2)]
LEFT = [(-107, 2.2), (-70, 12.4), (-40, 20.6), (-10, 27.0), (10, 29.6), (40, 29.4), (62, 26.2), (84, 20.0), (107, 4.0)]


def eaves(u):
    """The wave of the edge above the deck: hung between points like cloth, and drawn up to a peak at each end."""
    a = abs(u)
    if a > 66:
        return 3.4 + 10.4 * ((a - 66) / (HALF - 66)) ** 1.55
    t = (u + 66) / 22 % 1
    return 3.4 + 2.5 * (1 - 4 * t * (1 - t)) ** 1.3


def ridge(u):
    a = abs(u)
    return 8.0 + 6.0 * max(0, (a - 50) / (HALF - 50)) ** 1.8


def build():
    s = Site('Fort Regent', 'Fort Regent', near=1000, middle=4200)
    full = s.outline('Fort Regent', .5)
    ox, oz = MIDDLE_OF[0] - s.x, MIDDLE_OF[1] - s.z

    def at(u, v, y):
        return ox + WAY[0] * u - WAY[1] * v, DECK + y, oz + WAY[1] * u + WAY[0] * v
    s.clear(full, 4)

    # ---- the hill as a fort has it: walls on a scarped face of rock. The drawn hill is smooth and falls away under the
    # north-east end, so a bank of rock carries the walls there.
    whole = Polygon(full)
    main = whole.difference(Polygon([(-150, -60), (-150, -160), (-83, -160), (-83, -84), (-121, -78), (-116, -60)]))
    main = max(getattr(main, 'geoms', [main]), key=lambda g: g.area).buffer(0)
    tail = whole.difference(main.buffer(.05))
    tail = max(getattr(tail, 'geoms', [tail]), key=lambda g: g.area)
    ring = simpler([tuple(q) for q in main.exterior.coords[:-1]], .5)
    low = lambda x, z: max(s.land(x, z)[0] - 2, 40.)
    for levels, step in ((NEAR, 6.5), (AWAY, 13.)):
        def bank(x, z):
            d = main.distance(Point(x, z))
            return (42.6 if d else 43.) - 1.05 * d - .016 * d * d, min(.9, .2 + d / 14) if d else 0
        x0, z0, x1, z1 = main.buffer(19).bounds
        heights(s, bank, (x0, z0, x1, z1), step, .9, 5, lambda x, z, up, y: True, levels=levels, surface='rock')
    with s.only(NEAR):
        # Embrasures.
        line = LineString(ring + ring[:1])
        for d in np.arange(5, line.length, 10.5):
            a, c = np.array(line.interpolate(d - .5).coords[0]), np.array(line.interpolate(d + .5).coords[0])
            t = (c - a) / np.hypot(*(c - a))
            m, n = (a + c) / 2, np.array([t[1], -t[0]])
            n = -n if main.contains(Point(*(m + n))) else n
            s.pane('dark', (m[0] + n[0] * .92, CREST - .75, m[1] + n[1] * .92), n, (1.3, .9))
    with s.only(NEAR):
        plain_wall(s, 'granite_pink', densify(simpler(ring, .7), 16, True), low, CREST, 1.8, 'coping', 1., (.5, 1.))
    with s.only(AWAY):
        plain_wall(s, 'granite_pink', simpler(ring, 1.7), low, CREST, 2., 'coping')
    with s.only(NEAR):
        floor(s, 'turf', Polygon(simpler(ring, .7)).buffer(-1.1, join_style=2), DECK, 14)
    with s.only(AWAY):
        floor(s, 'turf', Polygon(simpler(ring, 1.7)).buffer(-1.2, join_style=2), DECK, 70)
    # The lower work that runs out to the north-east, on the slope.
    p = simpler([tuple(q) for q in tail.exterior.coords[:-1]], 1.)
    with s.only(MOST):
        s.curtain('granite_pink', densify(p, 14, True), lambda x, z: s.land(x, z)[0] - 1.5, lambda x, z: s.land(x, z)[1] + 5.5, 1.6, closed=True, coping='coping', batter=.6)

    # ---- the paved ground round the hall.
    hall = [(at(u, side(u, RIGHT) + 6, 0)[0], at(u, side(u, RIGHT) + 6, 0)[2]) for u in np.linspace(-100, 100, 9)] + [(at(u, -side(u, LEFT) - 6, 0)[0], at(u, -side(u, LEFT) - 6, 0)[2]) for u in np.linspace(100, -100, 9)]
    hall = Polygon(hall).union(main.buffer(-13).buffer(3)).intersection(main.buffer(-1.5))
    hall = max(getattr(hall, 'geoms', [hall]), key=lambda g: g.area)
    for levels, step in ((NEAR, 25), (AWAY, 90)):
        with s.only(levels):
            floor(s, 'paving', hall, DECK + .1, step)

    # ---- the roof.
    white, soffit = ('metal', (.74, .75, .74)), ('metal', (.30, .30, .29))
    for levels, count, across in ((NEAR, 66, 8), (AWAY, 32, 4)):
        U = np.linspace(-HALF, HALF, count + 1)
        with s.only(levels):
            P = []
            for u in U:
                for k in range(across + 1):
                    f = -1 + 2 * k / across
                    v = f * side(u, RIGHT if f > 0 else LEFT)
                    P.append(at(u, v, eaves(u) + (ridge(u) - eaves(u)) * (1 - abs(f) ** 2.2)))
            w = across + 1
            s.mesh(white, P, [(i * w + k, i * w + k + 1, i * w + w + k + 1, i * w + w + k) for i in range(count) for k in range(across)], crease=60)
            for e, width in ((1, RIGHT), (-1, LEFT)):
                # A deep white edge, then the glass drawn in under it.
                edge = [(u, e * side(u, width), eaves(u)) for u in U]
                rows = [[at(u, v + e * .15, y + .1) for u, v, y in edge], [at(u, v + e * .15, y - 1.3) for u, v, y in edge]]
                back = [[at(u, v + e * .15, y - 1.3) for u, v, y in edge], [at(u, v - e * 2.2, y - 1.0) for u, v, y in edge]]
                glass = [[at(u, v - e * 2.2, y - 1.0) for u, v, y in edge], [at(u, v - e * 2.2, -.4) for u, v, y in edge]]
                n = len(U)
                quads = [(i, n + i, n + i + 1, i + 1) if e > 0 else (i, i + 1, n + i + 1, n + i) for i in range(n - 1)]
                s.mesh(white, rows[0] + rows[1], quads, crease=60)
                if levels == NEAR:
                    s.mesh(soffit, back[0] + back[1], quads, crease=60)
                # Bays of glass, lit and dark by turns, between white posts.
                for on in (0, 1):
                    pick = [q for i, q in enumerate(quads) if ((i * 7 + (3 if e > 0 else 0)) // 5 % 3 == 0) == bool(on)]
                    s.mesh(('room', (1., .74, .46)) if on else 'glass', glass[0] + glass[1], pick, crease=60, glow=.55 if on else 0)
                if levels == NEAR:
                    for u in U[2:-2:3]:
                        v, y = e * side(u, width) - e * 2.05, eaves(u) - 1.
                        s.rod(white, at(u, v, -.3), at(u, v, y), .16, sides=4)
            # Each end closes under its peak with a wall of glass.
            for u in (-HALF, HALF):
                q = [at(u, side(u, RIGHT), eaves(u) - 1), at(u, -side(u, LEFT), eaves(u) - 1), at(u, -side(u, LEFT), -.4), at(u, side(u, RIGHT), -.4)]
                s.mesh('glass', q, [(3, 2, 1, 0) if u > 0 else (0, 1, 2, 3)])
                q = [at(u, side(u, RIGHT), eaves(u) + .1), at(u, -side(u, LEFT), eaves(u) + .1), at(u, -side(u, LEFT), eaves(u) - 1.4), at(u, side(u, RIGHT), eaves(u) - 1.4)]
                s.mesh(white, q, [(3, 2, 1, 0) if u > 0 else (0, 1, 2, 3)])

    # ---- the dome over the hall: a ring of light under a wide shallow shell.
    c = at(DOME, -1.2, 0)
    c = (c[0], c[2])
    for levels, sides, rings in ((NEAR, 38, 6), (AWAY, 17, 4)):
        with s.only(levels):
            s.revolve(('metal', (.45, .45, .44)), c, [(24.4, DECK + 4.6), (24.4, DECK + 6.6)], sides, cap=False)
            s.revolve(('room', (1., .80, .55)), c, [(23.8, DECK + 6.6), (23.8, DECK + 8.7)], sides, cap=False)
            s.parts[-1]['glow'] = .5
            s.revolve(white, c, [(23.8, DECK + 8.7), (26.4, DECK + 8.5), (26.4, DECK + 9.3)], sides, cap=False, crease=30)
            radius, rise = 26.4, 8.0
            R = (radius ** 2 + rise ** 2) / (2 * rise)
            shell = [(max(.02, radius * math.cos(k * math.pi / 2 / rings)), 0) for k in range(rings + 1)]
            s.revolve(white, c, [(r, DECK + 9.3 + math.sqrt(R * R - r * r) - (R - rise)) for r, _ in shell], sides, cap=False, crease=60)
    with s.only(NEAR):
        for k in range(19):
            a = k * math.tau / 19
            x, z = c[0] + 24.1 * math.cos(a), c[1] + 24.1 * math.sin(a)
            s.box(white, (x, DECK + 7.6, z), (.35, 2.2, .5), math.degrees(a), bottom=False)
    for k in range(5):
        a = k * math.tau / 5 + .4
        s.lamp((c[0] + 25 * math.cos(a), DECK + 7.6, c[1] + 25 * math.sin(a)), 130, (1., .80, .55))

    # ---- the signal mast by the north-east wall.
    x, z = 3108. - s.x, -6381. - s.z
    y = DECK
    s.rod('metal_white', (x, y - 1, z), (x, y + 21, z), .32, .14, 6)
    with s.only(MOST):
        s.rod('metal_white', (x - 4.6, y + 13.5, z - 2.6), (x + 4.6, y + 13.5, z + 2.6), .13, sides=5)
    with s.only(NEAR):
        for a in range(4):
            b = a * math.pi / 2 + .5
            s.rod('metal_dark', (x + 7 * math.cos(b), y, z + 7 * math.sin(b)), (x, y + 18, z), .04, sides=3)
    s.lamp((x, y + 21.3, z), 60, (1., .10, .05))

    # ---- light on the walls that look over the town and the harbour.
    line = LineString(ring + ring[:1])
    for d in np.arange(20, line.length, 58.):
        a, b = np.array(line.interpolate(d - .5).coords[0]), np.array(line.interpolate(d + .5).coords[0])
        t = (b - a) / np.hypot(*(b - a))
        m, n = (a + b) / 2, np.array([t[1], -t[0]])
        n = -n if main.contains(Point(*(m + n * 2))) else n
        e = m + n * 11
        s.flood((e[0], 41., e[1]), (m[0], 48., m[1]), 1500, 72)
    # The dome is washed by lamps on the hall's own roof.
    for k in range(6):
        a = k * math.tau / 6
        s.flood((c[0] + 33 * math.cos(a), DECK + 12., c[1] + 33 * math.sin(a)), (c[0] + 12 * math.cos(a), DECK + 15, c[1] + 12 * math.sin(a)), 420, 70)
    for x, z, r in ((3230, -6290, 70), (3165, -6350, 62), (3110, -6400, 48), (3240, -6385, 48)):
        s.leave_bare(x - s.x, z - s.z, r)
    s.removes = ['landmark_5']
    s.sources += ['OpenStreetMap: the fort by name, its roof 499634006', 'Jersey historic environment record HE1917: ramparts 1806 to 1814, the roof 1974', 'Photographs on Wikimedia Commons, looked at only']
    s.estimates += ['Every height: walls to 53.6 m above the sea, the dome to 69 m', 'The wave of the eaves, the dome 53 m across, the mast 21 m', 'The rock bank under the north-east walls, as the drawn hill falls away there', 'The lights']
    return [thrift(s)]
