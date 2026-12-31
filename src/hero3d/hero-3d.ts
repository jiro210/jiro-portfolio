import * as THREE from 'three';
import { makeLoader } from '../world/character';
import { studioEnvironment } from '../scripts/studio-env';
import { quality } from '../scripts/quality';
import { isCosmicMotionReduced } from '../scripts/cosmic-motion';
import { HERO3D } from './config';

const SECTIONS = ['hero', 'selected-work', 'services'];
const SCENES = ['hero', 'works', 'services'];
const KEY = 'jiro-hero3d';
const BUST_SECONDS = 6, FLOOR = 0.92, WALK_SPEED = 1.2;
const small = matchMedia('(max-width: 760px)').matches;
const SIZE = small ? 0.65 : 0.8;
const root = document.documentElement;
const scene3 = () => root.dataset.scene ?? 'hero';

/** One wheel gesture = one milestone. A section taller than the screen scrolls freely inside first. */
function lockSections() {
  let until = 0;
  addEventListener('wheel', (e) => {
    if (e.ctrlKey || isCosmicMotionReduced() || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if ((e.target as Element).closest?.('dialog, textarea, [data-edit-ui], .ed-ui')) return;
    const els = SECTIONS.map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    if (!els.length) return;
    const now = performance.now();
    if (now < until) { e.preventDefault(); until = Math.max(until, now + 180); return; }
    const tops = els.map((el) => el.getBoundingClientRect().top + scrollY);
    let i = 0; tops.forEach((t, n) => { if (t <= scrollY + 100) i = n; });
    const r = els[i].getBoundingClientRect(), down = e.deltaY > 0;
    if (r.height > innerHeight + 8 && (down ? r.bottom > innerHeight + 8 : r.top < -8)) return;
    const prev = r.top < -8 ? i : i - 1;
    const to = down ? tops[i + 1] : prev <= 0 ? 0 : tops[prev];
    if (to === undefined) return;
    e.preventDefault(); until = now + 900; scrollTo({ top: to, behavior: 'smooth' });
  }, { passive: false });
}

async function exists(url: string) { try { return (await fetch(url, { method: 'HEAD' })).ok; } catch { return false; } }

export async function mountHero3D() {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-hero3d-canvas]');
  const params = new URLSearchParams(location.search);
  if (!canvas || params.has('edit') || params.get('hero3d') === 'off') return;
  lockSections();
  document.body.append(canvas);
  canvas.style.zIndex = '-1';
  // touch screens snap with CSS; the Works controls no longer slide up under the menu
  const page = document.createElement('style');
  page.textContent = 'body{isolation:isolate}@media (pointer:coarse){html{scroll-snap-type:y proximity}#hero,#selected-work,#services{scroll-snap-align:start}}'
    + 'html:not([data-scene="works"]):not(.is-editing) .wc__controls{visibility:hidden}';
  document.head.append(page);
  // the Story 3D character is a stand-in for testing: never on the live site
  const live = ['jiro.id.vn', 'www.jiro.id.vn', 'jiro-portfolio.vercel.app'].includes(location.hostname);
  let src = '';
  for (const s of live ? ['/hero/hero.glb'] : ['/hero/hero.glb', '/world/story-mc.glb']) if (await exists(s)) { src = s; break; }
  if (!src) return;

  const button = document.createElement('button');
  button.type = 'button'; button.className = 'motion-toggle'; button.textContent = '3D Hero';
  document.querySelector('button[data-cosmic-motion]')?.after(button);
  const style = document.createElement('style');
  style.textContent = 'html[data-companion] .char-layer{display:none}html[data-companion] .character-stage{z-index:-1}';
  document.head.append(style);

  let saved: string | null = null;
  try { saved = localStorage.getItem(KEY); } catch { /* private mode */ }
  let on = saved ? saved === '1' : !small;

  type Step = { to?: number; speed?: number; wait?: number; pose?: 'lean' | 'clip' };
  let loaded = false, loading = false, full = !on, x = 0.7, age = 0, queue: Step[] = [];
  let react = (_cx: number, _cy: number) => {};
  const rand = (a: number, b: number) => a + Math.random() * (b - a);
  const nearOff = () => (x < 0.5 ? -0.2 : 1.2);
  const spotX = () => (small ? rand(0.55, 0.85) : Math.random() < 0.7 ? rand(0.62, 0.92) : rand(0.08, 0.92));
  const go = (to: number, speed = rand(0.6, 1.25)): Step => ({ to, speed });
  const stay = (a: number, b: number, pose?: Step['pose']): Step => ({ wait: rand(a, b), pose });
  const leave = () => { const off = nearOff(); return [go(off), stay(2, 6), go(spotX()), stay(3, 7)]; };
  /** What she feels like doing next. */
  const plan = (): Step[] => {
    const r = Math.random();
    if (small) return [stay(6, 14), go(spotX(), 0.45)];
    if (r < 0.34) return [go(spotX()), stay(4, 9)];
    if (r < 0.52) return [go(rand(0.55, 0.68), rand(0.5, 0.8)), stay(1, 2.5), go(rand(0.78, 0.92), rand(0.45, 0.9)), stay(2, 5)];
    if (r < 0.62) return [go(Math.min(0.92, Math.max(0.08, x + rand(-0.12, 0.12))), 0.4), stay(3, 7)];
    if (r < 0.72) return [go(x < 0.5 ? 0.07 : 0.93), stay(6, 11, 'lean')];
    if (r < 0.95) return [stay(6, 12, 'clip')];
    return leave(); // rarely: steps out of view for a moment
  };

  const load = async () => {
    if (loading) return; loading = true;
    const gltf = await makeLoader().loadAsync(src);
    const q = quality();
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: q.model.antialias });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.5 : q.model.dpr));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    const env = studioEnvironment();
    scene.environment = new THREE.PMREMGenerator(renderer).fromEquirectangular(env).texture; env.dispose();
    scene.environmentIntensity = 0.55;
    const key = new THREE.DirectionalLight(0xffe6cf, 2.4); key.position.set(2.2, 3.2, 3.4);
    const rim = new THREE.DirectionalLight(0x8a7bff, 2.2); rim.position.set(-3, 2.2, -2.5);
    scene.add(key, rim, new THREE.HemisphereLight(0xb9b6ff, 0x20161c, 0.55));
    const camera = new THREE.PerspectiveCamera(HERO3D.frame.fov, 1, 0.05, 60);

    const model = gltf.scene, box = new THREE.Box3().setFromObject(model);
    const k = HERO3D.height / Math.max(0.01, box.max.y - box.min.y);
    model.scale.multiplyScalar(k); model.position.y -= box.min.y * k;
    model.traverse((o) => { o.frustumCulled = false; });
    const body = new THREE.Group(); body.add(model); scene.add(body);

    const mixer = new THREE.AnimationMixer(model), clips = gltf.animations;
    const walk = clips.find((c) => /walk/i.test(c.name));
    const idle = clips.find((c) => /idle|breath|stand/i.test(c.name)) ?? clips[0];
    const notice = clips.find((c) => /notice/i.test(c.name));
    const taps = clips.filter((c) => /tap|react|touch/i.test(c.name));
    let current: THREE.AnimationAction | undefined;
    const play = (c?: THREE.AnimationClip) => {
      if (!c) return; const a = mixer.clipAction(c);
      if (a === current) return;
      a.reset().play(); if (current) { a.fadeIn(0.3); current.fadeOut(0.3); } current = a;
    };
    const extras = clips.filter((c) => /sit|think|look|stretch|cross|akimbo|lean/i.test(c.name));
    let head: THREE.Object3D | undefined, lookX = 0, lookY = 0, mx = 0, my = 0;
    model.traverse((o) => { if (!head && (o as THREE.Bone).isBone && /head/i.test(o.name) && !/top|end/i.test(o.name)) head = o; });
    const base = new THREE.Quaternion(), set = new THREE.Quaternion(), off = new THREE.Quaternion(), eu = new THREE.Euler();
    let kind = '', t = 0, dur = 0, v = 0, yaw = 0, m = 0, ow = 0, nextAct = 4, greeted = -99, seen = 0;
    let pick: THREE.AnimationClip | undefined, over: THREE.AnimationAction | undefined, last = performance.now();
    const loop = (c?: THREE.AnimationClip) => { if (!c) return; const a = mixer.clipAction(c); a.play(); return a; };
    const idleA = loop(idle), walkA = walk === idle ? undefined : loop(walk);
    const bone = (re: RegExp) => { let f: THREE.Object3D | undefined; model.traverse((o) => { if (!f && (o as THREE.Bone).isBone && re.test(o.name) && !/top|end/i.test(o.name)) f = o; }); return f; };
    const spine = bone(/spine/i), neck = bone(/neck/i);
    /** Adds a rotation on top of the clip without piling up when the mixer skips an unchanged bone. */
    const memo = new Map<THREE.Object3D, { base: THREE.Quaternion; set: THREE.Quaternion }>();
    const add = (o: THREE.Object3D | undefined, rx: number, ry: number, rz = 0) => {
      if (!o) return;
      let q = memo.get(o);
      if (!q) memo.set(o, (q = { base: o.quaternion.clone(), set: new THREE.Quaternion(9, 9, 9, 9) }));
      if (o.quaternion.equals(q.set)) o.quaternion.copy(q.base); else q.base.copy(o.quaternion);
      o.quaternion.multiply(off.setFromEuler(eu.set(rx, ry, rz))); q.set.copy(o.quaternion);
    };
    const start = (name: string, d: number) => { kind = name; t = 0; dur = d; pick = undefined; };
    /** Screen-space hit box around her: forgiving, and independent of the skinned mesh bounds. */
    const hitAt = (cx: number, cy: number) => {
      const tall = innerHeight * (full ? SIZE : 1);
      return Math.abs(cx - x * innerWidth) < tall * 0.17 && (!full || (cy > innerHeight * (FLOOR - SIZE) && cy < innerHeight * FLOOR));
    };
    react = (cx, cy) => {
      if ((kind && t < dur * 0.7) || !hitAt(cx, cy)) return;
      const moves = [['hop', 1.1], ['spin', 1.6], ['nod', 1.3], ['back', 1.4], ['bow', 1.8], ['tilt', 1.8]] as const;
      const [name, d] = moves[Math.floor(Math.random() * moves.length)];
      start(name, d);
      pick = taps[Math.floor(Math.random() * taps.length)];
      if (pick) { kind = 'clip'; dur = pick.duration; }
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) start('bow', 1.8); });
    renderer.setAnimationLoop((now) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;
      const shown = SCENES.includes(scene3()) && (on || queue.length > 0);
      canvas.style.opacity = shown ? '1' : '0';
      if (!shown || document.hidden) return;
      const w = innerWidth, h = innerHeight;
      if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
        renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      }
      const bust = HERO3D.frame.top;
      const span = full ? HERO3D.height / SIZE : bust.y1 - bust.y0;
      const cy = full ? span * (FLOOR - 0.5) : (bust.y0 + bust.y1) / 2;
      camera.position.set(0, cy, span / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)); camera.lookAt(0, cy, 0);
      const width = span * camera.aspect, still = isCosmicMotionReduced(), sec = now / 1000;
      age += dt;
      if (!full && on && age > BUST_SECONDS && !queue.length) queue = [go(1.4, 0.8)];
      if (full && on && !queue.length) queue = still ? [stay(60, 60)] : plan();

      // the viewer: pointer close to her makes her stop, turn and say hello
      const near = full && x > 0 && x < 1 && Math.abs((mx + 1) / 2 - x) < 0.13 && sec - seen < 3;
      if (near && !kind && sec - greeted > 14) { greeted = sec; start(Math.random() < 0.5 ? 'bow' : 'tilt', 1.8); }

      const step = queue[0];
      let face = 0, want = 0;
      if (kind && (t += dt) >= dur) { kind = ''; nextAct = rand(2, 6); }
      if (step?.to !== undefined) {
        const gap = step.to - x, dist = Math.abs(gap) * width;
        if (dist < 0.02 || still) {
          x = step.to; v = 0; queue.shift();
          if (!full) { full = true; x = Math.random() < 0.7 ? 1.2 : -0.2; queue = [go(spotX()), stay(3, 6)]; }
        } else if (!kind && !near) {
          face = Math.sign(gap) * Math.PI / 2;
          // turns first, then speeds up; slows down ahead of the stop; pace drifts a little
          const turned = Math.max(0, 1 - Math.abs(face + HERO3D.faceOffset - yaw) / 1.2);
          want = Math.min(step.speed! * (1 + 0.12 * Math.sin(sec * 0.9)), Math.sqrt(1.2 * dist)) * turned;
        }
      } else if (step) {
        if ((step.wait! -= dt) <= 0) queue.shift();
        if (!kind && full && !still && (nextAct -= dt) <= 0) {
          const acts = [['look', 4], ['tilt', 2.2], ['think', 3.5], ['stretch', 3], ['sway', 4], ['glance', 3]] as const;
          const [name, d] = acts[Math.floor(Math.random() * acts.length)];
          start(name, d);
        }
      }
      v += Math.max(-1.6 * dt, Math.min(0.9 * dt, want - v));
      if (v > 0.001 && step?.to !== undefined) x += Math.sign(step.to - x) * Math.min(v * dt / width, Math.abs(step.to - x));

      // idle, walk and special clips are blended by weight, never cut
      const special = kind === 'clip' ? pick : !full && notice && age < notice.duration ? notice : step?.pose === 'clip' && extras.length ? extras[Math.floor(age / 12) % extras.length] : undefined;
      if (special && over?.getClip() !== special) { over?.stop(); over = loop(special); }
      const k5 = Math.min(1, dt * 5);
      m += (Math.min(1, v / 0.45) - m) * Math.min(1, dt * 8);
      ow += ((special ? 1 : 0) - ow) * k5;
      walkA?.setEffectiveWeight(m); over?.setEffectiveWeight((1 - m) * ow); idleA?.setEffectiveWeight((1 - m) * (1 - (over ? ow : 0)));
      if (walkA) walkA.timeScale = Math.max(0.55, v / 1.1);

      const p = kind ? t / dur : 0, arc = Math.sin(p * Math.PI), e = arc * arc;
      yaw += (face + HERO3D.faceOffset + (kind === 'glance' ? e * 0.7 : 0) - yaw) * k5;
      body.rotation.y = yaw + (kind === 'spin' ? (p * p * (3 - 2 * p)) * Math.PI * 2 : 0);
      body.rotation.z += ((!want && step?.pose === 'lean' ? (x < 0.5 ? 0.09 : -0.09) : 0) - body.rotation.z) * Math.min(1, dt * 2);
      body.position.set((x - 0.5) * width + (kind === 'sway' ? Math.sin(p * Math.PI * 2) * 0.05 : 0), kind === 'hop' ? e * 0.18 : 0, kind === 'back' ? -e * 0.6 : 0);
      mixer.update(dt);
      // watches the pointer now and then, or whenever it is close
      const L = HERO3D.lookAt, f = 1 - Math.exp(-L.speed * dt), watch = !want && (near || sec % 9 < 3.5);
      lookX += ((watch ? mx * L.yaw : 0) - lookX) * f; lookY += ((watch ? my * L.pitch : 0) - lookY) * f;
      add(spine, (kind === 'bow' ? e * 0.35 : 0) - (kind === 'stretch' ? e * 0.22 : 0), lookX * 0.2 + (kind === 'look' ? Math.sin(p * Math.PI * 2) * 0.2 : 0), kind === 'sway' ? Math.sin(p * Math.PI * 2) * 0.06 : 0);
      add(neck, kind === 'think' ? e * 0.18 : 0, lookX * 0.3);
      add(head, lookY + (kind === 'nod' ? Math.sin(p * Math.PI * 4) * arc * 0.3 : 0) + (kind === 'think' ? e * 0.22 : 0) - (kind === 'stretch' ? e * 0.25 : 0),
        lookX * 0.5 + (kind === 'look' ? Math.sin(p * Math.PI * 2) * 0.6 : 0), kind === 'tilt' ? e * 0.25 : 0);
      renderer.render(scene, camera);
    });
    addEventListener('pointermove', () => { seen = performance.now() / 1000; });
    addEventListener('pointermove', (e) => { mx = (e.clientX / innerWidth) * 2 - 1; my = (e.clientY / innerHeight) * 2 - 1; root.classList.toggle('hero3d-hover', on && hitAt(e.clientX, e.clientY)); });
    loaded = true;
    if (!full && scrollY > 40) full = true;
    if (full) x = 1.2;
  };

  const apply = () => {
    button.setAttribute('aria-pressed', String(on));
    root.toggleAttribute('data-companion', on);
    if (on && !loaded) void load().catch(() => { root.removeAttribute('data-companion'); button.remove(); });
  };
  button.addEventListener('click', () => {
    on = !on; full = true; age = 0;
    queue = on ? [go(spotX())] : [go(nearOff(), 1.4)];
    if (on && x >= 0 && x <= 1) x = 1.2;
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* private mode */ }
    apply();
  });
  addEventListener('pointerdown', (e) => {
    if (on && e.button === 0 && !(e.target as Element).closest('a, button, input, textarea, select, summary, [role="button"], dialog, .wc__stage')) react(e.clientX, e.clientY);
  });
  apply();
}

void mountHero3D();
