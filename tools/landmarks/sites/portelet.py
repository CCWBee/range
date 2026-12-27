"""Portelet Tower, a small drum on the crown of a humped islet: bare jointed rock, with grass only about the tower."""
import math

from shapely.geometry import Point, Polygon

from landmarks.kit import FAR, MOST, NEAR, Site
from landmarks.sites._west import at, crag
from landmarks.towers import martello

SIDE = 'west'
TOWER = 166663089
STONE, RIM = ('ashlar', (.64, .47, .33)), ('ashlar', (.40, .30, .16))
ROCK, GRASS = ('rock', (.98, .80, .67)), ('turf', (.15, .165, .06))
# The steep part, and round it the low skirt out to the mapped shore; from the tower, x to the south and z to the west.
STEEP = Polygon([(-25, -13), (-20, -22), (-9, -27), (3, -26), (11, -20), (15, -9), (15.5, 3), (13, 14), (6, 23), (-4, 27), (-14, 23), (-22, 13), (-26, 0)])
SHORE = [(-31, -29), (-20, -32), (-3, -30), (11, -24), (20, -15), (26, -2), (25, 10), (21, 21), (16, 30), (3, 34), (-8, 32), (-22, 28), (-27, 16), (-30, 4), (-29, -12)]


def hump(x, z):
    """A long slope to the west, a shorter and steeper one to the east, cliffs at the edge."""
    p = Point(x, z)
    edge = STEEP.exterior.distance(p) * (1 if STEEP.contains(p) else -1)
    crown = 15.8 - .0095 * x * x - (.0122 if z > 0 else .0155) * z * z - .035 * max(0., x)
    low = 1.7 + .5 * math.sin(x * .35) * math.cos(z * .28)
    return low if edge < 0 else max(low, min(crown, low + 2.3 * edge))


def build():
    s = Site('Portelet Tower', TOWER, near=420, middle=1700)
    base, foot = 15.3, 3.75
    for level, step in ((NEAR, 2.5), ('m', 6.), (FAR, 9.)):
        with s.only(level):
            crag(s, SHORE, hump, 1.2, -3., step, .85, 8, ROCK)
    # Grass and scrub on the crown and down the landward side, breaking into the rock at its edge.
    crown = [(6, -2), (5, 7), (0, 13), (-8, 17), (-14, 14), (-19, 8), (-23, 0), (-20, -9), (-14, -17), (-6, -18), (0, -12), (5, -8)]
    for level, step, over in ((NEAR, 2., .6), ('m', 4.8, .9), (FAR, 7., .9)):
        with s.only(level):
            crag(s, crown, lambda x, z: hump(x, z) + over + .3, 3., 8., step, .42, 4, GRASS)
    land = 200.
    martello(s, (0, 0), base, 6.1, foot, foot * .94, base - 3., STONE, [(35., 2.1, .75, .85)], (land, 1.9, .75, 1.5), .78, 28, RIM, walk=2.4)
    # Ivy up one side, and the scrub against the wall.
    ivy = [(-26, 0.), (-22, 1.6), (-12, 2.8), (-4, 2.3), (3, 4.6), (8, 6.1), (13, 5.9), (13, 3.4), (19, 1.8), (23, 0.)]
    with s.only(MOST):
        wall = lambda a, y: at((0, 0), 95 + a * 1.5, foot * (1 - .06 * y / 6.1) + .14, base + y)
        P = [wall(0, 1.4)] + [wall(a, y) for a, y in ivy]
        s.mesh(('turf', (.085, .13, .045)), P, [(0, i, i + 1) for i in range(1, len(ivy))])
    s.clear(s.outline(TOWER), 3)
    s.leave_bare(0, 0, 32)
    s.sources += ['OpenStreetMap way 166663089: 8.8 m across, 5.2 m high; way 2957293: the shore of the islet', 'Photographs on Wikimedia Commons, looked at only: a hump of bare orange rock with grass on its crown, long-sloped to one side, joined to the beach at low water']
    s.estimates += ['The foot of the tower 15.3 m above the sea and the islet 58 m wide at its steep part, from the photograph taken square on from the sea']
    return [s]
