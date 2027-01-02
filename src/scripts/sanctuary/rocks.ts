/** Chiselled stone blocks built from the layout: flat cuts on the corners and edges, then layered displacement. */
import type * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ImprovedNoise } from 'three/examples/jsm/math/ImprovedNoise.js';
import { BLOCKS, REF, type Block } from './layout';

type Three = typeof import('three');

const noise = new ImprovedNoise();
const rng = (seed: number) => { let s = (Math.abs(seed) % 2147483646) + 1; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };

function blockGeometry(THREE: Three, block: Block, detail: number): T.BufferGeometry {
  const { d, t } = block;
  // An edge on the far side of the picture's centre is drawn by the back face, so the outline stays where it was authored.
  const edge = (px: number, left: boolean) => (px - REF.cx) / REF.f * ((left ? px < REF.cx : px > REF.cx) ? d : d + t);
  const x0 = edge(block.x[0], true), x1 = edge(block.x[1], false);
  const height = (py: number) => REF.eye + (REF.horizon - py) / REF.f * d;
  const [top, bottom] = [height(block.y[0]), height(block.y[1])];
  const [topR, bottomR] = block.slant ? [height(block.slant[0]), height(block.slant[1])] : [top, bottom];

  const w = x1 - x0, h = Math.max(top - bottom, topR - bottomR);
  const cell = Math.max(0.035, d * detail / REF.f);          // vertex spacing ≈ `detail` pixels on screen
  const seg = (size: number) => Math.min(170, Math.max(2, Math.round(size / cell)));
  const geometry = new THREE.BoxGeometry(w, h, t, seg(w), seg(h), Math.min(48, seg(t)));
  const random = rng(block.seed);
  const half = new THREE.Vector3(w / 2, h / 2, t / 2);
  const small = Math.min(w, h, t);

  // chisel planes, each shaving a corner or an edge of the box
  const planes: { n: T.Vector3; off: number }[] = [];
  for (let i = 0; i < block.chips; i += 1) {
    const s = () => (random() < 0.5 ? -1 : 1);
    const n = new THREE.Vector3(s() * (0.35 + random()), s() * (0.35 + random()), s() * (0.35 + random()));
    if (random() < 0.62) n.setComponent(Math.floor(random() * 3), (random() - 0.5) * 0.16);
    n.normalize();
    const support = Math.abs(n.x) * half.x + Math.abs(n.y) * half.y + Math.abs(n.z) * half.z;
    planes.push({ n, off: support - small * (0.02 + random() * random() * 0.17) * block.cut });
  }

  const position = geometry.getAttribute('position') as T.BufferAttribute;
  const v = new THREE.Vector3(), core = new THREE.Vector3();
  const bevel = Math.min(small * 0.08, d * (block.cut < 1 ? 2 : 4) / REF.f);
  const amp = block.rough;
  const s = (Math.abs(block.seed) % 97) + 0.37;
  for (let i = 0; i < position.count; i += 1) {
    v.fromBufferAttribute(position, i);
    core.set(
      THREE.MathUtils.clamp(v.x, -half.x + bevel, half.x - bevel),
      THREE.MathUtils.clamp(v.y, -half.y + bevel, half.y - bevel),
      THREE.MathUtils.clamp(v.z, -half.z + bevel, half.z - bevel),
    );
    v.sub(core).setLength(bevel).add(core);
    for (const plane of planes) {
      const over = v.dot(plane.n) - plane.off;
      if (over > 0) v.addScaledVector(plane.n, -over);
    }
    // displacement depends on the position only, so the faces of the box stay welded
    const { x, y, z } = v;
    if (block.cut >= 1) {                       // the near rock breaks into large tilted slabs
      const q = Math.floor(x * 1.15 + noise.noise(y * 0.7, z * 0.7, s) * 1.4), r = Math.floor((y + x * 0.35) * 1.5 + noise.noise(x * 0.6, z, s) * 1.2);
      const slab = noise.noise(q * 0.73 + s, r * 0.61, 0.5);
      v.z += slab * amp * 2.2;
      v.x += slab * amp * 0.8 * Math.sign(x);
    }
    const big = noise.noise(x * 0.55 + s, y * 0.55, z * 0.55);
    const ledge = Math.round(noise.noise(x * 1.1, y * 0.8 + s, z * 1.1) * 3) / 3;   // stepped fractures
    const dx = noise.noise(x * 2.3 + s, y * 2.3, z * 2.3), dy = noise.noise(x * 2.3, y * 2.3 + s, z * 2.3), dz = noise.noise(x * 2.3, y * 2.3, z * 2.3 + s);
    v.x += amp * (big * 1.1 + ledge * 1.2 + dx * 0.25);
    v.y += amp * (ledge * 0.35 + dy * 0.2);
    v.z += amp * (big * 1.0 + ledge * 1.3 + dz * 0.25);
    // slanted tops and bottoms, then into place
    const u = THREE.MathUtils.clamp((v.x + half.x) / w, 0, 1), k = THREE.MathUtils.clamp((v.y + half.y) / h, 0, 1);
    const lo = bottom + (bottomR - bottom) * u, hi = top + (topR - top) * u;
    position.setXYZ(i, v.x + (x0 + x1) / 2, lo + (hi - lo) * k + (v.y - (k - 0.5) * h), v.z - d - t / 2);
  }
  geometry.computeVertexNormals();
  const look = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) look.set([block.bump, block.gloss, block.shade], i * 3);
  geometry.setAttribute('aLook', new THREE.BufferAttribute(look, 3));
  geometry.deleteAttribute('uv');
  geometry.clearGroups();
  return geometry;
}

/** Every block in one mesh, so the whole set is a single draw call. `detail` = vertex spacing in screen pixels. */
export function rockMesh(THREE: Three, material: T.Material, detail: number): T.Mesh {
  const parts = BLOCKS.map((block) => blockGeometry(THREE, block, detail));
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}
