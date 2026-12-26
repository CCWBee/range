"""The round granite towers of the coast, which both halves of the island have.

Thirty or so were planned from 1778: battered granite drums with a door a storey up, two floors of loopholes and four boxes
on brackets round the head to fire down from (three on those with a battery round their foot). Later ones, the Martello
towers, are lower and wider. Each call sets out one; what is particular to a tower is its own module's to add.
`coast_tower` is the round tower as photographs show it: a wall that leans little, loops cut into it, and boxes as wide as a
quarter of the wall. `round_tower` is the plainer one. `drum`, `gun_box` and `flagpole` are the pieces.
"""
import math

import numpy as np

from .kit import ALL, FAR, MOST, NEAR, courses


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


def _cells(site, surface, centre, profile, sides, start, sweep, holes, skin, breaks, depth, back, cheek, most=3.5):
    """The wall between the points of `profile`, one flat face to a side and a course of up to `most` metres, with a splayed hole
    where `holes` puts one."""
    (cx, cz), step = centre, math.radians(sweep) / sides
    ys = [y for _, y in profile]
    rad = lambda y: float(np.interp(y, ys, [r for r, _ in profile]))
    strips = []
    for a, y, w, h in sorted(holes, key=lambda v: v[1]):
        low, high = y - h / 2 - .1, y + h / 2 + .1
        if strips and low < strips[-1][1] + .05:
            strips[-1][1] = max(high, strips[-1][1])
            strips[-1][2].append((a, y, w, h))
        else:
            strips.append([low, high, [(a, y, w, h)]])
    cuts = {ys[0], ys[-1], *(v for k in strips for v in k[:2]), *breaks, *ys}
    bare = sorted(cuts)
    for a, b in zip(bare, bare[1:]):
        cuts |= {a + (b - a) * k for k in courses(b - a, most)}
    cuts = sorted(v for v in cuts if ys[0] <= v <= ys[-1] and not any(a < v < b for a, b, _ in strips))
    cuts = [v for i, v in enumerate(cuts) if i == 0 or v - cuts[i - 1] > 1e-4]
    big = max(r for r, _ in profile)
    parts = {}
    for low, high in zip(cuts, cuts[1:]):
        hole = {}
        for a, b, some in strips:
            if a - 1e-6 <= low and high <= b + 1e-6:
                hole = {int(((v[0] - start) % 360) / math.degrees(step)) % sides: v for v in some}
        for i in range(sides):
            t0, t1 = math.radians(start) + step * i, math.radians(start) + step * (i + 1)
            at = lambda u, y: np.array([cx + rad(y) * (math.cos(t0) * (1 - u) + math.cos(t1) * u), y, cz + rad(y) * (math.sin(t0) * (1 - u) + math.sin(t1) * u)])
            lay = lambda u, y: (-(i + u) * step * big, y)
            s = (skin((low + high) / 2, math.degrees((t0 + t1) / 2)) if skin else None) or surface
            P, F, U = parts.setdefault(s, ([], [], []))
            k, outer = len(P), [(0, low), (0, high), (1, high), (1, low)]
            P += [at(*q) for q in outer]
            uv = [lay(*q) for q in outer]
            if i not in hole:
                F.append((k, k + 1, k + 2, k + 3))
                U += [[uv[0], uv[1], uv[2]], [uv[0], uv[2], uv[3]]]
                continue
            _, y, w, h = hole[i]
            e = min(.42, w / 2 / (2 * rad(y) * math.sin(step / 2)))
            inner = [(.5 - e, y - h / 2), (.5 - e, y + h / 2), (.5 + e, y + h / 2), (.5 + e, y - h / 2)]
            P += [at(*q) for q in inner]
            uv += [lay(*q) for q in inner]
            for j in range(4):
                f = (j, (j + 1) % 4, (j + 1) % 4 + 4, j + 4)
                F.append(tuple(k + v for v in f))
                U += [[uv[f[0]], uv[f[1]], uv[f[2]]], [uv[f[0]], uv[f[2]], uv[f[3]]]]
            I = [at(*q) for q in inner]
            m, n = sum(I) / 4, np.array([math.cos((t0 + t1) / 2), 0, math.sin((t0 + t1) / 2)])
            B = [m + (q - m) * .66 - n * depth for q in I]
            site.mesh(cheek or s, I + B, [(j, (j + 1) % 4, (j + 1) % 4 + 4, j + 4) for j in range(4)])
            site.mesh(back, B, [(0, 1, 2, 3)])
    for s, (P, F, U) in parts.items():
        site.mesh(s, P, F, U)


def drum(site, surface, centre, profile, loops=(), sides=24, start=0., sweep=360., skin=None, breaks=(), depth=.55, back='dark', cheek=None, far=10):
    """A round wall with openings. `profile` is (radius, height) from the foot up and `loops` a list of (degrees, height, width,
    height of the opening), each set in the middle of the side it falls on. Close to they are cut into the wall and splayed;
    farther off they lie on it. `skin(height, degrees)` may give another surface for a part of the wall, and `breaks` are the
    heights where it changes. `far` is how many sides the far level has, or none for nothing there."""
    ys, rs = [y for _, y in profile], [r for r, _ in profile]
    step = sweep / sides
    with site.only(NEAR):
        _cells(site, surface, centre, profile, sides, start, sweep, loops, skin, breaks, depth, back, cheek)
    with site.only('m'):
        _cells(site, surface, centre, profile, sides, start, sweep, (), skin, breaks, depth, back, cheek, 7.)
        for a, y, w, h in loops:
            c, s = _unit(start + (int(((a - start) % 360) / step) + .5) * step)
            d = float(np.interp(y, ys, rs)) * math.cos(math.radians(step / 2))
            site.pane(back, (centre[0] + c * d, y, centre[1] + s * d), (c, s), (w * .92, h * .92), .05)
    if far:
        with site.only(FAR):
            n = max(3, round(far * sweep / 360))
            _cells(site, surface, centre, [profile[0], profile[-1]], n, start, sweep, (), skin, breaks, 0, back, cheek, 9.)


def gun_box(site, surface, centre, radius, top, angle, width, height, out=.65, under=None, trim=None, brackets=2, arch=.3):
    """A box on brackets at the head of a round wall, its top level with the parapet: its front follows the wall, and below it is
    open, between brackets, under a shallow arch. `radius` is the wall's there and `width` is measured on the front."""
    r, trim, n = radius + out, trim or surface, 3
    half = width / 2 / r
    turn = [math.radians(angle) + half * (2 * i / n - 1) for i in range(n + 1)]
    lift = [0., arch, arch, 0.]
    at = lambda t, d, y: (centre[0] + d * math.cos(t), y, centre[1] + d * math.sin(t))
    P = []
    for t, u in zip(turn, lift):
        P += [at(t, radius - .12, top - height + u), at(t, r, top - height + u), at(t, r, top), at(t, radius - .12, top)]
    F = [(4 * i + a, 4 * i + b, 4 * i + 4 + b, 4 * i + 4 + a) for i in range(n) for a, b in ((1, 2), (2, 3))]
    F += [(2, 1, 0, 3), (4 * n + 1, 4 * n + 2, 4 * n + 3, 4 * n)]
    site.mesh(surface, P, F)
    site.mesh(under or 'dark', P, [(4 * i, 4 * i + 1, 4 * i + 5, 4 * i + 4) for i in range(n)])
    b, drop = .19 / r, height * .34
    with site.only(NEAR if brackets > 2 else MOST):
        for k in range(brackets):
            t = math.radians(angle) + (half - b) * (2 * k / (brackets - 1) - 1)
            y = top - height + (arch if 0 < k < brackets - 1 else 0.) + .02
            Q = [at(t + e * b, d, h) for e in (-1, 1) for d, h in ((radius - .1, y - drop), (r - .05, y - .16), (r - .05, y), (radius - .1, y))]
            site.mesh(trim, Q, [(0, 1, 5, 4), (1, 2, 6, 5), (3, 2, 1, 0), (4, 5, 6, 7)])


def coast_tower(site, centre=(0, 0), base=0., height=13.5, foot=4.4, head=4.1, sunk=None, seaward=0., rows=(), loop=(.74, .87), door=None, box=(2.4, 2.5, .68), boxes=(45, 135, 225, 315), surface='granite', trim=None,
                skin=None, box_skin=None, breaks=(), back='dark', cheek=None, depth=.55, brackets=2, arch=.3, flare=None, sides=24, sweep_far=10):
    """The coast's round tower. `rows` are (height above the base, how many round it, how far the row is turned, in sides);
    `box` is how wide, how tall and how far out; `boxes` where they stand, in degrees from `seaward`. `flare` is (radius, height)
    of a spreading foot. `door` is (degrees, height, width, height of the opening)."""
    top, low = base + height, base - 1.5 if sunk is None else sunk
    step, start = 360 / sides, seaward - 180 / sides
    walk = top - 1.25
    profile = [(foot, low), (head, top)]
    if flare:
        profile = [(flare[0], low), (flare[0], base), ((flare[0] + 2 * foot) / 3, base + flare[1] * .45), (foot, base + flare[1]), (head, top)]
    holes = [(seaward + (turn + sides / many * i) * step, base + h, *loop) for h, many, turn in rows for i in range(many)]
    if door:
        near = lambda a: abs((a - door[0] + 180) % 360 - 180) < step * 1.01
        holes = [v for v in holes if not (near(v[0]) and abs(v[1] - door[1] - base) < (door[3] + v[3]) / 2 + .3)] + [(door[0], base + door[1], door[2], door[3])]
    drum(site, surface, centre, profile, holes, sides, start, 360., skin, breaks, depth, back, cheek, sweep_far)
    with site.only(MOST):
        site.revolve(surface, centre, [(head, top), (head - .5, top), (head - .5, walk)], sides, start, cap=False)
        site.revolve('paving', centre, [((head - .5) * 1.05, walk), (.01, walk)], sides // 2, start, cap=False)
    with site.only(FAR):
        site.revolve(surface, centre, [(head, top), (.01, top - .3)], sweep_far, start, cap=False)
    wide, tall, out = box
    for a in boxes:
        s = box_skin(seaward + a) if box_skin else surface
        with site.only(MOST):
            gun_box(site, s or surface, centre, head, top, seaward + a, wide, tall, out, None, trim, brackets, arch)
        with site.only(FAR):
            c, d = _unit(seaward + a), head + out / 2 - .3
            site.box(s or surface, (centre[0] + c[0] * d, top - tall / 2 + .02, centre[1] + c[1] * d), (out + .6, tall, wide * .9), seaward + a)


def martello(site, centre=(0, 0), base=0., height=10., foot=5., head=4.4, sunk=None, surface='granite', openings=(), door=None, well=.6, sides=32, coping=None, shutter='dark', walk=1.6):
    """The later, plain drum: a wall with a thin coping flush with it, few openings, and a thick parapet round a sunk floor.
    `openings` are (degrees, height above the base, width, height); `door` is one more, filled with `shutter` as they are."""
    top, low = base + height, base - 1.5 if sunk is None else sunk
    inner, start = head * well, (door or (openings or ((0,),))[0])[0] - 180 / sides
    holes = [(a, base + y, w, h) for a, y, w, h in list(openings) + ([door] if door else [])]
    skin = (lambda y, a: coping if y > top - .3 else None) if coping else None
    drum(site, surface, centre, [(foot, low), (head, top)], holes, sides, start, 360., skin, (top - .3,) if coping else (), .32, shutter, far=14)
    with site.only(MOST):
        site.revolve(coping or surface, centre, [(head, top), (inner, top)], sides, start, cap=False)
        site.revolve(surface, centre, [(inner, top), (inner, top - walk)], sides, start, cap=False)
        site.revolve('paving', centre, [(inner * 1.04, top - walk), (.01, top - walk)], sides // 2, start, cap=False)
    with site.only(FAR):
        site.revolve(coping or surface, centre, [(head, top), (.01, top - .4)], 14, start, cap=False)


def flagpole(site, at, height, flag=None, away=(1., 0.)):
    """A white pole; `flag` is (length, depth, surface), flown `away` from it."""
    x, y, z = at
    site.rod('metal_white', at, (x, y + height, z), .07, .04, 4)
    if flag:
        l, h, s = flag
        u = np.array(away, float) / math.hypot(*away)
        with site.only(MOST):
            P = [(x + u[0] * l * k + u[1] * b, y + height - .15 - g * h - .12 * k, z + u[1] * l * k - u[0] * b) for k, b in ((0, 0), (.5, .16), (1, -.05)) for g in (0, 1)]
            F = [(0, 1, 3, 2), (2, 3, 5, 4)]
            site.mesh(s, P, F)
            site.mesh(s, [(a + u[1] * .02, b, c - u[0] * .02) for a, b, c in P], [f[::-1] for f in F])
