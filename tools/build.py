"""Package RANGE's ES modules and the packed library as offline HTML files.

Two tiers (spec 2026-09-10 section 9). `desktop` writes dist/index.html and RANGE.zip, plus one
inline script that sends phones to mobile.html. `mobile` writes dist/mobile.html: the settlement
chunks nearest the airfield inside a byte budget, roads and land cover thinned, textures shrunk,
both skins carried and the heritage one's encoded cost printed. Both tiers carry the height grid
as a base64 int16 array (0.1 m) in place of the JSON text, since physics.js only ever indexes it,
and the two Barlow Condensed faces as data URIs. With no --tier both are written.

The library is assets/library.json and library.bin (version 3, tools/pack_library.py). When the
Blender export beside it is newer, it is packed first.
"""
from pathlib import Path
import re, base64, json, zipfile, io, subprocess, argparse, struct, sys, shutil
from html.parser import HTMLParser
from PIL import Image
root=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(root/'tools'))
from pack_library import read_v3, write_v3, select, pack, part_bytes

SPRITES={'grass_tuft','gorse','tree_card','cloud_1','cloud_2','cloud_3'}
SETTLEMENT_BUDGET=1_500_000
# The phone's settlement is the decimated mobile_settlement_ chunks, which tools/model_settlement.py
# writes for the whole island, so the distance cut above applies only to a library without them. They
# measure 1.62 MB packed since the unused uv went (2.04 MB before); the budget keeps growth in view.
MOBILE_SETTLEMENT_BUDGET=1_750_000
JPEG_QUALITY=90
MOBILE_BUDGET=15_000_000
DESKTOP_BUDGET=40_000_000
# Drawn at under a pixel on the 2048 road map, so the phone never sees them.
MOBILE_ROADS_DROPPED={'footway','path','steps','track','bridleway','cycleway','raceway','construction','bus_stop','busway','service'}
ROAD_TOLERANCE=8.0
COVER_TOLERANCE=10.0
REDIRECT=("<script>(function(){try{if(!/^https?:/.test(location.protocol)||/[?&]desktop=1/.test(location.search))return;"
          "if(matchMedia('(pointer: coarse)').matches&&!matchMedia('(hover: hover)').matches)"
          "location.replace('mobile.html'+location.search+location.hash)}catch(e){}})()</script>")
HEIGHTS_DECODER=('const RANGE_HEIGHTS=(()=>{const s=atob(%s);const n=s.length>>1,o=new Float32Array(n);'
                 'for(let i=0;i<n;i++){let v=s.charCodeAt(2*i)|s.charCodeAt(2*i+1)<<8;if(v>32767)v-=65536;o[i]=v/10}return o})();\n')

def three_module(source):
    """three.js as the body of a function that returns its exports. The bundle carries the minified
    build (vendor/three.module.min.js, r160 from npm: the same exports as vendor/three.module.js,
    which the dev page and the tests import)."""
    exports=re.search(r'export\s*\{([^}]+)\};?\s*$',source)
    assert exports,'three.js must end in one export list'
    fields=[]
    for entry in exports.group(1).split(','):
        bits=entry.strip().split(' as ');fields.append(f'{bits[-1]}:{bits[0]}')
    return source[:exports.start()]+'\nreturn {'+','.join(fields)+'};'

three=three_module((root/'vendor/three.module.min.js').read_text(encoding='utf-8'))

# ------------------------------------------------------------------------------- the library

def library():
    """The packed library, packed first when the Blender export beside it is newer."""
    packed=root/'assets/library.bin';export=root/'assets/meshes.bin'
    if export.exists() and (not packed.exists() or export.stat().st_mtime>packed.stat().st_mtime):
        print('library: the Blender export is newer, packing it');pack()
    manifest=json.loads((root/'assets/library.json').read_text(encoding='utf-8'))
    assert manifest['version']==3,'assets/library.json must be version 3 (python tools/pack_library.py)'
    return manifest,packed.read_bytes()

# ------------------------------------------------------------------------------- textures

def texture_stems(manifest):
    """The renderer's own list from loader.js, plus every map a material names."""
    source=(root/'src/loader.js').read_text(encoding='utf-8')
    table=re.search(r'TEXTURE_STEMS\s*=\s*\[(.*?)\];',source,re.S)
    stems=set(re.findall(r"'(\w+)'",table.group(1)))
    for material in manifest['materials'].values():
        stems.update(material[key] for key in ('map','normalMap','bumpMap','ormMap','grimeMap') if key in material)
    return stems

DATA_MAP_KEYS=('normalMap','bumpMap','ormMap','grimeMap')
DATA_MAP_SUFFIXES=('_normal','_bump','_orm')

def data_map_stems(manifest):
    """Textures that carry data (normals, heights, occlusion, roughness, metal, grime) and not colour: a
    lossy re-encode shifts the shading, so build.py never turns one of these PNGs into a JPEG. A stem
    that a material also names as its colour map is not one."""
    named=set();colour=set()
    for material in manifest['materials'].values():
        named.update(material[key] for key in DATA_MAP_KEYS if key in material)
        if 'map' in material:colour.add(material['map'])
    return named-colour

def encode_texture(stem,path,tier,data_maps=frozenset()):
    image=Image.open(path);data=path.read_bytes();mime='image/jpeg' if path.suffix=='.jpg' else 'image/png'
    alpha=image.mode in ('RGBA','LA') or (image.mode=='P' and 'transparency' in image.info)
    if tier=='mobile':
        limit=256 if stem in SPRITES else 768
        image=image.convert('RGBA' if alpha else 'RGB')
        if max(image.size)>limit:image.thumbnail((limit,limit),Image.LANCZOS)
        stream=io.BytesIO()
        if alpha:image.save(stream,format='PNG',optimize=True);mime='image/png'
        else:image.save(stream,format='JPEG',quality=80,optimize=True);mime='image/jpeg'
        data=stream.getvalue()
    elif stem in ('sky','concrete'):
        # Kept at the encoding they always had (q92, default chroma): re-encoding them at q90 would save
        # 28 KB and change the sky and the runway by a few levels, and the rule for the look is that a
        # size change leaves the picture identical.
        stream=io.BytesIO();image.convert('RGB').save(stream,format='JPEG',quality=92)
        data=stream.getvalue();mime='image/jpeg'
    elif not alpha and path.suffix=='.png' and stem not in data_maps and not stem.endswith(DATA_MAP_SUFFIXES):
        # An opaque PNG ships as a JPEG: the two skins were 3.7 MB as PNG and 0.5 MB at q90 (R11 of
        # the 28 November 2026 audit). Full chroma, since the heritage skin's roundel and stripe edges
        # show colour bleed at 4:2:0. A PNG that is smaller than its JPEG stays a PNG, and a data map (normal,
        # bump, orm, grime) is never made lossy.
        stream=io.BytesIO();image.convert('RGB').save(stream,format='JPEG',quality=JPEG_QUALITY,subsampling=0,optimize=True)
        if stream.tell()<len(data):data=stream.getvalue();mime='image/jpeg'
    return 'data:'+mime+';base64,'+base64.b64encode(data).decode(),len(data)

# ------------------------------------------------------------------------------- data modules

def js_json(value):
    """A JSON.parse call that rebuilds the value. V8 parses JSON text faster than the same text as a
    JavaScript literal, which counts for the megabytes of road and land cover points. The text is
    ASCII (json.dumps escapes the rest), so only the backslash and the quote need protecting."""
    text=json.dumps(value,separators=(',',':'))
    return "JSON.parse('"+text.replace(chr(92),chr(92)*2).replace("'",chr(92)+"'")+"')"

DATA=re.compile(r'^(export const (\w+)\s*=\s*)(.*);\s*$',re.S|re.M)

def thin(points,tolerance,closed):
    """Drop points closer than the tolerance to the last kept one; keep the ends of a line and at
    least a triangle of a ring."""
    out=[points[0]]
    for p in points[1:]:
        q=out[-1]
        if (p[0]-q[0])**2+(p[1]-q[1])**2>=tolerance*tolerance:out.append(p)
    if closed:return out if len(out)>=3 else points
    if out[-1]!=points[-1]:out.append(points[-1])
    return out

def transform_data(stem,body,tier):
    """Rewrite one data module for the bundle. Returns (body, preamble)."""
    if stem not in ('jersey','roads','landcover'):return body,''
    match=DATA.search(body)
    assert match,f'{stem}.js is not one exported literal'
    head,literal=match.group(1),match.group(3)
    comment=body[:match.start()]
    data=json.loads(literal)
    preamble=''
    if stem=='jersey':
        heights=data.pop('heights')
        packed=struct.pack(f'<{len(heights)}h',*(int(round(h*10)) for h in heights))
        preamble=HEIGHTS_DECODER%json.dumps(base64.b64encode(packed).decode())
        literal=json.dumps(data,separators=(',',':'))[:-1]+',"heights":RANGE_HEIGHTS}'
        print(f'heights: {len(heights)} samples as int16, {len(packed)} bytes')
    elif tier=='mobile' and stem=='roads':
        before=sum(len(r['points']) for r in data)
        data=[dict(r,points=thin(r['points'],ROAD_TOLERANCE,False)) for r in data if r['kind'] not in MOBILE_ROADS_DROPPED]
        print(f'roads: {before} points to {sum(len(r["points"]) for r in data)} in {len(data)} ways')
    elif tier=='mobile' and stem=='landcover':
        before=sum(len(a['points']) for a in data)
        data=[dict(a,points=thin(a['points'],COVER_TOLERANCE,True)) for a in data]
        print(f'land cover: {before} points to {sum(len(a["points"]) for a in data)}')
    if stem!='jersey':literal=js_json(data)
    return comment+head+literal+';\n',preamble

# ------------------------------------------------------------------------------- the bundle

pattern=re.compile(r'^import\s+(.+?)\s+from\s+[\'"](.+?)[\'"];\s*',re.M|re.S)
# The bundler rewrites `import {a as b} from './x.js';` and nothing else, and keys each module by its
# file stem. These forms would pass through it unchanged and fail, or worse, work in the dev page only.
UNSUPPORTED=re.compile(r'^\s*export\s+(?:\*|default\b|\{[^}]*\}\s*from\b)|\bimport\s*\(|\bimport\.meta\b',re.M)

def check_import_forms(name,body):
    """Every import line in a module must be one that `pattern` rewrites whole (a side-effect import
    would match across to the next `from`), and no re-export, default export, dynamic import or
    import.meta may appear."""
    starts=len(re.findall(r'^import\b',body,re.M))
    found=pattern.findall(body)
    quoted=any(re.search(r'[\'"]',clause) for clause,_ in found)
    assert starts==len(found) and not quoted,f'{name}: an import form the bundler does not rewrite'
    bad=UNSUPPORTED.search(body)
    assert not bad,f'{name}: {bad.group(0).strip()} is not a form the bundler rewrites'

def check_unique_stems(paths):
    """RANGE[stem] holds each module's exports, so two files with one stem would overwrite each other."""
    stems=[p.stem for p in paths];duplicates=sorted({s for s in stems if stems.count(s)>1})
    assert not duplicates,f'two modules share a file stem: {duplicates}'

def bundle_code(manifest,binary,textures,tier):
    modules={p.resolve():p.read_text(encoding='utf-8') for p in [root/'physics.js',root/'control.js',*sorted((root/'src').glob('*.js'))]}
    order=[];visiting=set();visited=set()
    def visit(path):
        if path in visited:return
        assert path not in visiting, f'Module cycle at {path}'
        visiting.add(path)
        check_import_forms(path.name,modules[path])
        for match in pattern.finditer(modules[path]):
            dep=(path.parent/match.group(2)).resolve()
            if dep.name!='three.module.js':visit(dep)
        visiting.remove(path);visited.add(path);order.append(path)
    visit((root/'src/main.js').resolve())
    check_unique_stems(order)
    preamble=''
    for path in order:
        modules[path],extra=transform_data(path.stem,modules[path],tier);preamble+=extra
    code='const THREE=(()=>{'+three+'})();\nconst RANGE={};\n'+preamble
    code+='window.RANGE_MANIFEST='+json.dumps(manifest,separators=(',',':'))+';\n'
    for path in order:
        body=modules[path];bindings=[]
        for match in pattern.finditer(body):
            target=(path.parent/match.group(2)).resolve()
            if target.name=='three.module.js':continue
            names=match.group(1).replace(' as ',':')
            bindings.append(f'const {names}=RANGE[{json.dumps(target.stem)}];')
        names=re.findall(r'^export\s+(?:async\s+)?(?:class|function|const)\s+(\w+)',body,re.M)
        for table in re.findall(r'^export\s*\{([^}]+)\};?',body,re.M):
            for item in table.split(','):
                fields=item.strip().split(' as ')
                names.append(fields[-1]+':'+fields[0])
        body=re.sub(r'^export\s*\{[^}]+\};?','',body,flags=re.M)
        assert not re.search(r'^export\s+let\s',body,re.M),'Live exports need explicit handling'
        body=pattern.sub('',body);body=re.sub(r'^export\s+', '',body,flags=re.M)
        code+='\n{\n'+'\n'.join(bindings)+'\n'+body+'\nRANGE['+json.dumps(path.stem)+']={'+','.join(names)+'};\n}\n'
    syntax=subprocess.run(['node','--check','--input-type=module'],input=code,text=True,encoding='utf-8',capture_output=True)
    assert syntax.returncode==0,syntax.stderr
    return code,[p.stem for p in order]

def data_scripts(binary,textures):
    # The library and textures travel as classic scripts ahead of the module, so they run as the page
    # arrives: each one reports to the load gauge (index.html, load-gauge), and the library is decoded
    # a slice at a time instead of in one block once the whole page is in. A slice is a whole number of
    # base64 quads, so each decodes on its own.
    encoded=base64.b64encode(binary).decode();size=512*1024
    assert size%4==0
    total=len(encoded)+sum(len(url) for url in textures.values())
    out=[f'<script>RANGE_LOAD({total},{len(binary)})</script>']
    out+=[f'<script>RANGE_PART("{encoded[i:i+size]}")</script>' for i in range(0,len(encoded),size)]
    out+=[f'<script>RANGE_TEX({json.dumps(stem)},{json.dumps(url)})</script>' for stem,url in sorted(textures.items())]
    return '\n'.join(out)+'\n'

class DependencyCheck(HTMLParser):
    # The one relative reference allowed is the home-screen icon, which build() copies beside the
    # bundles: iOS ignores a data: URL on apple-touch-icon, and a standalone copy of the page loses
    # nothing but that icon.
    ALLOWED={'apple-touch-icon.png'}
    def handle_starttag(self,tag,attrs):
        for name,value in attrs:
            assert not(name in ('src','href') and value and not value.startswith(('data:','#')) and value not in self.ALLOWED),f'External dependency: {value}'

def check_preview(html):
    """The link-preview tags: og:image and og:video as an absolute https URL inside the first 4,096 bytes, naming a
    file in social/. Facebook reads only the first 1 MB of a page and WhatsApp the first 300 KB, and the
    desktop bundle is about 30 MB."""
    head=html.encode()[:4096].decode(errors='ignore')
    for prop in ('og:image','og:video'):
        found=re.search(r'<meta property="'+prop+r'" content="(https://[^"]+)">',head)
        assert found,f'{prop} must appear as an absolute https URL within the first 4096 bytes'
        assert (root/'social'/found.group(1).rsplit('/',1)[1]).is_file(),f'{prop} names a file that is not in social/'

def credits_notice(root):
    """NOTICE.txt for the zip: the README's "Credits and licences" section as it stands, so the
    attributions (OpenStreetMap ODbL, terrain, three.js) travel with the file."""
    text=(root/'README.md').read_text(encoding='utf-8')
    match=re.search(r'^## Credits and licences[ \t]*\n(.*?)(?=^## |\Z)',text,re.S|re.M)
    assert match,'README.md has no "Credits and licences" section'
    body=match.group(1).strip()
    assert body,'the "Credits and licences" section of README.md is empty'
    return 'RANGE: credits and licences\n\n'+body+'\n'

def check_settlement_budget(assets,budget=None):
    """The packed bytes of the phone's settlement chunks, asserted under their budget."""
    budget=MOBILE_SETTLEMENT_BUDGET if budget is None else budget
    size=sum(part_bytes(q) for name,parts in assets.items() if name.startswith('settlement_') for q in parts)
    assert size<budget,f'the phone settlement is {size} bytes, over its {budget} byte budget'
    return size

def build(tier):
    manifest,binary=library()
    assets=read_v3(manifest,binary)
    if tier=='mobile':
        if any(n.startswith('mobile_settlement_') for n in assets):
            assets={n.removeprefix('mobile_'):p for n,p in assets.items() if not n.startswith('settlement_')}
            print(f'phone settlement: {check_settlement_budget(assets)} bytes of {MOBILE_SETTLEMENT_BUDGET}')
        else:
            assets=select(assets,SETTLEMENT_BUDGET)
    else:
        assets={n:p for n,p in assets.items() if not n.startswith('mobile_settlement_')}
    manifest,binary=write_v3(assets,manifest['materials'],manifest.get('pivots',{}),manifest.get('blender',''))
    stems=texture_stems(manifest);data_maps=data_map_stems(manifest)
    textures={};texture_bytes=0;sizes={}
    for stem in sorted(stems):
        path=next((root/'textures'/f'{stem}.{ext}' for ext in ['jpg','png'] if (root/'textures'/f'{stem}.{ext}').exists()),None)
        assert path, f'Missing texture {stem}'
        textures[stem],sizes[stem]=encode_texture(stem,path,tier,data_maps);texture_bytes+=sizes[stem]
    code,order=bundle_code(manifest,binary,textures,tier)
    html=(root/'index.html').read_text(encoding='utf-8')
    entry='<script type="module" src="src/main.js"></script>'
    assert entry in html
    assert 'window.RANGE_GAUGE' in html,'the load-gauge script must precede the data scripts'
    html=html.replace(entry,data_scripts(binary,textures)+'<script type="module">'+code.replace('</script','<\\/script')+'</script>')
    # The faces, inlined the way the textures are. DependencyCheck reads only src and href tag
    # attributes, so a url(assets/fonts/...) left inside the inline <style> would pass it unseen and
    # the phone would silently render in Arial; the asserts below are what catch that.
    for path in sorted((root/'assets/fonts').glob('*.woff2')):
        data=path.read_bytes()
        assert len(data)<16*1024,f'{path.name} is {len(data)} bytes, over the 16 KB font budget'
        html=html.replace(f'url(assets/fonts/{path.name})','url(data:font/woff2;base64,'+base64.b64encode(data).decode()+')')
    # The icon (assets/icon, drawn by tools/icon_planform.py): the SVG favicon inlined like the
    # faces; the home-screen PNG stays a file next to the bundles, since iOS will not take it as data:.
    icon=(root/'assets/icon/favicon.svg').read_bytes()
    html=html.replace('href="assets/icon/favicon.svg"','href="data:image/svg+xml;base64,'+base64.b64encode(icon).decode()+'"')
    html=html.replace('href="assets/icon/apple-touch-icon.png"','href="apple-touch-icon.png"')
    assert html.count('data:image/svg+xml;base64,')==1 and 'assets/icon/' not in html,'the icon links were not rewritten'
    # The loading cover (assets/loading: the share loop cropped below its wordmark, and its first frame),
    # inlined like the icon; it sits before the data scripts, so it is in the first megabyte to arrive.
    for name,mime,attr in (('loop.mp4','video/mp4','src'),('poster.jpg','image/jpeg','poster')):
        data=(root/'assets/loading'/name).read_bytes()
        assert len(data)<800_000,f'assets/loading/{name} is {len(data)} bytes, over its 800 KB budget'
        before=f'{attr}="assets/loading/{name}"'
        assert html.count(before)==1,f'the loading cover {attr} was not found'
        html=html.replace(before,f'{attr}="data:{mime};base64,'+base64.b64encode(data).decode()+'"')
    csp='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; font-src data:; connect-src \'none\'; media-src data: blob:; base-uri \'none\'">'
    html=html.replace('<head>','<head>'+csp+(REDIRECT if tier=='desktop' else ''),1)
    # Not 'assets/fonts/' flat: the licence comment above the @font-face rules carries the path to
    # the OFL text and must survive. A url(), quoted or not, must not.
    assert not re.search(r"url\(\s*['\"]?assets/fonts/",html),'a font url() survived the inlining'
    assert 'font-src data:' in csp,'the CSP would block the inlined faces'
    assert html.count('data:font/woff2;base64,')==2,'expected both Barlow Condensed faces inlined'
    assert 'Barlow Project Authors' in html,'the SIL OFL notice must travel with the faces'
    DependencyCheck().feed(html)
    check_preview(html)
    size=len(html.encode());budget=MOBILE_BUDGET if tier=='mobile' else DESKTOP_BUDGET
    print(f'{tier}: library {len(binary)} bytes, textures {texture_bytes} bytes, page {size} bytes')
    if tier=='mobile':
        # Its own line, so a regression in the source PNG cannot quietly eat the budget: the phone
        # carries the heritage skin now (spec 2026-09-10 touch cockpit, section 10.2).
        encoded=len(textures['raf_typhoon_heritage'].split(',',1)[1])
        print(f'heritage skin: {sizes["raf_typhoon_heritage"]} bytes encoded, {encoded} bytes as base64 in the page')
    assert size<budget,f'{tier} bundle exceeds its size budget: {size} bytes'
    out=root/('dist/mobile.html' if tier=='mobile' else 'dist/index.html');out.parent.mkdir(exist_ok=True)
    out.write_text(html,encoding='utf-8',newline='\n')
    shutil.copyfile(root/'assets/icon/apple-touch-icon.png',out.parent/'apple-touch-icon.png')
    # The link-preview picture, which Pages publishes beside the bundles (dist/social/).
    shutil.copytree(root/'social',out.parent/'social',dirs_exist_ok=True)
    if tier=='desktop':
        with zipfile.ZipFile(root/'RANGE.zip','w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as archive:
            archive.write(out,'RANGE.html');archive.write(root/'vendor/THREE-LICENSE.txt','THREE-LICENSE.txt')
            archive.writestr('NOTICE.txt',credits_notice(root))
        with zipfile.ZipFile(root/'RANGE.zip') as archive:assert archive.testzip() is None
    print(json.dumps({'status':'built','tier':tier,'file':str(out.relative_to(root)),'bytes':out.stat().st_size,'networkAssets':0,'modules':order}))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--tier',choices=['desktop','mobile','both'],default='both')
    args=parser.parse_args()
    for tier in (['desktop','mobile'] if args.tier=='both' else [args.tier]):build(tier)
