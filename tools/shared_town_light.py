"""Bake every lamp's pool on the ground into one light map, with buildings blocking the light in plan.

    python tools/shared_town_light.py

Reads the packed lamp table and writes, for a 4 m and an 8 m grid, an atlas of the pages that hold any light and an
index of where each page went. Values are illuminance on level ground in lux, linear, as half floats. A second small
map holds the colour of the light. Needs numba.
"""
import gzip
import json
import math

import numba
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

from shared_town_common import OUT, save_manifest, write_gz
from shared_town_map import world

X0, Z0, NX, NZ, STEP = -6144, -13312, 3072, 4224, 4       # the land slice's 8 m grid, halved
FINE = 1                                                   # metres in the grid that light is stopped on
PAGE, INNER, ACROSS = 64, 62, 32
FLOOR = .01                                                # lux; less than this is stored as nothing
REACH = 6.5                                                # a lamp's light ends this many mast heights away
RAMP = [(1, .50, .13), (1, .70, .38), (1, .81, .57), (1, .92, .82)]     # sodium, warm, neutral, white at 0, 1/3, 2/3, 1


def read_table(name):
    meta = json.loads((OUT / 'town.json').read_text(encoding='utf-8'))[name]
    kinds = {'f32': '<f4', 'u32': '<u4', 'i32': '<i4', 'u16': '<u2', 'i16': '<i2', 'u8': 'u1', 'i8': 'i1'}
    dtype = np.dtype([(f['name'], kinds[f['type']], (f['count'],)) if f['count'] > 1 else (f['name'], kinds[f['type']]) for f in meta['fields']])
    rows = np.frombuffer(gzip.decompress((OUT / meta['file']).read_bytes()), dtype)
    return {f['name']: rows[f['name']] * f['scale'] if f['scale'] != 1 else rows[f['name']] for f in meta['fields']}


def walls():
    """1 where a building stands, on the fine grid."""
    size = (NX * STEP // FINE, NZ * STEP // FINE)
    image = Image.new('1', size)
    draw = ImageDraw.Draw(image)
    w = world()
    for b, o in zip(w.buildings, w.outlines):
        if b['t']['building'] in ('roof', 'canopy', 'no', 'bunker', 'ruins', 'collapsed'):
            continue
        for part in getattr(o, 'geoms', [o]):
            draw.polygon([((x - X0) / FINE - .5, (z - Z0) / FINE - .5) for x, z in part.exterior.coords], fill=1)
            for hole in part.interiors:
                draw.polygon([((x - X0) / FINE - .5, (z - Z0) / FINE - .5) for x, z in hole.coords], fill=0)
    return np.asarray(image, np.uint8)


@numba.njit(cache=False)
def pools(x, z, height, lumens, facing, beam, tone, solid, lux, warm):
    """Two samples a side in each texel. Light travels in a straight line on the plan and stops at a wall."""
    nz, nx = lux.shape
    for k in range(len(x)):
        h, reach = height[k], height[k] * REACH
        i0, i1 = max(0, int((x[k] - reach - X0) / STEP)), min(nx - 1, int((x[k] + reach - X0) / STEP))
        j0, j1 = max(0, int((z[k] - reach - Z0) / STEP)), min(nz - 1, int((z[k] + reach - Z0) / STEP))
        for j in range(j0, j1 + 1):
            for i in range(i0, i1 + 1):
                total = 0.
                for b in range(2):
                    for a in range(2):
                        px, pz = X0 + (i + .25 + .5 * a) * STEP, Z0 + (j + .25 + .5 * b) * STEP
                        dx, dz = px - x[k], pz - z[k]
                        d = math.hypot(dx, dz)
                        if d >= reach or solid[int((pz - Z0) / FINE), int((px - X0) / FINE)]:
                            continue
                        blocked = False
                        n = int(d / (FINE * .7))
                        for s in range(1, n):
                            t = s / n
                            # The first metre is the lamp's own wall or post.
                            if t * d > 1. and solid[int((z[k] + dz * t - Z0) / FINE), int((x[k] + dx * t - X0) / FINE)]:
                                blocked = True
                                break
                        if blocked:
                            continue
                        fade = min(1., (reach - d) / (reach * .35))
                        fade = fade * fade * (3 - 2 * fade)
                        lean = 1. if d < 1e-6 else 1 + beam[k] * (dx * math.cos(facing[k]) + dz * math.sin(facing[k])) / d
                        total += lumens[k] / (2 * math.pi) * h / (h * h + d * d) ** 1.5 * fade * lean
                if total > 0:
                    lux[j, i] += total
                    warm[j, i] += total * tone[k]


def coarser(a, n):
    return a.reshape(a.shape[0] // n, n, a.shape[1] // n, n).sum((1, 3))


def spread(lux, open_, rounds=2):
    """Carry the light at a wall's foot into the texels under the building, so a filtered read there is not dimmed."""
    lit, known = lux.copy(), open_.copy()
    ring = np.array([[1, 1, 1], [1, 0, 1], [1, 1, 1]], 'f4')
    for _ in range(rounds):
        weight = ndimage.convolve(known.astype('f4'), ring, mode='constant')
        value = ndimage.convolve(np.where(known, lit, 0).astype('f4'), ring, mode='constant')
        fill = ~known & (weight > 0)
        lit[fill] = value[fill] / weight[fill]
        known |= fill
    return np.where(known, lit, 0)


def pages(lux):
    """Cut a map into 62-texel pages with a one-texel border, keeping those that hold light."""
    across, down = math.ceil(lux.shape[1] / INNER), math.ceil(lux.shape[0] / INNER)
    padded = np.zeros((down * INNER + 2, across * INNER + 2), 'f4')
    padded[1:lux.shape[0] + 1, 1:lux.shape[1] + 1] = lux
    index = np.full((down, across), 65535, '<u2')
    kept = []
    for j in range(down):
        for i in range(across):
            page = padded[j * INNER:j * INNER + PAGE, i * INNER:i * INNER + PAGE]
            if page.max() >= .02:
                index[j, i] = len(kept)
                kept.append(page)
    rows = math.ceil(len(kept) / ACROSS)
    atlas = np.zeros((rows * PAGE, ACROSS * PAGE), '<f2')
    for n, page in enumerate(kept):
        atlas[n // ACROSS * PAGE:(n // ACROSS + 1) * PAGE, n % ACROSS * PAGE:(n % ACROSS + 1) * PAGE] = page
    return index, atlas, len(kept)


def bake(lamps, solid):
    """Illuminance and colour position summed over the lamps, and the open share of each texel."""
    lux, warm = np.zeros((NZ, NX)), np.zeros((NZ, NX))
    c = np.asarray(lamps['colour'], float)[:, 2]
    tone = np.interp(c, [r[2] for r in RAMP], np.linspace(0, 1, 4))
    share = np.zeros((NZ, NX), 'f4')
    for b in range(2):
        for a in range(2):
            share += 1 - solid[int(STEP * (.25 + .5 * b))::STEP, int(STEP * (.25 + .5 * a))::STEP]
    pools(*(np.asarray(lamps[k], float) for k in ('x', 'z', 'height', 'lumens')), np.asarray(lamps['facing'], float) * math.tau, np.asarray(lamps['beam'], float), tone, solid, lux, warm)
    return lux, warm, share


def build():
    lamps = read_table('lamps')
    lux, warm, share = bake(lamps, walls())
    out = {}
    for name, n in (('light4', 1), ('light8', 2)):
        e, s = coarser(lux, n), coarser(share, n)
        mean = np.where(s > 0, e / np.maximum(s, 1), 0)
        mean = spread(mean, s > 0, 2)
        mean[mean < FLOOR] = 0
        index, atlas, count = pages(mean)
        write_gz(OUT / f'{name}.bin.gz', index.tobytes() + b'\0' * (-index.nbytes % 4) + atlas.tobytes())
        out[name] = dict(file=f'{name}.bin.gz', origin=[X0, Z0], step=STEP * n, size=[mean.shape[1], mean.shape[0]], page=PAGE, inner=INNER,
                         index=dict(type='u16', offset=0, size=[index.shape[1], index.shape[0]], none=65535),
                         atlas=dict(type='f16', offset=index.nbytes + -index.nbytes % 4, size=[atlas.shape[1], atlas.shape[0]], across=ACROSS), pages=count,
                         unit='lux on level ground, linear', max=round(float(mean.max()), 2), gpuBytes=index.nbytes + atlas.nbytes)
    e, t = coarser(lux, 8), coarser(warm, 8)
    # Where no light falls the colour is carried in from the nearest that has some, so filtering never pulls it to one end.
    has = e > 1e-6
    near = ndimage.distance_transform_edt(~has, return_distances=False, return_indices=True)
    tone = np.where(has, t / np.maximum(e, 1e-9), 0)[tuple(near)]
    tone = np.rint(ndimage.gaussian_filter(tone, .7) * 255).astype('u1')
    write_gz(OUT / 'lightcolour.bin.gz', tone.tobytes())
    out['lightcolour'] = dict(file='lightcolour.bin.gz', type='u8', origin=[X0, Z0], step=STEP * 8, size=[tone.shape[1], tone.shape[0]],
                              ramp=RAMP, unit='position along ramp, 0 to 255; linear colours with the brightest channel at 1', gpuBytes=tone.nbytes)
    for k, v in out.items():
        save_manifest(k, v)
    return {k: (v.get('pages'), v['gpuBytes'], (OUT / v['file']).stat().st_size, v.get('max')) for k, v in out.items()}


if __name__ == '__main__':
    print(build())
