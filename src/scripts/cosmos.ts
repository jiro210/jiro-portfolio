/**
 * Full-page deep-space background (Three.js).
 * - Star layers at different depths that drift slowly AWAY from the viewer; scrolling
 *   makes the flow and all rotation faster, then it relaxes back to slow.
 * - A symmetric "kaleidoscope" galaxy: 6-arm spiral + counter-rotating 12-fold ring of
 *   dots + thin orbit rings, all turning at different speeds for a layered, complex feel.
 * - A damped spring on the camera gives a soft sway toward the pointer.
 * Falls back to a CSS background if WebGL is unavailable.
 */
type Layer = { count: number; depth: [number, number]; size: [number, number]; opacity: number; color: string };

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
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 260);
  camera.position.set(0, 0, 10);

  /* ── Shaders: soft round points, twinkle, and an endless flow away from the camera ── */
  const vertex = /* glsl */ `
    attribute float aSize; attribute float aPhase;
    uniform float uTime; uniform float uScale; uniform float uTwinkle;
    uniform float uFlow; uniform vec2 uRange;
    varying float vTw;
    void main() {
      float span = uRange.y - uRange.x;
      float z = mod(position.z - uFlow - uRange.x, span) + uRange.x;
      float edge = smoothstep(0.0, 0.12, (z - uRange.x) / span) * smoothstep(1.0, 0.82, (z - uRange.x) / span);
      vec4 mv = modelViewMatrix * vec4(position.xy, z, 1.0);
      float tw = 0.65 + 0.35 * sin(uTime * (0.6 + aPhase * 1.4) + aPhase * 40.0);
      vTw = mix(0.85, tw, uTwinkle) * edge;
      gl_PointSize = aSize * uScale * (24.0 / max(0.5, -mv.z));
      gl_Position = projectionMatrix * mv;
    }`;
  const fragment = /* glsl */ `
    uniform vec3 uColor; uniform float uOpacity; varying float vTw;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float a = pow(smoothstep(1.0, 0.0, d), 1.6);
      gl_FragColor = vec4(uColor, a * uOpacity * vTw);
    }`;
  const makeMat = (color: string, opacity: number, twinkle: number, range: [number, number]) =>
    new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uScale: { value: 1 },
        uTwinkle: { value: twinkle },
        uFlow: { value: 0 },
        uRange: { value: new THREE.Vector2(range[0], range[1]) },
        uColor: { value: new THREE.Color(color) },
        uOpacity: { value: opacity },
      },
    });
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const mats: import('three').ShaderMaterial[] = [];

  /* ── 1. Depth star fields (flow away) ── */
  const layers: Layer[] = [
    { count: 760, depth: [-110, -45], size: [1.6, 2.8], opacity: 0.75, color: '#b9b2c9' },
    { count: 420, depth: [-60, -15], size: [2.2, 4.2], opacity: 0.95, color: '#e8e2ee' },
    { count: 150, depth: [-30, 6], size: [4, 8], opacity: 1, color: '#f4eef8' },
    { count: 60, depth: [-30, 6], size: [18, 46], opacity: 0.28, color: '#a58eb5' },
  ];
  for (const layer of layers) {
    const n = Math.max(8, Math.round(layer.count * density));
    const pos = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const phase = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      const z = rnd(layer.depth[0], layer.depth[1]);
      const spread = (14 - z) * 0.85;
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
    const mat = makeMat(layer.color, layer.opacity, layer.size[1] > 10 ? 0 : 1, layer.depth);
    mats.push(mat);
    scene.add(new THREE.Points(geo, mat));
  }

  /* ── 2. Symmetric kaleidoscope galaxy (rotates, static depth) ── */
  const turning: { obj: import('three').Object3D; speed: number }[] = [];
  const staticRange: [number, number] = [-1000, 1000];
  const spiralGroup = new THREE.Group();
  spiralGroup.position.z = -70;
  const ARMS = 6;
  const perArm = Math.round(260 * density);
  const sp = new Float32Array(ARMS * perArm * 3);
  const ss = new Float32Array(ARMS * perArm);
  const sph = new Float32Array(ARMS * perArm);
  let k = 0;
  for (let arm = 0; arm < ARMS; arm += 1) {
    for (let i = 0; i < perArm; i += 1) {
      const t = i / perArm;
      const radius = 4 + t * 62;
      const angle = (arm / ARMS) * Math.PI * 2 + t * 4.2 + rnd(-0.07, 0.07) * (1 + t * 2);
      sp[k * 3] = Math.cos(angle) * radius;
      sp[k * 3 + 1] = Math.sin(angle) * radius;
      sp[k * 3 + 2] = rnd(-1.5, 1.5);
      ss[k] = rnd(1.4, 4.2) * (1.2 - t * 0.5);
      sph[k] = Math.random();
      k += 1;
    }
  }
  const spiralGeo = new THREE.BufferGeometry();
  spiralGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  spiralGeo.setAttribute('aSize', new THREE.BufferAttribute(ss, 1));
  spiralGeo.setAttribute('aPhase', new THREE.BufferAttribute(sph, 1));
  const spiralMat = makeMat('#b7a3c8', 0.55, 1, staticRange);
  mats.push(spiralMat);
  spiralGroup.add(new THREE.Points(spiralGeo, spiralMat));
  scene.add(spiralGroup);
  turning.push({ obj: spiralGroup, speed: 0.018 });

  // 12-fold mandala ring of dots, counter-rotating, nearer
  const ringGroup = new THREE.Group();
  ringGroup.position.z = -45;
  ringGroup.rotation.x = 0.35;
  const FOLD = 12;
  const rp: number[] = [];
  const rs: number[] = [];
  const rph: number[] = [];
  for (let f = 0; f < FOLD; f += 1) {
    const base = (f / FOLD) * Math.PI * 2;
    for (let i = 0; i < Math.round(26 * density); i += 1) {
      const t = i / 26;
      const radius = 10 + t * 34;
      const a = base + Math.sin(t * 6.0) * 0.16;
      rp.push(Math.cos(a) * radius, Math.sin(a) * radius, 0);
      rs.push(rnd(1.6, 3.4));
      rph.push(Math.random());
    }
  }
  const ringGeo = new THREE.BufferGeometry();
  ringGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rp), 3));
  ringGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(rs), 1));
  ringGeo.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(rph), 1));
  const ringMat = makeMat('#e6d9ee', 0.5, 1, staticRange);
  mats.push(ringMat);
  ringGroup.add(new THREE.Points(ringGeo, ringMat));
  // thin orbit lines at several radii and tilts
  for (const [radius, tilt, speed] of [[18, 1.1, 0.03], [30, 0.7, -0.022], [46, 1.35, 0.014], [62, 0.45, -0.01]] as const) {
    const pts: import('three').Vector3[] = [];
    for (let i = 0; i <= 160; i += 1) {
      const a = (i / 160) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0));
    }
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: '#a58eb5', transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending }),
    );
    const holder = new THREE.Group();
    holder.rotation.x = tilt;
    holder.add(line);
    ringGroup.add(holder);
    turning.push({ obj: holder, speed });
  }
  scene.add(ringGroup);
  turning.push({ obj: ringGroup, speed: -0.03 });

  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const scale = (h / 800) * renderer.getPixelRatio();
    for (const m of mats) m.uniforms.uScale.value = scale;
  };
  resize();
  window.addEventListener('resize', resize, { passive: true });

  /* ── Input: pointer spring + scroll energy ── */
  const target = { x: 0, y: 0 };
  const pos = { x: 0, y: 0 };
  const vel = { x: 0, y: 0 };
  let scrollP = 0;
  let scrollTarget = 0;
  let lastScrollY = window.scrollY;
  let energy = 0; // 0 = idle drift, 1+ = scrolling fast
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

  // DOM decorations (butterflies, orbits) speed up with the same energy
  const decorAnimations = () =>
    [...document.querySelectorAll('.fly, .fly__wings, .character-stage__orbit, .exhibit-panel')].flatMap((el) => el.getAnimations());
  let decor = decorAnimations();
  const decorTimer = window.setTimeout(() => { decor = decorAnimations(); }, 1500);

  const clock = new THREE.Clock();
  let flow = 0;
  let raf = 0;
  let acc = 0;
  const frame = () => {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    const dy = Math.abs(window.scrollY - lastScrollY);
    lastScrollY = window.scrollY;
    const wanted = Math.min(6, dy / Math.max(1, dt * 700));
    energy += (wanted - energy) * Math.min(1, dt * (wanted > energy ? 6 : 1.6)); // fast attack, slow release
    const speed = reduced ? 0 : 0.35 + energy * 3.2;

    flow += dt * 1.6 * speed;
    for (const m of mats) {
      m.uniforms.uTime.value = t;
      m.uniforms.uFlow.value = flow;
    }
    for (const item of turning) item.obj.rotation.z += dt * item.speed * speed * (reduced ? 0 : 1);

    const k2 = 38;
    const damping = 5.2;
    vel.x += ((target.x - pos.x) * k2 - vel.x * damping) * dt;
    vel.y += ((target.y - pos.y) * k2 - vel.y * damping) * dt;
    pos.x += vel.x * dt;
    pos.y += vel.y * dt;
    shake *= 0.93;
    scrollP += (scrollTarget - scrollP) * Math.min(1, dt * 3);

    const sway = reduced ? 0 : 1;
    camera.position.x = pos.x * 1.7 + Math.sin(t * 0.21) * 0.35 * sway + Math.sin(t * 17) * 0.03 * shake;
    camera.position.y = -pos.y * 1.1 + Math.cos(t * 0.17) * 0.25 * sway + Math.cos(t * 19) * 0.03 * shake - scrollP * 3.2;
    camera.position.z = 10;
    camera.rotation.z = pos.x * -0.012 + Math.sin(t * 0.13) * 0.006 * sway + scrollP * 0.5;
    camera.lookAt(camera.position.x * 0.2, camera.position.y * 0.2, -20);

    acc += dt;
    if (acc > 0.1) {
      acc = 0;
      const rate = 1 + energy * 2.2;
      for (const a of decor) {
        try { a.updatePlaybackRate(rate); } catch { /* animation finished */ }
      }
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
    window.clearTimeout(decorTimer);
    window.removeEventListener('resize', resize);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('scroll', onScroll);
    document.removeEventListener('visibilitychange', onVisibility);
    renderer.dispose();
  };
}
