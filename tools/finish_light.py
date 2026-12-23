"""The light: the sky with its true range, that sky filtered for each roughness, its diffuse light and the split-sum table.

The cloud, its edge and the thin bars come from picture_sky, so both skies hold the same shapes. The light in it is worked
out again here as radiance, where 1.0 is the white of the old picture and nothing stops at it.

  sky.webp, sky_phone.webp   the panorama, each channel stored as its logarithm (see light.json)
  light.bin.gz               six faces of a cube for each roughness as shared-exponent words, then the split-sum table
  light.json                 what the numbers mean, the nine harmonics and the measured range

Run: python tools/finish_light.py [--sky 8192] [--work DIR] [--keep]    --keep reuses DIR/sky.npy and filters it again
     python tools/finish_light.py --look DIR [width]                    a small sky and its tone-mapped views only
     python tools/finish_light.py --painted rebuild/picture/data/sky.webp     the sky a picture build already draws, given back
                                                                        its range: no marching, and the same look"""
import argparse, gzip, json, sys, time
from pathlib import Path
import cv2
import numpy as np
from numba import njit, prange, set_num_threads
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parent))
from picture_noise import fbm3, n2, n3, sst
from picture_sky import BASE, TOP, bump, field, slot

OUT = Path(__file__).resolve().parents[1] / 'rebuild/shared/finish/light'
STEPS = 130
LOW, STOPS = 0.04, 6.75                                 # darkest value kept, and how many doublings above it
ROUGH = [0.2 * 5 ** (k / 4) for k in range(5)]          # roughness of each cube level, even steps of its logarithm
FACE = 128                                              # width of the first; each level after is half
TABLE = 64
SOIL = np.array([0.055, 0.052, 0.045]); WET, GROUND_LOBE = 0.45, 0.09       # the ground under everything: its colour, how much of it is a film of water and how rough that film is

# ---- the sky --------------------------------------------------------------------------------------------------------
# Radiance by elevation in degrees: the clear air in the opening, and the same air where the deck has it covered.
CLEAR = np.array([[-0.5, .30, .245, .25], [0.35, .62, .40, .30], [1.1, 2.0, .98, .52], [2.2, 3.0, 1.62, .92], [3.8, 2.5, 1.66, 1.14],
                  [7.0, 1.25, 1.14, 1.0], [14, .46, .56, .68], [30, .25, .34, .47], [90, .16, .23, .35]], np.float64)
DULL = np.array([[-0.5, .098, .127, .172], [0.35, .103, .134, .182], [1.1, .113, .147, .20], [2.2, .138, .175, .235], [3.8, .165, .205, .27],
                 [7.0, .19, .235, .305], [14, .195, .25, .33], [30, .17, .235, .33], [90, .13, .19, .29]], np.float64)

@njit(cache=True)
def gold(az):
    """How much of the opening's light stands on a heading. The brightest lies to the right of the runway and out to the west."""
    return min(1.0, .04 * bump(az, -40, 78) + .84 * bump(az, 24, 27) + .84 * bump(az, -97, 25))

@njit(cache=True)
def clear_air(e, az, w):
    i = 0
    while i < 7 and e > CLEAR[i + 1, 0]: i += 1
    f = min(1.0, max(0.0, (e - CLEAR[i, 0]) / (CLEAR[i + 1, 0] - CLEAR[i, 0])))
    out = np.zeros(3)
    for q in range(3):
        a = CLEAR[i, q + 1] + (CLEAR[i + 1, q + 1] - CLEAR[i, q + 1]) * f; b = DULL[i, q + 1] + (DULL[i + 1, q + 1] - DULL[i, q + 1]) * f
        out[q] = b + (a - b) * w
    ra = np.radians(az)
    bar = fbm3(5.2 * np.cos(ra), e * 2.6, 5.2 * np.sin(ra), 31, 8.0, 0.58) + 0.5 * n3(1.9 * np.cos(ra), e * .8, 1.9 * np.sin(ra), 33)
    m = sst(0.02, 0.85, bar) * sst(0.2, 1.1, e) * (1 - sst(4, 9, e)) * 0.80
    out[0] += (.19 + .30 * w - out[0]) * m; out[1] += (.20 + .13 * w - out[1]) * m; out[2] += (.25 + .02 * w - out[2]) * m
    return out

@njit(cache=True, parallel=True, fastmath=True)
def march(W, H, img):
    for j in prange(H):
        e = 90 * ((j + 0.5) / H) ** 1.4
        se = np.sin(np.radians(e)); ce = np.cos(np.radians(e)); de = np.radians(90 * 1.4 * ((j + 0.5) / H) ** 0.4 / H)
        for i in range(W):
            az = (i + 0.5) / W * 360; sa = np.sin(np.radians(az)); ca = np.cos(np.radians(az))
            open_, glow = slot(az); w = gold(az)
            turn = sst(162, 198, az) * (1 - sst(288, 342, az))
            far = 150000 * (1 - open_) + (30500 + 7000 * n2(3 + 2.6 * sa, 3 + 2.6 * ca, 41) - 5000 * glow) * open_
            bg = clear_air(e, az, w)
            t0 = BASE / se; t1 = min(TOP / se, 90000.0); T = 1.0; hid = cr = cg = cb = 0.0
            if t0 < 90000.0:
                foot = max(t0 * de / max(se, 0.15) * 0.8, t0 * 6.283 / W); octs = min(10.0, max(2.0, np.log2(1500 / (1.6 * foot))))
                if t1 - t0 > 16000: t1 = t0 + 16000 + (t1 - t0 - 16000) * 0.35
                dt = (t1 - t0) / STEPS; jit = (np.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1.0
                for k in range(STEPS):
                    t = t0 + (k + jit) * dt; x = t * ce * sa; z = -t * ce * ca; y = t * se
                    # Scraps torn off past the edge of the deck do not hang in the opening.
                    past = 1 - sst(.97, 1.04, t * ce / far)
                    d = field(x, y, z, octs, far) * past if past > 0 else 0.0
                    if d <= 0.003: continue
                    a = 1 - np.exp(-d * dt * 0.0105)
                    if T * a < .0015: hid += T * a; T *= 1 - a; continue
                    up = field(x, y + 140, z, 3.0, far) * 140 + field(x, y + 380, z, 2.0, far) * 300
                    side = 0.0
                    if turn < 1: side += (1 - turn) * (field(x + 205, y - 30, z - 257, 3.0, far) * 330 + field(x + 744, y - 80, z - 936, 2.0, far) * 900)
                    if turn > 0: side += turn * (field(x - 320, y - 30, z + 66, 3.0, far) * 330 + field(x - 1164, y - 80, z + 240, 2.0, far) * 900)
                    hgt = (y - BASE) / (TOP - BASE)
                    # Daylight through the cloud above, light from the opening along its base, and what the ground sends back.
                    above = np.exp(-up * 0.0135); thin = (0.40 + 0.60 * np.exp(-d * 5))
                    along = np.exp(-side * 0.0085) * (0.010 + np.exp(-max(0.0, far - t * ce) / 6000)) * (.05 + w)
                    r = .036 + .022 * hgt + .230 * above * thin + 1.05 * along
                    g = .049 + .028 * hgt + .270 * above * thin + .64 * along
                    b = .077 + .036 * hgt + .335 * above * thin + .40 * along
                    f = 1 - np.exp(-t / 46000)
                    r += (.100 + .24 * w - r) * f; g += (.130 + .12 * w - g) * f; b += (.178 + .03 * w - b) * f
                    cr += T * a * r; cg += T * a * g; cb += T * a * b; T *= 1 - a
                    if T < 0.01: break
            # Steps too thin to be worth lighting take the mean of the ones that were lit.
            if hid > 0 and T < .999: k = 1 + hid / max(.02, 1 - T - hid); cr *= k; cg *= k; cb *= k
            img[j, i, 0] = cr + T * bg[0]; img[j, i, 1] = cg + T * bg[1]; img[j, i, 2] = cb + T * bg[2]

def make_sky(W):
    img = np.zeros((W // 4, W, 3), np.float32); t = time.time(); march(W, W // 4, img)
    print(f'sky {W} in {time.time() - t:.0f} s, {img.min():.3f} to {img.max():.3f}'); return img

HOLD = .55                                              # where the frame's tone curve leaves the old one (frame/maths.js)

def painted(file):
    """Radiance that the new tone curve shows as the colour the painted sky has under the old one. The old curve stopped at
    white and the new one bends towards it, so only what is bright changes, and that by as much as it had been held down."""
    code = np.asarray(Image.open(file).convert('RGB'))
    press = lambda c: (c * 1.05) * (1 + c * 1.05 * .12) / (1 + c * 1.05 * .24)
    want = press((np.arange(256) / 255.) ** 2.2); bent = np.where(want < HOLD, want, HOLD - (1 - HOLD) * np.log(1 - (np.minimum(want, .985) - HOLD) / (1 - HOLD)))
    fine = np.linspace(0, 12, 400001); return np.interp(bent, press(fine), fine).astype('f4')[code]

def look(sky, folder):
    """The sky as a picture build would show it: straight from the camera for the headings the game is framed on."""
    folder.mkdir(parents=True, exist_ok=True); H, W = sky.shape[:2]
    def show(c):
        c = c * 1.12; c = c * (1 + c / 36) / (1 + c); c = np.minimum(1, c) ** (1 / 2.2); c = c + (c * c * (3 - 2 * c) - c) * .42
        return Image.fromarray((c * 255 + .5).clip(0, 255).astype('u1'))
    show(cv2.resize(sky[::-1], (2048, 512), interpolation=cv2.INTER_AREA)).save(folder / 'whole.png')
    for name, heading, tilt in (('takeoff', -2, -3.4), ('ramp', 0, -9.8), ('west', -96, -10), ('east', 90, 5), ('up', 0, 30)):
        w, h = 1280, 720; f = h / 2 / np.tan(np.radians(25)); x, y = np.meshgrid(np.arange(w) - w / 2 + .5, h / 2 - .5 - np.arange(h)); t = np.radians(tilt)
        d = np.stack([x, y * np.cos(t) + f * np.sin(t), y * np.sin(t) - f * np.cos(t)], -1); d /= np.linalg.norm(d, axis=-1, keepdims=True)
        az = np.degrees(np.arctan2(d[..., 0], -d[..., 2])) + heading; el = np.degrees(np.arcsin(d[..., 1]))
        c = cv2.remap(sky, ((az % 360) / 360 * W - .5).astype('f4'), ((np.maximum(el, 0) / 90) ** (1 / 1.4) * H - .5).astype('f4'), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        show(np.where(el[..., None] < 0, .03, c)).save(folder / f'{name}.png')

# ---- the whole sphere as a cube, in the order and turn the graphics card reads its faces ----------------------------
def face_directions(n):
    a = (np.arange(n) + .5) / n * 2 - 1; s, t = np.meshgrid(a, a); one = np.ones_like(s)
    d = np.stack([np.stack(q, -1) for q in ((one, -t, -s), (-one, -t, s), (s, one, t), (s, -one, -t), (s, -t, one), (-s, -t, -one))])
    e = np.arange(n + 1) / n * 2 - 1; x, y = np.meshgrid(e, e); c = np.arctan2(x * y, np.sqrt(x * x + y * y + 1))
    size = c[1:, 1:] - c[:-1, 1:] - c[1:, :-1] + c[:-1, :-1]
    return d / np.linalg.norm(d, axis=-1, keepdims=True), np.broadcast_to(size, (6, n, n))

def panorama(sky, d):
    H, W = sky.shape[:2]; az = np.arctan2(d[..., 0], -d[..., 2]) / (2 * np.pi) % 1; v = (np.degrees(np.arcsin(np.clip(d[..., 1], 0, 1))) / 90) ** (1 / 1.4)
    wide = np.concatenate([sky[:, -2:], sky, sky[:, :2]], 1); x = (az * W + 1.5).astype('f4'); y = np.clip(v * H - .5, 0, H - 1).astype('f4')
    return cv2.remap(wide, x, y, cv2.INTER_LINEAR)

def sky_cube(sky, n):
    """The upper half only, each texel the mean of what it covers."""
    k = max(1, 1024 // n); d, _ = face_directions(n * k); out = np.zeros((6, n, n, 3))
    for f in range(6): out[f] = (panorama(sky, d[f]) * (d[f][..., 1:2] > 0)).reshape(n, k, n, k, 3).mean((1, 3))
    return out

@njit(cache=True, parallel=True, fastmath=True)
def lobe(targets, dirs, light, size, alpha):
    """Each target's light through the GGX lobe seen straight on, shadowing and all: every texel of the source is weighed, none are sampled."""
    out = np.zeros((len(targets), 3)); a2 = alpha * alpha
    for i in prange(len(targets)):
        n0, n1, n2_ = targets[i]; w = r = g = b = 0.0
        for j in range(len(dirs)):
            c = n0 * dirs[j, 0] + n1 * dirs[j, 1] + n2_ * dirs[j, 2]
            if c <= 0: continue
            q = (1 + c) * .5 * (a2 - 1) + 1; k = c * size[j] / (q * q * (c + np.sqrt(c * c * (1 - a2) + a2)))
            w += k; r += k * light[j, 0]; g += k * light[j, 1]; b += k * light[j, 2]
        out[i, 0] = r / w; out[i, 1] = g / w; out[i, 2] = b / w
    return out

def flat(cube):
    d, s = face_directions(cube.shape[1]); return d.reshape(-1, 3).copy(), cube.reshape(-1, 3).astype('f8').copy(), s.reshape(-1).copy()

def fresnel(c, n=1.333):
    t = np.sqrt(1 - (1 - c * c) / (n * n)); return .5 * (((c - n * t) / (c + n * t)) ** 2 + ((t - n * c) / (t + n * c)) ** 2)

def halved(cube, n):
    k = cube.shape[1] // n; return cube.reshape(6, n, k, n, k, 3).mean((2, 4))

def with_ground(cube):
    """Below the horizon: dark ground lit by this sky, under a broken film of water that mirrors it."""
    d, c, s = flat(cube); fallen = (c * (np.maximum(d[:, 1], 0) * s)[:, None]).sum(0) / np.pi; out = cube.copy(); ds, cs, ss = flat(halved(cube, 64))
    low = d[:, 1] <= 0; m = d[low] * [1, -1, 1]; m[:, 1] = np.maximum(m[:, 1], .004); m /= np.linalg.norm(m, axis=1, keepdims=True); up = ds[:, 1] > 0
    mirror = lobe(m, ds[up].copy(), cs[up].copy(), ss[up].copy(), GROUND_LOBE)
    out.reshape(-1, 3)[low] = SOIL * fallen * (1 - WET * .5) + WET * fresnel(m[:, 1])[:, None] * mirror
    return out, fallen

def make_lobes(cube):
    out = []
    for i, r in enumerate(ROUGH):
        n = FACE >> i; t = time.time(); d, _ = face_directions(n)
        out.append(lobe(d.reshape(-1, 3).copy(), *flat(halved(cube, min(cube.shape[1], max(64, n * 2)))), r * r).reshape(6, n, n, 3)); print(f'roughness {r:.3f}, {n} wide, {time.time() - t:.0f} s')
    return out

def basis(d):
    x, y, z = d[..., 0], d[..., 1], d[..., 2]
    return np.stack([np.full_like(x, .282095), .488603 * y, .488603 * z, .488603 * x, 1.092548 * x * y, 1.092548 * y * z, .315392 * (3 * z * z - 1), 1.092548 * x * z, .546274 * (x * x - y * y)], -1)

def make_harmonics(cube):
    """Light falling on a surface that faces a direction, divided by pi: multiply by the base colour and that is what it sends out."""
    d, c, s = flat(cube); return (basis(d) * s[:, None]).T @ c * np.array([1] + [2 / 3] * 3 + [1 / 4] * 5)[:, None]

@njit(cache=True, parallel=True)
def make_table(n, count):
    """Rows by roughness, columns by the cosine of the view. A * F0 + B is what the lobe sends back under an even sky."""
    out = np.zeros((n, n, 2))
    for j in prange(n):
        a = max(((j + .5) / n) ** 2, 1e-4); a2 = a * a
        for i in range(n):
            nv = (i + .5) / n; vx = np.sqrt(1 - nv * nv); A = B = 0.0
            for k in range(count):
                u = (k + .5) / count; v = (k * 0.6180339887498949) % 1.0
                ct = np.sqrt((1 - u) / (1 + (a2 - 1) * u)); hx = np.sqrt(1 - ct * ct) * np.cos(6.283185307 * v)
                vh = vx * hx + nv * ct; nl = 2 * vh * ct - nv
                if nl <= 0 or vh <= 0: continue
                vis = 2 * nl / (nl * np.sqrt(nv * nv * (1 - a2) + a2) + nv * np.sqrt(nl * nl * (1 - a2) + a2)) * vh / ct
                f = (1 - vh) ** 5; A += (1 - f) * vis; B += f * vis
            out[j, i, 0] = A / count; out[j, i, 1] = B / count
    return out

# ---- the files --------------------------------------------------------------------------------------------------------
def shared_exponent(c):
    """Three colours in one word: nine bits each and five for the power of two they share."""
    e = np.clip(np.floor(np.log2(np.maximum(c.max(-1), 1e-9))) + 16, 0, 31); m = np.round(c / np.exp2(e - 24)[..., None])
    e = np.where(m.max(-1) >= 512, e + 1, e); m = np.round(c / np.exp2(e - 24)[..., None]).astype(np.uint32)
    return m[..., 0] | m[..., 1] << 9 | m[..., 2] << 18 | e.astype(np.uint32) << 27

def store_sky(sky, name):
    code = (np.log2(np.maximum(sky, LOW) / LOW) / STOPS).clip(0, 1); noise = np.random.default_rng(1).random(sky.shape[:2])[..., None]
    Image.fromarray(np.minimum(255, code * 255 + noise).astype('u1')).save(OUT / name, quality=96, method=6)
    back = LOW * np.exp2(np.asarray(Image.open(OUT / name).convert('RGB')) / 255 * STOPS); off = np.abs(np.log(back / np.maximum(sky, LOW)))
    print(name, (OUT / name).stat().st_size, 'bytes, off by', np.round(np.percentile(off, [50, 95, 99.9]) * 100, 1), 'per cent')

def build(sky):
    OUT.mkdir(parents=True, exist_ok=True); W = sky.shape[1]; grey = np.array([.2126, .7152, .0722])
    store_sky(sky, 'sky.webp'); store_sky(cv2.resize(sky, (4096, 1024), interpolation=cv2.INTER_AREA) if W > 4096 else sky, 'sky_phone.webp')
    cube, fallen = with_ground(sky_cube(sky, 256)); lobes = make_lobes(cube); sh = make_harmonics(cube); table = make_table(TABLE, 4096)
    words = np.concatenate([shared_exponent(q).reshape(-1) for q in lobes]).astype('<u4'); half = table.astype('<f2').reshape(-1)
    raw = words.view('u1').reshape(-1, 4).T.tobytes() + half.view('u1').reshape(-1, 2).T.tobytes()
    (OUT / 'light.bin.gz').write_bytes(gzip.compress(raw, 9, mtime=0))
    d, c, s = flat(halved(cube, 64)); lum = c @ grey; deck = float(np.median(lum[d[:, 1] > np.sin(np.radians(20))])); peak = float(np.percentile(sky.reshape(-1, 3) @ grey, 99.9))
    n = face_directions(16)[0].reshape(-1, 3); true = np.maximum(n @ d.T, 0) @ (c * s[:, None]) / np.pi; got = basis(n) @ sh
    facts = {'sky': {'low': LOW, 'stops': STOPS, 'wide': W, 'phone': min(W, 4096)}, 'face': FACE, 'rough': [round(r, 5) for r in ROUGH], 'table': TABLE, 'ground': {'soil': SOIL.tolist(), 'wet': WET, 'lobe': GROUND_LOBE}, 'harmonics': np.round(sh, 6).tolist(),
             'measured': {'deck': round(deck, 4), 'opening': round(peak, 3), 'ratio': round(peak / deck, 1), 'onFlatGround': np.round(fallen, 4).tolist(),
                          'harmonicsLeast': round(float(got.min()), 4), 'harmonicsWorst': round(float(np.abs(got - true).max() / true.mean()), 4)}}
    with open(OUT / 'light.json', 'w', newline='') as f: print(json.dumps(facts, separators=(',', ':')), file=f)
    print(json.dumps(facts['measured'])); print('light.bin.gz', (OUT / 'light.bin.gz').stat().st_size)

if __name__ == '__main__':
    p = argparse.ArgumentParser(); p.add_argument('--sky', type=int, default=8192); p.add_argument('--work', type=Path, default=OUT.parents[3] / 'out/finish/light')
    p.add_argument('--keep', action='store_true'); p.add_argument('--look', nargs='+'); p.add_argument('--painted', type=Path); a = p.parse_args(); set_num_threads(6)
    if a.look: look(make_sky(int(a.look[1]) if len(a.look) > 1 else 2048), Path(a.look[0]))
    else:
        a.work.mkdir(parents=True, exist_ok=True); kept = a.work / 'sky.npy'
        if a.painted: sky = painted(a.painted); np.save(kept, sky)
        elif a.keep and kept.exists(): sky = np.load(kept)
        else: sky = make_sky(a.sky); np.save(kept, sky)
        look(sky, a.work / 'look'); build(sky)
