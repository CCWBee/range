"""Mont Orgueil on its crag over Gorey, and the pier under it with its row of painted houses."""
import math

import numpy as np
from shapely.geometry import LineString, Point, Polygon, box

from landmarks.kit import FAR, MOST, NEAR, SEA, Site
from landmarks.sites._east_drum import facing
from landmarks.sites._east_shared import AWAY, densify, floor, heights, place, plain_wall, seat, simpler, teeth, thrift
from shapes import clockwise, offset_loop

SIDE = 'east'
lerp = lambda v, a, b: float(np.interp(v, a, b))


# Grey-brown to pinkish rubble, the paler dressed work of the square tower, bare rock, and the green of the banks.
STONE, OLD, PALE, TOP = ('rubble', (.365, .285, .230)), ('rubble', (.395, .325, .270)), ('rubble', (.52, .435, .355)), ('rubble', (.44, .365, .30))
CRAG = (.80, .66, .57)


def castle():
    s = Site('Mont Orgueil', 166410471, near=800, middle=3400)
    here = lambda *pts: [(x - s.x, z - s.z) for x, z in pts]   # from the map's own north and south
    full = s.outline(166410471, .35)
    whole = Polygon(full).buffer(0)
    keep = Polygon(s.outline(270099950, .3)).buffer(0)
    largest = lambda g: max(getattr(g, 'geoms', [g]), key=lambda q: q.area)
    ring_of = lambda g, soft=.25: [tuple(q) for q in largest(g).simplify(soft).exterior.coords[:-1]]
    s.clear(full, 14)                                          # the walls and the crag under them

    # ---- the parts, on the mapped lines: the grand battery to the land, a narrow middle court, the upper ward at the keep's
    # foot, a walled enclosure on the west, the garden terrace, and the flat-topped block under the square tower.
    back = here((2142.0, -11902.), (2152.6, -11894.0), (2142.5, -11879.4), (2142.7, -11874.1), (2151.6, -11864.4), (2149., -11857.4))
    battery = largest(whole.intersection(Polygon(back + here((2149., -11840.), (2100., -11840.), (2100., -11920.)))))
    court = Polygon(here((2149., -11857.4), (2157.8, -11842.), (2161., -11838.), (2167., -11849.), (2151.6, -11864.4)))
    pen = Polygon(here((2160.5, -11839.5), (2164.6, -11834.2), (2177.2, -11829.6), (2179.4, -11843.), (2173.6, -11848.), (2167., -11849.)))
    ward = Polygon(here((2142.5, -11879.4), (2142.7, -11874.1), (2151.6, -11864.4), (2167., -11849.), (2171.3, -11844.1), (2188.5, -11869.4), (2184.5, -11881.), (2150., -11893.)))
    garden = Polygon(here((2174., -11848.), (2188.5, -11869.4), (2193.5, -11866.4), (2195., -11856.), (2191., -11843.), (2189., -11829.4), (2177., -11829.6), (2179.4, -11843.)))
    block = Polygon(here((2188.5, -11869.4), (2193.5, -11866.4), (2201., -11875.), (2196.2, -11878.8), (2193.4, -11879.4), (2190.4, -11884.8), (2184.9, -11881.), (2184., -11872.)))
    high = battery.union(court).buffer(.1)
    under = LineString(here((2180., -11879.), (2187., -11878.)))
    foot_of_ward = LineString(here((2171.3, -11844.1), (2188.5, -11869.4)))

    def crag(x, z):
        """How high the rock and the banks stand, how broken they are, and whether they are green."""
        p = Point(x, z)
        inside, out = whole.contains(p), whole.distance(p)
        got = [(-20., 0., False)]
        d = high.distance(p)
        if not inside and x < -12:                             # the green bank under the battery and the tall west wall
            e = min(1., max(0., (-z - 38) / 12))               # it turns to rock round the bastion, over the sea
            got.append((36.8 - 6 * e - (.86 + .5 * e) * d, .25 + .8 * e, e < .5))
        if inside:
            d = min(pen.distance(p), court.distance(p))
            if x < 4 and z > 8:                                # rock breaking out between the west enclosure and the outer wall
                got.append((35. - 1.12 * d, 1.8, d < 2.4 and x < -14))
            if garden.contains(p):
                got.append((32.2 - .5 * foot_of_ward.distance(p), .12, True))
        got.append((44.2 - 1.45 * under.distance(p) - .8 * out, 1.7, False))
        got.append((31.5 - 1.15 * block.distance(p) - .5 * out, 1.9, False))
        if z < -20:
            got.append((34. - 1.35 * keep.distance(p), 1.8, False))
        return max(got)
    x0, z0, x1, z1 = whole.buffer(24).bounds
    bare = len(s.parts)
    # Both levels lie on one surface: a corner of the far one that sank into the near one would be baked dark.
    for levels, step, lift in ((NEAR, 3.1, 0.), (AWAY, 8.4, .7)):
        heights(s, lambda x, z: (crag(x, z)[0] + lift, crag(x, z)[1]), (x0, z0, x1, z1), step, 1.15, 21, lambda x, z, up, y: crag(x, z)[2] and up > .45, levels=levels)
    rock = [p for p in s.parts[bare:] if p['kind'] == 2]

    land = lambda x, z: s.land(x, z)[0]

    def wall(kind, line, y0, y1, thick=1.3, batter=.5, fine=9., coarse=1.3, closed=False, away=True):
        """A standing wall at every distance: finely cut close to, and on few points from far off."""
        with s.only(NEAR):
            s.curtain(kind, densify(line, fine, closed), y0, y1, thick, closed=closed, coping=TOP, batter=batter)
        if away:
            with s.only(AWAY):
                g = LineString(list(line) + (list(line[:1]) if closed else [])).simplify(coarse)
                s.curtain(kind, densify([tuple(q) for q in g.coords], 34.)[:None if not closed else -1], y0, y1, thick, closed=closed, coping=TOP, batter=batter)

    # ---- the grand battery and the tall west wall, level, with wide worn merlons and narrow gaps.
    line = here((2146.4, -11906.7), (2142.2, -11901.8), (2140., -11897.8), (2122.3, -11869.2), (2143.5, -11857.1), (2144.4, -11856.), (2146.9, -11855.7), (2149., -11857.3), (2152.1, -11852.8), (2157.8, -11842.))
    grand = 46.9
    sunk = lambda x, z: min(land(x, z) - 1.5, 27.)
    wall(STONE, line, sunk, grand, 1.7, 1.5, 8.)
    with s.only(NEAR):
        s.merlons(STONE, line, grand, 1.5, .95, 3.5, .85)
    teeth(s, STONE, line, grand, 1.6, .95, 5.5, 2.6)
    wall(STONE, back, 32., grand - .4, 1.2, .2, 10., away=False)
    with s.only(AWAY):
        s.curtain(STONE, back[1:5], 32., grand - .4, 1.2)
    for levels, step in ((NEAR, 12), (AWAY, 40)):
        with s.only(levels):
            floor(s, 'turf', battery.buffer(-.6), 45.3, step)
            floor(s, 'turf', court.buffer(-.4), 42.4, step)
            floor(s, 'paving', ward.difference(keep.buffer(-.2)).buffer(-.3), 34.3, step)
            floor(s, 'turf', pen.buffer(-.5), 38.4, step)
            floor(s, ('rubble', (.33, .29, .24)), block.buffer(-.3 if levels == NEAR else .8), 37.8 if levels == NEAR else 38.6, step)
    # White streaks down the weather side.
    r = np.random.default_rng(5)
    with s.only(NEAR):
        for a, b, count in ((line[3], line[2], 34), (line[4], line[3], 10)):
            a, b = np.array(a), np.array(b)
            e = (b - a) / math.dist(a, b)
            n = np.array([e[1], -e[0]])
            for _ in range(count):
                u, w, y1 = r.uniform(2.5, math.dist(a, b) - 2.5), r.uniform(.10, .28), grand - r.uniform(1.2, 4.)
                y0 = y1 - r.uniform(2.2, 6.)
                lean = lambda y: .85 + .06 + 1.5 * (grand - y) / (grand - 24.)
                p = [a + e * (u + k * w * f) + n * lean(y) for y, f in ((y0, .5), (y1, 1.)) for k in (-1, 1)]
                s.mesh(('rubble', (.52, .47, .42)), [(p[0][0], y0, p[0][1]), (p[1][0], y0, p[1][1]), (p[3][0], y1, p[3][1]), (p[2][0], y1, p[2][1])], [(3, 2, 1, 0)])
                s.parts[-1]['thin'] = True

    # ---- the bastion at the seaward end of the battery, seven metres lower.
    p = s.outline(870242412, .2)
    low = s.foot(p)
    with s.only(NEAR):
        s.curtain(STONE, p, low, 39.9, 1.2, closed=True, coping=TOP, batter=1.5)
    with s.only(AWAY):
        s.walls(STONE, offset_loop(clockwise(p), 1.6), low, 39.9, 1.2)
    with s.only(NEAR):
        s.lid('turf', offset_loop(clockwise(p), .3), 39.1)
    with s.only(AWAY):
        s.lid('turf', offset_loop(clockwise(p), .4), 39.9)

    # ---- the west enclosure over the rock, with its round towers, and the ruins behind it.
    west = here((2164.6, -11834.2), (2177.2, -11829.6), (2179.4, -11843.), (2173.6, -11848.))
    wall(OLD, west, lambda x, z: min(27., land(x, z) - 1), 40.2, 1.2, .9, 7.)
    wall(OLD, here((2157.4, -11842.6), (2162.4, -11837.4)), 27., 43.6, 1.1, .5, 9.)       # and the short walls that hold the middle court up
    with s.only(MOST):
        s.curtain(OLD, here((2162., -11839.6), (2166.8, -11849.)), 36., 43.2, 1.)
    with s.only(NEAR):
        s.merlons(OLD, west, 40.2, 1.1, .8, 2.2, .7)
        broken = here((2151.6, -11864.4), (2156., -11860.), (2159., -11857.), (2163., -11853.), (2166.8, -11849.))
        s.curtain(OLD, densify(broken, 2.6), 33., lambda x, z: 42.7 + 1.8 * abs(math.sin(x * .9 + 1.)), 1.1)
        for (x, z), h in zip(here((2158.6, -11846.), (2161.5, -11849.5), (2160., -11842.)), (2.9, 2.1, 1.7)):
            s.box(OLD, (x, 42.2 + h / 2, z), (2.4, h, 1.), 40 + 25 * h, bottom=False)
    with s.only(AWAY):
        s.curtain(OLD, here((2151.6, -11864.4), (2166.8, -11849.)), 33., 43.8, 1.2)

    def round_wall(x, z, radius, y0, y1, kind=OLD, sides=12, plain=6):
        c = here((x, z))[0]
        for levels, n in ((NEAR, sides), (AWAY, plain)):
            with s.only(levels):
                s.revolve(kind, c, [(radius + .35, y0), (radius, y1), (radius - .6, y1), (radius - .6, y1 - 1.)] if n == sides else [(radius + .35, y0), (radius, y1)], n, cap=n != sides)
                if n == sides:
                    s.revolve('paving', c, [(radius - .55, y1 - 1.), (.01, y1 - 1.)], n, cap=False)
        return c
    round_wall(2162.8, -11836.4, 3.1, 25., 45.2)
    round_wall(2177.4, -11829.2, 1.65, 20., 29.8, sides=9)
    round_wall(2147., -11831.8, 3.7, 24.5, 32.)
    round_wall(2225., -11802.8, 2.3, land(*here((2225., -11802.8))[0]) - 4, 17.2)
    round_wall(2227.7, -11866.4, 2.35, 1., 18.4)

    # ---- the long wall that slopes away from the small tower, the garden's wall, and the ward's wall at the keep's foot.
    x_of = lambda *at: (lambda x, z: float(np.interp(x + s.x, *zip(*at))))
    wall(OLD, here((2177.4, -11830.2), (2189.1, -11829.4), (2201.3, -11826.1)), lambda x, z: land(x, z) - 1.5, x_of((2177, 31.), (2184, 27.5), (2190, 23.), (2201, 18.5)), 1.1, .6, 6.)
    wall(OLD, [q for q in s.line(211657068)], lambda x, z: land(x, z) - 1.2, 24.4, 1., .4, 8.)
    edge = here((2173.8, -11847.6), (2179., -11854.4), (2188.4, -11869.2))
    wall(OLD, edge, 28., 36., 1.1, .3, 6.)
    with s.only(NEAR):
        a, b = (np.array(q) for q in edge[1:])
        n = np.array([(b - a)[1], -(b - a)[0]]) / math.dist(a, b)
        n = -n if n[0] < 0 else n
        for f in (.12, .3, .47, .66, .85):
            q = a + (b - a) * f + n * .72
            s.pane('dark', (q[0], 34.7, q[1]), n, (.9, 1.0 + .7 * (f > .5)), .05)

    # ---- the block under the square tower, on bare rock.
    p = ring_of(block)
    with s.only(NEAR):
        plain_wall(s, OLD, densify(p, 7., True), lambda x, z: min(27., land(x, z) - 1.5), 38.9, 1., TOP, .8, (.5, 1.))
    with s.only(AWAY):
        s.walls(OLD, offset_loop(clockwise(simpler(p, .8)), .9), 22., 38.6, .5)

    # ---- the outer wall of the lower wards: low, plain, and climbing and dropping with the ground.
    outer = here((2157.8, -11842.), (2149., -11840.6), (2142.8, -11833.4), (2142.4, -11831.8), (2141.8, -11826.4), (2150.8, -11824.8), (2152.1, -11823.), (2163.7, -11821.1), (2173.8, -11819.1), (2179.1, -11816.2), (2197.1, -11814.4), (2204.8, -11821.3))
    slope = x_of((2142, 29.), (2152, 27.4), (2164, 25.6), (2174, 23.6), (2180, 21.8), (2197, 19.), (2205, 17.6))
    wall(OLD, outer[1:], lambda x, z: land(x, z) - 1.5, slope, 1.1, .5, 9., 1.6)
    with s.only(MOST):
        s.curtain(OLD, outer[:2], lambda x, z: land(x, z) - 1.5, lambda x, z: 40. if x > -20 else 30., 1.)
    south = here((2204.8, -11821.3), (2215.6, -11809.7), (2222.8, -11802.4), (2223.9, -11811.4), (2221., -11819.3), (2214.4, -11823.9), (2216.5, -11850.), (2223.5, -11853.2), (2226.4, -11864.4))
    wall(OLD, south, lambda x, z: land(x, z) - 1.5, lambda x, z: 17.4 if x + s.x < 2207 else max(15.2, min(16.6, s.land(x, z)[1] + 1.3)), 1.1, .4, 9., 1.6)
    # Down the edge of the cliff to the small round tower over the sea, step below step.
    stair = here((2226.2, -11867.8), (2220.4, -11868.8), (2213.1, -11870.3), (2211.3, -11871.2), (2206., -11873.2), (2201.1, -11875.))
    wall(OLD, stair, lambda x, z: land(x, z) - 2., x_of((2201, 34.5), (2206, 28.5), (2211, 24.5), (2214, 21.5), (2220, 18.6), (2226, 17.6)), 1., .5, 3.4)
    with s.only(NEAR):
        s.pane('dark', (*here((2168., -11820.8))[0][:1], 22.3, here((2168., -11820.8))[0][1] + .3), (.2, 1), (1.3, 2.), .6)

    # ---- the keep: a tall blunt front, its west end a true half round, its roof in three levels falling to the east.
    cut = lambda *pts: keep.intersection(Polygon(here(*pts)))
    nose = Point(*here((2151.9, -11879.))[0]).buffer(6.3, 6)
    front = largest(cut((2130, -11888.5), (2130, -11850), (2166.6, -11850), (2166.6, -11888.5)).union(nose)).buffer(-1.6).buffer(1.6)
    parts = [(front, 59., 36.8, STONE), (largest(cut((2130, -11930), (2130, -11888.5), (2161.2, -11888.5), (2161.2, -11930))), 54.6, 24., STONE),
             (largest(cut((2161.2, -11930), (2161.2, -11888.4), (2166.4, -11888.4), (2166.4, -11850), (2178.7, -11850), (2178.7, -11930))), 56.3, 30., STONE),
             (largest(cut((2178.7, -11930), (2178.7, -11850), (2183., -11850), (2183., -11930))), 55.2, 30., PALE),
             (largest(cut((2183., -11930), (2183., -11850), (2199., -11850), (2199., -11930))), 53., 30., PALE)]
    for k, (part, top, _, kind) in enumerate(parts):
        ring = ring_of(part, .10 if k == 0 else .3)
        y0 = 30. if k in (0, 2) else 22.
        with s.only(NEAR):
            plain_wall(s, kind, densify(ring, 9., True), y0, top, .9, TOP, .25, (.3, .55, .8, 1.))
        with s.only(AWAY):
            plain_wall(s, kind, ring_of(part, .5 if k == 0 else 1.1), y0, top, 1., TOP, .25, (.5, 1.))
        floor(s, ('paving', (.17, .15, .13)), part.buffer(-.4), top - 1.1, 14)
        # Few merlons, wide and worn, and only on the sides that look to the land and the sea; the south crest is plain.
        with s.only(NEAR):
            edges = list(zip(ring, ring[1:] + ring[:1]))
            if k == 0:
                run = [q for q in ring if q[1] + s.z < -11874 or q[0] + s.x < 2147.5]
                around = sorted(run, key=lambda q: math.atan2(q[1] + s.z + 11879., -(q[0] + s.x - 2152.)))
                s.merlons(STONE, around, top, .9, 1.1, 2.6, .9)
            for a, b in edges if k in (1, 4) else []:
                if math.dist(a, b) > 2.6:
                    s.merlons(kind, [a, b], top, .9, 1., 1.3 if k == 4 else 2.4, .8)
    with s.only(AWAY):
        for a in (150, 190, 230, 265):
            q = math.radians(a)
            s.box(STONE, (nose.centroid.x + 6.2 * math.cos(q), 59.5, nose.centroid.y + 6.2 * math.sin(q)), (1., 1., 3.), a, bottom=False)

    # The windowed front: small white-edged windows in four rows between the round end and the projecting tower.
    a, b, c = (np.array(q) for q in here((2166.4, -11874.), (2171.6, -11876.7), (2178., -11882.4)))
    lit = {(0, 1), (2, 2), (1, 0)}
    for u, v, places in ((a, b, (.17, .80)), (b, c, (.32, .74))):
        n = np.array([(v - u)[1], -(v - u)[0]]) / math.dist(u, v)
        n = -n if keep.contains(Point(*((u + v) / 2 + n))) else n
        for i, y in enumerate((52.4, 49., 45.6, 41.8)):
            for f in places:
                j = (0 if u is a else 2) + (f > .5)
                q = u + (v - u) * f + n * (.47 + .25 * (56.3 - y) / 26)
                on = (i, j) in lit
                with s.only(MOST):
                    s.window((q[0], y, q[1]), n, (1.0, 1.15) if i < 3 else (1.35, .95), lit=90 if on else 0, surround=('render', (.60, .57, .52)) if i < 3 else None)
    out = lambda u, v: np.array([(v - u)[1], -(v - u)[0]]) / math.dist(u, v)
    with s.only(NEAR):
        q = np.array(here((2155.6, -11872.2))[0])
        s.pane('dark', (q[0] + .15, 36.2, q[1] + .75), (.35, 1.), (1.5, 2.6), .12)
        # The projecting tower's fighting gallery on its corbels.
        ring = ring_of(parts[3][0], .3)
        for g, h in zip(ring, ring[1:] + ring[:1]):
            k = np.array(out(np.array(g), np.array(h)))
            mid = (np.array(g) + np.array(h)) / 2
            k = -k if parts[3][0].contains(Point(*(mid + k * .3))) else k
            if keep.contains(Point(*(mid + k * 1.2))) or math.dist(g, h) < 1.2:
                continue
            for f in np.arange(.12, .95, .2):
                q = np.array(g) * (1 - f) + np.array(h) * f + k * .75
                s.box(PALE, (q[0], 52.6, q[1]), (.35, .9, .7), math.degrees(math.atan2(-k[0], k[1])))
            q = mid + k * .85
            s.box(PALE, (q[0], 53.7, q[1]), (math.dist(g, h) + .6, 1.5, .8), math.degrees(math.atan2(-k[0], k[1])))
        # Openings in the other sides, few and small.
        for part, top, y0, _ in parts[1:]:
            ring = LineString(ring_of(part, .3) + ring_of(part, .3)[:1])
            for d in np.arange(2.2, ring.length, 5.2):
                g, h = (np.array(ring.interpolate(d + e).coords[0]) for e in (-.3, .3))
                if math.dist(g, h) < .5:
                    continue
                k = np.array(out(g, h))
                mid = (g + h) / 2
                k = -k if part.contains(Point(*(mid + k * .4))) else k
                if keep.contains(Point(*(mid + k * 1.4))) or nose.contains(Point(*(mid + k))) or (abs(k @ n) > .9 and part is parts[2][0]):
                    continue
                for y in (top - 4.4, top - 9.6):
                    if r.random() < .7:
                        s.pane('dark', (mid[0] + k[0] * .55, y, mid[1] + k[1] * .55), k, (.8, 1.15), .1)
    # Three round heads on the roof: two squat posts with flat caps, and the slender stair tower that rises from far down the wall.
    for x, z, radius, y0, y1, kind in ((2161., -11883.2, 1.55, 55., 62.2, OLD), (2171.2, -11885.6, 1.6, 54., 60.4, OLD), (2183.1, -11883.2, 1.5, 38., 60.4, PALE)):
        c = here((x, z))[0]
        for levels, sides in ((NEAR, 12), (AWAY, 7)):
            with s.only(levels):
                s.revolve(kind, c, [(radius, y0), (radius, y1)], sides, cap=False)
                s.revolve(('concrete', (.27, .23, .18)), c, [(radius, y1 - .05), (radius + .32, y1), (radius + .32, y1 + .55)], sides)
        with s.only(NEAR):
            for k in range(5):
                q = k * math.tau / 5 + .3
                s.pane('dark', (c[0] + radius * math.cos(q), y1 - .75, c[1] + radius * math.sin(q)), (math.cos(q), math.sin(q)), (1., .42), .06)
    for x, z, y, h in ((2166.3, -11883.6, 55.2, 2.6), (2175.6, -11884.4, 55.2, 2.)):      # a stack and a stair head between them
        s.box(OLD, (*here((x, z))[0][:1], y + h / 2, here((x, z))[0][1]), (1.7, h, 1.5), 32, bottom=False)

    # ---- the bell gable on the battery's corner: a small open arch with a point, on the skyline from the west and south.
    c, turn = here((2145.9, -11857.6))[0], math.degrees(math.atan2(*facing(292)[::-1]))
    at = lambda u, y, v: (place(c, turn, u, v)[0], y, place(c, turn, u, v)[1])
    s.box(OLD, at(0, 46.5, 0), (2.7, 2.8, .9), turn, bottom=False)
    for u in (-.98, .98):
        s.box(OLD, at(u, 48.6, 0), (.74, 1.6, .8), turn, bottom=False)
    P = [at(u, y, v) for v in (-.4, .4) for u, y in ((-1.35, 49.3), (-.6, 49.3), (0, 50.), (.6, 49.3), (1.35, 49.3), (1.2, 50.1), (0, 51.5), (-1.2, 50.1))]
    s.mesh(OLD, P, [(0, 7, 6, 2, 1), (3, 2, 6, 5, 4), (9, 10, 14, 15, 8), (12, 13, 14, 10, 11)] + [(i, (i + 1) % 8, (i + 1) % 8 + 8, i + 8) for i in range(8)])
    with s.only(NEAR):
        s.revolve('metal_dark', c, [(.32, 48.3), (.12, 49.)], 7)

    # ---- the two red-roofed buildings inside the lower corner, half hidden by the wall.
    for i, eaves, rise, sunk_, hip in ((211655908, 21.4, 2., 4., 0.), (185751159, 16.3, 2., 4., 0.)):
        c, size, turn = seat(s.outline(i, .2))
        size = (size[0], size[1] * (1.35 if i == 211655908 else 1))
        rect = [place(c, turn, u, v) for u, v in ((-size[0] / 2, -size[1] / 2), (size[0] / 2, -size[1] / 2), (size[0] / 2, size[1] / 2), (-size[0] / 2, size[1] / 2))]
        s.walls(OLD, rect, eaves - 5, eaves)
        s.gable(('tile', (.34, .095, .045)), OLD, c, size, turn, eaves, rise, .2, hip)
        with s.only(NEAR):
            for e in (-.42, .42):
                q = place(c, turn, e * size[0], 0)
                s.box(OLD, (q[0], eaves + rise + .5, q[1]), (.9, 1.8, .9), turn, bottom=False)
        for e in (-1, 1):
            f = place((0, 0), turn, 0, e)
            for u in (-.28, .02, .3):
                q = place(c, turn, u * size[0], e * size[1] / 2)
                with s.only(NEAR):
                    s.window((q[0], eaves - 1.3, q[1]), f, (.8, 1.), surround='white')
    for (x, z), y0, y1 in ((here((2151.5, -11880.))[0], 58, 66.5), (here((2126.5, -11870.8))[0], 45, 55.5)):
        with s.only(MOST):
            s.rod('metal_white', (x, y0, z), (x, y1, z), .12, .05, 5)

    # ---- the floodlights: warm, from the foot of the walls and the banks, stronger on the harbour side.
    aim = [((2212, -11792, 13), (2174, -11846, 36), 4200), ((2178, -11806, 20), (2160, -11850, 42), 3400), ((2150, -11812, 25), (2146, -11856, 42), 3400), ((2199, -11842, 19), (2166, -11874, 49), 6000), ((2207, -11850, 21.5), (2186, -11872, 44), 2200),
           ((2112, -11846, 23), (2136, -11868, 40), 9000), ((2112, -11885, 22), (2134, -11886, 38), 9000), ((2126, -11956, 8), (2150, -11896, 46), 15000), ((2210, -11926, 9), (2172, -11886, 52), 9000),
           ((2240, -11842, 5), (2215, -11842, 16), 2200), ((2206, -11792, 7), (2208, -11815, 16), 1100), ((2141, -11869, 48.6), (2153, -11879, 55), 2200), ((2182, -11858, 35.6), (2166, -11874, 48), 2600)]
    for (x, z, y), (a, b, h), power in aim:
        raised = 2195 < x < 2208 and z < -11840          # over the bare crag to the south and east
        x, z = here((x, z))[0]
        # Clear of the rock all round it, or it burns one patch white and leaves the wall dark.
        near = [(x + 7 * i, z + 7 * j) for i in (-1, 0, 1) for j in (-1, 0, 1)]
        y = max([y] + [max(s.land(*q)[1], crag(*q)[0]) + (5.5 if raised else 3.) for q in near])
        s.flood((x, y, z), (a - s.x, max(h, y + 6.), b - s.z), power * .62, 46)
    for x, z, radius in ((2140, -11880, 48), (2180, -11850, 48), (2212, -11835, 34), (2200, -11880, 34)):
        s.leave_bare(x - s.x, z - s.z, radius)
    s.removes = ['landmark_2']
    s.sources += ['OpenStreetMap: outline 166410471, keep 270099950, ward 870242404, towers and walls named in the module', 'Photographs on Wikimedia Commons, looked at only']
    s.estimates += ['Every height: the keep 59 m above the sea, its posts to 63, the battery 47, the lower walls 29 falling to 15; read from photographs against the mapped widths', 'The rock and banks between the walls, which the drawn ground has lower', 'The side to the open sea, which no photograph shows', 'The floodlights and lit windows']
    thrift(s)
    for p in rock:
        p['tint'], p['crease'] = CRAG, 24
    return s


def pier():
    """Gorey Pier: a tall plain sea wall, its top level from the root to the bend, a roadway behind it, and the watch cabin and
    white lattice light on the head."""
    s = Site('Gorey Pier', 166412468, near=650, middle=2400)
    here = lambda x, z: (x - s.x, z - s.z)
    brown, dark, top = ('ashlar', (.43, .315, .235)), ('ashlar', (.155, .125, .10)), ('ashlar', (.47, .37, .29))
    p = [tuple(q) for q in s.outline(166412468, .1)]
    deck = lambda x, z: lerp(x + s.x, [2242, 2318, 2342, 2412], [3.5, 4.0, 6.6, 6.7])
    whole = Polygon(p)
    for levels, step in ((NEAR, 14), (AWAY, 70)):
        with s.only(levels):
            ring = clockwise(densify(p, step, True))
            tide = lambda x, z: min(2.6, deck(x, z) - .6)
            # Dark with weed below, warm brown stone above, and a worn edge of the same stone: no bright line.
            rows = [(1.0, lambda x, z: -8., dark), (.35, tide, brown), (.05, deck, top), (-.75, deck, None)]
            for (o, y, kind), (u, v, _) in zip(rows, rows[1:]):
                n = len(ring)
                P = [(q[0], h(*q), q[1]) for w, h in ((o, y), (u, v)) for q in offset_loop(ring, w)]
                s.mesh(kind, P, [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)])
            cuts = [2236, 2262, 2290, 2318, 2342, 2372, 2420] if levels == NEAR else [2236, 2318, 2342, 2420]
            for a, b in zip(cuts, cuts[1:]):
                g = whole.buffer(-.6).intersection(box(a - s.x, -200, b - s.x, 200))
                for q in getattr(g, 'geoms', [g]):
                    if q.geom_type == 'Polygon' and q.area > 1:
                        part = floor(s, ('paving', (.15, .14, .125)), q, 0., 30)
                        part['P'][:, 1] = [deck(x, z) - .012 for x, _, z in part['P']]
            # The sea wall itself, a man's height and more over the roadway, with a step to look over it from.
            sea = [here(2243.6, -11786.), here(2247.2, -11789.4), here(2342.4, -11675.9)]
            s.curtain(brown, densify(sea, {NEAR: 14, AWAY: 300}[levels]), lambda x, z: 2., 7.4, 1.5, coping=top, batter=.3)
            sea = [here(2342.4, -11675.9), here(2360.3, -11672.1), here(2391.4, -11665.4), here(2411.9, -11632.)]
            s.curtain(brown, densify(sea, {NEAR: 14, AWAY: 300}[levels]), 5.8, 7.5, .9, coping=top)
    with s.only(NEAR):
        inner = np.array([-.76, -.65]) * -1.25
        s.curtain(top, densify([tuple(np.array(here(2250., -11786.)) + inner), tuple(np.array(here(2340., -11678.7)) + inner)], 16), lambda x, z: deck(x, z) - .5, lambda x, z: deck(x, z) + .9, .9)
    s.clear(s.outline(166412468), 0)

    # ---- the cabin: a brown stone store with dark red doors, and on it the white watch room under a flat roof that oversails.
    c, turn, y = here(2376.5, -11662.6), 78., 6.7
    s.box(('rubble', (.40, .31, .24)), (c[0], y + 1.35, c[1]), (9.4, 2.7, 5.2), turn, bottom=False)
    s.box(('render', (.30, .05, .035)), (c[0], y + 2.8, c[1]), (9.9, .22, 5.7), turn)
    q = place(c, turn, 1.3, 0)
    s.box(('render', (.76, .77, .75)), (q[0], y + 4.35, q[1]), (5.4, 2.9, 4.1), turn, bottom=False)
    s.box(('render', (.70, .71, .70)), (q[0], y + 5.35, q[1]), (6.7, .16, 5.4), turn)
    for e in (-1, 1):
        f = place((0, 0), turn, 0, e)
        with s.only(NEAR):
            for u in (-3., -.4):
                g = place(c, turn, u, e * 2.6)
                s.pane(('render', (.26, .03, .025)), (g[0], y + 1.15, g[1]), f, (1.7, 2.2), .05)
        g = place(q, turn, .9, e * 2.05)
        with s.only(MOST):
            s.window((g[0], y + 4.4, g[1]), f, (2.6, 1.2), lit=80 if e > 0 else 0)
    with s.only(NEAR):                                     # the rail round its walk
        rail = [place(c, turn, u, v) for u, v in ((-4.8, -2.7), (4.8, -2.7), (4.8, 2.7), (-4.8, 2.7), (-4.8, -2.7))]
        for g, h in zip(rail, rail[1:]):
            for up in (3.4, 3.9):
                s.rod('metal_white', (g[0], y + up, g[1]), (h[0], y + up, h[1]), .04, sides=3)
            for f in (0, .5):
                k = np.array(g) * (1 - f) + np.array(h) * f
                s.rod('metal_white', (k[0], y + 2.8, k[1]), (k[0], y + 3.9, k[1]), .04, sides=3)
    with s.only(MOST):
        g = place(c, turn, -1.8, 2.9)
        s.rod('metal_white', (g[0], y, g[1]), (g[0], y + 12.5, g[1]), .13, .05, 5)
    # The lattice light, about as high as the cabin's roof, round the place the chart gives it.
    x, z = here(2403.5, -11634.8)
    corner = lambda k, h: (x + h * (1, 1, -1, -1)[k % 4], z + h * (1, -1, -1, 1)[k % 4])
    half = lambda t: 1.15 - .45 * t
    with s.only(MOST):
        for k in range(4):
            a, b = corner(k, half(0)), corner(k, half(1))
            s.rod('metal_white', (a[0], y, a[1]), (b[0], y + 5., b[1]), .08, sides=4)
        s.box('metal_white', (x, y + 5., z), (1.9, .14, 1.9))
        s.box('metal_white', (x, y + 3.7, z), (1.3, 1.5, 1.3), bottom=False)
        s.revolve(('render', (.62, .06, .04)), (x, z), [(.24, y + 5.), (.24, y + 5.9), (.02, y + 6.2)], 7, cap=False)
    with s.only(NEAR):
        for k in range(4):
            for j in range(3):
                a, b, c_, d = (corner(m, half(t)) for m, t in ((k, j / 5), (k + 1, (j + 1) / 5), (k + 1, j / 5), (k, (j + 1) / 5)))
                s.rod('metal_white', (a[0], y + j, a[1]), (b[0], y + j + 1, b[1]), .04, sides=3)
                s.rod('metal_white', (c_[0], y + j, c_[1]), (d[0], y + j + 1, d[1]), .04, sides=3)
            a, b = corner(k, .92), corner(k + 1, .92)
            s.rod('metal_white', (a[0], y + 6., a[1]), (b[0], y + 6., b[1]), .035, sides=3)
            s.rod('metal_white', (a[0], y + 5., a[1]), (a[0], y + 6., a[1]), .035, sides=3)

    # ---- the crane on the roadway just before the bend: a dark cab and a steep lattice jib.
    x, z = here(2321.5, -11697.)
    y = deck(x, z)
    s.box('metal_dark', (x, y + 1.5, z), (2.1, 3., 1.9), -50, bottom=False)
    tip, foot = np.array((x + 3.6, y + 12.6, z - 4.2)), np.array((x + .5, y + 2.6, z - .6))
    side = np.array((.76, 0, .65)) * .5
    with s.only(MOST):
        for e in (-1, 1):
            s.rod('metal_dark', tuple(foot + side * e), tuple(tip + side * e * .3), .10, sides=4)
        s.rod('metal_dark', (x - .8, y + 3., z + .9), tuple(tip), .05, sides=3)
    with s.only(NEAR):
        for k in range(7):
            a, b = foot + (tip - foot) * k / 7, foot + (tip - foot) * (k + 1) / 7
            e = 1 if k % 2 else -1
            s.rod('metal_dark', tuple(a + side * e * (1 - .1 * k)), tuple(b - side * e * (.9 - .1 * k)), .05, sides=3)
        for x, y, z in ((2254., 7.9, -11778.5), (2271.8, 8., -11756.9), (2289.6, 7.9, -11735.3), (2307.5, 7.9, -11713.7), (2325.3, 7.9, -11692.1), (2342.7, 9.3, -11672.8), (2372.1, 11.9, -11662.3), (2385.3, 11.9, -11646.3), (2403.3, 11.9, -11628.8)):
            q = here(x, z)
            s.rod('metal_dark', (q[0], deck(*q) - .2, q[1]), (q[0], y, q[1]), .09, .06, 3)
    for x, z in ((2360, -11665), (2395, -11640), (2320, -11697), (2275, -11750)):
        s.leave_bare(*here(x, z), 24)
    s.sources += ['OpenStreetMap: outline 166412468 and the harbour light 1543875445', 'Photographs on Wikimedia Commons, looked at only']
    s.estimates += ['The roadway, 3.5 m above the sea at the root and 6.7 at the head, set under the lamps already there; the sea wall 7.4 m', 'The cabin, the lattice and the crane, by eye from photographs whose dates were not found']
    return s


# The row along the quay from north to south: its map id, storeys, colour, roof, dormers, and whether a stack stands at each end.
ROW = ((507055199, 2, (.70, .71, .70), 'slate', 1, 1), (507055200, 2, (.60, .27, .27), 'tile', 2, 1), (507055202, 2, (.58, .19, .16), 'tile', 1, 0), (507055204, 3, (.58, .52, .36), 'slate', 2, 1),
       (507055205, 2, (.62, .58, .34), 'slate', 2, 1), (507055206, 2, (.62, .58, .36), 'slate', 2, 0), (507055207, 2, (.62, .57, .33), 'slate', 3, 1), (507055209, 3, (.62, .58, .42), 'slate', 1, 1),
       (507055211, 3, (.30, .43, .60), 'slate', 1, 1), (507055212, 2, (.58, .52, .44), 'slate', 1, 1), (507055213, 3, (.74, .75, .74), 'slate', 1, 1), (507055214, 3, (.10, .16, .15), 'tile', 2, 1), (507055215, 2, (.34, .27, .22), 'tile', 1, 1))


def quay():
    """The painted houses under the castle, each front its own colour, with slate and tile roofs, dormers and tall stacks."""
    s = Site('Gorey quay', [i for i, *_ in ROW], near=620, middle=2600)
    r = np.random.default_rng(3)
    for i, storeys, paint, roof, dormers, stacks in ROW:
        outline = s.outline(i, .05)
        s.clear(outline, .6)
        c, (l, w), turn = seat(outline)
        # Its ridge runs along the quay, and its front looks over the harbour.
        if abs(math.cos(math.radians(turn))) < .6:
            l, w, turn = w, l, turn + 90
        front = place((0, 0), turn, 0, 1)
        side = 1 if front[1] > 0 else -1
        front = place((0, 0), turn, 0, side)
        l = max(l, 5.) * 1.005
        g = [s.land(*q) for q in outline]
        y, eaves = max(h[1] for h in g), 0
        eaves = y + 2.75 * storeys + .5
        wall = ('render', paint)
        rect = [place(c, turn, u, v) for u, v in ((-l / 2, -w / 2), (l / 2, -w / 2), (l / 2, w / 2), (-l / 2, w / 2))]
        s.walls(wall, rect, min(h[0] for h in g) - 1., eaves)
        rise = w * .44
        slab = ('slate', (.085, .088, .098)) if roof == 'slate' else ('tile', (.23, .085, .05))
        s.gable(slab, wall, c, (l, w), turn, eaves, rise, .12)
        for e in (-1, 1) if stacks else ():
            q = place(c, turn, e * (l / 2 - .45), 0)
            s.box(('render', (.26, .23, .20)), (q[0], eaves + rise + .45, q[1]), (.8, 2.7, 1.9), turn, bottom=False)
            with s.only(NEAR):
                s.box('tile', (q[0], eaves + rise + 2.05, q[1]), (.3, .5, 1.4), turn, bottom=False)
        with s.only(NEAR):
            for k in range(dormers):
                u = (-.5 + (k + .5) / dormers) * (l - 1.4)
                q = place(c, turn, u, side * w * .29)
                s.box(('render', (.60, .60, .58)), (q[0], eaves + rise * .52, q[1]), (1.7, 1.45, w * .30), turn, bottom=False)
                with s.only(NEAR):
                    s.box(slab, (q[0], eaves + rise * .52 + .82, q[1]), (2., .2, w * .34), turn)
                    h = place(c, turn, u, side * (w * .44))
                    s.window((h[0], eaves + rise * .52 + .05, h[1]), front, (1.2, .95))
        count = max(2, round(l / 2.5))
        for floor_ in range(storeys):
            for k in range(count):
                q = place(c, turn, (-.5 + (k + .5) / count) * (l - .7), side * w / 2)
                on = r.random() < (.36 if floor_ == 0 else .10)
                with s.only(MOST if on else NEAR):
                    s.window((q[0], y + 1.75 + 2.75 * floor_, q[1]), front, (1.7, 1.9) if floor_ == 0 else (.95, 1.45), lit=r.uniform(70, 130) if on else 0, surround=('render', (.74, .74, .72)))
    s.sources += ['OpenStreetMap: the thirteen houses named in the module', 'Photographs on Wikimedia Commons, looked at only']
    s.estimates += ['Storeys, colours, dormers and stacks, by eye from photographs of several years; the houses change their paint', 'Which windows are lit']
    return s


def build():
    return [castle(), thrift(pier()), thrift(quay())]
