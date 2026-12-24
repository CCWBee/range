"""Hold assets/typhoon to what it promises. python tools/test_typhoon.py [--folder DIR] [--rebuild] [--prove]

--rebuild builds the aircraft again and compares every byte, textures included (some minutes).
--prove spoils a copy in memory once for each check and requires that check to notice.
"""
import argparse
import copy
import hashlib
import math
import sys
import tempfile
from collections import Counter, defaultdict
from pathlib import Path

import numba
import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

import typhoon_model as model
import typhoon_surface as surface
from typhoon_measure import CANOPY, crown
from typhoon_sheet import ROOT, Library, aircraft

# The size of the sheets before the markings had one of their own.
TEXTURE_BYTES = 1920500
PAGE_PARTS = ['jet_body', 'jet_canopy', 'jet_canard_l', 'jet_canard_r', 'jet_elevon_l', 'jet_elevon_r', 'jet_rudder', 'jet_airbrake', 'jet_nozzle_l', 'jet_nozzle_r',
              'jet_gear_nose', 'jet_gear_main_l', 'jet_gear_main_r', 'jet_door_nose', 'jet_door_main_l', 'jet_door_main_r', 'jet_detail', 'jet_pylons', 'bomb', 'asraam']
HINGED = [n for n in PAGE_PARTS if n not in ('jet_body', 'jet_canopy', 'jet_detail', 'jet_pylons', 'bomb', 'asraam')]
# Open or inward-facing on purpose: the jet pipe is a tube seen only from inside.
INWARD = ('jet_burner', 'mid_jet_burner')
# Real differences between the sides, as boxes the check leaves out: the seeker to port, the refuelling
# probe to starboard, the pilot's hands, hose and the canopy jack inside the cockpit, and the ends of the wingtip pods.
ONE_SIDED = [((-.7, 1.25, -6.5), (.7, 1.65, -4.6)), ((-.45, .9, -5.4), (.45, 2.1, -2.2)),
             ((-5.6, -.4, 4.1), (-5.0, .1, 5.0)), ((5.0, -.4, 4.1), (5.6, .1, 5.0))]


def triangles(library, asset, m=np.eye(4)):
    out = [np.zeros((0, 3, 3))]
    for p in library.parts[asset]:
        v = np.asarray(p['position'], float) @ m[:3, :3].T + m[:3, 3]
        out.append(v[np.asarray(p['index'], int).reshape(-1, 3)])
    return np.concatenate(out)


def scene(library, prefix='', **pose):
    return {(a, k): triangles(library, a, m) for k, (a, m, _) in enumerate(aircraft(library, prefix, **pose)) if a in library.parts}


def ids(t):
    """Corner numbers, with corners in one place sharing a number. Parts of one asset are packed on grids of their
    own, so the same corner can differ by a tenth of a millimetre between two of them."""
    p, v = np.unique(np.round(t.reshape(-1, 3), 5), axis=0, return_inverse=True)
    near = cKDTree(p).query_pairs(1.5e-4, output_type='ndarray')
    _, label = connected_components(coo_matrix((np.ones(len(near)), (near[:, 0], near[:, 1])), shape=(len(p), len(p))), directed=False)
    return label[v.reshape(-1)].reshape(-1, 3)


def closed_edges(library):
    worst = 0
    for asset in library.parts:
        if asset in INWARD or not library.parts[asset]:
            continue
        count = Counter()
        v = ids(triangles(library, asset))
        for a, b, c in v:
            for e in ((a, b), (b, c), (c, a)):
                if e[0] != e[1]:
                    count[e] += 1
        loose = [e for e, n in count.items() if count.get((e[1], e[0]), 0) != n]
        assert not loose, f'{asset}: {len(loose)} edges with a face on one side only'
        worst += len(count)
    return {'edges': worst // 2}


def outward(library):
    shells = 0
    for asset in library.parts:
        if asset in INWARD or not library.parts[asset]:
            continue
        t = triangles(library, asset)
        v = ids(t)
        n = v.max() + 1
        _, label = connected_components(coo_matrix((np.ones(2 * len(v)), (np.r_[v[:, 0], v[:, 1]], np.r_[v[:, 1], v[:, 2]])), shape=(n, n)), directed=False)
        label = label[v[:, 0]]
        for k in np.unique(label):
            q = t[label == k]
            q = q - q.reshape(-1, 3).mean(0)
            volume = np.einsum('ij,ij->i', q[:, 0], np.cross(q[:, 1], q[:, 2])).sum() / 6
            assert volume > -1e-7, f'{asset}: a piece at {t[label == k].reshape(-1, 3).mean(0).round(2)} is inside out'
            shells += 1
    return {'shells': shells}


def sides_match(library):
    # The nose leg stands on the centre line; its round struts are the same tube on both sides, but the corners
    # of a many-sided tube need not mirror.
    worst = 0
    for prefix in ('', 'mid_'):
        whole = np.concatenate([t for (a, _), t in scene(library, prefix).items() if not a.endswith(('door_nose', 'gear_nose', 'canopy'))]).reshape(-1, 3)
        keep = np.ones(len(whole), bool)
        for lo, hi in ONE_SIDED:
            keep &= ~((whole > lo) & (whole < hi)).all(1)
        whole = np.unique(whole[keep].round(4), axis=0)
        gap = cKDTree(whole).query(whole * [-1, 1, 1])[0]
        inner = np.zeros(len(whole), bool)
        for lo, hi in ONE_SIDED:
            inner |= ((whole * [-1, 1, 1] > np.array(lo) - .03) & (whole * [-1, 1, 1] < np.array(hi) + .03)).all(1)
        worst = max(worst, gap[~inner].max())
        assert worst < .002, f'{prefix or "hero"}: a point {whole[~inner][gap[~inner].argmax()].round(3)} has no partner within {worst:.4f} m'
    return {'worst gap, m': round(float(worst), 5)}


def size(library):
    out = {}
    for prefix in ('', 'mid_', 'far_'):
        body = np.concatenate([t for (a, _), t in scene(library, prefix, stores=False).items() if 'gear' not in a and 'door' not in a]).reshape(-1, 3)
        lo, hi = body.min(0), body.max(0)
        # The receiver aerial stands behind the fin tip on some fits; the published length is nose to fin.
        got = (hi[2] - lo[2], hi[0] - lo[0], hi[1] - model.CONTACT_MAIN[1])
        for name, a, b in zip(('length', 'span', 'height'), got, (model.LENGTH, model.SPAN, model.HEIGHT)):
            assert abs(a - b) < b * .01, f'{prefix or "hero"} {name} {a:.3f} m, published {b}'
        out[prefix or 'hero'] = [round(float(v), 3) for v in got]
    return out


def tyres(library):
    """The main tyres stand on the flight model's contacts. The nose tyre matches its contact in height and across;
    fore and aft it is held to the place measured for the real wheel, and the gap to the contact is printed."""
    out = {'nose wheel aft of its contact, m': round(model.NOSE_WHEEL_Z - model.CONTACT_NOSE_Z, 3)}
    for prefix in ('', 'mid_'):
        for name, want in (('jet_gear_nose', (0, model.CONTACT_NOSE_Y, model.NOSE_WHEEL_Z)), ('jet_gear_main_r', model.CONTACT_MAIN), ('jet_gear_main_l', (-model.CONTACT_MAIN[0], *model.CONTACT_MAIN[1:]))):
            pivot = library.manifest['pivots'][prefix + name]
            rubber = np.concatenate([p['position'] for p in library.parts[prefix + name] if p['material'] == 'rubber']) + pivot['point']
            foot = np.array([(rubber[:, 0].min() + rubber[:, 0].max()) / 2, rubber[:, 1].min(), (rubber[:, 2].min() + rubber[:, 2].max()) / 2])
            assert np.abs(foot - want).max() < .012, f'{prefix}{name}: tyre foot at {foot.round(3)}, contact at {want}'
            out[prefix + name] = [round(float(v), 3) for v in foot]
    return out


@numba.njit(cache=True, parallel=True)
def _open(points, d, tri):
    """For each point, whether a ray along d leaves without meeting a triangle."""
    out = np.zeros(len(points), np.bool_)
    for k in numba.prange(len(points)):
        hit = False
        o = points[k]
        for i in range(len(tri)):
            a = tri[i, 0]
            e1, e2 = tri[i, 1] - a, tri[i, 2] - a
            p = np.array([d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]])
            det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2]
            if abs(det) < 1e-12:
                continue
            s = o - a
            u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det
            if u < 0 or u > 1:
                continue
            q = np.array([s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]])
            v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det
            if v < 0 or u + v > 1:
                continue
            if (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det > 1e-4:
                hit = True
                break
        out[k] = not hit
    return out


def below_skin(p):
    """How far each point lies below the underside of the clean aircraft, beside the main wells: the wing's lower
    surface, and the body's side in from its root. Negative is inside."""
    out = np.empty(len(p))
    sides = np.linspace(0, 4.6, 185)
    curves = {}
    for i, (x, y, z) in enumerate(p):
        x = abs(x)
        if x >= model.root_x(z - model.AFT):
            out[i] = model.wing_surface(x, z - model.AFT)[1] - y
        else:
            k = round(z, 2)
            if k not in curves:
                c = model.lower_curve(k, sides)
                curves[k] = c[np.argsort(c[:, 0])]
            out[i] = np.interp(x, *curves[k].T) - y
    return out


def above_skin(p):
    """How far each point stands above the upper surface of the wing and the body's shoulder. Negative is inside."""
    out = np.empty(len(p))
    curves = {}
    for i, (x, y, z) in enumerate(p):
        x = abs(x)
        if x >= model.root_x(z - model.AFT):
            out[i] = y - model.wing_surface(x, z - model.AFT)[0]
        else:
            k = round(z, 2)
            if k not in curves:
                c = model.upper_curve(k, np.linspace(1, 7, 121))
                curves[k] = c[np.argsort(c[:, 0])]
            out[i] = y - np.interp(x, *curves[k].T)
    return out


def well_roof(t):
    """Which triangles of the body are the roof of a main wheel well: they face down, above the opening."""
    n, c = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), t.mean(1)
    x = np.abs(c[:, 0])
    return (n[:, 1] < -.5 * np.linalg.norm(n, axis=1)) & (x > .9) & (x < 2.1) & (c[:, 2] > .7) & (c[:, 2] < 2.3) & (c[:, 1] > 0)


def gear_hidden(library):
    """With the gear up, nothing on a leg can be seen except the panel each main leg carries, and that panel lies
    in the skin. The only points left out are those within 8 mm of the skin, on the panel's outer face."""
    parts = scene(library, gear=0., stores=False)
    skin = np.concatenate([t for (a, _), t in parts.items() if a.startswith(('jet_body', 'jet_door', 'jet_slat', 'jet_gear_main'))])
    seen, proud = 0, -9.
    # The roofs of the main wells stay under the top of the wing.
    for prefix in ('', 'mid_'):
        t = triangles(library, prefix + 'jet_body')
        roof = t[well_roof(t)]
        over = above_skin(dense(roof))
        assert len(roof) and over.max() < -.012, f'{prefix}jet_body: the roof of a main well comes within {-over.max() * 1000:.0f} mm of the top of the wing'
    for (a, _), t in parts.items():
        if not a.startswith('jet_gear'):
            continue
        p = np.unique(t.reshape(-1, 3).round(3), axis=0)
        if a.startswith('jet_gear_main'):
            depth = below_skin(p)
            k = depth.argmax()
            proud = max(proud, depth[k])
            assert depth[k] < .005, f'{a}: {(depth > .005).sum()} points stand below the skin with the gear up, {depth[k] * 1000:.0f} mm at {p[k]}'
            p = p[depth < -.008]
            # Along the length of every tube, not only at its ends.
            whole = dense(t)
            over = above_skin(whole)
            # Nearer than 2 cm it also leaves a dark patch in the shading baked into the wing's paint.
            assert over.max() < -.02, f'{a}: {-over.max() * 1000:.0f} mm below the top of the wing at {whole[over.argmax()].round(3)} with the gear up, where 20 is wanted'
        p = p[::3]
        for x in (-1, 0, 1):
            for y in (-1, 0, 1):
                for z in (-1, 0, 1):
                    if (x, y, z) != (0, 0, 0):
                        d = np.array([x, y, z], float) + [.013, .017, .011]
                        bad = _open(p, d / np.linalg.norm(d), skin)
                        assert not bad.any(), f'{a}: {bad.sum()} points show with the gear up, first at {p[bad][0]} towards {(x, y, z)}'
        seen += len(p)
    return {'points': seen, 'directions': 26, 'furthest below the skin, mm': round(float(proud) * 1000, 1)}


@numba.njit(cache=True, parallel=True)
def _cuts(edges, tri):
    """For each edge, whether it passes through a triangle."""
    out = np.zeros(len(edges), np.bool_)
    for k in numba.prange(len(edges)):
        o, d = edges[k, 0], edges[k, 1] - edges[k, 0]
        for i in range(len(tri)):
            a = tri[i, 0]
            e1, e2 = tri[i, 1] - a, tri[i, 2] - a
            p = np.array([d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]])
            det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2]
            if abs(det) < 1e-14:
                continue
            s = o - a
            u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det
            if u < 0 or u > 1:
                continue
            q = np.array([s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]])
            v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det
            if v < 0 or u + v > 1:
                continue
            t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det
            if 0 <= t <= 1:
                out[k] = True
                break
    return out


def meet(a, b):
    """How many edges of either set of triangles pass through the other."""
    lo, hi = np.maximum(a.min((0, 1)), b.min((0, 1))) - 1e-3, np.minimum(a.max((0, 1)), b.max((0, 1))) + 1e-3
    near = lambda t: t[((t.max(1) > lo) & (t.min(1) < hi)).all(1)]
    a, b = near(a), near(b)
    if not len(a) or not len(b):
        return 0
    edges = lambda t: np.concatenate([t[:, (i, (i + 1) % 3)] for i in range(3)])
    return int(_cuts(edges(a), b).sum() + _cuts(edges(b), a).sum())


def wheel_clashes(library, prefix='', steps=40):
    """Where each tyre passes through the body, a door or the other tyre as the gear travels: [(travel, tyre, part)]."""
    out = []
    for g in np.linspace(0, 1, steps + 1):
        tyre, solid = {}, {}
        for asset, m, _ in aircraft(library, prefix, gear=g, stores=False):
            bare = asset[len(prefix):]
            if bare.startswith('jet_gear'):
                tyre[bare] = np.concatenate([(np.asarray(p['position'], float) @ m[:3, :3].T + m[:3, 3])[np.asarray(p['index'], int).reshape(-1, 3)]
                                             for p in library.parts[asset] if p['material'] == 'rubber'])
            elif bare.startswith(('jet_body', 'jet_door')):
                solid[bare] = triangles(library, asset, m)
        for a, t in tyre.items():
            out += [(round(float(g), 3), a, b) for b, q in solid.items() if meet(t, q)]
        if meet(tyre['jet_gear_main_l'], tyre['jet_gear_main_r']):
            out.append((round(float(g), 3), 'jet_gear_main_l', 'jet_gear_main_r'))
    return out


def wheels_pass(library):
    """On the timing the manifest gives, no tyre passes through a door, the skin, a well's walls or the other tyre,
    and an open door stays off the ground with the struts pressed right down."""
    for prefix in ('', 'mid_'):
        bad = wheel_clashes(library, prefix)
        assert not bad, f'{prefix or "hero"}: {len(bad)} clashes, the first {bad[:3]}'
    down = min(t[..., 1].min() for (a, _), t in scene(library, gear=1., stores=False).items() if a.startswith('jet_door'))
    ground = float(down) - (model.CONTACT_MAIN[1] + .28)
    assert ground > .02, f'an open door is {ground:.3f} m from the ground with the struts pressed down'
    return {'steps': 41, 'door to ground, struts pressed, m': round(ground, 3)}


def dense(t, step=.02):
    out = [t.reshape(-1, 3)]
    for u, v in ((1 / 3, 1 / 3), (.5, 0), (0, .5), (.5, .5), (.2, .2), (.6, .2), (.2, .6)):
        out.append(t[:, 0] * (1 - u - v) + t[:, 1] * u + t[:, 2] * v)
    return np.concatenate(out)


def stores_clear(library):
    """The stores keep off the gear at every point of its travel, off the slats and flaperons at every setting, and off
    the ground."""
    least, low, moving = 9, 9, 9
    for prefix in ('', 'mid_'):
        for slats, flap in ((0., 0.), (.5, .25), (1., .45), (0., -.45), (1., -.45)):
            parts = scene(library, prefix, slats=slats, flap=flap)
            store = np.concatenate([dense(t) for (a, _), t in parts.items() if a in (prefix + 'bomb', prefix + 'asraam')])
            wing = np.concatenate([dense(t) for (a, _), t in parts.items() if a.startswith((prefix + 'jet_slat', prefix + 'jet_elevon'))])
            moving = min(moving, cKDTree(wing).query(store)[0].min())
    assert moving > .12, f'a store comes within {moving:.3f} m of a slat or a flaperon'
    for g in np.linspace(0, 1, 41):
        parts = scene(library, gear=g)
        bombs = np.concatenate([dense(t) for (a, _), t in parts.items() if a in ('bomb', 'asraam')])
        gear = np.concatenate([dense(t) for (a, _), t in parts.items() if a.startswith(('jet_gear', 'jet_door'))])
        least = min(least, cKDTree(gear).query(bombs)[0].min())
        low = min(low, bombs[:, 1].min())
    assert least > .03, f'a store comes within {least:.3f} m of the gear'
    # With the struts pressed right down the ground rises to 0.35 m nearer.
    ground = low - (model.CONTACT_MAIN[1] + .28)
    assert ground > .10, f'a store is {ground:.3f} m from the ground with the struts pressed down'
    return {'store to gear, m': round(float(least), 3), 'store to slat or flaperon, m': round(float(moving), 3), 'store to ground, struts pressed, m': round(float(ground), 3)}


def names_present(library):
    for prefix in ('', 'mid_'):
        for n in PAGE_PARTS:
            assert prefix + n in library.parts, f'{prefix + n} is missing'
            assert library.parts[prefix + n] or n == 'jet_detail', f'{prefix + n} is empty'
        for n in HINGED:
            p = library.manifest['pivots'].get(prefix + n)
            assert p, f'{prefix + n} has no pivot'
            assert abs(np.linalg.norm(p['axis']) - 1) < 1e-6, f'{prefix + n} axis is not a unit vector'
    for n in ('jet_nozzle_l', 'jet_nozzle_r'):
        q = library.shut(n, 0)
        assert q is not None, f'{n} has no shut position'
        back = lambda v: np.hypot(v[:, 0], v[:, 1])[v[:, 2] > v[:, 2].max() - .02].mean()
        assert back(q) < back(library.parts[n][0]['position']) * .85, f'{n} does not close'
    at = library.manifest['attachments']
    # Every lamp, and the gun port, stands on the skin.
    whole = np.concatenate([dense(t) for (a, _), t in scene(library, gear=1., stores=False).items()])
    for name in ('wingtip_lights', 'tail_light', 'fin_strobe', 'beacons', 'landing_light', 'gun_port', 'nose_tip'):
        spots = np.atleast_2d(at[name])
        gap = cKDTree(whole).query(spots)[0].max()
        assert gap < .09, f'{name} stands {gap:.2f} m off the model'
    return {'parts': len(PAGE_PARTS), 'pivots': len(HINGED)}


def budget(library):
    count = lambda rows: sum(len(p['index']) // 3 for n in rows for p in library.parts[n])
    level = library.manifest['levels']
    # As drawn: four bombs and two missiles.
    out = {k: count(level[k]) + 3 * count([p + 'bomb']) + count([p + 'asraam']) for k, p in (('hero', ''), ('middle', 'mid_'), ('far', 'far_'))}
    out['far airframe'] = count(['jet_far'])
    assert out['hero'] <= 62000 and out['middle'] <= 19600 and out['far'] <= 2400, out
    out['draw calls, hero'] = sum(len(library.parts[n]) for n in level['hero']) + 3 * len(library.parts['bomb']) + len(library.parts['asraam'])
    assert out['draw calls, hero'] <= 44, out
    return out


def first_hit(origins, d, tri):
    """Distance along d from each origin to the first triangle, and the triangle; nothing hit is infinitely far."""
    far, which = np.full(len(origins), np.inf), np.full(len(origins), -1)
    e1, e2 = tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]
    p = np.cross(d, e2)
    det = (e1 * p).sum(1)
    ok = np.abs(det) > 1e-13
    tri, e1, e2, p, det, real = tri[ok], e1[ok], e2[ok], p[ok], det[ok], np.flatnonzero(ok)
    for k, o in enumerate(origins):
        s = o - tri[:, 0]
        u = (s * p).sum(1) / det
        q = np.cross(s, e1)
        v = (q @ d) / det
        t = (e2 * q).sum(1) / det
        t = np.where((u >= -1e-9) & (v >= -1e-9) & (u + v <= 1 + 1e-9) & (t > 1e-6), t, np.inf)
        if len(t) and t.min() < np.inf:
            far[k], which[k] = t.min(), real[t.argmin()]
    return far, which


def glow_at(library, p):
    """What the corners of a lit part give off with the reheat full on: its light map where it has one, or else its
    colour map scaled as a stand-in, which is all a part without one can do."""
    d = library.manifest['materials'][p['material']]
    name = d.get('emissiveMap')
    im = np.asarray(library.picture(name or d['map']), float) / 255
    h, w = im.shape[:2]
    uv = np.asarray(p['uv'], float)
    i, j = np.clip(((1 - uv[:, 1]) * h).astype(int), 0, h - 1), np.clip((uv[:, 0] * w).astype(int), 0, w - 1)
    light = im[i, j] ** 2.2 * d.get('emissiveIntensity', 1) if name else np.minimum(im[i, j] ** 2.2 * 6 + .02, 1.1)
    return (light * np.array(d['emissive'])) @ [.2126, .7152, .0722]


def nozzle_light(library):
    """Lit, the pipe is brightest at its far end, falls off along the liner and leaves the petals' lip dark, and the
    flame holder stands out against the flame."""
    out, faults = {}, []
    for prefix in ('', 'mid_'):
        z, light = [], []
        for asset in (prefix + 'jet_burner', prefix + 'jet_nozzle_r'):
            at = library.manifest['pivots'].get(asset, {}).get('point', [0, 0, 0])
            for p in library.parts[asset]:
                if p['material'] == 'typhoon_burner':
                    z.append(np.asarray(p['position'], float) + at)
                    light.append(glow_at(library, p))
        p, light = np.concatenate(z), np.concatenate(light)
        pipe, petals = (part[:, 2] for part in (z[0], z[-1]))
        r = np.hypot(np.abs(p[:, 0]) - .50, p[:, 1] + .06)
        core = light.max()
        share = lambda at: float(light[at].mean() / core) if at.any() else float('nan')
        lip, throat = share(p[:, 2] > p[:, 2].max() - .01), share((np.abs(p[:, 2] - 5.72) < .03) & (r > .3))
        holder = share((r < .36) & (r > .09) & (p[:, 2] > 4.7) & (p[:, 2] < 4.95))
        # Written so that a part that is not there counts as a fault.
        for good, what in ((pipe.max() < petals.min() + .04, f'the pipe runs {pipe.max() - petals.min():.2f} m into the petals, and its light shows between the flaps'),
                           (lip < .03, f'the lip gives off {lip:.2f} of the core'),
                           (lip < .5 * throat and throat < .9, f'no fall from core to throat to lip: 1, {throat:.2f}, {lip:.2f}'),
                           (holder < .3, f'the flame holder gives off {holder:.2f} of the core')):
            if not good:
                faults.append(f'{prefix or "hero "}nozzle: {what}')
        out[prefix or 'hero'] = {'throat': round(throat, 3), 'lip': round(lip, 4), 'flame holder': round(holder, 3)}
    assert not faults, '; '.join(faults)
    return out


def shrouds_closed(library):
    """No flat end shows between the belly and the engine shrouds."""
    out = {}
    for prefix, name in (('', 'jet_body'), ('mid_', 'mid_jet_body'), ('far_', 'jet_far')):
        t = triangles(library, name)
        n, c = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]) / 2, t.mean(1)
        area = np.linalg.norm(n, axis=1)
        flat = (n[:, 2] > .9 * area) & (c[:, 2] > 4.55) & (c[:, 2] < 5.4)
        # Of those, what a person behind and below the aircraft sees.
        g = np.array([(x, y, 7.) for x in np.linspace(.05, 1.15, 45) for y in np.linspace(-.66, .1, 32)])
        far, k = first_hit(g, np.array([0, 0, -1.]), t)
        r = np.hypot(g[:, 0] - .5, g[:, 1] + .06)
        seen = (k >= 0) & flat[k] & (r > .545)
        out[prefix or 'hero'] = round(float(seen.sum() * (1.1 / 44) * (.76 / 31)), 4)
        assert out[prefix or 'hero'] < .012, f'{name}: {out[prefix or "hero"]} square metres of flat end show round the shrouds'
    return out


def pylons_shallow(library):
    """A pylon holds its store close under the wing, and touches it."""
    out = {}
    at = library.manifest['attachments']
    pylons = triangles(library, 'jet_pylons')
    for name, asset, most in (('bombs', 'bomb', .34), ('missiles', 'asraam', .30)):
        store = triangles(library, asset)
        for x, y, z in at[name]:
            t = store + [x, y, z]
            mid = t[np.abs(t[..., 2] - z).min(1) < .35]
            gap = model.wing_surface(abs(x), z - model.AFT)[1] - (y + np.median([first_hit(np.array([[0, 1., dz]]), np.array([0, -1., 0]), store)[0][0] * -1 + 1 for dz in (-.1, 0, .1)]))
            assert gap < most, f'a pylon of {gap:.2f} m over the {asset} at {x}, where {most} is the most'
            near = cKDTree(dense(t)).query(dense(pylons[np.abs(pylons[..., 0].mean(1) - x) < .15]))[0].min()
            assert near < .03, f'the pylon stops {near:.3f} m short of the {asset} at {x}'
            out[f'{asset} at {x}'] = round(float(gap), 3)
    return out


def plane(p):
    """The middle and facing of the flat sheet that lies nearest a set of points, and how far they depart from it."""
    c = p.mean(0)
    n = np.linalg.svd(p - c, full_matrices=False)[2][-1]
    return c, n, float(np.ptp((p - c) @ n))


def gear_panels(library):
    """The pieces of skin that open for a main wheel, each as (outer face, everything it is part of), where they stand
    with the gear up. A piece's outer face is what lies in the skin of the clean aircraft."""
    out = {}
    for asset, m, _ in aircraft(library, '', gear=0., stores=False):
        if asset.startswith(('jet_door_', 'jet_gear_main')) and asset.endswith('_r'):
            t = triangles(library, asset, m)
            n, size = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), 0
            size = np.linalg.norm(n, axis=1)
            face = (np.abs(below_skin(t.reshape(-1, 3))).reshape(-1, 3).max(1) < .004) & (n[:, 1] < -.15 * size) & (size > 1e-8)
            out[asset] = t[face], t
    return out


def doors_built(library):
    """Every panel that opens for a main wheel is nearly flat, deep, and ribbed inside, and there is structure in the
    well above them."""
    out, faults = {}, []
    for name, (face, t) in gear_panels(library).items():
        points = dense(face)
        c, n, bow = plane(points)
        n = n * np.sign(n[1])
        # Look through it square to its plane, from outside, away from its edges and from the leg it may hang on.
        size, corner = np.linalg.norm(np.cross(face[:, 1] - face[:, 0], face[:, 2] - face[:, 0]), axis=1), face.reshape(-1, 3)
        rng = np.random.RandomState(1)
        k = rng.choice(len(face), 700, p=size / size.sum())
        u = np.sort(rng.uniform(size=(700, 2)), axis=1)
        p = face[k, 0] * u[:, :1] + face[k, 1] * (u[:, 1:] - u[:, :1]) + face[k, 2] * (1 - u[:, 1:])
        z0, z1 = corner[:, 2].min(), corner[:, 2].max()
        p = p[(p[:, 2] > z0 + .01) & (p[:, 2] < z1 - .01) & ((np.abs(p[:, 2] - 1.2) > .12) if 'gear' in name else True)]
        deep = np.array([max([d for d in _through(q - n * .02, n, t) if d < .13], default=.02) for q in p]) - .02
        thick, share = float(np.percentile(deep, 97)), float((deep > .040).mean())
        out[name] = {'bow, mm': round(bow * 1000), 'thickest, mm': round(thick * 1000), 'share ribbed': round(share, 2)}
        if bow > .13:
            faults.append(f'{name} bows by {bow * 1000:.0f} mm')
        if thick < .045 or not .12 < share < .8:
            faults.append(f'{name} has no ribs: {thick * 1000:.0f} mm at its thickest, {share:.0%} of it deep')
    assert not faults, '; '.join(faults)
    body = triangles(library, 'jet_body')
    x, z = np.linspace(.35, 1.0, 14), np.linspace(.76, 1.64, 111)
    roof = np.array([first_hit(np.array([[a, -1., b] for b in z]), np.array([0, 1., 0]), body)[0] for a in x])
    steps = np.abs(np.diff(roof, axis=1))
    frames = ((steps > .02) & (steps < .2)).sum(1)
    assert np.median(frames) >= 6, f'the roof of the main well is bare: {np.median(frames):.0f} steps along it'
    out['steps in the roof'] = int(np.median(frames))
    return out


def fairings_blend(library):
    """Where a fairing meets the skin it stands on, the surface turns through a curve and not a corner."""
    out = {}
    body = triangles(library, 'jet_body')
    for name, h, z, a0, a1 in (('intake at the fin', (0, 1.02), 3.0, 40, 130), ('intake fairing', (0, .97), 3.85, 40, 130), ('wing root', (.93, .32), -2.45, -60, 60), ('root fairing', (1.04, -.285), 4.45, 12, 168)):
        a = np.radians(np.arange(a0, a1, .5))
        near = body[(body[..., 2].min(1) < z) & (body[..., 2].max(1) > z)]
        p = []
        for v in a:
            d = np.array([math.sin(v), math.cos(v), 0])
            r = [q for q in _through(np.array([*h, z]), d, near) if q < .42]
            if r:
                p.append((np.array([*h, z]) + d * max(r))[:2])
        p = np.array(p)
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        # The heading 12 mm before and after each point.
        at = lambda s: np.column_stack([np.interp(s, run, p[:, c]) for c in (0, 1)])
        s = np.arange(.05, run[-1] - .05, .004)
        before, after = at(s - .004) - at(s - .016), at(s + .016) - at(s + .004)
        # Walking clockwise round a solid, a left turn is a hollow corner.
        turn = np.degrees(np.arctan2(before[:, 0] * after[:, 1] - before[:, 1] * after[:, 0], (before * after).sum(1)))
        out[name] = round(float(turn.max()), 1)
    assert max(out.values()) < 45, f'a corner between fairing and skin, in degrees: {out}'
    return out


def canopy_profile(library):
    """The crown's height over the line from front to rear of the glass, and how far back it is, within one pixel of
    what the four photographs from the side give. Glass and photographs go through the same measure."""
    p = triangles(library, 'jet_canopy').reshape(-1, 3)
    p = p[(np.abs(p[:, 0]) < .004) & (p[:, 2] < 0)]
    z = np.unique(p[:, 2].round(3))
    top = np.column_stack([z, [p[np.abs(p[:, 2] - v) < 6e-4, 1].max() for v in z]])
    place, high = crown(top[0], top[-1], top[1:-1])
    seen = np.array([crown(*row) for row in CANOPY.values()])
    pixel = max(1 / np.hypot(*np.subtract(rear, front)) for front, rear, _ in CANOPY.values())
    lo, hi = seen.min(0) - pixel, seen.max(0) + pixel
    out = {'height over chord': round(float(high), 3), 'crown along chord': round(float(place), 3),
           'photographs, height': seen[:, 1].round(3).tolist(), 'photographs, along': seen[:, 0].round(3).tolist()}
    assert lo[1] <= high <= hi[1] and lo[0] <= place <= hi[0], out
    return out


def gaps_narrow(library):
    """The gap ahead of each hinged surface, between its nose and what it hangs on."""
    parts = {a: t for (a, _), t in scene(library, stores=False).items()}
    body = parts['jet_body']
    out = {}
    for name, front in (('jet_elevon_r', True), ('jet_rudder', True), ('jet_slat_r', False)):
        t = parts[name]
        gaps = []
        if name == 'jet_rudder':
            rows = [(None, y) for y in np.linspace(1.2, 2.7, 9)]
        else:
            rows = [(x, None) for x in (np.linspace(1.7, 4.8, 9) if front else np.linspace(2.4, 4.8, 9))]
        for x, y in rows:
            # Follow the surface's own middle height, then look across the gap.
            if y is None:
                c = t[(np.abs(t[..., 0] - x).min(1) < .35)]
                edge = c[..., 2].min() if front else None
                best = []
                for h in np.linspace(c[..., 1].min(), c[..., 1].max(), 60):
                    o = np.array([[x, h, c[..., 2].mean()]])
                    q, _ = first_hit(o, np.array([0, 0, -1. if front else 1.]), np.concatenate([body]))
                    own = [f for f in _through(o[0], np.array([0, 0, -1. if front else 1.]), t)]
                    if own and np.isfinite(q[0]):
                        best.append(q[0] - max(own))
                if best:
                    gaps.append(min(v for v in best if v > 0) if any(v > 0 for v in best) else 0)
            else:
                o = np.array([.0004, y, 5.9 + (y - .74) * .60 + .12])
                q, _ = first_hit(o[None], np.array([0, 0, -1.]), body)
                own = _through(o, np.array([0, 0, -1.]), t)
                gaps.append(q[0] - max(own))
        out[name] = round(float(np.median(gaps)) * 1000, 1)
        assert out[name] < 8, f'{name}: a gap of {out[name]} mm'
    return out


def _through(o, d, tri):
    """Every distance at which a ray passes through the triangles."""
    e1, e2 = tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]
    p = np.cross(d, e2)
    det = (e1 * p).sum(1)
    det = np.where(np.abs(det) < 1e-13, np.nan, det)
    s = o - tri[:, 0]
    u, q = (s * p).sum(1) / det, np.cross(s, e1)
    v, t = (q @ d) / det, (e2 * q).sum(1) / det
    return t[(u >= 0) & (v >= 0) & (u + v <= 1) & (t > 0)].tolist()


def pods_differ(library):
    """The starboard wingtip pod ends flat and the port one in a point, as on the aircraft."""
    out = {}
    for prefix, name in (('', 'jet_body'), ('mid_', 'mid_jet_body'), ('far_', 'jet_far')):
        t = triangles(library, name)
        wide = {}
        for side, s in (('starboard', 1), ('port', -1)):
            c = np.array([s * model.POD_X, -.15])
            q = t[(np.abs(t[..., 0] - c[0]).max(1) < .2) & (t[..., 2].max(1) > 4.64)]
            far, _ = first_hit(np.array([[c[0], .6, 4.64]]), np.array([0, -1., 0]), q)
            wide[side] = .75 - far[0] if np.isfinite(far[0]) else 0.
        out[prefix or 'hero'] = {k: round(float(v), 3) for k, v in wide.items()}
        assert wide['starboard'] > .15 and wide['port'] < .14, f'{name}: pod radius near the end {out[prefix or "hero"]}'
    return out


def textures(library):
    """The sheets keep to their share of the download, and the national markings can be left off without a trace."""
    folder = library.textures
    sizes = {f.name: f.stat().st_size for f in sorted(Path(folder).glob('*.webp'))}
    total = sum(sizes.values())
    assert total <= TEXTURE_BYTES * 1.3, f'{total:,} bytes of textures, {TEXTURE_BYTES * 1.3:,.0f} allowed'
    marks = folder / 'typhoon_markings.webp'
    assert marks.exists(), 'no separate sheet of national markings'
    a = np.asarray(Image.open(marks).convert('RGBA'), float) / 255
    plain = np.asarray(library.picture('typhoon_colour') if not library.markings else _plain(library), float) / 255
    ink = a[..., 3] > .5
    # Red and blue live on the overlay and nowhere under it.
    red = lambda im: (im[..., 0] > im[..., 1] * 1.25) & (im[..., 0] > .5)
    assert .002 < ink.mean() < .05, f'{ink.mean():.3%} of the sheet is marked'
    assert red(a[..., :3])[ink].mean() > .1 and red(plain)[ink].mean() < .001, 'the markings show on the plain sheet'
    return {'bytes': total, 'markings, bytes': sizes['typhoon_markings.webp'] + sizes['typhoon_markings_half.webp']}


def rims(library):
    """Small in the picture, the markings are read from a mipmap, where colour and cover are averaged apart. Mixed over
    the paint they must come out as light as the markings drawn full size and then made small."""
    worst = {}
    for name in ('typhoon_markings', 'typhoon_markings_half'):
        assert (library.textures / f'{name}.webp').exists(), 'no separate sheet of national markings'
        a = np.asarray(Image.open(library.textures / f'{name}.webp').convert('RGBA'), float) / 255
        base = np.asarray(Image.open(library.textures / f'{name.replace("markings", "colour")}.webp').convert('RGB'), float) / 255
        n = a.shape[0]
        ink, cover = a[..., :3], a[..., 3:]
        for size in (4, 8, 16):
            small = lambda v: v.reshape(n // size, size, n // size, size, -1).mean((1, 3))
            share = small(cover)
            gap = small(base * (1 - cover) + ink * cover) - (small(base) * (1 - share) + small(ink) * share)
            worst[f'{name}, 1/{size}'] = round(float(gap.mean(-1).max()), 3)
    assert max(worst.values()) < .03, f'a dark rim round the markings: {worst}'
    return worst


def streaks_straight(library):
    """Dirt is dragged aft by the air and not along the chart: on a sheet whose chart runs across the airflow, what
    starts at a point stays on its line."""
    scale, n, m = 100., 160, 300
    row, col = np.mgrid[:n, :m] / scale
    z = np.zeros((n, m))
    data = np.stack([row + .2 * col, z, col + model.AFT, z, z + 1, z, col, row], -1)
    c = surface.Canvas('sheet', data.astype(np.float32), np.ones((n, m), bool), 0, scale)
    if library.air:
        c.follow_air(1.)
    c.source[60, 40] = 1
    trail = c.smear(1.)
    at = [float((c.x[:, j] * trail[:, j]).sum() / trail[:, j].sum()) for j in (45, 140, 240)]
    assert np.ptp(at) < .01, f'a streak wanders {np.ptp(at):.2f} m sideways over 2 m'
    return {'sideways over 2 m, m': round(float(np.ptp(at)), 4)}


def _plain(library):
    c = copy.copy(library)
    c.markings = False
    return c.picture('typhoon_colour')


CHECKS = [closed_edges, outward, sides_match, size, tyres, gear_hidden, wheels_pass, stores_clear, names_present, budget,
          nozzle_light, shrouds_closed, pylons_shallow, doors_built, fairings_blend, canopy_profile, gaps_narrow, pods_differ, textures, rims, streaks_straight]


def spoil(library):
    """One fault for each check, made in a copy."""
    def fresh():
        c = copy.copy(library)
        c.manifest, c.parts = copy.deepcopy(library.manifest), copy.deepcopy(library.parts)
        return c
    faults = defaultdict(list)
    c = fresh()
    c.parts['jet_body'][0]['index'] = c.parts['jet_body'][0]['index'][3:]
    faults[closed_edges].append(('a triangle taken out of the body', c))
    c = fresh()
    c.parts['jet_canard_r'][0]['index'] = c.parts['jet_canard_r'][0]['index'].reshape(-1, 3)[:, ::-1].reshape(-1)
    faults[outward].append(('a foreplane turned inside out', c))
    c = fresh()
    c.parts['jet_elevon_l'][0]['position'] = c.parts['jet_elevon_l'][0]['position'] + np.array([0, .01, 0], 'f4')
    faults[sides_match].append(('one flaperon raised by a centimetre', c))
    c = fresh()
    p = c.parts['jet_body'][0]['position'].copy()
    p[:, 0] *= 1.02
    c.parts['jet_body'][0]['position'] = p
    faults[size].append(('two per cent more span', c))
    c = fresh()
    c.manifest['pivots']['jet_gear_main_r']['point'][1] += .03
    faults[tyres].append(('a main leg 3 cm short', c))
    c = fresh()
    c.manifest['pivots']['jet_gear_nose']['range'][0] += math.radians(12)
    faults[gear_hidden].append(('the nose leg stopping 12 degrees early', c))
    c = fresh()
    c.manifest['pivots']['jet_gear_main_r']['range'][0] += math.radians(12)
    c.manifest['pivots']['jet_door_main_r']['range'] = [0, 0]
    faults[gear_hidden].append(('a main leg stopping 12 degrees early', c))
    c = fresh()
    c.manifest['pivots']['jet_gear_main_r']['range'][0] -= math.radians(3)
    faults[gear_hidden].append(('a main leg turned 3 degrees too far', c))
    c = fresh()
    c.manifest['pivots']['jet_gear_main_r']['point'][1] += .02
    faults[gear_hidden].append(('a main leg close under the top of the wing', c))
    c = fresh()
    for q in c.parts['jet_body']:
        tri = np.asarray(q['index'], int).reshape(-1, 3)
        q['position'] = np.array(q['position'])
        q['position'][np.unique(tri[well_roof(np.asarray(q['position'], float)[tri])]), 1] += .05
    faults[gear_hidden].append(('the roof of a main well raised by 5 cm', c))
    c = fresh()
    c.manifest['gearTravel'] = {'doors': [0, 1 / 1.15], 'legs': [0, 1]}
    faults[wheels_pass].append(('doors that open no sooner than the legs move', c))
    c = fresh()
    c.manifest['pivots']['jet_door_main_r']['range'][1] *= .6
    faults[wheels_pass].append(('a main door that opens part way', c))
    c = fresh()
    c.manifest['attachments']['bombs'] = [[x - math.copysign(.20, x), y - .45, z] for x, y, z in c.manifest['attachments']['bombs']]
    faults[stores_clear].append(('bombs hung lower and nearer the wheels', c))
    c = fresh()
    c.manifest['attachments']['missiles'] = [[x, y + .06, z + .45] for x, y, z in c.manifest['attachments']['missiles']]
    faults[stores_clear].append(('missiles hung half a metre further aft, under the flaperon', c))
    c = fresh()
    del c.parts['jet_rudder']
    faults[names_present].append(('no rudder', c))
    c = fresh()
    c.manifest['attachments']['beacons'][1][1] = -1.04
    faults[names_present].append(('a belly beacon hung in the air', c))
    c = fresh()
    del c.manifest['pivots']['jet_airbrake']
    faults[names_present].append(('no airbrake hinge', c))
    c = fresh()
    c.parts['jet_body'][0]['index'] = np.tile(c.parts['jet_body'][0]['index'], 3)
    faults[budget].append(('three times the triangles', c))

    def block(lo, hi):
        """A box, as one more part of the body."""
        corner = np.array([[(lo, hi)[i >> a & 1][a] for a in range(3)] for i in range(8)], 'f4')
        faces = np.array([(0, 4, 6), (0, 6, 2), (1, 3, 7), (1, 7, 5), (0, 1, 5), (0, 5, 4), (2, 6, 7), (2, 7, 3), (0, 2, 3), (0, 3, 1), (4, 5, 7), (4, 7, 6)])
        return dict(library.parts['jet_body'][0], position=corner, index=faces.reshape(-1))
    c = fresh()
    del c.manifest['materials']['typhoon_burner']['emissiveMap']
    faults[nozzle_light].append(('a pipe lit by its paint', c))
    c = fresh()
    for q in c.parts['jet_burner']:
        q['position'] = np.where(np.asarray(q['position']) > [9, 9, 5.40], np.asarray(q['position']) + .14, q['position'])
    faults[nozzle_light].append(('a pipe 14 cm longer', c))
    c = fresh()
    lit = c.parts['jet_burner'][0]
    p = np.asarray(lit['position'])
    flame = np.asarray(lit['uv'])[(p[:, 2] < p[:, 2].min() + .01) & (np.hypot(np.abs(p[:, 0]) - .5, p[:, 1] + .06) < .01)][0]
    lit['uv'] = np.where(((p[:, 2] > 4.7) & (p[:, 2] < 4.95) & (np.hypot(np.abs(p[:, 0]) - .5, p[:, 1] + .06) < .36))[:, None], flame, lit['uv'])
    faults[nozzle_light].append(('a flame holder as bright as the flame', c))
    c = fresh()
    c.parts['jet_body'] = c.parts['jet_body'] + [block((.2, -.64, 4.7), (.8, -.4, 4.8))]
    faults[shrouds_closed].append(('a flat end under the shroud', c))
    c = fresh()
    c.manifest['attachments']['bombs'] = [[x, y - .1, z] for x, y, z in c.manifest['attachments']['bombs']]
    faults[pylons_shallow].append(('bombs hung 10 cm below their pylons', c))
    c = fresh()
    q = c.parts['jet_door_main_r'][0]
    n = ids(np.asarray(q['position'], float)[np.asarray(q['index'], int).reshape(-1, 3)])
    shell = connected_components(coo_matrix((np.ones(2 * len(n)), (np.r_[n[:, 0], n[:, 1]], np.r_[n[:, 1], n[:, 2]])), shape=(n.max() + 1,) * 2), directed=False)[1][n[:, 0]]
    q['index'] = np.asarray(q['index']).reshape(-1, 3)[shell == np.bincount(shell).argmax()].reshape(-1)
    faults[doors_built].append(('a main door without ribs', c))
    c = fresh()
    c.parts['jet_body'] = c.parts['jet_body'] + [block((-.19, .8, 2.7), (.19, 1.28, 3.4))]
    faults[fairings_blend].append(('a plain box round the intake at the fin', c))
    c = fresh()
    for q in c.parts['jet_canopy']:
        q['position'] = np.where([False, True, False], 1.56 + (q['position'] - 1.56) * 1.3, q['position'])
    faults[canopy_profile].append(('a canopy 30 per cent taller', c))
    c = fresh()
    c.manifest['pivots']['jet_elevon_r']['point'][2] += .006
    faults[gaps_narrow].append(('a flaperon hung 6 mm further aft', c))
    c = fresh()
    q = c.parts['jet_body'][0]
    p = np.array(q['position'])
    end = (p[:, 0] < -5.08) & (p[:, 2] > 4.3)
    p[end, 1] = -.15 + (p[end, 1] + .15) * 1.6
    q['position'] = p
    faults[pods_differ].append(('a port pod as blunt as the other', c))
    c = fresh()
    c.textures = ROOT / 'tools'
    faults[textures].append(('no sheet of markings', c))
    c = fresh()
    c.textures = Path(tempfile.mkdtemp())
    for f in library.textures.glob('typhoon_*.webp'):
        if 'markings' in f.name:
            a = np.array(Image.open(f).convert('RGBA'))
            a[a[..., 3] == 0] = 0
            Image.fromarray(a).save(c.textures / f.name, quality=88, exact=True)
        elif 'colour' in f.name:
            (c.textures / f.name).write_bytes(f.read_bytes())
    faults[rims].append(('markings with black under the clear texels', c))
    c = fresh()
    c.air = False
    faults[streaks_straight].append(('streaks that follow the chart', c))
    c = fresh()
    side, leg = (c.manifest['pivots'][n]['point'] for n in ('jet_door_side_r', 'jet_gear_main_r'))
    c.parts['jet_gear_main_r'] += [dict(q, position=np.asarray(q['position']) + np.subtract(side, leg)) for q in c.parts['jet_door_side_r']]
    faults[doors_built].append(("the side of the body fixed to the leg's panel", c))
    return faults


def digest(folder):
    return {f.name: hashlib.sha256(f.read_bytes()).hexdigest()[:16] for f in sorted(Path(folder).iterdir()) if f.is_file()}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--folder', default=str(ROOT / 'assets/typhoon'))
    ap.add_argument('--rebuild', action='store_true')
    ap.add_argument('--prove', action='store_true')
    o = ap.parse_args()
    folder = Path(o.folder)
    library = Library(folder, 'typhoon', folder)
    library.air = True
    failed = 0
    for check in CHECKS:
        try:
            print('PASS', check.__name__, check(library))
        except AssertionError as e:
            failed += 1
            print('FAIL', check.__name__, e)
    if o.prove:
        for check, rows in spoil(library).items():
            for what, broken in rows:
                try:
                    check(broken)
                    failed += 1
                    print('FAIL', check.__name__, 'did not notice', what)
                except AssertionError as e:
                    print('PASS', check.__name__, 'notices', what + ':', str(e)[:150])
    if o.rebuild:
        from typhoon_pack import write
        with tempfile.TemporaryDirectory() as t:
            write(Path(t))
            a, b = digest(folder), digest(t)
        different = [n for n in {**a, **b} if a.get(n) != b.get(n)]
        failed += bool(different)
        print('FAIL' if different else 'PASS', 'a second build writes the same bytes', different or a)
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
