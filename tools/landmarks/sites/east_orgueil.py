"""Mont Orgueil on its crag over Gorey, and the pier under it."""
import math

import numpy as np
from shapely.geometry import LineString, Point, Polygon, box

from landmarks.kit import FAR, MOST, NEAR, SEA, Site
from landmarks.sites._east_shared import AWAY, densify, floor, heights, place, plain_wall, seat, simpler, teeth, thrift
from shapes import clockwise, offset_loop

SIDE = 'east'
lerp = lambda v, a, b: float(np.interp(v, a, b))


def ragged(s, surface, line, y, thick, height=1.15, width=2.6, gap=3.6, closed=False, levels=NEAR):
    with s.only(levels):
        s.merlons(surface, line, y, thick, height, width, gap, closed)


def castle():
    s = Site('Mont Orgueil', 166410471, near=750, middle=3400)
    X = lambda x: x + s.x                                      # back to the map's own north and south
    full = s.outline(166410471, .35)
    whole = Polygon(full).buffer(0)
    keep = Polygon(s.outline(270099950, .4)).buffer(0)
    hall = Polygon(s.outline(870242402, .4)).buffer(0)
    ward = Polygon(s.outline(870242404, .4)).buffer(0)
    here = lambda pts: [(x - s.x, z - s.z) for x, z in pts]
    # The high part: the grand battery that looks to the land, the middle ward and all that stands on it.
    battery = whole.intersection(Polygon(here([(2110, -11860), (2150, -11846), (2151, -11862), (2160, -11898), (2150, -11915), (2110, -11915)])))
    high = keep.union(hall).union(ward).union(battery).buffer(1.2).buffer(-1.2).intersection(whole)
    high = max(getattr(high, 'geoms', [high]), key=lambda g: g.area)
    s.clear(full, 14)                                          # the walls and the crag under them

    # ---- the wards step down from north to south, and so does the crest of the outer wall.
    low = lambda x: lerp(X(x), [2140, 2160, 2180, 2197, 2206, 2230], [33.5, 30., 26.5, 23., 17.5, 14.5])
    rim = whole.exterior

    def crag(x, z):
        p = Point(x, z)
        up = p.distance(high)
        if whole.contains(p):
            edge = p.distance(rim)
            if up == 0:
                return 34.5, .2
            slope = 36. - 1.55 * up
            return min(max(low(x) - 3.0, slope), low(x) - 2.2 + 1.9 * edge), min(1., .15 + max(0, slope - low(x) + 3) / 6)
        out = p.distance(whole)
        # Outside: green banks to the land, and rock where it drops to the sea.
        foot = max(low(x) - 9.5, 33.5 - 1.5 * up)
        steep = 1.0 if z > -30 and x < 40 else 1.5
        return foot - steep * out - .012 * out * out, min(1., .25 + out / 9)
    x0, z0, x1, z1 = whole.buffer(26).bounds
    green = lambda x, z, up, y: y > 5 and (up > .60 if z > -25 else up > .80)
    inside = whole.buffer(-7)                                  # far off a face is wide, and grass on one half outside the wall stands out as a wedge
    heights(s, crag, (x0, z0, x1, z1), 3.5, 1.15, 21, green, levels=NEAR)
    heights(s, crag, (x0, z0, x1, z1), 12.5, .7, 21, lambda x, z, up, y: green(x, z, up, y) and inside.contains(Point(x, z)), levels=AWAY)

    # ---- the outer wall, higher where it is the battery's own.
    def runs(ring):
        """The outline in pieces, by whether each stretch belongs to the high part."""
        n = len(ring)
        up = [Point((ring[i][0] + ring[(i + 1) % n][0]) / 2, (ring[i][1] + ring[(i + 1) % n][1]) / 2).distance(high) < 1.5 for i in range(n)]
        at = next(i for i in range(n) if up[i] != up[i - 1])
        out = []
        for k in range(n):
            i = (at + k) % n
            if not out or out[-1][0] != up[i]:
                out.append((up[i], [ring[i]]))
            out[-1][1].append(ring[(i + 1) % n])
        return out
    # The battery's wall is level; round the keep the outer wall is the keep's own foot.
    tall = lambda x, z: 47.5 if X(x) < 2156 else lerp(X(x), [2156, 2166, 2192], [46., 42., 38.])
    foot = lambda x, z: s.land(x, z)[0] - 1.5 if s.land(x, z)[0] > 12 else max(s.land(x, z)[0] - 1.5, -2.)
    for levels, step, tolerance in ((NEAR, 11, .7), (AWAY, 30, 1.6)):
        for up, line in runs(densify(simpler(full, tolerance), step, True)):
            base = (lambda x, z: max(foot(x, z), 22.)) if up else foot
            with s.only(levels):
                s.curtain('rubble_pink', line, base, tall if up else (lambda x, z: low(x)), 1.7 if up else 1.4, coping='granite', batter=1.1 if up else .5)
            if levels == NEAR:
                ragged(s, 'rubble_pink', line, tall if up else (lambda x, z: low(x)), 1.2)
            else:
                teeth(s, 'rubble_pink', line, tall if up else (lambda x, z: low(x)), 1.3)
    with s.only(NEAR):
        floor(s, 'turf', battery.buffer(-1), 45.2, 12)
        floor(s, 'paving', ward.difference(keep.buffer(.5)).difference(hall.buffer(.5)), 41.5, 14)
    with s.only(AWAY):
        floor(s, 'turf', battery.buffer(-.5), 45.2, 40)
        floor(s, 'paving', ward.difference(keep.buffer(.5)), 41.5, 40)

    # ---- the middle ward's wall, facing the harbour over bare rock.
    line = [q for q in s.line(870242404)]
    for levels, step in ((NEAR, 7), (AWAY, 40)):
        with s.only(levels):
            s.curtain('rubble_pink', densify([tuple(q) for q in LineString(line).simplify(.6 if levels == NEAR else 1.5).coords], step), 27., lambda x, z: 44.8, 1.6, coping='granite', batter=1.2)
    ragged(s, 'rubble_pink', line, 44.8, 1.1)

    # ---- the keep: one tall mass of stone, its western end the great round front of the Somerset Tower.
    split = Polygon(here([(2130, -11930), (2130, -11860), (2169.5, -11860), (2169.5, -11930)]))
    front, back = keep.intersection(split), keep.difference(split)
    front, back = (max(getattr(g, 'geoms', [g]), key=lambda q: q.area) for g in (front, back))
    for part, top, seed in ((front, 59.0, 1), (back, 55.0, 2)):
        ring = simpler([tuple(q) for q in part.exterior.coords[:-1]], .5)
        with s.only(NEAR):
            plain_wall(s, 'rubble_pink', densify(simpler(ring, .6), 10, True), 31., top, 1.4, 'granite', .35, (.35, .7, 1.))
        with s.only(AWAY):
            plain_wall(s, 'rubble_pink', simpler(ring, 1.2), 31., top, 1.5, 'granite', .35, (.55, 1.))
        ragged(s, 'rubble_pink', ring, top, .9, 1.2, 2.3, 2.7, True, NEAR)
        teeth(s, 'rubble_pink', simpler(ring, 1.2), top, 1.2, closed=True)
        floor(s, 'paving', part.buffer(-.4), top - 1.5, 15)
        # Windows of three floors, few of them lit.
        r = np.random.default_rng(seed + 40)
        edge = LineString(ring + ring[:1])
        for d in np.arange(3, edge.length, 6.5):
            a, b = np.array(edge.interpolate(d - .4).coords[0]), np.array(edge.interpolate(d + .4).coords[0])
            t = (b - a) / max(1e-6, np.hypot(*(b - a)))
            m, n = (a + b) / 2, np.array([t[1], -t[0]])
            n = -n if part.contains(Point(*(m + n * .5))) else n
            if keep.contains(Point(*(m + n * 1.5))):
                continue
            for y in (45.5, 49.5, 53.2):
                if y < top - 3 and r.random() < .7:
                    on = r.random() < .22
                    with s.only(MOST if on else NEAR):
                        s.window((m[0] + n[0] * 1.02, y, m[1] + n[1] * 1.02), n, (.9, 1.3), lit=r.uniform(70, 120) if on else 0, surround='coping')
    # Round stair heads and the wartime observation posts on the top.
    for i, r, y0, y1 in ((870242410, 1.75, 56., 62.6), (870242411, 1.75, 52., 61.4), (270099945, 1.7, 52., 60.2)):
        c = seat(s.outline(i, .1))[0]
        s.revolve('rubble_pink', c, [(r, y0), (r, y1)], 10, cap=False)
        s.revolve('granite', c, [(r + .3, y1 - .1), (r + .3, y1 + .6)], 10)
        with s.only(NEAR):
            for a in range(5):
                b = a * math.tau / 5
                s.pane('dark', (c[0] + r * math.cos(b), y1 - 1., c[1] + r * math.sin(b)), (math.cos(b), math.sin(b)), (.9, .4), .06)
    # The great hall's walls, roofless but for the slate over its broad end, and a corner tower by it.
    ring = simpler([tuple(q) for q in hall.exterior.coords[:-1]], .5)
    with s.only(NEAR):
        s.curtain('rubble_pink', densify(ring, 9, True), 31., lambda x, z: 50.5 + (1.6 if (int(x * .4) + int(z * .4)) % 3 == 0 else 0), 1.2, closed=True, coping='granite', batter=.3)
        floor(s, 'paving', hall.buffer(-.3), 47.5, 12)
    with s.only(AWAY):
        s.prism('rubble_pink', offset_loop(clockwise(simpler(ring, 1.5)), 1.1), 31., 50.5)
    c, size, turn = seat(here([(2162, -11864), (2170, -11859), (2180, -11878), (2172, -11883)]))
    s.gable('slate', 'rubble_pink', c, (size[0] * .8, size[1] * .8), turn, 50.6, 3.2, .1)

    # ---- round towers on the lower walls.
    for i, r, y1 in ((870242414, 3.1, 33.), (870242408, 2.6, 18.2), (870242409, 2.6, 18.2), (870242400, 4.4, 36.)):
        c = seat(s.outline(i, .1))[0]
        y0 = min(s.land(c[0] + r * a, c[1] + r * b)[0] for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))) - 1.5
        s.revolve('rubble_pink', c, [(r + .5, y0), (r, y1), (r - .7, y1), (r - .7, y1 - 1.2)], 11, cap=False)
        s.revolve('paving', c, [(r - .6, y1 - 1.2), (.01, y1 - 1.2)], 14, cap=False)
    # The bastion at the seaward end of the battery.
    p = s.outline(870242412, .2)
    with s.only(NEAR):
        s.curtain('rubble_pink', p, s.foot(p), 41.5, 1.4, closed=True, coping='granite', batter=1.)
    with s.only(AWAY):
        s.prism('rubble_pink', offset_loop(clockwise(p), 1.3), s.foot(p), 41.5)
    s.lid('turf', p, 39.5)
    # The lower wards' cross walls, and their two low buildings.
    with s.only(NEAR):
        for i, y in ((211657067, 3.6), (211657068, 3.6), (270099949, 3.2), (870242407, 3.4)):
            q = s.line(i)
            s.curtain('rubble_pink', densify(q, 9), lambda x, z: min(crag(x, z)[0], low(x)) - 2.5, lambda x, z, y=y: max(crag(x, z)[0] - .5, low(x) - 3) + y, 1.2, coping='granite')
    for i in (211655908, 185751159):
        c, size, turn = seat(s.outline(i, .2))
        y = max(crag(*c)[0], s.land(*c)[1])
        rect = [place(c, turn, u, v) for u, v in ((-size[0] / 2, -size[1] / 2), (size[0] / 2, -size[1] / 2), (size[0] / 2, size[1] / 2), (-size[0] / 2, size[1] / 2))]
        s.walls('rubble_pink', rect, y - 3, y + 3.4)
        s.gable('tile', 'rubble_pink', c, size, turn, y + 3.4, 1.8, .15)
    for (x, z), y0, y1 in ((here([(2151., -11879.)])[0], 57, 67.5), (here([(2126.5, -11871.)])[0], 45, 55.)):
        with s.only(MOST):
            s.rod('metal_white', (x, y0, z), (x, y1, z), .12, .05, 5)

    # ---- the floodlights: warm, from the foot of the walls and the banks, stronger on the harbour side.
    aim = [((2212, -11792, 13), (2174, -11846, 36), 4200), ((2178, -11806, 20), (2160, -11850, 42), 3000), ((2150, -11812, 25), (2140, -11856, 40), 3400), ((2231, -11817, 14), (2186, -11862, 43), 2600),
           ((2112, -11846, 23), (2136, -11868, 40), 9000), ((2112, -11885, 22), (2134, -11886, 38), 9000), ((2136, -11934, 8), (2150, -11904, 38), 11000), ((2196, -11906, 9), (2172, -11888, 42), 12000),
           ((2240, -11842, 5), (2215, -11842, 16), 2200), ((2206, -11792, 7), (2208, -11815, 16), 1100), ((2160, -11862, 43), (2160, -11876, 52), 3000), ((2184, -11858, 42), (2180, -11880, 50), 2000), ((2199, -11838, 27), (2174, -11868, 46), 7000)]
    for (x, z, y), (a, b, h), power in aim:
        g = s.land(x - s.x, z - s.z)[1]
        s.flood((x - s.x, max(y, g + 1.5), z - s.z), (a - s.x, h, b - s.z), power * .62, 58)
    for x, z, r in ((2140, -11880, 48), (2180, -11850, 48), (2212, -11835, 34), (2200, -11880, 34)):
        s.leave_bare(x - s.x, z - s.z, r)
    s.removes = ['landmark_2']
    s.sources += ['OpenStreetMap: outline 166410471, keep 270099950, hall 870242402, ward 870242404, towers and walls named in the module', 'Photographs on Wikimedia Commons, looked at only']
    s.estimates += ['Every height: the keep 59 m above the sea, its posts to 63, the battery 47.5, the outer wall 33 falling to 14', 'The crag, which the drawn ground does not have', 'The floodlights and lit windows']
    return s


def pier():
    s = Site('Gorey Pier', 166412468, near=600, middle=2400)
    here = lambda x, z: (x - s.x, z - s.z)
    full = s.outline(166412468, .1)
    deck = lambda x, z: lerp(x + s.x, [2242, 2318, 2342, 2412], [3.5, 4.0, 6.6, 6.7])
    p = [tuple(q) for q in full]
    for levels, step in ((NEAR, 16), (AWAY, 70)):
        with s.only(levels):
            ring = densify(p, step, True)
            plain_wall(s, 'granite_pink', ring, -7.5, deck, .9, 'coping', .5, (.6, 1.) if levels == NEAR else (1.,))
            # The deck follows its slope, so it is laid in strips across.
            whole = Polygon(ring)
            cuts = [2236, 2262, 2290, 2318, 2342, 2372, 2420] if levels == NEAR else [2236, 2318, 2342, 2420]
            for a, b in zip(cuts, cuts[1:]):
                g = whole.intersection(box(a - s.x, -200, b - s.x, 200))
                for q in getattr(g, 'geoms', [g]):
                    if q.geom_type == 'Polygon' and q.area > 1:
                        part = floor(s, 'paving', q, 0., 30)
                        part['P'][:, 1] = [deck(x, z) + .02 for x, _, z in part['P']]
            # A parapet along the side that takes the sea.
            sea = [here(2246.8, -11789.5), here(2342.7, -11675.6), here(2360.3, -11671.8), here(2391.6, -11665.1), here(2411.4, -11633.)]
            sea = densify(sea, {NEAR: 22, AWAY: 300}[levels])
            s.curtain('granite_pink', sea, lambda x, z: deck(x, z) - 1, lambda x, z: deck(x, z) + 1.5, .9, coping='coping')
    # The harbour office at the head, white over brown stone, and the low white frame of the pierhead light, which the page already shows 8 m above the sea.
    s.clear(s.outline(166412468), 0)
    c, turn = here(2373., -11664.6), 78.
    s.box('rubble_pink', (c[0], 8.1, c[1]), (10, 3., 5.), turn, bottom=False)
    s.box('white', (c[0], 11., c[1]), (10.6, 2.8, 5.6), turn)
    s.box('metal_grey', (c[0], 12.5, c[1]), (11.2, .3, 6.2), turn)
    f = place((0, 0), turn, 0, 1)
    for u in (-3, 0, 3):
        q = place(c, turn, u, 2.8)
        s.window((q[0], 11.2, q[1]), f, (2.2, 1.2), lit=70 if u else 0)
    x, z = here(2403.5, -11634.8)
    with s.only(MOST):
        for a, b in ((-.9, -.9), (.9, -.9), (.9, .9), (-.9, .9)):
            s.rod('metal_white', (x + a, 6.5, z + b), (x + a * .6, 8.3, z + b * .6), .1, sides=4)
    s.box('metal_white', (x, 8.5, z), (1.5, .3, 1.5))
    with s.only(NEAR):
        for x, y, z in ((2254., 7.9, -11778.5), (2271.8, 8., -11756.9), (2289.6, 7.9, -11735.3), (2307.5, 7.9, -11713.7), (2325.3, 7.9, -11692.1), (2342.7, 9.3, -11672.8), (2372.1, 11.9, -11662.3), (2385.3, 11.9, -11646.3), (2403.3, 11.9, -11628.8)):
            q = here(x, z)
            s.rod('metal_dark', (q[0], deck(*q) - .2, q[1]), (q[0], y, q[1]), .09, .06, 3)
    for x, z in ((2360, -11665), (2395, -11640), (2320, -11697), (2275, -11750)):
        s.leave_bare(*here(x, z), 24)
    s.sources += ['OpenStreetMap: outline 166412468 and the harbour light 1543875445']
    s.estimates += ['The deck, 3.5 m above the sea at the root and 6.7 at the head, set clear of the drawn rock and under the lamps already there', 'The office and the light']
    return s


def build():
    return [thrift(castle()), thrift(pier())]
