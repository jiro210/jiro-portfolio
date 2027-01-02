/**
 * Full-screen background of the Home page. One canvas behind the whole document, outside <main>,
 * so that later camera angles for other pages can reuse the same world.
 */
import { isCosmicMotionReduced } from '../cosmic-motion';
import { subscribe, poke } from '../clock';
import { onPerfChange, watchContext } from '../perf';
import { quality } from '../quality';

const root = document.documentElement;
const isHome = () => /^\/(vi\/?)?$/.test(location.pathname);

let started = false;

async function build(host: HTMLElement, canvas: HTMLCanvasElement) {
  const [THREE, post, { REF }, rocks, mat, { AtmosphereEffect }] = await Promise.all([
    import('three'), import('postprocessing'), import('./layout'), import('./rocks'), import('./materials'), import('./atmosphere'),
  ]);
  const full = quality().id === 'full';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, depth: false, powerPreference: 'high-performance' });
  // colours are authored in display space
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const baseDpr = full ? Math.min(devicePixelRatio || 1, 1.5) : 1;
  let dpr = baseDpr;
  watchContext(canvas, true);

  const shared = {
    uRock: { value: null as import('three').Texture | null },
    uNoise: { value: null as import('three').Texture | null },
    uReflect: { value: null as import('three').Texture | null },
    uRes: { value: new THREE.Vector2(1, 1) },
    uMirror: { value: 0 },
    uTime: { value: 0 },
  };
  shared.uRock.value = mat.rockTexture(THREE, renderer, full ? 1024 : 512).texture;
  shared.uNoise.value = mat.noiseTexture(THREE, renderer).texture;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 240);
  const stone = mat.stoneMaterial(THREE, shared);
  const set = rocks.rockMesh(THREE, stone, full ? 7 : 12);
  // the reflection is soft and half size: a much lighter copy of the set, upside down, is enough
  const reflected = rocks.rockMesh(THREE, stone, 16);
  reflected.scale.y = -1;
  reflected.visible = false;
  const floor = mat.floorMesh(THREE, shared);
  scene.add(set, reflected, floor);

  const mirror = new THREE.WebGLRenderTarget(2, 2, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  shared.uReflect.value = mirror.texture;

  const composer = new post.EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: full ? 4 : 0 });
  const air = new AtmosphereEffect(shared.uNoise.value);
  const effects: import('postprocessing').Effect[] = [air];
  if (full) effects.push(new post.BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.42, luminanceSmoothing: 0.2, intensity: 0.55, radius: 0.72 }));
  composer.addPass(new post.RenderPass(scene, camera));
  const grade = new post.EffectPass(camera, ...effects);
  grade.dithering = true;
  composer.addPass(grade);

  const dustScale = { value: 1000 };
  const dust = new THREE.Scene();
  dust.add(mat.dustPoints(THREE, shared, full ? 320 : 160, dustScale));

  let time = 6;
  let pointerX = 0, pointerY = 0, easeX = 0, easeY = 0;
  let drawn = false;
  const size = new THREE.Vector2();

  /** Frames the reference picture like `background-size: cover`; tall screens step back and centre on the tower. */
  const frame = (width: number, height: number) => {
    const portrait = width / height < 0.95;
    const scale = Math.min(Math.max(width / REF.w, height / REF.h), width / 660);
    const vw = width / scale, vh = height / scale;
    const cx = portrait ? 622 : REF.cx;
    const top = portrait ? REF.horizon - vh * 0.64 : (REF.h - vh) / 2;
    const k = camera.near / REF.f;
    camera.projectionMatrix.makePerspective((cx - vw / 2 - REF.cx) * k, (cx + vw / 2 - REF.cx) * k, (REF.horizon - top) * k, (REF.horizon - top - vh) * k, camera.near, camera.far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    dustScale.value = REF.f * scale * dpr;
  };

  const render = (since = 16.7) => {
    const still = isCosmicMotionReduced();
    const k = Math.min(1, 1 - Math.pow(0.96, since / 16.7));
    easeX += ((still ? 0 : pointerX) - easeX) * (still ? 1 : k);
    easeY += ((still ? 0 : pointerY) - easeY) * (still ? 1 : k);
    // a slow dolly: sideways, in and out, and a breath up and down
    const drift = (period: number, phase = 0) => (still ? 0 : Math.sin(time * (Math.PI * 2 / period) + phase));
    camera.position.set(drift(34) * 0.55 + easeX * 0.34, REF.eye + drift(23, 1) * 0.12 - easeY * 0.14, drift(44, -0.9) * 1.05);
    camera.updateMatrixWorld();
    shared.uTime.value = time;
    air.sync(camera, time);

    // the floor's reflection: the same set, upside down
    floor.visible = set.visible = false;
    reflected.visible = true;
    shared.uMirror.value = 1;
    renderer.setRenderTarget(mirror);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.setClearColor(0x000000, 1);
    shared.uMirror.value = 0;
    reflected.visible = false;
    floor.visible = set.visible = true;

    composer.render();
    renderer.autoClear = false;
    renderer.render(dust, camera);
    renderer.autoClear = true;
    drawn = true;
  };

  const resize = () => {
    const width = host.clientWidth, height = host.clientHeight;
    if (!width || !height) return;   // hidden on other pages
    renderer.setPixelRatio(dpr);
    composer.setSize(width, height, false);
    renderer.getDrawingBufferSize(size);
    shared.uRes.value.copy(size);
    const share = full ? 0.5 : 0.35;
    mirror.setSize(Math.max(2, Math.round(size.x * share)), Math.max(2, Math.round(size.y * share)));
    frame(width, height);
    render();
  };

  let pace = 33;
  const clock = subscribe((_now, since) => {
    if (!isHome() || root.classList.contains('ed-stage-open') || (drawn && root.dataset.intro === 'on')) return;
    if (!isCosmicMotionReduced() && Number.isFinite(since)) time += Math.min(since, 100) / 1000;
    render(Number.isFinite(since) ? since : 16.7);
  }, () => pace);

  onPerfChange((level) => {
    dpr = Math.min(baseDpr, level >= 2 ? 0.7 : 1);
    pace = level >= 2 ? 50 : 33;
    resize();
    poke();
  });

  if (matchMedia('(pointer: fine)').matches) {
    addEventListener('pointermove', (event) => {
      pointerX = (event.clientX / innerWidth) * 2 - 1;
      pointerY = (event.clientY / innerHeight) * 2 - 1;
    }, { passive: true });
  }
  new ResizeObserver(resize).observe(host);
  addEventListener('portfolio:chapter', () => { if (isHome()) clock.wake(); else clock.sleep(); });
  resize();
  host.classList.add('is-ready');
}

function sync() {
  const host = document.querySelector<HTMLElement>('[data-sanctuary]');
  if (!host) return;
  const active = isHome();
  root.toggleAttribute('data-sanctuary-on', active);
  if (!active || started) return;
  const canvas = host.querySelector('canvas');
  if (!canvas || !('WebGLRenderingContext' in window)) return;   // the CSS gradient stays as the fallback
  started = true;
  build(host, canvas).catch((error) => console.warn('Background unavailable:', error));
}

addEventListener('portfolio:chapter', () => setTimeout(sync));
addEventListener('popstate', () => setTimeout(sync));
sync();
