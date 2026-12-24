"""How much of the reheat's light reaches each corner of the aircraft with no metal in the way: rays from every corner near
the tail to points along both flames, against the aircraft's own triangles. The page multiplies its light by this.
Used by picture_jet.py."""
import numpy as np
from numba import njit, prange, set_num_threads
set_num_threads(4)
# The mouths of the pipes, and along each flame: metres behind the mouth, share of the light. As FIRELIGHT in engines.js has them.
PIPES, FLAME, REACH2 = ((-.50, -.06, 6.20), (.50, -.06, 6.20)), ((.35, .50), (1.1, .32), (2.3, .18)), 12.

@njit(parallel=True, fastmath=True, cache=False)
def blocked(P, S, A, E, F, first, last):
    """1 where the straight line from a point to its lamp meets a triangle."""
    out = np.zeros(len(P), 'u1')
    for k in prange(len(P)):
        px, py, pz = P[k]; dx, dy, dz = S[k] - P[k]
        lo, hi = min(pz, S[k, 2]), max(pz, S[k, 2])
        for t in range(len(A)):
            if last[t] < lo or first[t] > hi: continue
            e, f = E[t], F[t]
            hx, hy, hz = dy * f[2] - dz * f[1], dz * f[0] - dx * f[2], dx * f[1] - dy * f[0]
            a = e[0] * hx + e[1] * hy + e[2] * hz
            if abs(a) < 1e-12: continue
            sx, sy, sz = px - A[t, 0], py - A[t, 1], pz - A[t, 2]
            u = (sx * hx + sy * hy + sz * hz) / a
            if u < 0 or u > 1: continue
            qx, qy, qz = sy * e[2] - sz * e[1], sz * e[0] - sx * e[2], sx * e[1] - sy * e[0]
            v = (dx * qx + dy * qy + dz * qz) / a
            if v < 0 or u + v > 1: continue
            w = (f[0] * qx + f[1] * qy + f[2] * qz) / a
            if w > 0 and w < 1: out[k] = 1; break
    return out

def triangles(parts):
    """parts: (corners, index) in the aircraft's axes. Only what stands near the tail can be in the way."""
    T = np.concatenate([v[i.reshape(-1, 3)] for v, i in parts]).astype('f8'); T = T[T[:, :, 2].max(1) > 2.6]
    return T[:, 0], T[:, 1] - T[:, 0], T[:, 2] - T[:, 0], T[:, :, 2].min(1), T[:, :, 2].max(1)

def seen(v, n, walls):
    """0 to 255 for each corner."""
    n = n / np.maximum(1e-6, np.linalg.norm(n, axis=1, keepdims=True)); all_, got = np.zeros(len(v)), np.zeros(len(v))
    for x, y, z in PIPES:
        for back, share in FLAME:
            s = np.array([x, y, z + back]); q = s - v; r2 = (q ** 2).sum(1); c = (n * q).sum(1) / np.sqrt(r2)
            w = share * np.maximum(0, c - .06) / (r2 + .25) * np.maximum(0, 1 - r2 / REACH2) ** 2; at = np.nonzero(w > 1e-5)[0]
            if not len(at): continue
            # Off the skin by a few millimetres, or a corner would be hidden by its own faces.
            start = v[at] + n[at] * .006 + q[at] / np.sqrt(r2[at])[:, None] * .004
            free = 1 - blocked(start.astype('f8'), np.repeat(s[None], len(at), 0), *walls); all_[at] += w[at]; got[at] += w[at] * free
    return np.round(255 * got / np.maximum(1e-9, all_)).astype('u1') * (all_ > 0)
