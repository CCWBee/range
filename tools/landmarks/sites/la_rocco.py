"""La Rocco Tower off St Ouen's beach: a round tower on a drum battery that is far wider than itself."""
import math

from landmarks.kit import FAR, MOST, NEAR, Site
from landmarks.sites._west import DRESSED, TAN, at, cliff, enclosure, loops, oval, unit
from landmarks.towers import round_tower

SIDE = 'west'
TOWER = 167176635


def build():
    s = Site('La Rocco Tower', TOWER)
    # The battery's wall winds in on itself, and the step where its ends pass is the way in.
    wall = [(math.cos(math.tau * i / 28 + 3.9) * (17.2 - 1.9 * i / 27), math.sin(math.tau * i / 28 + 3.9) * (17.2 - 1.9 * i / 27)) for i in range(28)]
    deck, crest = 8.8, 10.3
    enclosure(s, DRESSED, wall, -9, crest, deck, 1.3, batter=.7)
    with s.only(MOST):
        round_tower(s, (0, 0), deck, 12.4, 4.95, 4.45, sunk=deck - .3, seaward=90, boxes=0, surface=TAN, door=None, loops=(), sides=22)
        s.pane('dark', at((0, 0), 250, 4.85, deck + 1.6), unit(250), (1.05, 2.), .07)
        # Three wide boxes that all but join into a collar.
        for i in range(3):
            a = 90 + i * 120
            s.revolve(TAN, (0, 0), [(4.4, 18.9), (5.2, 19.3), (5.2, 21.22), (3.98, 21.22)], 7, a - 32, 64, cap=False)
            for e in (-32, 32):
                p, q, r, t = at((0, 0), a + e, 4.4, 18.9), at((0, 0), a + e, 5.2, 19.3), at((0, 0), a + e, 5.2, 21.22), at((0, 0), a + e, 3.98, 21.22)
                s.mesh(TAN, [p, q, r, t], [(0, 1, 2, 3) if e > 0 else (3, 2, 1, 0)])
            for e in (-24, -8, 8, 24):
                s.box(DRESSED, at((0, 0), a + e, 4.75, 18.75), (.7, .6, .35), a + e)
            with s.only(NEAR):
                for e in (-14, 14):
                    s.pane('dark', at((0, 0), a + e, 5.2, 20.3), unit(a + e), (.4, .5), .1)
    loops(s, (0, 0), deck, 12.4, 4.95, 4.45, (.32, .55), 11)
    with s.only(FAR):
        s.revolve(TAN, (0, 0), [(4.95, deck), (4.5, 18.9), (5.1, 19.3), (5.1, 21.3)], 10)
    # The rock stands highest against the landward side. It keeps to the footing: the bay round it is sand.
    cliff(s, oval((-7, -9.5), 19, 11, 35, 26, .07), lambda x, z: 5.6 - .09 * abs(x + 9), 1.5, -7., 1., 5)
    s.clear(s.outline(TOWER), 6)
    s.leave_bare(0, 0, 26)
    s.sources += ['OpenStreetMap way 167176635: the tower, 12 m across', 'Photographs on Wikimedia Commons, looked at only: the battery is three and a half times as wide as the tower, which stands close to its middle, and rock rises against its landward side']
    s.estimates += ['Battery 40 m across, its deck 8.8 m and its parapet 10.3 m above the sea', 'Top of the tower 21.2 m above the sea']
    return [s]
