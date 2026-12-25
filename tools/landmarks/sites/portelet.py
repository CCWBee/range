"""Portelet Tower on its islet, a green mound with rock sides."""
from landmarks.kit import FAR, MOST, NEAR, Site
from landmarks.sites._west import PINK, TURF, at, cliff, oval, unit
from landmarks.towers import martello

SIDE = 'west'
TOWER = 166663089


def build():
    s = Site('Portelet Tower', TOWER)
    base, foot = 12.4, 3.75
    mound = lambda x, z: 12.9 - .012 * (x * x + z * z)
    cliff(s, oval((1, -1), 21, 18.5, 20, 26, .06), lambda x, z: mound(x, z) - 1.7, 1.35, -5., .8, 8)
    with s.only(NEAR):
        s.rock(oval((0, 0), 15.5, 13.5, 20, 22, .07), lambda x, z: mound(x, z) + .25, 3., 0., 2.2, .3, 4, TURF)
    with s.only('mf'):
        s.revolve(TURF, (0, 0), [(14.4, 5.5), (13.2, 9.5), (10.4, 11.7), (6., 12.9), (.05, 13.3)], 11, crease=60)
    with s.only(MOST):
        martello(s, (0, 0), base, 5.2, foot, foot * .95, base - 2.5, PINK, 0, 200.)
        s.pane('dark', at((0, 0), 60, foot * .97, base + 2.6), unit(60), (.7, .7), .08)
    with s.only(FAR):
        s.revolve(PINK, (0, 0), [(foot, base - 2.5), (foot * .95, base + 5.2)], 10)
    s.clear(s.outline(TOWER), 3)
    s.leave_bare(0, 0, 22)
    s.sources += ['OpenStreetMap way 166663089: 8.8 m across, 5.2 m high', 'Photographs on Wikimedia Commons, looked at only: a green top over rock sides, joined to the beach at low water']
    s.estimates += ['The islet about 13 m above the sea and 40 m long as drawn']
    return [s]
