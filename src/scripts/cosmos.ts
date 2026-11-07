/**
 * Full-page deep-space background (Three.js).
 * - Four star layers + drifting dust at different depths, so moving the mouse
 *   gives real parallax (near stars move more than far ones).
 * - A damped spring drives the camera, so the whole space sways softly with
 *   a little overshoot instead of following the cursor rigidly.
 * - Scrolling flies the camera forward through the stars.
 * Falls back to a static CSS background if WebGL is unavailable.
 */
type Layer = { count: number; depth: [number, number]; size: [number, number]; opacity: number; color: string; drift: number };

export async function mountCosmos(canvas: HTMLCanvasElement): Promise<() => void> {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const weak = window.matchMedia('(max-width: 720px)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
  const fine = window.matchMedia('(pointer: fine)').matches;
  const density = weak ? 0.4 : 1;

  let THREE: typeof import('three');
  try {
    THREE = await import('three');
  } catch {
    return () => {};
  }

  let renderer: import('three').WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'low-power' });
  } catch {
    canvas.classList.add('is-fallback');
    return () => {};
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, weak ? 1 : 1.5));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
  camera.position.set(0, 0, 10);

  const layers: Layer[] = [
    { count: 760, depth: [-70, -40], size: [1.6, 2.8], opacity: 0.75, color: '#b9b2c9', drift: 0.004 },
    { count: 420, depth: [-40, -15], size: [2.2, 4.2], opacity: 0.95, color: '#e8e2ee', drift: 0.008 },
    { count: 150, depth: [-15, 3], size: [4, 8], opacity: 1, color: '#f4eef8', drift: 0.014 },
    { count: 55, depth: [-8, 7], size: [18, 46], opacity: 0.3, color: '#a58eb5', drift: 0.02 }, // soft glowing dust
  ];

  const vertex = /* glsl */ `
    attribute float aSize; attribute float aPhase;
    uniform float uTime; uniform float uScale; uniform float uTwinkle;
    varying float vTw;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vTw = 0.65 + 0.35 * sin(uTime * (0.6 + aPhase * 1.4) + aPhase * 40.0) * uTwinkle + (1.0 - uTwinkle) * 0.35;
      gl_PointSize = aSize * uScale * (24.0 / -mv.z);
      gl_Position = projectionMatrix * mv;
    }`;
  const fragment = /* glsl */ `
    uniform vec3 uColor; uniform float uOpacity; varying float vTw;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float a = smoothstep(1.0, 0.0, d);
      a = pow(a, 1.6);
      gl_FragColor = vec4(uColor, a * uOpacity * vTw);
    }`;

  const groups: { points: import('three').Points; drift: number; mat: import('three').ShaderMaterial }[] = [];
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  for (const layer of layers) {
    const n = Math.max(8, Math.round(layer.count * density));
    const pos = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const phase = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      const z = rnd(layer.depth[0], layer.depth[1]);
      const spread = (10 - z) * 0.9;
      pos[i * 3] = rnd(-spread, spread) * 1.5;
      pos[i * 3 + 1] = rnd(-spread, spread) * 0.95;
      pos[i * 3 + 2] = z;
      size[i] = rnd(layer.size[0], layer.size[1]);
      phase[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uScale: { value: 1 },
        uTwinkle: { value: layer.size[1] > 10 ? 0 : 1 },
        uColor: { value: new THREE.Color(layer.color) },
        uOpacity: { value: layer.opacity },
      },
    });
    const points = new THREE.Points(geo, mat);
    scene.add(points);
    groups.push({ points, drift: layer.drift, mat });
  }

  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const scale = h / 800 * renderer.getPixelRatio();
    for (const g of groups) g.mat.uniforms.uScale.value = scale;
  };
  resize();
  window.addEventListener('resize', resize, { passive: true });

  // Damped spring toward the pointer target: gives a soft sway with slight overshoot.
  const target = { x: 0, y: 0 };
  const pos = { x: 0, y: 0 };
  const vel = { x: 0, y: 0 };
  let scrollZ = 0;
  let scrollTarget = 0;
  let lastX = 0;
  let lastY = 0;
  let shake = 0;
  const onMove = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return;
    const nx = event.clientX / window.innerWidth - 0.5;
    const ny = event.clientY / window.innerHeight - 0.5;
    target.x = nx * 2;
    target.y = ny * 2;
    shake = Math.min(1, shake + (Math.abs(nx - lastX) + Math.abs(ny - lastY)) * 6);
    lastX = nx;
    lastY = ny;
  };
  const onScroll = () => {
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    scrollTarget = window.scrollY / max;
  };
  if (fine && !reduced) window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const clock = new THREE.Clock();
  let raf = 0;
  const frame = () => {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    const k = 38;
    const damping = 5.2;
    vel.x += ((target.x - pos.x) * k - vel.x * damping) * dt;
    vel.y += ((target.y - pos.y) * k - vel.y * damping) * dt;
    pos.x += vel.x * dt;
    pos.y += vel.y * dt;
    shake *= 0.93;
    scrollZ += (scrollTarget - scrollZ) * Math.min(1, dt * 3);

    const sway = reduced ? 0 : 1;
    camera.position.x = pos.x * 1.7 + Math.sin(t * 0.21) * 0.35 * sway + Math.sin(t * 17) * 0.03 * shake;
    camera.position.y = -pos.y * 1.1 + Math.cos(t * 0.17) * 0.25 * sway + Math.cos(t * 19) * 0.03 * shake - scrollZ * 3.2;
    camera.position.z = 10 - scrollZ * 26;
    camera.rotation.z = pos.x * -0.012 + Math.sin(t * 0.13) * 0.006 * sway;
    camera.lookAt(camera.position.x * 0.2, camera.position.y * 0.2, -20);

    for (const g of groups) {
      g.mat.uniforms.uTime.value = t;
      if (!reduced) g.points.rotation.z = t * g.drift * 0.2;
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  };

  const onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else if (!raf) {
      clock.getDelta();
      raf = requestAnimationFrame(frame);
    }
  };
  document.addEventListener('visibilitychange', onVisibility);
  raf = requestAnimationFrame(frame);
  canvas.classList.add('is-ready');

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('scroll', onScroll);
    document.removeEventListener('visibilitychange', onVisibility);
    renderer.dispose();
  };
}
