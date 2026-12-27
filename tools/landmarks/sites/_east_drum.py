"""The round towers of St Catherine's Bay as they stand: a battered drum of coursed stone, half of it painted to the sea, with
four squared boxes that grow out of its head and share its coping, and rows of deep square openings."""
import math

import numpy as np

from landmarks.kit import MOST, NEAR
from landmarks.sites._east_shared import AWAY

NORTH = math.radians(82.8)                                 # the way the game's plan is turned against the compass


def facing(bearing):
    """The game's (x, z) of a compass bearing."""
    e, n = math.sin(math.radians(bearing)), math.cos(math.radians(bearing))
    return e * math.cos(NORTH) - n * math.sin(NORTH), -e * math.sin(NORTH) - n * math.cos(NORTH)


def drum(s, c, base, height, foot, head, low, paint, stone, bands, boxes, box, rows, singles=(), sides=30):
    """`foot` and `head` are radii as drawn. `paint` is (bearing of its middle, half its width) in degrees, with `bands` of
    (from, to, surface) in shares of the height; the rest is `stone`. `boxes` are the bearings they face; `box` is their height,
    how far they stand out, and half their width. `rows` are (height, openings round, first bearing, side)."""
    top = base + height
    r = lambda y: foot + (head - foot) * max(0., (y - base) / height)
    turn = lambda b: math.atan2(*facing(b)[::-1])
    middle, half = turn(paint[0]), math.radians(paint[1])
    apart = lambda a: abs((a - middle + math.pi) % math.tau - math.pi)
    tall, out, wide = box
    shelf = top - tall
    front = [turn(b) for b in boxes]

    def skin(a, y):
        """The surface at this angle and height."""
        if apart(a) > half:
            return stone
        share = (y - base) / height
        return next((q for lo, hi, q in bands if lo <= share < hi), stone)

    def sheet(quads, levels, crease=40):
        """Faces sorted by surface: each is four corners from below left, seen from outside, with its middle's angle and height."""
        by = {}
        for q, a, y in quads:
            by.setdefault(skin(a, y), []).append(q)
        with s.only(levels):
            for kind, faces in by.items():
                P, F, U = [], [], []
                for q in faces:
                    k = len(P)
                    P += q
                    F.append((k, k + 1, k + 2, k + 3))
                    v = [(-math.atan2(p[2] - c[1], p[0] - c[0]) % math.tau * foot, p[1]) for p in q]
                    w = max(u for u, _ in v)
                    v = [(u + math.tau * foot if w - u > math.pi * foot else u, y) for u, y in v]
                    U += [[v[0], v[1], v[2]], [v[0], v[2], v[3]]]
                s.mesh(kind, P, F, U, crease)
    at = lambda a, d, y: (c[0] + d * math.cos(a), y, c[1] + d * math.sin(a))
    cuts = sorted({low, base + .8, top - .55, top, shelf} | {base + height * e for lo, hi, _ in bands for e in (lo, hi) if 0 < e < 1} | {base + height * .3, base + height * .6})
    for levels, n in ((NEAR, sides), (AWAY, 12)):
        a = [middle - half + math.tau * k / n for k in range(n + 1)]
        ys = cuts if levels == NEAR else [low, *sorted(base + height * lo for lo, _, _ in bands if lo > 0), top]
        sheet([([at(a[k], r(y0), y0), at(a[k], r(y1), y1), at(a[k + 1], r(y1), y1), at(a[k + 1], r(y0), y0)], (a[k] + a[k + 1]) / 2, (y0 + y1) / 2) for y0, y1 in zip(ys, ys[1:]) for k in range(n)], levels)
        # The thick flat parapet, and the roof behind it.
        inner, walk = head * .80, top - 1.1
        with s.only(levels):
            s.revolve(stone, c, [(r(top) + (.05 if levels == NEAR else 0), top), (inner, top), (inner, walk)] if levels == NEAR else [(r(top), top), (inner, top), (inner, walk)], n if levels == NEAR else 10, cap=False)
            s.revolve('paving', c, [(inner, walk), (.01, walk)], 14 if levels == NEAR else 8, cap=False)
        # The boxes: the wall's own face carried forward, level with the parapet, open below.
        for b in front:
            w = wide / head
            e = np.linspace(-w, w, 4 if levels == NEAR else 2)
            d = head + out
            quads = [([at(b + i, d, shelf), at(b + i, d, top), at(b + j, d, top), at(b + j, d, shelf)], b + (i + j) / 2, top - .1) for i, j in zip(e, e[1:])]
            quads += [([at(b - w, r(shelf) - .1, shelf), at(b - w, head - .1, top), at(b - w, d, top), at(b - w, d, shelf)], b - w, top - .1),
                      ([at(b + w, d, shelf), at(b + w, d, top), at(b + w, head - .1, top), at(b + w, r(shelf) - .1, shelf)], b + w, top - .1)]
            sheet(quads, levels, 30)
            with s.only(levels):
                s.mesh(stone, [at(b + i, q, top + .01) for q in (head - .3, d) for i in e], [(k, k + 1, k + 1 + len(e), k + len(e)) for k in range(len(e) - 1)])
            with s.only(levels if levels == NEAR else 'm'):
                s.mesh('dark', [at(b + i, q, shelf + .02) for q in (r(shelf) - .1, d) for i in e], [(k + len(e), k + 1 + len(e), k + 1, k) for k in range(len(e) - 1)])
            if levels == NEAR:
                with s.only(NEAR):                         # two end brackets, and the slot in its face
                    for k in (-1, 1):
                        g = b + k * (w - .16 / head)
                        p = at(g, r(shelf) + out * .45, shelf - .32)
                        s.box(skin(g, shelf - .3), p, (out + .1, .66, .34), math.degrees(g), bottom=True)
                    s.pane('dark', at(b, d, top - tall * .45), (math.cos(b), math.sin(b)), (.16, .62), .05)
    with s.only(MOST):
        for h, n, first, side in rows:
            for k in range(n):
                g = turn(first + 360 * k / n)
                s.pane('dark', at(g, r(base + h), base + h), (math.cos(g), math.sin(g)), (side, side), .07)
        for h, b, side in singles:
            g = turn(b)
            s.pane('dark', at(g, r(base + h), base + h), (math.cos(g), math.sin(g)), (side, side), .07)
    return at, turn, r
