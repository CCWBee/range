// The pavement map: a picture of the whole field at 80 cm, and pages of 50 by 100 m at 20 and 10 cm that are
// brought in round the eye as layers of two pairs of texture arrays.
import * as THREE from '../../vendor/three.module.js';

const WIDE = 2, TALL = 4, EACH = WIDE * TALL;

export class Paving {
  // `near` and `mid` are how many pages of 10 cm and 20 cm are held at once.
  constructor(base, { near = 5, mid = 12, half = false } = {}) {
    Object.assign(this, { base, half }); this.active = 0; this.ready = []; this.bytes = 0; this.missing = 0; this.eye = new THREE.Vector3(1e9, 0, 0);
    this.sets = [[10, near], [20, mid]].filter(([, n]) => n).map(([size, slots]) => ({ size, slots: Array.from({ length: slots }, () => ({ key: null, here: false, used: 0 })) }));
  }

  async start(renderer, picture) {
    const m = this.map = await fetch(this.base + 'pave.json').then((r) => r.json()), far = (n) => picture(`${this.base}pave/far.${n}.webp`, this.half ? { most: m.sizes ? m.far.width >> 1 : 0 } : {});
    [this.farColour, this.farData] = await Promise.all([far('colour'), far('data')]);
    this.across = Math.ceil(m.columns / WIDE); this.down = Math.ceil(m.rows / TALL); this.held = new Map();
    for (const [c, r] of m.cells) this.held.set(Math.floor(c / WIDE) + Math.floor(r / TALL) * this.across, true);
    this.table = new THREE.DataTexture(new Uint8Array(this.across * this.down * 4), this.across, this.down); this.table.needsUpdate = true; renderer.initTexture(this.table);
    for (const s of this.sets) {
      const { side } = m.sizes[s.size], layers = s.slots.length * EACH;
      s.maps = ['colour', 'data'].map(() => {
        const t = new THREE.DataArrayTexture(new Uint8Array(side * side * 4 * layers), side, side, layers);
        t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; renderer.initTexture(t); t.image.data = null; return t;
      });
      this.bytes += side * side * 4 * layers * 2 * 4 / 3;
    }
    // One layer stands in where a tier holds no 10 cm pages, so that the shader always has something to read.
    const blank = () => { const t = new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1); t.needsUpdate = true; return t; };
    const [near, mid] = this.sets.length > 1 ? this.sets : [null, this.sets[0]], { origin, cell } = m;
    this.uniforms = {
      farColour: { value: this.farColour }, farData: { value: this.farData }, pages: { value: this.table }, nearColour: { value: near ? near.maps[0] : blank() }, nearData: { value: near ? near.maps[1] : blank() }, midColour: { value: mid.maps[0] }, midData: { value: mid.maps[1] },
      field: { value: new THREE.Vector4(origin[0], origin[1], cell * WIDE, cell * TALL) }, reach: { value: new THREE.Vector2(m.far.width * m.far.texel, m.far.height * m.far.texel) },
    };
    return this;
  }

  // The graphics card has lost every page: room is made for them again and they are brought in afresh.
  lost(renderer) {
    for (const r of this.ready.splice(0)) r.cells.flat().forEach((b) => b.close());
    for (const s of this.sets) {
      for (const q of s.slots) { q.key = null; q.here = false; }
      for (const t of s.maps) { const { width, height, depth } = t.image; t.image.data = new Uint8Array(width * height * depth * 4); t.needsUpdate = true; renderer.initTexture(t); t.image.data = null; }
    }
    this.eye.set(1e9, 0, 0); this.mark(renderer);
  }

  async bring(set, slot, k) {
    slot.key = k; slot.here = false; this.active++;
    try {
      const { side } = this.map.sizes[set.size], c = k % this.across, r = Math.floor(k / this.across), plain = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
      const cells = await Promise.all(['colour', 'data'].map(async (n) => {
        const sheet = await createImageBitmap(await fetch(`${this.base}pave/${set.size}/${c}_${r}.${n}.webp`).then((q) => { if (!q.ok) throw new Error(`status ${q.status}`); return q.blob(); }), plain);
        const parts = await Promise.all(Array.from({ length: EACH }, (_, i) => createImageBitmap(sheet, (i % WIDE) * side, Math.floor(i / WIDE) * side, side, side, plain))); sheet.close(); return parts;
      }));
      if (slot.key === k) this.ready.push({ set, slot, cells }); else cells.flat().forEach((b) => b.close());
    } catch (error) { slot.key = null; this.failed = (this.failed || 0) + 1; if (this.failed < 4) console.warn('pavement', k, error.message); }
    this.active--;
  }

  send(renderer, { set, slot, cells }) {
    const gl = renderer.getContext(), first = set.slots.indexOf(slot) * EACH;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    cells.forEach((parts, n) => {
      renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(set.maps[n]).__webglTexture);
      parts.forEach((b, i) => { gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, first + i, b.width, b.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); b.close(); });
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    });
    slot.here = true; this.mark(renderer);
  }

  // The table says, for each page of the field, which slot of each array holds it; 0 is none.
  mark(renderer) {
    const d = this.table.image.data; d.fill(0);
    for (const s of this.sets) s.slots.forEach((q, i) => { if (q.here) d[q.key * 4 + (s.size === 10 ? 0 : 1)] = i + 1; });
    this.table.needsUpdate = true; renderer.initTexture(this.table);
  }

  update(camera, renderer, uploads = 1) {
    for (let k = 0; k < uploads && this.ready.length; k++) this.send(renderer, this.ready.shift());
    const e = camera.position; if (this.eye.distanceToSquared(e) < 36 && !this.missing) return;
    this.eye.copy(e); this.missing = 0; const { origin, cell } = this.map, w = cell * WIDE, h = cell * TALL, f = camera.matrixWorld.elements, ahead = 50 / Math.max(.2, Math.hypot(f[8], f[10])), x = e.x - f[8] * ahead, z = e.z - f[10] * ahead;
    const near = [...this.held.keys()].map((k) => { const X = origin[0] + (k % this.across) * w, Z = origin[1] + Math.floor(k / this.across) * h; return [k, Math.hypot(Math.max(X - x, 0, x - X - w), Math.max(Z - z, 0, z - Z - h), e.y * .7)]; }).sort((a, b) => a[1] - b[1]);
    for (const s of this.sets) {
      const want = near.slice(0, s.slots.length).filter((q) => q[1] < (s.size === 10 ? 190 : 620)).map((q) => q[0]), has = new Set(s.slots.map((q) => q.key));
      for (const k of want) {
        if (has.has(k)) continue; if (this.active >= 3) { this.missing++; continue; }
        const slot = s.slots.find((q) => q.key === null) || s.slots.find((q) => q.here && !want.includes(q.key)); if (!slot) { this.missing++; continue; }
        this.bring(s, slot, k); this.mark(renderer);
      }
    }
  }

  get settled() { return !this.active && !this.ready.length && !this.missing; }
}

// What the map says at p, for a pixel that covers `across` metres one way and `along` the other: dry colour, height in mm, dry
// roughness and wet. The coarser pictures take over as the pixel grows.
export const PAVING = `
uniform sampler2D farColour,farData,pages;uniform highp sampler2DArray nearColour,nearData,midColour,midData;uniform vec4 field;uniform vec2 reach;
void paving(vec2 p,float across,float along,out vec3 colour,out vec3 data){
 vec2 g=p-field.xy,dx=dFdx(p),dy=dFdy(p),uv=g/reach;float small=max(across,along*.125);
 colour=textureGrad(farColour,uv,dx/reach,dy/reach).rgb;data=textureGrad(farData,uv,dx/reach,dy/reach).rgb;
 vec2 page=floor(g/field.zw);ivec2 n=ivec2(page);if(n.x<0||n.y<0||n.x>=textureSize(pages,0).x||n.y>=textureSize(pages,0).y)return;
 vec2 slot=floor(texelFetch(pages,n,0).rg*255.+.5),m=g-page*field.zw,cell=floor(m/25.);m-=cell*25.;float part=cell.y*2.+cell.x;
 float fine=slot.x>.5?(1.-smoothstep(.09,.16,small)):0.,middle=slot.y>.5?(1.-smoothstep(.26,.48,small)):0.;
 if(middle>0.&&fine<1.){vec3 q=vec3((1.5+m/.2)/128.,(slot.y-1.)*8.+part);colour=mix(colour,textureGrad(midColour,q,dx/25.6,dy/25.6).rgb,middle);data=mix(data,textureGrad(midData,q,dx/25.6,dy/25.6).rgb,middle);}
 if(fine>0.){vec3 q=vec3((3.+m/.1)/256.,(slot.x-1.)*8.+part);colour=mix(colour,textureGrad(nearColour,q,dx/25.6,dy/25.6).rgb,fine);data=mix(data,textureGrad(nearData,q,dx/25.6,dy/25.6).rgb,fine);}
}`;
