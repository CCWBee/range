"""Takes the small round scraps of cloud out of the bright slot of a baked sky, keeps its long bars, and writes both
sizes. Run: python tools/picture_skytidy.py SKY.npy OUTDIR"""
import sys, numpy as np, cv2
from scipy import ndimage as nd
from PIL import Image
a = np.load(sys.argv[1]).astype('f4'); H, W = a.shape[:2]; n = int((8 / 90) ** (1 / 1.4) * H); c = np.concatenate([a[:n, -512:], a[:n], a[:n, :512]], 1); l = c @ np.array([.25, .6, .15], 'f4')
slot = nd.gaussian_filter(c[..., 0] - c[..., 2], 14) > 6                       # warmer than the deck
ground = nd.percentile_filter(l[::3, ::3], 70, size=(9, 61)); ground = cv2.resize(ground, (l.shape[1], n)); off = np.abs(l - ground) > 3.5
off = nd.binary_closing(off, iterations=2); lab, k = nd.label(off); mask = np.zeros_like(off)
for i, s in enumerate(nd.find_objects(lab)):
    h, w = s[0].stop - s[0].start, s[1].stop - s[1].start; m = lab[s] == i + 1
    if 5 < h < 90 and w < 130 and w / h < 3.2 and slot[s].mean() > .35: mask[s] |= m
for x, y, r in ((312, 192, 24), (720, 201, 22), (824, 184, 16)): mask |= np.hypot(np.arange(l.shape[1])[None] - 512 - x, np.arange(n)[:, None] - y) < r   # Three that touch the deck.
mask = nd.binary_dilation(mask, iterations=9); keep = (~mask).astype('f4')
blur = lambda q: cv2.GaussianBlur(q, (0, 0), sigmaX=34, sigmaY=4)
w = blur(keep)[..., None]; fill = blur(c * keep[..., None]) / np.maximum(w, 1e-3); soft = cv2.GaussianBlur(mask.astype('f4'), (0, 0), 4)[..., None]; soft = np.minimum(1, soft * 1.6)
c = c * (1 - soft) + fill * soft; a[:n] = c[:, 512:-512]; print('scraps', int(mask.sum()))
r = np.random.default_rng(1)
for name, b in (('sky.webp', a), ('sky_phone.webp', cv2.resize(a, (W // 2, H // 2), interpolation=cv2.INTER_AREA))): Image.fromarray((b + r.random(b.shape) - .5).clip(0, 255).astype('u1')).save(f'{sys.argv[2]}/{name}', quality=90, method=6)
Image.fromarray(a[:395][::-1].clip(0, 255).astype('u1')).save(sys.argv[2] + '/slot.png')
