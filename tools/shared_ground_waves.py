"""Swell coming in over the seabed of St Ouen's Bay and La Corbiere: when each front arrives, which way it runs, how much
it has grown, and how high a wave can still be after the bars it has crossed.

    python tools/shared_ground_waves.py

Fronts start as a plane swell in the open sea and are marched in over water only, so they bend round the headland and
reach the lee last. Writes rebuild/shared/ground/waves.json and waves/<tide>.bin.gz.
"""
import gzip, json, math, os, shutil, time
import numpy as np
from numba import njit
from scipy import ndimage as ndi
from shared_ground_site import HOME, bearing

TIDES = {'low': -85.8, 'middle': -82.6}      # still water, metres in the map frame
PERIOD, FROM = 11.0, 250.0                   # seconds, and the compass bearing the swell comes from
G, BREAK, WASH = 9.81, .78, .45              # breaking height over depth, and what is left to run up a beach
STEP, TILE, BAND = 4., 64, 600.
KNOWN = -87.6                                # below this no tide was seen to bare the ground
TIME, TALLEST, GROWN = .01, 8., 2.5          # seconds in a code of arrival, and the tops of the two byte scales

def bed():
    b = json.load(open(f'{HOME}/source/bed.json')); r = np.frombuffer(gzip.open(f'{HOME}/source/bed.bin.gz').read(), 'u1'); n = b['nx'] * b['nz']
    d = (r[:n].astype('u2') | r[n:].astype('u2') << 8).view('i2').reshape(b['nz'], b['nx'])
    return np.cumsum(d, 1, dtype='i2') / 100., b

def seabed(y):
    """The seen shore, and under it a slope of our own that falls away from whatever has been seen dry."""
    seen = y > KNOWN; lab, n = ndi.label(seen, np.ones((3, 3))); big = np.bincount(lab.ravel()) >= 60; big[0] = False; seen = big[lab]
    d = ndi.distance_transform_edt(~seen) * STEP
    slope = KNOWN - 3.6 * (1 - np.exp(-d / 140)) - .011 * np.minimum(d, 1500)
    soft = ndi.gaussian_filter(slope, 9, mode='nearest'); t = np.clip(d / 160, 0, 1); t = t * t * (3 - 2 * t)
    return np.where(seen, np.maximum(y, KNOWN), slope * (1 - t) + soft * t)

def swell(depth, period=PERIOD):
    """Wavenumber, speed and energy speed of a wave of this period over each depth."""
    w = 2 * math.pi / period; d = np.maximum(depth, .12); k = w * w / G / np.sqrt(np.tanh(w * w * d / G))
    for _ in range(12):
        t = np.tanh(k * d); k -= (G * k * t - w * w) / (G * t + G * k * d * (1 - t * t))
    c = w / k; kd = 2 * k * d; return k, c, c * .5 * (1 + kd / np.sinh(np.minimum(kd, 60)))

@njit(cache=True)
def march(T, open_, slow):
    """Arrival times outward from the cells already set, over open cells only: second order where two earlier cells
    line up, first order elsewhere. `slow` is seconds a cell."""
    H, W = T.shape; n = H * W; heap = np.empty(8 * n, np.int64); key = np.empty(8 * n); size = 0; done = np.zeros((H, W), np.uint8)
    def_ = 1e30
    def push(size, k, v):
        i = size
        while i > 0:
            p = (i - 1) >> 1
            if key[p] <= v: break
            key[i] = key[p]; heap[i] = heap[p]; i = p
        key[i] = v; heap[i] = k; return size + 1
    for k in range(n):
        if T[k // W, k % W] < def_: size = push(size, k, T[k // W, k % W])
    while size:
        k = heap[0]; v = key[0]; size -= 1; lk = heap[size]; lv = key[size]; i = 0
        while True:
            c = 2 * i + 1
            if c >= size: break
            if c + 1 < size and key[c + 1] < key[c]: c += 1
            if key[c] >= lv: break
            key[i] = key[c]; heap[i] = heap[c]; i = c
        key[i] = lv; heap[i] = lk
        j, i = k // W, k % W
        if done[j, i] or v > T[j, i]: continue
        done[j, i] = 1
        for dj, di in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            y, x = j + dj, i + di
            if y < 0 or x < 0 or y >= H or x >= W or done[y, x] or not open_[y, x]: continue
            f = slow[y, x]; A = 0.; B = 0.; C = -f * f; low = 1e30
            for a in range(2):
                best = 1e30; second = 1e30
                for q in (-1, 1):
                    yy, xx = (y + q, x) if a == 0 else (y, x + q)
                    if 0 <= yy < H and 0 <= xx < W and done[yy, xx] and T[yy, xx] < best:
                        best = T[yy, xx]; second = 1e30; yy, xx = (y + 2 * q, x) if a == 0 else (y, x + 2 * q)
                        if 0 <= yy < H and 0 <= xx < W and done[yy, xx] and T[yy, xx] <= best: second = T[yy, xx]
                if best < 1e30:
                    low = min(low, best)
                    if second < 1e30: m = (4 * best - second) / 3; A += 2.25; B -= 4.5 * m; C += 2.25 * m * m
                    else: A += 1; B -= 2 * best; C += best * best
            q = B * B - 4 * A * C; t = (-B + math.sqrt(q)) / (2 * A) if q >= 0 else 1e30
            if t < low or t >= 1e30: t = low + f
            if t < T[y, x]: T[y, x] = t; size = push(size, y * W + x, t)
    return done

def bearings(T, wet):
    """The way fronts run, from differences that never reach across land."""
    v = np.where(wet, T, np.nan); out = []
    for a in (1, 0):
        pad = np.pad(v, [(1, 1) if k == a else (0, 0) for k in (0, 1)], constant_values=np.nan); d = np.diff(pad, axis=a); up = np.take(d, range(1, d.shape[a]), a); dn = np.take(d, range(d.shape[a] - 1), a)
        g = np.where(np.isfinite(up) & np.isfinite(dn), (up + dn) / 2, np.where(np.isfinite(up), up, np.where(np.isfinite(dn), dn, 0))); out.append(g)
    m = np.hypot(*out) + 1e-9; dx, dz = (np.where(wet, g / m, 0) for g in out); w = ndi.gaussian_filter(wet.astype('f8'), 1.2) + 1e-9
    dx, dz = ndi.gaussian_filter(dx, 1.2) / w, ndi.gaussian_filter(dz, 1.2) / w; m = np.hypot(dx, dz); keep = np.clip(m / .6, 0, 1); m += 1e-9
    return np.where(wet, dx / m, 0), np.where(wet, dz / m, 0), keep

@njit(cache=True)
def carry(order, W, T, wet, dx, dz, E, cap, limit, spread):
    """Carry energy and the surviving height down the fronts, earliest cell first. `spread` leaks a little sideways."""
    H, w = T.shape
    for k in order:
        j, i = k // w, k % w
        if E[j, i] >= 0: cap[j, i] = min(cap[j, i], limit[j, i]); continue
        into = 0.; tall = 0.; out = 0.; side = 0.; sidecap = 0.; n = 0
        for dj, di in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            y, x = j + dj, i + di
            if y < 0 or x < 0 or y >= H or x >= w: out += max(0., dx[j, i] * di + dz[j, i] * dj); continue
            if not wet[y, x]: out += .5 * max(0., dx[j, i] * di + dz[j, i] * dj); continue
            v = .5 * ((dx[j, i] + dx[y, x]) * di + (dz[j, i] + dz[y, x]) * dj)   # out through this face
            if E[y, x] >= 0:
                if v < 0: into -= v * E[y, x]; tall -= v * cap[y, x]; side += 0.
                side += E[y, x]; sidecap += cap[y, x]; n += 1
            if v > 0: out += v
        weight = 0.
        for dj, di in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            y, x = j + dj, i + di
            if 0 <= y < H and 0 <= x < w and wet[y, x] and E[y, x] >= 0: weight += max(0., -.5 * ((dx[j, i] + dx[y, x]) * di + (dz[j, i] + dz[y, x]) * dj))
        if n == 0: E[j, i] = 0; cap[j, i] = 0; continue
        E[j, i] = (into + spread * side) / (max(out, .45) + spread * n); cap[j, i] = min(limit[j, i], (tall + spread * sidecap) / (weight + spread * n))

def solve(y, sea, period=PERIOD, came=FROM, step=STEP, beyond=400):
    """`solve_grid` on a bed carried on `beyond` cells past the side the swell slants in from. Swell set along a side
    keeps its open sea pace over a bed that shelves, so it runs ahead of the fronts that have been slowed and turned;
    the margin keeps that away from what is returned."""
    run = -bearing(came)[0]; pad = (beyond if run > .01 else 0, beyond if run < -.01 else 0); f = solve_grid(np.pad(y, ((0, 0), pad), mode='edge'), sea, period, came, step)
    return {k: v[:, pad[0]:pad[0] + y.shape[1]] for k, v in f.items()}

def solve_grid(y, sea, period, came, step):
    """All the fields over one grid of bed heights whose rows run along z and columns along x."""
    depth = sea - y; wet = depth > .05; run = -bearing(came)          # which way the open swell travels
    smoothed = ndi.gaussian_filter(np.where(wet, depth, 0), 1.5) / (ndi.gaussian_filter(wet.astype('f8'), 1.5) + 1e-9); d = np.where(wet, np.clip(smoothed, .12, None), 0)
    k, c, cg = swell(d, period); T = np.full(y.shape, 1e30); H, W = y.shape; X, Z = np.meshgrid(np.arange(W) * step, np.arange(H) * step)
    edge = np.zeros(y.shape, bool)
    if run[1] < -.01: edge[-1] = True
    if run[1] > .01: edge[0] = True
    if run[0] < -.01: edge[:, -1] = True
    if run[0] > .01: edge[:, 0] = True
    edge &= wet & (depth > 6); deep = float(np.median(c[edge])); start = (X * run[0] + Z * run[1]) / deep; T[edge] = start[edge] - start[edge].min()
    march(T, wet, step / c); reached = wet & (T < 1e29); dx, dz, clean = bearings(T, reached)
    E = np.full(y.shape, -1.); E[edge] = np.median(cg[edge]); cap = np.full(y.shape, 99.); limit = BREAK * np.maximum(d, 0) + WASH * np.clip(d, 0, 1)
    order = np.argsort(np.where(reached, T, 1e30), axis=None, kind='stable')[:int(reached.sum())]
    carry(order, W, T, reached, dx, dz, E, cap, limit, .12)
    grown = np.where(reached, np.sqrt(np.maximum(E, 0) / cg), 0); w = ndi.gaussian_filter(reached.astype('f8'), 2.) + 1e-9
    grown = np.where(reached, ndi.gaussian_filter(np.minimum(grown, 1.9), 2.) / w, 0)   # where two fronts meet is a band, not a line
    cap = np.where(reached, cap, 0)
    # The last of each wave runs a little way up the beach.
    up = (~wet) & (y < sea + .6); T2 = np.where(reached, T, 1e30); march(T2, up, np.full(y.shape, step / 1.6)); ran = up & (T2 < 1e29)
    near = ndi.distance_transform_edt(~reached, return_distances=False, return_indices=True); rise = y - sea
    pick = lambda a: a[near[0], near[1]]
    wash = np.where(ran, np.clip(WASH * (1 - rise / .6), 0, WASH) * np.clip(pick(ndi.maximum_filter(cap, 7)) / .9, 0, 1), 0)
    return dict(depth=depth, wet=wet, reached=reached, ran=ran, T=np.where(ran, T2, pick(np.where(reached, T, 0))), dx=np.where(reached, dx, pick(dx)), dz=np.where(reached, dz, pick(dz)),
                grown=np.where(reached, grown, np.where(ran, pick(grown), 0)), cap=np.where(ran, wash, cap), speed=c)

def pack(name, f, b, sea):
    """Tiles of 64 cells with one cell of their neighbours round them, only where the strip runs."""
    coast = ndi.distance_transform_edt(f['depth'] > 0) * STEP; keep = (f['reached'] & (coast < BAND)) | f['ran']
    # A strip belongs to the shore: drop rocks too small to be one.
    lab, n = ndi.label(f['depth'] <= 0); big = np.bincount(lab.ravel()) * 16 > 4000; big[0] = False; shore = ndi.distance_transform_edt(~big[lab]) * STEP; keep &= shore < BAND
    # Growth falls to nothing over the last of the strip, where the open sea's own waves take over.
    f['grown'] = f['grown'] * np.clip((BAND - np.minimum(np.maximum(coast, shore), BAND)) / 130, 0, 1)
    codes = dict(T=np.floor(np.clip(f['T'] / TIME, 0, 65535) + .5).astype('u2'), bed=np.floor(np.clip(f['depth'] * 100 + 1000, 0, 65535) + .5).astype('u2'),
                 dx=np.floor(f['dx'] * 127 + 128.5).astype('u1'), dz=np.floor(f['dz'] * 127 + 128.5).astype('u1'),
                 grown=np.floor(np.clip(f['grown'] / GROWN, 0, 1) * 255 + .5).astype('u1'), cap=np.floor(np.clip(np.where(keep, f['cap'], 0) / TALLEST, 0, 1) * 255 + .5).astype('u1'))
    tiles = [(i, j) for j in range(math.ceil(b['nz'] / TILE)) for i in range(math.ceil(b['nx'] / TILE)) if keep[j * TILE:(j + 1) * TILE, i * TILE:(i + 1) * TILE].any()]
    planes = {}
    for key, a in codes.items():
        a = np.pad(a, ((1, TILE + 1), (1, TILE + 1)), mode='edge'); s = np.stack([a[j * TILE:j * TILE + TILE + 2, i * TILE:i * TILE + TILE + 2] for i, j in tiles]); planes[key] = s
    raw = []
    for key in ('T', 'bed'):
        s = planes[key]; d = np.diff(s, axis=2, prepend=np.zeros_like(s[:, :, :1])); d[:, 1:, 0] = np.diff(s[:, :, 0], axis=1); raw += [(d & 255).astype('u1'), (d >> 8).astype('u1')]
    for key in ('dx', 'dz', 'grown', 'cap'): s = planes[key]; raw.append(np.diff(s, axis=2, prepend=np.zeros_like(s[:, :, :1])))
    with open(f'{HOME}/waves/{name}.bin.gz', 'wb') as out:
        with gzip.GzipFile(filename='', mode='wb', fileobj=out, mtime=0, compresslevel=9) as z: z.write(np.concatenate([r.ravel() for r in raw]).tobytes())
    return dict(sea=sea, tiles=[list(map(int, t)) for t in tiles], bytes=os.path.getsize(f'{HOME}/waves/{name}.bin.gz'), cells=int(keep.sum()), longest=round(float(f['T'][keep].max()), 1))

def build():
    t0 = time.time(); shutil.rmtree(f'{HOME}/waves', ignore_errors=True); os.makedirs(f'{HOME}/waves'); y, b = bed(); y = seabed(y); tides = {}
    for name, sea in TIDES.items():
        f = solve(y, sea); tides[name] = pack(name, f, b, sea); print(name, tides[name]['bytes'], 'bytes', len(tides[name]['tiles']), 'tiles', tides[name]['cells'], 'cells', f'{time.time() - t0:.0f} s')
    info = dict(about='Swell over the shore of La Corbiere and St Ouen\'s Bay. Cells of 4 m in tiles of 64 with a border cell all round.', origin=[b['x0'], b['z0']], step=STEP, tile=TILE, period=PERIOD, **{'from': FROM},
                planes=['arrival low', 'arrival high', 'depth low', 'depth high', 'dir x', 'dir z', 'growth', 'survives'],
                units=dict(arrival=TIME, depth=dict(scale=.01, zero=1000), dir=dict(scale=1 / 127, zero=128), growth=GROWN / 255, survives=TALLEST / 255), tides=tides)
    with open(f'{HOME}/waves.json', 'w', encoding='utf8', newline='\n') as f: f.write(json.dumps(info, separators=(',', ':')) + '\n')
    return ['waves.json'] + [f'waves/{n}.bin.gz' for n in TIDES]

if __name__ == '__main__': build()
