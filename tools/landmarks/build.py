"""Bakes the landmarks of one side of the island into its own files.

    python tools/landmarks/build.py west|east [--quick] [--look DIR] [--only NAME]

Every module in tools/landmarks/sites/ that says SIDE = 'west' or 'east' is asked for its sites, so a new landmark is a new
file and no list has to be edited. Writes rebuild/picture/data/landmarks_<side>.json, landmarks_<side>.bin.gz (every level)
and landmarks_<side>_phone.bin.gz (middle and far). --quick bakes a coarse shade; --look draws each site from four sides
into DIR; --only leaves the files alone and handles the sites whose name holds NAME.
"""
import argparse
import gzip
import importlib
import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from landmarks.kit import SEA, bake  # noqa: E402

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / 'rebuild/picture/data'
SIDES, LEVELS, CELL = ('west', 'east'), 'nmf', 6
MOST = {'desktop': 900e3, 'phone': 260e3}   # packed bytes a side may take, the head shared between the two
LUX = 400.


def sites(side):
    found = []
    for path in sorted((HERE / 'sites').glob('[!_]*.py')):
        module = importlib.import_module(f'landmarks.sites.{path.stem}')
        assert module.SIDE in SIDES, f'{path.name} has no side'
        if module.SIDE == side:
            found += module.build()
    return found


def cut(b, levels):
    """The corners and index ranges for these levels, corners in the order the coarsest level first uses them."""
    lists = [b['T'][np.array([l in x for x in b['L']], bool)] for l in levels]
    seen = np.concatenate([t.ravel() for t in reversed(lists)])
    _, first = np.unique(seen, return_index=True)
    order = seen[np.sort(first)]
    assert len(order) < 65536, 'more corners than one site can hold'
    place = np.zeros(len(b['P']), int)
    place[order] = np.arange(len(order))
    return order, [place[t] for t in lists]


def roofs(b):
    """The highest thing over each six metre square, as src/rooftops.js would read it off the shape."""
    P, T = b['P'], b['T'][np.array(['n' in x for x in b['L']], bool)]
    lo, hi = P.min(0), P.max(0)
    columns, rows = (math.ceil((hi[k] - lo[k]) / CELL) + 3 for k in (0, 2))
    top = np.full((rows, columns), -np.inf)
    for q in P[T]:
        a, c = q.min(0) - lo, q.max(0) - lo
        r0, r1, c0, c1 = int(a[2] // CELL), int(c[2] // CELL) + 3, int(a[0] // CELL), int(c[0] // CELL) + 3
        top[r0:r1, c0:c1] = np.maximum(top[r0:r1, c0:c1], q[:, 1].max())
    return columns, [None if v == -np.inf else round((v + SEA) * 10) for v in top.ravel().tolist()]


def pack(side, made):
    head = dict(note='Written by tools/landmarks/build.py', lux=LUX, sites=[], clear=[], bare=[], lamps=[], removes=[])
    files = {'desktop': LEVELS, 'phone': LEVELS[1:]}
    planes = {k: [[] for _ in range(6)] for k in files}
    corners, indices = dict.fromkeys(files, 0), dict.fromkeys(files, 0)
    for site, b in made:
        lo, hi = b['P'].min(0), b['P'].max(0)
        size, r = np.maximum(hi - lo, .01), float(np.linalg.norm(hi - lo) / 2)
        reach = [site.reach[0] or 260 + 3 * r, site.reach[1] or 1400 + 9 * r, site.reach[2]]
        row = dict(name=site.name, at=[round(site.x + lo[0], 3), round(SEA + lo[1], 3), round(site.z + lo[2], 3)], size=[round(float(v), 3) for v in size], reach=[round(v) for v in reach], tiers={})
        for tier, levels in files.items():
            order, lists = cut(b, levels)
            P, N, U, K = b['P'][order], b['N'][order], b['U'][order], b['K'][order]
            u8 = lambda v: np.clip(np.round(v), 0, 255).astype('u1')
            for plane, a in zip(planes[tier], (
                    np.round((P - lo) / size * 65535).astype('<u2'), np.round(U * 64).astype('<i2'),
                    np.c_[u8(K[:, 0]), u8(b['sky'][order] * 255), u8(np.sqrt(np.minimum(b['lux'][order] / LUX, 1)) * 255), u8(K[:, 4] * 255)],
                    np.round(N * 127).astype('i1'), u8(np.sqrt(K[:, 1:4]) * 255), np.concatenate(lists).astype('<u2'))):
                plane.append(a)
            ranges, at = [], indices[tier]
            for t in lists:
                ranges.append([at, t.size])
                at += t.size
            row['tiers'][tier] = dict(first=corners[tier], corners=len(order), ranges=ranges)
            corners[tier] += len(order)
            indices[tier] = at
        columns, tops = roofs(b)
        row['roof'] = dict(columns=columns, tops=tops)
        if site.sources or site.estimates:
            row['sources'], row['estimates'] = site.sources, site.estimates
        head['sites'].append(row)
        for key, own in (('clear', site.cleared), ('bare', site.bare), ('lamps', site.lamps), ('removes', site.removes)):
            head[key] += own
    head['tiers'] = {k: dict(corners=corners[k], indices=indices[k]) for k in files}
    total = {}
    text = json.dumps(head, separators=(',', ':'), ensure_ascii=False).encode()
    (OUT / f'landmarks_{side}.json').write_bytes(text)
    for tier in files:
        # Positions, places on the surface, kinds, normals, tints, triangles; each plane whole, so that nothing needs padding but the last.
        blob = b''.join(np.concatenate(p).tobytes() if p else b'' for p in planes[tier][:5])
        blob += b'\0' * (len(blob) % 2) + (np.concatenate([q.ravel() for q in planes[tier][5]]).tobytes() if made else b'')
        data = gzip.compress(blob, 9, mtime=0)
        (OUT / f'landmarks_{side}{"" if tier == "desktop" else "_phone"}.bin.gz').write_bytes(data)
        total[tier] = len(data) + len(gzip.compress(text, 9))
        print(f'{side} {tier}: {corners[tier]} corners, {indices[tier] // 3} triangles in all levels, {total[tier] / 1000:.1f} KB of {MOST[tier] / 1000:.0f}')
        assert total[tier] <= MOST[tier], f'{side} is over its share on the {tier} level'


if __name__ == '__main__':
    ask = argparse.ArgumentParser()
    ask.add_argument('side', choices=SIDES)
    ask.add_argument('--quick', action='store_true')
    ask.add_argument('--look')
    ask.add_argument('--only')
    ask = ask.parse_args()
    made = []
    for site in sites(ask.side):
        if ask.only and ask.only.lower() not in site.name.lower():
            continue
        b = bake(site, 20 if ask.quick else 72)
        made.append((site, b))
        count = [int(sum(l in x for x in b['L'])) for l in LEVELS]
        print(f"{site.name}: triangles near {count[0]}, middle {count[1]}, far {count[2]}; corners {len(b['P'])}; from {b['P'][:, 1].min():.1f} to {b['P'][:, 1].max():.1f} m above the sea; {len(site.cleared)} houses left out")
        if ask.look:
            from landmarks.look import sheet
            sheet(site, b, Path(ask.look))
    if not ask.only:
        pack(ask.side, made)
