"""Makes the surface sets every object is drawn with: base colour, height, normal, roughness and occlusion for concrete,
asphalt, granite, sand, heath, grass, roof slate, render and painted metal. Each is worked out at twice the size it is stored
at, on a square that wraps, and every smaller level is taken from that same first picture, with the slopes a level can no
longer show added to its roughness.
Run: python tools/finish_materials.py [--only grass,sand] [--sheet DIR] [--check]
  --sheet  also writes a flat picture of each set, for looking
  --check  builds nothing: decodes what is stored and holds it to the figures in materials.json
Needs numpy, numba and Pillow. About a minute and a half."""
import argparse, gzip, hashlib, io, json, os, time
import numpy as np
from numba import njit, prange
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(ROOT, 'rebuild', 'shared', 'finish', 'materials')
SIDE, N, SMALL = 1024, 2048, 64

# ---- noise on a square that wraps: every count of cells is whole, so the edges meet -------------------------------
@njit(cache=True, inline='always')
def h2(i, j, s):
    n = (i * 374761393 + j * 668265263 + s * 1274126177) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1103515245) & 0xffffffff
    n = ((n ^ (n >> 16)) * 2654435769) & 0xffffffff
    return n ^ (n >> 15)

@njit(cache=True, inline='always')
def r2(i, j, s): return h2(i, j, s) / 4294967296.0

@njit(cache=True)
def wave(u, v, fx, fy, s):
    """Gradient noise, about -0.8 to 0.8, with fx by fy cells on the square."""
    x = u * fx; y = v * fy; i = int(np.floor(x)); j = int(np.floor(y)); a = x - i; b = y - j
    p = a * a * a * (a * (a * 6 - 15) + 10); q = b * b * b * (b * (b * 6 - 15) + 10); out = 0.0
    for m in range(2):
        for n in range(2):
            t = r2((i + m) % fx, (j + n) % fy, s) * 6.283185307
            out += (np.cos(t) * (a - m) + np.sin(t) * (b - n)) * (p if m else 1 - p) * (q if n else 1 - q)
    return out * 1.4

@njit(parallel=True, cache=True)
def fbm(fx, fy, octaves, seed, gain=.5, du=None, dv=None, bend=0.0, n=N):
    """Whole octaves, each twice as fine. du and dv push the place it is read from, for bent forms."""
    out = np.empty((n, n), np.float32)
    for j in prange(n):
        for i in range(n):
            u = (i + .5) / n; v = (j + .5) / n
            if du is not None: u += du[j, i] * bend; v += dv[j, i] * bend
            t = 0.0; a = 1.0; f = 1
            for k in range(octaves):
                t += a * wave(u + .37 * k, v + .61 * k, fx * f, fy * f, seed + k); a *= gain; f *= 2
            out[j, i] = t
    return out

@njit(parallel=True, cache=True)
def cells(fx, fy, seed, jitter=.9, du=None, dv=None, bend=0.0, n=N):
    """Scattered points: distance to the nearest, how much further the second is, and a number for the nearest."""
    near = np.empty((n, n), np.float32); gap = np.empty((n, n), np.float32); who = np.empty((n, n), np.float32)
    for j in prange(n):
        for i in range(n):
            u = (i + .5) / n; v = (j + .5) / n
            if du is not None: u += du[j, i] * bend; v += dv[j, i] * bend
            x = u * fx; y = v * fy; ci = int(np.floor(x)); cj = int(np.floor(y)); a = 1e9; b = 1e9; w = 0.0
            for q in range(cj - 1, cj + 2):
                for p in range(ci - 1, ci + 2):
                    pi = p % fx; qi = q % fy
                    dx = p + .5 + jitter * (r2(pi, qi, seed) - .5) - x; dy = q + .5 + jitter * (r2(pi, qi, seed + 1) - .5) - y; d = dx * dx + dy * dy
                    if d < a: b = a; a = d; w = r2(pi, qi, seed + 2)
                    elif d < b: b = d
            near[j, i] = np.sqrt(a); gap[j, i] = np.sqrt(b) - np.sqrt(a); who[j, i] = w
    return near, gap, who

@njit(cache=True)
def stems(count, seed, size, long, wide, rise, lean, way, spread, mound, thin):
    """Lays curved stems one over another. Gives the top height, how far along its stem each pixel is, and which stem it is."""
    n = N; top = mound.copy(); along = np.full((n, n), -1.0, np.float32); which = np.zeros((n, n), np.float32); px = n / size
    for k in range(count):
        x = r2(k, 0, seed) * n; y = r2(k, 1, seed) * n; j0 = int(y) % n; i0 = int(x) % n
        if r2(k, 2, seed) > thin[j0, i0]: continue
        L = long * (.45 + .9 * r2(k, 3, seed)) * px; W = max(1.0, wide * px * (.6 + .8 * r2(k, 4, seed))); a = way[j0, i0] + spread * (r2(k, 5, seed) - .5) * 2
        turn = 1.6 * (r2(k, 6, seed) - .5) / L; up = rise * (.35 + .9 * r2(k, 7, seed)); base = mound[j0, i0]; me = r2(k, 8, seed); steps = int(L) + 1
        for s in range(steps):
            t = s / steps; x += np.cos(a); y += np.sin(a); a += turn * (1 + 2 * t)
            z = base + up * (t * (1.35 + lean) - lean * 1.35 * t * t); w = W * (1 - .8 * t * t); r = int(w) + 1
            for q in range(-r, r + 1):
                d = abs(q) / max(w * .5, .5)
                if d > 1.15: continue
                ii = int(np.floor(x - np.sin(a) * q)) % n; jj = int(np.floor(y + np.cos(a) * q)) % n; zz = z - .35 * wide * d * d
                if zz > top[jj, ii]: top[jj, ii] = zz; along[jj, ii] = t; which[jj, ii] = me
    return top, along, which

def soft(a, px):
    """A round blur of px pixels that wraps."""
    f = np.fft.fftfreq(a.shape[0]); g = np.exp(-2 * (np.pi * px) ** 2 * f * f)
    return np.fft.irfft2(np.fft.rfft2(a) * g[:, None] * g[None, :a.shape[1] // 2 + 1], a.shape).astype(np.float32)

def cracks(count, seed, wide, some, bend=.035):
    """Cracks that run from one to the next, and close up here and there. Widths are in parts of a cell."""
    a, b = fbm(5, 5, 6, seed, .6), fbm(5, 5, 6, seed + 9, .6); g = cells(count, count + 1, seed + 20, .95, a, b, bend)[1]
    return step(wide, wide * .25, g) * step(some, some + .10, fbm(3, 3, 3, seed + 30) + .12 * fbm(40, 40, 2, seed + 40))

def step(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): return a + (b - a) * (t[..., None] if np.ndim(a) == 3 or np.ndim(b) == 3 or np.size(a) == 3 else t)
def C(*c): return np.array(c, np.float32)
def flat(c): return np.broadcast_to(C(*c), (N, N, 3)).copy()

# ---- the sets: linear dry reflectance, height in metres, roughness ------------------------------------------------
def concrete():
    """Old pavement concrete: drawn across with a broom, worn down to its stone in places."""
    a, b = fbm(3, 3, 3, 11), fbm(3, 3, 3, 21); worn = step(-.12, .42, fbm(2, 2, 4, 31) + .25 * a)
    broom = fbm(7, 420, 2, 41, .6); broom2 = fbm(18, 190, 2, 45, .5); near, gap, who = cells(170, 170, 51, .95, a, b, .004); stone = step(.52, .30, near) * (who > .35); fine = fbm(300, 300, 2, 61)
    sand = fbm(900, 900, 1, 65); p0, _, pw = cells(74, 74, 71, 1.); size = np.clip((pw - .72) / .28, 0, 1); pit = step(.05 + .16 * size ** 3, .01 + .08 * size ** 3, p0) * (pw > .72)
    crack = cracks(2, 81, .0060, .16)
    h = .0011 * fbm(5, 5, 3, 12) + (1 - worn) * (.00042 * broom + .00030 * broom2) + worn * .0010 * stone * (.6 + .4 * who) + .00016 * fine + .00010 * sand - .0021 * pit - .0032 * crack
    c = mix(C(.235, .228, .212), C(.175, .170, .160), step(-.4, .5, a)); c = mix(c, C(.155, .150, .142) * (1 + 0 * c), worn * .8)
    tone = np.stack([.75 + .55 * who, .76 + .50 * who, .80 + .42 * who], -1); c = c * mix(np.ones((N, N, 3), np.float32), tone * 1.12, worn * stone)
    c *= (1 + .10 * fine + .13 * sand + .10 * (1 - worn) * broom)[..., None]; stain = step(.10, .62, fbm(4, 4, 4, 101)); c = mix(c, c * C(.62, .60, .56), stain * .55)
    c = mix(c, C(.045, .043, .040) * (1 + 0 * c), np.maximum(crack, pit * .75)); r = .84 - .14 * worn * stone + .05 * fine
    return dict(size=2.56, turn=.05, colour=c, height=h, rough=r, soak=.60, film=.30)

def asphalt():
    """Rolled stone in bitumen, its tops rubbed bare."""
    a, b = fbm(4, 4, 3, 211), fbm(4, 4, 3, 221); n1, g1, w1 = cells(165, 165, 231, .95, a, b, .003); n2, g2, w2 = cells(330, 330, 241)
    big = step(.03, .20, g1) * step(.62, .42, n1) * (w1 > .22); small = step(.04, .24, g2) * step(.6, .40, n2) * (1 - big); rub = step(-.45, .4, fbm(3, 3, 3, 251)); fine = fbm(700, 700, 1, 261)
    lost = (w1 > .955) * step(.55, .40, n1); crack = cracks(2, 271, .0085, .22, .05)
    h = .0015 * big * (.62 + .38 * ((w1 * 7) % 1)) + .0008 * small * (.5 + .5 * w2) + .00012 * fine + .0008 * fbm(5, 5, 2, 291) - .0016 * lost - .004 * crack
    k = (w1 * 13) % 1; stone = np.stack([.105 + .085 * k, .103 + .078 * k, .104 + .068 * k], -1); stone = np.where((w1 % .1 < .018)[..., None], stone * C(1.5, 1.35, 1.2), stone)
    bitumen = flat((.040, .040, .043)); top = big * (.45 + .55 * rub); c = mix(bitumen, stone.astype(np.float32), top); c = mix(c, np.stack([.075 + .05 * w2] * 3, -1).astype(np.float32), small * .8 * (.4 + .6 * rub))
    c *= (1 + .22 * fine + .10 * a)[..., None]; c = mix(c, C(.020, .020, .021) * (1 + 0 * c), np.maximum(crack, lost * .7)); r = .86 - .16 * big + .04 * fine
    return dict(size=2.0, turn=1., colour=c, height=h, rough=r, soak=.52, film=.26)

def granite():
    """Pink coarse granite, split along two joints near square to one another, with lichen on what stands proud."""
    a, b = fbm(2, 2, 4, 311), fbm(2, 2, 4, 321); near, gap, who = cells(3, 6, 331, .95, a, b, .035); near2, gap2, who2 = cells(9, 12, 341, .9, a, b, .035)
    joint = step(.040, .0, gap); part = step(.02, .30, fbm(3, 3, 3, 345)); split = step(.040, .0, gap2) * part; rough = fbm(14, 14, 6, 351, .55); face = fbm(4, 4, 3, 361)
    round_ = 1 - np.exp(-gap * 13); h = .060 * round_ * (.45 + .55 * who) + .020 * (1 - np.exp(-gap2 * 16)) * who2 * part + .010 * rough + .014 * face - .012 * joint - .008 * split
    n1, g1, w1 = cells(430, 430, 371); n2, g2, w2 = cells(250, 250, 381); h = h + .0007 * (w1 - .5) * step(0, .3, g1)
    c = np.where((w1 < .46)[..., None], C(.310, .238, .208), np.where((w1 < .82)[..., None], C(.265, .258, .245), C(.055, .052, .050))) * (.80 + .4 * ((w1 * 17) % 1))[..., None]
    c = np.where((w2 > .84)[..., None], C(.350, .270, .238) * (.85 + .3 * ((w2 * 31) % 1))[..., None], c).astype(np.float32); c = c * (1 + .22 * face + .14 * rough)[..., None]
    grey = step(-.25, .45, fbm(3, 3, 4, 391) + .25 * rough); c = mix(c, C(.150, .145, .135) * (.85 + .3 * w1)[..., None], grey * .52)
    spot = fbm(9, 9, 5, 401, .6); lichen = step(.16, .34, spot) * step(.02, .05, h); c = mix(c, C(.300, .310, .255) * (.8 + .35 * w1)[..., None], lichen * .72)
    gold = step(.42, .54, fbm(16, 16, 4, 411, .6)) * step(.03, .05, h); c = mix(c, C(.300, .215, .060) * (.8 + .35 * w1)[..., None], gold * .6)
    c = mix(c, C(.034, .032, .029) * (1 + 0 * c), np.clip(joint * .9 + split * .7, 0, .92)); r = .80 - .10 * (w1 > .46) * (w1 < .82) + .10 * lichen + .04 * rough
    return dict(size=4.0, turn=.35, colour=c, height=h, rough=r, soak=.42, film=.24)

def sand():
    """Beach sand in wind ripples that fork and run out, with broken shell."""
    a, b = fbm(3, 3, 3, 411), fbm(3, 3, 3, 421); yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N; phase = 2 * np.pi * (26 * yy + 2 * xx) + 5.2 * a + 2.6 * fbm(6, 9, 3, 431)
    s = np.sin(phase); ripple = np.where(s > 0, s, s * .8) + .28 * np.sin(2 * phase + .9); strong = step(-.55, .3, fbm(3, 3, 2, 441)); grain = fbm(1000, 1000, 1, 451); coarse = fbm(260, 260, 2, 461)
    n1, g1, w1 = cells(120, 120, 471); shell = step(.22, .12, n1 * (1.2 - .5 * ((w1 * 9) % 1))) * (w1 > .972)
    h = .0034 * ripple * (.25 + .75 * strong) + .0035 * fbm(3, 3, 3, 481) + .00035 * coarse + .00022 * grain + .0014 * shell
    c = mix(C(.405, .325, .225), C(.330, .255, .170), step(-.9, .9, -ripple * strong)); c *= (1 + .24 * grain + .12 * coarse + .10 * b)[..., None]
    dark = step(.42, .60, fbm(5, 11, 4, 491)) * step(.3, -.8, ripple); c = mix(c, C(.16, .13, .10) * (1 + 0 * c), dark * .45); c = mix(c, C(.62, .57, .50) * (.7 + .4 * ((w1 * 41) % 1))[..., None], shell)
    return dict(size=2.4, turn=.12, colour=c, height=h, rough=.90 - .35 * shell + .03 * grain, soak=.50, film=.20)

def heath():
    """Dead bracken over heather and peat."""
    a = fbm(3, 3, 3, 511); hump = fbm(4, 4, 4, 521); mound = (.055 * hump).astype(np.float32); way = (3.1 * fbm(5, 5, 3, 531) + 1.2).astype(np.float32); kind = step(-.10, .20, fbm(3, 3, 4, 541, .55))
    h, t, w = stems(190000, 551, 5.0, .20, .0070, .075, .8, way, 1.5, mound, (.25 + .75 * kind).astype(np.float32))
    leaf = fbm(120, 120, 3, 571, .65); tuft, tg, tw = cells(46, 46, 581, .95); bush = (1 - kind) * step(-.25, .35, .9 - 1.6 * tuft + .5 * leaf)
    bushy = mound + .050 * np.sqrt(np.clip(1 - tuft * 1.5, 0, 1)) * (1 - kind) + .016 * leaf * (1 - kind); over = bushy > h; h = np.maximum(h, bushy); t = np.where(over, -1, t)
    peat = C(.034, .026, .019) * (1 + .5 * leaf)[..., None]; heather = mix(C(.040, .042, .020), C(.092, .062, .040), step(.3, .9, tw + .35 * leaf)); c = mix(peat, heather, np.clip(bush, 0, 1))
    gorse = (tw > .90) * step(.10, .55, leaf) * bush; c = mix(c, C(.34, .22, .018) * (1 + 0 * c), gorse * .8)
    frond = mix(C(.110, .052, .026), C(.215, .110, .055), w); frond = np.where((w > .86)[..., None], C(.27, .20, .115), frond); c = np.where((t >= 0)[..., None], frond * (.45 + .75 * np.clip(t, 0, 1))[..., None], c)
    return dict(size=5.0, turn=1., colour=c.astype(np.float32) * (1 + .25 * a)[..., None], height=h, rough=.88 - .10 * (t >= 0), soak=.30, film=.52, ease=.30)

def grass():
    """Rough airfield grass laid over by the wind, straw standing on green."""
    a = fbm(3, 3, 3, 611); hump = fbm(5, 5, 3, 621); mound = (.030 * hump).astype(np.float32); way = (.5 + 1.5 * fbm(3, 3, 3, 631) + .5 * fbm(9, 9, 2, 635)).astype(np.float32); dry = step(-.20, .35, fbm(4, 4, 4, 641, .6))
    h, t, w = stems(150000, 651, 3.2, .11, .0040, .030, .9, way, 1.1, mound, np.ones((N, N), np.float32)); h, t2, w2 = stems(60000, 661, 3.2, .21, .0036, .062, .9, way, .55, h, (.10 + .90 * dry).astype(np.float32))
    soil = C(.030, .027, .017) * (1 + .4 * fbm(200, 200, 2, 671))[..., None]; green = mix(C(.054, .060, .022), C(.112, .112, .043), w); c = np.where((t >= 0)[..., None], green * (.40 + .8 * np.clip(t, 0, 1))[..., None], soil)
    straw = mix(C(.170, .135, .062), C(.330, .275, .155), w2); c = np.where((t2 >= 0)[..., None], straw * (.35 + .8 * np.clip(t2, 0, 1))[..., None], c)
    return dict(size=3.2, turn=.7, colour=c.astype(np.float32) * (1 + .22 * a)[..., None], height=h, rough=.86 - .14 * np.maximum(t >= 0, t2 >= 0), soak=.26, film=.46, ease=.30, even=.9, width=.045)

def slate():
    """Slates in half bond, sixteen across and sixteen courses, each split a little differently. Up the picture is up the roof."""
    across, up, size = 16, 16, 3.2; j, i = np.mgrid[0:N, 0:N]; u = (i + .5) / N * across; v = (j + .5) / N * up; row = np.floor(v).astype(int); v = v - row
    wob = .014 * fbm(40, 40, 2, 711); x = u + .5 * (row % 2) + wob; col = np.floor(x).astype(int); x = x - col; col %= across; r = np.random.default_rng(7).random((7, up, across)).astype(np.float32); pick = lambda k: r[k][row, col]
    chip = .055 * np.clip(fbm(60, 60, 3, 721), 0, 1) + .022 * pick(0); low = step(chip * .55, chip * .55 + .02, v); side = np.minimum(x, 1 - x); gap = step(.006, .014 + .010 * pick(1), side)
    # A slate lies on the two below it, so each climbs towards the eye from its head to its tail and then drops.
    h = .0075 * (1 - v) + .0022 * pick(2) + .0016 * (pick(3) - .5) * (x - .5) * 2; h = h * low + (-.0008) * (1 - low); h = h * gap + (-.0020) * (1 - gap)
    riven = fbm(12, 34, 5, 731, .55); h = h + .0011 * riven * low * gap + .00012 * fbm(700, 700, 1, 741); t = pick(4); c = mix(C(.070, .078, .092), C(.118, .122, .130), t); c = np.where((pick(5) > .80)[..., None], C(.096, .085, .095), c); c = np.where((pick(5) < .12)[..., None], C(.088, .100, .092), c)
    c = c * (1 + .20 * riven + .15 * fbm(350, 350, 2, 751) + .25 * (pick(6) - .5))[..., None]; spot = step(.30, .75, fbm(26, 26, 4, 761, .6)) * step(-.35, .25, fbm(170, 170, 3, 765, .7)) * low * gap; c = mix(c, C(.260, .265, .215) * (1 + 0 * c), spot * .55)
    moss = step(.05, .5, fbm(5, 5, 4, 771) + .3) * np.maximum(1 - gap, step(.16, .02, v)) ; c = mix(c, C(.050, .058, .018) * (1 + 0 * c), moss * .6); c = mix(c, C(.012, .012, .013) * (1 + 0 * c), np.maximum(1 - gap, 1 - low) * .75 * (1 - .5 * moss))
    return dict(size=size, turn=0., even=.0, snap=[1 / across, 2 / up], colour=c.astype(np.float32), height=h, rough=.60 + .12 * riven * .5 + .22 * np.maximum(spot, moss), soak=.38, film=.22)

def render():
    """Painted roughcast on a wall, with hair cracks and damp."""
    n1, g1, w1 = cells(230, 230, 811, .95); n2, g2, w2 = cells(110, 110, 821, .95); bump = np.sqrt(np.clip(1 - (n1 * 1.6) ** 2, 0, 1)) * (.4 + .6 * w1); lump = np.sqrt(np.clip(1 - (n2 * 1.7) ** 2, 0, 1)) * (w2 > .45) * w2; trowel = fbm(6, 6, 4, 831)
    crack = cracks(2, 841, .0050, .20, .05); bare = step(.66, .74, fbm(17, 17, 4, 861, .55)); # Many small falls, since one large one is known again wherever the set comes back.
    h = .0011 * bump * (1 - bare) + .0017 * lump * (1 - bare) + .0014 * trowel + .00015 * fbm(800, 800, 1, 871) - .0025 * crack - .0010 * bare
    c = mix(C(.50, .475, .415), C(.42, .395, .345), step(-.5, .5, trowel)); hollow = 1 - step(0, .5, np.maximum(bump, lump)); c *= (1 - .16 * hollow + .05 * fbm(500, 500, 1, 881))[..., None]
    damp = step(.05, .55, fbm(9, 2, 5, 891, .55)); c = mix(c, C(.235, .230, .180) * (1 + 0 * c), damp * .42); c = mix(c, C(.235, .215, .185) * (1 + .2 * fbm(300, 300, 2, 895))[..., None], bare * .7); c = mix(c, C(.07, .065, .058) * (1 + 0 * c), crack * .85)
    return dict(size=2.0, turn=.10, colour=c.astype(np.float32), height=h, rough=.86 + .06 * bare, soak=.42, film=.32)

def metal():
    """Sprayed paint on sheet: a faint orange peel, rubbed and rain-streaked, chipped to bright metal in a few places."""
    peel = fbm(230, 230, 2, 911, .5); wide = fbm(6, 6, 3, 921); rub = fbm(3, 3, 5, 931, .6); streak = fbm(90, 3, 4, 941, .55); grit = step(.30, .16, cells(260, 260, 945)[0]) * (cells(260, 260, 945)[2] > .93)
    scratch = np.zeros((N, N), np.float32); g = np.random.default_rng(9)
    for _ in range(150):
        x, y, a, L = g.random() * N, g.random() * N, g.normal(0, .5) + (1.57 if g.random() < .4 else 0), int(g.uniform(40, 420)); k = np.arange(L); a = a + g.normal(0, .0006) * k; xs = (x + np.cumsum(np.cos(a))).astype(int) % N; ys = (y + np.cumsum(np.sin(a))).astype(int) % N; scratch[ys, xs] = np.maximum(scratch[ys, xs], np.sin(np.pi * k / L) * g.uniform(.3, 1))
    chip = step(1.06, 1.09, fbm(40, 40, 4, 951, .62) + .30 * fbm(3, 3, 2, 955) + .10 * rub); edge = np.clip(soft(chip, 2.2) * 2 - chip, 0, 1) * (chip < .5)
    h = .000022 * peel + .00020 * wide - .00016 * chip - .00003 * scratch + .00012 * grit; c = flat((.300, .312, .322)) * (1 + .05 * wide + .05 * rub + .03 * peel)[..., None]; dirt = step(-.05, .75, streak + .5 * rub); c = mix(c, C(.165, .160, .150) * (1 + 0 * c), dirt * .38); c = mix(c, C(.43, .44, .45) * (1 + 0 * c), scratch * .45)
    c = mix(c, C(.20, .13, .085) * (1 + 0 * c), edge * .55); c = mix(c, C(.52, .52, .51) * (1 + 0 * c), chip); r = .44 + .14 * dirt + .07 * rub - .08 * scratch + .10 * grit; r = np.where(chip > .5, .38, r)
    return dict(size=1.5, turn=.08, colour=c, height=h, rough=r, metal=chip, soak=.04, film=.16)

SETS = dict(concrete=concrete, asphalt=asphalt, granite=granite, sand=sand, heath=heath, grass=grass, slate=slate, render=render, metal=metal)

# ---- levels -------------------------------------------------------------------------------------------------------
def halve(a): return (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) * .25
def store(c): c = np.clip(c, 0, 1); return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)
def eight(a): return np.clip(np.rint(a * 255), 0, 255).astype('u1')

def occlusion(h, px):
    """How much of the sky the relief hides, from how far each place lies under the ground round it at four widths."""
    o = 0.
    for r in (1.5, 4, 11, 30): o = o + np.clip((soft(h, r) - h) / (r * px) * 1.15, 0, 1.4)
    return np.exp(-.75 * o)

def levels(s):
    """Every level from the first picture: means of colour, height, slope and occlusion; roughness from the mean of its own fourth
    power and the spread of the slopes that the level averages away. A set with bare metal in it keeps where the paint is in place of occlusion."""
    # Change wider than a hand or two belongs to the painted map of the place, or to matSlow; left in, it is what gives a tile away.
    c = s['colour'].astype(np.float32); broad = np.dstack([soft(c[..., k], N * s.get('width', .07)) for k in range(3)]); s['colour'] = c * (broad.mean((0, 1)) / broad) ** s.get('even', .8)
    size, h = s['size'], s['height'].astype(np.float64); h = h - h.mean(); px = size / N; sx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px); sy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px)
    # A stem laid over another is a drop, not a slope; ease takes that share of it out of the slopes.
    lo, hi = np.percentile(h, .05), np.percentile(h, 99.95); h = np.clip(h, lo, hi); h = h - h.mean(); lo, hi = h.min(), h.max()
    sx, sy = sx * s.get('ease', 1.), sy * s.get('ease', 1.); m0 = [halve(q) for q in (sx, sy)]; tilt = float(np.clip(np.percentile(np.abs(m0), 99.7), .02, 3.)); sx, sy = np.clip(sx, -2 * tilt, 2 * tilt), np.clip(sy, -2 * tilt, 2 * tilt); sx, sy = sx - sx.mean(), sy - sy.mean()
    q = dict(c=s['colour'].astype(np.float64).clip(.004, .95), h=h, sx=sx, sy=sy, ss=sx * sx + sy * sy, a=np.clip(s['rough'], .05, 1).astype(np.float64) ** 4, o=1. - s['metal'] if 'metal' in s else occlusion(h, px), m=np.broadcast_to(np.asarray(s.get('metal', 0.), np.float64), (N, N)))
    whole = h.var(); out = []; facts = []
    while q['h'].shape[0] > 1:
        q = {k: halve(v) for k, v in q.items()}; spread = np.maximum(q['ss'] - q['sx'] ** 2 - q['sy'] ** 2, 0); rough = np.minimum(q['a'] + spread, 1) ** .25
        out.append(np.dstack([eight(store(q['c'])), eight((q['h'] - lo) / (hi - lo)), eight(np.clip(q['sx'] / tilt * .5, -.5, .5) + 128 / 255), eight(np.clip(q['sy'] / tilt * .5, -.5, .5) + 128 / 255), eight(rough), eight(q['o'])]))
        facts.append([float(np.sqrt(max(0, whole - q['h'].var()))), float(np.minimum(spread, 1).mean()), float((rough ** 4).mean() ** .25)])
    return out, dict(size=size, low=float(lo), relief=float(hi - lo), tilt=tilt, turn=s['turn'], snap=s.get('snap', [0, 0]), soak=s['soak'], film=s['film'], metal=float(q['m'].mean()), mean=[float(v) for v in q['c'].ravel()], occlusion=float(q['o'].mean()), facts=[[round(v, 7) for v in f] for f in facts])

# ---- files --------------------------------------------------------------------------------------------------------
def sheet_of(ls, planes):
    """Levels side by side; with planes, each of the five grey planes under the last, so that none is stored at half size as a colour is."""
    n = ls[0].shape[0]; rows = 5 if planes else 1; out = np.zeros((n * rows, sum(l.shape[0] for l in ls)) + (() if planes else (3,)), 'u1') + (128 if planes else 90); x = 0
    for l in ls:
        k = l.shape[0]
        if planes:
            for p in range(5): out[p * n:p * n + k, x:x + k] = l[..., 3 + p]
        else: out[:k, x:x + k] = l[..., :3]
        x += k
    return Image.fromarray(out.astype('u1'))
def files_of(name, ls): return {f'full/{name}': ls[:1], f'half/{name}': [l for l in ls[1:] if l.shape[0] > SMALL]}
def back(blob, shapes, planes):
    a = np.asarray(Image.open(io.BytesIO(blob)).convert('RGB')); n = shapes[0]; x = 0; out = []
    for k in shapes: out.append(np.dstack([a[p * n:p * n + k, x:x + k, 1] for p in range(5)]) if planes else a[:k, x:x + k]); x += k
    return out

def build(only, sheet):
    path = os.path.join(OUT, 'materials.json'); was = json.load(open(path)) if os.path.exists(path) else None; made = {}; small = {}; files = {}
    os.makedirs(os.path.join(OUT, 'full'), exist_ok=True); os.makedirs(os.path.join(OUT, 'half'), exist_ok=True); old = os.path.join(OUT, 'small.bin.gz')
    if only and was:
        raw = np.frombuffer(gzip.decompress(open(old, 'rb').read()), 'u1').reshape(len(was['sets']), 8, -1); made = {s['name']: {k: v for k, v in s.items() if k != 'name'} for s in was['sets']}; small = {s['name']: raw[i] for i, s in enumerate(was['sets'])}; files = was['files']
    for name, make in SETS.items():
        if only and name not in only: continue
        t = time.time(); ls, facts = levels(make()); made[name] = facts; small[name] = np.concatenate([l.reshape(-1, 8) for l in ls if l.shape[0] <= SMALL]).T; worst = []
        for f, part in files_of(name, ls).items():
            for planes, kind in ((False, 'colour'), (True, 'data')):
                b = io.BytesIO(); sheet_of(part, planes).save(b, 'WEBP', quality=74 if planes else 74, method=6); b = b.getvalue(); open(os.path.join(OUT, f'{f}.{kind}.webp'), 'wb').write(b); files[f'{f}.{kind}.webp'] = [len(b), hashlib.sha256(b).hexdigest()[:16]]
                for l, k in zip(part, back(b, [q.shape[0] for q in part], planes)): d = k.astype(float) - l[..., 3:] if planes else k.astype(float) - l[..., :3]; worst.append((kind, l.shape[0], np.round(np.sqrt((d * d).mean((0, 1))), 1).tolist()))
        print(f'{name:9s} {time.time() - t:5.1f} s  relief {facts["relief"] * 1000:7.2f} mm  tilt {facts["tilt"]:.2f}  mean {np.round(facts["mean"], 3).tolist()}  rough {facts["facts"][0][2]:.2f} to {facts["facts"][-1][2]:.2f}\n          stored error, of 255: {worst[0][2]} colour, {worst[1][2]} height slope slope rough occlusion', flush=True)
        if sheet:
            os.makedirs(sheet, exist_ok=True); l = ls[0]; n = l.shape[0]; Image.fromarray(np.hstack([l[..., :3], np.dstack([l[..., 3]] * 3), np.dstack([l[..., 4], l[..., 5], l[..., 6]])])).save(os.path.join(sheet, f'{name}.png'))
    order = list(SETS); order = [n for n in order if n in made]; raw = np.stack([small[n] for n in order]).tobytes(); b = gzip.compress(raw, 9, mtime=0); open(old, 'wb').write(b); files['small.bin.gz'] = [len(b), hashlib.sha256(raw).hexdigest()[:16]]
    pixels = lambda n: sum((n >> k) ** 2 for k in range(n.bit_length())); disk = lambda q: sum(v[0] for k, v in files.items() if k.startswith(q))
    json.dump(dict(about='Surface sets. Lengths in metres. facts: for each level from the largest, the height it has lost (one deviation), the slope spread added to the fourth power of roughness, and its mean roughness.', side=SIDE, small=SMALL, planes=['height', 'slope x', 'slope y', 'rough', 'occlusion'],
        bytes=dict(full=dict(disk=disk('full') + disk('half') + disk('small'), memory=pixels(SIDE) * 8 * len(order)), half=dict(disk=disk('half') + disk('small'), memory=pixels(SIDE // 2) * 8 * len(order))), sets=[dict(name=n, **made[n]) for n in order], files=dict(sorted(files.items()))), open(path, 'w', newline='\n'), indent=1)
    m = json.load(open(path)); print(json.dumps(m['bytes']))

def check():
    """What is stored, opened again: sizes, sums, and that every level still averages to the figures the shader is given."""
    m = json.load(open(os.path.join(OUT, 'materials.json'))); bad = 0
    def say(ok, text):
        nonlocal bad; bad += not ok; print('PASS' if ok else 'FAIL', text)
    for f, (n, sha) in m['files'].items(): b = open(os.path.join(OUT, f), 'rb').read(); b2 = gzip.decompress(b) if f.endswith('.gz') else b; (len(b) == n and hashlib.sha256(b2).hexdigest()[:16] == sha) or say(False, f'{f} is not the file the list names')
    for s in m['sets']:
        off = 0.; edge = 0.; rough = 0.
        for part, shapes in (('full', [SIDE]), ('half', [512, 256, 128])):
            c = back(open(os.path.join(OUT, part, s['name'] + '.colour.webp'), 'rb').read(), shapes, False); d = back(open(os.path.join(OUT, part, s['name'] + '.data.webp'), 'rb').read(), shapes, True)
            for k, (l, q) in enumerate(zip(c, d)):
                v = l / 255.; v = np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4).mean((0, 1)); off = max(off, float(np.max(np.abs(v / s['mean'] - 1)))); g = q[..., 0].astype(float); g = [g, g.T]; edge = max([edge] + [float(np.abs(a[0] - a[-1]).mean() / max(np.abs(np.diff(a, axis=0)).mean(1).max(), 1)) for a in g])
                at = int(np.log2(SIDE // shapes[k])); rough = max(rough, abs(float(((q[..., 3] / 255.) ** 4).mean() ** .25) - s['facts'][at][2]))
        say(off < .03, f'{s["name"]}: every stored level averages to the set\'s mean colour, worst {off:.3f}'); say(edge < 1.4, f'{s["name"]}: its edges meet, {edge:.2f} of the largest step inside'); say(rough < .02, f'{s["name"]}: stored roughness is what each level was given, worst {rough:.3f}')
    raise SystemExit(1 if bad else 0)

if __name__ == '__main__':
    p = argparse.ArgumentParser(); p.add_argument('--only', default=''); p.add_argument('--sheet'); p.add_argument('--check', action='store_true'); a = p.parse_args()
    check() if a.check else build([n for n in a.only.split(',') if n], a.sheet)
