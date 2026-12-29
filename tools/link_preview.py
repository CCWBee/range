"""The link preview and the thumbnail from a film of tools/film.mjs: closes the film on itself, sets the title on it and saves the frames.

    python tools/link_preview.py FILM_DIR OUT_DIR [--fps 30] [--fade 1]

FILM_DIR holds frame_0001.jpg onwards. Its first second is laid under its last, so that the last frame leads into the first with no cut.
OUT_DIR gets frames/frame_0001.png onwards at 1200 x 630 for the encoder, poster.png at the film's own size, thumb.jpg at 1400 x 788,
and the step over the seam against the steps between neighbours. The title is the game's own lettering.
"""
import argparse
import io
from pathlib import Path

import numpy as np
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent


def lettering():
    font = TTFont(ROOT / 'assets/fonts/BarlowCondensed-Regular.woff2')
    font.flavor = None
    data = io.BytesIO()
    font.save(data)
    return data.getvalue()


def title(size, font, text='RANGE'):
    """The title as the game's first screen sets it, on clear ground, drawn at three times and brought down."""
    w, h = size
    k = 3
    px, x, y = round(h * .15 * k), round(h * .085 * k), round(h * .06 * k)
    f = ImageFont.truetype(io.BytesIO(font), px)
    layer = Image.new('L', (w * k, h * k), 0)
    d = ImageDraw.Draw(layer)
    for ch in text:
        d.text((x, y), ch, font=f, fill=255)
        x += d.textlength(ch, font=f) + .22 * px
    return layer.resize(size, Image.LANCZOS)


def lettered(im, mask):
    return Image.composite(Image.new('RGB', im.size, (238, 243, 246)), im, mask)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('film', type=Path)
    ap.add_argument('out', type=Path)
    ap.add_argument('--fps', type=int, default=30)
    ap.add_argument('--fade', type=float, default=1)
    a = ap.parse_args()
    film = sorted(a.film.glob('frame_*.jpg'))
    k = round(a.fade * a.fps)
    n = len(film) - k
    assert n > 3 * k, 'the film is too short to close'
    (a.out / 'frames').mkdir(parents=True, exist_ok=True)
    font, small, masks = lettering(), (1200, 630), {}
    load = lambda i, size=None: (lambda m: m if size is None else m.resize(size, Image.LANCZOS))(Image.open(film[i]).convert('RGB'))
    seen = []
    for i in range(n):
        im = load(i + k, small)
        j = i - (n - k)
        if j >= 0:
            x = (j + 1) / (k + 1)
            im = Image.blend(im, load(j, small), x * x * (3 - 2 * x))
        mask = masks.setdefault(small, title(small, font))
        im = lettered(im, mask)
        im.save(a.out / 'frames' / f'frame_{i + 1:04d}.png', compress_level=1)
        seen.append(np.asarray(im.convert('L').resize((600, 315)), dtype=np.float32))
    steps = [float(np.abs(seen[(i + 1) % n] - seen[i]).mean()) for i in range(n)]
    print(f'{n} frames; the seam {steps[-1]:.2f} against {np.mean(steps[:-1]):.2f} between neighbours, the most {max(steps):.2f}')
    first = load(k)
    lettered(first, title(first.size, font)).save(a.out / 'poster.png')
    w, h = first.size
    cut = round(h * 1400 / 788)
    # The aircraft stands right of the middle, so the thumbnail gives up a little of the left.
    left = round((w - cut) * .75)
    first.crop((left, 0, left + cut, h)).resize((1400, 788), Image.LANCZOS).save(a.out / 'thumb-plain.png')
    thumb = Image.open(a.out / 'thumb-plain.png')
    lettered(thumb, title(thumb.size, font)).save(a.out / 'thumb.jpg', quality=85, progressive=True)


if __name__ == '__main__':
    main()
