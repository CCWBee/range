"""A quick picture of a site, drawn here in a few seconds without a browser: plain light, no weather, its own tints and
shade. It is for judging shape and finding holes; how a thing looks in the game is judged on the page."""
import math

import numpy as np
from numba import njit
from PIL import Image

from . import ground
from .kit import SEA


@njit(cache=True)
def draw(S, C, depth, image):
    h, w = depth.shape
    for t in range(len(S)):
        (ax, ay, az), (bx, by, bz), (cx, cy, cz) = S[t]
        if az < .5 or bz < .5 or cz < .5: continue
        area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
        # Seen from behind it is drawn magenta: a face the wrong way round, or a hole. Down the screen is positive, so in front is negative.
        if abs(area) < 1e-9: continue
        x0, x1 = max(0, int(min(ax, bx, cx))), min(w - 1, int(max(ax, bx, cx)) + 1); y0, y1 = max(0, int(min(ay, by, cy))), min(h - 1, int(max(ay, by, cy)) + 1)
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area; v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area; k = 1 - u - v
                if u < 0 or v < 0 or k < 0: continue
                near = u / az + v / bz + k / cz
                if near > depth[y, x]:
                    depth[y, x] = near
                    for c in range(3): image[y, x, c] = (u * C[t, 0, c] / az + v * C[t, 1, c] / bz + k * C[t, 2, c] / cz) / near if area < 0 else (1., 0., 1.)[c]


def view(site, b, level, azimuth, tilt, size, zoom=1., soil=True):
    P, T = b['P'], b['T'][np.array([level in x for x in b['L']], bool)]
    lo, hi = P[np.unique(T)].min(0), P[np.unique(T)].max(0)
    lo[1] = max(lo[1], -1)
    mid, r = (lo + hi) / 2, np.linalg.norm(hi - lo) / 2
    a, e = math.radians(azimuth), math.radians(tilt)
    f = np.array([math.sin(a) * math.cos(e), -math.sin(e), -math.cos(a) * math.cos(e)])
    s = np.array([math.cos(a), 0, math.sin(a)])
    eye, up = mid - f * r * 3.4 / zoom, np.cross(s, f)
    light = np.array([.35, .8, -.45])
    tone = b['K'][:, 1:4] * np.where(b['K'][:, :1] == 2, .16, 1)
    C = tone * ((.45 + .55 * np.clip(b['N'] @ light, 0, 1)) * b['sky'] * 1.7)[:, None] + tone * b['lux'][:, None] * .01 + tone * (b['K'][:, 4:5] > 0) * 1.5
    parts = [(P[T], C[T])]
    if soil:
        g = np.linspace(-1.25, 1.25, 60) * r
        G = np.array([[[x + mid[0], max(0., ground.height(x + mid[0] + site.x, z + mid[2] + site.z) - SEA), z + mid[2]] for z in g] for x in g])
        q = np.concatenate([np.stack([G[:-1, :-1], G[:-1, 1:], G[1:, 1:]], 2).reshape(-1, 3, 3), np.stack([G[:-1, :-1], G[1:, 1:], G[1:, :-1]], 2).reshape(-1, 3, 3)])
        parts.append((q, np.where((q[:, :, 1:2].max(1, keepdims=True) > .05), [[[.09, .10, .05]]], [[[.10, .13, .16]]]) * np.ones((1, 3, 1))))
    X, C = np.concatenate([p for p, _ in parts]) - eye, np.concatenate([c for _, c in parts])
    w, h = size
    z = X @ f
    S = np.stack([w / 2 + X @ s / z * w * 1.35, h / 2 - X @ up / z * w * 1.35, z], 2)
    depth, image = np.zeros((h, w)), np.tile(np.array([.42, .46, .52]), (h, w, 1))
    draw(S, C, depth, image)
    return (np.clip(image, 0, 1) ** (1 / 2.2) * 255).astype('u1')


def sheet(site, b, folder):
    folder.mkdir(parents=True, exist_ok=True)
    size = (800, 520)
    rows = [[view(site, b, 'n', a, 14, size) for a in (30, 120)], [view(site, b, 'n', a, 14, size) for a in (210, 300)], [view(site, b, 'n', 60, 50, size), np.hstack([view(site, b, l, 30, 14, (400, 520)) for l in 'mf'])]]
    name = ''.join(c if c.isalnum() else '_' for c in site.name.lower())
    Image.fromarray(np.vstack([np.hstack(r) for r in rows])).save(folder / f'{name}.png')
    print('  drawn', folder / f'{name}.png')
