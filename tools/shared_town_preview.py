"""Pictures of the shared town data, drawn offscreen for judging by eye.

    python tools/shared_town_preview.py [island] [sthelier] [bay] [districts] [bay900] [esplanade300] [landmarks]

Writes out/town/*.jpg. Plans have north near the top. The light in them comes out of the packed files, not out of
the scripts that made them, so a wrong layout shows here.
"""
import gzip
import json
import math
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from shared_town_common import OUT, ROOT
from shared_town_light import read_table
from shared_town_map import world

PICTURES = ROOT / 'out/town'


def manifest():
    return json.loads((OUT / 'town.json').read_text(encoding='utf-8'))


def light_map(name='light4'):
    """The whole map put back together from its pages, in lux."""
    m = manifest()[name]
    raw = gzip.decompress((OUT / m['file']).read_bytes())
    across, down = m['index']['size']
    index = np.frombuffer(raw, '<u2', across * down).reshape(down, across)
    wide, tall = m['atlas']['size']
    atlas = np.frombuffer(raw, '<f2', wide * tall, m['atlas']['offset']).reshape(tall, wide)
    full = np.zeros((down * m['inner'], across * m['inner']), 'f4')
    for j, i in np.argwhere(index != m['index']['none']):
        n = int(index[j, i])
        y, x = n // m['atlas']['across'] * m['page'] + 1, n % m['atlas']['across'] * m['page'] + 1
        full[j * m['inner']:(j + 1) * m['inner'], i * m['inner']:(i + 1) * m['inner']] = atlas[y:y + m['inner'], x:x + m['inner']]
    return full[:m['size'][1], :m['size'][0]], m


def light_colour(x, z):
    m = manifest()['lightcolour']
    grid = np.frombuffer(gzip.decompress((OUT / m['file']).read_bytes()), 'u1').reshape(m['size'][1], m['size'][0])
    i = np.clip(((x - m['origin'][0]) / m['step']).astype(int), 0, m['size'][0] - 1)
    j = np.clip(((z - m['origin'][1]) / m['step']).astype(int), 0, m['size'][1] - 1)
    t = grid[j, i] / 255
    return np.stack([np.interp(t, np.linspace(0, 1, 4), [r[k] for r in m['ramp']]) for k in range(3)], -1)


def finish(linear, exposure=1.):
    c = np.clip(linear * exposure, 0, None)
    c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14)
    return Image.fromarray((np.clip(c, 0, 1) ** (1 / 2.2) * 255 + .5).astype('u1'))


class Plan:
    """A plan with one pixel for `step` metres: right is east (-z) and down is south (+x)."""

    def __init__(self, x0, x1, z0, z1, step):
        self.x0, self.z1, self.step = x0, z1, step
        self.size = (int((z1 - z0) / step), int((x1 - x0) / step))
        col, row = np.meshgrid(np.arange(self.size[0]) + .5, np.arange(self.size[1]) + .5)
        self.x, self.z = x0 + row * step, z1 - col * step
        self.image = np.zeros((self.size[1], self.size[0], 3))

    def px(self, x, z):
        return (self.z1 - z) / self.step, (x - self.x0) / self.step

    def fill(self, shapes, more=2):
        mask = Image.new('L', (self.size[0] * more, self.size[1] * more))
        draw = ImageDraw.Draw(mask)
        for shape in shapes:
            for part in getattr(shape, 'geoms', [shape]):
                draw.polygon([(a * more, b * more) for a, b in (self.px(*p[:2]) for p in part.exterior.coords)], fill=255)
                for hole in part.interiors:
                    draw.polygon([(a * more, b * more) for a, b in (self.px(*p[:2]) for p in hole.coords)], fill=0)
        return np.asarray(mask.reduce(more)) / 255.

    def dots(self, x, z, colour, spread=.6):
        """Add points of light, each shared among the pixels round it."""
        u, v = self.px(np.asarray(x, float), np.asarray(z, float))
        r = max(1, math.ceil(spread * 2))
        colour = np.broadcast_to(np.asarray(colour, float), (len(u), 3))
        for a in range(-r, r + 1):
            for b in range(-r, r + 1):
                i, j = np.floor(u).astype(int) + a, np.floor(v).astype(int) + b
                weight = np.exp(-((i + .5 - u) ** 2 + (j + .5 - v) ** 2) / (2 * spread ** 2)) / (2 * math.pi * spread ** 2)
                ok = (i >= 0) & (j >= 0) & (i < self.size[0]) & (j < self.size[1])
                np.add.at(self.image, (j[ok], i[ok]), (colour * weight[:, None])[ok])

    def ground(self, houses=True):
        w = world()
        land = self.fill([w.land])[..., None]
        self.image += (1 - land) * [.004, .008, .016] + land * [.012, .015, .017]
        lux, m = light_map()
        u, v = (self.x - m['origin'][0]) / m['step'] - .5, (self.z - m['origin'][1]) / m['step'] - .5
        from scipy.ndimage import map_coordinates
        e = map_coordinates(lux, [v, u], order=1, mode='constant')
        roofs = self.fill(w.outlines)[..., None] if houses else 0
        self.image += e[..., None] * light_colour(self.x, self.z) * .022 * (1 - roofs)
        self.image += roofs * [.010, .012, .015]

    def save(self, name, exposure=1.6, quality=88):
        save(finish(self.image, exposure), name, quality)


def save(image, name, quality=88):
    PICTURES.mkdir(parents=True, exist_ok=True)
    path = PICTURES / f'{name}.jpg'
    while True:
        image.save(path, quality=quality)
        if path.stat().st_size < 1_900_000:
            break
        quality -= 6
    print(path, image.size, path.stat().st_size)


def plan(name, box, step):
    p = Plan(*box, step)
    p.ground()
    m = manifest()
    lamps = read_table('lamps')
    p.dots(lamps['x'], lamps['z'], lamps['colour'] * lamps['lumens'][:, None] * 5e-5 / step ** 1.2, .7)
    return p, m


def island():
    p, _ = plan('island', (-5600, 5700, -13000, 3600), 8)
    p.save('island')


def sthelier():
    p, _ = plan('sthelier', (1900, 4400, -7700, -4900), 1.6)
    p.save('sthelier')


def bay():
    p, _ = plan('bay', (900, 3300, -6000, -2200), 2.2)
    p.save('bay')


def label(image, lines, at=(16, 14)):
    draw = ImageDraw.Draw(image)
    try:
        font = ImageFont.truetype('arial.ttf', 20)
    except OSError:
        font = None
    for k, (text, colour) in enumerate(lines):
        draw.rectangle([at[0], at[1] + k * 28 + 3, at[0] + 18, at[1] + k * 28 + 21], fill=colour)
        draw.text((at[0] + 28, at[1] + k * 28), text, fill=(235, 238, 240), font=font)


def districts():
    """Each building in its own wall colour over a tint for its district, darker the lower it stands."""
    d = json.loads((OUT / 'districts.json').read_text(encoding='utf-8'))
    from shapely.geometry import Polygon
    p = Plan(1500, 4500, -7800, -4500, 1.7)
    tints = [(90, 78, 60), (52, 92, 118), (118, 70, 58), (60, 110, 96), (108, 96, 48), (128, 58, 88), (72, 72, 128), (62, 96, 58), (70, 74, 78)]
    image = np.zeros((p.size[1], p.size[0], 3)) + [16, 22, 32]
    image = np.where(p.fill([world().land])[..., None] > .5, [44, 48, 50], image)
    for row, tint in zip(d['districts'], tints):
        a = p.fill([Polygon(q['outline'], q['holes']) for q in row['polygons']])[..., None] * p.fill([world().land])[..., None]
        image = image * (1 - a * .75) + a * .75 * np.array(tint)
    picture = Image.fromarray(image.astype('u1'))
    draw = ImageDraw.Draw(picture)
    b, w = read_table('buildings'), world()
    walls = list(d['walls'].values())
    for o, colour, storeys, flags in zip(w.outlines, b['colour'], b['storeys'], b['flags']):
        shade = (np.array(walls[int(colour)]) * (.55 + .12 * min(6, int(storeys)))) ** (1 / 2.2)
        for part in getattr(o, 'geoms', [o]):
            draw.polygon([p.px(*q) for q in part.exterior.coords], fill=tuple(int(min(1, c) * 255) for c in shade), outline=(255, 120, 60) if int(storeys) > 7 else None)
    label(picture, [(r['name'], t) for r, t in zip(d['districts'], tints)])
    save(picture, 'districts')


def harbour():
    """The harbours of St Helier by day: boats, streak anchors and the sectors of the lights."""
    from shared_town_sea import hull
    w = world()
    p = Plan(2850, 3900, -6200, -5400, .5)
    land = p.fill([w.land])[..., None]
    image = np.where(land > .5, [92, 90, 84], [24, 40, 54]).astype('f4')
    image = np.where(p.fill(w.outlines)[..., None] > .5, [128, 122, 112], image)
    picture = Image.fromarray(image.astype('u1'))
    draw = ImageDraw.Draw(picture, 'RGBA')
    for f in w.pontoons:
        draw.line([p.px(*q) for q in f['p']], fill=(150, 142, 126), width=3)
    b = read_table('berths')
    tint = [(236, 236, 230), (250, 214, 120), (120, 190, 220), (235, 120, 90)]
    for x, z, a, l, m, k in zip(b['x'], b['z'], b['heading'], b['length'], b['beam'], b['kind']):
        x, z, a, l, m = map(float, (x, z, a, l, m))
        draw.polygon([p.px(*q) for q in hull(x, z, a, l, m).exterior.coords], fill=tint[int(k)])
        draw.line([p.px(x, z), p.px(x + math.cos(a) * l / 2, z + math.sin(a) * l / 2)], fill=(60, 60, 60), width=1)
    s = read_table('streaks')
    for x, z in zip(s['x'], s['z']):
        q = p.px(float(x), float(z))
        draw.ellipse([q[0] - 3, q[1] - 3, q[0] + 3, q[1] + 3], outline=(255, 180, 60))
    for light in json.loads((OUT / 'sealights.json').read_text(encoding='utf-8'))['lights']:
        x, _, z = light['position']
        for part in light['sectors']:
            c = tuple(int(255 * v ** .5) for v in part['rgb'])
            a, sweep = part.get('from', 0), part.get('sweep', math.tau)
            fan = [p.px(x + math.cos(a + sweep * t / 24) * 90, z + math.sin(a + sweep * t / 24) * 90) for t in range(25)]
            draw.polygon([p.px(x, z)] + fan, fill=c + (70,), outline=c + (200,))
    label(picture, [('Motor', tint[0]), ('Sail', tint[1]), ('Fishing', tint[2]), ('Ferry', tint[3]), ('Lamp with a streak', (255, 180, 60))])
    save(picture, 'harbour')


if __name__ == '__main__':
    names = sys.argv[1:] or ['island', 'sthelier', 'bay', 'districts', 'bay900', 'esplanade300', 'landmarks']
    for each in names:
        globals()[each]()
