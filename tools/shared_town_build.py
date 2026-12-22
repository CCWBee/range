"""Rebuild every shared town file from the tracked extract.

    python tools/shared_town_build.py [--twice]

`--twice` builds, builds again and compares every byte. Needs numpy, scipy, shapely, Pillow, numba and node.
"""
import hashlib
import importlib
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from shared_town_common import OUT  # noqa: E402

STEPS = ['lamps', 'light', 'districts', 'windows', 'traffic', 'sea', 'landmarks']


def digest():
    return {p.name: hashlib.sha256(p.read_bytes()).hexdigest()[:16] for p in sorted(OUT.iterdir()) if p.suffix in ('.gz', '.json')}


def build():
    (OUT / 'town.json').unlink(missing_ok=True)
    for step in STEPS:
        if not (Path(__file__).parent / f'shared_town_{step}.py').exists():
            continue
        start = time.time()
        print(step, importlib.import_module(f'shared_town_{step}').build(), f'{time.time() - start:.1f} s', flush=True)


if __name__ == '__main__':
    build()
    if '--twice' in sys.argv:
        first = digest()
        build()
        second = digest()
        changed = [k for k in second if first.get(k) != second[k]]
        print('\n'.join(f'{k} {v}' for k, v in second.items()))
        print(f'{len(second)} files, {"the same bytes twice" if not changed else "CHANGED: " + ", ".join(changed)}')
        sys.exit(1 if changed else 0)
