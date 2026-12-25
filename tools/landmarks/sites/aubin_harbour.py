"""The two granite piers of St Aubin's Harbour. The drawn ground is the harbour's bed, level up to their feet."""
import numpy as np
from shapely.geometry import LineString, Point, Polygon

from landmarks.kit import NEAR, Site
from landmarks.sites._west import DRESSED
from shapes import clockwise

SIDE = 'west'
DECK, PARAPET = 5.2, 6.3
# Corners of the mapped shore where it runs out round each pier, and the side of it that takes the sea.
NORTH = [(2136.8, -2509.), (2211.7, -2599.), (2204., -2604.9), (2128.3, -2513.7), (2123.1, -2507.4), (2131., -2499.5), (2136.8, -2499.5)]
SOUTH = [(2305., -2557.7), (2270.5, -2589.2), (2226.7, -2628.5), (2219.2, -2619.8), (2255.9, -2587.6), (2301.2, -2549.8), (2305.8, -2540.1), (2314.6, -2543.9)]
WEATHER = [[(2123.8, -2508.2), (2128.3, -2513.7), (2204., -2604.9)], [(2312.6, -2544.2), (2305., -2557.7), (2270.5, -2589.2), (2226.7, -2628.5)]]


def build():
    s = Site("St Aubin's Harbour", (2215., -2560.), near=420, middle=1700)
    here = lambda p: (p[0] - s.x, p[1] - s.z)
    for pier, side in zip((NORTH, SOUTH), WEATHER):
        p = clockwise([here(q) for q in pier])
        foot = min(s.land(*q)[0] for q in p) - 1.5
        s.prism(DRESSED, p, foot, DECK, 'paving', batter=.25)
        shape, line = Polygon(p), LineString([here(q) for q in side])
        # The parapet stands just inside the edge of the deck.
        line = max((line.parallel_offset(.75, w, join_style=2) for w in ('left', 'right')), key=lambda q: shape.contains(Point(q.interpolate(q.length / 2))))
        line = [tuple(q) for q in line.coords]
        s.curtain(DRESSED, line, DECK - .3, PARAPET, .8, coping='coping')
        with s.only(NEAR):
            edge = LineString(p + p[:1])
            for d in np.arange(9., edge.length, 17.):
                a, b = (np.array(edge.interpolate(d + e).coords[0]) for e in (-.2, .2))
                t = (b - a) / np.hypot(*(b - a))
                n = np.array([t[1], -t[0]])
                n = -n if shape.contains(Point(*(a + n))) else n
                q = (a + b) / 2 + n * .1
                s.box('timber', (q[0], (foot + DECK) / 2 + .2, q[1]), (.35, DECK - foot, .35), np.degrees(np.arctan2(t[1], t[0])), bottom=False)
    for x, z, r in ((2168., -2556., 42), (2200., -2595., 24), (2235., -2610., 34), (2280., -2570., 40)):
        s.leave_bare(*here((x, z)), r)
    s.sources += ['OpenStreetMap ways 1052712116 and 1052712117: the outlines of both piers']
    s.estimates += ['The deck 5.2 m above the sea, under the lamps already there, the parapet and the fenders']
    return [s]
