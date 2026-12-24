"""Build the traffic aircraft again and require every byte to come out as it stands in assets/enemies.

    python tools/test_enemies.py [name ...]

Without names it does every aircraft that has a module tools/enemy_<name>.py with a build of its own. A minute or two
for each. What the files promise is checked without Python by tools/test_enemies.mjs.
"""
import importlib
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
SHARED = {'shape', 'pack', 'surface', 'sheet'}


def aircraft():
    names = [f.stem[6:] for f in sorted((ROOT / 'tools').glob('enemy_*.py'))]
    return [n for n in names if n not in SHARED and hasattr(importlib.import_module(f'enemy_{n}'), 'build')]


def own(folder, name):
    return {f.name: f for f in sorted(folder.glob(f'{name}*')) if f.stem == name or f.name.startswith(f'{name}_')}


def main():
    from enemy_pack import write
    wanted, known, bad = sys.argv[1:], aircraft(), []
    assert known, 'no aircraft modules'
    assert set(wanted) <= set(known), f'known: {", ".join(known)}'
    for name in wanted or known:
        with tempfile.TemporaryDirectory() as t:
            write(importlib.import_module(f'enemy_{name}'), Path(t))
            new, old = own(Path(t), name), own(ROOT / 'assets/enemies', name)
            # Git may give the manifest the other line ending; everything else is compared as it is.
            read = lambda f: f.read_bytes().replace(b'\r\n', b'\n') if f.suffix == '.json' else f.read_bytes()
            odd = sorted(set(new) ^ set(old)) + [f for f in new if f in old and read(new[f]) != read(old[f])]
        print('FAIL' if odd else 'PASS', name, f'{len(new)} files built again', ', '.join(odd) if odd else 'byte for byte')
        bad += odd
    sys.exit(bool(bad))


if __name__ == '__main__':
    main()
