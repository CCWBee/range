"""The later, lower towers: Kempt and Lewis behind St Ouen's beach."""
from landmarks.kit import FAR, MOST, NEAR, Site, plan
from landmarks.sites._west import CONCRETE, PINK, TAN, at, turned, unit
from landmarks.towers import martello

SIDE = 'west'
STONE = ('rubble', (.50, .40, .30))


def drum(s, base, low, height, foot, head, guns, door):
    with s.only(MOST):
        martello(s, (0, 0), base, height, foot, head, low, STONE, guns, door)
    with s.only('m'):
        for a in (door - 48, door + 48, door + 132, door + 228):
            r = foot + (head - foot) * .45
            s.pane('dark', at((0, 0), a, r, base + height * .45), unit(a), (.7, 1.), .08)
    with s.only(FAR):
        s.revolve(STONE, (0, 0), [(foot, low), (head, base + height)], 14)


def hut(s, centre, size, turn, low, top):
    """A low concrete house, its roof's edges taken off."""
    s.prism(CONCRETE, turned(centre, size, turn), low, top - .7)
    s.gable(CONCRETE, CONCRETE, centre, (size[0], size[1]), turn, top - .7, .7, lap=.05, hip=.9)


def build():
    k = Site('Kempt Tower', 167176962)
    o = k.outline(167176962)
    base, foot = max(k.land(*p)[1] for p in o), plan(16.5) / 2
    drum(k, base, k.foot(o) - .5, 10.7, foot, foot * .915, 3, -90.)
    c = at((0, 0), -62, foot + 4.6, 0)
    hut(k, (c[0], c[2]), (9., 4.2), 28., base - 2, base + 3.2)
    k.clear(o, 3)
    k.leave_bare(0, 0, 15)
    k.sources += ['States of Jersey historic environment record OU0085: 54 ft across, 35 ft high, three gun positions', 'Photographs on Wikimedia Commons, looked at only: the batter and the concrete hut by the door']
    k.estimates += ['Size and place of the hut']

    w = Site('Lewis Tower', 257002697)
    o = w.outline(257002697)
    # The mapped shape is the drum with the searchlight house joined to it on the north-east.
    drum_at = (1.3, 2.3)
    base, foot = max(w.land(*p)[1] for p in o), plan(11.6) / 2
    x, z = w.x + drum_at[0], w.z + drum_at[1]
    w.x, w.z = x, z
    low = w.foot([(foot * unit(a)[0], foot * unit(a)[1]) for a in range(0, 360, 30)])
    drum(w, base, low, 10., foot, foot * .925, 1, -100.)
    hut(w, (-4.6, -6.3), (7.4, 3.4), 45., low, base + 3.)
    w.clear(o, 3)
    w.leave_bare(0, 0, 14)
    w.sources += ['States of Jersey historic environment record OU0092 and Wikipedia, Lewis Tower, Jersey: 38 ft at the foot, 33 ft high, squared granite, a searchlight house on one side', 'OpenStreetMap way 257002697: where the house joins it']
    w.estimates += ['The house 3 m high']
    return [k, w]
