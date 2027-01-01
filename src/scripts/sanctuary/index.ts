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

const SHOTS = {
  wide:     { position: [0, 2.2, 11.5], target: [1.4, 3, -4], fov: 42, shaftShift: 0 },
  portrait: { position: [0.6, 2.4, 13.5], target: [1.0, 3.4, -4], fov: 54, shaftShift: -3.2 },
} as const;

let started = false;

async function build(host: HTMLElement, canvas: HTMLCanvasElement) {
  const [THREE, world] = await Promise.all([import('three'), import('./build')]);
  const full = quality().id === 'full';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: full, powerPreference: 'low-power' });
  const baseDpr = full ? Math.min(devicePixelRatio || 1, 1.75) : 1;
  const uniforms = { uTime: { value: 0 }, uDpr: { value: baseDpr }, uScale: { value: 1000 } };
  renderer.setPixelRatio(baseDpr);
  watchContext(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 90);
  const slabs = world.slabGeometry(THREE);
  const reflection = new THREE.Mesh(slabs, world.slabMaterial(THREE, true));
  reflection.scale.y = -1;
  const shafts = world.shaftGroup(THREE, uniforms);
  const fog = world.fogGroup(THREE, uniforms);
  scene.add(
    world.skyMesh(THREE),
    reflection,
    world.floorMesh(THREE, uniforms),
    new THREE.Mesh(slabs, world.slabMaterial(THREE, false)),
    fog,
    shafts,
    world.dustPoints(THREE, uniforms, full ? 320 : 160),
  );

  let shot: (typeof SHOTS)[keyof typeof SHOTS] = SHOTS.wide;
  let time = 4;
  let pointerX = 0, pointerY = 0, yaw = 0, pitch = 0;
  let drawn = false;
  const target = new THREE.Vector3(), offset = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3();

  const render = (since = 16.7) => {
    const still = isCosmicMotionReduced();
    const k = Math.min(1, 1 - Math.pow(0.95, since / 16.7));
    yaw += ((still ? 0 : pointerX) - yaw) * (still ? 1 : k);
    pitch += ((still ? 0 : pointerY) - pitch) * (still ? 1 : k);
    uniforms.uTime.value = time;
    const driftX = still ? 0 : Math.sin(time * (Math.PI * 2 / 16)) * 0.18;
    const driftY = still ? 0 : Math.sin(time * (Math.PI * 2 / 14) + 1) * 0.08;
    target.fromArray(shot.target);
    offset.fromArray(shot.position).sub(target);
    const angle = THREE.MathUtils.degToRad(2.5);
    offset.applyAxisAngle(up, -yaw * angle);
    offset.applyAxisAngle(side.crossVectors(up, offset).normalize(), -pitch * angle * 0.5);
    camera.position.copy(target).add(offset);
    camera.position.x += driftX;
    camera.position.y += driftY;
    camera.lookAt(target);
    renderer.render(scene, camera);
    drawn = true;
  };

  const resize = () => {
    const width = Math.max(1, host.clientWidth), height = Math.max(1, host.clientHeight);
    shot = width / height < 0.9 ? SHOTS.portrait : SHOTS.wide;
    camera.aspect = width / height;
    camera.fov = shot.fov;
    camera.updateProjectionMatrix();
    shafts.position.x = shot.shaftShift;
    uniforms.uScale.value = height / (2 * Math.tan(THREE.MathUtils.degToRad(shot.fov) / 2));
    renderer.setSize(width, height, false);
    render();
  };

  let pace = 33;
  const clock = subscribe((_now, since) => {
    if (!isHome() || root.classList.contains('ed-stage-open') || (drawn && root.dataset.intro === 'on')) return;
    if (!isCosmicMotionReduced() && Number.isFinite(since)) time += Math.min(since, 100) / 1000;
    render(Number.isFinite(since) ? since : 16.7);
  }, () => pace);

  onPerfChange((level) => {
    const dpr = Math.min(baseDpr, level >= 2 ? 0.75 : 1);
    uniforms.uDpr.value = dpr;
    renderer.setPixelRatio(dpr);
    pace = level >= 2 ? 50 : 33;
    fog.visible = level < 2;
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
  canvas.addEventListener('webglcontextrestored', () => poke());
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
