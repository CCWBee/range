"""Fort Regent on its hill over the town: granite ramparts under a bank of turf, and the white roof of the leisure centre inside."""
import math

import numpy as np
from shapely.geometry import LineString, Point, Polygon

import regent_tunnel

from landmarks.kit import ALL, MOST, NEAR, Site
from landmarks.sites._east_shared import AWAY, densify, floor, heights, plain_wall, simpler, thrift
from shapes import clockwise, offset_loop

SIDE = 'east'
DECK, COPING, TURF, ROCK = 51.9, 51.2, 54.3, 44.6           # the level round the hall, the wall's top, the turf's, and the wall's foot on the rock
WAY = np.array([.8137, .5813])                              # along the roof, towards its south-west end
MIDDLE_OF = (3204.2, -6311.6)
DOME, ACROSS = 28., 23.                                     # where along the roof the dome stands, and its radius
WHITE, SOFFIT, SHEET = ('metal', (.70, .71, .70)), ('metal', (.26, .26, .255)), ('metal', (.50, .53, .55))
GRANITE, BARE = ('ashlar', (.455, .35, .285)), (.70, .47, .36)

# Half widths of the roof on either hand of its long axis, as the map has its outline.
WEST = [(-108, .8), (4, 23.4), (20, 26.6), (32, 28.0), (44, 25.6), (75, 15.2), (108, 2.8)]
EAST = [(-108, 1.6), (-21, 25.8), (5, 30.0), (41, 29.2), (84, 21.4), (105, 4.5), (108, 2.)]
# The edge hangs like cloth from peak to peak: where each stands along the roof, and its height above the deck.
PEAKS = {1: [(-33, 6.2), (-5, 7.0), (17, 6.9), (64, 7.2)], -1: [(-36, 6.4), (-8, 7.0), (22, 7.0), (52, 7.0)]}
DIP, NORTH, SOUTH = 2.7, -60., 73.                          # the lowest of the edge, and the two valleys that part the ends from the middle
APEX = {-1: (-89., 12.7), 1: (97., 13.9)}                   # the peak of each end


def side(u, corners):
    a, b = zip(*corners)
    return float(np.interp(u, a, b))


def edge(u, e):
    """The height of the hanging edge above the deck, between the two valleys."""
    p = [(NORTH, DIP)] + PEAKS[e] + [(SOUTH, DIP)]
    for (a, h), (b, k) in zip(p, p[1:]):
        if a <= u <= b:
            t = (u - a) / (b - a)
            if a == NORTH:
                return h + (k - h) * t ** 1.7
            if b == SOUTH:
                return k + (h - k) * (1 - t) ** 1.7
            return h + (k - h) * t - 4 * t * (1 - t) * ((h + k) / 2 - DIP - .5)
    return DIP


def build():
    s = Site('Fort Regent', 'Fort Regent', near=1000, middle=4200)
    full = s.outline('Fort Regent', .5)
    ox, oz = MIDDLE_OF[0] - s.x, MIDDLE_OF[1] - s.z

    def at(u, v, y):
        return ox + WAY[0] * u - WAY[1] * v, DECK + y, oz + WAY[1] * u + WAY[0] * v

    def along(x, z):
        return (x - ox) * WAY[0] + (z - oz) * WAY[1], -(x - ox) * WAY[1] + (z - oz) * WAY[0]

    def skin(surface, rows, look, crease=60, glow=0., pick=None):
        """Faces between rows of points, turned to be seen from `look` (u, v, up)."""
        P, n = [q for r in rows for q in r], len(rows[0])
        F = [(k * n + i, k * n + i + 1, k * n + n + i + 1, k * n + n + i) for k in range(len(rows) - 1) for i in range(n - 1) if pick is None or pick(i)]
        if not F:
            return
        w = np.array(at(*look)) - at(0, 0, 0)
        total = sum(np.cross(np.subtract(P[f[1]], P[f[0]]), np.subtract(P[f[2]], P[f[0]])) + np.cross(np.subtract(P[f[2]], P[f[0]]), np.subtract(P[f[3]], P[f[0]])) for f in F)
        s.mesh(surface, P, F if total @ w > 0 else [f[::-1] for f in F], crease=crease, glow=glow)
    s.clear(full, 4)

    # ---- the hill as a fort has it: walls on a face of bare rock that looks over the town.
    whole = Polygon(full)
    main = whole.difference(Polygon([(-150, -60), (-150, -160), (-83, -160), (-83, -84), (-121, -78), (-116, -60)]))
    main = max(getattr(main, 'geoms', [main]), key=lambda g: g.area).buffer(0)
    tail = whole.difference(main.buffer(.05))
    tail = max(getattr(tail, 'geoms', [tail]), key=lambda g: g.area)
    # The hill rounds off from the mapped edge outwards, so the wall stands a few metres down that shoulder, or it would show half its height.
    main = main.buffer(3.6, join_style=2)
    tail = tail.difference(main.buffer(.05))
    tail = max(getattr(tail, 'geoms', [tail]), key=lambda g: g.area)
    ring = simpler([tuple(q) for q in main.exterior.coords[:-1]], .5)
    low = lambda x, z: min(s.land(x, z)[0] - 1.5, 43.)

    def bank(x, z):
        # Kept out of the cuttings of the tunnel, by the width of its widest triangles.
        if min(p.distance(Point(x + s.x, z + s.z)) for p in regent_tunnel.slots) < 9:
            return -40., 0
        x, z = x + .5 * (round(x / 6.) * 6. - x), z + .5 * (round(z / 5.) * 5. - z)
        d = main.distance(Point(x, z))
        return (ROCK - .35 * min(d, 2.5) - 1.2 * max(0, d - 2.5), min(1., .3 + d / 7)) if d else (ROCK - 2, 0)
    # What still dips into a mouth or the bore behind it is left out.
    clear = lambda p: any(p[:, 1].min() < up and Polygon(p[:, [0, 2]] + (s.x, s.z)).intersects(q) for up, q in regent_tunnel.mouths)
    x0, z0, x1, z1 = main.buffer(17).bounds
    # Scrub holds on the ledges; the glacis at the south end is grass from the wall down.
    green = lambda x, z, up, y: along(x, z)[0] > 92 or up > (.78 if along(x, z)[1] > 0 else .6)
    k = len(s.parts)
    heights(s, bank, (x0, z0, x1, z1), 5.4, 1.1, 5, green, levels=NEAR, clear=clear)
    heights(s, bank, (x0, z0, x1, z1), 11., .8, 5, green, levels=AWAY, clear=clear)
    bare = [p for p in s.parts[k:] if p['crease'] == 28]
    with s.only(NEAR):
        plain_wall(s, GRANITE, densify(simpler(ring, .7), 14, True), low, COPING, 1.6, 'coping', 1.1, (.5, 1.))
        # Embrasures on the outworks that face away from the town.
        line = LineString(ring + ring[:1])
        for d in np.arange(5, line.length, 9.):
            a, c = np.array(line.interpolate(d - .5).coords[0]), np.array(line.interpolate(d + .5).coords[0])
            t = (c - a) / np.hypot(*(c - a))
            m, n = (a + c) / 2, np.array([t[1], -t[0]])
            n = -n if main.contains(Point(*(m + n))) else n
            if along(*m)[1] < -30:
                s.pane('dark', (m[0] + n[0] * .95, COPING - 1.2, m[1] + n[1] * .95), n, (1.5, 1.1))
    with s.only(AWAY):
        plain_wall(s, GRANITE, simpler(ring, 1.7), low, COPING, 1.8, 'coping', .8)
    # The turf that covers the casemates: it rises behind the coping and hides the foot of the glass.
    for levels, tolerance in ((NEAR, .9), (AWAY, 2.2)):
        p = clockwise(simpler(ring, tolerance))
        rows = [(offset_loop(p, -o), y) for o, y in ((.6, COPING - .15), (4.4, TURF), (7.4, TURF - .1), (10., DECK - .3))]
        n = len(p)
        P = [(x, y, z) for q, y in rows for x, z in q]
        F = [(k * n + i, k * n + n + i, k * n + n + (i + 1) % n, k * n + (i + 1) % n) for k in range(3) for i in range(n)]
        up = sum(np.cross(np.subtract(P[f[1]], P[f[0]]), np.subtract(P[f[2]], P[f[0]]))[1] for f in F)
        with s.only(levels):
            s.mesh('turf', P, F if up > 0 else [f[::-1] for f in F], crease=60)
    inner = main.buffer(-8.5, join_style=2)
    inner = max(getattr(inner, 'geoms', [inner]), key=lambda g: g.area)
    roof_plan = Polygon([(at(u, v, 0)[0], at(u, v, 0)[2]) for u, v in WEST + [(u, -v) for u, v in EAST[::-1]]]).buffer(0)
    for levels, step in ((NEAR, 26), (AWAY, 90)):
        with s.only(levels):
            floor(s, 'paving', inner.difference(roof_plan.buffer(-3)).simplify(.8), DECK - .1, step)
    # The lower work that runs out to the north-east, on the slope.
    p = simpler([tuple(q) for q in tail.exterior.coords[:-1]], 1.)
    with s.only(MOST):
        s.curtain(GRANITE, densify(p, 14, True), lambda x, z: s.land(x, z)[0] - 1.5, lambda x, z: min(COPING - 1, s.land(x, z)[1] + 5.), 1.6, closed=True, coping='coping', batter=.6)
    # A white pavilion with arches, let into the rampart on the harbour side.
    q = [at(u, v, 0) for u, v in ((68.5, 37), (68.5, 43.6), (84.5, 40.2), (84.5, 34))]
    s.prism('white', [(a, c) for a, _, c in q], 42, 50., 'lead')
    a, b = np.array(q[1])[[0, 2]], np.array(q[2])[[0, 2]]
    t = (b - a) / np.hypot(*(b - a))
    n = np.array([-WAY[1], WAY[0]])
    n = np.array([t[1], -t[0]]) * np.sign(np.array([t[1], -t[0]]) @ n)
    with s.only(MOST):
        for k in range(5):
            m = a + (b - a) * (k + .5) / 5
            s.pane('dark', (m[0], 47.6, m[1]), n, (2., 2.9))

    # ---- the roof between the ends: folds from edge to edge, a deep white border that hangs in curves, and glass drawn in under it.
    c = at(DOME, -1.2, 0)
    c = (c[0], c[2])

    def cloth(u, f):
        h = edge(u, 1) * (1 + f) / 2 + edge(u, -1) * (1 - f) / 2 + 1.9 * (1 - f * f) * (.4 + .6 * min(1, (u - NORTH) / 20, (SOUTH - u) / 12))
        v = f * side(u, WEST if f > 0 else EAST)
        near = math.hypot(u - DOME, v + 1.2) - ACROSS
        return v, min(h, 5.4 + max(0, near) * .55)
    marks = sorted({NORTH, SOUTH, *(u for u, _ in PEAKS[1]), *(u for u, _ in PEAKS[-1])})
    for levels, fine, across in ((NEAR, 3.2, 8), (AWAY, 9., 4)):
        U = [a + (b - a) * k / m for a, b in zip(marks, marks[1:]) for m in [max(1, round((b - a) / fine))] for k in range(m)] + [SOUTH]
        with s.only(levels):
            rows = []
            for k in range(across + 1):
                f = -1 + 2 * k / across
                rows.append([at(u, *cloth(u, f)) for u in U])
            skin(WHITE, rows, (0, 0, 1), 50)
            for e, width in ((1, WEST), (-1, EAST)):
                out = lambda u, o, y, e=e, width=width: at(u, e * (side(u, width) + o), y)
                skin(WHITE, [[out(u, 0, cloth(u, e)[1]) for u in U], [out(u, .1, cloth(u, e)[1] - 2.0) for u in U]], (0, e, 0), 50)
                skin(SOFFIT, [[out(u, .1, cloth(u, e)[1] - 2.0) for u in U], [out(u, -1.1, cloth(u, e)[1] - 1.9) for u in U]], (0, 0, -1), 50)
                wall = [[out(u, -1.0, max(.2, cloth(u, e)[1] - 1.9)) for u in U], [out(u, -1.0, -.4) for u in U]]
                # Most of it is dark by evening; the hall under the dome still has its lights on.
                lit = lambda i: DOME - 26 < (U[i] + U[i + 1]) / 2 < DOME + 12
                skin('glass', wall, (0, e, 0), 50, pick=lambda i: not lit(i))
                skin(('room', (.95, .70, .42)), wall, (0, e, 0), 50, glow=.35, pick=lit)
                if levels == NEAR:
                    # Fine upright bars, as wide apart as a door.
                    for u in np.arange(NORTH + 1.5, SOUTH - 1, 2.4):
                        y = cloth(u, e)[1] - 1.9
                        if y > .8:
                            q = [out(u - .09, -.93, -.3), out(u + .09, -.93, -.3), out(u + .09, -.93, y), out(u - .09, -.93, y)]
                            skin(SOFFIT, [q[:2], q[3:1:-1]], (0, e, 0))

    # ---- each end is a pyramid that stands apart from the middle, its peak a little way in from the tip. The side that looks over the
    # town is one great triangle of dark glass, the other a sheet of dull metal, and white borders run up to the peak.
    for d, valley in ((-1, NORTH), (1, SOUTH)):
        top, h = APEX[d]
        tip = d * 107.6
        steps = np.linspace(0, 1, 8)
        for levels, T in ((NEAR, steps), (AWAY, steps[::2] if len(steps) % 2 else np.linspace(0, 1, 4))):
            with s.only(levels):
                def rise(t, e):
                    """From the valley's end at the edge up to the peak, hanging a little."""
                    w = side(valley, WEST if e > 0 else EAST)
                    y = DIP + (h - DIP) * t - 3.4 * t * (1 - t)
                    return valley + (top - valley) * t, e * w * (1 - t) ** .92, y
                lines = {e: [rise(t, e) for t in T] for e in (1, -1)}
                mid = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2 + .9 * (1 - t) ** .5 * (t < 1)) for a, b, t in zip(lines[1], lines[-1], T)]
                skin(WHITE, [[at(*q) for q in lines[1]], [at(*q) for q in mid], [at(*q) for q in lines[-1]]], (0, 0, 1), 40)
                for e, width in ((1, WEST), (-1, EAST)):
                    base = lambda u, o=0., width=width, e=e: at(u, e * (side(u, width) + o), 2.6)
                    foot = np.linspace(valley, tip, len(T))
                    # The face leans from the outline in to the peak.
                    face = 'glass' if e > 0 else SHEET
                    P = [at(*q) for q in lines[e]]
                    B = [base(valley + (tip - valley) * t) for t in T]
                    skin(face, [P, B], (0, e, .35), 20)
                    # Borders up both edges of it, proud of the glass.
                    n = np.cross(np.subtract(P[-1], B[0]), np.subtract(B[-1], B[0]))
                    n = n / np.linalg.norm(n)
                    n = n if n[1] > 0 else -n
                    lift = lambda q, k=.18: tuple(np.array(q) + n * k)
                    down = lambda p, q, k: tuple(np.array(p) + (np.array(q) - p) / max(1e-6, np.linalg.norm(np.array(q) - p)) * k)
                    centre = (np.array(P[-1]) + B[0] + B[-1]) / 3
                    skin(WHITE, [P, [lift(down(q, B[min(len(B) - 1, i)], min(1.9, .75 * math.dist(q, B[i])))) for i, q in enumerate(P)]], (0, e, .35), 40)
                    skin(WHITE, [[P[-1], B[-1]], [lift(down(P[-1], B[0], 1.7)), lift(down(B[-1], centre, 1.7))]], (0, e, .35), 40)
                    if levels == NEAR and e > 0:
                        for t in np.linspace(.12, .9, 9):              # its bars, all running up to the ridge
                            q0 = np.array(base(valley + (tip - valley) * t))
                            u, v, y = rise(min(1., t * (tip - valley) / (top - valley)), e)
                            q1 = np.array(P[-1]) + (np.array(B[-1]) - P[-1]) * max(0., (t * abs(tip - valley) - abs(top - valley)) / abs(tip - top)) if t * abs(tip - valley) > abs(top - valley) else np.array(at(u, v, y))
                            if math.dist(q0, q1) < 3:
                                continue
                            q1 = q1 + (q0 - q1) * 1.7 / math.dist(q0, q1)            # stops short of the border
                            g = (np.array(B[-1]) - B[0]) / math.dist(B[-1], B[0]) * .1
                            skin(SOFFIT, [[tuple(q0 - g + n * .1), tuple(q0 + g + n * .1)], [tuple(q1 - g + n * .1), tuple(q1 + g + n * .1)]], (0, e, .35))
                    # Under it a white ribbed band, and a strip of glass to the ground.
                    line = [(u, side(u, width)) for u in foot]
                    skin(WHITE, [[at(u, e * (v + .12), 2.75) for u, v in line], [at(u, e * (v + .12), 1.3) for u, v in line]], (0, e, 0), 50)
                    skin('glass', [[at(u, e * (v - .1), 1.4) for u, v in line], [at(u, e * (v - .1), -.4) for u, v in line]], (0, e, 0), 50)
                # The blunt tip between the two sides.
                a, b = side(tip, WEST), -side(tip, EAST)
                skin(WHITE, [[at(tip, a + .1, 2.75), at(tip, b - .1, 2.75)], [at(tip, a + .1, -.4), at(tip, b - .1, -.4)]], (d, 0, 0))
                P = [at(top, 0, h), at(tip, a, 2.6), at(tip, b, 2.6)]
                m = np.cross(np.subtract(P[1], P[0]), np.subtract(P[2], P[0]))
                s.mesh(WHITE, P, [(0, 1, 2) if m @ (np.array(at(d, 0, .4)) - at(0, 0, 0)) > 0 else (0, 2, 1)])

    # ---- the dome over the hall: wide and flat as a saucer, with a dark line of windows under its rim.
    rise_, base_ = 9.2, 8.1
    R = (ACROSS ** 2 + rise_ ** 2) / (2 * rise_)
    for levels, sides, rings in ((NEAR, 45, 7), (AWAY, 24, 4)):
        with s.only(levels):
            s.revolve(WHITE, c, [(21.9, DECK + 3.4), (21.9, DECK + 6.2)], sides, cap=False)
            s.revolve(WHITE, c, [(21.4, DECK + 7.75), (22.95, DECK + 7.65), (ACROSS, DECK + base_)], sides, cap=False, crease=30)
            shell = [ACROSS * math.cos(k * math.pi / 2 / rings) for k in range(rings)] + [.02]
            s.revolve(WHITE, c, [(r, DECK + base_ + math.sqrt(R * R - r * r) - (R - rise_)) for r in shell], sides, cap=False, crease=60)
            for k in range(3):
                lit = k == 1
                s.revolve(('room', (.95, .72, .45)) if lit else 'glass', c, [(21.5, DECK + 6.2), (21.5, DECK + 7.8)], sides // 3, 100 + k * 120, 120, cap=False)
                if lit:
                    s.parts[-1]['glow'] = .30
    with s.only(NEAR):
        for k in range(30):
            a = (k + .5) * math.tau / 30
            x, z = c[0] + 21.6 * math.cos(a), c[1] + 21.6 * math.sin(a)
            s.box(WHITE, (x, DECK + 7., z), (.3, 1.6, 1.5 if k % 5 == 0 else .3), math.degrees(a), bottom=False)
    for k in range(4):
        a = k * math.tau / 4 + .4
        s.lamp((c[0] + 23.4 * math.cos(a), DECK + 7., c[1] + 23.4 * math.sin(a)), 90, (1., .80, .55))

    # ---- the signal mast with its yard by the north-east wall, and the flagstaff over the harbour side.
    x, z = 3108. - s.x, -6381. - s.z
    y = DECK
    s.rod('metal_white', (x, y - 1, z), (x, y + 21, z), .32, .14, 6)
    with s.only(MOST):
        s.rod('metal_white', (x - 4.6, y + 11.5, z - 2.6), (x + 4.6, y + 11.5, z + 2.6), .13, sides=5)
        a, b, d = at(64, 38, 0)
        s.rod('metal_white', (a, TURF - 2, d), (a, DECK + 14.5, d), .13, .07, 4)
    with s.only(NEAR):
        for a in range(4):
            b = a * math.pi / 2 + .5
            s.rod('metal_dark', (x + 6 * math.cos(b), y, z + 6 * math.sin(b)), (x, y + 18, z), .04, sides=3)
    s.lamp((x, y + 21.3, z), 60, (1., .10, .05))

    # ---- light on the walls that look over the town and the harbour, and on the shell of the dome.
    line = LineString(ring + ring[:1])
    for d in np.arange(20, line.length, 58.):
        a, b = np.array(line.interpolate(d - .5).coords[0]), np.array(line.interpolate(d + .5).coords[0])
        t = (b - a) / np.hypot(*(b - a))
        m, n = (a + b) / 2, np.array([t[1], -t[0]])
        n = -n if main.contains(Point(*(m + n * 2))) else n
        # Aimed at the upper wall, in a beam narrow enough to leave the rock beside the lamp dark.
        e = m + n * 13
        if min(main.distance(Point(*e)), tail.distance(Point(*e))) < 8:                # in a corner it would burn the wall beside it
            continue
        s.flood((e[0], max(43., s.land(*e)[1] + 1.5, bank(*e)[0] + 3), e[1]), (m[0], 50., m[1]), 2000, 40)
    for k in range(6):
        a = k * math.tau / 6
        s.flood((c[0] + 31 * math.cos(a), DECK + 11., c[1] + 31 * math.sin(a)), (c[0] + 11 * math.cos(a), DECK + 15, c[1] + 11 * math.sin(a)), 300, 70)
    for x, z, r in ((3230, -6290, 70), (3165, -6350, 62), (3110, -6400, 48), (3240, -6385, 48), (3307, -6277, 6)):
        s.leave_bare(x - s.x, z - s.z, r)
    s.removes = ['landmark_5']
    s.sources += ['OpenStreetMap: the fort by name, its roof 499634006', 'Jersey historic environment record HE1917: ramparts 1806 to 1814, the roof 1974', 'Photographs on Wikimedia Commons, looked at only: the roof is measured from them against its mapped length']
    s.estimates += ['Heights above the sea: the wall to 51 m, the turf to 54 m, the dome to 69 m', 'The far side of each end, taken to be sheeted as the one end seen is', 'The white pavilion in the harbour wall: its place, and that it still stands', 'The lights']
    thrift(s)
    for p in bare:
        p['tint'] = BARE
    return [s]
