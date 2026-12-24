import * as THREE from 'three';
import { WORLD } from './config';

export type RoomData = {
  group: THREE.Group;
  colliders: THREE.Box3[];
  bounds: THREE.Box3;
  spawn: THREE.Vector3;
  lamp: THREE.Object3D;
  /** the glowing bulb (emissive material) so the intro can switch it on */
  bulb: THREE.Mesh | null;
  /** hotspot id -> where its marker floats */
  hotspots: Map<string, THREE.Vector3>;
  stands: Map<string, THREE.Vector3>;
};

const canvasTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
};

/** A simple reading room built from boxes, so the world, camera, collision and hotspots can be tried before your own room exists. */
export function placeholderRoom(): RoomData {
  const group = new THREE.Group();
  const colliders: THREE.Box3[] = [];
  const mat = (color: number, rough = 0.85, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, collide = false) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh);
    if (collide) colliders.push(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, y, z), new THREE.Vector3(w, h, d)));
    return mesh;
  };

  // floor, walls, ceiling
  const wood = canvasTex(512, 512, (g) => {
    for (let i = 0; i < 8; i++) {
      const l = 22 + Math.random() * 8; g.fillStyle = `hsl(24 38% ${l}%)`; g.fillRect(0, i * 64, 512, 62);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, i * 64 + 62, 512, 2);
      for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.07})`; g.fillRect(Math.random() * 512, i * 64 + Math.random() * 60, 60 + Math.random() * 120, 1); }
    }
  }, [7, 3]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 7), new THREE.MeshStandardMaterial({ map: wood, roughness: 0.55 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 0.4); floor.receiveShadow = true; group.add(floor);
  const wall = mat(0x2b3140, 0.95);
  box(16, 3.3, 0.2, wall, 0, 1.65, -2.7);
  box(0.2, 3.3, 7, wall, -7.4, 1.65, 0.4); box(0.2, 3.3, 7, wall, 7.4, 1.65, 0.4);
  box(16, 0.2, 7, mat(0x1d2029), 0, 3.4, 0.4);
  box(16, 0.14, 0.06, mat(0x15171d), 0, 0.07, -2.56);                       // skirting
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.9, 48), mat(0x6a2f3a, 1)); rug.rotation.x = -Math.PI / 2; rug.position.set(-0.4, 0.006, 0.6); rug.receiveShadow = true; group.add(rug);

  // door (contact)
  box(1.3, 2.35, 0.1, mat(0x14110f), 4.9, 1.175, -2.58);
  box(1.05, 2.15, 0.08, mat(0x5a3a22, 0.6), 4.9, 1.1, -2.5);
  box(0.06, 0.06, 0.1, mat(0xd8b46a, 0.3, 1), 5.25, 1.05, -2.43);

  // bookshelf (models)
  const bx = -4.7, shelf = mat(0x3d2b1e, 0.7);
  box(0.08, 2.4, 0.45, shelf, bx - 0.86, 1.2, -2.3); box(0.08, 2.4, 0.45, shelf, bx + 0.86, 1.2, -2.3);
  box(1.8, 0.07, 0.45, shelf, bx, 2.4, -2.3); box(1.8, 2.4, 0.05, mat(0x2a1d14), bx, 1.2, -2.52);
  for (let r = 0; r < 5; r++) {
    const y = 0.07 + r * 0.58; box(1.7, 0.05, 0.45, shelf, bx, y, -2.3);
    let x = bx - 0.78;
    while (x < bx + 0.75) {
      const w = 0.04 + Math.random() * 0.06, h = 0.3 + Math.random() * 0.2;
      box(w, h, 0.28, mat(new THREE.Color().setHSL(Math.random(), 0.45, 0.32 + Math.random() * 0.15).getHex(), 0.8), x + w / 2, y + 0.025 + h / 2, -2.3);
      x += w + 0.004;
    }
  }
  colliders.push(new THREE.Box3(new THREE.Vector3(bx - 0.95, 0, -2.6), new THREE.Vector3(bx + 0.95, 2.4, -2.05)));

  // gallery frames
  const frameCols = [0xc66a4a, 0x4a8fc6, 0xd8b46a, 0x7a5ac6];
  frameCols.forEach((c, i) => {
    const fx = -3.1 + (i % 2) * 1.5 + (i > 1 ? 0.2 : 0), fy = i > 1 ? 1.2 : 1.85;
    box(1.2, 0.8, 0.05, mat(0x15171d, 0.5), fx, fy, -2.55);
    const art = box(1.06, 0.66, 0.02, new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, emissive: c, emissiveIntensity: 0.06 }), fx, fy, -2.52);
    art.castShadow = false;
  });

  // works easel / poster
  box(1.5, 1.05, 0.05, mat(0x15171d, 0.5), 0.3, 1.65, -2.55);
  box(1.36, 0.92, 0.02, new THREE.MeshStandardMaterial({ color: 0x1b1630, emissive: 0x6d4cd8, emissiveIntensity: 0.18, roughness: 0.5 }), 0.3, 1.65, -2.52);

  // desk (about)
  const desk = mat(0x4a3322, 0.55);
  box(1.7, 0.07, 0.8, desk, 2.7, 0.76, -1.9, true);
  for (const dx of [-0.78, 0.78]) box(0.07, 0.76, 0.7, desk, 2.7 + dx, 0.38, -1.9);
  box(0.62, 0.38, 0.03, mat(0x0c0d12, 0.3, 0.4), 2.7, 1.1, -2.2);
  box(0.12, 0.2, 0.1, mat(0x0c0d12), 2.7, 0.9, -2.18);

  // the lamp: a small table with a bulb on it
  const lx = -0.9, lz = -1.75;
  box(0.7, 0.05, 0.5, desk, lx, 0.7, lz, true);
  for (const [dx, dz] of [[-0.3, -0.2], [0.3, -0.2], [-0.3, 0.2], [0.3, 0.2]]) box(0.05, 0.7, 0.05, desk, lx + dx, 0.35, lz + dz);
  const lamp = new THREE.Group(); lamp.name = 'LAMP'; lamp.position.set(lx, 0.725, lz); group.add(lamp);
  const brass = mat(0xb08a4a, 0.35, 0.9);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.04, 24), brass); base.position.y = 0.02;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.3, 10), brass); stem.position.y = 0.19;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 20, 16), new THREE.MeshStandardMaterial({ color: 0x332a20, emissive: WORLD.light.lampColor, emissiveIntensity: 0, roughness: 0.3 }));
  bulb.position.y = 0.4; bulb.name = 'BULB';
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.17, 0.2, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xc9b99a, roughness: 0.9, side: THREE.DoubleSide, emissive: 0x2a1c0e, emissiveIntensity: 0.2 }));
  shade.position.y = 0.45;
  lamp.add(base, stem, bulb, shade);
  lamp.traverse((o) => { o.castShadow = false; });

  const hotspots = new Map<string, THREE.Vector3>(), stands = new Map<string, THREE.Vector3>();
  for (const [id, def] of Object.entries(WORLD.hotspots)) {
    hotspots.set(id, new THREE.Vector3(...def.at));
    stands.set(id, new THREE.Vector3(def.at[0], 0, -1.0));
  }
  return {
    group, colliders, bulb, lamp, hotspots, stands,
    bounds: new THREE.Box3(new THREE.Vector3(-5.9, 0, -2.2), new THREE.Vector3(5.9, 3, 2.7)),
    spawn: new THREE.Vector3(1.2, 0, 1.4),
  };
}
