"""Tests for tools/build.py: what its helpers return and raise, called with real inputs.

    python tools/test_build.py

CI runs this before the bundle is built (.github/workflows/pages.yml).
"""
import base64
import io
import json
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from PIL import Image

import build
import pack_library


def decode(url):
    head, body = url.split(',', 1)
    return head[5:].split(';')[0], base64.b64decode(body)


def node(source):
    """Run an ES module in node and return its stdout (the module prints JSON)."""
    run = subprocess.run(['node', '--input-type=module'], input=source, capture_output=True, text=True, encoding='utf-8')
    assert run.returncode == 0, run.stderr
    return run.stdout


class ThreeBundle(unittest.TestCase):
    def test_the_minified_build_exports_what_the_unminified_one_does(self):
        names = {}
        for file in ('three.module.js', 'three.module.min.js'):
            tail = (build.root / 'vendor' / file).read_text(encoding='utf-8')
            tail = re.search(r'export\s*\{([^}]+)\};?\s*$', tail).group(1)
            names[file] = sorted(e.strip().split(' as ')[-1] for e in tail.split(','))
        self.assertEqual(names['three.module.js'], names['three.module.min.js'])
        self.assertGreater(len(names['three.module.js']), 400)

    def test_the_bundled_three_builds_and_runs(self):
        body = build.three_module((build.root / 'vendor/three.module.min.js').read_text(encoding='utf-8'))
        out = node('const T=new Function(%s)();' % json.dumps(body)
                   + 'console.log(JSON.stringify([Object.keys(T).length,new T.Vector3(3,4,0).length(),T.REVISION]))')
        count, length, revision = json.loads(out)
        self.assertGreater(count, 400)
        self.assertEqual(length, 5)
        self.assertEqual(revision, '160')

    def test_a_source_without_one_export_list_is_refused(self):
        with self.assertRaisesRegex(AssertionError, 'export list'):
            build.three_module('const a=1;export default a;')


class DataModules(unittest.TestCase):
    def rebuilt(self, stem, tier):
        body = (build.root / f'src/{stem}.js').read_text(encoding='utf-8')
        text, preamble = build.transform_data(stem, body, tier)
        self.assertEqual(preamble, '')
        return text

    def same_data(self, stem, name, text):
        """Import the source module and the rewritten text, and compare what each exports."""
        folder = Path(tempfile.mkdtemp())
        (folder / 'rewritten.mjs').write_text(text, encoding='utf-8')
        original = json.dumps((build.root / f'src/{stem}.js').as_uri())
        rewritten = json.dumps((folder / 'rewritten.mjs').as_uri())
        out = node(f'import {{{name} as a}} from {original};import {{{name} as b}} from {rewritten};'
                   "import assert from 'node:assert/strict';let same=true;try{assert.deepEqual(a,b)}catch{same=false}"
                   'console.log(JSON.stringify({same,count:a.length}))')
        return json.loads(out)

    def test_json_parse_rebuilds_awkward_values(self):
        value = [{'name': 'L\'Étoile \\ "quoted"\n ', 'points': [[1.5, -2.25], [0.1, 1e-7]], 'n': None, 'ok': True}]
        code = 'const v=' + build.js_json(value) + ';console.log(JSON.stringify(v))'
        self.assertEqual(json.loads(node(code)), value)

    def test_roads_and_land_cover_come_through_as_the_same_data_on_the_desktop(self):
        for stem, name in (('roads', 'ROADS'), ('landcover', 'LANDCOVER')):
            text = self.rebuilt(stem, 'desktop')
            self.assertIn("JSON.parse('", text)
            probe = self.same_data(stem, name, text)
            self.assertTrue(probe['same'], f'{stem} must survive the rewrite')
            self.assertGreater(probe['count'], 100)

    def test_the_phone_gets_the_thinned_data_as_json_parse_too(self):
        text = self.rebuilt('roads', 'mobile')
        self.assertIn("JSON.parse('", text)
        original = json.loads(re.search(r'= (.*);\s*$', (build.root / 'src/roads.js').read_text(encoding='utf-8'), re.S).group(1))
        count = len(json.loads(node(text.replace('export const', 'const') + ';console.log(JSON.stringify(ROADS))')))
        self.assertLess(count, len(original))
        self.assertGreater(count, 1000)


class ModuleChecks(unittest.TestCase):
    def test_the_import_forms_the_bundler_rewrites_are_accepted(self):
        for body in (
            "import * as THREE from '../vendor/three.module.js';\nexport const a = 1;\n",
            "import { a as b, c } from './x.js';\n",
            "import {\n  a,\n  b,\n} from \"./x.js\";\nexport function f() {}\n",
            "// import something from prose\nconst x = 1;\n",
        ):
            build.check_import_forms('ok.js', body)

    def test_forms_the_bundler_would_pass_through_are_refused(self):
        for body in (
            "import './side-effect.js';\nimport { a } from './x.js';\n",
            "export * from './x.js';\n",
            "export { a } from './x.js';\n",
            "export default function f() {}\n",
            "const m = await import('./x.js');\n",
            "const here = import.meta.url;\n",
        ):
            with self.assertRaisesRegex(AssertionError, 'bundler'):
                build.check_import_forms('bad.js', body)

    def test_every_module_the_bundle_includes_uses_only_those_forms(self):
        sources = [build.root / 'physics.js', build.root / 'control.js', *sorted((build.root / 'src').glob('*.js'))]
        for path in sources:
            build.check_import_forms(path.name, path.read_text(encoding='utf-8'))

    def test_two_modules_with_one_stem_are_refused(self):
        build.check_unique_stems([Path('a/physics.js'), Path('b/control.js')])
        with self.assertRaisesRegex(AssertionError, r"\['physics'\]"):
            build.check_unique_stems([Path('physics.js'), Path('src/physics.js'), Path('src/world.js')])

    def test_the_real_bundle_order_has_unique_stems(self):
        order = build.bundle_code(*self.inputs())[1]
        self.assertEqual(len(order), len(set(order)))
        self.assertEqual(order[-1], 'main')

    def inputs(self):
        manifest = json.loads((build.root / 'assets/library.json').read_text(encoding='utf-8'))
        return manifest, b'', {}, 'desktop'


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

    def test_the_sky_and_the_runway_keep_the_encoding_they_always_had(self):
        for stem in ('sky', 'concrete'):
            path = self.save(stem + '.png', self.smooth())
            data = decode(build.encode_texture(stem, path, 'desktop')[0])[1]
            expected = io.BytesIO()
            Image.open(path).convert('RGB').save(expected, format='JPEG', quality=92)
            self.assertEqual(data, expected.getvalue(), stem)

    def test_an_opaque_data_map_png_stays_a_png_even_when_a_jpeg_would_be_smaller(self):
        manifest = {'materials': {
            'skin': {'map': 'skin', 'bumpMap': 'skin_relief'},
            'plain': {'map': 'shared', 'normalMap': 'shared'},
        }}
        data_maps = build.data_map_stems(manifest)
        self.assertEqual(data_maps, {'skin_relief'})
        for stem in ('skin_relief', 'rock_normal'):
            path = self.save(stem + '.png', self.smooth())
            mime, data = decode(build.encode_texture(stem, path, 'desktop', data_maps)[0])
            self.assertEqual(mime, 'image/png', stem)
            self.assertEqual(data, path.read_bytes(), stem)
        path = self.save('skin.png', self.smooth())
        self.assertEqual(decode(build.encode_texture('skin', path, 'desktop', data_maps)[0])[0], 'image/jpeg')

    def test_the_jpeg_stays_close_to_the_source(self):
        path = self.save('skin.png', self.smooth())
        data = decode(build.encode_texture('skin', path, 'desktop')[0])[1]
        a = np.asarray(Image.open(path).convert('RGB')).astype(int)
        b = np.asarray(Image.open(io.BytesIO(data)).convert('RGB')).astype(int)
        self.assertLess(np.abs(a - b).max(), 16)


class Cells(unittest.TestCase):
    """pack_library.split_cells: an island-wide asset shared out by plan cell."""

    def part(self, squares):
        position, index = [], []
        for x, z, size in squares:
            k = len(position)
            position += [(x, 0, z), (x + size, 0, z), (x + size, 0, z + size), (x, 0, z + size)]
            index += [k, k + 1, k + 2, k, k + 2, k + 3]
        n = len(position)
        return dict(material='stone', position=np.array(position, '<f4'), normal=np.zeros((n, 3), '<f4'), uv=None,
                    color=np.arange(n * 3, dtype=np.uint8).reshape(n, 3), index=np.array(index, '<u4'))

    def corners(self, part):
        return sorted(tuple(part['position'][i]) + tuple(part['color'][i]) for i in part['index'])

    def test_every_triangle_lands_in_one_cell_with_its_own_corners(self):
        whole = self.part([(10, 10, 5), (110, 10, 5), (-30, 10, 5)])
        cells = pack_library.split_cells([whole], 100)
        self.assertEqual(sorted(cells), [(-1, 0), (0, 0), (1, 0)])
        self.assertEqual(sorted(c for parts in cells.values() for p in parts for c in self.corners(p)), self.corners(whole))

    def test_shapes_that_touch_stay_together_across_a_cell_line_and_across_materials(self):
        wall = self.part([(60, 10, 30), (90, 10, 30)])
        deck = self.part([(60, 40, 30)])
        cells = pack_library.split_cells([wall, deck], 100)
        self.assertEqual({k: len(v) for k, v in cells.items()}, {(0, 0): 2})


class PaintedParts(unittest.TestCase):
    """The pylons and gear doors take the airframe's skin, whichever skin is on."""

    def test_no_marking_falls_on_a_pylon_or_a_gear_door(self):
        manifest = json.loads((build.root / 'assets/library.json').read_text(encoding='utf-8'))
        assets = pack_library.read_v3(manifest, (build.root / 'assets/library.bin').read_bytes())
        weights = [(a / 6, b / 6, (6 - a - b) / 6) for a in range(7) for b in range(7 - a)]
        for skin in ('raf_typhoon_skin', 'raf_typhoon_heritage'):
            picture = np.asarray(Image.open(build.root / 'textures' / f'{skin}.png').convert('RGB')).astype(int)
            tall, wide = picture.shape[:2]
            for name in ('jet_pylons', 'jet_door_nose', 'jet_door_main_l', 'jet_door_main_r'):
                for part in assets[name]:
                    low, high = np.array(part['uvBounds'][:2]), np.array(part['uvBounds'][2:])
                    corners = (low + part['uv'] / 65535 * (high - low))[part['index'].reshape(-1, 3)]
                    at = np.einsum('wk,tkc->twc', np.array(weights), corners).reshape(-1, 2)
                    seen = picture[((1 - at[:, 1]) * tall).astype(int), (at[:, 0] * wide).astype(int)]
                    self.assertLess(int(np.ptp(seen, axis=1).max()), 60, f'{name} in {skin}')


if __name__ == '__main__':
    unittest.main(verbosity=2)
