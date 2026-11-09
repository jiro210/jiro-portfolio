/**
 * Full-page deep-space background (Three.js).
 * - Star layers at different depths. At rest every particle wanders slowly and randomly;
 *   scrolling pulls them away from the viewer (into the distance), then they settle again.
 * - A faint Milky Way band and a few far-away planets sit around the edges with depth parallax.
 * - The centre of the screen is kept darker so the space feels deep.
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
    uniform float uFlow; uniform float uFlowOn; uniform vec2 uRange; uniform float uDrift;
    varying float vTw;
    void main() {
      vec3 p = position;
      float edge = 1.0;
      if (uFlowOn > 0.5) {
        float span = uRange.y - uRange.x;
        p.z = mod(position.z - uFlow - uRange.x, span) + uRange.x;
        float u = (p.z - uRange.x) / span;
        edge = smoothstep(0.0, 0.12, u) * smoothstep(1.0, 0.82, u);
      }
      // slow random wandering, different for every particle (bigger swing for the far ones)
      float k = 0.35 + aPhase * 0.9;
      vec2 wander = vec2(
        sin(uTime * 0.11 * k + aPhase * 91.0) + 0.5 * sin(uTime * 0.23 * k + aPhase * 17.0),
        cos(uTime * 0.09 * k + aPhase * 53.0) + 0.5 * cos(uTime * 0.19 * k + aPhase * 29.0)
      );
      p.xy += wander * uDrift * (0.6 + aPhase * 0.8) * (1.0 + (-p.z) * 0.012);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      float tw = 0.65 + 0.35 * sin(uTime * (0.6 + aPhase * 1.4) + aPhase * 40.0);
      vTw = mix(0.85, tw, uTwinkle) * edge;
      gl_PointSize = aSize * uScale * (24.0 / max(0.5, -mv.z));
      gl_Position = projectionMatrix * mv;
    }`;
  const fragment = /* glsl */ `
    uniform vec3 uColor; uniform float uOpacity; uniform vec2 uRes; varying float vTw;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float a = pow(smoothstep(1.0, 0.0, d), 1.6);
      // darker heart of the screen: light is thinner in the middle, richer toward the rim
      vec2 q = (gl_FragCoord.xy / uRes - 0.5) * vec2(uRes.x / uRes.y, 1.0);
      float centre = smoothstep(0.0, 0.62, length(q * vec2(0.8, 1.0)));
      float vignette = mix(0.28, 1.0, centre);
      gl_FragColor = vec4(uColor, a * uOpacity * vTw * vignette);
    }`;
  const makeMat = (color: string, opacity: number, twinkle: number, range: [number, number], flowOn = true, drift = reduced ? 0 : 1.4) =>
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
        uFlowOn: { value: flowOn ? 1 : 0 },
        uDrift: { value: drift },
        uRes: { value: new THREE.Vector2(1, 1) },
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
  const spiralMat = makeMat('#b7a3c8', 0.55, 1, staticRange, false, 0);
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
  const ringMat = makeMat('#e6d9ee', 0.5, 1, staticRange, false, 0);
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


  /* ── 3. Faint Milky Way band (painted once to a texture) ── */
  const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 2;
  const mwCanvas = document.createElement('canvas');
  mwCanvas.width = weak ? 768 : 1536;
  mwCanvas.height = weak ? 192 : 384;
  {
    const c = mwCanvas.getContext('2d')!;
    const W = mwCanvas.width;
    const H = mwCanvas.height;
    const mid = H / 2;
    const tints = ['176,158,222', '140,160,232', '214,186,232', '190,196,240'];
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 460 * (W / 1536 + 0.3); i += 1) {
      const x = Math.random() * W;
      const y = mid + gauss() * H * 0.2;
      const r = rnd(H * 0.07, H * 0.26);
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      const a = rnd(0.02, 0.075);
      g.addColorStop(0, `rgba(${tints[(Math.random() * tints.length) | 0]},${a})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    c.globalCompositeOperation = 'destination-out'; // dark dust lane through the middle
    for (let i = 0; i < 90; i += 1) {
      const x = Math.random() * W;
      const y = mid + gauss() * H * 0.06;
      const r = rnd(H * 0.04, H * 0.12);
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(0,0,0,.16)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3200 * (W / 1536 + 0.2); i += 1) {
      const x = Math.random() * W;
      const y = mid + gauss() * H * 0.17;
      c.fillStyle = `rgba(235,228,250,${rnd(0.18, 0.75)})`;
      const sz = rnd(0.5, 1.5);
      c.fillRect(x, y, sz, sz);
    }
    // soft ends so the band never shows a hard edge
    c.globalCompositeOperation = 'destination-in';
    const fade = c.createLinearGradient(0, 0, W, 0);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(0.18, 'rgba(0,0,0,1)');
    fade.addColorStop(0.82, 'rgba(0,0,0,1)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = fade;
    c.fillRect(0, 0, W, H);
  }
  const mwTexture = new THREE.CanvasTexture(mwCanvas);
  mwTexture.colorSpace = THREE.SRGBColorSpace;
  const mwMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uMap: { value: mwTexture }, uOpacity: { value: 0.55 }, uRes: { value: new THREE.Vector2(1, 1) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D uMap; uniform float uOpacity; uniform vec2 uRes; varying vec2 vUv;
      void main(){
        vec2 q = (gl_FragCoord.xy / uRes - 0.5) * vec2(uRes.x / uRes.y, 1.0);
        float v = mix(0.3, 1.0, smoothstep(0.0, 0.7, length(q)));
        vec4 t = texture2D(uMap, vUv);
        gl_FragColor = vec4(t.rgb, t.a * uOpacity * v);
      }`,
  });
  const milkyWay = new THREE.Mesh(new THREE.PlaneGeometry(460, 115), mwMat);
  milkyWay.position.set(0, 6, -170);
  milkyWay.rotation.z = 0.42;
  milkyWay.renderOrder = -2;
  scene.add(milkyWay);
  // a second, slightly larger band drifting the other way gives the Milky Way a slow, living shimmer
  const mwMat2 = mwMat.clone();
  mwMat2.uniforms = { uMap: { value: mwTexture }, uOpacity: { value: 0.32 }, uRes: mwMat.uniforms.uRes };
  const milkyWay2 = new THREE.Mesh(new THREE.PlaneGeometry(520, 130), mwMat2);
  milkyWay2.position.set(0, 2, -176);
  milkyWay2.rotation.z = 0.5;
  milkyWay2.renderOrder = -3;
  scene.add(milkyWay2);

  /* ── 4. Far-away planets around the edges (never behind the character's centre) ── */
  type Planet = { holder: import('three').Group; mesh: import('three').Mesh; ndc: [number, number]; z: number; par: number; spin: number };
  const planets: Planet[] = [];
  // Procedural, textured planets: noise-based surface, day/night terminator and a thin atmosphere.
  const NOISE = `
    float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float n3(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
      return mix(mix(mix(h31(i+vec3(0,0,0)),h31(i+vec3(1,0,0)),f.x), mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x), mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
    float fbm(vec3 p){ float a = 0.5, v = 0.0; for (int i = 0; i < 5; i++) { v += a * n3(p); p *= 2.03; a *= 0.5; } return v; }`;
  const planetMat = (kind: 0 | 1, c1: string, c2: string, c3: string, rim: string, light: [number, number, number], seed: number) =>
    new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uKind: { value: kind },
        uC1: { value: new THREE.Color(c1) },
        uC2: { value: new THREE.Color(c2) },
        uC3: { value: new THREE.Color(c3) },
        uRim: { value: new THREE.Color(rim) },
        uLight: { value: new THREE.Vector3(...light).normalize() },
        uSeed: { value: seed },
        uTime: { value: 0 },
      },
      vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main(){ vP = normalize(position); vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uKind; uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3; uniform vec3 uRim; uniform vec3 uLight; uniform float uSeed; uniform float uTime;
        varying vec3 vN; varying vec3 vV; varying vec3 vP;
        ${NOISE}
        void main(){
          vec3 p = vP + uSeed;
          vec3 col;
          if (uKind < 0.5) { // gas giant: turbulent latitude bands + storms
            float warp = fbm(vec3(p.x * 2.0 + uTime * 0.004, p.y * 6.0, p.z * 2.0)) * 1.4;
            float b = 0.5 + 0.5 * sin(vP.y * 15.0 + warp * 5.0);
            float fine = fbm(vec3(p.x * 9.0, p.y * 38.0, p.z * 9.0));
            col = mix(uC1, uC2, b);
            col = mix(col, uC3, smoothstep(0.55, 0.85, fine) * 0.55);
            col *= 0.82 + 0.3 * fine;
          } else { // rocky: continents/craters from layered noise
            float h = fbm(p * 3.2);
            float ridge = abs(fbm(p * 9.0) - 0.5) * 2.0;
            col = mix(uC1, uC2, smoothstep(0.35, 0.65, h));
            col = mix(col, uC3, smoothstep(0.6, 0.9, ridge) * 0.5);
            col *= 0.75 + 0.5 * fbm(p * 22.0);
          }
          float ndl = dot(vN, uLight);
          float diff = smoothstep(-0.08, 0.7, ndl);
          float rim = pow(1.0 - max(dot(vN, vV), 0.0), 2.6);
          col = col * (0.025 + diff * 1.0) + uRim * rim * (0.12 + 0.9 * smoothstep(-0.3, 0.6, ndl));
          gl_FragColor = vec4(col, 0.97);
        }`,
    });
  const atmosphereMat = (color: string, light: [number, number, number]) =>
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(color) }, uLight: { value: new THREE.Vector3(...light).normalize() } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 uColor; uniform vec3 uLight; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(clamp(0.72 + dot(-vN, vV) * 0.9, 0.0, 1.0), 3.2); float lit = 0.35 + 0.65 * smoothstep(-0.4, 0.7, dot(-vN, uLight)); gl_FragColor = vec4(uColor, f * 0.55 * lit); }',
    });
  const addPlanet = (ndc: [number, number], z: number, frac: number, mat: import('three').Material, par: number, ring = false, atmo = '#8f7bd0', light: [number, number, number] = [0.9, 0.3, 0.5]) => {
    const d = 10 - z;
    const halfH = Math.tan((55 / 2) * (Math.PI / 180)) * d;
    const r = frac * halfH;
    const holder = new THREE.Group(); // the holder is squashed to cancel wide-angle stretching at the screen edge
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, weak ? 32 : 56, weak ? 20 : 36), mat);
    holder.add(mesh);
    const halo = new THREE.Mesh(new THREE.SphereGeometry(r * 1.07, weak ? 24 : 40, weak ? 16 : 28), atmosphereMat(atmo, light));
    holder.add(halo);
    if (ring) {
      const ringMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {},
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec2 vUv; void main(){
          float rr = length(vUv - 0.5) * 2.0;
          float band = 0.45 + 0.55 * sin(rr * 90.0) * sin(rr * 37.0 + 1.3);
          float a = smoothstep(0.0, 0.05, rr) * 0.55 * band;
          gl_FragColor = vec4(vec3(0.82, 0.76, 0.9), a);
        }`,
      });
      const rg = new THREE.Mesh(new THREE.RingGeometry(r * 1.45, r * 2.3, 96), ringMat);
      rg.rotation.x = Math.PI / 2 - 0.35;
      rg.rotation.y = -0.25;
      holder.add(rg);
    }
    mesh.renderOrder = -1;
    scene.add(holder);
    planets.push({ holder, mesh, ndc, z, par, spin: rnd(0.02, 0.05) });
  };
  // [screen x, y in -1..1], depth, size as a fraction of the half-screen height
  addPlanet([-0.95, 0.74], -140, 0.19, planetMat(0, '#8a74a8', '#4d3d6b', '#c7b6dc', '#cdb8f0', [0.9, 0.3, 0.5], 1.2), 0.5, false, '#9a86e0', [0.9, 0.3, 0.5]);
  addPlanet([-0.6, -0.82], -110, 0.08, planetMat(1, '#2d3b5c', '#6b86b8', '#9bb3dd', '#a9c3ff', [0.8, 0.6, 0.5], 3.1), 1.1, false, '#6f9aff', [0.8, 0.6, 0.5]);
  if (!weak) {
    addPlanet([0.93, 0.7], -175, 0.1, planetMat(0, '#cbb89a', '#8d7a68', '#e8dcc6', '#efe3ff', [-0.8, 0.3, 0.5], 5.4), 0.3, true, '#e6d2ff', [-0.8, 0.3, 0.5]);
    addPlanet([0.97, -0.8], -125, 0.055, planetMat(1, '#6b3a34', '#b0654f', '#d99a7c', '#f0b3d0', [-0.7, 0.5, 0.5], 8.7), 0.7, false, '#ff9a7a', [-0.7, 0.5, 0.5]);
  }
  /* ── 5. A bright "realistic" star streaks in from outside the frame every 4–5 s, trailing particles ── */
  const TRAIL = 56;
  const sp2 = new Float32Array((TRAIL + 2) * 3);
  const sa = new Float32Array(TRAIL + 2);
  const ssz = new Float32Array(TRAIL + 2);
  const shootGeo = new THREE.BufferGeometry();
  shootGeo.setAttribute('position', new THREE.BufferAttribute(sp2, 3));
  shootGeo.setAttribute('aAlpha', new THREE.BufferAttribute(sa, 1));
  shootGeo.setAttribute('aSize', new THREE.BufferAttribute(ssz, 1));
  const shootMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uScale: { value: 1 } },
    vertexShader: `attribute float aAlpha; attribute float aSize; uniform float uScale; varying float vA; varying float vH;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vA = aAlpha; vH = aSize > 20.0 ? 1.0 : 0.0; gl_PointSize = aSize * uScale * (24.0 / max(0.5, -mv.z)); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vA; varying float vH;
      void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float core = pow(smoothstep(1.0, 0.0, d), 2.2);
        vec3 col = mix(vec3(0.78, 0.82, 1.0), vec3(1.0, 0.97, 0.92), pow(core, 2.0));
        gl_FragColor = vec4(col, core * vA); }`,
  });
  const shootPts = new THREE.Points(shootGeo, shootMat);
  shootPts.frustumCulled = false;
  shootPts.visible = false;
  scene.add(shootPts);
  const seeds = Array.from({ length: TRAIL }, () => [rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)]);
  const shoot = { on: false, t: 0, dur: 2.4, from: [0, 0, 0], to: [0, 0, 0] };
  let nextShoot = 2.5;
  const spawnShoot = () => {
    const a = rnd(0, Math.PI * 2);
    shoot.on = true;
    shoot.t = 0;
    shoot.dur = rnd(2.0, 2.8);
    shoot.from = [Math.cos(a) * 30, Math.sin(a) * 19, rnd(-14, -4)];   // outside the frame, close to the viewer
    shoot.to = [rnd(-5, 5), rnd(-3, 3), rnd(-95, -70)];                  // melts into the middle, far away
    shootPts.visible = true;
  };
  const stepShoot = (dt: number, time: number) => {
    if (reduced) return;
    if (!shoot.on) {
      if (time > nextShoot) spawnShoot();
      return;
    }
    shoot.t += dt / shoot.dur;
    const at = (u: number) => {
      const e = 1 - Math.pow(1 - Math.min(1, Math.max(0, u)), 2.2);
      return [shoot.from[0] + (shoot.to[0] - shoot.from[0]) * e, shoot.from[1] + (shoot.to[1] - shoot.from[1]) * e, shoot.from[2] + (shoot.to[2] - shoot.from[2]) * e];
    };
    const life = Math.min(1, shoot.t);
    const fadeIn = Math.min(1, life * 6);
    const fadeOut = 1 - Math.pow(Math.max(0, (life - 0.7) / 0.3), 1.5);
    const vis = fadeIn * fadeOut;
    for (let i = 0; i < TRAIL; i += 1) {
      const u = shoot.t - (i + 1) * 0.011;
      const q = at(u);
      const spread = (i / TRAIL) * 0.55;
      sp2[(i + 2) * 3] = q[0] + seeds[i][0] * spread;
      sp2[(i + 2) * 3 + 1] = q[1] + seeds[i][1] * spread;
      sp2[(i + 2) * 3 + 2] = q[2] + seeds[i][2] * spread;
      const k = 1 - i / TRAIL;
      sa[i + 2] = u < 0 ? 0 : k * k * 0.85 * vis;
      ssz[i + 2] = 3 + k * 6;
    }
    const h = at(shoot.t);
    for (let j = 0; j < 2; j += 1) {            // 0 = soft halo, 1 = hard core
      sp2[j * 3] = h[0]; sp2[j * 3 + 1] = h[1]; sp2[j * 3 + 2] = h[2];
      sa[j] = (j === 0 ? 0.35 : 1) * vis;
      ssz[j] = j === 0 ? 42 : 12;               // sizes above 20 are the halo
    }
    (shootGeo.attributes.position as import('three').BufferAttribute).needsUpdate = true;
    (shootGeo.attributes.aAlpha as import('three').BufferAttribute).needsUpdate = true;
    (shootGeo.attributes.aSize as import('three').BufferAttribute).needsUpdate = true;
    if (shoot.t >= 1.05) {
      shoot.on = false;
      shootPts.visible = false;
      nextShoot = time + rnd(4, 5);
    }
  };

  function placePlanets() {
    for (const p of planets) {
      const d = 10 - p.z;
      const halfH = Math.tan((55 / 2) * (Math.PI / 180)) * d;
      const tanX = p.ndc[0] * Math.tan((55 / 2) * (Math.PI / 180)) * camera.aspect;
      const tanY = p.ndc[1] * Math.tan((55 / 2) * (Math.PI / 180));
      p.holder.scale.set(1 / Math.sqrt(1 + tanX * tanX), 1 / Math.sqrt(1 + tanY * tanY), 1);
      p.holder.userData.base = [p.ndc[0] * halfH * camera.aspect, p.ndc[1] * halfH];
    }
  }

  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const scale = (h / 800) * renderer.getPixelRatio();
    for (const m of mats) {
      m.uniforms.uScale.value = scale;
      m.uniforms.uRes.value.set(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
    }
    shootMat.uniforms.uScale.value = scale;
    mwMat.uniforms.uRes.value.set(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
    placePlanets();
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
  let energy = 0; // signed: 0 = resting, + = scrolling down, - = scrolling up
  let pull = 0;   // smoothed |energy| used for depth reactions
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

    const dy = window.scrollY - lastScrollY;
    lastScrollY = window.scrollY;
    const wanted = Math.max(-6, Math.min(6, dy / Math.max(1, dt * 700)));
    energy += (wanted - energy) * Math.min(1, dt * (Math.abs(wanted) > Math.abs(energy) ? 6 : 1.4)); // fast attack, slow release
    const mag = Math.abs(energy);
    pull += (mag - pull) * Math.min(1, dt * 3);
    // Resting: no travel at all (particles only wander). Scrolling: they are pulled away into the distance.
    flow += reduced ? 0 : dt * energy * 9;
    const speed = reduced ? 0 : 0.35 + mag * 3.2;

    for (const m of mats) {
      m.uniforms.uTime.value = t;
      m.uniforms.uFlow.value = flow;
    }
    for (const item of turning) item.obj.rotation.z += dt * item.speed * speed * (reduced ? 0 : 1);

    stepShoot(dt, t);

    // depth parallax for the Milky Way and the planets
    milkyWay.position.x = -pos.x * 2.2;
    milkyWay.position.y = 6 + scrollP * 14 - pos.y * 1.2;
    milkyWay.rotation.z = 0.42 + Math.sin(t * 0.07) * 0.03 + scrollP * 0.12;
    milkyWay.position.x += Math.sin(t * 0.09) * 5;
    mwMat.uniforms.uOpacity.value = 0.5 + Math.sin(t * 0.35) * 0.1;
    milkyWay2.position.x = pos.x * 1.6 + Math.cos(t * 0.06) * 9;
    milkyWay2.position.y = 2 + scrollP * 9 + Math.sin(t * 0.08) * 3;
    milkyWay2.rotation.z = 0.5 - Math.sin(t * 0.05) * 0.035;
    mwMat2.uniforms.uOpacity.value = 0.3 + Math.sin(t * 0.27 + 1.7) * 0.1;
    for (const p of planets) {
      const base = p.holder.userData.base as [number, number] | undefined;
      if (!base) continue;
      p.holder.position.set(base[0] - pos.x * p.par * 1.6, base[1] + scrollP * p.par * 18 - pos.y * p.par * 0.8, p.z - pull * 7);
      p.mesh.rotation.y += reduced ? 0 : dt * p.spin * (1 + mag * 4);
      (p.mesh.material as import('three').ShaderMaterial).uniforms.uTime.value = t;
    }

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
      const rate = 1 + mag * 2.2;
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
    mwTexture.dispose();
    document.removeEventListener('visibilitychange', onVisibility);
    renderer.dispose();
  };
}
