import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { studioEnvironment } from '../scripts/studio-env';
import { quality } from '../scripts/quality';
import { WORLD, type HotspotId } from './config';
import { loadCharacter, placeholderCharacter, type Rig } from './character';
import { loadRoom } from './room';
import { placeholderCorridor, placeholderRoom, type Item, type SceneData } from './placeholder';

type Spot = Item & { marker: THREE.Sprite; hit: THREE.Mesh; tag: HTMLElement; glow: number; done?: boolean };

type SceneId = 'corridor' | 'room';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));
const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

function markerTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, 'rgba(255,255,255,.95)'); grad.addColorStop(0.18, 'rgba(255,220,170,.75)'); grad.addColorStop(0.5, 'rgba(255,170,90,.18)'); grad.addColorStop(1, 'rgba(255,170,90,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(255,235,205,.9)'; g.lineWidth = 3; g.beginPath(); g.arc(64, 64, 27, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export async function startWorld(host: HTMLElement) {
  const q = quality();
  const qs = new URLSearchParams(location.search);
  const vi = qs.get('lang') ? qs.get('lang') === 'vi' : document.documentElement.lang === 'vi';
  const nav = qs.get('nav') !== '0';
  const localize = (h: string) => (vi && !h.startsWith('/vi') ? `/vi${h === '/' ? '/' : h}` : h);
  const homeHref = localize(WORLD.skipHref);
  const $ = <T extends HTMLElement>(s: string) => host.querySelector<T>(s)!;
  const hint = $('[data-w-hint]'), fade = $('[data-w-fade]'), skipBtn = $<HTMLAnchorElement>('[data-w-skip]'), loading = $('[data-w-loading]'), tags = $('[data-w-tags]'), toast = $('[data-w-toast]');
  const viewer = $('[data-w-view]'), viewImg = viewer.querySelector('img')!, viewTitle = viewer.querySelector('h2')!, viewText = viewer.querySelector('p')!, viewGo = viewer.querySelector<HTMLAnchorElement>('[data-w-view-go]')!, memBox = $('[data-w-mem]');
  skipBtn.href = homeHref;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ───────── the second loading screen: the real work (renderer, character, hall, first compile) fills the counter
  const loadCount = host.querySelector<HTMLElement>('[data-w-count]'), loadBar = host.querySelector<HTMLElement>('[data-w-bar]');
  const bornAt = performance.now(); let loadGoal = 4, loadShown = 0, loadReady: () => void = () => {};
  const loadDone = new Promise<void>((r) => { loadReady = r; });
  const setGoal = (v: number) => { loadGoal = Math.max(loadGoal, v); };
  const loadTick = () => {
    const cap = Math.min(loadGoal, (performance.now() - bornAt) / 2200 * 100);   // never faster than 2.2 s: the screen is seen
    loadShown += Math.max(0.25, (cap - loadShown) * 0.1); if (loadShown > cap) loadShown = cap;
    if (loadCount) loadCount.textContent = String(Math.round(loadShown)); if (loadBar) loadBar.style.transform = `scaleX(${loadShown / 100})`;
    if (loadShown >= 99.5) { if (loadCount) loadCount.textContent = '100'; if (loadBar) loadBar.style.transform = 'scaleX(1)'; loadReady(); return; }
    requestAnimationFrame(loadTick);
  };
  requestAnimationFrame(loadTick);

  // ───────── renderer, scene, camera
  const renderer = new THREE.WebGLRenderer({ antialias: q.model.antialias, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, q.model.dpr));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = WORLD.light.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  if (q.model.shadows) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; }
  host.prepend(renderer.domElement);
  renderer.domElement.className = 'w-canvas';
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05050a);
  scene.fog = new THREE.FogExp2(0x05050a, 0.022);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = studioEnvironment();
  scene.environment = pmrem.fromEquirectangular(envTex).texture; envTex.dispose();
  scene.environmentIntensity = 0;
  const camera = new THREE.PerspectiveCamera(WORLD.camera.fov, 1, 0.1, 80);

  // ───────── lights: a soft room, and the lamp
  const hemi = new THREE.HemisphereLight(0x9fb2ff, 0x3a2a22, 0);
  const key = new THREE.DirectionalLight(0xffe2bf, 0);
  key.position.set(-3, 5, 5); key.castShadow = q.model.shadows; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 5, bottom: -3, near: 0.5, far: 20 }); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03;
  const rim = new THREE.DirectionalLight(0x7aa2ff, 0); rim.position.set(4, 3, -5);
  const lampLight = new THREE.PointLight(WORLD.light.lampColor, 0, 9, 2); lampLight.castShadow = q.model.shadows; lampLight.shadow.mapSize.set(1024, 1024); lampLight.shadow.bias = -0.0008;
  scene.add(hemi, key, key.target, rim, lampLight);
  let level = 0;            // how much of the scene is lit by its own lights (the intro raises it)
  let lampOn = 0;           // 0..1 how bright the bulb is
  const applyLight = () => {
    hemi.intensity = 0.5 * level; key.intensity = 1.7 * level; rim.intensity = 1.1 * level; scene.environmentIntensity = 0.45 * level;
    lampLight.intensity = WORLD.light.lampIntensity * lampOn * (sceneId === 'corridor' ? 1.25 : 1);
  };

  // ───────── the character, and the two scenes (your own files if they exist, otherwise the stand-ins)
  const lang: 'vi' | 'en' = vi ? 'vi' : 'en';
  setGoal(14);
  const rig: Rig = (await loadCharacter()) ?? placeholderCharacter();
  setGoal(52);
  scene.add(rig.root);
  const tex = markerTexture();
  const cache: Partial<Record<SceneId, Promise<SceneData>>> = {};
  const getScene = (id: SceneId) => (cache[id] ??= id === 'corridor' ? loadRoom(WORLD.corridor.src, lang, 'room').then((d) => d ?? placeholderCorridor(lang)) : loadRoom(WORLD.room.src, lang, 'site').then((d) => d ?? placeholderRoom(lang)));
  let room!: SceneData, sceneId: SceneId = 'corridor', spots: Spot[] = [], bulbMat: THREE.MeshStandardMaterial | undefined, levelGoal = 0.3;
  const pos = rig.root.position;
  let holding = false;

  async function mount(id: SceneId) {
    if (room) { scene.remove(room.group); for (const sp of spots) { scene.remove(sp.marker, sp.hit); sp.tag.remove(); } spots = []; }
    sceneId = id; room = await getScene(id); scene.add(room.group);
    if (holding) room.lamp.visible = false;
    bulbMat = room.bulb?.material as THREE.MeshStandardMaterial | undefined;
    if (bulbMat && 'emissive' in bulbMat && !holding) { bulbMat.emissive = new THREE.Color(WORLD.light.lampColor); bulbMat.emissiveIntensity = lampOn * 3.2; }
    pos.copy(room.spawn); pos.y = 0;
    for (const it of room.items ?? []) {
      const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: 0 }));
      marker.position.copy(it.pos); marker.scale.setScalar(0.5); marker.renderOrder = 10;
      const hit = new THREE.Mesh(new THREE.SphereGeometry(it.kind === 'paint' ? 0.8 : 0.55, 10, 8), new THREE.MeshBasicMaterial({ visible: false })); hit.position.copy(it.pos);
      const tag = document.createElement('button'); tag.type = 'button'; tag.className = 'w-tag'; tag.textContent = it.label; tags.append(tag);
      scene.add(marker, hit); spots.push({ ...it, marker, hit, tag, glow: 0 });
    }
    drawMem();
    hint.innerHTML = id === 'corridor'
      ? (vi ? '<span><kbd>W</kbd> đi tới · <kbd>S</kbd> lùi · <kbd>A</kbd><kbd>D</kbd> nhích ngang</span><span><kbd>Shift</kbd> chạy</span><span>Tranh: bấm để xem nếu muốn · đi hết hành lang để vào phòng</span>' : '<span><kbd>W</kbd> walk ahead · <kbd>S</kbd> back · <kbd>A</kbd><kbd>D</kbd> sidestep</span><span><kbd>Shift</kbd> run</span><span>Click a painting if you like · walk to the end to enter the room</span>')
      : (vi ? '<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> di chuyển</span><span><kbd>Shift</kbd> chạy</span><span>Click / <kbd>E</kbd> tương tác · cửa bên phải ra web chính</span>' : '<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move</span><span><kbd>Shift</kbd> run</span><span>Click / <kbd>E</kbd> interact · the door on the right leads to the site</span>');
  }

  // ───────── dust floating in the air (follows the character, so it is always around)
  const DUST = q.id === 'full' ? 170 : 70, dustPos = new Float32Array(DUST * 3), dustVel = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) { dustPos[i * 3] = (Math.random() - 0.5) * 9; dustPos[i * 3 + 1] = Math.random() * 3.2; dustPos[i * 3 + 2] = (Math.random() - 0.5) * 9; dustVel[i] = 0.012 + Math.random() * 0.03; }
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ size: 0.035, map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe2bf, opacity: 0.2, sizeAttenuation: true }));
  dust.frustumCulled = false; scene.add(dust);

  // ───────── post: a little bloom on Full quality
  let composer: EffectComposer | null = null, bloom: UnrealBloomPass | null = null;
  if (q.id === 'full' && WORLD.light.bloom > 0) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), WORLD.light.bloom, 0.65, 0.92);
    composer.addPass(bloom); composer.addPass(new OutputPass());
  }
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    composer?.setSize(w, h); bloom?.resolution.set(w, h);
  };
  const ro = new ResizeObserver(resize); ro.observe(host); resize();

  // ───────── input
  const keys = new Set<string>();
  const typing = (e: Event) => /input|textarea|select/i.test((e.target as HTMLElement)?.tagName ?? '');
  const kd = (e: KeyboardEvent) => {
    if (typing(e)) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    if (e.code === 'KeyE' || e.code === 'Enter') { const n = nearest(); if (n && controllable()) activate(n); }
  };
  const ku = (e: KeyboardEvent) => keys.delete(e.code);
  addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('blur', () => keys.clear());
  const ptr = new THREE.Vector2(0, 0), ndc = new THREE.Vector2(); let hover: Spot | null = null;
  const onMove = (e: PointerEvent) => { const r = host.getBoundingClientRect(); ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1); ndc.set(ptr.x, -ptr.y); };
  host.addEventListener('pointermove', onMove);
  const ray = new THREE.Raycaster();
  const pick = () => { ray.setFromCamera(ndc, camera); const h = ray.intersectObjects(spots.map((s) => s.hit), false)[0]; return h ? spots.find((s) => s.hit === h.object) ?? null : null; };
  host.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('button,a')) return;
    onMove(e as PointerEvent); const s = pick(); if (s && controllable()) activate(s);
  });
  tags.addEventListener('click', (e) => { const t = (e.target as HTMLElement).closest('.w-tag'); const s = spots.find((x) => x.tag === t); if (s && controllable()) activate(s); });

  // ───────── state
  let yaw = Math.PI, faceGoal: number | null = null, speed = 0, locked = true, target: THREE.Vector3 | null = null, arrive: (() => void) | null = null;
  const timers: { t: number; r: () => void }[] = [];
  const sleep = (s: number) => new Promise<void>((r) => timers.push({ t: s, r }));
  const controllable = () => !locked && !target;
  const floorDist = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
  const nearest = () => { let best: Spot | null = null, bd = WORLD.interactRange * 0.9; for (const s of spots) { if (s.done) continue; const d = floorDist(pos, s.stand); if (d < bd) { bd = d; best = s; } } return best; };
  const walkTo = (p: THREE.Vector3) => new Promise<void>((r) => { target = p.clone(); arrive = r; });
  const face = (p: THREE.Vector3) => { yaw = Math.atan2(p.x - pos.x, p.z - pos.z); };
  const blocked = (x: number, z: number) => {
    const r = WORLD.move.radius;
    for (const b of room.colliders) if (x > b.min.x - r && x < b.max.x + r && z > b.min.z - r && z < b.max.z + r && b.max.y > 0.1 && b.min.y < 1.4) return true;
    return false;
  };
  const move = (dx: number, dz: number) => {
    if (ghost) { pos.x += dx; pos.z += dz; return; }
    const b = room.bounds, nx = clamp(pos.x + dx, b.min.x, b.max.x), nz = clamp(pos.z + dz, b.min.z, b.max.z);
    if (!blocked(nx, pos.z)) pos.x = nx;
    if (!blocked(pos.x, nz)) pos.z = nz;
  };

  const doorOpen = (to: number, secs: number) => new Promise<void>((r) => {
    const d = room.door; if (!d) return r();
    const from = d.open, t0 = performance.now();
    const step = () => { const k = clamp((performance.now() - t0) / (secs * 1000), 0, 1), e = k * k * (3 - 2 * k); d.open = from + (to - from) * e; d.pivot.rotation.y = -1.75 * d.open; if (d.glow) d.glow.intensity = 14 * d.open; if (k < 1) requestAnimationFrame(step); else r(); };
    step();
  });
  let ghost = false;   // lets the character walk through walls (into the doorway)
  const closeViewer = () => { camHold = null; viewer.classList.remove('is-on'); setTimeout(() => { if (!viewer.classList.contains('is-on')) viewer.hidden = true; }, 300); if (viewing) { viewing = false; locked = false; hint.classList.add('is-on'); } };
  let viewing = false;
  viewer.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('a')) return; closeViewer(); }); addEventListener('keydown', (e) => { if (e.code === 'Escape' && viewing) closeViewer(); });
  // ───────── the story in the room: four memories, the mirror, the phone
  let camHold: number | null = null;   // the camera stays here (x) while the mirror shows the character
  const story = { got: new Set<number>(), healed: false, answered: false };
  const L = (o: { vi: string; en: string }) => (vi ? o.vi : o.en);
  const showText = (title: string, text: string, go?: { label: string; href: string }) => {
    viewTitle.textContent = title; viewText.textContent = text; viewImg.hidden = true; viewImg.removeAttribute('src');
    viewGo.hidden = !go; if (go) { viewGo.textContent = go.label; viewGo.href = go.href; }
    viewer.hidden = false; requestAnimationFrame(() => viewer.classList.add('is-on')); viewing = true;
  };
  const memTotal = WORLD.story.memories.length;
  const drawMem = () => { memBox.innerHTML = `<span>${L(WORLD.story.labels.counter)}</span>` + Array.from({ length: memTotal }, (_, i) => `<i class="${story.got.has(i + 1) ? 'is-got' : ''}"></i>`).join(''); memBox.classList.toggle('is-on', sceneId === 'room'); };
  const toastMsg = async (t: string) => { toast.textContent = t; toast.classList.add('is-on'); await sleep(2.2); toast.classList.remove('is-on'); };
  async function activate(s: Spot) {
    if (locked) return; locked = true; hint.classList.remove('is-on');
    if (floorDist(pos, s.stand) > 0.5) await walkTo(s.stand);
    if (s.kind === 'mirror' && story.got.size < memTotal) {
      face(s.pos); locked = false; hint.classList.add('is-on'); void toastMsg(L(WORLD.story.labels.mirrorMissing).replace('{n}', String(memTotal - story.got.size))); return;
    }
    if (s.kind === 'paint') {
      yaw = s.face ?? yaw; viewTitle.textContent = s.label; viewText.textContent = s.caption ?? ''; viewImg.hidden = false; viewGo.hidden = true; viewImg.src = s.image ?? '';
      viewer.hidden = false; requestAnimationFrame(() => viewer.classList.add('is-on')); viewing = true; return;
    }
    face(s.pos); rig.play('interact'); await sleep(0.8);
    if (s.kind === 'memory') {
      story.got.add(s.n!); if (s.obj) s.obj.visible = false; s.marker.visible = false; s.tag.hidden = true; s.hit.layers.set(1); s.done = true; drawMem();
      const m = WORLD.story.memories[s.n! - 1]; showText(L(m.title), L(m.text)); return;
    }
    if (s.kind === 'mirror') {
      room.story?.heal?.(); story.healed = true; s.tag.textContent = L(WORLD.story.mirror.title);
      const ph = spots.find((x) => x.id === 'contact'); if (ph) ph.tag.textContent = L(WORLD.story.labels.ring);
      // step aside so the mirror shows the character, give it a moment, then the words
      await walkTo(new THREE.Vector3(s.pos.x + 0.55, 0, -0.4)); face(s.pos); camHold = s.pos.x - 0.3; await sleep(2.6);
      showText(L(WORLD.story.mirror.title), L(WORLD.story.mirror.text)); return;
    }
    if (s.id === 'contact' && story.healed && !story.answered) {
      story.answered = true; s.tag.textContent = L(WORLD.hotspots.contact.label);
      showText(L(WORLD.story.phone.title), L(WORLD.story.phone.text), { label: L(WORLD.story.phone.go), href: localize(s.href!) }); return;
    }
    if (s.kind === 'door') {
      await doorOpen(1, 1.3); await sleep(0.3);
      ghost = true; yaw = Math.PI; await walkTo(new THREE.Vector3(s.stand.x, 0, s.pos.z - 1.4));
      fade.classList.add('is-on'); await sleep(0.7); ghost = false;
      if (s.to === 'room') {
        try { sessionStorage.setItem('jiro-world-stage', 'room'); } catch { /* optional */ }
        await mount('room'); levelGoal = 1; yaw = Math.PI / 2; camX = pos.x; camLookX = pos.x; camZ = pos.z; camDist = WORLD.camera.room.distance;
        fade.classList.remove('is-on'); locked = false; hint.classList.add('is-on'); return;
      }
      try { sessionStorage.setItem('jiro-world-seen', '1'); } catch { /* optional */ }
      if (nav) { location.assign(homeHref); return; }
      toast.textContent = `→ ${homeHref}  (nav=0)`; toast.classList.add('is-on'); await sleep(1.6); toast.classList.remove('is-on');
      await doorOpen(0, 0.1); pos.copy(s.stand); fade.classList.remove('is-on'); locked = false; hint.classList.add('is-on'); return;
    }
    fade.classList.add('is-on'); await sleep(0.55);
    if (nav) location.assign(localize(s.href!));
    else { toast.textContent = `→ ${localize(s.href!)}  (nav=0)`; toast.classList.add('is-on'); fade.classList.remove('is-on'); await sleep(1.6); toast.classList.remove('is-on'); locked = false; hint.classList.add('is-on'); }
  }

  // ───────── the intro: a dark hall, the bulb lights, the character walks to it and takes the lamp
  let heldLamp: THREE.Object3D | null = null;
  const lampWorld = () => (heldLamp ?? room.lamp).getWorldPosition(new THREE.Vector3());
  let camPush = 0;
  const takeLamp = () => {
    if (holding) return; holding = true; heldLamp = room.lamp;
    rig.hand.attach(room.lamp); room.lamp.visible = true; room.lamp.position.set(0, 0.02, 0.06); room.lamp.rotation.set(0, 0, 0);
  };
  let intro = 0;   // bumped when finished so the script stops
  async function runIntro() {
    const id = ++intro, alive = () => id === intro;
    fade.classList.remove('is-on');
    await sleep(1.0); if (!alive()) return;
    for (const [on, wait] of [[1, 0.09], [0, 0.12], [1, 0.07], [0.3, 0.1], [1, 0.0]] as const) { lampOn = on; if (bulbMat) bulbMat.emissiveIntensity = 3.2 * on; await sleep(wait); if (!alive()) return; }
    await sleep(0.6); if (!alive()) return;
    const lp = lampWorld(), lamp = new THREE.Vector3(lp.x, 0, lp.z);
    await walkTo(new THREE.Vector3(lamp.x + 0.95, 0, lamp.z)); if (!alive()) return;
    face(lp); camPush = 1; rig.play('interact'); await sleep(0.55); if (!alive()) return;
    takeLamp(); await sleep(0.9); if (!alive()) return;
    camPush = 0; finishIntro();
  }
  function finishIntro() {
    intro++; lampOn = 1; levelGoal = sceneId === 'room' ? 1 : 0.3; takeLamp(); target = null; arrive = null; camPush = 0; locked = false; faceGoal = sceneId === 'room' ? Math.PI / 2 : Math.PI;
    try { sessionStorage.setItem('jiro-world-seen', '1'); } catch { /* optional */ }
    hint.classList.add('is-on');
  }

  // ───────── frame loop
  const clock = new THREE.Clock(); let camX = 0, camZ = 0, camDist = 3, camLookX = 0, camLookZ = 0, camSway = 0; const camLook = new THREE.Vector3();
  let raf = 0, hidden = false;
  let stuck = 0, lastD = 0;
  const frame = () => {
    raf = requestAnimationFrame(frame);
    if (hidden || !room) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    level = damp(level, levelGoal, 1.6, dt); applyLight();
    if (room.door?.glow) { /* door light is driven by the door itself */ }
    for (let i = timers.length - 1; i >= 0; i--) { timers[i].t -= dt; if (timers[i].t <= 0) { const r = timers[i].r; timers.splice(i, 1); r(); } }

    // movement: WASD / arrows (A D along the room, W S into / out of it), shift runs; auto-walk to a target
    let ix = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    let iz = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight');
    let want = 0;
    if (!locked && (ix || iz)) { target = null; arrive = null; }
    if (target) {
      const dx = target.x - pos.x, dz = target.z - pos.z, d = Math.hypot(dx, dz);
      stuck = d < lastD - 0.002 ? 0 : stuck + dt; lastD = d;
      if (d < 0.08 || stuck > 1.4) { if (stuck > 1.4) { pos.x = target.x; pos.z = target.z; } stuck = 0; const r = arrive; target = null; arrive = null; r?.(); }
      else { ix = dx / d; iz = dz / d; want = WORLD.move.walk; }
    } else if (!locked && (ix || iz)) { const l = Math.hypot(ix, iz); ix /= l; iz /= l; want = run ? WORLD.move.run : WORLD.move.walk; }
    if (rig.busy()) want = 0;
    speed = damp(speed, want, 10, dt);
    if (want > 0) faceGoal = null;
    if (faceGoal !== null) { yaw += angleDiff(yaw, faceGoal) * (1 - Math.exp(-7 * dt)); if (Math.abs(angleDiff(yaw, faceGoal)) < 0.02) faceGoal = null; }
    if (want > 0 && (ix || iz)) { const ty = Math.atan2(ix, iz); yaw += angleDiff(yaw, ty) * (1 - Math.exp(-WORLD.move.turn * dt)); }
    if (speed > 0.02) move(ix * speed * dt, iz * speed * dt);
    rig.root.position.y = 0; rig.root.rotation.y = yaw;
    rig.play(speed > 0.15 ? (speed > WORLD.move.walk * 1.4 ? 'run' : 'walk') : 'idle');
    rig.update(dt, speed);

    key.position.set(pos.x - 3, 5, pos.z + 5); key.target.position.set(pos.x, 0, pos.z); rim.position.set(pos.x + 4, 3, pos.z - 5);
    // the lamp light follows the lamp
    const lp = lampWorld(); lampLight.position.set(lp.x, lp.y + (holding ? 0.35 : 0.42), lp.z);

    // camera: eye level, third person, follows sideways, drifts with the mouse, breathes with movement
    const C = { ...WORLD.camera, ...WORLD.camera[sceneId] }, nearSpot = nearest();
    if (Math.abs(camera.fov - C.fov) > 0.01) { camera.fov = damp(camera.fov, C.fov, 2, dt); camera.updateProjectionMatrix(); }
    const wantDist = C.distance + (speed > 0.15 ? C.zoomMoving * Math.min(1, speed / WORLD.move.run * 1.6) : 0) - (nearSpot && !locked ? C.zoomNear : 0) - camPush * 0.9;
    camDist = damp(camDist, wantDist, 2.2, dt);
    camSway = damp(camSway, ptr.x * C.sway, 2, dt);
    if (sceneId === 'room') {   // the wide room: the camera slides sideways with the character
      camX = clamp(damp(camX, camHold ?? pos.x * C.follow, C.damping, dt), room.bounds.min.x + C.margin, room.bounds.max.x - C.margin);
      camLookX = damp(camLookX, pos.x + Math.sin(yaw) * C.lookAhead * Math.min(1, speed), 2.4, dt);
      camera.position.set(camX + camSway, C.eye + ptr.y * -0.04, pos.z * 0.5 + camDist);
      camLook.set(camLookX * 0.7 + camX * 0.3, C.eye - 0.2 - camPush * 0.1, pos.z * 0.5);
    } else {                    // the hall: the camera stays behind the character, looking down the hall
      camX = clamp(damp(camX, pos.x * C.follow, C.damping, dt), room.bounds.min.x * 0.6, room.bounds.max.x * 0.6);
      camZ = damp(camZ, pos.z, C.damping, dt);
      camLookZ = damp(camLookZ, pos.z - C.lookAhead * (0.45 + 0.55 * Math.min(1, speed)), 2.4, dt);
      camera.position.set(camX + camSway, C.eye + ptr.y * -0.04, Math.min(camZ + camDist, room.bounds.max.z + C.margin));
      camLook.set(camX * 0.5 + pos.x * 0.5, C.eye - 0.25 - camPush * 0.12, camLookZ);
    }
    camera.lookAt(camLook);

    // spots: glow near, highlight under the pointer, labels follow
    hover = locked ? null : pick();
    host.style.cursor = hover ? 'pointer' : '';
    const t = clock.elapsedTime;
    for (const s of spots) {
      if (s.done) continue;
      const near = floorDist(pos, s.stand) < WORLD.interactRange * 0.9 || s === hover;
      s.glow = damp(s.glow, near && level > 0.12 ? 1 : 0, 4, dt);
      (s.marker.material as THREE.SpriteMaterial).opacity = s.glow * (0.65 + Math.sin(t * 3 + s.pos.x) * 0.2);
      s.marker.scale.setScalar(0.4 + 0.08 * Math.sin(t * 2.4 + s.pos.x) + (s === hover ? 0.1 : 0));
      const v = s.pos.clone().project(camera);
      const on = s.glow > 0.05 && v.z < 1;
      s.tag.style.opacity = String(on ? Math.min(1, s.glow) : 0);
      s.tag.style.pointerEvents = on && !locked ? 'auto' : 'none';
      s.tag.style.transform = `translate(-50%, -150%) translate(${(v.x * 0.5 + 0.5) * host.clientWidth}px, ${(-v.y * 0.5 + 0.5) * host.clientHeight - 14}px)`;
      s.tag.classList.toggle('is-hot', s === hover || s === nearSpot);
    }
    // story props: floating memories, the ringing phone, the door that starts to glow once the story is told
    for (const s of spots) if (s.kind === 'memory' && s.obj && !s.done) { s.obj.position.y = s.pos.y + Math.sin(t * 1.6 + s.n!) * 0.05; s.obj.rotation.y += dt * 0.9; s.obj.rotation.x += dt * 0.4; }
    if (room.story?.led) { const ring = story.healed && !story.answered; (room.story.led.material as THREE.MeshBasicMaterial).color.set(ring && Math.sin(t * 14) > 0 ? 0xff3b2f : ring ? 0x300a08 : 0xff7a4a); }
    if (story.healed && room.door && room.door.open < 0.05 && room.door.glow) room.door.glow.intensity = 1.6 + Math.sin(t * 1.8) * 0.5;
    // drifting dust in the light, around the character
    dust.position.set(pos.x, 0, pos.z);
    for (let i = 0; i < DUST; i++) {
      const j = i * 3; dustPos[j + 1] += dustVel[i] * dt; dustPos[j] += Math.sin(t * 0.3 + i) * 0.04 * dt;
      if (dustPos[j + 1] > 3.2) dustPos[j + 1] = 0.1;
    }
    (dust.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (dust.material as THREE.PointsMaterial).opacity = 0.18 + 0.42 * Math.min(1, level + (holding ? 0.4 : 0));
    if (composer) composer.render(dt); else renderer.render(scene, camera);
  };
  const vis = () => { hidden = document.hidden; clock.getDelta(); };
  document.addEventListener('visibilitychange', vis);
  frame();

  // start: load the hall, then the story: dark hall, the bulb, the lamp, free walking, the door, the wide room.
  // Coming back in the same visit lands in the room (the cinematic is not repeated); ?intro or coming from the opening screen plays it.
  let stage = ''; try { stage = sessionStorage.getItem('jiro-world-stage') ?? ''; } catch { /* optional */ }
  const forceIntro = qs.has('intro') || qs.get('from') === 'intro';
  const begin = async () => {
    const toRoom = !forceIntro && (stage === 'room' || reduced);
    setGoal(60); await mount(toRoom ? 'room' : 'corridor'); setGoal(86);
    camX = 0; camZ = pos.z; camLookX = pos.x; camLookZ = pos.z; faceGoal = null; yaw = toRoom ? Math.PI / 2 : Math.PI;
    camDist = (sceneId === 'room' ? WORLD.camera.room.distance : WORLD.camera.distance) + 0.4;
    try { renderer.compile(scene, camera); } catch { /* optional */ }
    setGoal(100); await loadDone;
    loading.classList.add('is-gone');
    if (toRoom) { takeLamp(); levelGoal = 1; level = 1; lampOn = 1; applyLight(); camX = pos.x; fade.classList.remove('is-on'); finishIntro(); return; }
    void getScene('room');   // warm up the room while the story plays
    void runIntro();
  };
  void begin();

  const api = {
    dispose() {
      cancelAnimationFrame(raf); ro.disconnect(); removeEventListener('keydown', kd); removeEventListener('keyup', ku); document.removeEventListener('visibilitychange', vis);
      composer?.dispose(); renderer.dispose(); scene.environment?.dispose();
    },
    debug: { pos, camera, get spots() { return spots; }, get locked() { return locked; }, get scene() { return sceneId; }, keys },
  };
  return api;
}
