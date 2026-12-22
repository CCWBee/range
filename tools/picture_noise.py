"""Noise shared by the picture bakes: gradient noise in two and three dimensions, evaluated anywhere, so a
bake at any size is computed at that size and neighbouring tiles agree along their edges."""
import numpy as np
from numba import njit

@njit(cache=True, inline='always')
def h2(i, j, s):
    n = (i * 374761393 + j * 668265263 + s * 1274126177) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1103515245) & 0xffffffff
    n = ((n ^ (n >> 16)) * 2654435769) & 0xffffffff
    return n ^ (n >> 15)

@njit(cache=True, inline='always')
def r2(i, j, s):
    return h2(i, j, s) / 4294967296.0

@njit(cache=True)
def n2(x, y, s):
    """Gradient noise, about -0.8 to 0.8."""
    i = int(np.floor(x)); j = int(np.floor(y)); u = x - i; v = y - j
    out = 0.0
    fu = u * u * u * (u * (u * 6 - 15) + 10); fv = v * v * v * (v * (v * 6 - 15) + 10)
    for a in range(2):
        for b in range(2):
            t = r2(i + a, j + b, s) * 6.283185307
            g = np.cos(t) * (u - a) + np.sin(t) * (v - b)
            out += g * (fu if a else 1 - fu) * (fv if b else 1 - fv)
    return out * 1.4

@njit(cache=True)
def fbm2(x, y, s, octaves, gain=0.5):
    """Octaves may be fractional: the last is faded in, so detail stops at the pixel."""
    total = 0.0; amp = 1.0; k = 0
    while octaves > 0:
        w = octaves if octaves < 1 else 1.0
        total += n2(x, y, s + k) * amp * w
        x, y = 1.62 * x - 1.21 * y + 17.3, 1.21 * x + 1.62 * y - 9.1
        amp *= gain; octaves -= 1; k += 1
    return total

@njit(cache=True)
def ridge2(x, y, s, octaves, gain=0.5):
    total = 0.0; amp = 1.0; k = 0; prev = 1.0
    while octaves > 0:
        w = octaves if octaves < 1 else 1.0
        r = 1 - abs(n2(x, y, s + k)) * 1.6
        r = r * r
        total += (r * prev - 0.35) * amp * w
        prev = min(1.0, max(0.0, r * 1.3))
        x, y = 1.62 * x - 1.21 * y + 5.3, 1.21 * x + 1.62 * y - 3.7
        amp *= gain; octaves -= 1; k += 1
    return total

@njit(cache=True, inline='always')
def g3(h, x, y, z):
    h = h & 15
    u = x if h < 8 else y
    v = y if h < 4 else (x if (h == 12 or h == 14) else z)
    return (u if (h & 1) == 0 else -u) + (v if (h & 2) == 0 else -v)

@njit(cache=True)
def n3(x, y, z, s):
    i = int(np.floor(x)); j = int(np.floor(y)); k = int(np.floor(z))
    u = x - i; v = y - j; w = z - k
    fu = u * u * (3 - 2 * u); fv = v * v * (3 - 2 * v); fw = w * w * (3 - 2 * w)
    out = 0.0
    for c in range(2):
        s2 = s + (k + c) * 7919
        a = g3(h2(i, j, s2) >> 7, u, v, w - c); b = g3(h2(i + 1, j, s2) >> 7, u - 1, v, w - c)
        d = g3(h2(i, j + 1, s2) >> 7, u, v - 1, w - c); e = g3(h2(i + 1, j + 1, s2) >> 7, u - 1, v - 1, w - c)
        p = a + (b - a) * fu; q = d + (e - d) * fu
        out += (p + (q - p) * fv) * (fw if c else 1 - fw)
    return out

@njit(cache=True)
def fbm3(x, y, z, s, octaves, gain=0.5):
    total = 0.0; amp = 1.0; k = 0
    while octaves > 0:
        w = octaves if octaves < 1 else 1.0
        total += n3(x, y, z, s + k) * amp * w
        x, y, z = 1.6 * x + 1.2 * z + 3.1, 2.03 * y + 7.7, -1.2 * x + 1.6 * z - 5.9
        amp *= gain; octaves -= 1; k += 1
    return total

@njit(cache=True, inline='always')
def sst(a, b, x):
    t = (x - a) / (b - a)
    t = 0.0 if t < 0 else (1.0 if t > 1 else t)
    return t * t * (3 - 2 * t)
