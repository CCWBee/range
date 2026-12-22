"""Checks on the shared pavement map, the wave solver and the smoke sheets, on the stored files. Each rule is tried on
the real thing and then on a copy with one thing broken, which it must refuse.

    python tools/shared_ground_test.py [pave] [waves] [smoke] [trail]
"""
import json, os, sys
import numpy as np
from scipy import ndimage as ndi
from shapely.geometry import Point, Polygon
from shared_ground_site import *

failed = 0
def say(ok, name, note=''):
    global failed; failed += not ok; print(f"{'PASS' if ok else 'FAIL'} {name}{f' ({note})' if note else ''}", flush=True)
def hold(name, rule, good, **breaks):
    wrong = rule(good); say(not wrong, name, wrong)
    for how, bad in breaks.items(): say(bool(rule(bad() if callable(bad) else bad)), f"  refuses {how.replace('_', ' ')}")

def pave():
    from shared_ground_preview import Pave, lin
    p = Pave('10'); info = p.info; g = lin(p.colour[..., 1]).astype('f4'); wet = p.data[..., 2]
    def at(a, s, u): x, z = place(np.asarray(s, float), np.asarray(u, float)).T; return a[((z - info['origin'][1]) / .1).astype(int), ((x - info['origin'][0]) / .1).astype(int)]
    lamps = json.load(open(f'{HOME}/lights.json')); names = [k['name'] for k in lamps['kinds']]
    lamp_s = {n: np.array([runway_of([r[1], r[3]]) for r in lamps['rows'] if names[r[0]] == n]) for n in ('threshold', 'centre')}
    # Markings, found in the picture and measured against the lamps, which are placed by other code from the published figures.
    def profile(img, side, a, b, us): s = np.arange(a, b, .1); return np.median([at(img, s, np.full(len(s), u)) for u in us], 0)
    def threshold(img):
        for name, s0, way in (('08', lamp_s['threshold'][:, 0].min(), 1), ('26', lamp_s['threshold'][:, 0].max(), -1)):
            d = np.arange(-5, 60, .1); across = np.arange(-18.5, 18.5, .1); q = np.array([at(img, s0 + way * v, across) for v in np.arange(7, 29, .5)]); line = np.median(q, 0) > .33
            stripes = (np.diff(line.astype(int)) == 1).sum() + line[0]
            if stripes != 12: return f'{stripes} stripes at {name}'
            start = np.array([np.median(at(img, np.full(40, s0 + way * v), np.linspace(1.7, 2.9, 40))) for v in d]) > .33; first = d[(d > 1) & start].min(); last = d[(d < 38) & start].max()
            if abs(first - 6 * SCALE) > .25 or abs(last - 36 * SCALE) > .25: return f'stripes at {name} run {first:.1f} to {last:.1f} m'
            for what, inner, begin, long in (('aiming point', 11.5, (325 if name == '08' else 306), 45), ('touchdown pair', 8.9, 150, 22.5)):
                v = np.arange(begin * SCALE - 12, (begin + long) * SCALE + 12, .1); on = np.median([at(img, s0 + way * v, np.full(len(v), side * u)) for side in (-1, 1) for u in np.linspace(inner - .6, inner + .6, 5)], 0) > .33
                if not on.any() or abs(v[on].min() - begin * SCALE) > .4 or abs(v[on].max() - (begin + long) * SCALE) > .4: return f'{what} at {name}'
        return ''
    moved = lambda: np.roll(g, 15, 0)
    hold('threshold stripes, aiming points and touchdown pairs are where the lamps put the thresholds', threshold, g, markings_a_metre_and_a_half_along=moved, no_paint=lambda: np.minimum(g, .3))
    def figures(img):
        img = ndi.uniform_filter(img, 3); s = THR08 + 48 * SCALE + (np.arange(9, 0, -.25) - .125) * SCALE; u = (np.arange(-4.5, 4.5, .25) + .125) * SCALE
        a = np.array([at(img, np.full(len(u), v), u) for v in s]) > .30; b = np.array([at(img, np.full(len(u), LENGTH - 0 * v + (THR26 - LENGTH) - (v - THR08)), -u) for v in s]) > .30
        want = {'0': (1, 1, 1, 1, 0), '8': (1, 1, 1, 1, 1), '2': (0, 1, 1, 0, 0), '6': (1, 0, 1, 1, 1)}   # left above, right above, left below, right below, the bar in the middle
        def seen(m, c):
            h, w = m.shape; f = lambda r0, r1, c0, c1: m[int(h * r0):int(h * r1), int(w * c0):int(w * c1)].max(1 if c1 - c0 < .5 else 0).mean() > .5
            q = (f(.22, .38, 0, .3), f(.22, .38, .7, 1), f(.64, .82, 0, .3), f(.64, .82, .7, 1), m[int(h * .36):int(h * .62), int(w * .38):int(w * .62)].any(0).mean() > .5); return q, want[c]
        for m, pair in ((a, '08'), (b, '26')):
            for k, c in enumerate(pair):
                got, need = seen(m[:, 0 if k == 0 else 18:15 if k == 0 else 33], c)
                if c == '2': got, need = (got[0], got[1], got[3]), (need[0], need[1], need[3])
                if tuple(map(int, got)) != need: return f'{c} of {pair} reads {tuple(map(int, got))}'
        return ''
    hold('08 and 26 read the right way up to a pilot landing on them', figures, g, figures_mirrored=lambda: mirror(g, info))
    # The hollow test does not trust the bake: every pool must be shut in by ground higher than its own water.
    def pools(d):
        h, w = d; pool = w >= 129; lab, n = ndi.label(pool, np.ones((3, 3))); inside = paved(info, w.shape); depth = np.where(pool, (w / 255 - np.float32(.5)) * 32, 0); level = h + depth
        idx = np.arange(1, n + 1); tops = np.zeros(n + 1, 'f4'); tops[1:] = ndi.median(level[pool], lab[pool], idx)
        ring = ndi.maximum_filter(lab, 3); rim = (ring > 0) & ~pool & inside; under = h[rim] < tops[ring[rim]] - 1.2; spread = np.abs(level[pool] - tops[lab[pool]]) > 1.2
        if n < 500: return f'only {n} pools'
        return f'{under.mean():.3f} of the rim is under the water, {spread.mean():.3f} of the surface is not level' if under.mean() > .02 or spread.mean() > .03 else ''
    H = p.data[..., 0] * np.float32(80 / 255) - np.float32(40); W = p.data[..., 2].astype('f4')
    hold('pools lie level, in hollows shut in by higher ground', pools, (H, W), pools_moved_two_metres=lambda: (H, np.roll(W, 20, 0)), pools_on_the_high_spots=lambda: (-H, W))
    inside = paved(info, W.shape); say(.08 < (W[inside] >= 129).mean() < .30, 'pools cover a fair part of the pavement', f'{(W[inside] >= 129).mean():.3f}')
    # No two stretches alike: the runway cut into 200 m lengths, every pair slid against each other.
    def alike(img):
        s = np.arange(0, LENGTH - 1, .8); u = np.arange(-16, 16.1, .8); q = np.stack([at(img, s, np.full(len(s), v)) for v in u], 1); q = np.where(ndi.maximum_filter(q, 3) > .27, np.nan, q); q = np.log(np.where(np.isnan(q), np.nanmedian(q), q) + .02); q = q - ndi.uniform_filter(q, 25); q = np.clip(q, -.25, .25); L = 250; worst = 0
        f = np.fft.rfft(np.pad(q, ((0, 0), (0, 0))), axis=0); full = np.fft.irfft(f * f.conj(), n=len(s), axis=0).sum(1) / (q ** 2).sum()
        for a in range(0, len(s) - L, L // 2):
            one = q[a:a + L]; one = one - one.mean(); c = np.array([(one * (q[b:b + L] - q[b:b + L].mean())).sum() / np.sqrt((one ** 2).sum() * ((q[b:b + L] - q[b:b + L].mean()) ** 2).sum()) for b in range(0, len(s) - L) if abs(a - b) > 30]); worst = max(worst, c.max())
        alike.seen = worst; return f'two lengths agree {worst:.2f}' if worst > .55 else ''
    def repeat():
        r = g.copy(); s = np.arange(0, 200, .05); 
        for u in np.arange(-19, 19, .05): x, z = place(s + 900, np.full(len(s), u)).T; x2, z2 = place(s + 520, np.full(len(s), u)).T; o = info['origin']; r[((z - o[1]) / .1).astype(int), ((x - o[0]) / .1).astype(int)] = g[((z2 - o[1]) / .1).astype(int), ((x2 - o[0]) / .1).astype(int)]
        return r
    hold('no two hundred metres of runway look like another', alike, g, two_hundred_metres_used_twice=repeat)
    alike(g); print(f'     the closest pair agree {alike.seen:.2f}, where 1 is the same')
    # The gutter round a cell is the neighbour's own ground, so nothing shows where two cells meet.
    from PIL import Image
    def gutters(shift):
        s = info['sizes']['10']; w, hgt = info['page']['cells']; side = s['side']; cells = set(map(tuple, info['cells'])); pages = {}; worst = 0; tried = 0
        def cell(c, r):
            q = (c // w, r // hgt)
            if q not in pages: pages[q] = np.asarray(Image.open(f'{HOME}/pave/10/{q[0]}_{q[1]}.data.webp').convert('RGB')).astype(int)
            return pages[q][r % hgt * side:(r % hgt + 1) * side, c % w * side:(c % w + 1) * side]
        for c, r in sorted(cells)[::7]:
            if (c + 1, r) in cells: a, b = cell(c, r), cell(c + 1, r); worst = max(worst, np.abs(a[3:-3, -6 + shift:-3 + shift or None] - b[3:-3, :3])[..., 0].max()); tried += 1
        return f'{worst} codes apart' if worst > 1 or tried < 20 else ''
    hold('cells agree in the border they share', gutters, 0, a_border_two_texels_out=2)
    def halved(shift):
        worst = 0
        for q in info['pages'][::9]:
            a, b = (np.asarray(Image.open(f'{HOME}/pave/{k}/{q[0]}_{q[1]}.data.webp').convert('RGB')).astype('f4') for k in ('10', '20')); a = np.roll(a, shift, 0); worst = max(worst, np.percentile(np.abs(a.reshape(b.shape[0], 2, b.shape[1], 2, 3).mean((1, 3)) - b)[..., 0], 99.9))
        return f'{worst:.1f} codes apart' if worst > 1.6 else ''
    hold('the 20 cm set is the 10 cm set halved, never the other way about', halved, 0, one_moved_by_a_texel=1)

def mirror(g, info):
    m = g.copy(); o = info['origin']; f = lambda s, u: (lambda q: (((q[:, 1] - o[1]) / .1).astype(int), ((q[:, 0] - o[0]) / .1).astype(int)))(place(s, np.full(len(s), u)))
    for s in (np.arange(THR08 + 47 * SCALE, THR08 + 59 * SCALE, .05), np.arange(THR26 - 59 * SCALE, THR26 - 47 * SCALE, .05)):
        for u in np.arange(-5, 5, .05): m[f(s, u)] = g[f(s, -u)]
    return m

def paved(info, shape, back=.6):
    from PIL import Image, ImageDraw
    im = Image.new('L', (shape[1], shape[0])); d = ImageDraw.Draw(im)
    for q in PAVEMENT:
        for ring, v in [(q['points'], 1), *((h, 0) for h in q['holes'])]: d.polygon([((x - info['origin'][0]) * 10, (z - info['origin'][1]) * 10) for x, z in ring], fill=v)
    return ndi.binary_erosion(np.asarray(im) > 0, iterations=int(back * 10))

def waves():
    import shared_ground_waves as w
    # A straight beach with a wall across it: the lee is reached last, round the end, and nothing comes through.
    n = 240; z = np.arange(n) * 4.; came = 263.;  run = -bearing(came); base = np.full((n, n), -20.); wall = base.copy(); wall[100:110, 60:] = 10.
    gap = base.copy(); shut = base.copy(); shut[100:110, :] = 10.
    a, b, c = (w.solve(y, 0., came=came) for y in (gap, wall, shut)); behind = 60 if run[1] < 0 else 150
    say(np.nanmax(np.abs(np.gradient(a['T'][20:-20, 20:-20], 4.)[0] / run[1] * a['speed'][30, 30] - 1)) < .03, 'a plane swell over a flat bed keeps its speed and its way')
    flat = w.solve(gap, 0., came=250.)['grown']; say(np.abs(flat - 1).max() < .02, 'and its height, over the whole grid', f'{flat.min():.2f} to {flat.max():.2f}')
    say((b['T'][behind, 200] > a['T'][behind, 200] + 10) and b['grown'][behind, 200] < .5 * a['grown'][behind, 200], 'a wall is gone round, late and weaker', f"{b['T'][behind, 200] - a['T'][behind, 200]:.0f} s later, {b['grown'][behind, 200]:.2f} of the height")
    say(not c['reached'][:95 if run[1] < 0 else 0].any() and not c['reached'][115 if run[1] > 0 else n:].any(), 'nothing gets behind a wall from shore to shore')
    # A bank half way in takes the top off, and the deep water behind does not give it back.
    bar = base.copy(); bar[118:126] = -2.; d = w.solve(bar, 0., came=came); lee = 90 if run[1] < 0 else 150; sea = 170 if run[1] < 0 else 60
    say(d['cap'][lee, 120] < 2.3 and d['cap'][sea, 120] > 8, 'a bar two metres down leaves no breaker much over two metres behind it', f"{d['cap'][lee, 120]:.1f} m behind, {d['cap'][sea, 120]:.0f} m before")
    s = -20 + 19 * (np.arange(n) / n); s = s[::-1] if run[1] < 0 else s; e = w.solve(np.repeat(s[:, None], n, 1), 0., came=250.); near, far = (12, 200) if run[1] < 0 else (228, 40)
    def even(beyond):   # a straight shore gives the same swell all along it, up to both sides of the grid
        g = w.solve(np.repeat(s[:, None], n, 1), 0., came=250., beyond=beyond)['grown'][20:-20]; mid = g[:, 120:121]; off = np.abs(g[:, 20:] / mid - 1).max(); return f'{off:.2f} apart' if off > .03 else ''
    hold('a straight shore gets the same swell all along it, right up to the side the swell slants in from', even, 400, no_margin_beyond_that_side=0)
    turn = lambda k: abs(e['dx'][k, 120]); say(turn(near) < turn(far) and e['grown'][near, 120] > e['grown'][far, 120], 'over a beach the fronts swing to face it and grow', f"{e['grown'][near, 120]:.2f} against {e['grown'][far, 120]:.2f}")

def trail():
    """What is drawn of a missile's trail: the stored sheet, read along the flight, shows smoke at every step of it that
    was laid less than three seconds before."""
    import subprocess
    from PIL import Image
    info = json.load(open(f'{HOME}/smoke.json')); times = [.3, 1., 2.2, 3.7, 5.1, 5.9, 6.6, 8.]
    flight = lambda s: np.stack([850 * s, 140 * np.sin(1.4 * s), 0 * s], -1)
    for size, share in (('full', 1), ('half', .3)):
        N = info['sizes'][size]['cell']; thick = np.asarray(Image.open(f'{HOME}/smoke/a{"" if size == "full" else ".half"}.webp').convert('RGBA'), 'f4')[..., 3] / 255
        run = subprocess.run(['node', os.path.join(ROOT, 'tools', 'shared_ground_puffs.mjs'), json.dumps({'missile': times}), str(share)], capture_output=True, text=True, check=True)
        got = [[p for p in q if p['part'] == 'trail'] for q in json.loads(run.stdout)['missile']]
        def gaps(change):
            for t, puffs in zip(times, got):
                puffs = [{**p, 'stretch': p['stretch'] * change.get('stretch', 1), 'wear': change.get('wear', p['wear'])} for p in puffs]; s = np.arange(max(0, t - 3), min(t, info['blasts']['missile']['burn']) - .004, .002)
                if not len(s): continue
                at = flight(s); best = np.zeros(len(s))
                for p in puffs:
                    axis = np.array(p['axis']); side = np.array([-axis[1], axis[0], 0.]); d = at - np.array([p['x'], p['y'], p['z']]); q = d @ axis / (p['size'] * p['stretch']); near = (np.abs(q) < .98) & (d @ axis >= p['ends'][0] - 1) & (d @ axis <= p['ends'][1] + 1)   # smoke drifts, and its cut with it
                    k = p['shape']; cell = thick[k // info['columns'] * N:, k % info['columns'] * N:][:N, :N]; # The trail is straight pieces between the points laid, so smoke up to 2 m off the flown curve counts.
                    off = ((d[near] @ side)[:, None] + np.linspace(-1, 1, 41) * (.6 * p['size'] + 2)) / p['size']
                    u = -off if p['mirror'] else off; col = np.clip(((u + 1) / 2 * N).astype(int), 0, N - 1); row = np.clip(((1 - q[near]) / 2 * N).astype(int), 0, N - 1)
                    code = cell[row[:, None], col]; c = 1 - np.exp(-p['thick'] * np.maximum(0, code * code * info['deep'] - p['wear'] * 1.6) * 1.4)
                    best[near] = np.maximum(best[near], c.max(1))
                bare = float((best < .08).mean())
                if bare > .002: return f'{bare:.0%} of the flight has no smoke at {t} s'
            return ''
        hold(f'{size}: no gap along a missile trail as drawn', gaps, {}, puffs_half_as_long={'stretch': .5}, smoke_worn_to_shreds={'wear': 1.2})

def smoke():
    from PIL import Image
    info = json.load(open(f'{HOME}/smoke.json'))
    for size, tail in (('full', ''), ('half', '.half')):
        A, B = (np.asarray(Image.open(f'{HOME}/smoke/{f}{tail}.webp').convert('RGBA')).astype('f4') / 255 for f in 'ab'); N = info['sizes'][size]['cell']
        cells = lambda q: [q[k // 4 * N:k // 4 * N + N, k % 4 * N:k % 4 * N + N] for k in range(12)]; thick = lambda q: q ** 2 * info['deep']; cover = lambda q: 1 - np.exp(-thick(q)); rim = max(2, N // 64)
        def edges(a):
            for k, c in enumerate(cells(a[..., 3])):
                m = np.ones((N, N), bool); m[rim:-rim, rim:-rim] = False
                if cover(c)[m].max() > .004: return f"{info['shapes'][k]['name']} reaches the edge of its cell: {cover(c)[m].max():.3f}"
            return ''
        hold(f'{size}: every shape is empty round the edge of its cell', edges, A, a_sheet_shifted_by_a_tenth_of_a_cell=np.roll(A, N // 10, 1))
        def soft(a):   # a cut edge jumps from nothing to solid in one texel
            for k, c in enumerate(cells(cover(a[..., 3]))):
                j = np.abs(np.diff(c, axis=0))[:, :-1]; i = np.abs(np.diff(c, axis=1))[:-1]
                if (np.maximum(i, j) > .55).mean() > .0005: return info['shapes'][k]['name']
            return ''
        hold(f'{size}: edges are soft all the way round', soft, A, a_hard_cut=np.where(A > .6, A, 0))
        def carried(d):   # the colour just outside an edge is the colour just inside it, so no dark line is filtered in
            for q, a in ((d[0][..., :3], d[0][..., 3]), (d[1][..., :3], d[0][..., 3])):
                c = cover(a); inner = (c > .05) & (c < .4); outer = (c < .01) & ndi.binary_dilation(inner, iterations=3)
                if q[outer].mean() < .75 * q[inner].mean(): return f'{q[outer].mean():.2f} outside, {q[inner].mean():.2f} inside'
            return ''
        hold(f'{size}: light is carried out past the edge', carried, (A, B), black_outside=(np.where(cover(A[..., 3:]) > .02, A, 0), np.where(cover(A[..., 3:]) > .02, B, 0)))
        def six(d):
            left, right, above, below, behind, front = d
            for k in range(12):
                w = cover(cells(A[..., 3])[k]) * (thick(cells(A[..., 3])[k]) > .5); g = np.mgrid[0:N, 0:N] / N - .5; at = lambda q, ax: (cells(q)[k] * w * g[ax]).sum() / (cells(q)[k] * w).sum(); mean = lambda q: (cells(q)[k] * w).sum() / w.sum()
                if not (at(left, 1) < at(right, 1) - .01 and at(above, 0) < at(below, 0) - .01): return f"{info['shapes'][k]['name']}: a side light falls on the wrong side"
                if not mean(front) > mean(behind): return f"{info['shapes'][k]['name']}: brighter from behind than from the front"
                all_ = sum(map(mean, d)) / 6
                if not .12 < all_ < .92 or max(map(mean, d)) > 1: return f"{info['shapes'][k]['name']}: {all_:.2f} from all sides together"
            return ''
        D = (A[..., 0], A[..., 1], A[..., 2], B[..., 0], B[..., 1], B[..., 2])
        hold(f'{size}: each light falls on its own side, the front is brightest, and all six give back no more than they had', six, D, left_and_right_changed_over=(D[1], D[0], *D[2:]), above_and_below_changed_over=(*D[:2], D[3], D[2], *D[4:]), lights_twice_as_strong=tuple(q * 2.4 for q in D))
        def differ(a):
            c = [ndi.zoom(cover(q), 48 / N, order=1).ravel() for q in cells(a[..., 3])]; m = np.corrcoef(c) - np.eye(12); alike = [(info['shapes'][i]['name'], info['shapes'][j]['name']) for i in range(12) for j in range(i) if m[i, j] > .985]; return str(alike[0]) if alike else ''
        twice = A.copy(); twice[:N, N:2 * N] = twice[:N, :N]; hold(f'{size}: no two shapes are the same', differ, A, one_used_twice=twice)
        heat = [(cells(B[..., 3])[k] * cover(cells(A[..., 3])[k])).sum() / cover(cells(A[..., 3])[k]).sum() for k in range(3)]; say(min(heat) > .08, f'{size}: the billows carry fire', ' '.join(f'{h:.2f}' for h in heat))

if __name__ == '__main__':
    for job in sys.argv[1:] or ['pave', 'waves', 'smoke', 'trail']: print(job); globals()[job]()
    if failed: print(failed, 'failed'); sys.exit(1)
