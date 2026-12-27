"""The later, lower towers: Kempt and Lewis behind St Ouen's beach."""
import math

from landmarks.kit import FAR, MOST, NEAR, Site, plan
from landmarks.sites._west import CONCRETE, at, unit
from landmarks.towers import flagpole, martello

SIDE = 'west'
CREAM, BROWN = ('rubble', (.50, .385, .27)), ('rubble', (.43, .325, .235))
RIM, RIM_BROWN, PALE = ('rubble', (.30, .235, .165)), ('rubble', (.30, .22, .13)), ('ashlar', (.52, .44, .345))
RED = ('timber', (.22, .022, .022))


def stone_frame(s, r, y, a, size, start, sides):
    """Dressed stone round an opening: a lintel, a sill and two sides. The opening lies in the middle of one side of the drum."""
    w, h = size
    a = start + (round((a - start) * sides / 360 - .5) + .5) * 360 / sides
    with s.only(NEAR):
        for u, v, l, t in ((0, h / 2 + .16, w + .7, .30), (0, -h / 2 - .12, w + .6, .22), (-w / 2 - .14, 0, .24, h), (w / 2 + .14, 0, .24, h)):
            c, n = at((0, 0), a, r, y + v), unit(a)
            s.pane(PALE, (c[0] + n[1] * u, c[1], c[2] - n[0] * u), n, (l, t), .035)


def barrel(s, centre, turn, length, width, low, high, surface, door):
    """A concrete house with an arched back; `door` fills most of its far end."""
    (cx, cz), (c, d) = centre, unit(turn)
    place = lambda u, v, y: (cx + u * c - v * d, y, cz + u * d + v * c)
    side = high - width * .36
    arch = [(-width / 2, low), (-width / 2, side)] + [(math.sin(t) * width / 2, side + (high - side) * math.cos(t)) for t in (-1.0, -.5, 0, .5, 1.0)] + [(width / 2, side), (width / 2, low)]
    n = len(arch)
    P = [place(u, v, y) for u in (-length / 2, length / 2) for v, y in arch]
    s.mesh(surface, P, [(i, i + 1, i + 1 + n, i + n) for i in range(n - 1)] + [tuple(range(n))[::-1], tuple(range(n, 2 * n))], crease=50)
    ground, w = low + 2., width * .34
    lift = high - ground
    leaf = [(-w, ground), (-w, ground + lift * .56)] + [(math.sin(t) * w, ground + lift * (.56 + .24 * math.cos(t))) for t in (-.8, 0, .8)] + [(w, ground + lift * .56), (w, ground)]
    s.mesh(door, [place(length / 2 + .06, v, y) for v, y in leaf], [tuple(range(len(leaf)))])


def stair(s, r, base, a, rise, run, toward):
    """An open flight that climbs along the wall to a landing under the door."""
    n, t = unit(a), (-unit(a)[1] * toward, unit(a)[0] * toward)
    spot = lambda along, out, y: (n[0] * (r + out) + t[0] * along, y, n[1] * (r + out) + t[1] * along)
    turn = math.degrees(math.atan2(t[1], t[0]))
    s.box('timber', spot(0, .7, base + rise - .08), (1.6, .16, 1.3), turn)
    steps = 8
    with s.only(NEAR):
        for i in range(steps):
            k = (i + .5) / steps
            s.box('timber', spot(.8 + run * k, .7, base + rise * (1 - k)), (run / steps * 1.05, .08, 1.1), turn)
    # The two beams under it, each a thin board with a face either way.
    for o in (.10, 1.32):
        for e in (-1, 1):
            P = [spot(.7 + run * u, o + .035 * e, base + rise * (1 - u) + h) for u, h in ((0, -.3), (0, 0), (1, 0), (1, -.3))]
            s.mesh('timber', P, [(0, 1, 2, 3)[::e * int(toward)]])
    with s.only(NEAR):
        for o in (.12, 1.3):
            s.rod('metal_dark', spot(-.7, o, base + rise + 1.), spot(.7, o, base + rise + 1.), .035, sides=3)
            s.rod('metal_dark', spot(.7, o, base + rise + 1.), spot(.7 + run, o, base + 1.), .035, sides=3)
            for u in (-.7, .7, .7 + run / 2, .7 + run):
                y = base + rise * (1 - max(0., u - .7) / run)
                s.rod('metal_dark', spot(u, o, y - .2), spot(u, o, y + 1.), .035, sides=3)


def kempt():
    s = Site('Kempt Tower', 167176962)
    o = s.outline(167176962)
    r, land = plan(16.5) / 2, -90.
    ring = [s.land(r * unit(a)[0], r * unit(a)[1]) for a in range(0, 360, 20)]
    base, height, head = sorted(g[1] for g in ring)[len(ring) // 2], 9., .915
    low, wide = min(g[0] for g in ring) - 1.2, (.75, 1.05)
    openings = [(land + a, 3.9, *wide) for a in (62, 118, 180, 242)] + [(land - 24, 1.2, .8, .9), (land + 26, 1.2, .8, .9)]
    sides = 36
    start = land - 180 / sides
    martello(s, (0, 0), base, height, r, r * head, low, CREAM, openings, (land, 3.6, 1.15, 2.2), .66, sides, RIM, walk=1.5)
    wall = lambda y: r * (1 - (1 - head) * y / height) * math.cos(math.pi / sides)
    for a, y, w, h in openings:
        stone_frame(s, wall(y), base + y, a, (w, h), start, sides)
    stone_frame(s, wall(3.6), base + 3.6, land, (1.15, 2.2), start, sides)
    stair(s, r * .97, base, land, 2.5, 4., 1)
    # Three places for guns behind the parapet, with a cheek of wall between each two.
    top = base + height - 1.5
    with s.only(NEAR):
        for i in range(3):
            a = land + 180 + (i - 1) * 90
            c = at((0, 0), a, r * .33, top)
            s.revolve(PALE, (c[0], c[2]), [(1.25, top), (1.25, top + .35)], 12)
        for a in (land + 135, land + 225):
            s.box(CREAM, at((0, 0), a, r * .47, top + .6), (r * .3, 1.2, .6), a, bottom=False)
    flagpole(s, (0, top, 0), 6.4)
    s.clear(o, 3)
    s.leave_bare(0, 0, 15)
    s.sources += ['States of Jersey historic environment record OU0085: 54 ft across, three gun positions', 'Photographs on Wikimedia Commons, looked at only: nine metres show above the dune, few and small openings, a flagpole']
    s.estimates += ['9 m above the ground, from its proportion in the photograph taken from farthest off', 'Which way each opening looks; the door faces inland']
    return s


def lewis():
    s = Site('Lewis Tower', 257002697)
    o = s.outline(257002697)
    # The mapped shape is the tower with the concrete house joined to it on the north-east.
    s.x, s.z = s.x + 1.3, s.z + 2.3
    r, head, height, inland = plan(11.6) / 2, .91, 9., -126.
    ring = [s.land(r * unit(a)[0], r * unit(a)[1]) for a in range(0, 360, 20)]
    base, low = sorted(g[1] for g in ring)[len(ring) // 2], min(g[0] for g in ring) - 1.2
    door = inland + 27
    openings = [(door + a, 3., .7, 1.05) for a in (72, 135, 198, 270)]
    sides = 32
    start = door - 180 / sides
    martello(s, (0, 0), base, height, r, r * head, low, BROWN, openings, (door, 3.5, .95, 2.05), .55, sides, RIM_BROWN, RED, 1.9)
    wall = lambda y: r * (1 - (1 - head) * y / height) * math.cos(math.pi / sides)
    for a, y, w, h in openings + [(door, 3.5, .95, 2.05)]:
        stone_frame(s, wall(y), base + y, a, (w, h), start, sides)
    stair(s, r * .97, base, door, 2.45, 3.6, 1)
    # The chimney block on the rim.
    s.box(BROWN, at((0, 0), door + 165, r * .8, base + height + .4), (.8, .9, .8), door)
    c = at((0, 0), inland, r + 2.1, 0)
    g = [s.land(*at((0, 0), inland + e, r + 4.8, 0)[::2]) for e in (-12, 0, 12)]
    floor = max(v[1] for v in g)
    barrel(s, (c[0], c[2]), inland, 6.6, 4.3, min(floor - 2., min(v[0] for v in g) - 1.), floor + 4.05, CONCRETE, RED)
    s.clear([(x - 1.3, z - 2.3) for x, z in o], 3)
    s.leave_bare(0, 0, 14)
    s.sources += ['States of Jersey historic environment record OU0092: 38 ft across the foot', 'OpenStreetMap way 257002697: where the house joins it', 'Photographs on Wikimedia Commons, looked at only: red doors and shutters, the arched house, the open stair, the chimney block and the sunk roof']
    s.estimates += ['9 m above the ground, as the turf covers its foot', 'Which way each shutter looks']
    return s


def build():
    return [kempt(), lewis()]
