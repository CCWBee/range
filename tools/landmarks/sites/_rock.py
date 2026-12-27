"""Broken granite for any landmark: a height field parted along two sets of joints into blocks of uneven size, with its grass, where it
has any, on the same faces, so that turf ends in the rock and never lies on it like a mat."""
import math

import numpy as np

from landmarks.kit import NEAR


def _dice(i, j, k):
    s = np.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453
    return s - np.floor(s)


def joints(x, z, size, seed, turn=28., long=1.7):
    """Which block of rock each place is on: that block's own number, 0 to 1, a second one, and how far the place is from its middle
    along and across the joints, in blocks. Blocks are `long` times longer than wide and no two are of a size."""
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    x, z = np.asarray(x, float), np.asarray(z, float)
    u, v = (x * c + z * s) / (size * long), (-x * s + z * c) / size
    u, v = u + .22 * np.sin(v * 1.7 + seed), v + .22 * np.sin(u * 2.3 + 2 * seed)
    i, j = np.floor(u), np.floor(v)
    best, got = np.full(x.shape, 9.), [np.zeros(x.shape) for _ in range(4)]
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            p, q = i + a, j + b
            du, dv = u - p - .1 - .8 * _dice(p, q, seed), v - q - .1 - .8 * _dice(p, q, seed + 3)
            d = np.maximum(abs(du), abs(dv)) + .3 * (abs(du) + abs(dv)) - .25 * _dice(p, q, seed + 5)
            on = d < best
            best = np.where(on, d, best)
            for k, w in enumerate((_dice(p, q, seed + 7), _dice(p, q, seed + 9), du, dv)):
                got[k] = np.where(on, w, got[k])
    return got


def broken(x, z, seed, sizes=((8.5, 2.6), (3.6, 1.1)), turn=28., long=1.7):
    """How far the top of the block here stands over or under the mean face, in metres: `sizes` are (width, height) of the blocks.
    Every block leans its own way."""
    out = np.zeros(np.shape(x))
    for k, (size, tall) in enumerate(sizes):
        a, b, u, v = joints(x, z, size, seed + 11 * k, turn + 9 * k, long)
        out += tall * ((a - .5) + .75 * (b - .5) * u + .75 * (_dice(np.floor(a * 97), k, seed) - .5) * v)
    return out


def outcrop(s, bounds, shape, step, seed=1, rough=1., rock='rock', turf=None, grass=('turf', (.15, .165, .06)), levels=NEAR, under=.6, crease=24, most=None, **blocks):
    """Rock over the drawn ground. `shape(x, z)` is (height, how broken 0 to 1) for arrays of places; `turf(x, z, height, up)` is true where
    grass holds, and the blocks lie flatter there. `most(x, z)` is a height nothing may pass. `rock` may be a list of surfaces, dealt out
    block by block. Only what stands over the ground is kept, and its rim goes on under it."""
    x0, z0, x1, z1 = bounds
    X, Z = np.meshgrid(np.arange(x0, x1 + step, step), np.arange(z0, z1 + step, step), indexing='ij')
    nx, nz = X.shape
    r = np.random.default_rng(seed)
    X, Z = X + r.uniform(-.3, .3, X.shape) * step, Z + r.uniform(-.3, .3, X.shape) * step
    H, loose = shape(X, Z)
    lump = broken(X, Z, seed, **blocks) * rough * loose
    if turf:
        lump = np.where(turf(X, Z, H, 1.), lump * .35, lump)
    H = H + lump
    if most:
        H = np.minimum(H, most(X, Z))
    G = np.array([max(-8., s.land(a, b)[0]) for a, b in zip(X.ravel(), Z.ravel())]).reshape(X.shape)
    over = H - G
    Y = np.maximum(np.where(over > 0, H, np.minimum(H, G - under)), G - 5)
    P = np.c_[X.ravel(), Y.ravel(), Z.ravel()]
    F = []
    for i in range(nx - 1):
        for j in range(nz - 1):
            if over[i:i + 2, j:j + 2].max() > 0:
                a, b, c, d = i * nz + j, i * nz + j + 1, (i + 1) * nz + j + 1, (i + 1) * nz + j
                F += [(a, b, c), (a, c, d)] if abs(Y[i, j] - Y[i + 1, j + 1]) < abs(Y[i, j + 1] - Y[i + 1, j]) else [(a, b, d), (b, c, d)]
    F = np.array(F, int).reshape(-1, 3)
    green = np.zeros(len(F), bool)
    if turf and len(F):
        n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
        m = P[F].mean(1)
        green = np.asarray(turf(m[:, 0], m[:, 2], m[:, 1], n[:, 1] / np.linalg.norm(n, axis=1)))
    bare = F[~green]
    tones = rock if isinstance(rock, list) else [rock]
    size, _ = blocks.get('sizes', ((8.5, 2.6),))[0]
    deal = np.floor(joints(P[bare][..., 0].mean(1), P[bare][..., 2].mean(1), size, seed, blocks.get('turn', 28.), blocks.get('long', 1.7))[1] * len(tones) * .999).astype(int) if len(bare) else np.zeros(0, int)
    with s.only(levels):
        for name, own, turns in [(tone, bare[deal == k], crease) for k, tone in enumerate(tones)] + [(grass, F[green], 60)]:
            if len(own):
                part = s.mesh(name, P, [tuple(f) for f in own], crease=turns)
                part['uv'] = np.zeros((len(own), 3, 2)) if name is not grass else np.round(P[own][..., [0, 2]] * 2) / 2
                part['P'] = np.round(P * 25) / 25
                part['lift'] = 1.8                    # the coarse copies cut across the blocks of the near one
    return P, F


def ragged(x, z, seed, width=9.):
    """A slow wander between about -1 and 1, for the edge of grass or the top of a cliff."""
    return np.sin(x / width + seed) * np.cos(z / width * 1.3 + 2 * seed) * .6 + (joints(x, z, width * .5, seed + 40)[0] - .5) * 1.1
