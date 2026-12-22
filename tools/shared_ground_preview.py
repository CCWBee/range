"""Pictures of the shared runway, shore and smoke data, drawn from the stored files alone.

    python tools/shared_ground_preview.py [plan] [runway] [surf] [smoke]

Writes out/ground/*.jpg. The light here is a simple dusk, only good enough to judge the data by.
"""
import gzip, json, math, os, subprocess, sys
import numpy as np
from numba import njit, prange, set_num_threads
from PIL import Image, ImageDraw
from shared_ground_noise import fbm2, sst
from shared_ground_site import *
OUT = os.path.join(ROOT, 'out', 'ground'); TOOLS = os.path.join(ROOT, 'tools')

def lin(v): v = np.asarray(v, 'f4') / 255; return np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4)
def film(v): v = np.maximum(v, 0); v = v * (2.51 * v + .03) / (v * (2.43 * v + .59) + .14); return np.clip(np.where(v <= .0031308, v * 12.92, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - .055) * 255 + .5, 0, 255).astype('u1')
def keep(im, name, limit=2e6):
    for q in (92, 88, 84, 78, 70, 60):
        im.save(f'{OUT}/{name}.jpg', quality=q)
        if os.path.getsize(f'{OUT}/{name}.jpg') < limit: break
    print(name, im.size, os.path.getsize(f'{OUT}/{name}.jpg'))

class Pave:
    """The stored map put back together: colour and data at 10 cm and each halving of it."""
    def __init__(self, size='10'):
        self.info = i = json.load(open(f'{HOME}/pave.json')); s = i['sizes'][size]; self.texel = s['texel']; n = round(i['cell'] / self.texel); g = s['side'] - n
        self.colour = np.zeros((i['rows'] * n, i['columns'] * n, 3), 'u1'); self.data = np.zeros_like(self.colour); self.has = np.zeros((i['rows'], i['columns']), bool)
        w, h = i['page']['cells']; pages = {}; lo = g // 2
        for c, r in i['cells']:
            q = (c // w, r // h)
            if q not in pages: pages = {q: [np.asarray(Image.open(f'{HOME}/pave/{size}/{q[0]}_{q[1]}.{k}.webp').convert('RGB')) for k in ('colour', 'data')]}
            at = (slice(r % h * s['side'] + lo, r % h * s['side'] + lo + n), slice(c % w * s['side'] + lo, c % w * s['side'] + lo + n)); to = (slice(r * n, r * n + n), slice(c * n, c * n + n))
            self.colour[to], self.data[to] = pages[q][0][at], pages[q][1][at]; self.has[r, c] = True

def outline(size, scale):
    im = Image.new('L', size); d = ImageDraw.Draw(im)
    for p in PAVEMENT:
        for ring, v in [(p['points'], 255), *((h, 0) for h in p['holes'])]: d.polygon([((x + 14) * scale, (z + 1900) * scale) for x, z in ring], fill=v)
    return np.asarray(im)

def lamp_rows():
    t = json.load(open(f'{HOME}/lights.json')); return [(t['kinds'][r[0]], r, t['palette'][r[5]]['rgb'] if r[5] >= 0 else t['palette'][r[6]]['rgb']) for r in t['rows'] if t['kinds'][r[0]]['on']]

def plan():
    """The airfield from above, turned so the runway lies across the page."""
    p = Pave('20'); k = 2; c = lin(p.colour); w = p.data[..., 2] / 255.; H, W = w.shape; H -= H % k; W -= W % k
    c = c * (1 - .45 * np.clip(w * 2, 0, 1))[..., None] * 1.5 + (np.clip(w * 2 - 1, 0, 1) ** .35 * .20 * (w > .5))[..., None] * np.array([.75, .9, 1.1])
    c = c[:H, :W].reshape(H // k, k, W // k, k, 3).mean((1, 3)); m = outline((W // k, H // k), 5 / k)[..., None] / 255.; c = np.where(m > .5, c, np.array([.030, .034, .020]))
    im = Image.fromarray(film(c * 1.6)); glow = np.zeros((H // k, W // k, 3), 'f4')
    for kind, r, rgb in lamp_rows():
        x, y = int((r[1] + 14) * 5 / k), int((r[3] + 1900) * 5 / k)
        if 2 < x < W // k - 3 and 2 < y < H // k - 3: glow[y - 1:y + 2, x - 1:x + 2] += np.array(rgb)
    a = np.asarray(im, 'f4') + glow * 220; im = Image.fromarray(np.clip(a, 0, 255).astype('u1')).rotate(-90, expand=True); keep(im, 'airfield-plan')
    p = Pave('10')
    def crop(name, z0, x0, long, wide):
        i, j = int((x0 + 14) * 10), int((z0 + 1900) * 10); a = lin(p.colour[j:j + long * 10, i:i + wide * 10]); w = p.data[j:j + long * 10, i:i + wide * 10, 2] / 255.
        a = np.concatenate([a, a * (1 - .5 * np.clip(w * 2, 0, 1))[..., None] + ((w > .5) * (.05 + .35 * np.clip(w * 2 - 1, 0, 1)))[..., None] * np.array([.6, .8, 1])], 1); keep(Image.fromarray(film(a * 1.9)).rotate(-90, expand=True), name)
    crop('close-26-threshold', -1842, -10, 170, 44); crop('close-asphalt', -1130, -10, 170, 44); crop('close-stands', -1000, 226, 120, 60)

@njit(cache=True)
def sky(x, y, z, rough, out):
    """Dusk after rain: a broken deck, and a pale slot low in the west."""
    y = max(y, .004); sun = max(0., (-.457 * x + .889 * z) / math.sqrt(x * x + z * z + 1e-9)); d = 1 / (y + .10)
    n = fbm2(x * d * .9 + 3.1, z * d * .9, 5, 4.) if rough < .5 else 0.; n2_ = fbm2(math.atan2(x, z) * 3, y * 22, 8, 4.)
    deck = .062 + .060 * n * (1 - rough) + .05 * math.exp(-y * 3); w = .020 + .06 * rough
    slot = math.exp(-((y - .065 - .012 * n2_) / w) ** 2) * (.18 + .82 * sun ** 3) * (.020 / w) ** .6 * (.75 + .6 * n2_ * (1 - rough)); low = math.exp(-y * 26)
    out[0] = deck * .74 + slot * 1.10 + low * .05; out[1] = deck * .88 + slot * .62 + low * .055; out[2] = deck * 1.12 + slot * .30 + low * .065

@njit(cache=True, parallel=True)
def view(cam, right, up, ahead, tan, W, H, S, levels_c, levels_d, sizes, seen, lamps, out):
    """One picture of the pavement by looking straight up what each ray lands on; S by S rays a pixel."""
    f = H / 2 / tan
    for j in prange(H):
        c = np.zeros(3); q = np.zeros(3)
        for i in range(W):
            for s in range(S * S):
                a = (i + (s % S + .5) / S - W / 2) / f; b = (H / 2 - j - (s // S + .5) / S) / f
                vx, vy, vz = ahead[0] + a * right[0] + b * up[0], ahead[1] + a * right[1] + b * up[1], ahead[2] + a * right[2] + b * up[2]; m = math.sqrt(vx * vx + vy * vy + vz * vz); vx /= m; vy /= m; vz /= m
                if vy > -.0012: sky(vx, max(vy, 0.), vz, 0., c)
                else:
                    t = -cam[1] / vy; x, z = cam[0] + vx * t, cam[2] + vz * t; foot = t / f / S; l = min(len(sizes) - 1, max(0, int(math.log2(max(foot, .1) / .1 + .001) + .5))); size = sizes[l]
                    u, v = (x + 14) / size - .5, (z + 1900) / size - .5; i0, j0 = int(math.floor(u)), int(math.floor(v)); C = levels_c[l]; D = levels_d[l]; on = 0.
                    alb = np.zeros(3); dat = np.zeros(3); u -= i0; v -= j0
                    if 0 <= i0 < C.shape[1] - 1 and 0 <= j0 < C.shape[0] - 1 and seen[min(seen.shape[0] - 1, int((z + 1900) / .4)), min(seen.shape[1] - 1, int((x + 14) / .4))] > 0:
                        on = 1.
                        for k in range(4):
                            w = (u if k & 1 else 1 - u) * (v if k > 1 else 1 - v)
                            for e in range(3): alb[e] += w * C[j0 + (k >> 1), i0 + (k & 1), e]; dat[e] += w * D[j0 + (k >> 1), i0 + (k & 1), e]
                    else:
                        g = fbm2(x / 9, z / 9, 5, min(5., max(1., 5 - math.log2(max(foot, .05) / .05)))); alb[0] = .082 + .024 * g; alb[1] = .068 + .018 * g; alb[2] = .034 + .008 * g; dat[1] = 1.; dat[2] = .1
                    wet = min(1., dat[2] * 2); pool = sst(.49, .53, dat[2]) * on; r = (.62 * dat[1] * (1 - wet) + .30 * wet) * (1 - pool) + .02 * pool
                    F = .02 + .98 * (1 + vy) ** 5 / (1 + 7 * r); F *= (.25 + .55 * wet) * (1 - pool) + pool; F *= on
                    sky(vx, -vy + .22 * r, vz, r, q)
                    for e in range(3): c[e] = alb[e] * (1 - .62 * wet) * (.62 if e == 0 else .72 if e == 1 else .88) * .27 * (1 - F) + q[e] * F
                    # Lamps in the wet: a streak towards the eye, tight in a pool and long on a film.
                    if on > 0:
                        for p in range(lamps.shape[0]):
                            lx, ly, lz = lamps[p, 0] - x, lamps[p, 1], lamps[p, 2] - z; dd = lx * lx + ly * ly + lz * lz
                            if dd > 900: continue
                            n = math.sqrt(dd); hx, hy, hz = lx / n - vx, ly / n - vy, lz / n - vz; hm = math.sqrt(hx * hx + hy * hy + hz * hz); g = .10 * r + .012; cs = hy / hm
                            k = F * lamps[p, 6] * math.exp(-(1 - cs * cs) / (g * g)) / (g * g) / (dd + .3) * 2.5e-5
                            c[0] += k * lamps[p, 3]; c[1] += k * lamps[p, 4]; c[2] += k * lamps[p, 5]
                    h = 1 - math.exp(-t / 5200)
                    c[0] += (.115 - c[0]) * h; c[1] += (.122 - c[1]) * h; c[2] += (.145 - c[2]) * h
                for e in range(3): out[j, i, e] += c[e] / (S * S)

POSES = {'ramp': dict(at=150, y=2.2, back=21.5, up=8.2, look=(0, .6, 30), fov=47), 'takeoff': dict(at=420, y=2.4, back=25, up=7.2, side=6, turn=5, look=(1.5, 1, 30), fov=47),
         'landing': dict(at=-42, y=8, back=25, up=9.5, look=(0, -1.4, 50), fov=49)}

def runway():
    p = Pave('10'); C, D, sizes = [lin(p.colour)], [p.data.astype('f4') / 255], [.1]; shape = (p.colour.shape[1] // 4, p.colour.shape[0] // 4); on = outline(shape, 2.5)
    for _ in range(5):
        a, b = C[-1], D[-1]; h, w = a.shape[0] // 2 * 2, a.shape[1] // 2 * 2
        C.append(a[:h, :w].reshape(h // 2, 2, w // 2, 2, 3).mean((1, 3))); D.append(b[:h, :w].reshape(h // 2, 2, w // 2, 2, 3).mean((1, 3))); sizes.append(sizes[-1] * 2)
    W, H = 1280, 720; ahead = -ALONG; right = np.array([-ahead[1], ahead[0]])
    for name, q in POSES.items():
        t = math.radians(-q.get('turn', 0)); f = ahead * math.cos(t) + right * math.sin(t); r = np.array([-f[1], f[0]]); jet = END26 + ahead * q['at']
        def spot(x, y, z): v = jet + r * x + f * z; return np.array([v[0], q['y'] + y, v[1]])
        cam = spot(q.get('side', 0), q['up'], -q['back']); to = spot(*q['look']) - cam; to /= np.linalg.norm(to); R = np.cross(to, [0, 1, 0]); R /= np.linalg.norm(R); U = np.cross(R, to)
        js = subprocess.run(['node', '--input-type=module', '-e', f"import {{lampsOf,lampSeen}} from 'file:///{HOME.replace(chr(92), '/')}/lights.mjs';import {{readFileSync}} from 'fs';const t=JSON.parse(readFileSync(process.argv[1]));console.log(JSON.stringify(lampsOf(t).map(l=>{{const s=lampSeen(l,{cam.tolist()},0.01);return [l.x,l.y,l.z,...s.rgb,s.candela]}})))", f'{HOME}/lights.json'], capture_output=True, text=True, check=True)
        lamps = np.array(json.loads(js.stdout)); near = lamps[lamps[:, 6] > 0]; out = np.zeros((H, W, 3)); tan = math.tan(math.radians(q['fov'] / 2))
        view(cam, R, U, to, tan, W, H, 3, tuple(C), tuple(D), np.array(sizes), on, near[np.hypot(near[:, 0] - cam[0], near[:, 2] - cam[2]) < 700], out)
        for l in sorted(near, key=lambda l: -np.hypot(l[0] - cam[0], l[2] - cam[2])):
            v = l[:3] - cam; z = v @ to
            if z < 1: continue
            x, y = W / 2 + v @ R / z * H / 2 / tan, H / 2 - v @ U / z * H / 2 / tan; e = l[6] / (z * z + 60); rad = 1.0 + 26 / z ** .75; n = int(rad * 5) + 2
            if not (n < x < W - n and n < y < H - n): continue
            Y, X = np.mgrid[int(y) - n:int(y) + n + 1, int(x) - n:int(x) + n + 1]; d2 = (X - x + .5) ** 2 + (Y - y + .5) ** 2; g = np.exp(-d2 / (rad * .8) ** 2) * min(3.2, .9 * e ** .33) + .05 * np.exp(-d2 / (rad * 2.6) ** 2) * min(3, e ** .33)
            out[Y, X] += g[..., None] * l[3:6]
        pic = Image.fromarray(film(out * 1.75)); con = Image.open(f'{ROOT}/concepts/{name}.png').convert('RGB').resize((W, H), Image.LANCZOS)
        both = Image.new('RGB', (W * 2 + 12, H)); both.paste(pic, (0, 0)); both.paste(con, (W + 12, 0)); keep(both, f'runway-{name}')

def surf_data(tide, x, z, step, nx, nz, times):
    """The stored strip through the reference function: frames of height and foam, then the fields themselves."""
    path = f'{OUT}/surf.raw'; subprocess.run(['node', f'{TOOLS}/shared_ground_dump.mjs', path, tide, *map(str, (x, z, step, nx, nz, *times))], check=True)
    a = np.fromfile(path, 'f4'); os.remove(path); n = nx * nz; k = len(times); return a[:2 * n * k].reshape(k, nz, nx, 2), a[2 * n * k:].reshape(nz, nx, 7)

def bed_under(x, z, step, nx, nz):
    from shared_ground_waves import bed, seabed
    y, b = bed(); y = seabed(y); u = (x + np.arange(nx) * step - b['x0']) / b['step'] - .5; v = (z + np.arange(nz) * step - b['z0']) / b['step'] - .5
    i = np.clip(u.astype(int), 0, b['nx'] - 2); j = np.clip(v.astype(int), 0, b['nz'] - 2); a = np.clip(u - i, 0, 1)[None]; c = np.clip(v - j, 0, 1)[:, None]; g = lambda q, r: y[np.ix_(j + r, i + q)]
    return (g(0, 0) * (1 - a) + g(1, 0) * a) * (1 - c) + (g(0, 1) * (1 - a) + g(1, 1) * a) * c

@njit(cache=True, parallel=True)
def grain(nx, nz, step, x, z, size, seed, octs):
    out = np.zeros((nz, nx), np.float32)
    for j in prange(nz):
        for i in range(nx): out[j, i] = fbm2((x + i * step) / size, (z + j * step) / size, seed, octs)
    return out

def sea_colour(frame, inside, bed_y, sea, step, x, z):
    """A plan of wet sand, rock, water and foam under a grey sky with light from the west."""
    nz, nx = bed_y.shape; h, foam = frame[..., 0], frame[..., 1]; gz, gx = np.gradient(h, step); lace = grain(nx, nz, step, x, z, 7., 31, 3.5); chop = grain(nx, nz, step, x, z, 13., 33, 4.); depth = sea - bed_y
    lit = np.clip(.5 + 2.6 * (gz * .85 - gx * .45) + .10 * chop, .05, 1.6)[..., None]; d = np.clip(depth, 0, 12)[..., None]; clear = np.exp(-d * np.array([.55, .22, .20])); rock = np.clip(np.hypot(*np.gradient(bed_y, step)) * 1.5, 0, 1)[..., None]
    ground = (np.array([.20, .165, .115]) * (1 - rock) + np.array([.085, .070, .058]) * rock) * (1 + .35 * lace[..., None]); water = np.array([.020, .046, .055]) * (.5 + .8 * lit) + .045 * lit * np.array([.8, .95, 1.1]) + ground * clear * .25
    f = np.clip((foam * 1.5 - (1 - foam) * (.32 + .75 * lace)) * np.clip(foam * 8, 0, 1), 0, 1)[..., None]; water = water * (1 - f) + np.array([.46, .50, .52]) * (.72 + .28 * lit) * f
    g2, g1 = np.gradient(bed_y, step); land = ground * np.clip(.75 + .6 * (g2 * .7 - g1 * .5), .25, 1.7)[..., None]; high = np.clip((bed_y - sea - 6) / 6, 0, 1)[..., None]; land = land * (1 - high) + np.array([.085, .080, .040]) * (1 + .3 * lace[..., None]) * high
    wet = np.clip((depth + h) / .12 + .5, 0, 1)[..., None]; return land * (1 - wet) + water * wet

def surf():
    from matplotlib import colormaps
    sheets = []
    for tide in ('low', 'middle'):   # the stored fields over the whole strip
        _, f = surf_data(tide, -4560, 352, 5.4, 1500, 552, []); on = f[..., 6] > 0; T = f[..., 0]; bands = np.abs((T / 11) % 1 - .5) * 2
        a = colormaps['viridis'](np.clip(T / T[on].max(), 0, 1))[..., :3] * (.45 + .55 * bands[..., None]); b = colormaps['magma'](np.clip(f[..., 4] / 2, 0, 1))[..., :3]; c = colormaps['cividis'](np.clip(f[..., 5] / 6, 0, 1))[..., :3]
        for q in (a, b, c): sheets.append(np.where((on & (f[..., 1] > 0))[..., None], q, np.where(on[..., None], .75, .12)))
    keep(Image.fromarray((np.concatenate([np.concatenate(sheets[:3]), np.concatenate(sheets[3:])], 1) * 255).astype('u1')), 'surf-fields')
    x, z, n, step = 1560., 2080., 520, 2.2; seas = {'low': -85.8, 'middle': -82.6}; tide = 'middle'; bed_y = bed_under(x, z, step, n, n); times = [200 + k * 1.5 for k in range(12)]; F, f = surf_data(tide, x, z, step, n, n, times)
    sheet = Image.new('RGB', (4 * n + 18, 3 * n + 12))
    for k in range(12): im = Image.fromarray(film(sea_colour(F[k], f, bed_y, seas[tide], step, x, z) * 2.3)); sheet.paste(im, (k % 4 * (n + 6), k // 4 * (n + 6)))
    keep(sheet, 'surf-corbiere-plan')
    # One oblique, from sixty metres up over the water south of the lighthouse, by marching down the height field.
    x, z, step, nx, nz = 1500., 1700., 1.25, 1100, 1100; bed_y = bed_under(x, z, step, nx, nz); F, f = surf_data(tide, x, z, step, nx, nz, [206.]); C = sea_colour(F[0], f, bed_y, seas[tide], step, x, z); top = np.maximum(bed_y, seas[tide] + F[0][..., 0]).astype('f4')
    top += grain(nx, nz, step, x, z, 9., 41, 4.) * np.clip((bed_y - seas[tide]) / 3, 0, 1) * 1.2; W, H = 1400, 700; out = np.zeros((H, W, 3)); cam = np.array([2330., seas[tide] + 62, 3040.]); to = np.array([2190., seas[tide] + 4, 2560.]) - cam; to /= np.linalg.norm(to); R = np.cross(to, [0, 1, 0]); R /= np.linalg.norm(R)
    oblique(top, C.astype('f8'), x, z, step, seas[tide], cam, R, np.cross(R, to), to, math.tan(math.radians(25)), W, H, out); keep(Image.fromarray(film(out * 1.9)), 'surf-corbiere-oblique')

@njit(cache=True, parallel=True)
def oblique(top, C, x0, z0, step, sea, cam, right, up, ahead, tan, W, H, out):
    f = H / 2 / tan
    for j in prange(H):
        c = np.zeros(3)
        for i in range(W):
            for s in range(4):
                a = (i + (s % 2 + .5) / 2 - W / 2) / f; b = (H / 2 - j - (s // 2 + .5) / 2) / f; v = ahead + a * right + b * up; v /= math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2); sky(v[0], max(v[1], 0.), v[2], 0., c); t = 30.; last = t
                while t < 2600:
                    p = cam + v * t; u, w = (p[0] - x0) / step, (p[2] - z0) / step; inside = 0 <= u < C.shape[1] - 1 and 0 <= w < C.shape[0] - 1
                    g = top[int(w), int(u)] if inside else sea
                    if p[1] <= g:
                        for _ in range(6):
                            m = (last + t) / 2; p = cam + v * m; u, w = (p[0] - x0) / step, (p[2] - z0) / step; inside = 0 <= u < C.shape[1] - 1 and 0 <= w < C.shape[0] - 1; g = top[int(w), int(u)] if inside else sea
                            if p[1] <= g: t = m
                            else: last = m
                        r = np.zeros(3); sky(v[0], abs(v[1]) + .12, v[2], .6, r); k = .02 + .98 * (1 - min(1., abs(v[1]) + .10)) ** 5
                        for e in range(3):
                            base = C[int(w), int(u), e] if inside else (.03, .055, .065)[e]; F = k * (1 - min(1., base * 3)); q = base * (1 - F) + r[e] * F; h = 1 - math.exp(-t / 3800); c[e] = q + ((.115, .125, .145)[e] - q) * h
                        break
                    last = t; t += max(.5, min(12., (p[1] - max(g, sea)) * .5 + .4)) if v[1] < .15 else 1e4
                for e in range(3): out[j, i, e] += c[e] / 4

SKY, GROUND, SLOT, FIRE = np.array([.21, .26, .34]), np.array([.03, .03, .028]), np.array([2.1, 1.15, .50]), np.array([1., .36, .075])

@njit(cache=True, parallel=True)
def puff(img, A, B, N, cx, cy, rad, long, floor, spin, mirror, col, row, thick, wear, deep, light, dark, fire, back=-1e9, ahead=1e9):
    """One lit puff over the picture. `light` is a colour for each of the six stored sides. `back` and `ahead` are how far
    from the centre along the long side, in pixels, it may be drawn."""
    H, W = img.shape[:2]; c, s = math.cos(spin), math.sin(spin); r = rad * 1.45 * max(1., long)
    for y in prange(max(0, int(cy - r)), min(H, floor, int(cy + r) + 1)):
        t = np.zeros(8)
        for x in range(max(0, int(cx - r)), min(W, int(cx + r) + 1)):
            u, v = (x + .5 - cx) / rad, (cy - y - .5) / rad; p, q = u * c + v * s, (-u * s + v * c) / long
            if mirror: p = -p
            if abs(p) >= .985 or abs(q) >= .985 or not back <= q * long * rad <= ahead: continue
            fx, fy = (p + 1) / 2 * N - .5 + col * N, (1 - q) / 2 * N - .5 + row * N; i, j = int(fx), int(fy); a, b = fx - i, fy - j; t[:] = 0.
            for k in range(4):
                w = (a if k & 1 else 1 - a) * (b if k > 1 else 1 - b)
                for e in range(4): t[e] += w * A[j + (k >> 1), i + (k & 1), e]; t[4 + e] += w * B[j + (k >> 1), i + (k & 1), e]
            cover = 1 - math.exp(-thick * max(0., t[3] * t[3] * deep - wear * 1.6) * 1.4)
            if cover < .002: continue
            for e in range(3):
                lit = t[0] * light[0, e] + t[1] * light[1, e] + t[2] * light[2, e] + t[4] * light[3, e] + t[5] * light[4, e] + t[6] * light[5, e]
                heat = fire * t[7] ** 1.7; glow = heat * (1., .36, .075)[e] + max(0., heat - 6) * (0., .16, .06)[e]
                img[y, x, e] = img[y, x, e] * (1 - cover) + (lit * dark[e] + glow) * cover

def flight(got, A, B, N, deep, lights):
    """A missile's trail, one row a moment: all that is left of it with its widths drawn twelve times over, so that a gap
    shows, and beside that the last 60 m at the missile at true size."""
    PH, LEFT, RIGHT = 110, 1000, 360; rows = []
    for q, head in zip(got['missile'], got['head']):
        row = np.zeros((PH, LEFT + RIGHT + 6, 3)); row[:] = [.10, .12, .15]
        ends = [p['x'] + s * abs(p['axis'][0]) * p['stretch'] * p['size'] * .7 for p in q for s in (-1, 1)] or [0]
        lo, hi = min(ends), max(ends); lo = min(lo, hi - 600)
        for panel, m, x0, wider in ((row[:, :LEFT], (LEFT - 40) / (hi - lo), lo - 20 * (hi - lo) / (LEFT - 40), 12.), (row[:, LEFT + 6:], RIGHT / 60, head[0] - 48, 1.)):
            # Each panel is centred on the middle height of what it shows.
            base = head[1] if wider == 1 else (min(p['y'] for p in q) + max(p['y'] for p in q)) / 2 if q else 0.
            for p in q:
                ax, ay = p['axis'][0], p['axis'][1]; seen = math.hypot(ax, ay); long = p['stretch'] * seen; k = p['shape']; rad = p['size'] * m * wider
                puff(panel, A, B, N, (p['x'] - x0) * m, PH / 2 - (p['y'] - base) * m, rad, max(1., long / wider), 9999, p['spin'], p['mirror'], k % 4, k // 4, p['thick'], p['wear'], deep, lights(p), np.array(p['dark']), p['fire'], p['ends'][0] * seen * m, p['ends'][1] * seen * m)
        row[:, LEFT:LEFT + 6] = 0; rows.append(row); rows.append(np.zeros((3, LEFT + RIGHT + 6, 3)))
    return np.concatenate(rows)

def smoke():
    info = json.load(open(f'{HOME}/smoke.json')); N = info['sizes']['full']['cell']; A, B = (np.asarray(Image.open(f'{HOME}/smoke/{f}.webp').convert('RGBA'), 'f4').astype('f8') / 255 for f in 'ab')
    times = dict(fuel=[.05, .2, .5, 1, 2, 3.5, 5, 7], soil=[.03, .15, .4, .8, 1.4, 2.2, 3.4, 5], masonry=[.03, .15, .4, .9, 1.8, 3, 4.6, 6.6], gun=[.02, .06, .12, .22, .4, .6, .9, 1.3], missile=[.05, .5, 1.5, 3, 5, 6.3, 8, 9.5], water=[.05, .2, .5, 1, 1.7, 2.5, 3.6, 5])
    call = lambda share: json.loads(subprocess.run(['node', f'{TOOLS}/shared_ground_puffs.mjs', json.dumps(times), str(share)], capture_output=True, text=True, check=True).stdout)
    got = call(1); w = got['shares']; lights = lambda q: sum(np.array(q[k])[:, None] * c for k, c in (('slot', SLOT), ('up', SKY * 1.0), ('down', GROUND))) + SKY * np.array([.18, .18, .1, .05, .12, .22])[:, None]
    # Every shape on its own: under the sky and the slot, and once more with a fire inside.
    S = 300; sheet = np.zeros((6 * S + 10, 4 * S, 3)); sheet[:] = np.array([.075, .082, .098])
    for k in range(12):
        for f in range(2):
            c, r = k % 4, k // 4 + 3 * f; kind = info['shapes'][k]['name']; dark = np.array([.05, .046, .044]) if k < 5 else np.array([.18, .14, .10]) if k < 7 else np.array([.38, .35, .31]) if k < 9 else np.array([.58, .61, .63])
            puff(sheet, A, B, N, (c + .5) * S, (r + .5) * S + 10 * f, S * .5, 1., 9999, 0., False, k % 4, k // 4, 1.6, 0., info['deep'], lights(w), dark, 9. * f)
    keep(Image.fromarray(film(sheet * 1.5)), 'smoke-shapes')
    span = dict(fuel=(38, .08), soil=(27, .08), masonry=(37, .10), gun=(4.6, .10), water=(33, .07))
    for share, tag in ((1, ''), (.3, '-phone')):
        got = got if share == 1 else call(share); print(tag or 'desktop', {k: max(len(q) for q in v) for k, v in got.items() if k not in ('shares', 'head')})
        for name, list_ in times.items():
            if name == 'missile': keep(Image.fromarray(film(flight(got, A, B, N, info['deep'], lights) * 1.5)), f'blast-{name}{tag}'); continue
            wide, foot = span[name]; PW, PH = 330, 380; m = PW / wide; frames = []
            for q in got[name]:
                img = np.zeros((PH, PW, 3)); base = PH * (1 - foot); y = np.arange(PH)[:, None]; up = np.clip((base - y) / PH, 0, 1); img[:] = (np.array([.115, .135, .165]) * (1 - .35 * up) + np.array([.30, .17, .075]) * np.exp(-((up - .07) / .035) ** 2))[:, None, :].reshape(PH, 1, 3)
                img[int(base):] = [.030, .045, .055] if name == 'water' else [.040, .040, .026]
                heat = sum(p['fire'] * p['size'] ** 2 for p in q)
                for p in sorted(q, key=lambda p: p['z']):   # far ones first
                    x = PW / 2 + p['x'] * m; L = lights(p); near = heat - p['fire'] * p['size'] ** 2
                    # The blast's own fire lights the smoke round it from its foot.
                    d2 = p['x'] ** 2 + (p['y'] - 3) ** 2 + p['z'] ** 2 + 30; L = L + np.array(p['down'])[:, None] * FIRE * min(22., near * .30 / d2); k = p['shape']
                    puff(img, A, B, N, x, base - p['y'] * m, p['size'] * m, p['stretch'], int(base + 2 + p['z'] * .8), p['spin'], p['mirror'], k % 4, k // 4, p['thick'], p['wear'], info['deep'], L, np.array(p['dark']), p['fire'])
                frames.append(img)
            keep(Image.fromarray(film(np.concatenate([np.concatenate(frames[:4], 1), np.concatenate(frames[4:], 1)]) * 1.5)), f'blast-{name}{tag}')

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); set_num_threads(8)
    for job in sys.argv[1:] or ['plan', 'runway', 'surf', 'smoke']: globals()[job]()
