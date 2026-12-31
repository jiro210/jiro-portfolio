import * as THREE from 'three';
import { makeLoader } from '../world/character';
import { studioEnvironment } from '../scripts/studio-env';
import { quality } from '../scripts/quality';
import { HERO3D } from './config';

type Region = 'head' | 'chest' | 'belly' | 'arm' | 'leg';
const REGION_WORDS: Record<Region, string[]> = { head: ['head'], chest: ['chest', 'body'], belly: ['belly', 'waist', 'hip'], arm: ['arm', 'hand'], leg: ['leg', 'foot', 'feet'] };
const smooth = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Mounts the 3D hero when a character file exists. Returns false (and touches nothing) when there is none. */
export async function mountHero3D(): Promise<boolean> {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-hero3d-canvas]');
  const hero = document.getElementById('hero');
  if (!canvas || !hero || new URLSearchParams(location.search).has('edit') || new URLSearchParams(location.search).get('hero3d') === 'off') return false;
  if (!('WebGLRenderingContext' in window)) return false;

  let gltf: Awaited<ReturnType<ReturnType<typeof makeLoader>['loadAsync']>> | undefined;
  const loader = makeLoader();
  for (const src of HERO3D.sources) {
    try { gltf = await loader.loadAsync(src); break; } catch { /* try the next one */ }
  }
  if (!gltf) return false;

  const q = quality();
  const small = matchMedia('(max-width: 760px)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: q.model.antialias, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q.model.dpr));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = studioEnvironment();
  scene.environment = pmrem.fromEquirectangular(envTex).texture; envTex.dispose(); scene.environmentIntensity = 0.55;
  const camera = new THREE.PerspectiveCamera(HERO3D.frame.fov, 1, 0.05, 40);

  scene.add(new THREE.HemisphereLight(0xb9b6ff, 0x20161c, 0.55));
  const key = new THREE.DirectionalLight(0xffe6cf, 2.4); key.position.set(2.2, 3.2, 3.4); scene.add(key);
  const rim = new THREE.DirectionalLight(0x8a7bff, 2.2); rim.position.set(-3, 2.2, -2.5); scene.add(rim);
  const under = new THREE.PointLight(0xff9d7a, 1.4, 6, 2); under.position.set(0.6, 0.3, 1.4); scene.add(under);

  // ───────── the character
  const model = gltf.scene;
  const box = new THREE.Box3().setFromObject(model);
  const k = HERO3D.height / Math.max(0.01, box.max.y - box.min.y);
  model.scale.multiplyScalar(k); model.position.y -= box.min.y * k;
  const holder = new THREE.Group(); holder.rotation.y = HERO3D.faceOffset; holder.add(model);
  const root = new THREE.Group(); root.add(holder); scene.add(root);
  const meshes: THREE.Mesh[] = [];
  model.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.frustumCulled = false; meshes.push(o as THREE.Mesh); } });
  // a soft contact shadow on the floor
  const sh = document.createElement('canvas'); sh.width = sh.height = 128;
  const g = sh.getContext('2d')!; const rg = g.createRadialGradient(64, 64, 4, 64, 64, 62); rg.addColorStop(0, 'rgba(0,0,0,.65)'); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sh), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.005; root.add(shadow);

  // ───────── motions: a random mix of the idle clips; reactions on click
  const mixer = new THREE.AnimationMixer(model);
  const has = (n: string, words: string[]) => words.some((w) => n.toLowerCase().includes(w));
  const clips = gltf.animations;
  let idles = clips.filter((c) => has(c.name, HERO3D.idleWords) && !has(c.name, HERO3D.reactWords));
  const reacts = clips.filter((c) => has(c.name, HERO3D.reactWords));
  if (!idles.length) idles = clips.filter((c) => !reacts.includes(c)).slice(0, 4);
  if (!idles.length && clips.length) idles = [clips[0]];
  const act = new Map<THREE.AnimationClip, THREE.AnimationAction>();
  const action = (c: THREE.AnimationClip) => { let a = act.get(c); if (!a) { a = mixer.clipAction(c); act.set(c, a); } return a; };
  let cur: THREE.AnimationAction | undefined, curClip: THREE.AnimationClip | undefined, playLeft = 0, reacting = false, lastReact: THREE.AnimationClip | undefined;
  const crossTo = (c: THREE.AnimationClip, fade: number, once = false) => {
    const next = action(c);
    next.reset(); next.enabled = true; next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); next.clampWhenFinished = false;
    next.setEffectiveWeight(1).fadeIn(fade).play();
    if (cur && cur !== next) cur.fadeOut(fade);
    cur = next; curClip = c;
  };
  const nextIdle = () => {
    if (!idles.length) return;
    const pool = idles.length > 1 ? idles.filter((c) => c !== curClip) : idles;
    const c = pool[Math.floor(Math.random() * pool.length)];
    crossTo(c, HERO3D.idle.fade);
    playLeft = Math.max(HERO3D.idle.minPlay, c.duration * Math.ceil(HERO3D.idle.minPlay / Math.max(0.5, c.duration)));
  };
  mixer.addEventListener('finished', () => { if (reacting) { reacting = false; nextIdle(); } });
  nextIdle();

  // procedural fallback when the file has no reaction clip: a little squash-and-bounce
  let bump = 0;
  const react = (region: Region) => {
    const words = REGION_WORDS[region];
    const specific = reacts.filter((c) => words.some((w) => c.name.toLowerCase().includes(w)));
    const pool = specific.length ? specific : reacts.filter((c) => !Object.values(REGION_WORDS).flat().some((w) => c.name.toLowerCase().includes(w)));
    const list = pool.length ? pool : reacts;
    if (!list.length) { bump = 1; return; }
    const c = list.length > 1 ? list.filter((x) => x !== lastReact)[Math.floor(Math.random() * (list.length - 1))] ?? list[0] : list[0];
    lastReact = c; reacting = true; crossTo(c, 0.22, true);
  };

  // the head follows the mouse a little
  let head: THREE.Object3D | undefined;
  model.traverse((o) => { if (!head && /head/i.test(o.name) && !/headtop|end|nub/i.test(o.name) && (o as THREE.Bone).isBone) head = o; });
  const headSet = new THREE.Quaternion(), headBase = new THREE.Quaternion(), headOff = new THREE.Quaternion(), euler = new THREE.Euler();
  let headHas = false;
  let lookX = 0, lookY = 0, mx = 0, my = 0;

  // ───────── framing: from the chest up, then scrolling down shows the whole body
  let progress = 0, shown = 0, w = 1, h = 1;
  const heroPx = () => Math.max(1, innerHeight * HERO3D.scrollScreens);
  const resize = () => {
    w = canvas.clientWidth || innerWidth; h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize); resize();
  const place = (p: number) => {
    const e = smooth(p), F = HERO3D.frame;
    const y0 = lerp(F.top.y0, F.full.y0, e), y1 = lerp(F.top.y1, F.full.y1, e), yaw = lerp(F.top.yaw, F.full.yaw, e);
    const vis = y1 - y0, fov = THREE.MathUtils.degToRad(camera.fov);
    // fit the height, and never let it get wider than the screen allows
    let dist = vis / 2 / Math.tan(fov / 2);
    const cy = (y0 + y1) / 2;
    camera.position.set(Math.sin(yaw) * dist, cy, Math.cos(yaw) * dist); camera.lookAt(0, cy, 0);
    const sx = small ? 0 : HERO3D.shiftX;
    camera.setViewOffset(w, h, -sx * w, 0, w, h);
  };

  // ───────── clicking the character (Honkai-style): where you touch decides which motion plays
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const regionAt = (cx: number, cy: number): Region | null => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -(((cy - r.top) / r.height) * 2 - 1));
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(meshes, false)[0];
    if (!hit) return null;
    const p = root.worldToLocal(hit.point.clone()), t = p.y / HERO3D.height;
    if (t > 0.84) return 'head';
    if (Math.abs(p.x) > 0.2 && t > 0.42 && t < 0.84) return 'arm';
    if (t > 0.62) return 'chest';
    if (t > 0.45) return 'belly';
    return 'leg';
  };
  const active = () => document.documentElement.dataset.scene === 'hero' && shown > 0.5 && !document.querySelector('dialog[open]');
  const interactive = 'a, button, input, textarea, select, summary, [role="button"], dialog, .nav-tools, header';
  addEventListener('pointerdown', (e) => {
    if (!active() || e.button !== 0 || (e.target as Element)?.closest?.(interactive)) return;
    const reg = regionAt(e.clientX, e.clientY);
    if (reg) { react(reg); api.last = reg; }
  });
  let hoverT = 0;
  addEventListener('pointermove', (e) => {
    mx = (e.clientX / innerWidth) * 2 - 1; my = (e.clientY / innerHeight) * 2 - 1;
    const now = performance.now(); if (now - hoverT < 90 || !active()) return; hoverT = now;
    const over = !(e.target as Element)?.closest?.(interactive) && !!regionAt(e.clientX, e.clientY);
    document.documentElement.classList.toggle('hero3d-hover', over);
  });

  // ───────── loop: only draws while the hero is the page on screen
  const api = { last: '' as string, clips: clips.map((c) => c.name), get progress() { return progress; }, get shown() { return shown; }, get region() { return regionAt; }, react, get playing() { return curClip?.name ?? ''; }, camera, root };
  (window as unknown as { __hero3d: typeof api }).__hero3d = api;
  let t0 = performance.now(), raf = 0, running = false;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - t0) / 1000); t0 = now;
    if (document.documentElement.classList.contains('ed-stage-open')) return;   // hidden under the editor's 3D stage
    const inHero = document.documentElement.dataset.scene === 'hero';
    shown += ((inHero ? 1 : 0) - shown) * Math.min(1, dt * 7);
    canvas.style.opacity = shown < 0.01 ? '0' : shown.toFixed(3);
    if (shown < 0.01) return;
    const target = Math.min(1, Math.max(0, scrollY / heroPx()));
    progress += (target - progress) * Math.min(1, dt * 6);
    // idle mix
    if (!reacting) { playLeft -= dt; if (playLeft <= 0 && idles.length > 1) nextIdle(); }
    mixer.update(dt);
    // squash-and-bounce fallback
    bump = Math.max(0, bump - dt * 2.4);
    const sq = Math.sin((1 - bump) * Math.PI * 2.4) * bump * 0.025;
    root.scale.set(1 + sq, 1 - sq * 1.2, 1 + sq);
    // the head follows the mouse
    if (head) {
      const L = HERO3D.lookAt, f = 1 - Math.exp(-L.speed * dt);
      lookX += (mx * L.yaw - lookX) * f; lookY += (my * L.pitch - lookY) * f;
      // the mixer rewrites animated bones every frame; a bone it does not animate still holds our last offset, so go back to its own pose first
      if (headHas && head.quaternion.equals(headSet)) head.quaternion.copy(headBase); else headBase.copy(head.quaternion);
      euler.set(lookY, lookX, 0); headOff.setFromEuler(euler);
      head.quaternion.multiply(headOff); headSet.copy(head.quaternion); headHas = true;
    }
    place(progress);
    renderer.render(scene, camera);
  };
  const start = () => { if (!running) { running = true; t0 = performance.now(); raf = requestAnimationFrame(frame); } };
  const stop = () => { running = false; cancelAnimationFrame(raf); };
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  document.documentElement.dataset.hero3d = 'on';
  document.documentElement.style.setProperty('--hero3d-screens', String(HERO3D.scrollScreens));
  start();
  return true;
}

void mountHero3D();
