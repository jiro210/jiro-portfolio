/**
 * Sketchfab-style GLB viewer (Three.js): orbit / zoom / pan, shading modes, wireframe overlay,
 * texture-channel inspection, UV checker, geometry statistics and UV-layout data.
 * Loaded on demand (dynamic import) so it never weighs on the other pages.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { ViewerPost, type Look } from './viewer-post';
import { rampLut, type Ramp } from './color-ramp';
import { studioEnvironment } from './studio-env';
import { applySubsurface } from './sss';
import type { PathTracer } from './path-trace';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/** One animation file (or one clip inside it) added on top of a model, as stored with the published entry. */
export type AnimRef = { id: string; name: string; url: string; index: number };
/** A clip that can be played: either from the model file itself or from a separate file. */
export type AnimInfo = { id: string; name: string; duration: number; extra: boolean };
/** A clip read from an animation file, fitted to the loaded model. `matched` of `total` animated bones exist in the model. */
export type FittedClip = { clip: THREE.AnimationClip; matched: number; total: number };
export type ViewMode = 'shaded' | 'texture' | 'clay' | 'wire' | 'uv' | 'normals';
export type Channel = 'map' | 'normalMap' | 'roughnessMap' | 'metalnessMap' | 'aoMap' | 'emissiveMap' | 'alphaMap' | 'clearcoatMap' | 'transmissionMap' | 'specularIntensityMap' | 'sssMap';
export const CHANNELS: Channel[] = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'clearcoatMap', 'transmissionMap', 'specularIntensityMap', 'emissiveMap', 'sssMap', 'alphaMap'];

/** Texture slots modelled on Blender's Principled BSDF. */
export type Slot = 'diffuse' | 'diffuseAlpha' | 'specular' | 'roughness' | 'metallic' | 'ao' | 'normal' | 'clearcoat' | 'transmission' | 'emission' | 'subsurface';
export const SLOTS: Slot[] = ['diffuse', 'diffuseAlpha', 'specular', 'roughness', 'metallic', 'ao', 'normal', 'clearcoat', 'transmission', 'emission', 'subsurface'];
export type ChannelTarget = Slot | 'none';
/** One packed texture (e.g. ORM) whose R, G and B channels are routed to slots. */
export type Packed = { url: string; r: ChannelTarget; g: ChannelTarget; b: ChannelTarget };
export type MatMaps = Partial<Record<Slot, string>> & { packed?: Packed; ramp?: Ramp };
export type Src = string | File;
const SLOT_PROP: Record<Slot, [Channel, string | null]> = { diffuse: ['map', null], diffuseAlpha: ['map', null], specular: ['specularIntensityMap', null], roughness: ['roughnessMap', 'roughness'], metallic: ['metalnessMap', 'metalness'], ao: ['aoMap', null], normal: ['normalMap', null], clearcoat: ['clearcoatMap', 'clearcoat'], transmission: ['transmissionMap', 'transmission'], emission: ['emissiveMap', null], subsurface: ['sssMap', null] };

export type TextureInfo = { id: string; slots: Channel[]; width: number; height: number; vramBytes: number; source: CanvasImageSource | null; materials: string[] };
export type ModelStats = {
  tris: number; verts: number; meshes: number; materials: number; bones: number; animations: number;
  textures: TextureInfo[]; vramBytes: number; size: [number, number, number]; fileBytes: number; skinned: boolean;
};
export type UVMesh = { name: string; uv: ArrayLike<number>; index: ArrayLike<number> | null; material: string; part?: number };
/** One mesh of the loaded model, as listed in the editor's Parts panel. */
export type PartInfo = { index: number; name: string; materials: string[]; tris: number; visible: boolean; file: number };

const WIRE = new THREE.Color('#7fe7ff');
/** A grey specular map becomes a texture whose alpha channel holds the value (what MeshPhysicalMaterial.specularIntensityMap reads). */
function greyToAlpha(tex: THREE.Texture): THREE.Texture {
  const img = tex.image as CanvasImageSource & { width: number; height: number };
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) { d.data[i + 3] = d.data[i]; d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; }
  g.putImageData(d, 0, 0);
  return new THREE.CanvasTexture(c);
}
/** The cut-out mask of a texture pushed through a Color Ramp. */
function rampAlpha(tex: THREE.Texture, ramp: Ramp): THREE.Texture {
  const img = tex.image as CanvasImageSource & { width: number; height: number };
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), lut = rampLut(ramp);
  for (let i = 3; i < d.data.length; i += 4) d.data[i] = lut[d.data[i]];
  g.putImageData(d, 0, 0);
  return new THREE.CanvasTexture(c);
}
let sharedDraco: DRACOLoader | null = null;

function checkerTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d')!; const n = 16, s = c.width / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = (x + y) % 2 ? '#2b2b33' : '#d9d6de'; g.fillRect(x * s, y * s, s, s); }
  g.fillStyle = '#ff5d73'; g.font = 'bold 34px monospace';
  for (let y = 0; y < n; y += 4) for (let x = 0; x < n; x += 4) g.fillText(`${x / 4},${y / 4}`, x * s + 8, y * s + 40);
  c.dataset.tiles = String(n);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}


/** Loads an image through fetch (so CORS, EXIF and huge files behave), shrinks it to the GPU-friendly limit and returns a canvas texture. */
async function loadTexture(url: string, limit: number): Promise<THREE.CanvasTexture> {
  let source: CanvasImageSource, w: number, h: number, close: (() => void) | null = null;
  try {
    const res = await fetch(url, { mode: 'cors' }); if (!res.ok) throw new Error(String(res.status));
    const bmp = await createImageBitmap(await res.blob()); source = bmp; w = bmp.width; h = bmp.height; close = () => bmp.close();
  } catch {
    const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error('image failed')); i.src = url; });
    source = img; w = img.naturalWidth; h = img.naturalHeight;
  }
  const k = Math.min(1, limit / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  c.getContext('2d')!.drawImage(source, 0, 0, c.width, c.height); close?.();
  return new THREE.CanvasTexture(c);
}

export class ModelViewer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.01, 1000);
  readonly controls: OrbitControls;
  stats: ModelStats | null = null;
  mode: ViewMode = 'shaded';
  channel: Channel = 'map';
  wireOverlay = false;

  private root: THREE.Object3D | null = null;
  private meshes: THREE.Mesh[] = [];
  private overlays: THREE.Mesh[] = [];
  private grid: THREE.GridHelper | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  /** Local transform of every bone exactly as it came out of the file (before any animation or posing). */
  private rest = new Map<THREE.Bone, { p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 }>();
  private clips: { id: string; name: string; clip: THREE.AnimationClip; url?: string; index: number }[] = [];
  private current = '';
  private action: THREE.AnimationAction | null = null;
  private clock = new THREE.Clock();
  private dirty = true;
  private raf = 0;
  private disposed = false;
  private home = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
  private extent = 1;
  private ro: ResizeObserver;
  private checker: THREE.Texture | null = null;
  private clay = new THREE.MeshStandardMaterial({ color: '#b9b4bd', roughness: 0.82, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  private normals = new THREE.MeshNormalMaterial({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  private wireDark = new THREE.MeshBasicMaterial({ color: '#0b0b10', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  private wireMat = new THREE.MeshBasicMaterial({ color: WIRE, wireframe: true, transparent: true, opacity: 0.55, depthTest: true });
  private derived = new Map<THREE.Material, THREE.Material>();
  autoRotate = false;
  /** Called right before every frame is drawn (used by the skeleton overlay). */
  readonly beforeRender: Array<() => void> = [];
  readonly key = new THREE.DirectionalLight('#ffffff', 1.0);
  readonly rim = new THREE.DirectionalLight('#9fc8ff', 0.6);
  readonly bounce = new THREE.HemisphereLight('#9db4ff', '#ff9d62', 0);
  private post: ViewerPost | null = null;
  private bgColor: string | null = null;
  private floor: THREE.Mesh | null = null;
  private room!: THREE.Texture;
  private studio: THREE.Texture | null = null;
  private rtWanted = false;
  private rtSamples = 300;
  private rtBounces = 5;
  private rtStale = true;
  private rtBuilding = false;
  private tracer: PathTracer | null = null;
  private rtFloor: THREE.Mesh | null = null;
  /** Set while the skeleton is being posed: ray tracing needs a still model. */
  rtPaused = false;
  /** Progress of the ray traced image (null = not ray tracing), or an error message. */
  onRayTrace: ((samples: number | null, total: number, error?: string) => void) | null = null;

  private shadowsOk = true;
  private maxTexture = 4096;
  /** `opts` comes from the page's HD / Full quality: HD = fewer pixels, no antialias, no shadows (the editor passes nothing and gets the full viewer). */
  constructor(private host: HTMLElement, opts: { dpr?: number; antialias?: boolean; shadows?: boolean; lite?: boolean; maxTexture?: number } = {}) {
    const lite = opts.lite ?? opts.dpr !== undefined;
    this.maxTexture = opts.maxTexture ?? 4096;
    this.shadowsOk = opts.shadows ?? true;
    this.renderer = new THREE.WebGLRenderer({ antialias: opts.antialias ?? true, alpha: true, preserveDrawingBuffer: !lite, powerPreference: lite ? 'default' : 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, opts.dpr ?? 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.renderer.domElement.className = 'vm-canvas';
    host.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.room = this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.5;
    this.key.position.set(3, 5, 4); this.scene.add(this.key);
    this.rim.position.set(-4, 2, -3); this.scene.add(this.rim);
    this.scene.add(this.bounce);
    this.renderer.shadowMap.enabled = this.shadowsOk; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.08; this.controls.zoomToCursor = true;
    this.controls.addEventListener('change', () => { this.dirty = true; });
    this.controls.addEventListener('start', () => { this.controls.autoRotate = false; });

    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host); this.resize();
    const loop = () => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      const dt = this.clock.getDelta();
      if (this.mixer && this.action?.isRunning()) { this.mixer.update(dt); this.dirty = true; }
      if (this.autoRotate && !this.controlsActive()) { this.controls.autoRotate = true; }
      this.controls.autoRotateSpeed = 1.6;
      const moved = this.controls.update() || this.controls.autoRotate;
      if (moved) this.dirty = true;
      if (this.rayTrace(moved)) return;
      if (this.dirty) { this.dirty = false; this.draw(); }
    };
    loop();
  }

  private controlsActive() { return false; }

  private draw() {
    for (const hook of this.beforeRender) hook();
    if (this.post?.active) this.post.render(); else this.renderer.render(this.scene, this.camera);
  }
  invalidate() { this.dirty = true; }

  /** True when this frame was handled by the ray tracer. */
  private rayTrace(moved: boolean): boolean {
    const still = this.rtWanted && !this.rtPaused && this.mode === 'shaded' && !this.wireOverlay && !this.action?.isRunning() && !!this.root;
    if (!still) {
      if (this.rtFloor?.parent) { this.leaveRtScene(); this.dirty = true; }
      return false;
    }
    if (!this.rtFloor?.parent) { this.enterRtScene(); this.rtStale = true; }
    if (this.rtStale) { void this.buildTracer(); return false; }
    const tracer = this.tracer; if (!tracer) return false;
    if (moved) tracer.updateCamera();
    if (tracer.samples < this.rtSamples) { tracer.renderSample(); this.onRayTrace?.(Math.floor(tracer.samples), this.rtSamples); }
    this.dirty = false;
    return true;
  }

  private async buildTracer() {
    if (this.rtBuilding) return;
    this.rtBuilding = true;
    try {
      const { createPathTracer } = await import('./path-trace');
      this.onRayTrace?.(0, this.rtSamples);
      await new Promise((r) => setTimeout(r, 60));   // let the "preparing" line show before the BVH is built
      if (this.disposed || !this.rtWanted || !this.rtFloor?.parent) return;
      this.tracer?.dispose();
      this.tracer = createPathTracer(this.renderer, this.scene, this.camera, this.rtBounces);
      this.rtStale = false;
    } catch (e) {
      console.warn('[ray trace]', e);
      this.rtWanted = false;
      this.onRayTrace?.(null, 300, (e as Error).message);
    } finally { this.rtBuilding = false; }
  }

  /** The ray tracer sees every mesh, so the raster-only helpers leave the scene and a real matte floor comes in. */
  private enterRtScene() {
    const box = this.bounds(), c = box.getCenter(new THREE.Vector3());
    this.rtFloor ??= new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshStandardMaterial({ color: '#2a2830', roughness: 0.75, metalness: 0 }));
    this.rtFloor.rotation.x = -Math.PI / 2;
    this.rtFloor.scale.setScalar(this.extent * 2.2);
    this.rtFloor.position.set(c.x, box.min.y - this.extent * 0.001, c.z);
    this.scene.add(this.rtFloor);
    if (this.grid) this.scene.remove(this.grid);
    if (this.floor) this.scene.remove(this.floor);
  }
  private leaveRtScene() {
    this.rtFloor?.removeFromParent();
    if (this.grid) this.scene.add(this.grid);
    if (this.floor) this.scene.add(this.floor);
    this.onRayTrace?.(null, 300);
  }

  /** HD: scales every texture down to at most `max` px on its longest side (less GPU memory, faster sampling). */
  limitTextures(max: number) {
    if (!max) return;
    const seen = new Set<THREE.Texture>();
    for (const m of this.meshes) for (const mat of ([] as THREE.Material[]).concat(m.material)) {
      for (const val of Object.values(mat)) {
        const tex = val as THREE.Texture;
        if (!tex || !(tex as THREE.Texture).isTexture || seen.has(tex)) continue; seen.add(tex);
        const img = tex.image as (CanvasImageSource & { width: number; height: number }) | undefined;
        if (!img || !img.width || Math.max(img.width, img.height) <= max) continue;
        const k = max / Math.max(img.width, img.height), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
        tex.image = c; tex.needsUpdate = true;
      }
    }
    this.dirty = true;
  }

  /** All bones of the loaded model (empty when it is not rigged). */
  bones(): THREE.Bone[] {
    const set = new Set<THREE.Bone>();
    for (const m of this.meshes) if ((m as THREE.SkinnedMesh).isSkinnedMesh) (m as THREE.SkinnedMesh).skeleton?.bones.forEach((b) => set.add(b));
    return [...set];
  }
  restPose() { return this.rest; }
  /** Puts every bone back to the transform stored in the file and refreshes the skin. */
  applyRestPose() {
    for (const [b, r] of this.rest) { b.position.copy(r.p); b.quaternion.copy(r.q); b.scale.copy(r.s); }
    this.root?.updateMatrixWorld(true); this.dirty = true;
  }
  skinned(): THREE.SkinnedMesh[] { return this.meshes.filter((m): m is THREE.SkinnedMesh => !!(m as THREE.SkinnedMesh).isSkinnedMesh); }
  bounds() { return new THREE.Box3().setFromObject(this.root ?? this.scene); }
  pauseAnimation() { if (this.action) this.action.paused = true; this.dirty = true; }

  /**
   * UE5-style look: tone mapping, bloom, vignette, ambient occlusion and a "Lumen-style" bounce.
   * This is an approximation built from screen-space tricks, not real Lumen ray-traced GI.
   */
  setLook(look: Look) {
    this.post ??= new ViewerPost(this.renderer, this.scene, this.camera, this.host);
    const mobile = matchMedia('(max-width: 900px)').matches;
    this.post.apply({ ...look, ao: look.ao && !mobile }, this.extent);
    if (!this.post.active) { this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 0.9; }
    // Lumen-style: soft sky/ground bounce light, stronger image-based light and soft shadows from the key light
    const studio = look.on || !!look.rt;
    this.scene.environment = studio ? (this.studio ??= studioEnvironment()) : this.room;
    this.bounce.intensity = look.lumen ? 0.2 : 0;
    this.scene.environmentIntensity = look.lumen ? 0.9 : studio ? 0.75 : 0.5;
    this.rtWanted = !!look.rt; this.rtStale = true;
    this.rtSamples = look.samples ?? 300; this.rtBounces = look.bounces ?? 5;
    if (!look.rt && this.rtFloor?.parent) this.leaveRtScene();
    this.key.castShadow = look.lumen && this.shadowsOk;
    if (look.lumen && this.shadowsOk) this.fitShadow(mobile ? 1024 : 2048); else this.floor && (this.floor.visible = false);
    this.applyBackground();
  }

  /** Viewport background colour; null goes back to the page's own dark gradient. */
  setBackground(color: string | null) { this.bgColor = color; this.applyBackground(); }
  private applyBackground() {
    // Glass needs a solid colour behind it: over a see-through canvas three.js refracts near-white and the model looks milky.
    const glass = this.meshes.some((m) => ([] as any[]).concat(m.userData.orig ?? m.material).some((x) => x.transmission > 0));
    this.scene.background = this.bgColor ? new THREE.Color(this.bgColor) : glass || this.post?.active || this.rtWanted ? new THREE.Color('#0d0c12') : null;
    this.rtStale = true;
    this.host.style.background = this.bgColor ?? '';
    this.dirty = true;
  }

  private fitShadow(size: number) {
    const box = this.bounds(); const s = box.getSize(new THREE.Vector3()); const c = box.getCenter(new THREE.Vector3());
    const r = Math.max(s.x, s.y, s.z) * 1.1 || 1;
    const cam = this.key.shadow.camera; cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r; cam.near = 0.01; cam.far = r * 8; cam.updateProjectionMatrix();
    this.key.shadow.mapSize.set(size, size); this.key.shadow.bias = -0.0004; this.key.shadow.normalBias = r * 0.002; this.key.shadow.radius = 5;
    this.key.target.position.copy(c); this.scene.add(this.key.target);
    this.key.position.copy(c).add(new THREE.Vector3(r * 0.9, r * 1.5, r * 1.1));
    for (const m of this.meshes) { m.castShadow = true; m.receiveShadow = true; }
    if (!this.floor) {
      this.floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.45 }));
      this.floor.rotation.x = -Math.PI / 2; this.floor.receiveShadow = true; this.scene.add(this.floor);
    }
    this.floor.scale.setScalar(r * 6); this.floor.position.set(c.x, box.min.y + r * 0.0005, c.z); this.floor.visible = true;
  }

  resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false); this.renderer.domElement.style.width = '100%'; this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.post?.resize(w, h); this.dirty = true;
  }

  /** Load one or more GLB/FBX files (URL or File) into a single model. Several files = a model split into parts. */
  async load(source: Src | Src[], onProgress?: (fraction: number) => void): Promise<ModelStats> {
    const list = Array.isArray(source) ? source : [source];
    sharedDraco ??= new DRACOLoader().setDecoderPath('/draco/');
    const group = new THREE.Group(); const clips: THREE.AnimationClip[] = []; let fileBytes = 0;
    for (let i = 0; i < list.length; i++) {
      const src = list[i]; const name = typeof src === 'string' ? src.split('?')[0] : src.name; const fbx = /\.fbx$/i.test(name);
      const part = (f: number) => onProgress?.((i + f) / list.length);
      const r = fbx ? await this.loadFbx(src, part) : await this.loadGltf(src, part);
      r.scene.traverse((o: any) => { if (o.isMesh) { o.userData.fbx = fbx; o.userData.file = i; } });
      group.add(r.scene); clips.push(...r.animations); fileBytes += r.bytes;
    }
    onProgress?.(1);
    this.clear();
    this.root = group;
    this.scene.add(this.root);
    this.collect();
    this.rest.clear();
    for (const b of this.bones()) this.rest.set(b, { p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone() });
    this.clips = clips.map((clip, index) => ({ id: `model-${index}`, name: clip.name || `Animation ${index + 1}`, clip, index }));
    if (this.clips.length) this.select(this.clips[0].id);
    this.stats = this.measure(fileBytes);
    this.frame();
    this.setMode('shaded');
    return this.stats;
  }

  private async loadGltf(src: Src, progress: (f: number) => void): Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[]; bytes: number }> {
    const loader = new GLTFLoader(); loader.setDRACOLoader(sharedDraco!); loader.setMeshoptDecoder(MeshoptDecoder);
    let bytes = 0;
    const gltf: any = await new Promise((resolve, reject) => {
      if (typeof src === 'string') loader.load(src, resolve, (e) => { if (e.lengthComputable) { bytes = e.total; progress(e.loaded / e.total); } }, () => reject(new Error('Could not load the model file.')));
      else { bytes = src.size; src.arrayBuffer().then((buf) => loader.parse(buf, '', resolve, (e) => reject(new Error(e?.message || 'Invalid GLB file')))).catch(reject); }
    });
    return { scene: gltf.scene, animations: gltf.animations ?? [], bytes };
  }

  private async loadFbx(src: Src, progress: (f: number) => void): Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[]; bytes: number }> {
    const loader = new FBXLoader(); let bytes = 0;
    const obj: THREE.Group = await new Promise((resolve, reject) => {
      if (typeof src === 'string') loader.load(src, resolve, (e) => { if (e.lengthComputable) { bytes = e.total; progress(e.loaded / e.total); } }, () => reject(new Error('Could not load the FBX file.')));
      else { bytes = src.size; src.arrayBuffer().then((buf) => { try { resolve(loader.parse(buf, '')); } catch (e) { reject(new Error((e as Error).message || 'Invalid FBX file')); } }).catch(reject); }
    });
    // FBX gives Phong/Lambert materials: convert to PBR so the same texture slots work
    obj.traverse((o: any) => {
      if (!o.isMesh) return;
      const conv = (m: any) => (m?.isMeshStandardMaterial ? m : new THREE.MeshStandardMaterial({ name: m?.name, color: m?.color ?? '#bbbbbb', map: m?.map ?? null, normalMap: m?.normalMap ?? null, side: m?.side, transparent: !!m?.transparent, opacity: m?.opacity ?? 1, roughness: 0.8, metalness: 0 }));
      o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
    });
    return { scene: obj, animations: (obj as any).animations ?? [], bytes };
  }

  /** Material names of the loaded model (stable, so textures can be assigned to them later). */
  materialNames(): string[] {
    const names = new Set<string>();
    for (const m of this.meshes) for (const mat of (Array.isArray(m.userData.orig) ? m.userData.orig : [m.userData.orig]) as THREE.Material[]) names.add(mat.name);
    return [...names];
  }

  /** Assign textures per material (keys = material names). A packed texture (ORM) is split into its channels. */
  /** Slots (material · slot) that could not be loaded in the last applyMaps call. */
  failedMaps: string[] = [];

  async applyMaps(maps: Record<string, MatMaps>): Promise<ModelStats> {
    this.failedMaps = [];
    const limit = Math.min(this.renderer.capabilities.maxTextureSize, matchMedia('(max-width: 900px)').matches ? 2048 : this.maxTexture);
    // kept between calls, so the editor's live preview only downloads the picture that actually changed
    const fetchTex = (url: string) => { let p = this.texCache.get(url); if (!p) { p = loadTexture(url, limit); this.texCache.set(url, p); p.catch(() => this.texCache.delete(url)); } return p; };
    const built = new Map<string, THREE.Material>();
    /** a local preview file and its uploaded link are the same picture, so both give the same key */
    const keyOf = (spec: MatMaps) => JSON.stringify(spec, (_k, v) => (typeof v === 'string' ? this.aliases.get(v) ?? v : v));
    const before = new Set<THREE.Material>(this.meshes.flatMap((m) => ([] as THREE.Material[]).concat(m.userData.orig)));
    for (const mesh of this.meshes) {
      // always start from the material that came in the file: removing a slot must really remove it
      const orig = mesh.userData.base as THREE.Material | THREE.Material[]; const list = Array.isArray(orig) ? orig : [orig];
      const out: THREE.Material[] = [];
      for (const mat of list) {
        const spec = maps[mat.name];
        if (!spec || !Object.keys(spec).length) { this.matCache.delete(mat.name); out.push(mat); continue; }
        let nm = built.get(mat.name);
        if (!nm) {
          // a material whose textures did not change is kept: splitting ORM / specular again is slow and freezes the page
          const key = keyOf(spec), hit = this.matCache.get(mat.name);
          if (hit?.key === key) nm = hit.material;
          else {
            const failed = this.failedMaps.length;
            nm = await this.buildMaterial(mat as THREE.MeshStandardMaterial, spec, fetchTex, !!mesh.userData.fbx);
            if (this.failedMaps.length === failed) this.matCache.set(mat.name, { key, material: nm }); else this.matCache.delete(mat.name);
          }
          built.set(mat.name, nm);
        }
        out.push(nm);
      }
      mesh.userData.orig = Array.isArray(orig) ? out : out[0];
    }
    for (const m of this.derived.values()) m.dispose();
    for (const per of this.texDerived.values()) for (const m of per.values()) m.dispose();
    this.derived.clear(); this.texDerived.clear();
    this.stats = this.measure(this.stats?.fileBytes ?? 0);
    this.apply();
    this.release(before);
    return this.stats;
  }

  private texCache = new Map<string, Promise<THREE.CanvasTexture>>();
  /** The picture already loaded for `from` (a local file) also serves `url` (the same file once uploaded). */
  aliasTexture(url: string, from: string) { const p = this.texCache.get(from); if (p) { this.texCache.set(url, p); this.aliases.set(url, from); } }
  private aliases = new Map<string, string>();
  private matCache = new Map<string, { key: string; material: THREE.Material }>();

  /** Frees materials built by an earlier applyMaps (and their textures) that no mesh uses any more. */
  private release(before: Set<THREE.Material>) {
    const texturesOf = (m: THREE.Material) => Object.values(m).filter((v): v is THREE.Texture => !!v && !!(v as THREE.Texture).isTexture);
    const keep = new Set<THREE.Material>(this.meshes.flatMap((m) => [...([] as THREE.Material[]).concat(m.userData.orig), ...([] as THREE.Material[]).concat(m.userData.base)]));
    const used = new Set([...keep].flatMap(texturesOf));
    for (const mat of before) {
      if (keep.has(mat)) continue;
      for (const t of texturesOf(mat)) if (!used.has(t)) t.dispose();
      mat.dispose();
    }
  }

  /* ───── weight paint: how strongly one bone pulls each vertex (Blender colours: blue 0 → green 0.5 → red 1) ───── */
  private weightBone: THREE.Bone | null = null;
  private weightGeo = new Map<THREE.Mesh, THREE.BufferGeometry>();
  private weightMat: THREE.MeshLambertMaterial | null = null;
  /** The ramp is a picture looked up with the weight as u, so colours in between follow the weight instead of mixing red and blue. */
  private weightMaterial() {
    if (this.weightMat) return this.weightMat;
    const c = document.createElement('canvas'); c.width = 256; c.height = 1;
    const g = c.getContext('2d')!;
    for (let x = 0; x < 256; x++) { g.fillStyle = `hsl(${(1 - x / 255) * 240} 100% 50%)`; g.fillRect(x, 0, 1, 1); }
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    // drawn over the normal skin (pulled towards the camera), so lowering the opacity shows the model through the colours
    return (this.weightMat = new THREE.MeshLambertMaterial({ map, toneMapped: false, side: THREE.DoubleSide, transparent: true, opacity: this.weightOpacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  }
  private weightOpacity = 1;
  /** How strongly the weight colours cover the model (0.1 – 1). */
  setWeightOpacity(v: number) { this.weightOpacity = THREE.MathUtils.clamp(v, 0.1, 1); if (this.weightMat) this.weightMat.opacity = this.weightOpacity; this.dirty = true; }
  /** Paints the skin by the weights of `bone` (null = back to the normal look). Returns how many vertices the bone moves. */
  showWeights(bone: THREE.Bone | null): number {
    this.weightBone = bone;
    let count = 0;
    if (bone) for (const m of this.skinned()) count += this.paintWeights(m, bone);
    this.apply();
    return count;
  }
  private paintWeights(m: THREE.SkinnedMesh, bone: THREE.Bone): number {
    const src = m.geometry, si = src.getAttribute('skinIndex'), sw = src.getAttribute('skinWeight'), pos = src.getAttribute('position');
    if (!si || !sw) return 0;
    let g = this.weightGeo.get(m);
    if (!g) {
      // shares every buffer with the original, only the colours are its own
      g = new THREE.BufferGeometry(); g.setIndex(src.index);
      for (const name of ['position', 'normal', 'skinIndex', 'skinWeight']) { const a = src.getAttribute(name); if (a) g.setAttribute(name, a); }
      g.morphAttributes = src.morphAttributes; g.morphTargetsRelative = src.morphTargetsRelative;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
      this.weightGeo.set(m, g);
    }
    const ramp = g.getAttribute('uv') as THREE.BufferAttribute, target = m.skeleton.bones.indexOf(bone);
    let count = 0;
    for (let i = 0; i < pos.count; i++) {
      let w = 0;
      if (target >= 0) for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === target) w += sw.getComponent(i, k);
      w = Math.min(1, w); if (w > 0.001) count++;
      ramp.setXY(i, 1 / 512 + w * (255 / 256), 0.5);
    }
    ramp.needsUpdate = true;
    return count;
  }

  /* ───── parts (editor: show / hide, highlight, click to pick) ───── */
  parts(): PartInfo[] {
    return this.meshes.map((m, index) => {
      const g = m.geometry;
      return { index, name: m.name || `Mesh ${index + 1}`, materials: ([] as THREE.Material[]).concat(m.userData.base).map((x) => x.name),
        tris: Math.round((g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3), visible: m.userData.hidden !== true, file: m.userData.file ?? 0 };
    });
  }
  setPartVisible(index: number, on: boolean) {
    const m = this.meshes[index]; if (!m) return;
    m.userData.hidden = !on; this.apply();
  }
  private hl: THREE.Mesh | null = null;
  private hlIndex: number | null = null;
  private hlMat = new THREE.MeshBasicMaterial({ color: '#ffd166', wireframe: true, transparent: true, opacity: 0.9, depthTest: false });
  highlightPart(index: number | null) { this.hlIndex = index; this.apply(); }
  /** Which part is under this screen point (null = empty space). */
  pickPart(clientX: number, clientY: number): number | null {
    const box = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.layers.enableAll();   // in weight view the real meshes are moved to a hidden layer
    ray.setFromCamera(new THREE.Vector2(((clientX - box.left) / box.width) * 2 - 1, -((clientY - box.top) / box.height) * 2 + 1), this.camera);
    const targets = this.meshes.filter((m) => m.userData.hidden !== true);
    for (const m of targets) if ((m as THREE.SkinnedMesh).isSkinnedMesh) { (m as THREE.SkinnedMesh).computeBoundingSphere(); (m as THREE.SkinnedMesh).computeBoundingBox(); }
    const hit = ray.intersectObjects(targets, false)[0];
    return hit ? this.meshes.indexOf(hit.object as THREE.Mesh) : null;
  }

  private async buildMaterial(base: THREE.MeshStandardMaterial, spec: MatMaps, fetchTex: (u: string) => Promise<THREE.CanvasTexture>, flipY: boolean): Promise<THREE.Material> {
    const needPhysical = !!(spec.clearcoat || spec.transmission || spec.specular || spec.packed && [spec.packed.r, spec.packed.g, spec.packed.b].some((x) => x === 'clearcoat' || x === 'transmission' || x === 'specular'));
    let m: any;
    if (needPhysical && !(base as any).isMeshPhysicalMaterial) { m = new THREE.MeshPhysicalMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(m, base); m.defines = { STANDARD: '', PHYSICAL: '' }; m.name = base.name; } else m = base.clone();
    const put = (slot: Slot, tex: THREE.Texture) => {
      const [prop, factor] = SLOT_PROP[slot];
      if (slot === 'diffuseAlpha' && spec.ramp) tex = rampAlpha(tex, spec.ramp);
      if (slot === 'specular') tex = greyToAlpha(tex); // three reads specular intensity from the alpha channel
      const colour = slot === 'diffuse' || slot === 'diffuseAlpha', srgb = colour || slot === 'emission' || slot === 'subsurface';
      tex.flipY = flipY; tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; tex.channel = 0; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8; tex.needsUpdate = true;
      m[prop] = tex; if (factor) m[factor] = 1; if (colour) m.color.set(0xffffff);
      if (slot === 'diffuseAlpha') { m.transparent = false; m.alphaTest = 0.4; m.alphaToCoverage = true; m.side = THREE.DoubleSide; m.depthWrite = true; } // cut-out: hair cards, lashes, leaves
      if (slot === 'specular') { m.specularIntensity = 1; }
      if (slot === 'emission') { m.emissive.set(0xffffff); m.emissiveIntensity = 2.2; }   // bright enough to bloom
      if (slot === 'transmission') { m.thickness = this.extent * 0.05; m.ior = 1.45; }   // glass needs a volume to bend light
      if (slot === 'subsurface') applySubsurface(m, tex);
    };
    const fail = (slot: string) => this.failedMaps.push(`${base.name} · ${slot}`);
    for (const slot of SLOTS) { const url = spec[slot]; if (!url) continue; try { put(slot, (await fetchTex(url)).clone()); } catch { fail(slot); } }
    if (spec.packed?.url) try {
      const img: any = (await fetchTex(spec.packed.url)).image; const w = img.width, h = img.height;
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, w, h).data;
      (['r', 'g', 'b'] as const).forEach((ch, idx) => {
        const target = spec.packed![ch]; if (target === 'none' || !target) return;
        const out = document.createElement('canvas'); out.width = w; out.height = h; const og = out.getContext('2d')!; const d = og.createImageData(w, h);
        for (let i = 0; i < w * h; i++) { const v = px[i * 4 + idx]; d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = 255; }
        og.putImageData(d, 0, 0); put(target, new THREE.CanvasTexture(out));
      });
    } catch { fail('ORM'); }
    m.needsUpdate = true;
    return m;
  }

  private clear() {
    if (this.root) {
      this.scene.remove(this.root);
      // free the GPU memory too: geometry, every material and every texture it points at (the model is being replaced or closed)
      const seen = new Set<unknown>();
      const freeMat = (m: any) => {
        if (!m || seen.has(m)) return; seen.add(m);
        for (const k of Object.keys(m)) { const v = m[k]; if (v && (v as THREE.Texture).isTexture && !seen.has(v)) { seen.add(v); (v as THREE.Texture).dispose(); } }
        m.dispose?.();
      };
      this.root.traverse((o: any) => { o.geometry?.dispose?.(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(freeMat); });
      for (const m of this.derived.values()) freeMat(m);
      for (const per of this.texDerived.values()) for (const m of per.values()) freeMat(m);
    }
    for (const o of this.overlays) o.removeFromParent();
    this.hl?.removeFromParent(); this.hl = null; this.hlIndex = null; this.texCache.clear(); this.matCache.clear(); this.aliases.clear();
    this.weightBone = null; for (const g of this.weightGeo.values()) g.dispose(); this.weightGeo.clear();
    this.overlays = []; this.meshes = []; this.mixer = null; this.action = null; this.clips = []; this.current = ''; this.animFiles.clear(); this.derived.clear(); this.texDerived.clear();
    if (this.grid) { this.scene.remove(this.grid); this.grid.geometry.dispose(); this.grid = null; }
  }

  private collect() {
    this.meshes = []; let unnamed = 0;
    this.root!.traverse((o: any) => {
      if (!o.isMesh) return;
      o.userData.orig = o.material; o.userData.base = o.material;
      for (const mat of (Array.isArray(o.material) ? o.material : [o.material]) as THREE.Material[]) if (!mat.name) mat.name = `Material ${++unnamed}`;
      o.frustumCulled = false; // skinned bounds are unreliable
      this.meshes.push(o);
    });
  }

  private measure(fileBytes: number): ModelStats {
    let tris = 0, verts = 0;
    const mats = new Set<THREE.Material>();
    const skeletons = new Set<THREE.Skeleton>();
    const texMap = new Map<THREE.Texture, TextureInfo>();
    for (const m of this.meshes) {
      const g = m.geometry; const pos = g.attributes.position; if (!pos) continue;
      const count = ((m as any).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1);
      tris += (g.index ? g.index.count : pos.count) / 3 * count; verts += pos.count * count;
      if ((m as any).isSkinnedMesh && (m as THREE.SkinnedMesh).skeleton) skeletons.add((m as THREE.SkinnedMesh).skeleton);
      const list = Array.isArray(m.userData.orig) ? m.userData.orig : [m.userData.orig];
      for (const mat of list as THREE.MeshStandardMaterial[]) {
        mats.add(mat);
        for (const slot of CHANNELS) {
          const t = (mat as any)[slot] as THREE.Texture | null | undefined; if (!t) continue;
          const img: any = t.image; const w = img?.width ?? 0, h = img?.height ?? 0;
          let info = texMap.get(t);
          if (!info) { info = { id: t.name || `texture ${texMap.size + 1}`, slots: [], width: w, height: h, vramBytes: Math.round(w * h * 4 * 1.33), source: img ?? null, materials: [] }; texMap.set(t, info); }
          if (!info.slots.includes(slot)) info.slots.push(slot);
          const mn = mat.name || 'material'; if (!info.materials.includes(mn)) info.materials.push(mn);
        }
      }
    }
    let bones = 0; skeletons.forEach((s) => { bones += s.bones.length; });
    const box = new THREE.Box3().setFromObject(this.root!); const size = box.getSize(new THREE.Vector3());
    const textures = [...texMap.values()];
    return { tris: Math.round(tris), verts, meshes: this.meshes.length, materials: mats.size, bones, animations: this.clips.length, textures, vramBytes: textures.reduce((a, t) => a + t.vramBytes, 0), size: [size.x, size.y, size.z], fileBytes, skinned: skeletons.size > 0 };
  }

  private frame() {
    const box = new THREE.Box3().setFromObject(this.root!);
    const size = box.getSize(new THREE.Vector3()); const center = box.getCenter(new THREE.Vector3());
    const max = Math.max(size.x, size.y, size.z) || 1; this.extent = max;
    // fit the whole bounding sphere in view for BOTH axes, so tall phone panels don't crop the sides
    const vFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const hFov = Math.atan(Math.tan(vFov) * Math.max(0.3, this.camera.aspect));
    const radius = size.length() / 2 || max / 2;
    const dist = (radius / Math.sin(Math.min(vFov, hFov))) * (this.camera.aspect < 1 ? 1.35 : 1.12);
    this.camera.near = max / 500; this.camera.far = max * 200; this.camera.updateProjectionMatrix();
    this.home.target.copy(center);
    this.home.pos.set(center.x + dist * 0.42, center.y + max * 0.08, center.z + dist * 0.92);
    this.controls.minDistance = max * 0.04; this.controls.maxDistance = max * 12;
    this.grid = new THREE.GridHelper(max * 3, 30, 0x4a4660, 0x23212e);
    this.grid.position.set(center.x, box.min.y - max * 0.002, center.z);
    (this.grid.material as THREE.Material).transparent = true; (this.grid.material as THREE.Material).opacity = 0.7;
    this.scene.add(this.grid);
    this.resetView();
  }

  resetView() { this.camera.position.copy(this.home.pos); this.controls.target.copy(this.home.target); this.controls.update(); this.dirty = true; }
  zoom(factor: number) {
    const dir = this.camera.position.clone().sub(this.controls.target);
    const len = THREE.MathUtils.clamp(dir.length() * factor, this.controls.minDistance, this.controls.maxDistance);
    this.camera.position.copy(this.controls.target).add(dir.setLength(len)); this.controls.update(); this.dirty = true;
  }
  setGrid(on: boolean) { if (this.grid) this.grid.visible = on; this.dirty = true; }
  setAutoRotate(on: boolean) { this.autoRotate = on; this.controls.autoRotate = on; this.dirty = true; }
  hasAnimation() { return this.clips.length > 0; }
  animationList(): AnimInfo[] { return this.clips.map((c) => ({ id: c.id, name: c.name, duration: c.clip.duration, extra: !!c.url })); }
  get currentAnimation() { return this.current; }
  get playing() { return !!this.action && !this.action.paused; }

  /** Makes `id` the current clip, paused on its first frame. */
  private select(id: string) {
    const entry = this.clips.find((c) => c.id === id); if (!entry || !this.root) return false;
    this.mixer ??= new THREE.AnimationMixer(this.root);
    this.mixer.stopAllAction();
    this.applyRestPose();   // bones the new clip does not animate must not keep the previous clip's pose
    this.current = id; this.action = this.mixer.clipAction(entry.clip); this.action.reset().play(); this.action.paused = true;
    this.mixer.update(0);
    return true;
  }
  /** Plays this clip from the start; calling it again for the current clip pauses / resumes. */
  playAnimation(id: string): boolean {
    if (id === this.current && this.action) return this.toggleAnimation();
    if (!this.select(id)) return false;
    this.action!.paused = false; this.clock.getDelta(); this.dirty = true;
    return true;
  }
  /** Back to the pose stored in the model file. */
  stopAnimation() {
    this.mixer?.stopAllAction(); this.action = null; this.current = '';
    this.applyRestPose();
  }

  /** Reads an animation file and renames / rescales its tracks so they drive the bones of the loaded model (same skeleton, no retargeting). */
  async readAnimations(src: Src): Promise<FittedClip[]> {
    if (!this.root) throw new Error('The model is not loaded yet.');
    const name = typeof src === 'string' ? src.split('?')[0] : src.name;
    sharedDraco ??= new DRACOLoader().setDecoderPath('/draco/');
    const file = /\.fbx$/i.test(name) ? await this.loadFbx(src, () => {}) : await this.loadGltf(src, () => {});
    const plain = (n: string) => n.replace(/^mixamorig\d*/i, '').toLowerCase();
    const exact = new Set<string>(), loose = new Map<string, string>();
    this.root.traverse((o) => { if (o.name) { exact.add(o.name); loose.set(plain(o.name), o.name); } });
    const targetOf = (n: string) => (exact.has(n) ? n : loose.get(plain(n)));
    // a file exported in other units (cm vs m) has bone offsets many times longer: rescale its position keys
    const ratios: number[] = [];
    file.scene.traverse((o) => {
      const to = targetOf(o.name), bone = to ? this.root!.getObjectByName(to) : null;
      if (!bone || !(bone as THREE.Bone).isBone) return;
      const rest = this.rest.get(bone as THREE.Bone)?.p ?? bone.position;
      if (o.position.length() > 1e-4 && rest.length() > 1e-4) ratios.push(rest.length() / o.position.length());
    });
    ratios.sort((a, b) => a - b);
    const ratio = ratios.length ? ratios[ratios.length >> 1] : 1;
    const scale = ratio < 0.5 || ratio > 2 ? ratio : 1;
    return file.animations.map((source) => {
      const seen = new Set<string>(), found = new Set<string>(), tracks: THREE.KeyframeTrack[] = [];
      for (const track of source.tracks) {
        const node = THREE.PropertyBinding.parseTrackName(track.name).nodeName;
        seen.add(node);
        const to = targetOf(node); if (!to) continue;
        found.add(node);
        const copy = track.clone(); copy.name = to + track.name.slice(node.length);
        if (scale !== 1 && copy.name.endsWith('.position')) for (let i = 0; i < copy.values.length; i++) copy.values[i] *= scale;
        tracks.push(copy);
      }
      return { clip: new THREE.AnimationClip(source.name, source.duration, tracks), matched: found.size, total: seen.size };
    });
  }

  private animFiles = new Map<string, Promise<FittedClip[]>>();
  /** Makes the separately uploaded clips match `refs`. Returns the names that could not be loaded. */
  async syncAnimations(refs: AnimRef[]): Promise<string[]> {
    const root = this.root; if (!root) return [];
    const failed: string[] = [];
    for (const old of this.clips.filter((c) => c.url && !refs.some((r) => r.id === c.id))) {
      if (old.id === this.current) this.stopAnimation();
      this.mixer?.uncacheClip(old.clip); this.clips.splice(this.clips.indexOf(old), 1);
    }
    for (const ref of refs) {
      const have = this.clips.find((c) => c.id === ref.id);
      if (have) { have.name = ref.name; continue; }
      let file = this.animFiles.get(ref.url);
      if (!file) { file = this.readAnimations(ref.url); this.animFiles.set(ref.url, file); file.catch(() => this.animFiles.delete(ref.url)); }
      try {
        const hit = (await file)[ref.index];
        if (this.root !== root) return failed;   // another model was opened meanwhile
        if (!hit?.matched) failed.push(ref.name);
        else if (!this.clips.some((c) => c.id === ref.id)) this.clips.push({ id: ref.id, name: ref.name, clip: hit.clip, url: ref.url, index: ref.index });
      } catch { failed.push(ref.name); }
    }
    if (this.stats) this.stats.animations = this.clips.length;
    return failed;
  }
  toggleAnimation(): boolean { if (!this.action && !(this.clips[0] && this.select(this.clips[0].id))) return false; if (!this.action) return false; this.action.paused = !this.action.paused; this.dirty = true; return !this.action.paused; }

  setChannel(c: Channel) { this.channel = c; if (this.mode === 'texture') this.apply(); }
  setWireOverlay(on: boolean) { this.wireOverlay = on; this.apply(); }
  setMode(m: ViewMode) { this.mode = m; this.apply(); }

  private texDerived = new Map<THREE.Material, Map<string, THREE.Material>>();
  private derive(mat: THREE.Material): THREE.Material {
    const key = mat;
    let d = this.derived.get(key);
    const std = mat as THREE.MeshStandardMaterial;
    if (this.mode === 'texture') {
      const cached = this.texDerived.get(mat)?.get(this.channel); if (cached) return cached;   // switching maps back and forth reuses the material (no shader recompile)
      const tex = (std as any)[this.channel] as THREE.Texture | null | undefined;
      const basic = new THREE.MeshBasicMaterial({ map: tex ?? null, color: tex ? '#ffffff' : (this.channel === 'map' ? std.color ?? '#888' : '#26242c'), transparent: !!std.transparent || this.channel === 'alphaMap', alphaTest: std.alphaTest, side: std.side, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      if (this.channel === 'alphaMap' && tex) { basic.map = null; basic.color = new THREE.Color('#fff'); basic.alphaMap = tex; basic.transparent = true; }
      (this.texDerived.get(mat) ?? this.texDerived.set(mat, new Map()).get(mat)!).set(this.channel, basic);
      return basic;
    }
    if (!d) {
      if (this.mode === 'uv') { this.checker ??= checkerTexture(); d = new THREE.MeshBasicMaterial({ map: this.checker, side: std.side, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }); }
      this.derived.set(key, d!);
    }
    return d!;
  }

  private apply() {
    this.rtStale = true;   // the ray tracer holds its own copy of materials and visibility
    this.applyBackground();
    this.rtStale = true;
    for (const o of this.overlays) o.removeFromParent();
    this.overlays = [];
    this.hl?.removeFromParent(); this.hl = null;
    for (const [i, m] of this.meshes.entries()) {
      // a hidden part keeps its place in the scene graph (its children stay), it just is not drawn
      m.layers.set(m.userData.hidden === true ? 1 : 0);
      const orig = m.userData.orig as THREE.Material | THREE.Material[];
      const wrap = (fn: (x: THREE.Material) => THREE.Material) => (Array.isArray(orig) ? orig.map(fn) : fn(orig));
      switch (this.mode) {
        case 'shaded': m.material = Array.isArray(orig) ? orig.map((x) => this.tuned(x)) : this.tuned(orig); break;
        case 'clay': m.material = this.clay; break;
        case 'normals': m.material = this.normals; break;
        case 'wire': m.material = this.wireDark; break;
        case 'texture': case 'uv': m.material = wrap((x) => this.derive(x)); break;
      }
      if (m.userData.hidden === true) continue;
      const weights = this.weightBone ? this.weightGeo.get(m) : undefined;
      if (weights) { this.overlays.push(this.addOverlay(m, this.weightMaterial(), weights)); }
      if (this.mode === 'wire' || this.wireOverlay) this.overlays.push(this.addOverlay(m, this.wireMat));
      if (i === this.hlIndex) this.hl = this.addOverlay(m, this.hlMat);
    }
    this.dirty = true;
  }

  private tuned(mat: THREE.Material) { (mat as any).polygonOffset = true; (mat as any).polygonOffsetFactor = 1; (mat as any).polygonOffsetUnits = 1; return mat; }

  private addOverlay(m: THREE.Mesh, material: THREE.Material, geometry: THREE.BufferGeometry = m.geometry): THREE.Mesh {
    const w: THREE.Mesh = (m as any).isSkinnedMesh
      ? new THREE.SkinnedMesh(geometry, material)
      : new THREE.Mesh(geometry, material);
    if ((m as any).isSkinnedMesh) {
      const sm = m as THREE.SkinnedMesh; (w as THREE.SkinnedMesh).bind(sm.skeleton, sm.bindMatrix);
      w.position.copy(sm.position); w.quaternion.copy(sm.quaternion); w.scale.copy(sm.scale);
      (sm.parent ?? this.root!).add(w);
    } else { m.add(w); }
    w.morphTargetInfluences = m.morphTargetInfluences; w.morphTargetDictionary = m.morphTargetDictionary;
    w.frustumCulled = false; w.renderOrder = 2;
    return w;
  }

  /** UV sets, for the 2D UV-layout panel. */
  uvMeshes(): UVMesh[] {
    return this.meshes.flatMap((m, part) => {
      if (!m.geometry.attributes.uv) return [];
      const mat = (Array.isArray(m.userData.orig) ? m.userData.orig[0] : m.userData.orig) as THREE.Material;
      // read through the attribute: packed models interleave and quantise UVs, so the raw array is not a list of u,v
      const attr = m.geometry.attributes.uv, uv = new Float32Array(attr.count * 2);
      for (let i = 0; i < attr.count; i++) { uv[i * 2] = attr.getX(i); uv[i * 2 + 1] = attr.getY(i); }
      return [{ name: m.name || 'mesh', uv, index: m.geometry.index ? m.geometry.index.array : null, material: mat?.name || 'material', part }];
    });
  }

  /** Square-ish JPEG thumbnail from the default angle. */
  async thumbnail(width = 640, height = 800): Promise<Blob> {
    const prev = { pos: this.camera.position.clone(), target: this.controls.target.clone() };
    const prevMode = this.mode, prevOverlay = this.wireOverlay, prevGrid = this.grid?.visible ?? false;
    this.setWireOverlay(false); this.setMode('shaded'); if (this.grid) this.grid.visible = false; this.resetView();
    this.draw();
    const src = this.renderer.domElement; const c = document.createElement('canvas'); c.width = width; c.height = height;
    const g = c.getContext('2d')!; g.fillStyle = '#0d0c12'; g.fillRect(0, 0, width, height);
    const scale = Math.max(width / src.width, height / src.height);
    const dw = src.width * scale, dh = src.height * scale; g.drawImage(src, (width - dw) / 2, (height - dh) / 2, dw, dh);
    this.camera.position.copy(prev.pos); this.controls.target.copy(prev.target); this.controls.update();
    this.setMode(prevMode); this.setWireOverlay(prevOverlay); if (this.grid) this.grid.visible = prevGrid;
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('thumbnail failed'))), 'image/jpeg', 0.86));
  }

  /** Scale of the UV-check checker in 3D (1 = default, 2 = twice as many squares). */
  setCheckerScale(k: number) {
    this.checker ??= checkerTexture(); this.checker.repeat.set(k, k); this.checker.needsUpdate = true; this.dirty = true;
  }

  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.clear();
    this.weightMat?.map?.dispose(); this.weightMat?.dispose();
    this.post?.dispose(); this.tracer?.dispose(); this.studio?.dispose(); this.controls.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss(); this.renderer.domElement.remove();
  }
}

/** UV wireframes are expensive (tens of thousands of strokes), so each selection is drawn once onto a transparent layer and re-used
    whenever only the picture behind it changes. */
const uvLayers = new WeakMap<UVMesh[], Map<string, HTMLCanvasElement>>();
function uvLayer(meshes: UVMesh[], only: number | null, S: number): HTMLCanvasElement {
  const cache = uvLayers.get(meshes) ?? uvLayers.set(meshes, new Map()).get(meshes)!;
  const key = `${only ?? 'all'}@${S}`;
  const hit = cache.get(key); if (hit) return hit;
  const layer = document.createElement('canvas'); layer.width = layer.height = S;
  const g = layer.getContext('2d')!;
  g.strokeStyle = 'rgba(127,231,255,.75)'; g.lineWidth = Math.max(0.6, S / 1400);
  const list = only === null ? meshes : [meshes[only]].filter(Boolean);
  for (const m of list) {
    const idx = m.index; const n = idx ? idx.length : m.uv.length / 2;
    const stride = n / 3 > 60000 ? Math.ceil(n / 3 / 60000) : 1;
    g.beginPath();
    for (let t = 0; t < n; t += 3 * stride) {
      const a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2;
      g.moveTo(m.uv[a * 2] * S, m.uv[a * 2 + 1] * S); g.lineTo(m.uv[b * 2] * S, m.uv[b * 2 + 1] * S); g.lineTo(m.uv[c * 2] * S, m.uv[c * 2 + 1] * S); g.closePath();
    }
    g.stroke();
  }
  if (cache.size > 6) cache.delete(cache.keys().next().value as string);
  cache.set(key, layer);
  return layer;
}

/** Draw a UV layout (and optionally the texture behind it) onto a 2D canvas. glTF UV origin is top-left. */
export function drawUV(canvas: HTMLCanvasElement, meshes: UVMesh[], background: CanvasImageSource | null, only: number | null = null) {
  const S = canvas.width, g = canvas.getContext('2d')!;
  g.clearRect(0, 0, S, S); g.fillStyle = '#0a0a0e'; g.fillRect(0, 0, S, S);
  if (background) { g.globalAlpha = 0.55; try { g.drawImage(background, 0, 0, S, S); } catch { /* unreadable source */ } g.globalAlpha = 1; }
  g.drawImage(uvLayer(meshes, only, S), 0, 0);
  g.strokeStyle = 'rgba(255,255,255,.28)'; g.strokeRect(0.5, 0.5, S - 1, S - 1);
}
