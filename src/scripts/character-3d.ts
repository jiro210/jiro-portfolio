/**
 * Real-time 3D character (Three.js). One class is used both on the public page (live character)
 * and inside the editor's shading window (inspection viewer).
 * Materials follow glTF PBR; every override (colour, roughness, textures…) is applied on top of the file.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { fetchJoined, joinedCache } from '../lib/parts';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { defaultLighting, type Anim, type Binding, type Lighting, type MatOverride } from '../lib/layout';

export type RenderMode = 'lit' | 'clay' | 'albedo' | 'normal' | 'wireframe' | 'unlit';
export const RENDER_MODES: { id: RenderMode; label: string; hint: string }[] = [
  { id: 'lit', label: 'Final render', hint: 'Textures + lights, as visitors see it' },
  { id: 'clay', label: 'Clay', hint: 'Grey material — judge form and light only' },
  { id: 'albedo', label: 'Albedo', hint: 'Colour/texture without lighting' },
  { id: 'normal', label: 'Normals', hint: 'Surface direction (debug normal maps)' },
  { id: 'wireframe', label: 'Wireframe', hint: 'Mesh topology' },
  { id: 'unlit', label: 'Flat shading', hint: 'Faceted shading, no textures' },
];
type SlotName = 'map' | 'normalMap' | 'roughnessMap' | 'metalnessMap' | 'emissiveMap' | 'aoMap' | 'alphaMap';
export const TEXTURE_SLOTS: { slot: SlotName; label: string; srgb: boolean }[] = [
  { slot: 'map', label: 'Base colour', srgb: true }, { slot: 'normalMap', label: 'Normal', srgb: false },
  { slot: 'roughnessMap', label: 'Roughness', srgb: false }, { slot: 'metalnessMap', label: 'Metalness', srgb: false },
  { slot: 'emissiveMap', label: 'Emissive', srgb: true }, { slot: 'aoMap', label: 'Occlusion', srgb: false }, { slot: 'alphaMap', label: 'Alpha', srgb: false },
];
export type MatInfo = { name: string; mesh: string[]; color: string; roughness: number; metalness: number; emissive: string; emissiveIntensity: number; opacity: number; textures: Partial<Record<SlotName, string>> };

const draco = new DRACOLoader().setDecoderPath('/draco/');
type Loaded = { scene: THREE.Object3D; animations: THREE.AnimationClip[]; fbx: boolean };
const baseName = (u: string) => { try { return decodeURIComponent(u.split(/[?#]/)[0].split(/[\\/]/).pop() ?? '').toLowerCase(); } catch { return ''; } };

/** FBX comes with Phong/Lambert materials: convert to PBR so the shading window and lighting work the same as for glTF. */
function fbxToStandard(root: THREE.Object3D) {
  const conv = (m: any): THREE.Material => {
    if (m.isMeshStandardMaterial) return m;
    const s = new THREE.MeshStandardMaterial({
      name: m.name, color: m.color ? m.color.clone() : 0xffffff, map: m.map ?? null, normalMap: m.normalMap ?? null,
      emissive: m.emissive ? m.emissive.clone() : 0x000000, emissiveMap: m.emissiveMap ?? null, aoMap: m.aoMap ?? null, alphaMap: m.alphaMap ?? null,
      transparent: m.transparent, opacity: m.opacity, side: m.side, alphaTest: m.alphaTest, vertexColors: m.vertexColors, roughness: 0.75, metalness: 0,
    });
    if (s.map) s.map.colorSpace = THREE.SRGBColorSpace;
    if (s.emissiveMap) s.emissiveMap.colorSpace = THREE.SRGBColorSpace;
    return s;
  };
  root.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(conv) : conv(mesh.material); });
}

/** Loads .glb / .gltf (with external .bin + textures) / .fbx. `files` maps a file name to its hosted URL, so references resolve even when names were changed on upload. */
async function loadAny(url: string, files: Record<string, string> = {}, onProgress?: (loaded: number, total: number) => void, extOverride?: string): Promise<Loaded> {
  const manager = new THREE.LoadingManager();
  if (Object.keys(files).length) manager.setURLModifier((u) => (/^(data|blob):/.test(u) ? u : files[baseName(u)] ?? u));
  const ext = extOverride ?? (url.split(/[?#]/)[0].split('.').pop() ?? '').toLowerCase();
  const progress = onProgress ? (e: ProgressEvent) => onProgress(e.loaded, e.lengthComputable ? e.total : 0) : undefined;
  if (ext === 'fbx') {
    const group = await new FBXLoader(manager).loadAsync(url, progress);
    fbxToStandard(group);
    return { scene: group, animations: group.animations, fbx: true };
  }
  const gltf = await new GLTFLoader(manager).setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder).loadAsync(url, progress);
  return { scene: gltf.scene, animations: gltf.animations, fbx: false };
}
const texLoader = new THREE.TextureLoader();
const NAMES = (obj: THREE.Object3D) => obj.name || obj.type;

/** A dark photo studio: big soft boxes (warm key, violet rim strips) so metal, skin and cloth get believable reflections. */
function studioScene(): THREE.Scene {
  const sc = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(24, 16, 24), new THREE.MeshBasicMaterial({ color: 0x0b0912, side: THREE.BackSide }));
  sc.add(room);
  const box = (w: number, h: number, x: number, y: number, z: number, color: number, k: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 1.2, 0); sc.add(m);
  };
  box(7, 6, 5, 4.5, 6, 0xfff1e6, 7);        // key softbox (warm white)
  box(1.6, 9, -7, 2.5, -4, 0xb9a0ff, 9);    // violet rim strip, back left
  box(1.6, 9, 7.5, 2.5, -3, 0xd9ccff, 6);   // cool rim strip, back right
  box(9, 4, 0, 9, 1, 0xdfe0ff, 2.2);        // overhead top light
  box(10, 3, 0, -1.5, 5, 0x6a4a8a, 1.2);    // faint violet floor bounce
  box(2.2, 7, -6, 3, 3, 0xffffff, 5);       // tall cool strip front-left: long glossy highlights on legs / boots
  box(2.2, 7, 6.5, 3, 4, 0xffe9d6, 4);      // warm strip front-right
  box(14, 2.4, 0, 0.3, -9, 0xa896ff, 2.6);  // wide violet back wall glow
  return sc;
}
function blobTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!; const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(0,0,0,.9)'); r.addColorStop(0.45, 'rgba(0,0,0,.35)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** Dark glossy stage floor: a soft round fade (alpha) and fine silver rings (emissive), drawn as two plain greyscale/colour canvases. */
function floorTextures(): { fade: THREE.Texture; rings: THREE.Texture } {
  const m = 512;
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024); return { c, g }; };
  const f = mk(); const fade = f.g.createRadialGradient(m, m, 0, m, m, m);
  fade.addColorStop(0, '#fff'); fade.addColorStop(0.35, '#999'); fade.addColorStop(0.75, '#222'); fade.addColorStop(1, '#000'); f.g.fillStyle = fade; f.g.fillRect(0, 0, 1024, 1024);
  const r = mk();
  for (const [k, a, w] of [[0.2, 1, 3], [0.38, 0.7, 2], [0.58, 0.4, 2], [0.78, 0.2, 1.5]] as const) {
    r.g.strokeStyle = `rgba(200,185,255,${a})`; r.g.lineWidth = w; r.g.beginPath(); r.g.arc(m, m, k * m, 0, Math.PI * 2); r.g.stroke();
  }
  const t1 = new THREE.CanvasTexture(f.c), t2 = new THREE.CanvasTexture(r.c); t2.colorSpace = THREE.SRGBColorSpace;
  return { fade: t1, rings: t2 };
}

export class Character3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.02, 500);
  readonly root = new THREE.Group();          // wrapper: scale/centre applied here, never on the rig
  private readonly pivot = new THREE.Group(); // spins around the model's centre (the root is offset from the origin)
  model: THREE.Object3D | null = null;
  mixer: THREE.AnimationMixer | null = null;
  clips = new Map<string, THREE.AnimationClip>();
  materials = new Map<string, THREE.MeshStandardMaterial[]>();
  meshes: THREE.Mesh[] = [];
  private originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private modeMats = new Map<string, THREE.Material>();
  private key = new THREE.DirectionalLight(); private rim = new THREE.DirectionalLight(); private fill = new THREE.DirectionalLight(); private amb = new THREE.AmbientLight();
  private env: THREE.Texture | null = null; private envRoom: THREE.Texture | null = null;
  private glossFloor!: THREE.Mesh; private composer: EffectComposer | null = null; private bloomPass: UnrealBloomPass | null = null; private bloomOn = false; private bloomMax: boolean;
  private floorShadow!: THREE.Mesh; private contact!: THREE.Mesh;
  private head: THREE.Object3D | null = null; private neck: THREE.Object3D | null = null;
  private last = 0; private raf = 0; private running = false;
  private active: THREE.AnimationAction | null = null;
  look = { x: 0, y: 0, enabled: true, strength: 0.6 }; private lookS = { x: 0, y: 0 };
  yaw = 0; private yawS = 0; pitch = 0.05; dist = 1; private height = 1.8;
  mode: RenderMode = 'lit';
  onFinished?: (name: string) => void;
  currentAnim = '';
  private cleanup: (() => void)[] = [];
  private sized = { w: 0, h: 0 };

  constructor(readonly canvas: HTMLCanvasElement, opts: { orbit?: boolean; pixelRatio?: number } = {}) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, opts.pixelRatio ?? 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.pivot.add(this.root);
    this.scene.add(this.pivot, this.key, this.key.target, this.rim, this.rim.target, this.fill, this.fill.target, this.amb);
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.envRoom = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.env = pm.fromScene(studioScene(), 0.03).texture;
    this.scene.environment = this.env;
    pm.dispose();
    // soft shadows from the key light + a contact shadow under the feet
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.key.castShadow = true; this.key.shadow.mapSize.set(2048, 2048); this.key.shadow.bias = -0.0003; this.key.shadow.normalBias = 0.025; this.key.shadow.radius = 5;
    const sc = this.key.shadow.camera; sc.left = -2.2; sc.right = 2.2; sc.top = 2.6; sc.bottom = -1; sc.near = 0.5; sc.far = 14;
    this.floorShadow = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.4 }));
    this.floorShadow.rotation.x = -Math.PI / 2; this.floorShadow.position.y = -0.002; this.floorShadow.receiveShadow = true;
    this.contact = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.7 }));
    this.contact.rotation.x = -Math.PI / 2; this.contact.position.y = -0.003;
    this.scene.add(this.floorShadow, this.contact);
    const gtex = floorTextures();
    this.glossFloor = new THREE.Mesh(new THREE.CircleGeometry(1.15, 64), new THREE.MeshStandardMaterial({ color: 0x030206, roughness: 0.3, metalness: 0.2, emissive: 0xffffff, emissiveMap: gtex.rings, emissiveIntensity: 0.55, alphaMap: gtex.fade, transparent: true, depthWrite: false, envMapIntensity: 0.3 }));
    this.glossFloor.rotation.x = -Math.PI / 2; this.glossFloor.position.y = -0.006; this.glossFloor.renderOrder = -1;
    this.scene.add(this.glossFloor);
    this.bloomMax = (opts.pixelRatio ?? 2) >= 2 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.setLighting();
    if (opts.orbit) this.enableOrbit();
  }

  /* ── loading ── */
  private files: Record<string, string> = {};
  private blobs: string[] = [];
  async load(url: string, opts: { files?: Record<string, string>; parts?: Record<string, string[]>; onProgress?: (loaded: number, total: number) => void } = {}) {
    this.blobs.forEach((b) => URL.revokeObjectURL(b)); this.blobs = [];
    const files = { ...(opts.files ?? {}) };
    const ext = (url.split(/[?#]/)[0].split('.').pop() ?? '').toLowerCase();
    // files stored as several parts (large models on the free storage plan) are joined here, in the browser
    let loadUrl = url;
    const parted = Object.entries(opts.parts ?? {}).filter(([, u]) => Array.isArray(u) && u.length);
    if (parted.length) {
      let done = 0;
      const seen = new Map<string, number>();
      const report = () => opts.onProgress?.(done + [...seen.values()].reduce((a, b) => a + b, 0), 0);
      for (const [name, urls] of parted) {
        const key = urls.join('|');
        const blob = joinedCache.get(key) ?? await fetchJoined(urls, (n) => { seen.set(name, n); report(); });
        joinedCache.set(key, blob);
        done += blob.size; seen.delete(name);
        const b = URL.createObjectURL(blob); this.blobs.push(b);
        if (name === baseName(url)) loadUrl = b; else files[name] = b;
      }
    }
    for (const k of [...joinedCache.keys()]) if (!parted.some(([, u]) => u.join('|') === k)) joinedCache.delete(k);   // keep only this model's joined files in memory
    this.files = files;
    const gltf = await loadAny(loadUrl, this.files, opts.onProgress, ext);
    this.clear();
    const model = gltf.scene;
    model.updateMatrixWorld(true);
    this.model = model;
    this.root.add(model);
    this.preciseFit = gltf.fbx;   // FBX is often in centimetres with skinned parts: measure precisely
    model.traverse((o) => {
      const n = o.name.toLowerCase();
      if (!this.head && /(^|[_:.\s-])head$|^head|mixamorig.*head$/.test(n) && !/end|top|tip/.test(n)) this.head = o;
      if (!this.neck && /neck/.test(n) && !/end/.test(n)) this.neck = o;
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false;
      this.meshes.push(mesh);
      this.originals.set(mesh, mesh.material);
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      list.forEach((m, i) => {
        if (!(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
        const std = m as THREE.MeshStandardMaterial;
        std.name = std.name || `${NAMES(mesh)}_${i}`;
        const arr = this.materials.get(std.name) ?? [];
        if (!arr.includes(std)) arr.push(std);
        this.materials.set(std.name, arr);
      });
    });
    this.buildParts(model);
    this.hiddenKeys = new Set();
    this.fit();
    this.mixer = new THREE.AnimationMixer(model);
    this.mixer.addEventListener('finished', () => this.onFinished?.(this.currentAnim));
    for (const clip of gltf.animations) this.clips.set(clip.name || `clip_${this.clips.size + 1}`, clip);
    this.frame();
    return { materials: this.listMaterials(), clips: [...this.clips.keys()], hasHead: !!this.head };
  }
  /** Extra animation files (GLB containing only clips); bones are matched by name. */
  async loadAnimation(a: Anim) {
    if (!a.url) return;
    const gltf = await loadAny(a.url, this.files);
    const clip = gltf.animations[0];
    if (clip) { clip.name = a.name; this.clips.set(a.name, clip); }
  }
  clear() {
    this.parts = [];
    this.active?.stop(); this.mixer?.stopAllAction(); this.active = null; this.currentAnim = '';
    if (this.model) { this.root.remove(this.model); this.model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry?.dispose(); } }); }
    this.model = null; this.mixer = null; this.clips.clear(); this.materials.clear(); this.meshes = []; this.originals.clear(); this.head = null; this.neck = null;
    for (const m of this.modeMats.values()) m.dispose(); this.modeMats.clear();
  }
  /* ── parts: show / hide pieces of the model ── */
  parts: { key: string; label: string; mesh: THREE.Mesh }[] = [];
  private hiddenKeys = new Set<string>();
  private preciseFit = false;
  private buildParts(model: THREE.Object3D) {
    this.parts = [];
    const seen = new Map<string, number>();
    const walk = (o: THREE.Object3D, path: string[]) => {
      const p = o === model ? path : [...path, o.name || ((o as THREE.Mesh).isMesh ? 'mesh' : 'node')];
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        let key = p.join('/') || 'mesh';
        const n = seen.get(key) ?? 0; seen.set(key, n + 1); if (n) key += `#${n}`;
        const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.name;
        this.parts.push({ key, label: `${p.slice(-2).join(' / ')}${mat ? ` · ${mat}` : ''}`, mesh });
      }
      o.children.forEach((c) => walk(c, p));
    };
    walk(model, []);
  }
  /** Hide the listed parts (keys from `parts`). The model is re-fitted to what stays visible, so a hidden floor or helper no longer shrinks the character. */
  setHidden(keys: string[]) {
    const next = new Set(keys);
    if (next.size === this.hiddenKeys.size && [...next].every((k) => this.hiddenKeys.has(k))) return;
    this.hiddenKeys = next;
    for (const p of this.parts) p.mesh.visible = !next.has(p.key);
    this.fit();
  }
  /** Measure the visible meshes and centre / scale the wrapper (never the rig). Spinning happens on the pivot, around this centre. */
  fit() {
    if (!this.model) return;
    this.root.scale.setScalar(1); this.root.position.set(0, 0, 0); this.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const p of this.parts) {
      let shown = true; for (let o: THREE.Object3D | null = p.mesh; o && o !== this.root; o = o.parent) if (!o.visible) { shown = false; break; }
      if (shown) box.union(new THREE.Box3().setFromObject(p.mesh, this.preciseFit));
    }
    if (box.isEmpty()) box.setFromObject(this.model, this.preciseFit);
    const size = box.getSize(new THREE.Vector3());
    const scale = this.height / Math.max(size.y, 0.0001);
    this.root.scale.setScalar(scale);
    this.root.position.set(-((box.min.x + box.max.x) / 2) * scale, -box.min.y * scale, -((box.min.z + box.max.z) / 2) * scale);
  }
  private frame() {
    const half = THREE.MathUtils.degToRad(this.camera.fov / 2);
    this.dist = (this.height / 2 / Math.tan(half)) * 1.18;
  }

  /* ── materials ── */
  listMaterials(): MatInfo[] {
    return [...this.materials.entries()].map(([name, mats]) => {
      const m = mats[0];
      const textures: MatInfo['textures'] = {};
      for (const { slot } of TEXTURE_SLOTS) { const t = (m as any)[slot] as THREE.Texture | null; if (t) textures[slot] = (t.name || (t.image as any)?.currentSrc || 'embedded').toString().slice(-48); }
      return { name, mesh: this.meshes.filter((x) => (Array.isArray(x.material) ? x.material : [x.material]).some((q) => mats.includes(q as any))).map((x) => x.name || 'mesh'), color: '#' + m.color.getHexString(), roughness: m.roughness, metalness: m.metalness, emissive: '#' + m.emissive.getHexString(), emissiveIntensity: m.emissiveIntensity, opacity: m.opacity, textures };
    });
  }
  async applyMaterials(overrides: Record<string, MatOverride>, doubleSided = false) {
    // both sides / transparency: remember the model's own settings so "auto" can restore them
    for (const [name, mats] of this.materials) {
      const o = overrides[name];
      for (const m of mats) {
        const ud = m.userData as Record<string, any>;
        ud.orig ??= { side: m.side, transparent: m.transparent, alphaTest: m.alphaTest, depthWrite: m.depthWrite };
        const side = doubleSided || o?.side === 'double' ? THREE.DoubleSide : o?.side === 'front' ? THREE.FrontSide : ud.orig.side;
        const a = o?.alpha ?? 'auto';
        const want = a === 'opaque' ? { transparent: false, alphaTest: 0, depthWrite: true }
          : a === 'cutout' ? { transparent: false, alphaTest: 0.5, depthWrite: true }
          : a === 'blend' ? { transparent: true, alphaTest: 0, depthWrite: false }
          : { transparent: ud.orig.transparent, alphaTest: ud.orig.alphaTest, depthWrite: ud.orig.depthWrite };
        if (m.side !== side || m.transparent !== want.transparent || m.alphaTest !== want.alphaTest || m.depthWrite !== want.depthWrite) { m.side = side; Object.assign(m, want); m.needsUpdate = true; }
      }
    }
    for (const [name, o] of Object.entries(overrides)) {
      for (const m of this.materials.get(name) ?? []) {
        if (o.color) m.color.set(o.color);
        if (o.roughness !== undefined) m.roughness = o.roughness;
        if (o.metalness !== undefined) m.metalness = o.metalness;
        if (o.emissive) m.emissive.set(o.emissive);
        if (o.emissiveIntensity !== undefined) m.emissiveIntensity = o.emissiveIntensity;
        if (o.opacity !== undefined) { m.opacity = o.opacity; if (!o.alpha || o.alpha === 'auto') m.transparent = o.opacity < 1 || !!m.alphaMap || m.transparent; }
        for (const { slot, srgb } of TEXTURE_SLOTS) {
          const url = o.textures?.[slot];
          if (url === undefined) continue;
          if (url === '') { if ((m as any).userData[`tex_${slot}`] !== '') { (m as any)[slot] = null; (m as any).userData[`tex_${slot}`] = ''; m.needsUpdate = true; } continue; }
          if ((m as any).userData[`tex_${slot}`] === url) continue;
          (m as any).userData[`tex_${slot}`] = url;
          const tex = await texLoader.loadAsync(url).catch(() => null);
          if (!tex) continue;
          tex.flipY = false; tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8; tex.name = url.split('/').pop() ?? slot;
          (m as any)[slot] = tex;
          if (slot === 'emissiveMap' && m.emissiveIntensity === 0) m.emissiveIntensity = 1;
          m.needsUpdate = true;
        }
      }
    }
    this.setRender(this.mode);
  }
  setRender(mode: RenderMode) {
    this.mode = mode; this.glossFloor.visible = this.floorAmt > 0.01 && mode === 'lit';
    for (const mesh of this.meshes) {
      const orig = this.originals.get(mesh)!;
      const wrap = (m: THREE.Material) => this.modeMaterial(mode, m);
      mesh.material = mode === 'lit' ? orig : Array.isArray(orig) ? orig.map(wrap) : wrap(orig);
      if (mode === 'wireframe') { /* wireframe uses a dedicated material */ }
    }
  }
  private modeMaterial(mode: RenderMode, src: THREE.Material): THREE.Material {
    const key = `${mode}:${src.uuid}`;
    const cached = this.modeMats.get(key);
    if (cached) return cached;
    const s = src as THREE.MeshStandardMaterial;
    let m: THREE.Material;
    if (mode === 'clay') m = new THREE.MeshStandardMaterial({ color: '#b9b6bf', roughness: 0.85, metalness: 0 });
    else if (mode === 'albedo') m = new THREE.MeshBasicMaterial({ color: s.color ?? '#fff', map: s.map ?? null, transparent: s.transparent, opacity: s.opacity, side: s.side });
    else if (mode === 'normal') m = new THREE.MeshNormalMaterial();
    else if (mode === 'wireframe') m = new THREE.MeshBasicMaterial({ color: '#b9a5ff', wireframe: true });
    else m = new THREE.MeshStandardMaterial({ color: '#cfcad6', roughness: 0.6, flatShading: true });
    this.modeMats.set(key, m);
    return m;
  }

  /* ── lighting ── */
  private bloomStrength = 0.35; private floorAmt = 0.7;
  setLighting(l?: Lighting) {
    const v = l ?? defaultLighting();
    this.renderer.toneMapping = v.toneMapping === 'aces' ? THREE.ACESFilmicToneMapping : v.toneMapping === 'neutral' ? THREE.NeutralToneMapping : THREE.NoToneMapping;
    this.renderer.toneMappingExposure = v.exposure;
    this.amb.intensity = v.ambient;
    const a = THREE.MathUtils.degToRad(v.keyAngle);
    this.key.color.set(v.keyColor); this.key.intensity = v.keyIntensity; this.key.position.set(Math.sin(a) * 4, 3.4, Math.cos(a) * 4);
    this.rim.color.set(v.rimColor); this.rim.intensity = v.rimIntensity; this.rim.position.set(-3, 2.6, -4);
    this.fill.color.set('#9fb2ff'); this.fill.intensity = v.fillIntensity; this.fill.position.set(-4, 1.2, 3);
    this.scene.environmentIntensity = v.envIntensity;
    this.scene.environment = v.envStyle === 'room' ? this.envRoom : this.env;
    const sh = Math.min(1, Math.max(0, v.shadow ?? 0.6));
    (this.floorShadow.material as THREE.ShadowMaterial).opacity = 0.65 * sh; (this.contact.material as THREE.MeshBasicMaterial).opacity = 0.9 * sh;
    this.key.castShadow = sh > 0.01; this.floorShadow.visible = this.contact.visible = sh > 0.01;
    const fl = Math.min(1, Math.max(0, v.floor ?? 0.7));
    this.floorAmt = fl; this.glossFloor.visible = fl > 0.01 && this.mode === 'lit';
    const fm = this.glossFloor.material as THREE.MeshStandardMaterial; fm.emissiveIntensity = 0.8 * fl; fm.opacity = Math.min(1, fl * 1.4);
    this.bloomStrength = Math.max(0, v.bloom ?? 0.35);
    if (this.bloomPass) this.bloomPass.strength = this.bloomStrength;
  }

  /* ── animation ── */
  play(name: string, loop: 'repeat' | 'once' | 'pingpong' = 'repeat', fade = 0.35) {
    const clip = this.clips.get(name);
    if (!clip || !this.mixer) return false;
    const next = this.mixer.clipAction(clip);
    next.setLoop(loop === 'repeat' ? THREE.LoopRepeat : loop === 'once' ? THREE.LoopOnce : THREE.LoopPingPong, loop === 'once' ? 1 : Infinity);
    next.clampWhenFinished = loop === 'once';
    next.reset().fadeIn(fade).play();
    if (this.active && this.active !== next) this.active.fadeOut(fade);
    this.active = next; this.currentAnim = name;
    return true;
  }
  stop() { this.active?.fadeOut(0.25); this.active = null; this.currentAnim = ''; }

  /* ── camera / loop ── */
  private enableOrbit() {
    let drag: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; this.canvas.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => { if (!drag) return; this.yaw += (e.clientX - drag.x) * 0.008; this.pitch = Math.max(-0.5, Math.min(0.6, this.pitch + (e.clientY - drag.y) * 0.004)); drag = { x: e.clientX, y: e.clientY }; };
    const up = () => { drag = null; };
    const wheel = (e: WheelEvent) => { e.preventDefault(); this.zoom = Math.max(0.45, Math.min(2.2, this.zoom * (1 + e.deltaY * 0.001))); };
    this.canvas.addEventListener('pointerdown', down); this.canvas.addEventListener('pointermove', move); this.canvas.addEventListener('pointerup', up); this.canvas.addEventListener('wheel', wheel, { passive: false });
    this.cleanup.push(() => { this.canvas.removeEventListener('pointerdown', down); this.canvas.removeEventListener('pointermove', move); this.canvas.removeEventListener('pointerup', up); this.canvas.removeEventListener('wheel', wheel); });
    this.canvas.style.touchAction = 'none'; this.canvas.style.cursor = 'grab';
  }
  zoom = 1;
  private frameT = { zoom: 1, focus: 0.5 }; private frameS = { zoom: 1, focus: 0.5 };
  /** Per-page camera framing: zoom 1 = whole model, focus = % of the model's height the camera looks at. Eases between pages. */
  setFrame(zoom: number, focusPct: number, instant = false) {
    this.frameT = { zoom: Math.min(4, Math.max(0.3, zoom || 1)), focus: Math.min(1, Math.max(0, (focusPct ?? 50) / 100)) };
    if (instant) this.frameS = { ...this.frameT };
  }
  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h || (w === this.sized.w && h === this.sized.h)) return;
    this.sized = { w, h };
    this.renderer.setSize(w, h, false); this.composer?.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  render = () => {
    this.resize();
    const now = performance.now(); const dt = Math.min((now - (this.last || now)) / 1000, 0.05); this.last = now;
    this.mixer?.update(dt);
    // gentle head follow, added on top of the clip so animation is never overwritten permanently
    const k = 1 - Math.pow(0.001, dt);
    this.lookS.x += (this.look.x - this.lookS.x) * k; this.lookS.y += (this.look.y - this.lookS.y) * k;
    if (this.look.enabled && this.head) {
      const s = this.look.strength;
      this.head.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(this.lookS.y * 0.32 * s, this.lookS.x * 0.55 * s, 0)));
    }
    this.yawS += (this.yaw - this.yawS) * k;
    this.pivot.rotation.y = this.yawS;
    this.frameS.zoom += (this.frameT.zoom - this.frameS.zoom) * k; this.frameS.focus += (this.frameT.focus - this.frameS.focus) * k;
    const d = (this.dist * this.zoom) / Math.max(0.2, this.frameS.zoom);
    const fy = this.height * this.frameS.focus;
    this.camera.position.set(0, fy + Math.sin(this.pitch) * d * 0.6, d * Math.cos(this.pitch));
    this.camera.lookAt(0, fy, 0);
    if (this.bloomMax && this.bloomStrength > 0.01 && this.mode === 'lit') {
      if (!this.composer) this.buildComposer();
      this.composer!.render(dt);
    } else this.renderer.render(this.scene, this.camera);
  };
  private buildComposer() {
    const size = this.renderer.getSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(size.x, size.y);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), this.bloomStrength, 0.7, 0.82);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }
  start() { if (this.running) return; this.running = true; this.last = 0; const tick = () => { if (!this.running) return; this.raf = requestAnimationFrame(tick); this.render(); }; tick(); }
  pause() { this.running = false; cancelAnimationFrame(this.raf); }
  dispose() { this.pause(); this.cleanup.forEach((f) => f()); this.clear(); this.env?.dispose(); this.envRoom?.dispose(); this.composer?.dispose(); this.renderer.dispose(); }
}

/** Pick the animation for a trigger according to the owner's table. Returns true when something started. */
export function runBinding(char: Character3D, bindings: Binding[], trigger: string, fallbackLoop: Binding['loop'] = 'repeat') {
  const b = bindings.find((x) => x.trigger === trigger && x.animation);
  if (!b) return false;
  return char.play(b.animation, b.loop ?? fallbackLoop);
}
