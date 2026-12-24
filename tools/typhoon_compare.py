"""Set the Typhoon against the aircraft now in the library, to show that no outline was carried over.

    python tools/typhoon_compare.py --out out/typhoon/origin.jpg

Draws both outlines from above and from the side and both sections at eight stations, on one scale, and prints
how far apart they are and how many vertices coincide. A copied outline would lie on top of the old one.
It also slides and turns the new outline to its best fit on the old one, so that a difference of placing is not
counted as a difference of shape. Three scripts open the present aircraft: this one, typhoon_sheet.py for its
picture of the two together, and test_typhoon_model.mjs, which lays the new parts over the old library as a page would.
The build imports none of them and none of them writes to assets/typhoon.
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.optimize import least_squares
from scipy.spatial import cKDTree

from typhoon_sheet import ROOT, Library, aircraft

STATIONS = (-7, -5.5, -4, -2.5, -1, 1, 3, 4.5)


def world(library):
    out = []
    for asset, m, _ in aircraft(library, stores=False, gear=0.):
        if asset.startswith(('jet_gear', 'jet_door', 'jet_pylons', 'jet_detail', 'jet_slat')) and not asset.startswith('jet_slat'):
            continue
        for p in library.parts[asset]:
            v = np.asarray(p['position'], float) @ m[:3, :3].T + m[:3, 3]
            out.append(v[np.asarray(p['index'], int).reshape(-1, 3)])
    return np.concatenate(out)


def section(tri, z):
    """Line pieces where the triangles cross a station."""
    d = tri[..., 2] - z
    out = []
    for t, s in zip(tri[(d.min(1) < 0) & (d.max(1) > 0)], d[(d.min(1) < 0) & (d.max(1) > 0)]):
        p = [t[i] + (t[(i + 1) % 3] - t[i]) * s[i] / (s[i] - s[(i + 1) % 3]) for i in range(3) if s[i] * s[(i + 1) % 3] < 0]
        if len(p) == 2:
            out.append((p[0][:2], p[1][:2]))
    return out


def silhouette(tri, a, b, lo, scale, size):
    im = Image.new('L', size)
    d = ImageDraw.Draw(im)
    for t in (tri[..., (a, b)] - lo) * scale:
        d.polygon([tuple(map(float, q)) for q in t], fill=255, outline=255)
    return np.asarray(im) > 0


def edge(mask):
    inner = mask[1:-1, 1:-1] & mask[:-2, 1:-1] & mask[2:, 1:-1] & mask[1:-1, :-2] & mask[1:-1, 2:]
    e = mask.copy()
    e[1:-1, 1:-1] &= ~inner
    return e


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--folder', default=str(ROOT / 'assets/typhoon'))
    ap.add_argument('--out', default=str(ROOT / 'out/typhoon/origin.jpg'))
    o = ap.parse_args()
    folder = Path(o.folder)
    new, old = world(Library(folder, 'typhoon', folder)), world(Library(ROOT / 'assets', 'library', ROOT / 'textures'))
    im = Image.new('RGB', (1900, 1500), (250, 250, 248))
    draw = ImageDraw.Draw(im)
    font = ImageFont.load_default(18)
    draw.text((20, 12), 'new outline in blue, present aircraft in red, one scale', font=font, fill=(30, 30, 30))
    scale = 52.
    for (a, b, lo, size, at, label) in ((2, 0, (-9, -6.2), (930, 645), (10, 50), 'from above'), (2, 1, (-9, -1.6), (930, 290), (960, 50), 'from the side')):
        masks = [silhouette(t, a, b, np.array(lo), scale, size) for t in (new, old)]
        if b == 1:
            masks = [m[::-1] for m in masks]
        area = [m.sum() / scale ** 2 for m in masks]
        apart = (masks[0] ^ masks[1]).sum() / scale ** 2
        # How far the new outline stands from the old one, everywhere along it.
        e = [np.argwhere(edge(m)) for m in masks]
        gap = cKDTree(e[1]).query(e[0])[0] / scale
        print(f'{label}: areas {area[0]:.2f} and {area[1]:.2f} m2, not shared {apart:.2f} m2; outline gap mean {gap.mean():.3f} m, 90th percentile {np.percentile(gap, 90):.3f} m, '
              f'within 2 cm along {100 * (gap < .02).mean():.0f}%')
        # The same gap once the new outline has been moved and turned to lie as close to the old as it can.
        tree, p = cKDTree(e[1] / scale), e[0] / scale
        mid = p.mean(0)
        def moved(q):
            c, s = np.cos(q[2]), np.sin(q[2])
            return (p - mid) @ np.array([[c, s], [-s, c]]) + mid + q[:2]
        fit = min((least_squares(lambda q: tree.query(moved(q))[0], [0, 0, t], diff_step=1e-3) for t in np.radians((-4, 0, 4))), key=lambda f: f.cost)
        best = tree.query(moved(fit.x))[0]
        print(f'    at its best fit, moved {np.hypot(*fit.x[:2]):.2f} m and turned {abs(np.degrees(fit.x[2])):.1f} degrees: mean {best.mean():.3f} m, 90th percentile {np.percentile(best, 90):.3f} m')
        for pts, colour in ((e[1], (205, 40, 40)), (e[0], (20, 70, 190))):
            for y, x in pts:
                im.putpixel((at[0] + int(x), at[1] + int(y)), colour)
        draw.text((at[0] + 10, at[1] + 8), label, font=font, fill=(30, 30, 30))
    for k, z in enumerate(STATIONS):
        cx, cy = 240 + k % 4 * 475, 960 + k // 4 * 330
        for tri, colour in ((old, (205, 40, 40)), (new, (20, 70, 190))):
            for p, q in section(tri, z):
                draw.line([cx + p[0] * 40 * 1.0, cy - p[1] * 75, cx + q[0] * 40, cy - q[1] * 75], fill=colour)
        draw.text((cx - 220, cy - 260), f'station {z:+.1f} m', font=font, fill=(30, 30, 30))
        w = [max((abs(v[0]) for s in section(t, z) for v in s if v[1] > .35), default=0) for t in (new, old)]
        print(f'station {z:+.1f}: half width above the wing {w[0]:.3f} new, {w[1]:.3f} present')
    a, b = (np.unique(np.round(t.reshape(-1, 3), 4), axis=0) for t in (new, old))
    for reach in (.0005, .002, .005):
        near = (cKDTree(b).query(a)[0] < reach).sum()
        moved = np.mean([(cKDTree(b).query(a + s)[0] < reach).sum() for s in ([.03, 0, .02], [0, .03, -.02], [-.02, .02, .03])])
        print(f'vertices of the new within {reach * 1000:.1f} mm of an old one: {near} of {len(a)}; after shifting the new by about 4 cm, {moved:.0f}')
    Path(o.out).parent.mkdir(parents=True, exist_ok=True)
    im.save(o.out, quality=90)


if __name__ == '__main__':
    main()
