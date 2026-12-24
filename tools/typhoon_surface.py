"""The Typhoon's paint, drawn by code onto the atlas: colour, roughness, metalness, relief and markings.

Called by typhoon_pack.py. Each chart is painted flat, in metres, with the airflow running left to right, at
the size it is seen: nothing is tiled, enlarged or read from a picture. Panel joints, fasteners and doors
are cut into the relief and the roughness and only faintly into the colour. Dirt starts at joints, vents and
hinges and trails aft. Stations are measured from the nose as in typhoon_model.py, before AFT is added.
"""
import math
import zlib

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage
from scipy.signal import lfilter

import typhoon_model as model
import typhoon_pack as pack

GREY = np.array([.205, .226, .226])
RADOME = np.array([.158, .175, .170])
STAIN = np.array([.052, .045, .037])
SOOT = np.array([.022, .019, .017])
PALE_BLUE, PALE_RED = np.array([.300, .390, .520]), np.array([.500, .225, .215])
LETTER = np.array([.105, .118, .125])
STRIP = np.array([.400, .425, .275])
TITANIUM = np.array([.300, .268, .236])
SERIAL = 'ZQ417'

step = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
within = lambda x, a, b: (x >= a) & (x <= b)


def noise(shape, cells, seed):
    """Smooth noise about zero, `cells` grid cells over (rows, columns)."""
    g = np.random.RandomState(seed).normal(size=(max(2, int(cells[0]) + 2), max(2, int(cells[1]) + 2))).astype(np.float32)
    return np.asarray(Image.fromarray(g, 'F').resize((shape[1], shape[0]), Image.BICUBIC))


class Canvas:
    """One chart, turned so that the air flows along the columns."""

    def __init__(self, name, buffer, mask, turn, scale, national=True):
        # rot90 undoes the packing; a chart of the other side is then turned to flow the same way.
        self.name, self.turn, self.scale, self.national = name, turn, scale, national
        b, m = np.rot90(buffer, -turn), np.rot90(mask, -turn)
        self.mask = m
        self.P, self.N, self.S = b[..., :3], b[..., 3:6], b[..., 6:8]
        rows, cols = np.nonzero(m)
        z = self.P[rows, cols, 2]
        self.flip = len(z) > 9 and np.corrcoef(cols, z)[0, 1] < -.5
        if self.flip:
            self.mask, self.P, self.N, self.S = (a[:, ::-1] for a in (self.mask, self.P, self.N, self.S))
        self.x, self.y, self.z = self.P[..., 0], self.P[..., 1], self.P[..., 2] - model.AFT
        self.run, self.girth = (-self.S[..., 0] if self.flip else self.S[..., 0]), self.S[..., 1]
        n = self.mask.shape
        self.colour = np.broadcast_to(GREY, n + (3,)).astype(np.float32).copy()
        self.rough, self.metal, self.height = np.full(n, .47, np.float32), np.zeros(n, np.float32), np.zeros(n, np.float32)
        self.source = np.zeros(n, np.float32)          # where dirt starts
        self.glow = np.zeros(n + (3,), np.float32)     # light given off with the reheat fully lit
        self.lines = 0
        self.lane = self.girth                         # which line of the airflow a texel lies on
        self.way = None
        self.seed = zlib.crc32(name.replace('_L', '_R').encode()) % 100000

    def follow_air(self, station):
        """Work out where the air runs over this chart. Straight aft on the body is not straight along a chart whose
        body swells or narrows, so each texel is given the girth, at one station, of the line of air it lies on."""
        rows, cols = np.nonzero(ndimage.binary_erosion(self.mask, iterations=3))
        inside = np.zeros(self.mask.shape, bool)
        inside[rows, cols] = True
        along, across = np.gradient(self.P, axis=1), np.gradient(self.P, axis=0)
        aft = np.array([0, 0, 1.]) - self.N * self.N[..., 2:3]
        dot = lambda a, b: (a * b).sum(-1)
        uu, uv, vv, a, b = dot(along, along), dot(along, across), dot(across, across), dot(along, aft), dot(across, aft)
        det = np.where(inside, uu * vv - uv * uv, 1.)
        ok = inside & (det > 1e-18)
        det = np.where(ok, det, 1.)
        u, v = np.where(ok, a * vv - b * uv, 1.), np.where(ok, b * uu - a * uv, 0.)
        drift = np.clip(v / np.where(np.abs(u) > 1e-12, u, 1.), -.6, .6)
        near = ndimage.distance_transform_edt(~ok, return_distances=False, return_indices=True)
        drift = ndimage.gaussian_filter(drift[near[0], near[1]], .01 * self.scale)
        n, m = self.mask.shape
        r = np.arange(n, dtype=float)
        way = np.empty((n, m))
        middle = self.mask.sum(0) * 1. - 1e6 * (np.abs(np.where(self.mask, self.z, np.nan) - station) < .5 / self.scale).any(0)
        j0 = int(middle.argmin())
        way[:, j0] = r
        for j in range(j0 + 1, m):
            way[:, j] = np.interp(r - (drift[:, j] + drift[:, j - 1]) / 2, r, way[:, j - 1], left=np.nan, right=np.nan)
            way[:, j] = self._on(way[:, j])
        for j in range(j0 - 1, -1, -1):
            way[:, j] = np.interp(r + (drift[:, j] + drift[:, j + 1]) / 2, r, way[:, j + 1], left=np.nan, right=np.nan)
            way[:, j] = self._on(way[:, j])
        k, c = np.polyfit(rows, self.girth[rows, cols], 1)
        self.way, self.lane = way, (k * way + c).astype(np.float32)

    @staticmethod
    def _on(v):
        """Carry a column on past its ends, where the air came in from outside the chart."""
        good = np.flatnonzero(np.isfinite(v))
        a, b = good[0], good[-1]
        i = np.arange(len(v))
        return np.where(i < a, v[a] - (a - i), np.where(i > b, v[b] + (i - b), v))

    def lane_at(self, z, **near):
        """The line of air that passes a place given by its station and its height or its distance from the middle."""
        (name, value), = near.items()
        off = np.where(self.mask, np.abs(self.z - z) + np.abs(np.abs(getattr(self, name)) - value), 9)
        return float(self.lane.ravel()[off.argmin()])

    def in_air(self, cells, seed):
        """Smooth noise drawn out along the airflow."""
        n, m = self.mask.shape
        if self.way is None:
            return noise((n, m), cells, seed)
        lo = self.way.min()
        tall = int(self.way.max() - lo) + 2
        return ndimage.map_coordinates(noise((tall, m), (cells[0] * tall / n, cells[1]), seed), [self.way - lo, np.broadcast_to(np.arange(m, dtype=float), (n, m))], order=1)

    def slope(self, f):
        """How fast a field changes for each metre of surface."""
        gy, gx = np.gradient(f)
        return np.maximum(np.hypot(gx, gy) * self.scale, 1e-3)

    def away(self, f, c):
        return np.abs(f - c) / self.slope(f)

    def uneven(self, low=.25):
        """How strongly a line shows along its length: filler, wear and touched-up paint hide parts of it."""
        self.lines += 1
        n = self.mask.shape
        a = noise(n, (n[0] / self.scale * 2.2, n[1] / self.scale * 2.2), self.seed + 40 + self.lines)
        return np.clip(.78 + .62 * a, low, 1.35)

    def cut(self, d, where=True, width=.0042, depth=1., dirt=1.):
        """A joint: a narrow groove, slightly darker and rougher than the paint beside it, its weight changing along it."""
        v = self.uneven()
        g = np.clip(1.25 - d / (width * (.55 + .45 * v)), 0, 1) * where * np.minimum(v, 1)
        self.height -= g * depth * .0011
        self.colour *= 1 - .42 * g[..., None] * min(1, depth)
        # The paint beside a joint is handled, and holds a little grime.
        near = np.exp(-np.minimum(d / .020, 9) ** 2) * where * np.clip(v - .35, 0, 1)
        self.colour *= 1 - .055 * near[..., None] * min(1, depth)
        self.rough += .16 * g * depth + .03 * near
        self.source = np.maximum(self.source, g * dirt * v)

    def rivets(self, d, along, where=True, pitch=.045, size=.0042):
        """A row of flush fasteners at distance 0 of d, spaced along another coordinate. Some have lost their paint,
        some weep."""
        t = np.abs((along / pitch) % 1 - .5) * pitch
        g = np.clip(1.4 - np.hypot(d, t) / size, 0, 1) * where
        odd = np.sin(np.floor(along / pitch) * 12.9898 + self.lines) * 43758.5453 % 1
        self.height -= g * .00035
        self.rough += .10 * g
        self.colour *= 1 - (.24 * (odd < .7) - .16 * (odd > .9)) [..., None] * g[..., None]
        self.source = np.maximum(self.source, g * .55 * (odd < .22))

    def patches(self, a, edges, b, bands, amount=.05):
        """Panels that were painted, cleaned or replaced at different times: a tone for each cell of a grid."""
        i, j = np.searchsorted(edges, a), np.searchsorted(bands, b)
        r = np.random.RandomState(self.seed + 7).uniform(-1, 1, (len(edges) + 1, len(bands) + 1, 3))
        tone = r[i, j]
        self.colour *= 1 + (amount * tone[..., :1] + amount * .22 * tone[..., 1:2] * np.array([1, 0, -1])).astype(np.float32)
        self.rough += (tone[..., 2] * amount * .55).astype(np.float32)

    def scuff(self, amount):
        """Boots and tools: small pale scratches and dull rubbed spots."""
        n = self.mask.shape
        rows, cols = n[0] / self.scale, n[1] / self.scale
        fine = np.clip(noise(n, (rows * 60, cols * 60), self.seed + 21) - 1.7, 0, 1)
        rub = np.clip(noise(n, (rows * 7, cols * 5), self.seed + 22) + .1, 0, 1.4)
        self.colour *= 1 - (.07 * rub * amount)[..., None]
        self.blend(GREY * 1.35, fine * .40 * amount)
        self.rough += (.09 * rub - .10 * fine) * amount

    def joint(self, f, c, where=True, along=None, both=True, **kw):
        d = self.away(f, c)
        self.cut(d, where, **kw)
        if along is not None:
            for s in ((1, -1) if both else (1,)):
                self.rivets(np.abs((f - c) / self.slope(f) - s * .018), along, where)

    def door(self, a, a0, a1, b, b0, b1, r=.02, tone=0., raised=0., depth=.8, fasteners=True):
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
        self.rough += inside * tone * .5
        self.height += inside * raised
        self.cut(np.abs(d), near, depth=depth)
        if fasteners:
            self.rivets(np.abs(d + .015), np.where(u > v, b / kb, a / ka), near, .04)

    def smear(self, length):
        """What starts at `source`, dragged aft and thinned out over `length` metres."""
        k = math.exp(-1 / (length * self.scale))
        drag = lambda a: lfilter([1 - k], [1, -k], a, axis=1) * length * self.scale / 9
        if self.way is None:
            return drag(self.source * self.mask)
        # Straighten the lines of air out into rows, drag along those, and lay the result back.
        n, m = self.mask.shape
        lo = self.way.min()
        rows, across = np.arange(int(self.way.max() - lo) + 2), np.arange(m, dtype=float)
        at = np.stack([np.interp(rows + lo, self.way[:, j], np.arange(n), left=-9, right=n + 9) for j in range(m)], 1)
        flat = ndimage.map_coordinates(self.source * self.mask, [at, np.broadcast_to(across, at.shape)], order=1)
        return ndimage.map_coordinates(drag(flat), [self.way - lo, np.broadcast_to(across, (n, m))], order=1)

    def blend(self, colour, amount):
        a = np.clip(amount, 0, 1)[..., None]
        self.colour = self.colour * (1 - a) + np.asarray(colour) * a

    def stamp(self, picture, centre, up, normal, height, colour, strength=1., reach=.25, national=False, slant=0.):
        """A marking laid on from outside: `picture` is a mask, upright as a person beside the aircraft sees it."""
        if national and not self.national:
            return
        n, u = np.array(normal, float), np.array(up, float)
        n /= np.linalg.norm(n)
        u -= n * (u @ n)
        u /= np.linalg.norm(u)
        r = np.cross(u, n)
        d = self.P - np.array(centre)
        h, w = picture.shape
        a, b, c = d @ r, d @ u, d @ n
        a = a - slant * b
        i, j = (.5 - b / height) * h - .5, a / height * h + w / 2 - .5
        ok = self.mask & (np.abs(c) < reach) & (self.N @ n > .45) & (i > -1) & (j > -1) & (i < h) & (j < w)
        if not ok.any():
            return
        ink = np.zeros(self.mask.shape, np.float32)
        ink[ok] = ndimage.map_coordinates(picture, [i[ok], j[ok]], order=1, mode='constant')
        self.blend(colour, ink * strength)
        if not national:         # the markings are a sheet of colour alone, so the finish under them must not change
            self.rough = self.rough * (1 - ink * .5) + .52 * ink * .5

    def vent(self, a, a0, a1, b, b0, b1, bars=8, lean=0.):
        """Louvres: a row of dark slots."""
        sa, sb = self.slope(a), self.slope(b)
        t = (a - a0 + (b - b0) * lean) / (a1 - a0)
        ok = within(t, 0, 1) & within(b, b0, b1)
        s = np.abs((t * bars) % 1 - .5)
        g = np.clip((.30 - s) * (a1 - a0) / bars * self.scale / np.median(sa) + .5, 0, 1) * ok
        self.blend([.012, .012, .013], g)
        self.height -= g * .004
        self.rough = self.rough * (1 - g) + .9 * g
        self.source = np.maximum(self.source, g * 1.2)

    def hole(self, d, radius, soft=.004):
        g = np.clip((radius - d) / soft + .5, 0, 1)
        self.blend([.004, .004, .004], g)
        self.metal *= 1 - g
        self.rough = self.rough * (1 - g) + .95 * g
        self.height -= g * .01

    def finish(self, dirt=1., flow=True):
        """Tone, grime and wear common to all painted surfaces."""
        n = self.mask.shape
        rows, cols = n[0] / self.scale, n[1] / self.scale
        tone = noise(n, (rows * 1.3, cols * .8), self.seed) * .050 + noise(n, (rows * 5, cols * 2.2), self.seed + 1) * .026
        self.colour *= 1 + tone[..., None] * [1.05, 1, .94]
        self.rough += noise(n, (rows * 9, cols * 3), self.seed + 2) * .030 + noise(n, (rows * 2, cols * .8), self.seed + 3) * .045 - tone * .5
        if flow:
            streak = np.clip(self.in_air((rows * 26, cols * .7), self.seed + 4) * .7 + .45, 0, 2.2)
            trail = self.smear(.60) * streak + self.smear(.10) * .8
            self.blend(STAIN, np.clip(trail * .34 * dirt, 0, .62))
            self.rough += np.clip(trail * .16, 0, .20)
            film = np.clip(self.in_air((rows * 18, cols * .45), self.seed + 5) - .25, 0, 2) * np.clip(noise(n, (rows * 1.6, cols * .6), self.seed + 15) * .7 + .6, 0, 1.6)
            self.blend(STAIN, film * .085 * dirt)
            self.rough += film * .05
        # Paint is not perfectly flat: a very shallow ripple that only shows in a reflection.
        self.height += noise(n, (rows * 5, cols * 5), self.seed + 6) * .00016

    def back(self, a):
        if self.flip:
            a = a[:, ::-1]
        return np.rot90(a, self.turn)


def lettering(text, size=96):
    font = ImageFont.load_default(size)
    x0, y0, x1, y1 = font.getbbox(text, stroke_width=2)
    im = Image.new('L', (x1 - x0 + 4, y1 - y0 + 4))
    ImageDraw.Draw(im).text((2 - x0, 2 - y0), text, font=font, fill=255, stroke_width=2, stroke_fill=255)
    return np.asarray(im, np.float32) / 255


def disc(r0, r1, size=256):
    a = (np.arange(size) + .5) / size * 2 - 1
    d = np.hypot(*np.meshgrid(a, a))
    return (np.clip((r1 - d) * size / 2 + .5, 0, 1) * np.clip((d - r0) * size / 2 + .5, 0, 1)).astype(np.float32)


BAR = np.pad(np.ones((60, 60), np.float32), 1)
SIDE = {'_R': 1, '_L': -1}


def roundel(c, centre, up, normal, size):
    c.stamp(disc(.42, .98), centre, up, normal, size, PALE_BLUE, .9, national=True)
    c.stamp(disc(-1, .42), centre, up, normal, size, PALE_RED, .9, national=True)


def tiles(c):
    """The ring of heat-worn tiles at the end of the fuselage: straight joints, square to the engine."""
    # Spaced by angle round the engine's middle, so that a joint runs straight aft whatever the skin does beside it.
    a = np.arctan2(np.abs(c.x) - .50, c.y + .06) * .54
    on = c.z > 4.47
    # Over the parachute housing the sleeve is one piece.
    plain = (np.abs(c.x) < .27) & (c.y > .28)
    a = np.where(plain, 0., a)
    each = np.sin(np.floor(a / .092 + .5) * 7.77) * 951.13 % 1
    c.blend(GREY * 1.22 * [1.04, 1, .92], on * .75)
    c.colour *= 1 + (on * (each - .5) * .22)[..., None]
    c.blend(np.array([.13, .098, .068]), on * (step(c.z, 4.50, 4.78) * .42 + .10 * each))
    c.rough += on * .10
    c.cut(np.abs(((a / .092) % 1) - .5) * .092, on & ~plain, depth=1., width=.0050, dirt=.2)
    c.joint(c.z, 4.47, depth=1.1, width=.0050)
    c.joint(c.z, model.Z_TAIL + model.AFT, depth=.9, width=.0045, both=False)
    c.rivets(np.abs(c.z - 4.50), a, True, .046)


def formation(c, centre, normal, length, height, parts=3):
    """A formation light: pale panes in a darker frame."""
    c.stamp(np.pad(np.ones((20, 20), np.float32), 1), centre, (0, 1, 0), normal, height * 1.5, GREY * .66, slant=0.) if parts == 1 else None
    wide = max(4, round(40 * length / height))
    pane = np.zeros((40, wide), np.float32)
    for k in range(parts):
        pane[4:36, round(k * wide / parts) + 2:round((k + 1) * wide / parts) - 2] = 1
    c.stamp(np.pad(np.ones((40, wide), np.float32), 1), centre, (0, 1, 0), normal, height * 42 / 40, GREY * .72)
    c.stamp(np.pad(pane, 1), centre, (0, 1, 0), normal, height * 42 / 40, STRIP)


# ---------------------------------------------------------------- the charts

def upper_body(c, s):
    z, y, x, g = c.z, c.y, np.abs(c.x), c.girth
    aft, nose = z > -6.45, z < -6.45
    c.follow_air(.05)
    lane, at = c.lane, c.lane_at
    c.blend(RADOME, step(-z, 6.446, 6.454))
    c.rough -= .06 * nose
    c.joint(z, -6.45, depth=1.8, width=.006)
    c.rivets(np.abs(z + 6.425), g, aft, .05)
    c.blend(np.array([.05, .05, .05]), step(-z, 8.39, 8.41) * .8)      # the pitot tip
    stations = (-5.62, -4.62, -3.42, -2.28, -1.22, .05, 1.05, 2.22, 3.28)
    c.patches(z, np.array((-6.45,) + stations + (4.47,)), lane, np.sort([at(.05, y=v) for v in (.34, .52, .72)] + [at(.05, x=v) for v in (.62, .36)]), .060)
    for v, lo, hi in ((-5.62, 0, 1.5), (-4.62, 0, 1.5), (-3.42, 0, 1.52), (-2.28, 0, 3), (.05, 0, 3), (2.22, 0, 3)):
        c.joint(z, v, within(y, lo, hi), along=g)
    for v in (-1.22, 1.05, 3.28):
        c.joint(z, v, along=g, depth=.5, both=False)
    c.joint(y, 1.02, within(z, -6.45, -2.28), along=z)
    c.joint(y, 1.44, within(z, -5.62, -2.9), along=z, both=False, depth=.6)
    spine = np.interp(z, [-2.4, 0, 3, 4.6], [.24, .20, .18, .16])
    c.joint(x - spine, 0, (z > -2.28) & (y > .7), along=z)
    c.joint(lane, at(.05, y=.80), within(z, -2.28, 3.28), along=z, depth=.7)
    for a in ((-5.45, -5.05, .72, .93, .02), (-4.95, -4.72, 1.08, 1.30, -.02), (-4.45, -3.62, .66, .92, .015), (-3.25, -2.5, .62, .86, -.015), (-3.2, -2.75, 1.12, 1.34, .02),
              (-2.05, -1.45, .42, .66, .015), (-1.02, -.55, .40, .62, -.02)):
        c.door(z, a[0], a[1], y, a[2], a[3], tone=a[4] * 2.5)
    # Aft of there the shoulders swell over the engines, where a line of one height would wander: doors follow the air.
    for a in ((.25, .82, .34, .58, .02), (1.2, 2.05, .30, .50, -.012), (2.4, 3.1, .22, .42, .015), (3.45, 4.1, .16, .36, -.02)):
        c.door(z, a[0], a[1], lane, *sorted(at((a[0] + a[1]) / 2, y=v) for v in a[2:4]), tone=a[4] * 2.5)
    for a in ((-1.30, -.88, -.07), (-.45, -.03, .05), (.40, .82, -.10), (1.25, 1.67, .04), (2.05, 2.62, -.05), (3.35, 4.05, .035)):
        c.door(z, a[0], a[1], lane, *sorted(at((a[0] + a[1]) / 2, x=v) for v in (.44, .72)), r=.06, tone=a[2], depth=.7)
    if s < 0:      # crew ladder and step on the port side
        c.door(z, -5.35, -5.18, y, 1.08, 1.30, tone=-.05)
        c.door(z, -4.40, -4.24, y, 1.08, 1.24, tone=-.05)
    c.vent(z, -2.62, -2.14, y, .54, .68, 9, lean=.25)
    c.vent(z, -3.98, -3.70, y, .885, .925, 4)
    # The spine is a darker, duller panel, and it and the shoulders are walked on.
    top = step(spine - x, -.004, .004) * (z > -2.28) * (y > .7)
    c.colour *= 1 - .13 * top[..., None]
    c.rough += .05 * top
    c.scuff(step(y, .60, .95) * step(z, -2.6, -1.8) * step(-z, -4.3, -3.6))
    # Grime gathers in the hollow beside the spine and runs aft from the canopy.
    c.blend(STAIN, np.exp(-((x - spine - .035) / .045) ** 2) * (z > -2.2) * (y > .5) * np.clip(.20 + .16 * noise(z.shape, (4, 14), c.seed + 12), 0, .5))
    if s < 0:
        # The auxiliary power unit's exhaust leaves a smear that climbs as it goes aft.
        rise = y - .40 - .16 * np.clip(z, 0, 2)
        smoke = np.exp(-(rise / (.09 + .10 * np.clip(z + .1, 0, 2))) ** 2) * step(z, -.16, .06) * np.exp(-np.maximum(z, 0) / .75)
        c.blend(SOOT, np.clip(smoke * (.80 + .22 * noise(z.shape, (18, 14), c.seed + 31)), 0, .88))
        c.source = np.maximum(c.source, 9 * (np.hypot(z + .05, (y - .36) / .8) < .07))
        c.hole(np.hypot(z + .05, (y - .36) / .8), .068)
    else:
        c.source = np.maximum(c.source, 6 * (np.hypot((z + 2.36) / 2.2, y - .475) < .035))
        c.hole(np.hypot((z + 2.36) / 2.2, y - .475), .036)
    # Exhaust dirt settles ahead of the nozzles and gets heavier towards them.
    drift = np.clip(.55 + .45 * c.in_air((26, 7), c.seed + 32), 0, 1.6)
    c.blend(STAIN, step(z, 2.3, 4.6) * .34 * drift * (1 - .6 * top))
    tiles(c)
    out = (s, .18, 0)
    formation(c, (s * .68, 1.225, -3.95 + model.AFT), out, .95, .062)
    formation(c, (s * .90, .74, 2.62 + model.AFT), (s, .5, 0), .52, .062, 2)
    roundel(c, (s * .93, .92, -1.95 + model.AFT), (0, 1, 0), (s, .45, 0), .46)
    c.stamp(lettering(SERIAL), (s * .98, .52, 3.45 + model.AFT), (0, 1, 0), (s, .45, 0), .20, LETTER)
    for text, at, h in (('RESCUE', (-4.86, 1.36), .035), ('NO STEP', (-3.3, 1.50), .035), ('DANGER', (-5.0, .90), .045), ('NO STEP', (.9, .30), .045)):
        c.stamp(lettering(text), (s * .75, at[1], at[0] + model.AFT), (0, 1, 0), out, h, LETTER, .7, .5)
    c.stamp(np.tril(np.ones((60, 60), np.float32)), (s * .7, 1.30, -5.12 + model.AFT), (0, 1, 0), out, .07, PALE_RED, .8, .5)


def lower_nose(c, s):
    c.blend(RADOME, step(-c.z, 6.446, 6.454))
    c.joint(c.z, -6.45, depth=1.8, width=.006)
    for v in (-5.62, -4.62, -3.9):
        c.joint(c.z, v, along=c.girth)
    x = np.abs(c.x)
    c.door(c.z, -6.2, -5.75, x, .14, .30, tone=-.02)
    c.door(c.z, -5.45, -4.8, x, .10, .38, tone=.05)
    c.patches(c.z, np.array([-6.45, -5.62, -4.62, -3.9]), x, np.array([.2, .4]), .05)
    c.blend(STAIN, step(c.z, -6.2, -4.6) * .16 * np.clip(noise(x.shape, (20, 3), c.seed + 33) + .5, 0, 1.5))


def belly(c, s):
    z, y, x = c.z, c.y, np.abs(c.x)
    c.follow_air(.35)
    c.joint(z, -3.36, depth=1.1, along=c.girth)          # the hinged lower lip
    for v in (-2.28, -.95, .35, 2.22, 3.28):
        c.joint(z, v, along=c.girth)
    c.joint(x, .33, z > -.9, along=z)
    c.patches(z, np.array([-3.36, -2.28, -.95, .35, 2.22, 3.28]), x, np.array([.33, .85]), .065)
    c.door(z, -3.2, -2.5, y, -.12, .22, tone=.015)
    c.door(z, -2.0, -1.2, x, .42, .80, tone=-.02)
    c.door(z, -.7, .1, x, .42, .82, tone=.02)
    c.door(z, 2.4, 3.1, x, .40, .85, tone=-.02)
    c.door(z, 3.4, 4.1, x, .35, .75, tone=.02)
    c.vent(z, 1.95, 2.15, x, .50, .72, 4)
    # Oil, water and exhaust find the belly.
    c.blend(STAIN, np.clip(c.in_air((30, 3), c.seed + 9) + .1, 0, 1.4) * step(z, -1.5, 3) * .26)
    c.blend(SOOT, step(z, 3.0, 4.6) * .22 * np.clip(c.in_air((24, 5), c.seed + 10) + .6, 0, 1.4))
    tiles(c)
    c.stamp(lettering('INTAKE'), (s * .97, .15, -3.45 + model.AFT), (0, 1, 0), (s, 0, 0), .045, PALE_RED, .8)


def wing(c, s, upper):
    z, x = c.z, np.abs(c.x)
    le = z - (model.LE_Z + (x - model.LE_X) * model.SWEEP)
    hinge = z - np.interp(x, [1.28, 3.2, 5.1], [3.55, 3.66, 3.75])
    inside = (le > .55)
    c.patches(x, np.array([1.72, 2.6, 3.2, 4.0, 4.62]), hinge, np.array([-1.9, -.62, -.11]), .050)
    for d in (.62, 1.9):
        c.joint(hinge + d, 0, inside, along=x, depth=.45)
    c.joint(le - .72, 0, x > 1.4, along=x, both=False)
    for v in (1.72, 3.2, 4.62):
        c.joint(x, v, inside & (hinge < -.02), along=z, depth=.45, both=False)
    c.joint(hinge + .11, 0, x > 1.3, along=x, both=False, depth=.6)
    if upper:
        c.door(hinge, -.52, -.20, x, 1.9, 2.3, tone=.02)
        c.door(hinge, -.52, -.20, x, 3.45, 3.8, tone=-.02)
        c.door(hinge, -1.4, -1.0, x, 2.6, 3.05, tone=-.015)
        if s < 0:
            roundel(c, (s * 4.21, -.08, 2.91 + model.AFT), (0, 0, -1), (0, 1, 0), .46)
        # A worn walkway by the body: rougher, darker paint with an edge, and scratches.
        walk = step(1.98 - x, 0, .012) * inside * (hinge < -.12)
        c.colour *= 1 - .10 * walk[..., None]
        c.rough += .10 * walk
        c.scuff(walk + .25 * step(2.9 - x, 0, .9))
        c.blend(STAIN, step(1.62 - x, 0, .34) * np.clip(.24 + .15 * noise(z.shape, (6, 12), c.seed + 11), 0, .5))
        c.stamp(lettering('NO STEP'), (s * 2.75, 0, 3.29 + model.AFT), (0, 0, -1), (0, 1, 0), .06, LETTER, .7)
    else:
        for v in (2.4, 3.55, 4.65):
            c.door(x, v - .10, v + .10, hinge, -2.0 if v < 3 else -1.5 if v < 4 else -.95, -.7 if v < 4 else -.45, tone=-.03)
        if s > 0:
            roundel(c, (s * 4.17, -.2, 2.91 + model.AFT), (0, 0, -1), (0, -1, 0), .46)
        c.vent(z, 1.95, 2.12, x, 1.45, 1.62, 3)
    # The slat's leading edge is worn back to a harder, smoother finish.
    front = step(.075 - le, 0, .03)
    c.blend(GREY * .62, front * .85)
    # Flying in rain and grit rubs the edge back in spots.
    c.blend(GREY * 1.5, step(.022 - le, 0, .012) * np.clip(noise(z.shape, (60, 40), c.seed + 13) - .3, 0, 1) * .6)
    c.colour *= 1 - .07 * (step(.52 - le, 0, .01) * step(x, 1.95, 1.96))[..., None]
    c.rough -= .08 * front
    c.source = np.maximum(c.source, .8 * (np.abs(hinge + .008) < .006))
    # Grease works out of the flaperon's hinge.
    c.blend(STAIN, np.exp(-(hinge / .035) ** 2) * .30 * np.clip(.7 + noise(z.shape, (30, 30), c.seed + 14) * .5, 0, 1.4))


def flap(c, s, upper):
    x = np.abs(c.x)
    c.joint(c.z, 4.22, along=x, both=False, depth=.6)
    for v in (2.55, 4.45):
        c.joint(x, v, along=c.z, depth=.6)
    hinge = c.z - np.interp(x, [1.28, 3.2, 5.1], [3.55, 3.66, 3.75])
    c.colour *= .94
    c.source = np.maximum(c.source, 1.1 * (hinge < .02) * np.clip(noise(x.shape, (50, 8), c.seed + 17) - .2, 0, 1))
    c.blend(STAIN, step(2.3 - x, 0, .7) * .24 + step(.10 - hinge, 0, .09) * .22)
    c.blend(GREY * 1.35, step(hinge, .60, .66) * np.clip(noise(x.shape, (260, 160), c.seed + 18) - .8, 0, 1) * .4)


def foreplane(c, s, upper):
    x = np.abs(c.x)
    le = c.z - (-6.15 + (x - .53) * 1.03)
    c.joint(le - .16, 0, along=x, both=False)
    c.joint(x, .80, le > .1, along=c.z)
    c.joint(c.z, -4.83 + 0, x < 1.7, along=x, both=False)
    c.blend(GREY * .62, step(.05 - le, 0, .02) * .85)
    c.colour *= .92
    c.blend(STAIN, np.exp(-((c.z + 5.40) / .22) ** 2) * step(.85 - x, 0, .3) * .35)
    if upper:
        c.stamp(lettering('NO STEP'), (s * 1.12, .75, -4.98 + model.AFT), (0, 0, -1), (0, 1, 0), .055, LETTER, .8)


def fin(c, s):
    z, y = c.z, c.y
    le = (z - (3.21 + (y - 1.25) / .68)) * .57
    hinge = z - (5.13 + (y - .74) * .728)
    main = (hinge < -.01) & (y < 2.95)
    c.patches(hinge, np.array([-1.2, -.55, .004]), y, np.array([1.05, 1.9]), .045)
    c.joint(le - .11, 0, main, along=y, both=False)
    c.joint(hinge + .16, 0, main, along=y, depth=.7)
    # Rows of fasteners over the spars, without joints.
    for v in (.42, .70, 1.0, 1.35):
        c.rivets(np.abs(hinge + v) * .81, y, main & (le > .16), .05)
    c.joint(y, 1.12, main & (le > .1), along=z, depth=.7)
    c.joint(y, 2.60, (y < 2.95) & (le > .1) & (hinge < .3), depth=.5)
    # A bare metal strip covers the rudder's hinge.
    strip = step(hinge, -.064, -.060) * step(-hinge, .004, .008) * (y < 2.86) * (y > .9)
    c.blend(np.array([.40, .39, .355]), strip * np.clip(.72 + .30 * noise(z.shape, (30, 8), c.seed + 16), 0, 1))
    c.metal = np.maximum(c.metal, strip * .45)
    c.rough -= strip * .08
    c.cut(np.abs(hinge + .062), main, depth=.8)
    c.colour *= 1 - .05 * (hinge > 0)[..., None]
    # The cap is a different material and weathers darker.
    cap = step(y, 2.948, 2.954)
    c.blend(np.array([.150, .160, .146]), cap)
    c.rough += .06 * cap
    c.joint(y, 2.95, depth=1.2)
    c.blend(GREY * .62, step(.035 - le, 0, .02) * .8 * (y < 2.95))
    c.blend(STRIP, step(.030 - le, 0, .006) * step(y, 1.55, 1.56) * step(-y, -2.12, -2.11) * .85)
    c.blend(SOOT, step(1.25 - y, 0, .5) * step(z, 3.4, 5.2) * .26 * np.clip(.7 + .5 * noise(z.shape, (16, 5), c.seed + 19), 0, 1.4))
    c.door(z, 4.6, 5.0, y, .98, 1.18, tone=.02)
    c.source = np.maximum(c.source, 1.2 * (np.abs(hinge) < .008) * (y < 2.95))
    n = (s, 0, 0)
    # Fin flash: red leads on both sides, and its ends lean with the rudder's hinge.
    lean = -s * .728
    c.stamp(BAR, (0, 1.42, 5.02 + model.AFT), (0, 1, 0), n, .30, PALE_BLUE, .9, national=True, slant=lean)
    c.stamp(np.pad(np.ones((60, 30), np.float32), 1), (0, 1.42, 4.945 + model.AFT), (0, 1, 0), n, .30, PALE_RED, .95, national=True, slant=lean)
    c.stamp(lettering(SERIAL[2:]), (0, 2.62, 5.95 + model.AFT), (0, 1, 0), n, .20, np.array([.60, .62, .60]), .9)


def shroud(c, s):
    r = c.run
    c.colour[:] = TITANIUM
    c.metal[:] = .70
    c.rough[:] = .40
    warm = noise(r.shape, (9, 5), c.seed + 1)
    c.colour *= (1 + .16 * warm + .07 * noise(r.shape, (50, 3), c.seed + 3))[..., None]
    c.blend(np.array([.150, .124, .104]), step(r, .45, 1.0) * .50 + .18 * np.clip(warm, 0, 1))
    c.blend(np.array([.13, .15, .20]), np.exp(-((r - .80) / .09) ** 2) * .35)      # the blue of overheated metal
    turn = c.girth / (math.tau * .528)
    for k in range(5):
        c.joint(turn, (k + .35) / 5, along=r, depth=.8)
    c.joint(r, .92, along=c.girth)
    c.source = np.maximum(c.source, 1.5 * (r < .50) * (r > .44))
    c.rough += .05 * noise(r.shape, (60, 4), c.seed + 2)


def band(c, s):
    c.colour[:] = TITANIUM * .70
    c.metal[:] = .85
    c.rough[:] = .46
    c.colour *= (1 + .16 * noise(c.run.shape, (40, 3), c.seed))[..., None]


def flaps(c, s):
    r = c.run
    c.colour[:] = np.array([.222, .206, .186])
    c.metal[:] = .62
    c.rough[:] = .42
    ribs = .5 + .5 * np.sin(r / .0165 * math.tau)
    c.height += ribs * .0007 * within(r, .05, .62)
    c.colour *= (1 - .10 * ribs + .10 * noise(r.shape, (34, 4), c.seed))[..., None]
    c.blend(np.array([.055, .046, .040]), step(r, .30, .70) * .55)
    c.blend(np.array([.15, .17, .22]), np.exp(-((r - .16) / .07) ** 2) * .3)
    c.cut(np.abs(r - .05), depth=.8)
    c.cut(np.abs(r - .635), depth=.8)


RAMP = np.array([[.004, .0006, .0001], [.060, .0135, .0012], [.190, .056, .0060], [.420, .165, .022], [.800, .420, .090], [1., .70, .27]])


def heat(t):
    """The colour a lit surface gives off: 0 is out of the flame's reach, 1 is the flame."""
    t = np.clip(t, 0, 1) * (len(RAMP) - 1)
    i = np.minimum(t.astype(int), len(RAMP) - 2)
    f = (t - i)[..., None]
    return RAMP[i] * (1 - f) + RAMP[i + 1] * f


def petals(c, s):
    """The inside of the nozzle, from the throat to a dark lip."""
    a, z = c.girth / (.40 * math.tau), c.z - 5.40
    c.colour[:] = np.array([.052, .047, .041])
    c.metal[:] = .25
    c.rough[:] = .74
    mottle = noise(z.shape, (46, 7), c.seed) * .5 + noise(z.shape, (110, 22), c.seed + 1) * .4
    c.colour *= np.clip(1 + .42 * mottle, .3, 2)[..., None]
    c.blend(np.array([.15, .137, .115]), np.clip(mottle - .55, 0, 1) * .7)
    c.blend(np.array([.014, .013, .012]), step(.05 - z, 0, .12) * .8 + step(z, .58, .66) * .4)
    each = np.sin(np.floor(a * 30 + .5) * 5.31) * 913.7 % 1
    c.colour *= (.86 + .28 * each)[..., None]
    for k in range(30):
        c.cut(c.away(a, (k + .5) / 30), depth=1.2, width=.006)
    for v in (.17, .33):
        c.cut(np.abs(z - v), depth=.6)
    seam = np.clip(1 - np.abs(((a * 30) % 1) - .5) * .083 / .010, 0, 1)
    t = np.interp(z, [-.10, .12, .20, .34, .50, .62, .675], [.86, .78, .66, .47, .30, .12, .02])
    t = t + (each - .5) * .10 * (z > .16) + .035 * mottle - .16 * seam * (z > .16) + .07 * np.exp(-((z - .185) / .014) ** 2)
    c.glow[:] = heat(t)


def liner(c, s):
    """The jet pipe: a sooty corrugated sheet with rows of cooling holes, brighter the nearer it is to the flame."""
    r = c.run
    c.colour[:] = np.array([.034, .030, .026])
    c.metal[:] = .35
    c.rough[:] = .72
    mottle = noise(r.shape, (30, 5), c.seed) * .6 + noise(r.shape, (70, 12), c.seed + 1) * .4
    c.colour *= np.clip(1 + .35 * mottle, .4, 2)[..., None]
    wave = np.sin(r / .046 * math.tau)
    c.height += wave * .0016
    c.colour *= (1 + .16 * wave)[..., None]
    holes = np.clip(1.5 - np.hypot(((r / .046) % 1 - .5) * .046, ((c.girth / .040) % 1 - .5) * .040) / .0045, 0, 1)
    c.colour *= 1 - .7 * holes[..., None]
    t = np.interp(r, [0, .15, .45, .75, .95], [.55, .62, .73, .88, .98])
    c.glow[:] = heat(t + .040 * mottle + .022 * wave - .10 * holes - .20 * np.exp(-(r / .018) ** 2))


def flame(c, s):
    """The far end of the pipe: black when dry, a wall of fire when lit, broken up by the gutters ahead of it."""
    r, a = np.hypot(c.run, c.girth), np.arctan2(c.run, c.girth)
    c.colour[:] = .010
    c.rough[:] = .9
    tongue = noise(r.shape, (9, 9), c.seed) * .5 + noise(r.shape, (24, 24), c.seed + 1) * .3
    t = np.interp(r, [0, .12, .24, .35, .41], [.80, .92, 1, .96, .84]) + .05 * tongue - .05 * (.5 + .5 * np.cos(a * 15)) * (r > .1)
    c.glow[:] = heat(t)


def pod(c, s):
    z, a = c.z, c.girth
    c.blend(RADOME * 1.12, step(2.62 - z, 0, .004))
    for v in (2.62, 3.02, 3.9):
        c.joint(z, v, along=a)
    c.patches(z, np.array([2.62, 3.02, 3.9, 4.36]), a, np.array([.3, .8]), .05)
    round_ = 2 * math.pi * model.POD_R
    if s > 0:
        # The decoy dispenser closes the starboard pod with a flat, dark-rimmed end.
        c.joint(z, 4.36, along=a)
        c.blend(np.array([.060, .062, .060]), step(z, 4.485, 4.49))
    else:
        c.blend(np.array([.108, .116, .110]), step(z, 4.20, 4.204))
        c.joint(z, 4.20, along=a)
    # Formation panes above and below the lamp on the outer side.
    for b in (.17, .33):
        for k in range(2):
            c.blend(STRIP, step(z, 3.28 + k * .17, 3.283 + k * .17) * step(-z, -3.44 - k * .17, -3.437 - k * .17) * step(.036 - np.abs(a - b * round_), 0, .003))
        c.cut(np.abs(np.maximum(np.abs(a - b * round_) - .046, np.abs(z - 3.445) - .185)), depth=.8)
    c.colour *= .96


def collar(c, s):
    tiles(c)


def flank(c, s):
    c.blend(STAIN, step(c.z, 2.6, 4.5) * .30)
    tiles(c)


def simple(c, s):
    c.joint(c.run, float(np.median(c.run[c.mask])), along=c.girth)


def scoop(c, s):
    c.joint(c.z, 3.02, along=c.girth)
    c.source = np.maximum(c.source, 1.5 * (np.abs(c.z - 3.50) < .02))


def chute(c, s):
    for v in (5.05, 5.62):
        c.joint(c.z, v, along=c.girth)
    c.blend(np.array([.165, .172, .150]), step(c.z, 5.62, 5.63))
    c.blend(SOOT, step(-c.y, -.52, -.26) * .55)
    c.blend(STAIN, step(c.z, 4.7, 6.1) * .30 * np.clip(.6 + .5 * noise(c.z.shape, (14, 5), c.seed + 8), 0, 1.3))


def pylon(c, s):
    c.joint(c.girth, -.08, along=c.run)
    c.joint(c.girth, -.46, along=c.run)
    for v in np.arange(.4, 8, .62):
        c.joint(c.run, v, along=c.girth, depth=.6)
    c.blend(STAIN, step(.5 - np.abs((c.girth + .30) / .30), 0, .5) * .06)


def brake(c, s):
    c.door(c.z, -2.0, -.66, c.x, -.24, .24, tone=.01, depth=.5)
    for v in (-1.6, -1.1):
        c.joint(c.z, v, along=c.x, depth=.6)


def bomb(c, s):
    r = c.run
    c.colour[:] = np.array([.070, .080, .046])
    c.rough[:] = .62
    c.blend(np.array([.17, .185, .18]), step(-r, -.62, -.615))
    c.blend(np.array([.10, .11, .085]), step(r, 2.05, 2.055) * .7)
    for v in (.62, .92, 2.05, 2.62):
        c.joint(r, v, along=c.girth)
    c.blend(np.array([.55, .36, .03]), within(r, 1.18, 1.235).astype(np.float32))


def missile(c, s):
    r = c.run
    c.colour[:] = np.array([.31, .325, .32])
    c.rough[:] = .38
    for v, colour in ((.30, [.55, .36, .03]), (1.22, [.17, .07, .03])):
        c.blend(np.array(colour), within(r, v, v + .055).astype(np.float32))
    for v in (.12, .62, 1.1, 2.2):
        c.joint(r, v, along=c.girth)
    c.stamp(lettering('ASRAAM'), (.08, 0, .1), (0, 1, 0), (1, 0, 0), .05, LETTER)
    c.stamp(lettering('ASRAAM'), (-.08, 0, .1), (0, 1, 0), (-1, 0, 0), .05, LETTER)


PAINTERS = {'top': upper_body, 'chin': lower_nose, 'belly': belly, 'wingtop': lambda c, s: wing(c, s, True), 'wingbelow': lambda c, s: wing(c, s, False),
            'flaptop': lambda c, s: flap(c, s, True), 'flapbelow': lambda c, s: flap(c, s, False), 'foretop': lambda c, s: foreplane(c, s, True),
            'forebelow': lambda c, s: foreplane(c, s, False), 'fin': fin, 'shroud': shroud, 'band': band, 'flaps': flaps, 'petals': petals, 'liner': liner, 'flame': flame, 'collar': collar, 'flank': flank, 'pod': pod,
            'rootfairing': simple, 'scoop': scoop, 'chute': chute, 'pylon1': pylon, 'pylon2': pylon, 'pylon3': pylon, 'airbrake': brake, 'bomb': bomb, 'missile': missile}
OPEN = ('collar', 'flank', 'fillet', 'top', 'fin', 'wingtop', 'wingbelow', 'shroud', 'band', 'flaps', 'scoop', 'chute', 'pod')
METALLIC = ('shroud', 'band', 'flaps', 'petals', 'liner', 'flame')
NATIONAL = ('top', 'fin', 'wingtop', 'wingbelow')       # the charts that carry the roundel or the fin flash


def paint(out, hero, charts, layout, blockers, draft=False):
    scale, places = layout
    size = pack.ATLAS
    buffer, owner, names = pack.geometry_buffer(hero, None, charts, layout)
    colour, marked, glow = (np.zeros((size, size, 3), np.float32) for _ in range(3))
    rough, metal, height = (np.zeros((size, size), np.float32) for _ in range(3))
    known = owner > 0
    for k, name in enumerate(names):
        x, y, turn, (h, w) = places[name]
        if turn % 2:
            h, w = w, h
        box = np.s_[y * pack.CELL:(y + h) * pack.CELL, x * pack.CELL:(x + w) * pack.CELL]
        if name.startswith('sw:'):
            c, r, m = model.SWATCHES[name[3:]]
            colour[box], marked[box], rough[box], metal[box] = c, c, r, m
            glow[box] = model.GLOW.get(name[3:], 0)
            known[box] = True
            continue
        mine = owner[box] == k + 1
        if not mine.any():
            continue
        data = buffer[box].copy()
        # Carry the geometry a little past the edge, so that lines run off it cleanly.
        near = ndimage.distance_transform_edt(~mine, return_distances=False, return_indices=True)
        data = data[near[0], near[1]]
        stem, side = (name[:-2], SIDE[name[-2:]]) if name[-2:] in SIDE else (name, 1)
        inside = lambda whole, part: np.where(mine[..., None] if whole.ndim == 3 else mine, c.back(part), whole[box])
        for national in (True, False) if stem in NATIONAL else (False,):
            c = Canvas(name, data, mine, turn, scale * charts[name]['density'], national)
            if stem in PAINTERS:
                PAINTERS[stem](c, side)
            c.finish(.5 if stem in METALLIC else 1., stem not in ('bomb', 'missile', 'petals', 'liner', 'flame'))
            if national:
                marked[box] = inside(marked, c.colour)
        for whole, part in ((colour, c.colour), (rough, c.rough), (metal, c.metal), (height, c.height), (glow, c.glow)):
            whole[box] = inside(whole, part)
        if stem not in NATIONAL:
            marked[box] = inside(marked, c.colour)
    # Occlusion at half size, then every map grown outward past its charts.
    half = np.s_[1::2, 1::2]
    lit = np.ones((size // 2, size // 2), np.float32)
    at = owner[half] > 0
    stores = np.isin(owner[half], [names.index(n) + 1 for n in ('bomb', 'missile')])
    use = at & ~stores
    points = buffer[half]
    lit[use] = pack.occlusion(points[use][:, :3], points[use][:, 3:6], blockers, 24 if draft else 144, 1100 if draft else 1800)
    weight = ndimage.gaussian_filter(use.astype(np.float32), 1.2)
    lit = np.where(use, ndimage.gaussian_filter(lit * use, 1.2) / np.maximum(weight, 1e-6), 1)
    near = ndimage.distance_transform_edt(~known, return_distances=False, return_indices=True)
    colour, marked, rough, metal, height, glow = (a[near[0], near[1]] for a in (colour, marked, rough, metal, height, glow))
    del near
    seen = ndimage.distance_transform_edt(~at, return_distances=False, return_indices=True)
    lit = lit[seen[0], seen[1]]
    # Skin buried under a fairing is black, and the far level's coarser fairings uncover some of it: hold it to a grey.
    skin = np.isin(owner[half][seen[0], seen[1]], [k + 1 for k, n in enumerate(names) if n.split('_')[0] in OPEN])
    lit = np.where(skin, np.maximum(lit, .42), lit)
    # Grime settles where the sky does not reach.
    big = np.asarray(Image.fromarray(lit).resize((size, size), Image.BILINEAR))
    flat = np.isin(owner, [0] + [names.index(n) + 1 for n in names if n.startswith('sw:')])
    for sheet in (colour, marked):
        sheet *= np.where(flat, 1, .80 + .20 * np.clip(big * 1.25, 0, 1))[..., None]
    encode, over = (np.clip(a, 0, 1) ** (1 / 2.2) for a in (colour, marked))
    # A one-level dither keeps the smooth greys from banding.
    grain = np.random.RandomState(7).uniform(-.5, .5, (size, size, 1)).astype(np.float32)
    save(out / 'typhoon_colour', np.clip(encode * 255 + grain + .5, 0, 255).astype(np.uint8))
    # The national markings are a sheet of their own: the finished colour wherever they change it, clear elsewhere.
    ink = ndimage.binary_dilation(np.abs(over - encode).max(-1) > .002, iterations=2)
    save(out / 'typhoon_markings', np.dstack([np.clip(spread(over, ink) * 255 + grain * ink[..., None] + .5, 0, 255), ink * 255]).astype(np.uint8), 88)
    # The light of the reheat, at a quarter of the size: it is all soft.
    q = np.clip(glow, 0, 1).reshape(size // 4, 4, size // 4, 4, 3).mean((1, 3)) ** (1 / 2.2)
    Image.fromarray(np.round(q * 255).astype(np.uint8)).save(out / 'typhoon_glow.webp', quality=90, method=4)
    gy, gx = np.gradient(height * scale)
    n = np.stack([-gx, gy, np.ones_like(gx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    save(out / 'typhoon_normal', np.round(n * 127 + 128).astype(np.uint8), 95)
    rough, metal = rough.clip(.05, 1), metal.clip(0, 1)
    mean = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
    ao, r, m = np.clip(lit * 1.04, 0, 1), mean(rough), mean(metal)
    pack8 = lambda *a: np.round(np.stack(a, -1) * 255).clip(0, 255).astype(np.uint8)
    save(out / 'typhoon_orm', pack8(ao, r, m))
    # The wet set: water fills the texture of the paint, more so on surfaces that face up, and beads and runs.
    up = np.clip(points[..., 4], 0, 1)[seen[0], seen[1]]
    beads = noise(r.shape, (420, 420), 91) * .05 + noise(r.shape, (60, 60), 92) * .05
    wet = np.clip(r * (.42 - .16 * up) + .02 + np.clip(beads, -.04, .16), .06, 1)
    save(out / 'typhoon_orm_wet', pack8(ao, wet, m))


def spread(colour, ink):
    """The colour of the ink carried on smoothly under the clear texels round it, so that a smaller mipmap or a blend
    between texels does not draw a dark rim. Each level fills what the finer one left empty."""
    colour, weight = colour * ink[..., None], ink.astype(np.float32)
    if ink.all() or min(ink.shape) == 1:
        return colour / np.maximum(weight, 1e-6)[..., None]
    n, m = (v // 2 for v in ink.shape)
    pool = lambda a: a.reshape(n, 2, m, 2, -1).sum((1, 3))
    w = pool(weight)[..., 0]
    coarse = spread(pool(colour) / np.maximum(w, 1e-6)[..., None], w > 0)
    whole = np.stack([np.asarray(Image.fromarray(coarse[..., k].astype(np.float32), 'F').resize((ink.shape[1], ink.shape[0]), Image.BILINEAR)) for k in range(3)], -1)
    return np.where(ink[..., None], colour, whole)


def save(path, pixels, quality=92):
    image = Image.fromarray(pixels)
    # Colour under clear texels is kept as given: it shows in the mipmaps.
    keep = {'exact': True} if image.mode == 'RGBA' else {}
    image.save(path.with_suffix('.webp'), quality=quality, method=4, **keep)
    # The light set for phones and the far level: half the size each way, colour and cover apart.
    size = (image.width // 2, image.height // 2)
    half = image.convert('RGB').resize(size, Image.BOX)
    if image.mode == 'RGBA':
        half.putalpha(image.getchannel('A').resize(size, Image.BOX))
    half.save(path.with_name(path.name + '_half.webp'), quality=quality, method=4, **keep)
