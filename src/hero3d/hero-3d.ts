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
  // touch screens snap with CSS; the Works controls no longer slide up under the menu
  const page = document.createElement('style');
  page.textContent = '@media (pointer:coarse){html{scroll-snap-type:y proximity}#hero,#selected-work,#services{scroll-snap-align:start}}'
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

  type Phase = 'loading' | 'bust' | 'exit' | 'off' | 'enter' | 'idle';
  let phase: Phase = 'off', loaded = false, loading = false, full = false;
  let x = 0.7, target = 0.7, spot = 0.86, edge = 1.3, home = 'hero', age = 0, lastScroll = 0, react = (_cx: number, _cy: number) => {};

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
    let tapLeft = 0, bump = 0, head: THREE.Object3D | undefined, lookX = 0, lookY = 0, mx = 0, my = 0;
    model.traverse((o) => { if (!head && (o as THREE.Bone).isBone && /head/i.test(o.name) && !/top|end/i.test(o.name)) head = o; });
    const base = new THREE.Quaternion(), set = new THREE.Quaternion(), off = new THREE.Quaternion(), eu = new THREE.Euler();
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    react = (cx, cy) => {
      ndc.set((cx / innerWidth) * 2 - 1, 1 - (cy / innerHeight) * 2); ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObject(model, true)[0];
      if (!hit) return;
      const h = hit.point.y / HERO3D.height;
      const part = h > 0.84 ? 'head' : h > 0.62 ? 'chest' : h > 0.45 ? 'belly' : 'leg';
      const pool = taps.filter((c) => c.name.toLowerCase().includes(part));
      const c = (pool.length ? pool : taps)[Math.floor(Math.random() * (pool.length || taps.length))];
      if (c) { mixer.clipAction(c).setLoop(THREE.LoopOnce, 1); play(c); tapLeft = c.duration; } else bump = 1;
    };

    let last = performance.now(), yaw = 0, headSet = false;
    renderer.setAnimationLoop((now) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;
      const visible = on || phase === 'exit';
      canvas.style.opacity = visible && phase !== 'off' && SCENES.includes(scene3()) ? '1' : '0';
      if (!canvas.isConnected || document.hidden || !SCENES.includes(scene3())) return;
      const w = innerWidth, h = innerHeight;
      if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
        renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      }
      // framing: close-up first, afterwards always full body at SIZE of the screen with the feet on the floor line
      const bust = HERO3D.frame.top;
      const span = full ? HERO3D.height / SIZE : bust.y1 - bust.y0;
      const cy = full ? span * (FLOOR - 0.5) : (bust.y0 + bust.y1) / 2;
      camera.position.set(0, cy, span / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)); camera.lookAt(0, cy, 0);
      const width = span * camera.aspect, margin = 0.7 / width;
      const nearest = () => (x < 0.5 ? -margin : 1 + margin);
      const enter = () => {
        full = true; home = scene3(); edge = Math.random() < 0.5 ? -0.7 / (HERO3D.height / SIZE * camera.aspect) : 1 + 0.7 / (HERO3D.height / SIZE * camera.aspect);
        x = edge; spot = small ? 0.75 : home === 'services' && edge < 0.5 ? 0.14 : 0.86; target = spot; phase = 'enter';
      };
      age += dt;
      if (phase === 'bust' && (age > BUST_SECONDS || scrollY > 40)) { phase = 'exit'; target = Math.random() < 0.5 ? -margin : 1 + margin; }
      if (phase === 'idle' && (scene3() !== home || !on)) { phase = 'exit'; target = nearest(); }
      else if (phase === 'enter' && (scene3() !== home || !on)) { phase = 'exit'; target = edge; }
      else if (phase === 'exit' && full && on && scene3() === home) { phase = 'enter'; target = spot; }
      else if (phase === 'off' && on && now - lastScroll > 250) enter();

      const walking = phase === 'exit' || phase === 'enter';
      let face = 0;
      if (walking) {
        const step = (WALK_SPEED * dt) / width, gap = target - x;
        face = Math.sign(gap) * Math.PI / 2;
        if (isCosmicMotionReduced() || Math.abs(gap) <= step) { x = target; phase = phase === 'exit' ? 'off' : 'idle'; if (phase === 'off') full = true; }
        else x += Math.sign(gap) * step;
        tapLeft = 0; play(walk ?? idle);
      } else if ((tapLeft -= dt) <= 0) play(phase === 'bust' && notice && age < notice.duration ? notice : idle);
      yaw += (face + HERO3D.faceOffset - yaw) * Math.min(1, dt * 8);
      body.rotation.y = yaw; body.position.x = (x - 0.5) * width;
      bump = Math.max(0, bump - dt * 2.4); body.scale.y = 1 - Math.sin(bump * Math.PI) * 0.02;
      mixer.update(dt);
      if (head && !walking) {
        const L = HERO3D.lookAt, f = 1 - Math.exp(-L.speed * dt);
        lookX += (mx * L.yaw - lookX) * f; lookY += (my * L.pitch - lookY) * f;
        if (headSet && head.quaternion.equals(set)) head.quaternion.copy(base); else base.copy(head.quaternion);
        head.quaternion.multiply(off.setFromEuler(eu.set(lookY, lookX, 0))); set.copy(head.quaternion); headSet = true;
      }
      renderer.render(scene, camera);
    });
    addEventListener('pointermove', (e) => { mx = (e.clientX / innerWidth) * 2 - 1; my = (e.clientY / innerHeight) * 2 - 1; });
    loaded = true;
    // the close-up only plays when 3D is already on at page load, at the top of the page
    if (phase === 'off' && on && !full && scrollY < 40) { phase = 'bust'; x = small ? 0.5 : 0.7; age = 0; }
  };

  const apply = () => {
    button.setAttribute('aria-pressed', String(on));
    root.toggleAttribute('data-companion', on);
    if (on && !loaded) void load().catch(() => { root.removeAttribute('data-companion'); button.remove(); });
  };
  button.addEventListener('click', () => {
    on = !on; full = true; if (phase === 'bust') phase = 'off';
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* private mode */ }
    apply();
  });
  addEventListener('scroll', () => { lastScroll = performance.now(); }, { passive: true });
  addEventListener('pointerdown', (e) => {
    if (on && phase === 'idle' && e.button === 0 && !(e.target as Element).closest('a, button, input, textarea, select, summary, [role="button"], dialog, header, h1, h2, p, .wc')) react(e.clientX, e.clientY);
  });
  full = !on;
  apply();
}

void mountHero3D();
