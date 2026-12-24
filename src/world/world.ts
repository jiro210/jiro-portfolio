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
import { placeholderRoom, type RoomData } from './placeholder';

type Spot = { id: string; label: string; href: string; pos: THREE.Vector3; stand: THREE.Vector3; marker: THREE.Sprite; hit: THREE.Mesh; tag: HTMLElement; glow: number };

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
  const vi = document.documentElement.lang === 'vi' || new URLSearchParams(location.search).get('lang') === 'vi';
  const nav = new URLSearchParams(location.search).get('nav') !== '0';
  const $ = <T extends HTMLElement>(s: string) => host.querySelector<T>(s)!;
  const hint = $('[data-w-hint]'), fade = $('[data-w-fade]'), skipBtn = $('[data-w-skip]'), loading = $('[data-w-loading]'), tags = $('[data-w-tags]'), toast = $('[data-w-toast]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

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
  scene.fog = new THREE.FogExp2(0x05050a, 0.028);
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
  let level = 0;            // how much of the room is lit (the intro raises it)
  let lampOn = 0;           // 0..1 how bright the bulb is
  const applyLight = () => {
    hemi.intensity = 0.5 * level; key.intensity = 1.7 * level; rim.intensity = 1.1 * level; scene.environmentIntensity = 0.45 * level;
    lampLight.intensity = WORLD.light.lampIntensity * lampOn;
  };

  // ───────── room and character (your own files if they exist, otherwise the stand-ins)
  const room: RoomData = (await loadRoom()) ?? placeholderRoom();
  scene.add(room.group);
  const rig: Rig = (await loadCharacter()) ?? placeholderCharacter();
  scene.add(rig.root);
  rig.root.position.copy(room.spawn);
  const bulbMat = room.bulb?.material as THREE.MeshStandardMaterial | undefined;
  if (bulbMat && 'emissive' in bulbMat) { bulbMat.emissive = new THREE.Color(WORLD.light.lampColor); bulbMat.emissiveIntensity = 0; }

  // ───────── interactive spots
  const tex = markerTexture();
  const spots: Spot[] = [];
  for (const [id, pos] of room.hotspots) {
    const def = (WORLD.hotspots as Record<string, (typeof WORLD.hotspots)[HotspotId]>)[id];
    if (!def) continue;
    const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    marker.position.copy(pos); marker.scale.setScalar(0.5); marker.renderOrder = 10;
    const hit = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.copy(pos);
    const tag = document.createElement('button'); tag.type = 'button'; tag.className = 'w-tag'; tag.textContent = vi ? def.label.vi : def.label.en; tags.append(tag);
    scene.add(marker, hit);
    spots.push({ id, label: tag.textContent, href: def.href, pos: pos.clone(), stand: room.stands.get(id)!.clone(), marker, hit, tag, glow: 0 });
  }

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
  const pos = rig.root.position;
  let yaw = 0, speed = 0, locked = true, target: THREE.Vector3 | null = null, arrive: (() => void) | null = null;
  const timers: { t: number; r: () => void }[] = [];
  const sleep = (s: number) => new Promise<void>((r) => timers.push({ t: s, r }));
  const controllable = () => !locked && !target;
  const floorDist = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
  const nearest = () => { let best: Spot | null = null, bd = WORLD.interactRange; for (const s of spots) { const d = floorDist(pos, s.pos); if (d < bd) { bd = d; best = s; } } return best; };
  const walkTo = (p: THREE.Vector3) => new Promise<void>((r) => { target = p.clone(); arrive = r; });
  const face = (p: THREE.Vector3) => { yaw = Math.atan2(p.x - pos.x, p.z - pos.z); };
  const blocked = (x: number, z: number) => {
    const r = WORLD.move.radius;
    for (const b of room.colliders) if (x > b.min.x - r && x < b.max.x + r && z > b.min.z - r && z < b.max.z + r && b.max.y > 0.1 && b.min.y < 1.4) return true;
    return false;
  };
  const move = (dx: number, dz: number) => {
    const b = room.bounds, nx = clamp(pos.x + dx, b.min.x, b.max.x), nz = clamp(pos.z + dz, b.min.z, b.max.z);
    if (!blocked(nx, pos.z)) pos.x = nx;
    if (!blocked(pos.x, nz)) pos.z = nz;
  };

  async function activate(s: Spot) {
    if (locked) return; locked = true; hint.classList.remove('is-on');
    if (floorDist(pos, s.pos) > WORLD.interactRange || floorDist(pos, s.stand) > WORLD.interactRange) await walkTo(s.stand);
    face(s.pos); rig.play('interact'); await sleep(0.8);
    fade.classList.add('is-on'); await sleep(0.55);
    if (nav) location.assign(s.href);
    else { toast.textContent = `→ ${s.href}  (nav=0)`; toast.classList.add('is-on'); fade.classList.remove('is-on'); await sleep(1.6); toast.classList.remove('is-on'); locked = false; hint.classList.add('is-on'); }
  }

  // ───────── the intro: dark room, the bulb lights, the character walks to it and takes the lamp
  const lampWorld = () => room.lamp.getWorldPosition(new THREE.Vector3());
  let holding = false, camPush = 0;
  const takeLamp = () => {
    if (holding) return; holding = true;
    rig.hand.attach(room.lamp); room.lamp.position.set(0, 0.02, 0.06); room.lamp.rotation.set(0, 0, 0);
  };
  const settled = () => { level = 1; lampOn = 1; if (bulbMat) bulbMat.emissiveIntensity = 3.2; applyLight(); };
  let intro = 0;   // bumped when finished or skipped so the script stops
  async function runIntro() {
    const id = ++intro;
    const alive = () => id === intro;
    fade.classList.remove('is-on'); loading.classList.add('is-gone');
    await sleep(1.0); if (!alive()) return;
    for (const [on, wait] of [[1, 0.09], [0, 0.12], [1, 0.07], [0.3, 0.1], [1, 0.0]] as const) { lampOn = on; if (bulbMat) bulbMat.emissiveIntensity = 3.2 * on; applyLight(); await sleep(wait); if (!alive()) return; }
    await sleep(0.5); if (!alive()) return;
    const t0 = performance.now(); const ramp = () => { level = clamp((performance.now() - t0) / 1900, 0, 1); applyLight(); if (level < 1 && alive()) requestAnimationFrame(ramp); }; ramp();
    await sleep(0.6); if (!alive()) return;
    const lp = lampWorld(); const stand = new THREE.Vector3(lp.x + 0.1, 0, lp.z + 0.75);
    await walkTo(stand); if (!alive()) return;
    face(lp); camPush = 1; rig.play('interact'); await sleep(0.55); if (!alive()) return;
    takeLamp(); await sleep(0.9); if (!alive()) return;
    camPush = 0; finishIntro();
  }
  function finishIntro() {
    intro++; settled(); takeLamp(); target = null; arrive = null; camPush = 0; locked = false; skipBtn.classList.add('is-gone');
    try { sessionStorage.setItem('jiro-world-seen', '1'); } catch { /* optional */ }
    hint.classList.add('is-on');
  }
  skipBtn.addEventListener('click', () => { const lp = lampWorld(); pos.set(lp.x + 0.1, 0, lp.z + 0.75); face(lp); fade.classList.remove('is-on'); loading.classList.add('is-gone'); finishIntro(); });

  // ───────── frame loop
  const clock = new THREE.Clock(); const camLook = new THREE.Vector3(); let camX = pos.x, camDist: number = WORLD.camera.distance, camLookX = pos.x, camSway = 0;
  camera.position.set(camX, WORLD.camera.eye, pos.z + camDist);
  let raf = 0, hidden = false;
  const frame = () => {
    raf = requestAnimationFrame(frame);
    if (hidden) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    for (let i = timers.length - 1; i >= 0; i--) { timers[i].t -= dt; if (timers[i].t <= 0) { const r = timers[i].r; timers.splice(i, 1); r(); } }

    // movement: WASD / arrows (A D along the room, W S into / out of it), shift runs; auto-walk to a target
    let ix = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    let iz = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight');
    let want = 0;
    if (!locked && (ix || iz)) { target = null; arrive = null; }
    if (target) {
      const dx = target.x - pos.x, dz = target.z - pos.z, d = Math.hypot(dx, dz);
      if (d < 0.08) { const r = arrive; target = null; arrive = null; r?.(); }
      else { ix = dx / d; iz = dz / d; want = WORLD.move.walk; }
    } else if (!locked && (ix || iz)) { const l = Math.hypot(ix, iz); ix /= l; iz /= l; want = run ? WORLD.move.run : WORLD.move.walk; }
    if (rig.busy()) want = 0;
    speed = damp(speed, want, 10, dt);
    if (want > 0 && (ix || iz)) { const ty = Math.atan2(ix, iz); yaw += angleDiff(yaw, ty) * (1 - Math.exp(-WORLD.move.turn * dt)); }
    if (speed > 0.02) move(ix * speed * dt, iz * speed * dt);
    rig.root.position.y = 0; rig.root.rotation.y = yaw;
    rig.play(speed > 0.15 ? (speed > WORLD.move.walk * 1.4 ? 'run' : 'walk') : 'idle');
    rig.update(dt, speed);

    // the lamp light follows the lamp
    const lp = lampWorld(); lampLight.position.set(lp.x, lp.y + (holding ? 0.35 : 0.42), lp.z);
    if (lampOn > 0 && !intro) applyLight();

    // camera: eye level, third person, follows sideways, drifts with the mouse, breathes with movement
    const C = WORLD.camera, nearSpot = nearest();
    camX = damp(camX, pos.x * C.follow + (1 - C.follow) * 0, C.damping, dt);
    const reach = room.bounds.max.x - 3.4; camX = clamp(camX, room.bounds.min.x + 3.4 > reach ? 0 : room.bounds.min.x + 3.4, reach < room.bounds.min.x + 3.4 ? 0 : reach);
    const wantDist = C.distance + (speed > 0.15 ? C.zoomMoving * Math.min(1, speed / WORLD.move.run * 1.6) : 0) - (nearSpot && !locked ? C.zoomNear : 0) - camPush * 1.3;
    camDist = damp(camDist, wantDist, 2.2, dt);
    camSway = damp(camSway, ptr.x * C.sway, 2, dt);
    camLookX = damp(camLookX, pos.x + Math.sin(yaw) * C.lookAhead * Math.min(1, speed), 2.4, dt);
    camera.position.set(camX + camSway, C.eye + ptr.y * -0.04, pos.z * 0.35 + camDist);
    camLook.set(camLookX * 0.6 + camX * 0.4, C.eye - 0.12 - camPush * 0.12, pos.z * 0.35);
    camera.lookAt(camLook);

    // spots: glow near, highlight under the pointer, labels follow
    hover = locked ? null : pick();
    host.style.cursor = hover ? 'pointer' : '';
    const t = clock.elapsedTime;
    for (const s of spots) {
      const near = floorDist(pos, s.pos) < WORLD.interactRange * 1.6 || s === hover;
      s.glow = damp(s.glow, near && level > 0.6 ? 1 : 0, 4, dt);
      (s.marker.material as THREE.SpriteMaterial).opacity = s.glow * (0.65 + Math.sin(t * 3 + s.pos.x) * 0.2);
      s.marker.scale.setScalar(0.4 + 0.08 * Math.sin(t * 2.4 + s.pos.x) + (s === hover ? 0.1 : 0));
      const v = s.pos.clone().project(camera);
      const on = s.glow > 0.05 && v.z < 1;
      s.tag.style.opacity = String(on ? Math.min(1, s.glow) : 0);
      s.tag.style.pointerEvents = on && !locked ? 'auto' : 'none';
      s.tag.style.transform = `translate(-50%, -150%) translate(${(v.x * 0.5 + 0.5) * host.clientWidth}px, ${(-v.y * 0.5 + 0.5) * host.clientHeight - 14}px)`;
      s.tag.classList.toggle('is-hot', s === hover || s === nearSpot);
    }
    if (composer) composer.render(dt); else renderer.render(scene, camera);
  };
  const vis = () => { hidden = document.hidden; clock.getDelta(); };
  document.addEventListener('visibilitychange', vis);
  frame();

  // start: optional intro video, then the in-room intro (or straight in when it has been seen / motion is reduced)
  let seen = false; try { seen = sessionStorage.getItem('jiro-world-seen') === '1'; } catch { /* optional */ }
  const begin = () => { if (reduced || (seen && !new URLSearchParams(location.search).has('intro'))) { const lp = lampWorld(); pos.set(lp.x + 0.1, 0, lp.z + 0.75); loading.classList.add('is-gone'); fade.classList.remove('is-on'); finishIntro(); } else void runIntro(); };
  if (WORLD.introVideo && !seen) {
    const v = document.createElement('video'); v.className = 'w-video'; v.src = WORLD.introVideo; v.muted = true; v.playsInline = true; v.autoplay = true;
    host.append(v); const done = () => { v.remove(); begin(); }; v.addEventListener('ended', done); v.addEventListener('error', done); v.play().catch(done);
  } else begin();

  const api = {
    dispose() {
      cancelAnimationFrame(raf); ro.disconnect(); removeEventListener('keydown', kd); removeEventListener('keyup', ku); document.removeEventListener('visibilitychange', vis);
      composer?.dispose(); renderer.dispose(); scene.environment?.dispose();
    },
    debug: { pos, camera, spots, get locked() { return locked; }, keys },
  };
  return api;
}
