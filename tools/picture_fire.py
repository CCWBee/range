"""Holds the reheat to what it may and may not light, and measures the flame, offscreen.
  Light on metal: side on and from ahead, with reheat on and off. The spine, the wing's top, the fin's forward part and the
  outsides of the petals must not brighten; the faces that look at the flame must.
  The flame: bright shapes counted along its middle from the side and from the chase view, and how much of what stands behind it comes through.
Run: python tools/picture_fire.py --out out/fire [--tree another checkout] [--leak]   (--leak lets the light through metal, and must fail)"""
import argparse, json, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw
p = argparse.ArgumentParser(); p.add_argument('--out', required=True); p.add_argument('--tree', default='.'); p.add_argument('--leak', action='store_true'); p.add_argument('--tier', default='desktop'); p.add_argument('--only', default='')
a = p.parse_args(); out = os.path.abspath(a.out).replace(os.sep, '/'); os.makedirs(out, exist_ok=True); W, H = 1920, 1080
AIR = '{at:[1500,260,-2500],heading:20,speed:170,pitch:3,gear:0,power:1.12,swing:0}'
# Azimuth from dead astern, height, distance, the point looked at, field of view; or a bare number: the camera that follows a flight, swung so far round; or the name of a staged view.
VIEWS = {'side': (90, 2, 13, 0, .6, 5.5, 40), 'ahead': (160, 14, 15, 0, .8, 3.4, 34), 'flame': (90, 4, 20, 0, 0, 9.5, 40), 'swung': 75, 'chase': 0, 'cloud': 'cloud'}
if a.only: VIEWS = {k: v for k, v in VIEWS.items() if k in a.only.split(',')}
START = "await slice.follow(AIR);const f=slice.flight,c=slice.camera,T=c.position.constructor;f.surfaces.nozzle=1;"


def aim(v):
    if not isinstance(v, tuple): return ''
    az, el, d, x, y, z, fov = v
    return (f"{{const t=new T({x},{y},{z}).applyQuaternion(f.attitude).add(f.position),a={az}*Math.PI/180,e={el}*Math.PI/180,q=f.attitude,E=Math.atan2(2*(q.w*q.y+q.x*q.z),1-2*(q.y**2+q.x**2));"
            f"c.position.copy(new T(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e)).multiplyScalar({d}).applyAxisAngle(new T(0,1,0),E)).add(t);c.up.set(0,1,0);c.near=.2;c.fov={fov};c.lookAt(t);c.updateProjectionMatrix();c.updateMatrixWorld();}}")


# The aircraft again in flat colours, one for each kind of face.
MASK = """const kept=[],J=slice.jet.root;J.updateMatrixWorld(true);const back=J.matrixWorld.clone().invert(),S=slice.sea.material.constructor;
J.traverse((o)=>{if(!o.isMesh)return;kept.push([o,o.material]);const part=o.parent.name;o.material=new S({uniforms:{back:{value:back},kind:{value:/nozzle/.test(part)&&o.name==='typhoon'?1:/rudder/.test(part)?2:/body/.test(part)?3:/elevon/.test(part)?4:0},mid:{value:/_l$/.test(part)?-.5:.5}},
vertexShader:'uniform mat4 back;varying vec3 p,n;void main(){vec4 w=modelMatrix*vec4(position,1.);p=(back*w).xyz;n=mat3(back)*(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*w;}',
fragmentShader:'varying vec3 p,n;uniform float kind,mid;void main(){vec3 N=normalize(n),c=vec3(.2);vec2 r=vec2(p.x-mid,p.y+.06);if(kind==1.&&dot(normalize(r),N.xy)>.5&&length(r)>.36&&N.z<.6)c=vec3(1.,0.,0.);if(kind==3.){if(N.y>.5&&abs(p.x)<.9&&p.z<4.2&&p.y>.3)c=vec3(0.,1.,0.);if(N.y>.7&&abs(p.x)>1.3)c=vec3(0.,0.,1.);if(abs(p.x)<.15&&p.y>1.4&&p.z<4.8&&abs(N.x)>.7)c=vec3(1.,1.,0.);if(p.z>5.5&&p.y<.9&&abs(N.x)>.5)c=vec3(0.,1.,1.);}if(kind==4.&&N.y>.7)c=vec3(0.,0.,1.);if(kind==2.&&p.y<1.5&&p.z>5.6&&abs(N.x)>.7)c=vec3(1.,0.,1.);gl_FragColor=vec4(c,1.);}'});});
const G=slice.renderer;G.setRenderTarget(null);G.setClearColor(0,1);G.clear();G.render(J,c);for(const [o,m] of kept){o.material.dispose();o.material=m;}slice.kept=true;"""
LEAK = "slice.jet.root.traverse((o)=>{const g=o.geometry;if(!g||/burner/.test(o.name))return;const s=g.attributes.position;g.setAttribute('seen',new s.constructor(new Uint8Array(s.count).fill(255),1,true));});" if a.leak else ''
ev = []
for name, v in VIEWS.items():
    begin = START.replace('slice.follow(AIR)', f"slice.pose('{v}')") if isinstance(v, str) else START.replace('AIR', AIR.replace('swing:0', f'swing:{v}') if not isinstance(v, tuple) else AIR)
    for state, heat in (('off', 0), ('off2', 0), ('full', 1)):
        line = ("const pts=[];for(let i=0;i<=600;i++){const q=new T(-.5,-.06,6.2+i*.017).applyQuaternion(f.attitude).add(f.position).project(c);pts.push([+((q.x*.5+.5)*1920).toFixed(1),+((.5-q.y*.5)*1080).toFixed(1)]);}"
                f"globalThis.line||={{}};line['{name}']=pts;") if heat else ''
        ev += ['--eval', f"@{name}-{state} {LEAK}{begin}f.reheat={heat};f.spool={1.12 if heat else 0};{aim(v)}slice.photograph();{line}c.near=1.2;return 1"]
    ev += ['--eval', f"@{name}-mask {begin}f.reheat=0;f.spool=0;{aim(v)}slice.photograph();{MASK}c.near=1.2;return 1"]
ev += ['--eval', f"(await import('node:fs')).writeFileSync('{out}/line.json',JSON.stringify(line));return 1"]
r = subprocess.run([sys.executable, 'tools/picture_look.py', '--out', out, '--size', f'{W}x{H}', '--tier', a.tier, *ev], cwd=a.tree, capture_output=True, text=True)
if r.returncode: print(r.stdout[-2000:], r.stderr[-2000:]); sys.exit('the views were not drawn')

bad = 0
def ok(name, good, note=''):
    global bad; print('PASS' if good else 'FAIL', name, '|', note); bad += not good
load = lambda n: np.asarray(Image.open(f'{out}/{n}.png').convert('RGB'), 'f4')
KINDS = {'the outsides of the petals': ((255, 0, 0), 0), 'the spine': ((0, 255, 0), 0), "the wing's top": ((0, 0, 255), 0), "the fin's forward part": ((255, 255, 0), 0), 'the foot of the fin': ((255, 0, 255), 1), 'the housing between the pipes': ((0, 255, 255), 1)}
for view in [v for v in ('side', 'ahead') if v in VIEWS]:
    off, again, full, mask = (load(f'{view}-{s}') for s in ('off', 'off2', 'full', 'mask'))
    for name, (colour, lit) in KINDS.items():
        m = np.abs(mask - np.array(colour)).max(-1) < 20
        for _ in range(2): m = m & np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1)
        if m.sum() < 60: continue
        rise, noise = (full - off)[..., 0][m], np.abs((again - off)[..., 0][m]); mean, top, n = rise.mean(), np.percentile(rise, 99), max(1.5, np.percentile(noise, 99))
        ok(f'{view}: {name} {"take" if lit else "take no"} light', mean > 2 if lit else (mean < .6 and top < 2 * n + 1 if 'petals' in name else mean < .25 and top < n), f'red up {mean:.2f} of 255 on average, {top:.1f} at the 99th percentile; noise {np.percentile(noise, 99):.1f}; {int(m.sum())} pixels')

# The petals end where the flame begins and share its edge pixels, so they are given a few levels; the rest are held to one.

# The flame's middle line, as light added in the red and green.
line = json.load(open(f'{out}/line.json'))
# From straight behind, the foot of the picture cuts the flame off after about four metres of it, and in the staged view of the cloud after three.
# What a player sees nearly all the time is the last two, so there each shape has to stand clear of the next: the light between them falls
# a fifth below the dimmer one at the least.
for view, least, clear in [row for row in (('flame', 6, 0), ('swung', 6, 0), ('chase', 5, .2), ('cloud', 3, .2)) if row[0] in VIEWS]:
    off, full = load(f'{view}-off'), load(f'{view}-full'); pts = [(x, y) for x, y in line[view] if 2 < x < W - 3 and 2 < y < H - 3]
    v = np.array([(full - off)[int(y) - 1:int(y) + 2, int(x) - 1:int(x) + 2, :2].mean() for x, y in pts]); v = np.convolve(np.pad(v, 3, 'edge'), np.ones(7) / 7, 'valid')
    # A peak counts when the light falls by four levels after it, and rose by as much before it; or by its share of the peak where that is more.
    peaks, at, hi, lo, up = [], 0, v[0], v[0], True
    for i, y in enumerate(v):
        if up:
            if y > hi: hi, at = y, i
            elif y < min(hi - 4, hi * (1 - clear)): peaks.append((at, round(float(hi)))); up, lo = False, y
        elif y < lo: lo = y
        elif y > max(lo + 4, lo / (1 - clear)): up, hi, at = True, y, i
    im = Image.new('RGB', (900, 260), (20, 22, 26)); d = ImageDraw.Draw(im); top = max(60, v.max()); d.line([(i / len(v) * 880 + 10, 245 - k / top * 225) for i, k in enumerate(v)], fill=(255, 170, 110), width=2)
    for i, k in peaks: d.ellipse([i / len(v) * 880 + 6, 241 - k / top * 225, i / len(v) * 880 + 14, 249 - k / top * 225], outline=(255, 255, 255))
    d.text((12, 6), f'light added along the middle of the flame, {view}: {len(peaks)} peaks', fill=(220, 220, 220)); im.save(f'{out}/{view}-line.png')
    ok(f'{view}: {least} bright shapes or more can be counted', len(peaks) >= least, str(peaks))
    # How much of the pattern behind comes through, in light and not in screen levels, past the first nozzle width.
    lum = lambda x: (x.mean(-1) / 255) ** 2.2; blur = lambda x: sum(np.roll(np.roll(x, i, 0), j, 1) for i in range(-3, 4) for j in range(-3, 4)) / 49; m = np.zeros((H, W), bool)
    for x, y in pts[50:]: m[int(y) - 10:int(y) + 11, int(x) - 10:int(x) + 11] = True
    A, B = lum(off), lum(full); A, B = (A - blur(A))[m], (B - blur(B))[m]; share = float((A * B).sum() / (A * A).sum())
    ok(f'{view}: what stands behind the flame comes through', share > .6, f'{share:.2f} of its contrast; {float((full - off)[m][:, 0].mean()):.0f} levels of red added')
sys.exit(1 if bad else 0)
