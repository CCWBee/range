"""St Brelade's Church above its beach, with the Fishermen's Chapel beside it."""
from landmarks.kit import FAR, MOST, NEAR, Site
from landmarks.sites._west import DRESSED, TAN, at, unit

SIDE = 'west'
CHURCH, CHAPEL = 179641690, 179641695
STONE, ROOF = ('rubble', (.44, .345, .265)), ('tile', (.135, .085, .065))


def hall(s, centre, size, turn, low, eaves, rise):
    s.box(STONE, (centre[0], (low + eaves) / 2, centre[1]), (size[0], eaves - low, size[1]), turn, bottom=False)
    s.gable(ROOF, STONE, centre, size, turn, eaves, rise, lap=.06)


def build():
    s = Site("St Brelade's Church", [CHURCH, CHAPEL])
    here = lambda x, z: (x - s.x, z - s.z)
    o = s.outline(CHURCH)
    g = [s.land(*p) for p in o]
    low, floor = min(a for a, _ in g) - 1.5, sorted(b for _, b in g)[len(g) // 2]
    turn = 91.5
    # Two roofs side by side, east to west: the nave with the tower on it, and the aisle.
    hall(s, here(2200.9, -364.6), (26.6, 6.3), turn, low, floor + 4.4, 4.5)
    hall(s, here(2195.1, -366.6), (23., 5.8), turn, low, floor + 4., 4.)
    hall(s, here(2204.6, -369.2), (5.6, 4.3), 1.5, low, floor + 4., 3.1)
    # The saddleback tower and its stair.
    t = here(2200.9, -368.6)
    s.box(STONE, (t[0], floor + 5.2, t[1]), (5.2, 10.8, 5.4), turn, bottom=False)
    s.gable(ROOF, STONE, t, (5.2, 5.4), turn, floor + 10.6, 3.8, lap=.06)
    c = here(2203.8, -365.4)
    s.revolve(STONE, c, [(1.2, low), (1.2, floor + 10.9)], 14, cap=False)
    s.revolve(ROOF, c, [(1.42, floor + 10.8), (.03, floor + 13.1)], 14, cap=False)
    with s.only(MOST):
        for i, z in enumerate((-377., -373.6, -361.4, -357.6, -354.)):
            s.window((*[here(2204.06, z)[0], floor + 2.5], here(0, z)[1]), (1, -.03), (1.1, 2.2), 60 if i in (0, 2) else 0)
            if i < 4:
                s.window((here(2192.2, 0)[0], floor + 2.5, here(0, z)[1]), (-1, .03), (1., 1.9), 0)
        for x, y in ((2200.6, 3.4), (2194.9, 3.)):
            s.window((here(x, 0)[0], floor + y, here(0, -377.95 if x > 2198 else -378.15)[1]), (.03, -1), (1.7, 3.), 70 if x > 2198 else 0)
        p = here(2207.42, -369.1)
        s.pane('dark', (p[0], floor + 1.3, p[1]), (1, 0), (1.7, 2.5), .06)

    b = s.outline(CHAPEL)
    s.clear(o, 1)
    s.clear(b, 1)
    g = [s.land(*p) for p in b]
    low, floor = min(a for a, _ in g) - 1.5, max(h for _, h in g)
    c = here(2211.4, -378.)
    hall(s, c, (12.2, 5.5), 91.5, low, floor + 3.2, 3.6)
    with s.only(MOST):
        for z in (-381.5, -375.):
            for x, n in ((2214.2, 1), (2208.6, -1)):
                p = here(x, z)
                s.pane('dark', (p[0], floor + 1.7, p[1]), (n, 0), (.7, 1.5), .06)
    s.leave_bare(0, 0, 17)
    s.sources += ['OpenStreetMap ways 179641690 and 179641695: plans', 'Photographs on Wikimedia Commons, looked at only: a saddleback tower with a round stair turret, twin roofs of brown tile']
    s.estimates += ['All heights', 'How the plan is shared between nave, aisle and porch']
    return [s]
