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

/** Something you can use in a scene: open a page, look at a painting, open the door. */
export type Item = { id: string; kind: 'nav' | 'paint' | 'door'; pos: THREE.Vector3; stand: THREE.Vector3; label: string; href?: string; image?: string; caption?: string };
export type DoorData = { pivot: THREE.Object3D; open: number; glow: THREE.Light | null; panel: THREE.Object3D | null };
export type SceneData = RoomData & { items?: Item[]; door?: DoorData };

const paintingCanvas = (i: number, title: string) => {
  const w = 640, h = 800, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
  const hue = (i * 67 + 210) % 360;
  const bg = g.createLinearGradient(0, 0, w, h); bg.addColorStop(0, `hsl(${hue} 55% 22%)`); bg.addColorStop(1, `hsl(${(hue + 50) % 360} 60% 52%)`);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 9; k++) { g.globalAlpha = 0.12 + Math.random() * 0.2; g.fillStyle = `hsl(${(hue + k * 24) % 360} 70% ${40 + Math.random() * 30}%)`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 60 + Math.random() * 170, 0, Math.PI * 2); g.fill(); }
  g.globalAlpha = 1; g.fillStyle = 'rgba(255,255,255,.82)'; g.font = '600 40px sans-serif'; g.textAlign = 'center'; g.fillText(title, w / 2, h - 52);
  return c;
};

/** A long, dim hall with paintings on the back wall and a door at the far end. Stand-in until your own corridor.glb exists. */
export function placeholderCorridor(lang: 'vi' | 'en'): SceneData {
  const group = new THREE.Group(), colliders: THREE.Box3[] = [];
  const mat = (color: number, rough = 0.9, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); return mesh;
  };
  const wood = canvasTex(512, 512, (g) => {
    for (let i = 0; i < 8; i++) { g.fillStyle = `hsl(22 30% ${14 + Math.random() * 7}%)`; g.fillRect(i * 64, 0, 62, 512); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(i * 64 + 62, 0, 2, 512); }
  }, [14, 1]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(36, 3.4), new THREE.MeshStandardMaterial({ map: wood, roughness: 0.5 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 0.3); floor.receiveShadow = true; group.add(floor);
  const wall = mat(0x2a2d3a, 0.95);
  box(36, 3.4, 0.2, wall, 0, 1.7, -1.5);                                    // back wall (paintings)
  box(36, 0.2, 3.4, mat(0x181a22), 0, 3.4, 0.3);                           // ceiling
  box(0.2, 3.4, 3.4, wall, -17.9, 1.7, 0.3); box(0.2, 3.4, 3.4, wall, 17.9, 1.7, 0.3);
  box(36, 0.16, 0.06, mat(0x14151b), 0, 0.08, -1.37);                      // skirting
  box(36, 0.07, 0.07, mat(0x14151b), 0, 2.2, -1.38);                       // picture rail
  const runner = new THREE.Mesh(new THREE.PlaneGeometry(23, 1.1), mat(0x4a2230, 1)); runner.rotation.x = -Math.PI / 2; runner.position.set(0, 0.006, 0.1); runner.receiveShadow = true; group.add(runner);
  for (let i = -3; i <= 3; i++) box(0.22, 3.4, 0.14, mat(0x1d1f29), i * 3.2 + 1.6, 1.7, -1.4);   // pilasters between the paintings

  const items: Item[] = [];
  const paintings = WORLD.paintings, n = paintings.length;
  paintings.forEach((p, i) => {
    const x = (i - (n - 1) / 2) * 3.2 + 0.2, y = 1.55, title = lang === 'vi' ? p.title.vi : p.title.en;
    const cv = paintingCanvas(i, title);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    box(1.34, 1.64, 0.06, mat(0x0f0f14, 0.4), x, y, -1.4);
    const art = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 1.44), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 })); art.position.set(x, y, -1.365); art.receiveShadow = true; art.name = `ART_${i + 1}`; group.add(art);
    items.push({ id: `paint${i + 1}`, kind: 'paint', pos: new THREE.Vector3(x, 0.95, -1.2), stand: new THREE.Vector3(x, 0, 0.1), label: title, image: p.src || cv.toDataURL('image/jpeg', 0.85), caption: lang === 'vi' ? p.caption.vi : p.caption.en });
  });

  // the lamp at the start, on a small table
  const lx = -9.0, lz = -0.7;
  box(0.7, 0.05, 0.5, mat(0x4a3322, 0.55), lx, 0.7, lz); for (const [dx, dz] of [[-0.3, -0.2], [0.3, -0.2], [-0.3, 0.2], [0.3, 0.2]]) box(0.05, 0.7, 0.05, mat(0x4a3322, 0.55), lx + dx, 0.35, lz + dz);
  colliders.push(new THREE.Box3(new THREE.Vector3(lx - 0.38, 0, lz - 0.28), new THREE.Vector3(lx + 0.38, 0.8, lz + 0.28)));
  const lamp = new THREE.Group(); lamp.name = 'LAMP'; lamp.position.set(lx, 0.725, lz); group.add(lamp);
  const brass = mat(0xb08a4a, 0.35, 0.9);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.04, 24), brass); base.position.y = 0.02;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.3, 10), brass); stem.position.y = 0.19;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 20, 16), new THREE.MeshStandardMaterial({ color: 0x332a20, emissive: WORLD.light.lampColor, emissiveIntensity: 0, roughness: 0.3 })); bulb.position.y = 0.4; bulb.name = 'BULB';
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.17, 0.2, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xc9b99a, roughness: 0.9, side: THREE.DoubleSide, emissive: 0x2a1c0e, emissiveIntensity: 0.2 })); shade.position.y = 0.45;
  lamp.add(base, stem, bulb, shade); lamp.traverse((o) => { o.castShadow = false; });

  // the door at the far end: frame, a bright space behind it, and a panel that swings away
  const dx = 10.3;
  box(1.5, 2.55, 0.12, mat(0x0d0b0a), dx, 1.275, -1.42);
  const glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 2.3), new THREE.MeshBasicMaterial({ color: 0xffe2b8 })); glowPlane.position.set(dx, 1.15, -1.5); group.add(glowPlane);
  const pivot = new THREE.Group(); pivot.position.set(dx + 0.57, 0, -1.34); group.add(pivot);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(1.14, 2.3, 0.07), mat(0x5a3a22, 0.6)); panel.position.set(-0.57, 1.15, 0); panel.castShadow = true; pivot.add(panel);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), mat(0xd8b46a, 0.3, 1)); knob.position.set(-1.0, 1.05, 0.06); pivot.add(knob);
  const doorLight = new THREE.PointLight(0xffd9a0, 0, 7, 2); doorLight.position.set(dx, 1.5, -0.9); group.add(doorLight);
  items.push({ id: 'door', kind: 'door', pos: new THREE.Vector3(dx, 1.35, -1.2), stand: new THREE.Vector3(dx, 0, 0.0), label: lang === 'vi' ? 'Mở cửa' : 'Open the door' });

  return {
    group, colliders, bulb, lamp, hotspots: new Map(), stands: new Map(), items,
    door: { pivot, open: 0, glow: doorLight, panel },
    bounds: new THREE.Box3(new THREE.Vector3(-10.9, 0, -0.7), new THREE.Vector3(10.9, 3, 0.95)),
    spawn: new THREE.Vector3(-10.4, 0, 0.1),
  };
}
