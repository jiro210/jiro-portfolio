import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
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

/** The wide room: bookshelf, gallery, easel, desk with the phone (contact), and a door on the right that leads to the main site. Stand-in until your own room.glb exists. */
export function placeholderRoom(lang: 'vi' | 'en'): SceneData {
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
  box(13.8, 3.3, 0.2, wall, -1.1, 1.65, -2.7); box(1.0, 3.3, 0.2, wall, 7.5, 1.65, -2.7); box(1.2, 0.95, 0.2, wall, 6.4, 2.825, -2.7);   // back wall, with an opening for the exit door at x 5.8 to 7.0
  box(0.2, 3.3, 7, wall, -7.4, 1.65, 0.4); box(0.2, 3.3, 7, wall, 7.4, 1.65, 0.4);
  box(16, 0.2, 7, mat(0x1d2029), 0, 3.4, 0.4);
  box(16, 0.14, 0.06, mat(0x15171d), 0, 0.07, -2.56);                       // skirting
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.9, 48), mat(0x6a2f3a, 1)); rug.rotation.x = -Math.PI / 2; rug.position.set(-0.4, 0.006, 0.6); rug.receiveShadow = true; group.add(rug);

  // the exit door (right side): opening, bright space behind it, a panel that swings away
  const ex = 6.4;
  box(1.3, 0.1, 0.28, mat(0x14110f), ex, 2.33, -2.7);
  const glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.6), new THREE.MeshBasicMaterial({ color: 0xffcf94, fog: false })); glowPlane.position.set(ex, 1.25, -3.3); group.add(glowPlane);
  const pivot = new THREE.Group(); pivot.position.set(ex + 0.58, 0, -2.62); group.add(pivot);
  const dpanel = new THREE.Mesh(new THREE.BoxGeometry(1.14, 2.3, 0.07), mat(0x5a3a22, 0.6)); dpanel.position.set(-0.57, 1.15, 0); dpanel.castShadow = true; pivot.add(dpanel);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), mat(0xd8b46a, 0.3, 1)); knob.position.set(-1.0, 1.05, 0.06); pivot.add(knob);
  const doorLight = new THREE.PointLight(0xffd9a0, 0, 8, 2); doorLight.position.set(ex, 1.5, -1.4); group.add(doorLight);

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

  // the desk phone (contact), on a small side table
  const px = WORLD.hotspots.contact.at[0], black = new THREE.MeshStandardMaterial({ color: 0x0b0b0e, roughness: 0.25, metalness: 0.3 });
  box(0.7, 0.05, 0.55, desk, px, 0.74, -2.0, true); for (const [dx, dz] of [[-0.3, -0.22], [0.3, -0.22], [-0.3, 0.22], [0.3, 0.22]]) box(0.05, 0.74, 0.05, desk, px + dx, 0.37, -2.0 + dz);
  box(0.26, 0.07, 0.22, black, px, 0.795, -2.0); box(0.22, 0.05, 0.07, black, px, 0.865, -2.0);
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.012, 0.02), new THREE.MeshBasicMaterial({ color: 0xff7a4a })); led.position.set(px - 0.08, 0.833, -1.93); group.add(led);

  const hotspots = new Map<string, THREE.Vector3>(), stands = new Map<string, THREE.Vector3>(), items: Item[] = [];
  const def = WORLD.hotspots.contact, cat = new THREE.Vector3(...def.at), cst = new THREE.Vector3(def.at[0], 0, -1.0);
  hotspots.set('contact', cat); stands.set('contact', cst);
  items.push({ id: 'contact', kind: 'nav', pos: cat, stand: cst, label: lang === 'vi' ? def.label.vi : def.label.en, href: def.href });

  // four floating memories
  const shardColors = [0xffb86b, 0x8f7bff, 0x6be0ff, 0xff7aa8], shardX = [-4.3, -2.2, 1.8, 3.0];
  WORLD.story.memories.forEach((m, i) => {
    const shard = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 0), new THREE.MeshStandardMaterial({ color: shardColors[i], emissive: shardColors[i], emissiveIntensity: 1.6, roughness: 0.25, metalness: 0.2 }));
    shard.position.set(shardX[i], 1.15, -1.7); shard.name = `MEM_${i + 1}`; group.add(shard);
    items.push({ id: `mem${i + 1}`, kind: 'memory', n: i + 1, obj: shard, pos: shard.position.clone(), stand: new THREE.Vector3(shardX[i], 0, -0.95), label: lang === 'vi' ? m.title.vi : m.title.en });
  });

  // the broken mirror on the back wall; once healed it becomes a real mirror showing the character
  const mx = 0.3, mirrorGroup = new THREE.Group(); mirrorGroup.position.set(mx, 1.45, -2.58); group.add(mirrorGroup);
  box(1.3, 2.1, 0.08, mat(0x2a1b12, 0.5), mx, 1.45, -2.62);
  const darkGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.9), new THREE.MeshStandardMaterial({ color: 0x0b0d14, roughness: 0.15, metalness: 0.8 })); mirrorGroup.add(darkGlass);
  const crackTex = canvasTex(256, 512, (g) => {
    g.strokeStyle = 'rgba(220,230,255,.85)'; g.lineWidth = 2;
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3; let x = 150, y = 190; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += Math.cos(a + (Math.random() - 0.5) * 0.7) * 38; y += Math.sin(a + (Math.random() - 0.5) * 0.7) * 38; g.lineTo(x, y); } g.stroke(); }
    g.lineWidth = 1; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(150, 190, 30 + i * 28, 0, Math.PI * 2); g.stroke(); }
  });
  const crack = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.9), new THREE.MeshBasicMaterial({ map: crackTex, transparent: true, depthWrite: false })); crack.position.z = 0.01; crack.name = 'MIRROR_CRACK'; mirrorGroup.add(crack);
  const heal = () => {
    mirrorGroup.remove(darkGlass);
    const refl = new Reflector(new THREE.PlaneGeometry(1.1, 1.9), { textureWidth: 512, textureHeight: 1024, color: 0xb8b8c8, clipBias: 0.003 });
    refl.position.z = 0.005; mirrorGroup.add(refl); crack.visible = false;
  };
  items.push({ id: 'mirror', kind: 'mirror', pos: new THREE.Vector3(mx, 1.4, -2.45), stand: new THREE.Vector3(mx, 0, -1.0), label: lang === 'vi' ? WORLD.story.labels.mirrorLocked.vi : WORLD.story.labels.mirrorLocked.en });
  items.push({ id: 'exit', kind: 'door', to: 'site', pos: new THREE.Vector3(ex, 1.35, -2.5), stand: new THREE.Vector3(ex - 0.5, 0, -1.2), label: lang === 'vi' ? 'Ra web chính' : 'Enter the main site' });
  return {
    group, colliders, bulb, lamp, hotspots, stands, items, story: { crack, heal, led },
    door: { pivot, open: 0, glow: doorLight, panel: dpanel },
    bounds: new THREE.Box3(new THREE.Vector3(-5.9, 0, -2.2), new THREE.Vector3(6.2, 3, 2.7)),
    spawn: new THREE.Vector3(-5.2, 0, 0.9),
  };
}

/** Something you can use in a scene: open a page, look at a painting, open the door. */
export type Item = { id: string; kind: 'nav' | 'paint' | 'door' | 'memory' | 'mirror'; /** memory: which one (1-4) */ n?: number; /** the object that disappears when collected */ obj?: THREE.Object3D; /** door: where it leads */ to?: 'room' | 'site'; pos: THREE.Vector3; stand: THREE.Vector3; label: string; href?: string; image?: string; caption?: string; /** yaw the character takes to face the thing */ face?: number };
export type DoorData = { pivot: THREE.Object3D; open: number; glow: THREE.Light | null; panel: THREE.Object3D | null };
export type StoryParts = { crack?: THREE.Object3D; heal?: () => void; led?: THREE.Mesh };
export type SceneData = RoomData & {
  story?: StoryParts; items?: Item[]; door?: DoorData };

const paintingCanvas = (i: number, title: string) => {
  const w = 640, h = 800, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
  const hue = (i * 67 + 210) % 360;
  const bg = g.createLinearGradient(0, 0, w, h); bg.addColorStop(0, `hsl(${hue} 55% 22%)`); bg.addColorStop(1, `hsl(${(hue + 50) % 360} 60% 52%)`);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 9; k++) { g.globalAlpha = 0.12 + Math.random() * 0.2; g.fillStyle = `hsl(${(hue + k * 24) % 360} 70% ${40 + Math.random() * 30}%)`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 60 + Math.random() * 170, 0, Math.PI * 2); g.fill(); }
  g.globalAlpha = 1; g.fillStyle = 'rgba(255,255,255,.82)'; g.font = '600 40px sans-serif'; g.textAlign = 'center'; g.fillText(title, w / 2, h - 52);
  return c;
};

/**
 * A long, dim hall. The character walks away from the camera (towards -Z): paintings on both walls
 * and a door at the far end that opens into the wide room.
 * Stand-in until your own corridor.glb exists.
 */
export function placeholderCorridor(lang: 'vi' | 'en'): SceneData {
  const group = new THREE.Group(), colliders: THREE.Box3[] = [];
  const mat = (color: number, rough = 0.9, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, to: THREE.Object3D = group) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; to.add(mesh); return mesh;
  };
  const W = 1.9, Z0 = 5, Z1 = -34, L = Z0 - Z1, mid = (Z0 + Z1) / 2;
  const wood = canvasTex(512, 512, (g) => {
    for (let i = 0; i < 8; i++) { g.fillStyle = `hsl(22 30% ${14 + Math.random() * 7}%)`; g.fillRect(i * 64, 0, 62, 512); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(i * 64 + 62, 0, 2, 512); }
  }, [3.2, 8]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, L), new THREE.MeshStandardMaterial({ map: wood, roughness: 0.5 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, mid); floor.receiveShadow = true; group.add(floor);
  const wall = mat(0x2a2d3a, 0.95), dark = mat(0x14151b);
  box(0.2, 3.4, L, wall, -W - 0.1, 1.7, mid); box(0.2, 3.4, L, wall, W + 0.1, 1.7, mid);   // side walls
  box(W * 2 + 0.4, 3.4, 0.2, wall, 0, 1.7, Z0 + 0.1);                                      // wall behind the camera
  box(W * 2 + 0.4, 0.2, L, mat(0x181a22), 0, 3.5, mid);                                    // ceiling
  for (const sx of [-1, 1]) { box(0.06, 0.16, L, dark, sx * (W - 0.03), 0.08, mid); box(0.07, 0.07, L, dark, sx * (W - 0.035), 2.2, mid); }
  const runner = new THREE.Mesh(new THREE.PlaneGeometry(1.1, L - 4), mat(0x4a2230, 1)); runner.rotation.x = -Math.PI / 2; runner.position.set(0, 0.006, mid); runner.receiveShadow = true; group.add(runner);
  for (let z = Z0 - 3; z > Z1 + 1; z -= 3.9) { for (const sx of [-1, 1]) box(0.14, 3.4, 0.22, mat(0x1d1f29), sx * (W - 0.05), 1.7, z); box(W * 2, 0.18, 0.22, mat(0x1d1f29), 0, 3.31, z); }   // pilasters and ceiling beams

  const items: Item[] = [];
  const paintings = WORLD.paintings;
  paintings.forEach((p, i) => {
    const side = i % 2 === 0 ? -1 : 1, z = -6 - i * 4.6, y = 1.55, title = lang === 'vi' ? p.title.vi : p.title.en;
    const cv = paintingCanvas(i, title);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const g = new THREE.Group(); g.position.set(side * (W - 0.03), y, z); g.rotation.y = -side * Math.PI / 2; group.add(g);   // faces into the hall
    box(1.34, 1.64, 0.06, mat(0x0f0f14, 0.4), 0, 0, 0, g);
    const art = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 1.44), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.16 }));
    art.position.z = 0.035; art.name = `ART_${i + 1}`; g.add(art);
    items.push({ id: `paint${i + 1}`, kind: 'paint', pos: new THREE.Vector3(side * (W - 0.15), 1.45, z), stand: new THREE.Vector3(side * 0.55, 0, z), face: side * Math.PI / 2, label: title, image: p.src || cv.toDataURL('image/jpeg', 0.85), caption: lang === 'vi' ? p.caption.vi : p.caption.en });
  });

  const tbl = mat(0x4a3322, 0.55);
  // the lamp at the start, on a small table against the left wall
  const lx = -W + 0.4, lz = -1.0;
  box(0.5, 0.05, 0.8, tbl, lx, 0.7, lz); for (const [dx, dz] of [[-0.2, -0.34], [0.2, -0.34], [-0.2, 0.34], [0.2, 0.34]]) box(0.05, 0.7, 0.05, tbl, lx + dx, 0.35, lz + dz);
  colliders.push(new THREE.Box3(new THREE.Vector3(lx - 0.27, 0, lz - 0.42), new THREE.Vector3(lx + 0.27, 0.8, lz + 0.42)));
  const lamp = new THREE.Group(); lamp.name = 'LAMP'; lamp.position.set(lx, 0.725, lz); group.add(lamp);
  const brass = mat(0xb08a4a, 0.35, 0.9);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.04, 24), brass); base.position.y = 0.02;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.3, 10), brass); stem.position.y = 0.19;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 20, 16), new THREE.MeshStandardMaterial({ color: 0x332a20, emissive: WORLD.light.lampColor, emissiveIntensity: 0, roughness: 0.3 })); bulb.position.y = 0.4; bulb.name = 'BULB';
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.17, 0.2, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xc9b99a, roughness: 0.9, side: THREE.DoubleSide, emissive: 0x2a1c0e, emissiveIntensity: 0.2 })); shade.position.y = 0.45;
  lamp.add(base, stem, bulb, shade); lamp.traverse((o) => { o.castShadow = false; });

  // the door at the far end: an opening in the end wall, a bright space behind it, and a panel that swings away
  box(1.5, 3.4, 0.2, wall, -1.35, 1.7, Z1 - 0.1); box(1.5, 3.4, 0.2, wall, 1.35, 1.7, Z1 - 0.1); box(1.2, 1.1, 0.2, wall, 0, 2.85, Z1 - 0.1);
  box(1.3, 0.1, 0.28, dark, 0, 2.33, Z1 - 0.1);
  const glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.6), new THREE.MeshBasicMaterial({ color: 0xffcf94, fog: false })); glowPlane.position.set(0, 1.25, Z1 - 0.6); group.add(glowPlane);
  const pivot = new THREE.Group(); pivot.position.set(0.58, 0, Z1 - 0.02); group.add(pivot);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(1.14, 2.3, 0.07), mat(0x5a3a22, 0.6)); panel.position.set(-0.57, 1.15, 0); panel.castShadow = true; pivot.add(panel);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), mat(0xd8b46a, 0.3, 1)); knob.position.set(-1.0, 1.05, 0.06); pivot.add(knob);
  const doorLight = new THREE.PointLight(0xffd9a0, 0, 8, 2); doorLight.position.set(0, 1.5, Z1 + 1.3); group.add(doorLight);
  items.push({ id: 'door', kind: 'door', to: 'room', pos: new THREE.Vector3(0, 1.4, Z1 + 0.3), stand: new THREE.Vector3(0, 0, Z1 + 1.9), label: lang === 'vi' ? 'Vào phòng' : 'Enter the room' });

  return {
    group, colliders, bulb, lamp, hotspots: new Map(), stands: new Map(), items,
    door: { pivot, open: 0, glow: doorLight, panel },
    bounds: new THREE.Box3(new THREE.Vector3(-1.3, 0, Z1 + 1.7), new THREE.Vector3(1.3, 3, 2.4)),
    spawn: new THREE.Vector3(0, 0, 1.6),
  };
}
