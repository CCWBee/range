// Original game art. The nose points along local -Z. All colour bands and fins share
// a single draw with the body, including in the close view behind a released store.
import * as THREE from '../vendor/three.module.js';

const paint = [.39,.42,.41], ring = [.15,.17,.18], dark = [.035,.043,.05], stripe = [.83,.49,.065];
const cache = new Map();
function model(level) {
  if (cache.has(level)) return cache.get(level);
  const positions = [], colours = [];
  function face(a,b,c,d,colour) {
    positions.push(...a,...b,...c,...a,...c,...d);
    for (let i=0;i<6;i++) colours.push(...colour);
  }
  function box(x,y,z,w,h,l,colour) {
    const g = new THREE.BoxGeometry(w,h,l).translate(x,y,z);
    const pos = g.attributes.position;
    for (const i of g.index.array) {
      positions.push(pos.getX(i),pos.getY(i),pos.getZ(i));
      colours.push(...colour);
    }
    g.dispose();
  }
  if (level === 'rack') {
    box(0,0,0,.47,.10,1.14,ring);
    for (const side of [-1,1]) {
      box(side*.225,-.04,0,.07,.08,1.30,paint);
      box(0,-.125,side*.31,.085,.17,.12,ring);
    }
    box(0,-.20,0,.095,.05,1.24,paint);
  } else {
    const near = level === 'near', segments = near ? 16 : level === 'mid' ? 8 : 5;
    const section = (r,z,i) => [r*Math.cos(2*Math.PI*i/segments),r*Math.sin(2*Math.PI*i/segments),z];
    let r=0,z=-.93;
    function band(radius,end,colour) {
      for (let i=0;i<segments;i++) face(section(r,z,i),section(r,z,i+1),section(radius,end,i+1),section(radius,end,i),colour);
      r=radius; z=end;
    }
    band(.043,-.91,dark); band(.078,-.84,dark);
    band(.091,-.74,ring);
    if (near) { band(.091,-.66,paint); band(.091,-.62,stripe); }
    band(.091,.48,paint);
    if (near) { band(.091,.515,ring); band(.091,.795,paint); }
    band(.085,.865,ring); band(.064,.865,paint); band(.041,.805,dark); band(0,.805,dark);
    if (level !== 'far') for (let i=0;i<4;i++) {
      const angle=(i+.5)*Math.PI/2, x=Math.cos(angle), y=Math.sin(angle);
      const tip=(r,z,t)=>[r*x-t*y,r*y+t*x,z];
      function fin(front,back,height,sweep) {
        const side=t=>[tip(.077,front,t),tip(height,front+sweep,t),tip(height,back,t),tip(.077,back,t)];
        const a=side(.006), b=side(-.006);
        face(...b,paint); face(...a.slice().reverse(),paint);
        for(let j=0;j<3;j++) face(b[j],a[j],a[j+1],b[j+1],ring);
      }
      fin(.49,.815,.178,.155);
      if (near) fin(-.515,-.34,.131,.103);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  g.setAttribute('seen',new THREE.Float32BufferAttribute(new Float32Array(positions.length/3),1));
  g.computeVertexNormals();
  cache.set(level,g);
  return g;
}

export function storeMesh(level,material) {
  const mesh = new THREE.Mesh(model(level), material);
  mesh.name = level === 'rack' ? 'triple rack' : 'brimstone';
  mesh.castShadow = true;
  return mesh;
}

// Alternate wings at each station. The centre round hangs below its neighbours.
export function tripleRacks(root, mounts, material) {
  const racks = mounts.slice(0,2).map(([x,y,z]) => {
    const rack = storeMesh('rack',material);
    rack.position.set(x,y,z);
    root.add(rack);
    return rack;
  });
  return [-1,1,0].flatMap(lane=>racks.map(rack=>{
    const seat = new THREE.Group();
    seat.position.set(lane*Math.sign(rack.position.x)*.225,lane ? -.18 : -.32,0);
    rack.add(seat);
    return seat;
  }));
}
