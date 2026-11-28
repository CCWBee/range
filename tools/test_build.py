"""Tests for tools/build.py: what its helpers return and raise, called with real inputs.

    python tools/test_build.py

CI runs this before the bundle is built (.github/workflows/pages.yml).
"""
import base64
import io
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from PIL import Image

import build


def decode(url):
    head, body = url.split(',', 1)
    return head[5:].split(';')[0], base64.b64decode(body)


class SettlementBudget(unittest.TestCase):
    def library(self):
        manifest = __import__('json').loads((build.root / 'assets/library.json').read_text(encoding='utf-8'))
        binary = (build.root / 'assets/library.bin').read_bytes()
        assets = build.read_v3(manifest, binary)
        return {n.removeprefix('mobile_'): p for n, p in assets.items() if not n.startswith('settlement_')}

    def test_the_packed_phone_settlement_is_inside_its_budget(self):
        size = build.check_settlement_budget(self.library())
        self.assertGreater(size, 1_000_000)
        self.assertLess(size, build.MOBILE_SETTLEMENT_BUDGET)

    def test_a_settlement_over_the_budget_is_refused(self):
        assets = self.library()
        size = build.check_settlement_budget(assets)
        with self.assertRaisesRegex(AssertionError, 'phone settlement'):
            build.check_settlement_budget(assets, budget=size - 1)
        self.assertEqual(build.check_settlement_budget(assets, budget=size + 1), size)

    def test_the_desktop_chunks_are_not_counted(self):
        assets = self.library()
        full = build.check_settlement_budget(assets)
        assets['unrelated'] = assets['quad']
        self.assertEqual(build.check_settlement_budget(assets), full)


class TextureEncoding(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())

    def save(self, name, image, **kw):
        path = self.dir / name
        image.save(path, **kw)
        return path

    def smooth(self, mode='RGB', size=(256, 256)):
        """A gradient with a little grain, the kind of image a PNG stores badly and a JPEG well."""
        x = np.linspace(0, 255, size[0])
        plane = np.tile(x, (size[1], 1))
        grain = np.random.default_rng(7).normal(0, 3, (size[1], size[0]))
        bands = [plane + grain, plane[::-1] + grain, plane.T + grain]
        if mode == 'RGBA':
            bands.append(np.full(size, 200.0))
        return Image.fromarray(np.clip(np.stack(bands, axis=2), 0, 255).astype(np.uint8), mode)

    def test_an_opaque_png_ships_as_a_jpeg_on_the_desktop(self):
        path = self.save('skin.png', self.smooth())
        url, size = build.encode_texture('skin', path, 'desktop')
        mime, data = decode(url)
        self.assertEqual(mime, 'image/jpeg')
        self.assertEqual(len(data), size)
        self.assertLess(size, path.stat().st_size)
        self.assertEqual(data[:2], b'\xff\xd8')
        self.assertEqual(Image.open(io.BytesIO(data)).size, (256, 256))

    def test_an_opaque_png_whose_jpeg_would_be_larger_stays_a_png(self):
        checks = ((np.indices((128, 128)).sum(0) % 2) * 255).astype(np.uint8)
        path = self.save('checks.png', Image.fromarray(np.stack([checks] * 3, axis=2), 'RGB'))
        url, size = build.encode_texture('checks', path, 'desktop')
        mime, data = decode(url)
        self.assertEqual(mime, 'image/png')
        self.assertEqual(data, path.read_bytes())

    def test_a_png_with_alpha_keeps_its_alpha_on_the_desktop(self):
        path = self.save('sprite.png', self.smooth('RGBA'))
        mime, data = decode(build.encode_texture('sprite', path, 'desktop')[0])
        self.assertEqual(mime, 'image/png')
        self.assertEqual(Image.open(io.BytesIO(data)).mode, 'RGBA')

    def test_a_jpeg_source_is_passed_through_untouched(self):
        path = self.save('tile.jpg', self.smooth(), quality=85)
        mime, data = decode(build.encode_texture('tile', path, 'desktop')[0])
        self.assertEqual(mime, 'image/jpeg')
        self.assertEqual(data, path.read_bytes())

    def test_the_jpeg_stays_close_to_the_source(self):
        path = self.save('skin.png', self.smooth())
        data = decode(build.encode_texture('skin', path, 'desktop')[0])[1]
        a = np.asarray(Image.open(path).convert('RGB')).astype(int)
        b = np.asarray(Image.open(io.BytesIO(data)).convert('RGB')).astype(int)
        self.assertLess(np.abs(a - b).max(), 16)


if __name__ == '__main__':
    unittest.main(verbosity=2)
