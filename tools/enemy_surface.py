"""Paint for the traffic aircraft, drawn by code onto the atlas: colour, roughness, metalness, relief, light and burning.

Called by enemy_pack.py. Each chart is painted flat, in metres, with the air running left to right, at the size it is
seen: nothing is tiled, enlarged or read from a picture. An aircraft's own module says what goes on each chart; this
holds the tools for it, and what every surface shares: wear, streaks and the burnt version.
"""
import math
import zlib

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage
from scipy.signal import lfilter

import enemy_pack as pack
from enemy_shape import FLAT

STAIN = np.array([.060, .050, .040])
SOOT = np.array([.020, .018, .016])
RED, WHITE, YELLOW = np.array([.46, .022, .018]), np.array([.62, .61, .57]), np.array([.62, .40, .03])

step = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
within = lambda x, a, b: (x >= a) & (x <= b)


def noise(shape, cells, seed):
    """Smooth noise about zero, `cells` grid cells over (rows, columns)."""
    g = np.random.RandomState(seed % 2 ** 31).normal(size=(max(2, int(cells[0]) + 2), max(2, int(cells[1]) + 2))).astype(np.float32)
    return np.asarray(Image.fromarray(g).resize((shape[1], shape[0]), Image.BICUBIC))


_grids = {}


def field(points, cells, seed):
    """Smooth noise about zero through space, `cells` to the metre on each axis: marks laid on with it keep one size on
    every chart, run on from one to the next and do not stretch where a chart does."""
    if seed not in _grids:
        _grids[seed] = np.random.RandomState(seed).normal(size=(64, 64, 64)).astype(np.float32)
    at = points.astype(np.float64) * cells + np.random.RandomState(seed + 1).uniform(0, 64, 3)
    return (ndimage.map_coordinates(_grids[seed], at.T, order=3, prefilter=False, mode='grid-wrap', output=np.float32) / .40).astype(np.float32)


class Canvas:
    """One chart, turned so that its first coordinate, usually the station along the body, runs along the columns."""

    def __init__(self, name, buffer, mask, turn, scale, base):
        self.name, self.turn, self.scale = name, turn, scale
        b, self.mask = np.rot90(buffer, -turn), np.rot90(mask, -turn)
        self.P, self.N, self.S = b[..., :3], b[..., 3:6], b[..., 6:8]
        self.x, self.y, self.z = (self.P[..., k] for k in range(3))
        self.run, self.across = self.S[..., 0], self.S[..., 1]
        n = self.mask.shape
        self.size = n[0] / scale, n[1] / scale         # rows and columns, in metres
        colour, rough, metal = base
        self.colour = np.broadcast_to(np.array(colour, np.float32), n + (3,)).copy()
        self.rough, self.metal, self.height = np.full(n, rough, np.float32), np.full(n, metal, np.float32), np.zeros(n, np.float32)
        self.source = np.zeros(n, np.float32)          # where dirt starts
        self.glow = np.zeros(n + (3,), np.float32)     # light given off
        self.char = np.zeros(n, np.float32)            # extra burning on the scorched sheet, 0 to 1
        self.lines = 0
        self.seed = zlib.crc32(name.encode()) % 100000

    def noise(self, across, along, k=0):
        """Smooth noise with so many cells to the metre, across the air and along it."""
        return noise(self.mask.shape, (self.size[0] * across, self.size[1] * along), self.seed + k)

    def burn(self, across, along, k):
        """Noise by place on the aircraft, with so many cells to the metre across the air and along it."""
        out = np.zeros(self.mask.shape, np.float32)
        out[self.mask] = field(self.P[self.mask], (across, across, along), k)
        return out

    def slope(self, f):
        """How fast a field changes for each metre of surface."""
        gy, gx = np.gradient(f)
        return np.maximum(np.hypot(gx, gy) * self.scale, 1e-3)

    def away(self, f, c):
        return np.abs(f - c) / self.slope(f)

    def uneven(self, low=.3):
        self.lines += 1
        return np.clip(.8 + .55 * self.noise(2.2, 2.2, 40 + self.lines), low, 1.35)

    def blend(self, colour, amount):
        a = np.clip(amount, 0, 1)[..., None]
        self.colour = self.colour * (1 - a) + np.asarray(colour) * a

    def coat(self, colour, amount, rough=None, metal=None):
        """Paint over whatever is there, with a finish of its own."""
        self.blend(colour, amount)
        a = np.clip(amount, 0, 1)
        if rough is not None:
            self.rough = self.rough * (1 - a) + rough * a
        if metal is not None:
            self.metal = self.metal * (1 - a) + metal * a

    def cut(self, d, where=True, width=None, depth=1., dirt=1.):
        """A joint at distance 0 of d: mostly a groove and a change of roughness, only faintly a colour."""
        width = max(.0035, .75 / self.scale) if width is None else width
        v = self.uneven()
        g = np.clip(1.25 - d / (width * (.6 + .4 * v)), 0, 1) * where * np.minimum(v, 1)
        self.height -= g * depth * min(.0014, .16 / self.scale)
        self.colour *= 1 - .34 * g[..., None] * min(1, depth)
        near = np.exp(-np.minimum(d / .022, 9) ** 2) * where * np.clip(v - .35, 0, 1)
        self.colour *= 1 - .06 * near[..., None] * min(1, depth)
        self.rough += .22 * g * min(1, depth) + .05 * near
        self.metal *= 1 - .4 * g * min(1, depth)
        self.source = np.maximum(self.source, g * dirt * v)

    def rivets(self, d, along, where=True, pitch=.045, size=None):
        """A row of flush fasteners at distance 0 of d. On a coarse sheet they are drawn fewer and no smaller than a texel."""
        size = max(.0045, .62 / self.scale) if size is None else size
        pitch = max(pitch, 5.2 / self.scale)
        t = np.abs((along / pitch) % 1 - .5) * pitch
        g = np.clip(1.4 - np.hypot(d, t) / size, 0, 1) * where
        odd = np.sin(np.floor(along / pitch) * 12.9898 + self.lines) * 43758.5453 % 1
        self.height -= g * .06 / self.scale
        self.rough += .13 * g
        self.colour *= 1 - (.16 * (odd < .75) - .10 * (odd > .92))[..., None] * g[..., None]
        self.source = np.maximum(self.source, g * .5 * (odd < .2))

    def joint(self, f, c, where=True, along=None, both=True, inset=.020, **kw):
        """A joint where the field f passes c, with a row of rivets each side when `along` is given."""
        self.cut(self.away(f, c), where, **kw)
        if along is not None:
            for s in ((1, -1) if both else (1,)):
                self.rivets(np.abs((f - c) / self.slope(f) - s * max(inset, 2.2 / self.scale)), along, where)

    def door(self, a, a0, a1, b, b0, b1, r=.02, tone=0., raised=0., depth=.9, fasteners=True):
        """A rounded rectangular panel on two surface fields."""
        sa, sb = self.slope(a), self.slope(b)
        near = within(a, a0 - .1, a1 + .1) & within(b, b0 - .1, b1 + .1) & self.mask
        if not near.any():
            return
        ka, kb = float(np.median(sa[near])), float(np.median(sb[near]))
        u, v = (np.abs(a - (a0 + a1) / 2) - (a1 - a0) / 2) / ka + r, (np.abs(b - (b0 + b1) / 2) - (b1 - b0) / 2) / kb + r
        d = np.hypot(np.maximum(u, 0), np.maximum(v, 0)) + np.minimum(np.maximum(u, v), 0) - r
        d = np.where(near, d, 1.)
        inside = np.clip(.5 - d * self.scale, 0, 1)
        self.colour *= 1 + tone * inside[..., None]
        self.rough += inside * tone * .6
        self.height += inside * raised
        self.cut(np.abs(d), near, depth=depth)
        if fasteners:
            self.rivets(np.abs(d + max(.016, 2.2 / self.scale)), np.where(u > v, b / kb, a / ka), near, .045)

    def patches(self, a, edges, b, bands, amount=.05, rough=.6):
        """Sheets of skin from different batches, cleaned or replaced at different times: a tone for each cell of a grid."""
        i, j = np.searchsorted(edges, a), np.searchsorted(bands, b)
        tone = np.random.RandomState(self.seed + 7).uniform(-1, 1, (len(edges) + 1, len(bands) + 1, 3))[i, j]
        self.colour *= 1 + (amount * tone[..., :1] + amount * .3 * tone[..., 1:2] * np.array([1, 0, -1])).astype(np.float32)
        self.rough += (tone[..., 2] * amount * rough).astype(np.float32)

    def vent(self, a, a0, a1, b, b0, b1, bars=6):
        """Louvres: a row of dark slots along a."""
        t = (a - a0) / (a1 - a0)
        ok = within(t, 0, 1) & within(b, b0, b1)
        s = np.abs((t * bars) % 1 - .5)
        g = np.clip((.30 - s) * (a1 - a0) / bars * self.scale / np.median(self.slope(a)) + .5, 0, 1) * ok
        self.hollow(g)

    def hollow(self, g):
        """An opening, g from 0 to 1: black, dull, and the start of a stain."""
        self.coat([.006, .006, .006], g, .95, 0)
        self.height -= g * .3 / self.scale
        self.source = np.maximum(self.source, g * .8)

    def hole(self, d, radius, soft=None):
        self.hollow(np.clip((radius - d) / (soft or 1.2 / self.scale) + .5, 0, 1))

    def stamp(self, picture, centre, up, normal, height, colour, strength=1., reach=.4, rough=None, metal=None, wrap=False):
        """A marking laid on from outside: `picture` is a mask, upright as a person beside the aircraft sees it."""
        n, u = np.array(normal, float), np.array(up, float)
        n /= np.linalg.norm(n)
        u -= n * (u @ n)
        u /= np.linalg.norm(u)
        r = np.cross(u, n)
        d = self.P - np.array(centre)
        h, w = picture.shape
        a, b, c = d @ r, d @ u, d @ n
        i, j = (.5 - b / height) * h - .5, a / height * h + w / 2 - .5
        ok = self.mask & (np.abs(c) < reach) & (self.N @ n > .3) & (i > -1) & (j > -1) & (i < h) & (j < w)
        if not ok.any():
            return
        # Shrink the mask to the size it is drawn at, so that its edge is one texel soft.
        soft = ndimage.gaussian_filter(picture, max(0, .45 * h / (height * self.scale)))
        ink = np.zeros(self.mask.shape, np.float32)
        ink[ok] = ndimage.map_coordinates(soft, [i[ok], j[ok]], order=1, mode='constant')
        worn = strength * np.clip(1 - .7 * np.clip(self.noise(38, 26, 61) - 1.5, 0, 1) - .10 * np.clip(self.noise(5, 3, 62), 0, 1), 0, 1)
        self.coat(colour, ink * worn, rough, metal)

    def smear(self, length):
        """What starts at `source`, dragged aft and thinned out over `length` metres."""
        k = math.exp(-1 / (length * self.scale))
        return lfilter([1 - k], [1, -k], self.source * self.mask, axis=1) * length * self.scale / 9

    def soot(self, at, spread, start, length, strength=.8):
        """Exhaust or powder smoke: thickest where the field `at` is 0 and the run is `start`, thinning aft."""
        s = self.run - start
        wide = spread * (1 + 1.2 * np.clip(s, 0, None) / length)
        smoke = np.exp(-(at / wide) ** 2) * step(s, -.05, .06) * np.exp(-np.maximum(s, 0) / length)
        a = np.clip(smoke * (strength + .30 * self.noise(14, 3, 31)), 0, .93)
        self.coat(SOOT, a, .82, .1)

    def wear(self, dirt=1., flow=True):
        """Tone, grime and wear common to all outside surfaces."""
        tone = self.noise(1.3, .8, 0) * .045 + self.noise(5, 2.2, 1) * .022
        self.colour *= 1 + tone[..., None] * [1.05, 1, .94]
        self.rough += self.noise(9, 3, 2) * .030 + self.noise(2, .8, 3) * .045 - tone * .5
        if flow:
            streak = np.clip(self.noise(22, .7, 4) * .7 + .45, 0, 2.2)
            trail = self.smear(.55) * streak + self.smear(.10) * .8
            a = np.clip(trail * .26 * dirt, 0, .6)
            self.coat(STAIN, a, .75, .1)
            film = np.clip(self.noise(16, .45, 5) - .25, 0, 2) * np.clip(self.noise(1.6, .6, 15) * .7 + .6, 0, 1.6)
            self.blend(STAIN, film * .075 * dirt)
            self.rough += film * .06
        # A skin riveted to frames is not perfectly flat: a very shallow ripple that only shows in a reflection.
        self.height += self.noise(3.5, 3.5, 6) * .0007

    def torn(self, ribs=True):
        """The inside of a break: soot, bare torn metal at the edges of the sheet, stringers and embers."""
        a, b = self.burn(9, 9, 71), self.burn(26, 26, 72)
        self.coat([.030, .025, .021], np.ones(self.mask.shape), .92, .05)
        rim = 1 - step(ndimage.distance_transform_edt(self.mask) / self.scale, .008, .035)
        bright = np.clip(rim * .75 + np.clip(b - 1.0, 0, 1) * .5, 0, 1) * np.clip(.75 + .35 * a, .2, 1)
        self.coat([.34, .32, .29], bright, .42, .75)
        self.blend([.16, .060, .024], np.clip(a - .4, 0, 1) * .55)
        if ribs:
            for f in (self.run, self.across):
                self.height += np.exp(-np.minimum(np.abs((f / .14) % 1 - .5) * .14 / .010, 9) ** 2) * .5 / self.scale
        self.height += b * .22 / self.scale + a * .5 / self.scale
        # Embers: thin glowing cracks in the char, in patches.
        crack = np.exp(-(self.burn(11, 11, 73) / .10) ** 2) * np.clip(self.burn(3, 3, 74) + .15, 0, 1)
        self.glow = np.maximum(self.glow, (crack * .8)[..., None] * np.array([.95, .19, .02]))
        self.char[:] = 1

    def back(self, a):
        return np.rot90(a, self.turn)


# ---------------------------------------------------------------- pictures

def lettering(text, size=160, weight=5):
    font = ImageFont.load_default(size)
    x0, y0, x1, y1 = font.getbbox(text, stroke_width=weight)
    im = Image.new('L', (int(x1 - x0) + 8, int(y1 - y0) + 8))
    ImageDraw.Draw(im).text((4 - x0, 4 - y0), text, font=font, fill=255, stroke_width=weight, stroke_fill=255)
    return np.asarray(im, np.float32) / 255


def star(reach, size=512):
    """A five-pointed star as a mask: its points on the circle of the picture's edge when reach is 1."""
    a = [math.pi / 5 * k for k in range(10)]
    r = [1, .381966] * 5
    c = size / 2
    im = Image.new('L', (size, size))
    ImageDraw.Draw(im).polygon([(c + c * reach * q * math.sin(t), c - c * reach * q * math.cos(t)) for t, q in zip(a, r)], fill=255)
    return np.asarray(im, np.float32) / 255


def red_star(c, centre, up, normal, size, reach=.4):
    """The post-war national star: red, a white edge, and a thin red line round that. `size` is across its points' circle."""
    for r, ink in ((1., RED), (.93, WHITE), (.76, RED)):
        c.stamp(star(r), centre, up, normal, size, ink, .95, reach, .55, 0)


# ---------------------------------------------------------------- burning

def burnt(c, heat):
    """The scorched version of a finished chart: smoked all over, blacker toward the fire in streaks that run aft, with paint
    and metal gone to grey ash where it burned longest. `heat` is 0 to 1 over the chart, from the aircraft's module. All
    of it is by place on the aircraft, so that it is one burn and not one for each chart."""
    streak = c.burn(3.2, .42, 81) * .6 + c.burn(9, 1.1, 82) * .4
    grain = c.burn(24, 8, 83)
    a = np.clip(.865 + .22 * heat + (.05 + .05 * heat) * streak + .008 * grain, .74, .985)
    a = np.maximum(a, c.char)
    ash = np.clip(step(heat + .16 * streak, .66, 1.05) * np.clip(.35 + .55 * c.burn(4, 1.6, 84), 0, 1), 0, 1) * (1 - c.char)
    bare = np.clip(c.burn(16, 7, 85) - 1.9, 0, 1) * step(heat, .3, .7) * (1 - c.char)
    colour = c.colour * (1 - a[..., None]) + SOOT * a[..., None]
    colour = colour * (1 - ash[..., None] * .35) + np.array([.10, .092, .085]) * ash[..., None] * .35
    colour = colour * (1 - bare[..., None] * .4) + np.array([.22, .20, .18]) * bare[..., None] * .4
    rough = np.clip(c.rough * (1 - a) + (.88 + .05 * streak) * a - bare * .2, .05, 1)
    metal = np.clip(c.metal * (1 - a) + bare * .3, 0, 1)
    # A few small embers where it is hottest; the torn faces hold the rest.
    ember = np.clip(c.burn(30, 24, 86) - 1.55, 0, 1) * np.clip(c.burn(2.6, 1.8, 88) - .2, 0, 1) * step(heat, .80, 1.)
    glow = np.maximum(c.glow * c.char[..., None], np.clip(ember * .45, 0, .3)[..., None] * np.array([.9, .13, .012]))
    return np.where(c.char[..., None] > .5, c.colour, colour), np.where(c.char > .5, c.rough, rough), np.where(c.char > .5, c.metal, metal), glow


def whirl(blades, veil, streak, width, colour, hub=.12, trail=1., tip=None, size=512):
    """Blades too fast to see, as a picture with its alpha: a thin veil over the whole circle, and a soft streak where each
    blade was while the picture was taken. `width` is a streak's half width in radians, `trail` how much longer it is behind
    than ahead, `tip` a colour for the last of the blade. It thins toward the rim, where a blade moves fastest."""
    x, y = np.meshgrid((np.arange(size) + .5) / size * 2 - 1, (np.arange(size) + .5) / size * 2 - 1)
    r, a = np.hypot(x, y), np.arctan2(y, x)
    slot = math.tau / blades
    d = (a / slot % 1 - .5) * slot
    number = np.floor(a / slot).astype(int) % blades
    one = np.random.RandomState(3).uniform(.75, 1.1, blades)[number]
    # Nearer the hub a blade is as wide as ever but the circle is smaller, so it takes up more of it.
    reach = np.minimum(width * (.7 + .3 / np.maximum(r, .15)), slot * .42)
    s = one * np.exp(-(np.abs(d) / np.where(d > 0, reach, reach * trail)) ** 1.7)
    ring = 1 + .035 * np.sin(r * 41 + 1.) * np.sin(r * 17)
    alpha = (veil * (1.25 - .75 * r) + streak * s * (1.15 - .65 * r)) * ring * step(r, hub * .6, hub) * (1 - step(r, .93, 1.))
    ink = np.broadcast_to(np.array(colour, np.float32), (size, size, 3)).copy()
    if tip is not None:
        ink += (np.array(tip) - ink) * (step(r, .91, .94) * .55)[..., None]
    grain = np.random.RandomState(4).uniform(-.5, .5, (size, size))
    rgb = np.clip(ink, 0, 1) ** (1 / 2.2) * 255
    return np.concatenate([rgb + .5, (np.clip(alpha, 0, 1) * 255 + grain * (alpha > .002))[..., None] + .5], -1).clip(0, 255).astype(np.uint8)


# ---------------------------------------------------------------- the sheets

def paint(aircraft, out, near, charts, layout, draft=False):
    written, (scale, places) = [], layout
    size = aircraft.ATLAS
    buffer, owner, part_of, names = pack.geometry_buffer(near, charts, layout, size)
    three = lambda: np.zeros((size, size, 3), np.float32)
    one = lambda: np.zeros((size, size), np.float32)
    sheets = dict(colour=three(), rough=one(), metal=one(), height=one(), glow=three(), colour2=three(), rough2=one(), metal2=one(), glow2=three())
    known = owner > 0
    for k, name in enumerate(names):
        x, y, turn, (h, w) = places[name]
        if turn % 2:
            h, w = w, h
        at = np.s_[y * pack.CELL:(y + h) * pack.CELL, x * pack.CELL:(x + w) * pack.CELL]
        if name.startswith(FLAT):
            c, r, m = aircraft.FINISHES[name[3:]]
            glow = getattr(aircraft, 'GLOW', {}).get(name[3:], (0, 0, 0))
            dull = np.array(c) * .25 + SOOT * .6
            for key, v in (('colour', c), ('rough', r), ('metal', m), ('glow', glow), ('colour2', dull), ('rough2', max(r, .8)), ('metal2', m * .3), ('glow2', 0)):
                sheets[key][at] = v
            known[at] = True
            continue
        mine = owner[at] == k + 1
        if not mine.any():
            continue
        # Carry the geometry a little past the edge, so that lines run off it cleanly.
        near_ = ndimage.distance_transform_edt(~mine, return_distances=False, return_indices=True)
        data = buffer[at][near_[0], near_[1]]
        stem, side = (name[:-2], 1 if name.endswith('_R') else -1) if name[-2:] in ('_L', '_R') else (name, 1)
        painter = aircraft.PAINT.get(stem) or next((f for s, f in aircraft.PAINT.items() if s.endswith('*') and stem.startswith(s[:-1])), None)
        assert painter, f'nothing paints the chart {stem}'
        c = Canvas(name, data, mine, turn, scale * charts[name]['density'], aircraft.BASE)
        painter(c, side)
        heat = np.clip(aircraft.heat(c), 0, 1) if hasattr(aircraft, 'heat') else np.full(c.mask.shape, .5)
        c2, r2, m2, g2 = burnt(c, heat)
        for key, part in (('colour', c.colour), ('rough', c.rough), ('metal', c.metal), ('height', c.height), ('glow', c.glow * (c.char < .5)[..., None]),
                          ('colour2', c2), ('rough2', r2), ('metal2', m2), ('glow2', g2)):
            whole, part = sheets[key], c.back(part)
            whole[at] = np.where(mine[..., None] if whole.ndim == 3 else mine, part, whole[at])
    # Occlusion at half size. What only a wreck shows is shaded by its own piece alone.
    half = np.s_[1::2, 1::2]
    own, points, piece = owner[half], buffer[half], part_of[half]
    lit = np.ones(own.shape, np.float32)
    torn = np.isin(own, [k + 1 for k, n in enumerate(names) if n.startswith('torn')])
    rays = (16, 900) if draft else (128, 1600)
    use = (own > 0) & ~torn
    lit[use] = pack.occlusion(points[use][:, :3], points[use][:, 3:6], pack.drawn(near, aircraft.MATERIALS), *rays)
    for k, part in enumerate(near.parts):
        at = torn & (piece == k)
        if at.any():
            lit[at] = pack.occlusion(points[at][:, :3], points[at][:, 3:6], pack.drawn(near, aircraft.MATERIALS, part), *rays)
    # A flat finish holds full light here, as its shading is in the corners; it must not take its neighbour's.
    seen = known[half]
    weight = ndimage.gaussian_filter(seen.astype(np.float32), 1.)
    lit = np.where(seen, ndimage.gaussian_filter(lit * seen, 1.) / np.maximum(weight, 1e-6), 1)
    spread = ndimage.distance_transform_edt(~known, return_distances=False, return_indices=True)
    sheets = {k: a[spread[0], spread[1]] for k, a in sheets.items()}
    seen = ndimage.distance_transform_edt(~seen, return_distances=False, return_indices=True)
    lit = np.maximum(lit[seen[0], seen[1]], .10)
    # Grime settles where the sky does not reach.
    big = np.asarray(Image.fromarray(lit).resize((size, size), Image.BILINEAR))
    flat = np.isin(owner, [0] + [k + 1 for k, n in enumerate(names) if n.startswith(FLAT)])
    grain = np.random.RandomState(7).uniform(-.5, .5, (size, size, 1)).astype(np.float32)
    coded = lambda a: np.clip(np.clip(a, 0, 1) ** (1 / 2.2) * 255 + grain[:a.shape[0], :a.shape[1]] + .5, 0, 255).astype(np.uint8)
    pack8 = lambda *a: np.round(np.stack(a, -1) * 255).clip(0, 255).astype(np.uint8)
    name = aircraft.NAME
    dim = np.where(flat, 1, .82 + .18 * np.clip(big * 1.25, 0, 1))[..., None]
    written += save(out / f'{name}_colour', coded(sheets['colour'] * dim), 90)
    written += save(out / f'{name}_scorched', coded(mean(sheets['colour2'])), 84, half=False)
    gy, gx = np.gradient(sheets['height'] * scale)
    n = np.stack([-gx, gy, np.ones_like(gx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    written += save(out / f'{name}_normal', np.round(n * 127 + 128).astype(np.uint8), 90)
    written += save(out / f'{name}_orm', pack8(lit, mean(sheets['rough']).clip(.05, 1), mean(sheets['metal']).clip(0, 1)), 86)
    # The same surface in rain: a film of water on what faces up, beads elsewhere. Only the roughness differs.
    up = np.clip(buffer[..., 4][spread[0], spread[1]], 0, 1)
    beads = .10 * np.clip(np.random.RandomState(9).normal(size=(size // 2, size // 2)).astype(np.float32) - 1.2, 0, 1)
    rough = mean(sheets['rough'])
    wet = np.clip(rough * (.42 - .16 * mean(up)) + .02 + beads, .06, 1)
    written += save(out / f'{name}_orm_wet', pack8(lit, wet, mean(sheets['metal']).clip(0, 1)), 80)
    small = lambda a: mean(mean(a))
    written += save(out / f'{name}_scorched_orm', pack8(mean(lit), small(sheets['rough2']).clip(.05, 1), small(sheets['metal2']).clip(0, 1)), 84, half=False)
    for key, file in (('glow', 'glow'), ('glow2', 'scorched_glow')):
        written += save(out / f'{name}_{file}', np.round(np.clip(small(sheets[key]), 0, 1) ** (1 / 2.2) * 255).astype(np.uint8), 88, half=False)
    for file, pixels in getattr(aircraft, 'pictures', dict)().items():
        written += save(out / f'{name}_{file}', pixels, 88, half=False)
    return written


def mean(a):
    return (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4


def save(path, pixels, quality=88, half=True):
    image = Image.fromarray(pixels)
    keep = {'exact': True} if image.mode == 'RGBA' else {}
    files = [path.with_suffix('.webp')]
    image.save(files[0], quality=quality, method=4, **keep)
    if half:          # the light set for phones: half the size each way
        files.append(path.with_name(path.name + '_half.webp'))
        image.resize((image.width // 2, image.height // 2), Image.BOX).save(files[1], quality=quality, method=4, **keep)
    return files
