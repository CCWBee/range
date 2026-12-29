"""The two pictures a phone shows beside the game's sound: each aircraft from above, nose up.

Each is read at about 20 points across, so it is judged at 60 px against black. Four drawings of each aircraft are kept here:
the true plan taken from the game's own model, and three simplified outlines. PICK names the one that ships.

    python tools/card_art.py --write              writes assets/card/<aircraft>.png and src/card-art.js
    python tools/card_art.py --sheet out.png      all the drawings at 512 px (shown at half) and at 60 px, the picks marked

Needs Pillow; the true plans need numpy and scipy as well.
"""
import argparse
import base64
import io
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
import icon_planform  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SIDE = 512
BLUE = (33, 54, 94)        # a deep dusk blue
PALE = (234, 240, 248)
FILL = 0.92                # of the square, by the longer of length and span
SS = 4                     # drawn this many times larger and reduced
LEVELS = 16                # steps from the ground colour to the shape: smooth edges and a few KB
PICK = {'typhoon': 'C', 'wyvern': 'D'}

# Right halves as (x from the centre line, y from the nose), in any unit; each is mirrored and fitted to the square.
TYPHOON = {
    # Thicker wings and pods, the canards clear of the wing, one broad tail.
    'B': [(0, 0), (4, 6), (5.5, 20), (19, 31), (19, 37), (6.5, 34), (8, 43), (36, 73), (36, 69), (41, 69), (41, 87),
          (11, 86), (10, 97), (3, 97), (2, 100), (0, 100)],
    # The wing as wide as the square takes with square-cut tips, big canards, two broad nozzles with a deep cleft.
    'C': [(0, 0), (4.5, 7), (6.5, 19), (23, 33), (23, 40), (7.5, 37), (8.5, 45), (44, 77), (44, 88), (15, 88), (13.5, 99),
          (3.5, 99), (0, 89)],
    # A dart: canards and delta only, straight lines.
    'D': [(0, 0), (7, 20), (7, 24), (23, 38), (23, 43), (8, 41), (8, 47), (46, 90), (10, 90), (10, 100), (0, 100)],
}


def smooth(points, steps=10):
    """A rounded run through `points` (Catmull-Rom), ends included."""
    out = []
    for i in range(len(points) - 1):
        a, b, c, d = points[max(i - 1, 0)], points[i], points[i + 1], points[min(i + 2, len(points) - 1)]
        for k in range(steps):
            t = k / steps
            out.append(tuple(0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t
                                    + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t) for j in (0, 1)))
    out.append(points[-1])
    return out


def wyvern(nose, leading, tip, trailing, tail):
    """The Wyvern's right half: spinner and nose, the straight leading edge, the rounded tip and elliptical trailing
    edge, the slim rear fuselage and the rounded tailplane."""
    return nose + leading + smooth(tip) + smooth(trailing) + smooth(tail)


WYVERN = {
    # The true lines simplified, one square-ended blade across the nose.
    'B': [wyvern([(0, 0), (3, 2), (4.5, 8)], [(5, 27), (7.5, 33)], [(46, 37), (51, 40), (51.5, 44)],
                 [(51.5, 44), (46, 51), (30, 56), (8, 57)], [(6, 68), (5.5, 82), (21, 87), (23, 93), (18, 99), (0, 100)]),
          [(0, 6), (21, 7), (22, 9.5), (21, 12), (0, 13)]],
    # No blades: a broad nose, deep wings and a large tailplane.
    'C': [wyvern([(0, 0), (4, 2), (6.5, 9)], [(7, 26), (9, 32)], [(45, 36), (51, 40), (52, 45)],
                 [(52, 45), (45, 55), (28, 61), (9, 62)], [(7.5, 70), (6.5, 81), (23, 86), (26, 93), (20, 99), (0, 100)])],
    # Two tapered blades behind a spinner that stands ahead of them: the propeller is what says which aircraft it is.
    'D': [wyvern([(0, 0), (3.5, 3), (5.5, 10)], [(5.5, 29), (8.5, 35)], [(45, 39), (51, 42), (51.5, 46)],
                 [(51.5, 46), (45, 55), (28, 61), (9, 62)], [(6.5, 70), (6, 82), (20, 88), (22, 94), (17, 99), (0, 100)]),
          smooth([(0, 8.5), (6, 9), (15, 7), (23, 7.5), (31, 11), (23, 14.5), (15, 15), (6, 13), (0, 13.5)])],
}


def mask_of(halves, side):
    """The shape as an L image `side` square: each right half mirrored, all fitted together into FILL of the square."""
    points = [p for half in halves for p in half]
    half_span, top, bottom = max(x for x, _ in points), min(y for _, y in points), max(y for _, y in points)
    k = FILL * side / max(2 * half_span, bottom - top)
    at = lambda x, y: (side / 2 + x * k, side / 2 + (y - (top + bottom) / 2) * k)
    image = Image.new('L', (side, side), 0)
    draw = ImageDraw.Draw(image)
    for half in halves:
        draw.polygon([at(x, y) for x, y in half] + [at(-x, y) for x, y in reversed(half)], fill=255)
    return image


def plan_of(aircraft, side):
    """Drawing A: the true plan. The Typhoon's is the traced one the icon uses; the Wyvern's is filled from its model."""
    if aircraft == 'typhoon':
        points = icon_planform.icon_points()
        return mask_of([[(max(x - 16, 0), y) for x, y in points if x >= 16 - 1e-6]], side)
    import numpy as np
    shipped = icon_planform.AIRFRAME
    icon_planform.AIRFRAME = ['wyvern_body', 'wyvern_prop_front', 'wyvern_prop_rear', 'wyvern_rudder'] + [
        f'wyvern_{part}_{s}' for part in ('aileron', 'flap_in', 'flap_out', 'elevator') for s in 'lr']
    try:
        mask = icon_planform.fill_mask(icon_planform.load_parts())[0]
    finally:
        icon_planform.AIRFRAME = shipped
    full = Image.fromarray((mask * 255).astype(np.uint8))
    full = full.crop(full.getbbox())
    k = FILL * side / max(full.size)
    full = full.resize((round(full.width * k), round(full.height * k)), Image.LANCZOS)
    image = Image.new('L', (side, side), 0)
    image.paste(full, ((side - full.width) // 2, (side - full.height) // 2))
    return image


def picture(aircraft, drawing):
    """The finished square as a palette image."""
    if drawing == 'A':
        mask = plan_of(aircraft, SIDE * SS)
    else:
        halves = [TYPHOON[drawing]] if aircraft == 'typhoon' else WYVERN[drawing]
        mask = mask_of(halves, SIDE * SS)
    mask = mask.resize((SIDE, SIDE), Image.BOX).point(lambda v: round(v * (LEVELS - 1) / 255))
    image = Image.frombytes('P', mask.size, mask.tobytes())
    image.putpalette([round(a + (b - a) * i / (LEVELS - 1)) for i in range(LEVELS) for a, b in zip(BLUE, PALE)])
    return image


def png(image):
    out = io.BytesIO()
    image.save(out, 'PNG', optimize=True, bits=4)
    return out.getvalue()


def write():
    out = ROOT / 'assets/card'
    out.mkdir(parents=True, exist_ok=True)
    lines = ['// The picture shown beside the game\'s sound, one for each aircraft, as the page\'s policy lets it be handed over.',
             '// Written by tools/card_art.py from the same drawings as assets/card/; not edited by hand.', 'export const ART = {']
    for aircraft, drawing in PICK.items():
        data = png(picture(aircraft, drawing))
        (out / f'{aircraft}.png').write_bytes(data)
        lines.append(f"  {aircraft}: 'data:image/png;base64,{base64.b64encode(data).decode()}',")
        print(f'{aircraft}: drawing {drawing}, {len(data)} bytes')
    (ROOT / 'src/card-art.js').write_text('\n'.join(lines + ['};']) + '\n', encoding='utf-8', newline='\n')


def as_island(image, side):
    """The picture as small as the island has it: reduced, its corners rounded, on black."""
    small = image.convert('RGB').resize((side, side), Image.LANCZOS)
    round_mask = Image.new('L', (side * 4, side * 4), 0)
    ImageDraw.Draw(round_mask).rounded_rectangle((0, 0, side * 4 - 1, side * 4 - 1), radius=side * 4 * 0.22, fill=255)
    ground = Image.new('RGB', (side, side), (0, 0, 0))
    ground.paste(small, (0, 0), round_mask.resize((side, side), Image.LANCZOS))
    return ground


def sheet(path):
    cell, head = 560, 30
    canvas = Image.new('RGB', (cell * 4, (head + 256 + 16 + 240 + 24) * 2), (0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default(size=20)
    for row, aircraft in enumerate(PICK):
        top = row * (canvas.height // 2)
        for column, drawing in enumerate('ABCD'):
            x, image = column * cell + 16, picture(aircraft, drawing)
            picked = PICK[aircraft] == drawing
            draw.text((x, top + 6), f'{aircraft.upper()} {drawing}' + ('   < PICKED' if picked else ''), font=font,
                      fill=(120, 230, 140) if picked else (200, 200, 200))
            canvas.paste(image.convert('RGB').resize((256, 256), Image.LANCZOS), (x, top + head))
            canvas.paste(as_island(image, 60), (x + 300, top + head + 98))
            draw.text((x + 300, top + head + 170), '60 px', font=font, fill=(150, 150, 150))
            canvas.paste(as_island(image, 60).resize((240, 240), Image.NEAREST), (x, top + head + 272))
            if picked:
                draw.rectangle((column * cell + 6, top + 2, column * cell + cell - 10, top + canvas.height // 2 - 8),
                               outline=(120, 230, 140), width=3)
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    canvas.save(path)
    print(path)


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    args.add_argument('--write', action='store_true')
    args.add_argument('--sheet')
    got = args.parse_args()
    if got.write:
        write()
    if got.sheet:
        sheet(got.sheet)
