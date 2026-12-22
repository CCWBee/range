"""Perspective looks at the baked panorama, to judge it without a browser.
Run: python tools/picture_skyview.py PANO.npy OUT.png"""
import sys, numpy as np, cv2
a = np.load(sys.argv[1]); H, W = a.shape[:2]
def view(head, pitch, fov=50, w=960, h=540):
    f = h / 2 / np.tan(np.radians(fov / 2)); x, y = np.meshgrid(np.arange(w) - w / 2 + .5, h / 2 - np.arange(h) - .5)
    p = np.radians(pitch); fy, fz = y * np.cos(p) + f * np.sin(p), f * np.cos(p) - y * np.sin(p)
    az = (np.degrees(np.arctan2(x, fz)) + head) % 360; el = np.degrees(np.arctan2(fy, np.hypot(x, fz)))
    v = np.clip(el / 90, 0, 1) ** (1 / 1.4) * H - .5; u = az / 360 * W - .5
    im = cv2.remap(np.concatenate([a, a[:, :2]], 1), u.astype('f4') % W, v.astype('f4'), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    im[el < 0] = (60, 66, 74); return im
rows = [[(0, 5), (-90, 5)], [(0, 14), (20, 3)], [(180, 5), (90, 20)]]
cv2.imwrite(sys.argv[2], cv2.cvtColor(np.vstack([np.hstack([view(*v) for v in r]) for r in rows]).clip(0, 255).astype('u1'), cv2.COLOR_RGB2BGR))
