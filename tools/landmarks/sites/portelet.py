"""Portelet Tower, a small drum on the crown of a humped islet: grass over its top, broken red rock below."""
import numpy as np

from landmarks.kit import FAR, MOST, NEAR, Site
from landmarks.sites._rock import joints, outcrop, ragged
from landmarks.sites._west import at
from landmarks.towers import martello

SIDE = 'west'
TOWER = 166663089
STONE, RIM = ('ashlar', (.64, .47, .33)), ('ashlar', (.40, .30, .16))
ROCK, GRASS = ('rock', (1., .70, .55)), ('turf', (.13, .165, .055))


def islet(x, z):
    """From the tower, x to the south and z to the west: a long slope to the west that ends in a tail of ledges, a short steep one to the
    east, and a broken cliff below the grass all round."""
    e = np.hypot(x / np.where(x > 0, 20., 24.), z / np.where(z > 0, 29., 19.5)) + .09 * ragged(x, z, 3, 8.)
    rock = e + .26 * (joints(x, z, 6., 21, 62.)[0] - .5)          # whole blocks stand out of the cliff or have gone from it
    dome = 16.2 - 2.6 * e - 4.6 * e ** 2 - .8 * np.maximum(0, x / 21)
    steep = np.where(z > 6, 19., 34.)
    fall = steep * np.minimum(np.maximum(0, rock - .97), .13) + steep * .3 * np.clip(rock - 1.10, 0, .12) + steep * np.maximum(0, rock - 1.22)
    h = dome - fall
    tail = 5.6 - .16 * np.maximum(0, z - 24) - .38 * np.maximum(0, abs(x + 2 - .2 * z) - 7) - 3. * np.maximum(0, 14 - z)
    return np.maximum(h, tail), np.clip((np.hypot(x, z) - 4.5) / 9, 0, 1)


def grassy(x, z, h, up):
    """Down to a third of the way from the top on the side of the sea, further on the side of the land."""
    return (h > np.where(x < 0, 8.6, 11.2) + 1.9 * ragged(x, z, 9, 6.)) & (up > .52)


def build():
    s = Site('Portelet Tower', TOWER, near=420, middle=1700)
    base, foot = 15.9, 3.75
    for level, step, rough in ((NEAR, 2.1, 1.), ('m', 3.7, 1.), (FAR, 7.5, .9)):
        outcrop(s, (-36, -34, 32, 50), islet, step, 8, rough, ROCK, grassy, GRASS, level, sizes=((8., 3.4), (3.4, 1.5)), turn=62.)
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
    s.sources += ['OpenStreetMap way 166663089: 8.8 m across, 5.2 m high; way 2957293: the shore of the islet', 'Photographs on Wikimedia Commons, looked at only: a hump of broken red-brown rock with grass over its upper part, long-sloped to one side, joined to the beach at low water']
    s.estimates += ['The foot of the tower 15.9 m above the sea and the islet about 60 m wide at its steep part, from the photograph taken square on from the sea']
    return [s]
