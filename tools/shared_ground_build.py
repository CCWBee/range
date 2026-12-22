"""Rebuild every file of the shared runway, shore and smoke data.

    python tools/shared_ground_build.py            build once and write files.json, the list of hashes
    python tools/shared_ground_build.py --twice    build, build again from nothing, and fail if a byte differs
    python tools/shared_ground_build.py --check    build and fail if a byte differs from files.json

The sea bed and approach ground are read out of the land branch's tiles by commit. When that commit is not in the
clone, the copies stored under source/ are used as they are.
"""
import hashlib, json, os, subprocess, sys, time
from shared_ground_site import HOME, ROOT
HERE = os.path.dirname(os.path.abspath(__file__)); LIST = f'{HOME}/files.json'
BY_HAND = {'files.json', 'NOTES.md', 'SOURCES.md', '.gitattributes', 'lights.mjs', 'waves.mjs', 'smoke.mjs', 'smoke.recipes.json'}

def files():
    out = {}
    for at, _, names in os.walk(HOME):
        for n in names:
            p = os.path.join(at, n); k = os.path.relpath(p, HOME).replace(os.sep, '/')
            if k not in BY_HAND: d = open(p, 'rb').read(); out[k] = dict(bytes=len(d), sha256=hashlib.sha256(d).hexdigest())
    return dict(sorted(out.items()))

def once():
    from shared_ground_fetch import COMMIT
    have = subprocess.run(['git', '-C', ROOT, 'cat-file', '-e', COMMIT], capture_output=True).returncode == 0
    if not have: print('the land commit is not in this clone: using the stored source files')
    for part in (['fetch'] if have else []) + ['lights', 'pave', 'waves', 'smoke']:
        t = time.time(); subprocess.run([sys.executable, f'{HERE}/shared_ground_{part}.py'], check=True, stdout=subprocess.DEVNULL, env={**os.environ, 'NUMBA_NUM_THREADS': os.environ.get('NUMBA_NUM_THREADS', str(max(1, (os.cpu_count() or 4) // 2)))}); print(f'{part} {time.time() - t:.0f} s', flush=True)
    got = files(); empty = [k for k, v in got.items() if v['bytes'] < 40]; assert not empty, f'blank files: {empty}'; return got

def same(a, b, what):
    wrong = sorted(k for k in a.keys() | b.keys() if a.get(k) != b.get(k))
    print(f'{len(b)} files, {sum(v["bytes"] for v in b.values()):,} bytes, {len(wrong)} differ from {what}', *wrong[:12]); return not wrong

if __name__ == '__main__':
    got = once()
    if '--check' in sys.argv: sys.exit(not same(json.load(open(LIST)), got, 'files.json'))
    if '--twice' in sys.argv and not same(got, once(), 'the first build'): sys.exit(1)
    with open(LIST, 'w', encoding='utf8', newline='\n') as f: f.write(json.dumps(got, indent=0) + '\n')
    print(f'{len(got)} files, {sum(v["bytes"] for v in got.values()):,} bytes')
