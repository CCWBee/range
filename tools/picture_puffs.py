"""Cloud puffs for the near banks: sixteen different volumes marched head on, each keeping how much light
reaches the eye from six sides, so the page can light one picture from any direction as it turns.
Writes OUT_a.webp (from left, from right, from above, cover) and OUT_b.webp (from below, from behind, from
the front, cover). Four by four cells, no two alike.
Run: python tools/picture_puffs.py OUT [cell]"""
import sys, time
import numpy as np
from numba import njit, prange, set_num_threads
from PIL import Image
sys.path.insert(0, __file__.rsplit('picture_puffs', 1)[0])
from picture_noise import n3, fbm3, sst

@njit(cache=True)
def dens(x, y, z, s, octs, wisp):
    """Density inside the unit ball, a heap of lobes with torn edges. wisp 0 is a heap, 1 is scud."""
    wx = x + 0.30 * n3(x * 1.7, y * 1.7, z * 1.7, s + 50); wy = y + 0.22 * n3(x * 1.7, y * 1.7, z * 1.7, s + 51)
    wy *= 1.25 + 0.9 * wisp
    r = np.sqrt(wx * wx + wy * wy + z * z)
    if r > 1.02: return 0.0
    n = 0.0
    if octs > 0: n = fbm3(wx * 1.9, wy * (1.9 + wisp), z * 1.9, s, octs, 0.58)
    b = 1 - r * (1.12 + 0.2 * wisp) + n * (0.78 + 0.35 * wisp) - 0.10
    edge = 1 - sst(0.72, 1.0, np.sqrt(x * x + y * y))
    return max(0.0, b) * edge * (3.2 - 1.9 * wisp)

@njit(cache=True, parallel=True)
def cell(N, s, wisp, out):
    G = 72
    grid = np.zeros((G, G, G), np.float32)
    for a in prange(G):
        for b in range(G):
            for c in range(G):
                grid[a, b, c] = dens(-1 + 2 * (a + .5) / G, -1 + 2 * (b + .5) / G, -1 + 2 * (c + .5) / G, s, 4.0, wisp)
    # Optical depth from each side by running sums.
    d = 2.0 / G
    L = np.zeros((6, G, G, G), np.float32)
    for a in prange(G):
        for b in range(G):
            t = 0.0; u = 0.0; v = 0.0; w = 0.0; p = 0.0; q = 0.0
            for c in range(G):
                t += grid[c, a, b] * d; L[0, c, a, b] = t
                e = G - 1 - c
                u += grid[e, a, b] * d; L[1, e, a, b] = u
                v += grid[a, e, b] * d; L[2, a, e, b] = v
                w += grid[a, c, b] * d; L[3, a, c, b] = w
                p += grid[a, b, c] * d; L[4, a, b, c] = p
                q += grid[a, b, e] * d; L[5, a, b, e] = q
    octs = np.log2(N / 3.0)
    M = 96
    for j in prange(N):
        y = 1 - 2 * (j + .5) / N
        for i in range(N):
            x = -1 + 2 * (i + .5) / N
            T = 1.0; acc = np.zeros(6)
            if x * x + y * y > 1: continue
            jit = (np.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1.0
            for k in range(M):
                z = 1 - 2 * (k + jit) / M
                q = dens(x, y, z, s, octs, wisp)
                if q <= 0.002: continue
                a = 1 - np.exp(-q * 2.0 / M * 7.5)
                fx = (x + 1) / 2 * G - .5; fy = (y + 1) / 2 * G - .5; fz = (z + 1) / 2 * G - .5
                x0 = min(G - 2, max(0, int(fx))); y0 = min(G - 2, max(0, int(fy))); z0 = min(G - 2, max(0, int(fz)))
                ux = min(1.0, max(0.0, fx - x0)); uy = min(1.0, max(0.0, fy - y0)); uz = min(1.0, max(0.0, fz - z0))
                for l in range(6):
                    v = 0.0
                    for m in range(8):
                        ia = m & 1; ib = (m >> 1) & 1; ic = m >> 2
                        v += L[l, x0 + ia, y0 + ib, z0 + ic] * (ux if ia else 1 - ux) * (uy if ib else 1 - uy) * (uz if ic else 1 - uz)
                    # Two falls: straight light, and the slower one that has bounced about inside.
                    acc[l] += T * a * (0.55 * np.exp(-v * 5.0) + 0.45 * np.exp(-v * 1.25))
                T *= 1 - a
                if T < .004: break
            al = 1 - T
            for l in range(6): out[j, i, l] = acc[l] / max(al, 1e-4)
            out[j, i, 6] = al

if __name__ == '__main__':
    set_num_threads(6)
    N = int(sys.argv[2]) if len(sys.argv) > 2 else 512
    A = np.zeros((4 * N, 4 * N, 7), np.float32); t = time.time()
    for k in range(16):
        o = np.zeros((N, N, 7), np.float32)
        cell(N, 300 + k * 37, [0.0, 0.25, 0.6, 1.0][k // 4], o)
        A[(k // 4) * N:(k // 4 + 1) * N, (k % 4) * N:(k % 4 + 1) * N] = o
    print('puffs', round(time.time() - t), 's')
    B = np.clip(A * 255 + np.random.default_rng(2).random(A.shape) - .5, 0, 255).astype('u1')
    for n, c in (('a', [0, 1, 2, 6]), ('b', [3, 4, 5, 6])):
        Image.fromarray(B[..., c], 'RGBA').save(f'{sys.argv[1]}_{n}.webp', quality=80, alpha_quality=85, method=6, exact=True)
    lit = 40 + 90 * A[..., 2:3] + 40 * A[..., 1:2]
    bg = np.full_like(lit, 150); Image.fromarray((bg * (1 - A[..., 6:]) + lit * A[..., 6:]).clip(0, 255).astype('u1')[..., 0]).save(f'{sys.argv[1]}_look.png')
