"""Lays each hold photographed by tools/qa_holds.mjs on one sheet, in order, with the time, the lens and the distance on each.

    python tools/hold_sheet.py DIR [--wide 480] [--across 5]
"""
import argparse, json, pathlib
from PIL import Image, ImageDraw

p = argparse.ArgumentParser(); p.add_argument('dir'); p.add_argument('--wide', type=int, default=480); p.add_argument('--across', type=int, default=5)
a = p.parse_args(); base = pathlib.Path(a.dir); report = json.loads((base / 'report.json').read_text())
for name, scene in report['scenes'].items():
    frames = [f for f in scene['frames'] if f.get('before')][-4:] + [f for f in scene['frames'] if not f.get('before')]
    tiles = []
    for f in frames:
        im = Image.open(base / f['file']); im = im.resize((a.wide, round(a.wide * im.height / im.width)), Image.LANCZOS); d = ImageDraw.Draw(im)
        said = 'before the hit' if f.get('before') else f"{f['t']} s   lens {f.get('fov')}   {f.get('metres')} m"
        d.rectangle((0, 0, 8 + d.textlength(said), 15), fill=(0, 0, 0)); d.text((4, 2), said, fill=(255, 255, 255)); tiles.append(im)
    h = tiles[0].height; rows = -(-len(tiles) // a.across); sheet = Image.new('RGB', (a.across * a.wide, rows * h))
    for i, im in enumerate(tiles): sheet.paste(im, (i % a.across * a.wide, i // a.across * h))
    sheet.save(base / f'sheet-{name}.jpg', quality=88); print(base / f'sheet-{name}.jpg')
