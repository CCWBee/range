"""St Aubin's Fort on its islet in the bay: a bastioned curtain round a square keep, the bunkers against its landward side,
and the pier that shelters the harbour."""
import math

from landmarks.kit import ALL, FAR, MOST, NEAR, Site, mapped
from landmarks.sites._west import CONCRETE, DRESSED, TAN, TURF, enclosure, turned, unit

SIDE = 'west'
FORT, BUNKERS = 179257893, (296679994, 296680244)
STONE = ('rubble', (.53, .425, .36))


def build():
    s = Site("St Aubin's Fort", FORT)
    here = lambda p: (p[0] - s.x, p[1] - s.z)
    o = s.outline(FORT, .6)
    ward, crest = 9.7, 12.6
    enclosure(s, STONE, o, s.foot(o), crest, ward, 1.3, batter=.5)
    s.clear(o, 3)

    # The keep is square, its sides laid with the seaward curtain, with boxes on brackets below the parapet.
    k, turn, half, top = here((2499.5, -2933.)), 10., 5., 21.6
    keep = turned(k, (2 * half, 2 * half), turn)
    enclosure(s, STONE, keep, ward - .4, top, top - 1.3, .9, batter=.35)
    with s.only(MOST):
        for side, places in ((0, (0.,)), (90, (-2.8, 0., 2.8)), (180, (0.,)), (270, (-2.8, 0., 2.8))):
            (nx, nz), (tx, tz) = unit(turn + side), unit(turn + side + 90)
            for u in places:
                d = half - .1
                x, z = k[0] + nx * d + tx * u, k[1] + nz * d + tz * u
                s.box(STONE, (x, top - 1.35, z), (1.1, 1.7, 1.5), turn + side)
                with s.only(NEAR):
                    for e in (-.55, .55):
                        s.box(DRESSED, (x - nx * .1 + tx * e, top - 2.5, z - nz * .1 + tz * e), (.75, .7, .3), turn + side)
        for side, u, y, lit in ((90, 1.6, 14.6, 70), (180, -1.4, 14.4, 55), (270, -1.8, 14.6, 0), (0, 1.2, 14.4, 0), (90, -1.8, 17.4, 0), (270, 1.6, 17.4, 40)):
            (nx, nz), (tx, tz) = unit(turn + side), unit(turn + side + 90)
            d = half - .35 * (y - ward) / (top - ward)
            s.window((k[0] + nx * d + tx * u, y, k[1] + nz * d + tz * u), (nx, nz), (.8, 1.1), lit)
    s.rod('metal_white', (k[0] + 2, top - 1.3, k[1] - 1), (k[0] + 2, top + 5.4, k[1] - 1), .09, .05)

    # Barracks along the landward curtain, low enough to be hidden from the sea.
    c = here((2507.4, -2941.4))
    with s.only(MOST):
        s.prism(TAN, turned(c, (9.2, 4.8), 10.), ward - .3, ward + 2.6)
        s.gable('slate', TAN, c, (9.2, 4.8), 10., ward + 2.6, 1.7)
        for u in (-4.1, 4.1):
            (cx, cz) = unit(10.)
            s.box(TAN, (c[0] + cx * u, ward + 4.7, c[1] + cz * u), (.9, 1.5, .8), 10.)

    # The gun house and its neighbour, sunk against the wall under turf.
    for i, high in zip(BUNKERS, (4.6, 3.4)):
        b = [here(p) for p in mapped()[i]][:-1]
        s.clear(b, 3)
        mean = sum(s.land(*p)[1] for p in b) / len(b)
        low = min(s.land(*p)[0] for p in b) - 1.5
        s.prism(('concrete', (.20, .19, .175)), b, low, mean + high - 1.6, TURF, batter=.1)
    x, z = here((2473.2, -2961.4))
    with s.only(MOST):
        s.pane('dark', (x, 9.6, z), unit(172), (2.6, .9), .12)

    # The quay under the landward wall, and the arm that runs out from it.
    quay = [here(p) for p in ((2455.5, -2872.), (2465.9, -2888.1), (2477.1, -2899.5), (2471.4, -2910.), (2480.3, -2915.4), (2474.9, -2924.1), (2465.6, -2927.3), (2474.8, -2932.8), (2480.8, -2950.3), (2482.2, -2954.2), (2473.1, -2959.1), (2473.5, -2963.6), (2483.5, -2972.5),
                              (2475.1, -2986.8), (2464.3, -3005.1), (2458., -2997.4), (2457.6, -2977.6), (2450.1, -2939.), (2438.9, -2879.4), (2444., -2863.5))]
    arm = [here(p) for p in ((2464.3, -3005.1), (2462.5, -3006.6), (2422.6, -3008.6), (2391.2, -3003.9), (2383.8, -3002.7), (2382.9, -2988.2), (2407.2, -2993.), (2411.4, -2997.6), (2458., -2997.4))]
    s.prism(DRESSED, quay, -6, 8.8, 'paving', batter=.3)
    s.prism(DRESSED, arm, -8, 7.4, 'paving', batter=.3)
    outer = [here(p) for p in ((2463., -3005.8), (2422.6, -3008.), (2391.2, -3003.3), (2384.5, -3002.1))]
    s.curtain(DRESSED, outer, 7.3, 8.6, .8)
    for x, z, y in ((2459., -2984., 8.7), (2392., -2996., 7.3)):
        p = here((x, z))
        s.rod('metal_dark', (p[0], y, p[1]), (p[0], y + 3.8, p[1]), .08, .06)
        with s.only(MOST):
            s.box('lantern', (p[0], y + 4, p[1]), (.35, .45, .35))['glow'] = 1.
        s.lamp((p[0], y + 4, p[1]), 160)
    s.leave_bare(-2, -2, 48)
    for x, z, r in ((2425., -3000., 48), (2458., -2884., 34), (2458., -2935., 34), (2468., -2985., 34)):
        s.leave_bare(*here((x, z)), r)
    s.removes = ['landmark_0']
    s.sources += ['OpenStreetMap ways 179257893, 296679994, 296680244, 296680245: outlines', 'States of Jersey historic environment record BR0348: gun tower of 1542, curtain of the 1730s',
                  'Photographs on Wikimedia Commons, looked at only: the keep is square, with three boxes on its long faces']
    s.estimates += ['All heights: ward 9.7 m, curtain 12.6 m, keep 21.6 m above the sea', 'Keep 11.8 m square, from its proportion to the curtain', 'Which windows are lit, and the two lamps on the pier']
    return [s]
