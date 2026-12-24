"""Paint the Wyvern's skin: textures/wyvern_skin.png, wyvern_bump.png and wyvern_orm.png.

    python tools/wyvern_skin.py [--out textures] [--no-shade]

Every mark is placed in metres on the shapes of wyvern_models.py, through the same charts the shapes take their
uv from, so a line that crosses from the wing to an aileron, or a roundel round the curve of the body, lies where
it would on the aircraft. The bump sheet holds panel joints and rivets, the orm sheet occlusion (red, measured
against the shapes with their gear and stores away), roughness (green) and metal (blue).

Scheme: Fleet Air Arm, 1953 to 1958: extra dark sea grey above, sky below and on the fin, type D roundels, black
spinner. Read off photographs (VZ765 at Stretton, an S Mk 4 in flight). The serial, WP350, falls after the
last one the type was given, and there is no unit badge or code.
Needs numpy, scipy, Pillow and moderngl.
"""
import argparse
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter, maximum_filter

sys.path.insert(0, str(Path(__file__).resolve().parent))
import wyvern_models as w  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OVER = 2                                               # painted at twice the size and brought down
N = w.SIZE * OVER
M = w.SCALE * OVER

GREY, SKY = (76, 84, 92), (174, 180, 158)
BLUE, WHITE, RED, BLACK = (32, 44, 86), (222, 222, 212), (164, 34, 38), (24, 25, 27)
SERIAL = 'WP350'
#         colour, roughness, metal
TONES = dict(metal=((150, 153, 152), .42, .75), dark=((26, 27, 29), .7, 0), rubber=((30, 30, 31), .88, 0), well=((118, 124, 104), .7, .05),
             spinner=((27, 28, 31), .36, 0), blade=((30, 31, 33), .5, 0), yellow=((205, 160, 38), .5, 0), cockpit=((42, 46, 45), .8, 0),
             leather=((58, 44, 34), .75, 0), helmet=((196, 194, 182), .45, 0), olive=((72, 74, 56), .6, 0), sky=(SKY, .52, 0), soot=((22, 20, 19), .95, .1),
             steel=((112, 110, 106), .36, .85), torpedo=((70, 74, 78), .38, .45), warhead=((58, 66, 54), .5, 0), grey=(GREY, .55, 0),
             red=((150, 14, 14), .3, 0), green=((14, 110, 60), .3, 0), hub=((160, 163, 160), .45, .5), cloth=((72, 82, 74), .9, 0))

# Where the grey ends on the body's side: (z, height).
DIVIDE = w.smooth_table([(-3.86, .47), (-3.2, .62), (-2.2, .84), (-.5, 1.02), (1.5, 1.0), (3.0, .84), (4.4, .76), (5.5, .73), (7.4, .73)])


def soft(d, half, blur=.5 / M):
    """1 within `half` metres of a line `d` metres away, with an edge a texel or so wide."""
    return np.clip((half + blur - np.abs(d)) / (2 * blur), 0, 1)


def between(v, a, b, blur=.5 / M):
    return np.clip((v - a) / (2 * blur) + .5, 0, 1) * np.clip((b - v) / (2 * blur) + .5, 0, 1)


def noise(shape, scale, seed):
    """Smooth noise about 0, one standard deviation about 1; `scale` in texels as (down, across)."""
    rng = np.random.default_rng(seed)
    small = [max(4, int(math.ceil(s / max(1, k / 3)))) for s, k in zip(shape, scale)]
    a = gaussian_filter(rng.standard_normal(small).astype('f4'), 3 / 2, mode='wrap')
    a /= a.std()
    return np.asarray(Image.fromarray(a).resize(shape[::-1], Image.BICUBIC), 'f4')


def lettering(text, tall):
    """(mask, height, width) of a line of block capitals, in metres."""
    font = None
    for name in ('arialbd.ttf', 'DejaVuSans-Bold.ttf'):
        try:
            font = ImageFont.truetype(name, 200)
            break
        except OSError:
            pass
    if font is None:
        raise SystemExit('no bold sans font to letter the serial with')
    a, b, c, d = font.getbbox(text)
    im = Image.new('L', (c - a + 8, d - b + 8), 0)
    ImageDraw.Draw(im).text((4 - a, 4 - b), text, font=font, fill=255)
    m = np.asarray(im, 'f4') / 255
    return m, tall, tall * m.shape[1] / m.shape[0]


def letters(mark, u, v):
    """The lettering's cover at (u across, v up) metres from its middle."""
    m, tall, wide = mark
    m = gaussian_filter(m, m.shape[0] / tall / M / 2.5)
    x, y = (u / wide + .5) * m.shape[1] - .5, (.5 - v / tall) * m.shape[0] - .5
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x - x0, y - y0
    pad = np.pad(m, 2)
    at = lambda i, j: pad[np.clip(j + 2, 0, pad.shape[0] - 1), np.clip(i + 2, 0, pad.shape[1] - 1)]
    return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy


class Chart:
    """One chart of the skin being painted: `z` runs across, `s` is the other coordinate of its texels."""

    def __init__(self, sheet, corner, size, z0, seed):
        self.sheet, self.corner, self.seed = sheet, corner, seed
        wide, tall = size
        self.box = slice(int(corner[1] * OVER), int((corner[1] + tall) * OVER)), slice(int(corner[0] * OVER), int((corner[0] + wide) * OVER))
        self.shape = tall * OVER, wide * OVER
        self.c = (np.arange(self.shape[1], dtype='f4') + .5) / M + z0
        self.r = (np.arange(self.shape[0], dtype='f4') + .5) / M
        self.colour = np.zeros((*self.shape, 3), 'f4')
        self.rough = np.full(self.shape, .55, 'f4')
        self.metal = np.zeros(self.shape, 'f4')
        self.bump = np.full(self.shape, .5, 'f4')
        self.joint = np.zeros(self.shape, 'f4')

    def fill(self, colour, cover=1.0):
        k = cover if np.isscalar(cover) else cover[..., None]
        self.colour += (np.array(colour, 'f4') - self.colour) * k

    def tint(self, factor, cover):
        self.colour *= 1 + (np.array(factor, 'f4') - 1) * np.asarray(cover)[..., None]

    def seam(self, cover, depth=1.0):
        self.joint = np.maximum(self.joint, cover * depth)

    def rivets(self, along, off, where=1.0, pitch=.045):
        """A row of heads `pitch` apart where `off` is zero."""
        d = np.hypot((along / pitch - np.round(along / pitch)) * pitch, off)
        self.bump -= .22 * np.clip(1.3 - d * M / 1.6, 0, 1) * where

    def roundel(self, a, b, radius):
        d = np.hypot(a, b)
        for r, colour in ((radius, BLUE), (radius * 2 / 3, WHITE), (radius / 3, RED)):
            self.fill(colour, np.clip((r - d) * M + .5, 0, 1))
            self.bump += .05 * soft(d - r, .002)

    def weather(self, stream, strength=1.0):
        """Fading in patches, streaks along the flow, dirt that gathers in the joints. `stream` is the flow's
        axis on the chart: 1 across, 0 down."""
        s = self.shape
        long, short = 1.1 * M, .022 * M
        run = noise(s, (short, long) if stream else (long, short), self.seed)
        patch = noise(s, (.5 * M, .7 * M), self.seed + 1)
        fine = noise(s, (.012 * M, .02 * M), self.seed + 2)
        streaks = np.clip(run - .9, 0, 2) * np.clip(patch * .5 + .6, 0, 1.4)
        self.colour *= (1 + .028 * patch * strength + .010 * fine)[..., None]
        self.tint((.80, .79, .76), np.clip(streaks * .30 * strength, 0, .55))
        near = gaussian_filter(self.joint, .018 * M) * 3.0
        self.tint((.80, .79, .76), np.clip(near * (.28 + .22 * patch), 0, .55) * strength)
        self.tint((.50, .50, .50), np.clip(self.joint, 0, 1) * .62)
        self.bump -= .34 * self.joint
        self.rough += .035 * patch + .05 * np.clip(streaks, 0, 1)

    def chip(self, cover, amount, seed):
        """Bare metal in flecks where `cover` is high."""
        n = noise(self.shape, (.010 * M, .012 * M), seed) + .7 * noise(self.shape, (.05 * M, .06 * M), seed + 1)
        k = np.clip((n - (3.0 - 1.7 * amount * cover)) * 2.2, 0, 1) * (cover > .02)
        self.fill((146, 148, 146), k * .85)
        self.metal = np.maximum(self.metal, k * .7)
        self.rough -= .12 * k

    def lay(self):
        s = self.sheet
        s['colour'][self.box], s['rough'][self.box], s['metal'][self.box], s['bump'][self.box] = self.colour, self.rough, self.metal, self.bump


# ------------------------------------------------------------------ the body

def body(sheet):
    c = Chart(sheet, (w.FUSE[0], w.FUSE[1]), (1530, 2 * (w.FUSE_ROW - w.FUSE[1])), w.FUSE[2], 11)
    middle = (w.FUSE_ROW - w.FUSE[1]) * OVER
    arc = (np.arange(c.shape[0], dtype='f4') + .5 - middle) / M
    z = np.broadcast_to(c.c, c.shape)
    side = np.sign(arc)[:, None] * np.ones_like(z)
    y, x, at = np.zeros(c.shape, 'f4'), np.zeros(c.shape, 'f4'), {}
    level = {k: np.zeros(c.shape[1], 'f4') for k in (.42, .55, .44, .28)}
    for i, zz in enumerate(c.c):
        ring = np.array(w.ring(float(np.clip(zz, -3.80, 7.34))))
        run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(ring, axis=0).T))])
        x[:, i], y[:, i] = np.interp(np.abs(arc), run, ring[:, 0]), np.interp(np.abs(arc), run, ring[:, 1])
        k = int(np.argmax(ring[:, 0]))                 # the side's own arc at a height, for marks laid on it
        dense = np.interp(np.linspace(0, run[-1], 400), run, ring[:, 1])
        for h in level:
            level[h][i] = np.interp(-h, -dense, np.linspace(0, run[-1], 400))
    a = np.abs(arc)[:, None] * np.ones_like(z)
    c.fill(SKY)
    edge = noise((1, c.shape[1]), (1, .5 * M), 5)[0] * .006
    c.fill(GREY, np.clip((y - DIVIDE(c.c)[:, 0] - edge) * M * .30 + .5, 0, 1))
    # Frames, then the panels that open.
    lines = [(-3.70, -9, 9), (-2.20, -9, 9), (-1.73, -9, .92), (-1.02, -9, 9), (-.02, -9, 1.02), (1.02, -9, 1.10), (1.92, -9, 9), (2.95, -9, 9), (4.02, -9, 9), (4.98, -9, 9), (5.72, -9, .75), (6.42, -9, .60)]
    for at_z, low, high in lines:
        k = soft(z - at_z, .0035) * between(y, low, high)
        c.seam(k)
        for o in (-.022, .022):
            c.rivets(a, z - at_z - o, between(y, low, high))
    for h, z0, z1 in ((.60, -3.70, -2.20), (.12, 1.92, 4.98), (.62, 1.02, 4.98), (.30, 4.98, 6.42), (-.30, 2.95, 6.42)):
        k = soft(y - h, .0035) * between(z, z0, z1)
        c.seam(k, .8)
        c.rivets(z, y - h - .022, between(z, z0, z1))
    c.seam(soft(a, .003) * between(z, -3.7, -1.02), .8)
    c.seam(soft(a, .003) * between(z, 1.7, 4.3), .6)
    boxes = ((-2.20, -.98, -.15, .50), (3.05, 3.42, -.30, .12), (-3.35, -2.42, -.52, -.26), (5.05, 5.45, .06, .28), (-1.60, -1.10, .60, .82))
    for z0, z1, y0, y1 in boxes:
        d = np.maximum(np.maximum(z0 - z, z - z1), np.maximum(y0 - y, y - y1))
        c.seam(soft(d, .0035))
        inside = d < 0
        c.rivets(z, np.minimum(np.abs(y - y0 - .02), np.abs(y - y1 + .02)), inside, .06)
        c.rivets(y, np.minimum(np.abs(z - z0 - .02), np.abs(z - z1 + .02)), inside, .06)
        for fz in (z0 + .06, (z0 + z1) / 2, z1 - .06):  # turn fasteners
            d = np.hypot(z - fz, y - y1 + .045)
            c.tint((.62, .62, .62), np.clip(1.6 - np.abs(d - .011) * M, 0, 1) * .7)
    # The cooling slot in the cowl's side.
    slot = between(z, -3.50, -2.45) * between(y, -.08, .11)
    c.fill((30, 31, 32), slot * .92)
    c.bump -= .35 * slot
    c.tint((1.9, 1.9, 1.9), slot * soft((z * 14) % 1 - .5, .10, .06) * .5)
    c.rough += .2 * slot
    # Roundel, name and serial on the side, in distance over the skin so they are true to the curve.
    c.roundel(z - 2.42, a - level[.42], .43)
    for text, h, tall, zz in (('ROYAL NAVY', .55, .125, 4.33), (SERIAL, .28, .19, 4.33)):
        c.fill(BLACK, letters(lettering(text, tall), np.where(side > 0, zz - z, z - zz), level[h] - a) * .93)
    # Seat warning triangle and step marks by the cockpit.
    for u0, v0, r in ((1.10, .95, .075),):
        u, v = z - u0, y - v0
        t = np.maximum(-v - r * .5, np.maximum(v * .5 + u * .866, v * .5 - u * .866) - r * .5)
        c.fill(WHITE, np.clip(-t * M + .5, 0, 1))
        c.fill(RED, np.clip((-t - .013) * M + .5, 0, 1))
    for z0, y0 in ((.18, -.02), (-.25, .42), (.36, .62)):
        d = np.maximum(np.abs(z - z0) - .085, np.abs(y - y0) - .035)
        c.seam(soft(d, .004), .9)
        c.tint((.7, .7, .7), np.clip(-d * M, 0, 1) * .35)
    for z0, y0, text in ((3.23, .20, 'FIRST AID'), (-1.6, .56, 'OIL'), (-2.9, -.20, 'GROUND SUPPLY'), (5.25, .34, 'TRESTLE')):
        c.fill(BLACK, letters(lettering(text, .032), np.where(side > 0, z0 - z, z - z0), y - y0) * .7)
    c.weather(1)
    # Heat and soot from the pipes, spreading back along the skin; oil under the nose; wear at the wing root and sill.
    back = np.clip((z - 1.45) / 5.2, 0, 1)
    spread = .15 + .26 * back
    wisps = .72 + .30 * noise(c.shape, (.045 * M, 1.6 * M), 31)
    soot = np.exp(-((y - .03 - .20 * back) / spread) ** 2) * (z > 1.42) * (1 - back) ** 1.5 * np.clip((z - 1.42) / .25, 0, 1)
    c.fill((46, 43, 40), np.clip(soot * wisps * .62, 0, .75))
    c.rough += .2 * soot
    oil = np.exp(-((a - a.max()) / .5) ** 2) * between(z, -3.7, 1.0, .8) * np.clip(noise(c.shape, (.03 * M, 1.8 * M), 33) - .4, 0, 1.6)
    c.fill((58, 52, 44), np.clip(oil * .30, 0, .5))
    c.chip(np.exp(-((y + .28) / .10) ** 2) * between(z, -1.2, 1.2, .3) + .9 * between(z, -.5, 1.0, .1) * np.exp(-((y - 1.17) / .06) ** 2), .62, 41)
    c.chip(between(z, -3.84, -3.72, .03) + .6 * c.joint, .7, 43)
    c.lay()


# ------------------------------------------------------------------ wings and tail

def cut(c, d, k=1.0, width=.0045):
    """A gap round a moving part: darker and deeper than a panel joint."""
    c.seam(soft(d, width) * k, 1.4)


def wing(sheet, face):
    c = Chart(sheet, w.WING[face], (1812, 438), -w.SPAN, 51 if face == 'up' else 61)
    x = np.broadcast_to(c.c, c.shape)
    ax = np.abs(x)
    down = c.r - 1.36
    z = np.broadcast_to(np.where(down > w.ROOT_TAIL, w.ROOT_TAIL + (down - w.ROOT_TAIL) / w.SQUEEZE, down)[:, None], c.shape)
    le, te = (np.interp(np.abs(c.c), g, [f(q) for q in g]) for g in (np.linspace(0, w.SPAN, 300),) for f in (w.wing_le, w.wing_te))
    t = (z - le) / np.maximum(te - le, 1e-3)
    chord = np.maximum(te - le, 1e-3)
    if face == 'up':
        c.fill(GREY)
    else:
        c.fill(SKY)
        c.fill(GREY, np.clip((.010 - t * chord) * M * .4 + .5, 0, 1))      # the grey laps the leading edge
    hinge = np.array([w.hinge_line(q) or 9 for q in np.abs(c.c)], 'f4')
    ahead = z < hinge
    # Spars, ribs, the fold, the detachable tip.
    front, rear = le + .16 * chord, np.minimum(le + .62 * chord, 9)
    for line, deep in ((front, .9), (rear, .8), (le + .39 * chord, .55)):
        k = ahead * between(ax, .75, 6.4)
        c.seam(soft(z - line, .0035) * k, deep)
        c.rivets(x, z - line - .022, k)
        c.rivets(x, z - line + .022, k)
    for q in (1.35, 1.95, 3.20, 3.74, 4.40, 5.05, 5.70):
        c.seam(soft(ax - q, .003) * ahead * (t > .16) * (t < .97), .6)
        c.rivets(z, ax - q - .02, ahead * (t > .02))
    for q in (3.45, 4.07, 4.72, 5.38, 1.65, 2.25):
        c.rivets(z, ax - q, ahead * (t > .02))
    c.seam(soft(ax - w.FOLD, .006), 1.4)
    for o in (-.03, .03):
        c.rivets(z, ax - w.FOLD - o)
    c.seam(soft(ax - 6.15, .003) * ahead, .8)
    for low, high in (w.FLAP_IN, w.FLAP_OUT, w.AILERON):
        cut(c, ax - low, z > hinge)
        cut(c, ax - high, z > hinge)
    cut(c, z - hinge + .004)
    # Ribs of the moving parts, and a trim tab.
    for q in np.arange(4.05, 6.1, .23):
        c.rivets(z, ax - q, z > hinge + .02, .05)
    d = np.maximum(np.abs(ax - 4.95) - .19, np.abs(z - (te - .085)) - .085)
    c.seam(soft(d, .003), 1)
    boxes = [(2.05, 2.62, -.72, -.22), (2.72, 3.10, -.62, -.18)] if face == 'up' else [(2.98, 3.32, .30, .62), (4.6, 4.9, .05, .30)]
    for x0, x1, z0, z1 in boxes:                       # gun bays and access doors
        d = np.maximum(np.maximum(x0 - ax, ax - x1), np.maximum(z0 - z, z - z1))
        c.seam(soft(d, .0035))
        c.rivets(x, np.minimum(np.abs(z - z0 - .02), np.abs(z - z1 + .02)), d < 0, .06)
        c.rivets(z, np.minimum(np.abs(ax - x0 - .02), np.abs(ax - x1 + .02)), d < 0, .06)
    if face == 'down':
        for outline in (w.bay()[1], *w.leg_doors()[:2]):
            ring = np.array(outline)
            d = np.full(c.shape, 9., 'f4')
            for p, q in zip(ring, np.roll(ring, -1, 0)):
                e = q - p
                k = np.clip(((ax - p[0]) * e[0] + (z - p[1]) * e[1]) / (e @ e), 0, 1)
                d = np.minimum(d, np.hypot(ax - p[0] - k * e[0], z - p[1] - k * e[1]))
            cut(c, d)
    c.roundel(ax - 4.62, z - .02, .56)
    if face == 'down':
        mark = lettering(SERIAL, .44)                  # reads from ahead on one wing and from behind on the other
        c.fill(BLACK, letters(mark, np.where(x > 0, 3.02 - x, x + 3.02), np.where(x > 0, .06 - z, z - .06)) * .93)
    else:
        for x0, x1 in ((.78, 1.32),):                  # walkway
            d = np.maximum(np.maximum(x0 - ax, ax - x1), np.maximum(-.62 - z, z - 1.02))
            c.tint((.80, .80, .80), np.clip(-d * M, 0, 1) * .8)
            c.fill((150, 154, 152), soft(d + .012, .009) * .55)
            c.rough += .25 * (d < 0)
    c.weather(0)
    smoke = sum(np.exp(-((ax - g) / (.05 + .05 * np.clip(t, 0, 1))) ** 2) for g in w.GUNS) * np.clip(1 - t * 1.25, 0, 1) ** 1.3
    c.fill((44, 42, 40), np.clip(smoke * (.7 + .3 * noise(c.shape, (.6 * M, .02 * M), 71)) * (.45 if face == 'up' else .6), 0, .7))
    gases = np.exp(-((ax - .86) / .22) ** 2) * np.clip((z - .9) / .6, 0, 1) if face == 'up' else 0 * ax
    c.fill((50, 47, 44), np.clip(gases * .42, 0, .5))
    if face == 'down':
        leak = sum(np.exp(-((ax - q) / .035) ** 2) * np.clip((z - z0) * 4, 0, 1) * np.clip(1 - (z - z0) / 1.1, 0, 1) for q, z0 in ((w.FOLD, .1), (2.36, -.8), (1.2, .1), (.62, .3)))
        c.fill((62, 56, 46), np.clip(leak * .34, 0, .5))
    c.chip(np.clip(1 - t * chord / .05, 0, 1) * (t > -.05) + .8 * np.exp(-((ax - 1.0) / .3) ** 2) * (face == 'up') * between(z, -.7, 1.0, .1) + .45 * c.joint, .8, 73)
    c.lay()


def tail(sheet, face):
    c = Chart(sheet, w.TAIL[face], (832, 280), -3.08, 81 if face == 'up' else 91)
    x = np.broadcast_to(c.c, c.shape)
    ax, z = np.abs(x), np.broadcast_to((c.r + 5.34)[:, None], c.shape)
    le = np.array([w.lerp(w._TP_LE, q) for q in np.abs(c.c)], 'f4')
    te = np.array([w._TP_TE(q)[0] for q in np.minimum(np.abs(c.c), 3.05)], 'f4')
    c.fill(GREY if face == 'up' else SKY)
    if face == 'down':
        c.fill(GREY, np.clip((.008 - z + le) * M * .4 + .5, 0, 1))
    ahead = z < w.ELEVATOR_HINGE - .01
    cut(c, z - w.ELEVATOR_HINGE + .006, ax < w.ELEVATOR[1])
    cut(c, ax - w.ELEVATOR[1], ~ahead)
    c.seam(soft(ax - w.ELEVATOR[1], .003) * ahead, .8)
    c.seam(soft(z - le - .22 * (w.ELEVATOR_HINGE - le), .003) * (ax < 2.78), .7)
    c.rivets(x, z - le - .22 * (w.ELEVATOR_HINGE - le) - .02, ax < 2.78)
    for q in (.62, 1.0, 1.38, 1.76, 2.14, 2.52):
        c.rivets(z, ax - q, z > le + .02)
        c.seam(soft(ax - q, .0025) * ahead * (q in (1.0, 1.76)), .5)
    d = np.maximum(np.abs(ax - .95) - .42, np.abs(z - te + .06) - .06)
    c.seam(soft(d, .003))
    c.weather(0)
    c.chip(np.clip(1 - (z - le) / .04, 0, 1) + .4 * c.joint, .7, 95)
    c.lay()


def fin(sheet, side):
    corner = w.FIN[side]
    c = Chart(sheet, corner, (478, 380), 4.0, 101 + side)
    z = np.broadcast_to(c.c, c.shape)
    y = np.broadcast_to((3.46 - c.r)[:, None], c.shape)
    c.fill(SKY)
    le = np.array([w._FIN_LE(q)[0] for q in np.clip(3.46 - c.r, .6, 3.42)], 'f4')[:, None]
    ahead = z < np.where(y < w.RUDDER[1], w.HINGE_RUDDER, w.HORN) - .008
    cut(c, z - w.HINGE_RUDDER + .006, between(y, .5, w.RUDDER[1]))
    cut(c, z - w.HORN + .006, between(y, w.RUDDER[1], w.RUDDER[2]))
    cut(c, y - w.RUDDER[1], between(z, w.HORN, w.HINGE_RUDDER))
    cut(c, y - w.RUDDER[2], z > w.HORN)
    c.seam(soft(z - le - .17, .003) * (y > 1.3) * (y < 3.2), .7)
    c.rivets(y, z - le - .19, (y > 1.3) & (y < 3.2))
    for q in (1.30, 1.95, 2.55, 3.10):
        c.seam(soft(y - q, .003) * ahead, .7)
        c.rivets(z, y - q - .02)
    for q in (1.0, 1.62, 2.25, 2.85):
        c.rivets(z, y - q)
    d = np.maximum(np.abs(y - 1.35) - .40, np.abs(z - 7.22) - .07)
    c.seam(soft(d, .003))
    c.weather(1)
    c.chip(np.clip(1 - (z - le) / .04, 0, 1) + .4 * c.joint, .7, 105)
    c.lay()


def small(sheet):
    # The auxiliary fins, the pipe fairings and the root intakes.
    c = Chart(sheet, w.FINLET, (104, 170), 5.9, 121)
    z, y = np.broadcast_to(c.c, c.shape), np.broadcast_to((1.5 - c.r)[:, None], c.shape)
    c.fill(SKY)
    c.seam(soft(z - 6.08, .0025), .7)
    c.seam(soft(y - .72, .0025), .7)
    c.rivets(y, z - 6.10)
    c.weather(1)
    c.lay()
    c = Chart(sheet, w.FAIRING, (276, 92), .05, 131)
    z, y = np.broadcast_to(c.c, c.shape), np.broadcast_to((.36 - c.r)[:, None], c.shape)
    c.fill(SKY)
    hz, hy, a, b = w.HOLE
    e = np.hypot((z - hz) / a, (y - hy) / b)
    c.seam(soft(z - .55, .003), .8)
    c.rivets(y, z - .57)
    c.weather(1, .8)
    hot = np.clip(1 - (e - 1) / .42, 0, 1)
    c.fill((104, 94, 82), hot * .85)                   # the bare, browned metal round the mouth
    c.metal = np.maximum(c.metal, hot * .6)
    c.rough -= .1 * hot
    soot = np.clip((z - hz) / .30, 0, 1) * np.exp(-((y - hy) / .17) ** 2) * (e > .95)
    c.fill((44, 40, 37), np.clip(soot * .75, 0, .8))
    c.lay()
    c = Chart(sheet, w.STRAKE, (186, 92), -2.2, 141)
    z, y = np.broadcast_to(c.c, c.shape), np.broadcast_to((-.24 - c.r)[:, None], c.shape)
    c.fill(SKY)
    c.fill(GREY, np.clip((y - np.interp(z, [-2.2, -1.3, -.8], [-.47, -.47, -.50])) * M * .3 + .5, 0, 1))
    c.seam(soft(z + 1.60, .003), .8)
    c.rivets(y, z + 1.58)
    c.weather(1)
    c.chip(np.clip(1 - (z + 2.19) / .05, 0, 1), .8, 145)
    c.lay()
    x0, y0, s = (v * OVER for v in w.SWATCH)
    for i, name in enumerate(w.SWATCHES):
        box = slice(y0, y0 + s), slice(x0 + i * s, x0 + (i + 1) * s)
        colour, rough, metal = TONES[name]
        sheet['colour'][box], sheet['rough'][box], sheet['metal'][box] = colour, rough, metal


# ------------------------------------------------------------------ occlusion

def shade(size=1024, directions=160, depth=1024):
    """How much of the sky each texel of the painted charts sees past the rest of the airframe."""
    import moderngl
    skip = ('leg', 'slider', 'wheel', 'door', 'prop', 'rp3', 'torpedo', 'canopy')
    solid, uvs = [], []
    for name, (pieces, _) in w.assets().items():
        if any(k in name for k in skip):
            continue
        for p in pieces:
            v = np.array(p['vertices'], 'f4')
            for f, uv in zip(p['faces'], p.get('uv') or [None] * len(p['faces'])):
                for k in range(1, len(f) - 1):
                    t = v[[f[0], f[k], f[k + 1]]]
                    solid.append(t)
                    if p.get('region') not in (None, 'swatch'):
                        n = np.cross(t[1] - t[0], t[2] - t[0])
                        n /= max(1e-9, np.linalg.norm(n))
                        uvs.append([(*uv[j], *t[i], *n) for i, j in enumerate((0, k, k + 1))])
    solid, uvs = np.array(solid, 'f4').reshape(-1, 3), np.array(uvs, 'f4').reshape(-1, 8)
    ctx = moderngl.create_standalone_context()
    lay = ctx.program(vertex_shader='#version 330\nin vec2 t;in vec3 p;in vec3 n;out vec3 a;out vec3 b;void main(){a=p;b=n;gl_Position=vec4(t*2.-1.,0.,1.);}',
                      fragment_shader='#version 330\nin vec3 a;in vec3 b;layout(location=0) out vec4 o;layout(location=1) out vec4 q;void main(){o=vec4(a,1.);q=vec4(b,1.);}')
    place, face = ctx.texture((size, size), 4, dtype='f4'), ctx.texture((size, size), 4, dtype='f4')
    f = ctx.framebuffer([place, face])
    f.use()
    f.clear()
    ctx.vertex_array(lay, [(ctx.buffer(uvs.tobytes()), '2f 3f 3f', 't', 'p', 'n')]).render()
    p = np.frombuffer(place.read(), 'f4').reshape(size, size, 4)[::-1]
    n = np.frombuffer(face.read(), 'f4').reshape(size, size, 4)[::-1]
    hit = p[..., 3] > 0
    points, normals = p[hit][:, :3], n[hit][:, :3]
    flat = ctx.program(vertex_shader='#version 330\nuniform mat4 m;in vec3 p;void main(){gl_Position=m*vec4(p,1.);}', fragment_shader='#version 330\nvoid main(){}')
    vao = ctx.vertex_array(flat, [(ctx.buffer(solid.tobytes()), '3f', 'p')])
    far = ctx.depth_texture((depth, depth))
    g = ctx.framebuffer(depth_attachment=far)
    ctx.enable(moderngl.DEPTH_TEST)
    seen, total = np.zeros(len(points), 'f4'), np.zeros(len(points), 'f4')
    middle, r = (solid.min(0) + solid.max(0)) / 2, 11.0
    for i in range(directions):                        # an even spread over the sphere
        h = 1 - 2 * (i + .5) / directions
        a = i * math.pi * (3 - math.sqrt(5))
        d = np.array([math.cos(a) * math.sqrt(1 - h * h), h, math.sin(a) * math.sqrt(1 - h * h)])
        u = np.cross(d, (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0))
        u /= np.linalg.norm(u)
        m = np.eye(4)
        m[0, :3], m[1, :3], m[2, :3] = u / r, np.cross(u, d) / r, -d / r
        m[:3, 3] = -m[:3, :3] @ middle
        flat['m'].write(m.T.astype('f4').tobytes())
        g.use()
        g.clear(depth=1)
        vao.render()
        z = np.frombuffer(far.read(), 'f4').reshape(depth, depth)
        weight = normals @ d
        use = weight > 0
        q = (points[use] + normals[use] * .035) @ m[:3, :3].T + m[:3, 3]
        c = np.clip(((q[:, :2] * .5 + .5) * depth).astype(int), 0, depth - 1)
        open_ = q[:, 2] * .5 + .5 <= z[c[:, 1], c[:, 0]] + .0012
        seen[use] += weight[use] * open_
        total[use] += weight[use]
    out = np.zeros((size, size), 'f4')
    out[hit] = seen / np.maximum(total, 1e-6)
    known = hit.astype('f4')                           # carried past the charts' edges, then smoothed
    a, b = gaussian_filter(out * known, 1.0), gaussian_filter(known, 1.0)
    fill = np.where(b > .02, a / np.maximum(b, 1e-6), 0)
    for _ in range(6):
        grown = maximum_filter(fill, 3)
        fill = np.where(fill > 0, fill, grown)
    return np.where(fill > 0, fill, 1)


def shrink(a, factor):
    h, k = a.shape[0] // factor, a.shape[1] // factor
    return a.reshape(h, factor, k, factor, *a.shape[2:]).mean((1, 3))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', default=str(ROOT / 'textures'))
    parser.add_argument('--no-shade', action='store_true')
    options = parser.parse_args()
    out = Path(options.out)
    out.mkdir(parents=True, exist_ok=True)
    sheet = dict(colour=np.full((N, N, 3), SKY, 'f4'), rough=np.full((N, N), .55, 'f4'), metal=np.zeros((N, N), 'f4'), bump=np.full((N, N), .5, 'f4'))
    body(sheet)
    for face in ('up', 'down'):
        wing(sheet, face)
        tail(sheet, face)
    for side in (1, -1):
        fin(sheet, side)
    small(sheet)
    eight = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype('u1')
    ao = np.ones((1024, 1024), 'f4') if options.no_shade else shade()
    x, y, tone = (v // 2 for v in w.SWATCH)
    ao[y - 1:y + tone + 1, x - 1:x + tone * len(w.SWATCHES)] = 1
    x, y = (v // 2 for v in w.STRAKE)                  # its top, sides and foot share one drawing
    ao[y:y + 48, x:x + 94] = np.maximum(ao[y:y + 48, x:x + 94], .8)
    colour = shrink(sheet['colour'], OVER) / 255
    # Some of the occlusion goes into the colour too: the orm sheet's part of it only dims the sky's light.
    big = np.asarray(Image.fromarray(ao).resize((w.SIZE, w.SIZE), Image.BILINEAR))
    Image.fromarray(eight(colour * (.72 + .28 * big)[..., None])).save(out / 'wyvern_skin.png', optimize=True)
    Image.fromarray(eight(shrink(sheet['bump'], OVER)), 'L').save(out / 'wyvern_bump.png', optimize=True)
    orm = np.dstack([ao, shrink(sheet['rough'], OVER * 2), shrink(sheet['metal'], OVER * 2)])
    Image.fromarray(eight(orm)).save(out / 'wyvern_orm.png', optimize=True)
    for name in ('wyvern_skin.png', 'wyvern_bump.png', 'wyvern_orm.png'):
        print(name, (out / name).stat().st_size)


if __name__ == '__main__':
    main()
