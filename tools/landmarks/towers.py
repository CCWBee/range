"""The round granite towers of the coast, which both halves of the island have.

Thirty or so were planned from 1778: battered granite drums with a door a storey up, two floors of loopholes and four boxes
on brackets round the head to fire down from (three on those with a battery round their foot). Later ones, the Martello
towers, are lower and wider. Each call sets out one; what is particular to a tower is its own module's to add.
"""
import math

from .kit import ALL, FAR, MOST, NEAR


def _unit(degrees):
    a = math.radians(degrees)
    return math.cos(a), math.sin(a)


def _radius(foot, head, y0, y1, y):
    return foot + (head - foot) * (y - y0) / (y1 - y0)


def round_tower(site, centre=(0, 0), base=0., height=11., foot=5.4, head=4.6, sunk=None, seaward=0., boxes=4, surface='granite', paint=None, bands=(), door=180., box_height=2.6, loops=(3.4, 6.2), sides=28):
    """`foot` and `head` are radii as drawn; `base` is the ground above the sea and `sunk` how low the wall starts. Angles are
    degrees from x towards z. `paint` covers the quarter that looks to `seaward`, wholly or in `bands` of (low, high, surface)
    above the base."""
    top, low = base + height, base - 1.5 if sunk is None else sunk
    r = lambda y: _radius(foot, head, base, top, y)
    walk = top - 1.25
    site.revolve(surface, centre, [(r(low), low), (r(walk), walk), (r(top), top), (r(top) - .55, top), (r(top) - .55, walk)], sides, cap=False)
    site.revolve('paving', centre, [(r(top) - .5, walk), (.01, walk)], sides, cap=False)
    with site.only(FAR):
        site.revolve(surface, centre, [(r(low), low), (r(top), top)], 12)
    for a, b, s in (bands or (((.6, height - .1, paint),) if paint else ())):
        for levels, n, proud in ((MOST, 9, .06), (FAR, 4, .22)):
            with site.only(levels):
                site.revolve(s, centre, [(r(base + a) + proud, base + a), (r(base + b) + proud, base + b)], n, seaward - 58, 116, cap=False)
    with site.only(MOST):
        for i in range(boxes):
            a = seaward + (i + (.5 if boxes == 4 else 0)) * 360 / boxes
            (cx, cz), y = _unit(a), top - box_height
            d = r(y) + .42
            s = paint if paint and math.cos(math.radians(a - seaward)) > .6 else surface
            site.box(s, (centre[0] + cx * d, y + box_height / 2 + .25, centre[1] + cz * d), (1.25, box_height, 2.1), a)
            with site.only(NEAR):
                for e in (-.75, 0, .75):
                    site.box(surface, (centre[0] + cx * (d - .1) - cz * e, y - .1, centre[1] + cz * (d - .1) + cx * e), (1., .8, .32), a)
                site.pane('dark', (centre[0] + cx * (d + .625), y + box_height * .62, centre[1] + cz * (d + .625)), (cx, cz), (.35, .55))
    with site.only(NEAR):
        for k, h in enumerate(loops):
            for i in range(8):
                c, s = _unit(seaward + 22.5 * (k % 2) + i * 45 + 11)
                d = r(base + h)
                site.pane('dark', (centre[0] + c * d, base + h, centre[1] + s * d), (c, s), (.45, .6) if k else (.28, .75), .06)
    if door is not None:
        c, s = _unit(door)
        d = r(base + loops[0])
        with site.only(MOST):
            site.pane('dark', (centre[0] + c * d, base + loops[0], centre[1] + s * d), (c, s), (1.05, 2.), .07)


def martello(site, centre=(0, 0), base=0., height=10., foot=5., head=4.4, sunk=None, surface='granite', guns=0, door=180., sides=36):
    """The later, plain drum: a thick parapet, few openings and, with `guns`, round platforms on the roof."""
    top, low = base + height, base - 1.5 if sunk is None else sunk
    r = lambda y: _radius(foot, head, base, top, y)
    inner, walk = r(top) * .66, top - 1.6
    site.revolve(surface, centre, [(r(low), low), (r(top), top), (inner + .4, top), (inner, walk)], sides, cap=False)
    site.revolve('paving', centre, [(inner + .05, walk), (.01, walk)], sides, cap=False)
    with site.only(MOST):
        site.revolve('coping', centre, [(r(top - .5) + .04, top - .5), (r(top) + .10, top - .42), (r(top) + .10, top + .04), (r(top) - .4, top + .04)], sides, cap=False)
        for i in range(guns):
            c, s = _unit(door + 180 + (i - (guns - 1) / 2) * 360 / max(3, guns))
            site.revolve('coping', (centre[0] + c * inner * .52, centre[1] + s * inner * .52), [(inner * .36, walk), (inner * .36, walk + .5)], 14)
        if door is not None:
            c, s = _unit(door)
            d = r(base + 3.6)
            site.pane('dark', (centre[0] + c * d, base + 3.6, centre[1] + s * d), (c, s), (1.1, 1.9), .08)
    with site.only(NEAR):
        for i in range(4):
            c, s = _unit((door or 0) + 45 + i * 90)
            d = r(base + 4.2)
            site.pane('dark', (centre[0] + c * d, base + 4.2, centre[1] + s * d), (c, s), (.5, .8), .06)
