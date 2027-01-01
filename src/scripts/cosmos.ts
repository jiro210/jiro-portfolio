import { onPerfChange, perfLevel, watchContext } from './perf';
/**
 * Full-page deep-space background (Three.js).
 * - Star layers at different depths. At rest every particle wanders slowly and randomly;
 *   scrolling pulls them away from the viewer (into the distance), then they settle again.
 * - A fixed Milky Way sits behind planets with depth parallax.
 * - The centre of the screen is kept darker so the space feels deep.
 * - A symmetric "kaleidoscope" galaxy: 6-arm spiral + counter-rotating 12-fold ring of
 *   dots + thin orbit rings, all turning at different speeds for a layered, complex feel.
 * - A damped spring on the camera gives a soft sway toward the pointer.
 * Falls back to a CSS background if WebGL is unavailable.
 */
type Layer = { count: number; depth: [number, number]; size: [number, number]; opacity: number; color: string };

import { createSolar } from './solar';
import { bindPlanetDrag } from './planet-drag';
import { createGravityLens } from './gravity-lens';
import { createPlanetPost } from './planet-post';
import { isCosmicMotionReduced } from './cosmic-motion';
import { quality } from './quality';
import { subscribe, idleFor } from './clock';
import { warpLevel } from './warp-state';
import { normalizeJourney } from '../lib/journey';
import { DEFAULT_SHADING, normalizeShading } from '../lib/shading';

export async function mountCosmos(canvas: HTMLCanvasElement): Promise<() => void> {
  let reduced = isCosmicMotionReduced();
  const weak = window.matchMedia('(max-width: 720px)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
  const fine = window.matchMedia('(pointer: fine)').matches;
  const Q = quality();
  const density = (weak ? .38 : .78) * Math.max(.45, Q.particles);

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
  const baseDpr = Math.min(window.devicePixelRatio || 1, weak ? Math.min(.9, Q.dpr) : Q.dpr);
  renderer.setPixelRatio(baseDpr);
  watchContext(canvas);
  renderer.autoClear = false;
  const lens = document.querySelector('[data-blackhole]') && !weak && Q.lens ? createGravityLens(THREE) : null;
  const post = !weak && Q.lens ? createPlanetPost(THREE) : null;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 260);
  camera.position.set(0, 0, 10);
  const sky = new THREE.Scene();
  const skyCamera = camera.clone();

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
        edge = smoothstep(0.0, 0.12, u) * (1.0 - smoothstep(0.82, 1.0, u));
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
      float a = pow(1.0 - smoothstep(0.0, 1.0, d), 1.6);
      // darker heart of the screen: light is thinner in the middle, richer toward the rim
      vec2 q = (gl_FragCoord.xy / uRes - 0.5) * vec2(uRes.x / uRes.y, 1.0);
      float centre = smoothstep(0.0, 0.62, length(q * vec2(0.8, 1.0)));
      float vignette = mix(0.28, 1.0, centre);
      gl_FragColor = vec4(uColor, a * uOpacity * vTw * vignette);
    }`;
  const makeMat = (color: string, opacity: number, twinkle: number, range: [number, number], flowOn = true, drift = 1.4) =>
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
    { count: 3400, depth: [-120, -60], size: [3.6, 6.2], opacity: 0.7, color: '#c9cde0' },   // a crowd of pin-pricks, shoulder to shoulder
    { count: 1500, depth: [-70, -25], size: [3.0, 5.4], opacity: 0.8, color: '#e6e8f2' },
    { count: 300, depth: [-35, 4], size: [2.6, 5.0], opacity: 0.92, color: '#f6f3ee' },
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

  // a few nearer worlds that shine faintly on their own, among the far pin-pricks (warm dwarf, pale ice giant, rose gas giant)
  for (const [color, n] of [['#ffb27a', 2], ['#9fd4ff', 2], ['#ff9fc0', 1]] as [string, number][]) {
    const pos = new Float32Array(n * 3), size = new Float32Array(n).fill(0), ph = new Float32Array(n);
    for (let i = 0; i < n; i += 1) { const z = rnd(-52, -34); pos.set([rnd(-1, 1) * 30, rnd(-.8, .8) * 17, z], i * 3); size[i] = rnd(22, 40); ph[i] = Math.random(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    const m = makeMat(color, .6, 0, [-52, -34], false, .5);
    mats.push(m);
    scene.add(new THREE.Points(g, m));
  }

  const turning: { obj: import('three').Object3D; speed: number }[] = [];   // (the old spiral and mandala rings are gone: only stars now)

  /* ── 3. Milky Way band, painted once to a texture: cobalt outer glow, an icy core, dark dust lanes and a dense fine star field ── */
  const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 2;
  const mwCanvas = document.createElement('canvas');
  mwCanvas.width = weak ? 768 : Q.id === 'hd' ? 1280 : 2048;
  mwCanvas.height = weak ? 192 : Q.id === 'hd' ? 320 : 512;
  {
    const c = mwCanvas.getContext('2d')!;
    const W = mwCanvas.width;
    const H = mwCanvas.height;
    const mid = H / 2;
    const k = W / 1536;
    const blob = (x: number, y: number, r: number, rgb: string, a: number) => {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${rgb},${a})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    };
    const wave = (x: number) => Math.sin((x / W) * 5.2 + 0.6) * H * 0.07;   // the band meanders a little, like the real one
    // Only tiny points, packed close along a meandering band: thick in the heart, thinning to the edges. No glow, no colour wash.
    c.globalCompositeOperation = 'lighter';
    const tint = ['238,240,255', '255,244,230', '206,222,255', '255,255,255'];
    const dots = Math.round(52000 * (k + 0.2));
    for (let i = 0; i < dots; i += 1) {
      const x = Math.random() * W;
      const heart = Math.exp(-(((x / W) - .5) ** 2) / .09);                  // the bulge is richer than the arms
      const y = mid + wave(x) + gauss() * H * (.1 + .08 * (1 - heart));
      c.fillStyle = `rgba(${tint[(Math.random() * tint.length) | 0]},${rnd(0.07, 0.34) * (.45 + .55 * heart)})`;
      const sz = rnd(0.35, 1.05);
      c.fillRect(x, y, sz, sz);
    }
    c.globalCompositeOperation = 'destination-out';   // a few thin dust lanes, which show only as missing stars
    for (let i = 0; i < 130 * (k + 0.3); i += 1) {
      const x = Math.random() * W;
      blob(x, mid + wave(x) + H * .02 + Math.sin(x * 0.031) * H * 0.03 + gauss() * H * 0.05, rnd(H * 0.012, H * 0.06), '0,0,0', rnd(0.12, 0.34));
    }
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 160; i += 1) {   // a few brighter pin-points
      const x = Math.random() * W, y = mid + wave(x) + gauss() * H * 0.12;
      c.fillStyle = `rgba(245,248,255,${rnd(0.4, 0.9)})`; c.fillRect(x, y, rnd(0.7, 1.4), rnd(0.7, 1.4));
    }
    c.globalCompositeOperation = 'destination-in';   // soft ends so the band never shows a hard edge
    const fade = c.createLinearGradient(0, 0, W, 0);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(0.16, 'rgba(0,0,0,1)');
    fade.addColorStop(0.84, 'rgba(0,0,0,1)');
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
    uniforms: { uMap: { value: mwTexture }, uRes: { value: new THREE.Vector2(1, 1) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D uMap; uniform vec2 uRes; varying vec2 vUv;
      void main(){
        vec2 q = (gl_FragCoord.xy / uRes - 0.5) * vec2(uRes.x / uRes.y, 1.0);
        vec4 t = texture2D(uMap, vUv);
        float exposure = mix(.56, .90, smoothstep(.12, .88, length(q)));
        gl_FragColor = vec4(max(t.rgb, vec3(0.0)) * vec3(.95, .96, 1.), t.a * exposure * .92);
      }`,
  });
  const milkyWay = new THREE.Mesh(new THREE.PlaneGeometry(570, 142), mwMat);
  milkyWay.position.set(0, 18, -170);
  milkyWay.rotation.z = -.68;
  milkyWay.renderOrder = -2;
  sky.add(milkyWay);
  // The band's dust and pinpoints keep their screen positions; only the individual brightness varies.
  for (const color of ['#eef0fa', '#c9d4f0', '#fff4e6']) {
    const count = Math.round((weak ? 160 : 520) * Q.particles);
    const points = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      points[i * 3] = rnd(-144, 144);
      points[i * 3 + 1] = Math.sin(points[i * 3] * .035) * 6 + gauss() * 44;
      points[i * 3 + 2] = 2;
      sizes[i] = rnd(2.2, 5) + Math.random() ** 6 * 9;
      phases[i] = Math.random();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    const material = makeMat(color, .5, .52, [-1000, 1000], false, 0);
    mats.push(material);
    milkyWay.add(new THREE.Points(geometry, material));
  }

  /* ── 4. Far-away planets around the edges (never behind the character's centre) ── */
  type Planet = { holder: import('three').Group; mesh: import('three').Mesh; ndc: [number, number]; z: number; par: number; spin: number };
  const planets: Planet[] = [];
  // Procedural, textured planets: noise-based surface, day/night terminator and a thin atmosphere.
  const NOISE = `
    float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float n3(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
      return mix(mix(mix(h31(i+vec3(0,0,0)),h31(i+vec3(1,0,0)),f.x), mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x), mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
    float fbm(vec3 p){ float a = 0.5, v = 0.0; for (int i = 0; i < 5; i++) { v += a * n3(p); p *= 2.03; a *= 0.5; } return v; }
    float craters(vec3 p){ float c = 0.0;
      for (int o = 0; o < 3; o++) { vec3 q = p * (6.0 + float(o) * 7.0); vec3 id = floor(q); vec3 f = fract(q); float best = 1.5;
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 g = vec3(float(x), float(y), float(z)); vec3 off = vec3(h31(id + g), h31(id + g + 7.3), h31(id + g + 13.1)); best = min(best, length(g + off - f)); }
        float rim = smoothstep(0.28, 0.4, best) - smoothstep(0.4, 0.58, best); float bowl = 1.0 - smoothstep(0.0, 0.34, best);
        c += (rim * 0.6 - bowl * 0.7) / (1.0 + float(o) * 0.9); }
      return c; }`;
  const planetMat = (kind: 0 | 1 | 2, c1: string, c2: string, c3: string, rim: string, light: [number, number, number], seed: number) =>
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
          } else if (uKind > 1.5) { // moon: grey regolith with real craters
            float c = craters(p);
            float m = fbm(p * 5.0);
            col = mix(uC1, uC2, smoothstep(0.3, 0.7, m));
            col = mix(col, uC3, smoothstep(0.0, 0.9, c) * 0.4);
            col *= 0.86 + 0.3 * c + 0.2 * fbm(p * 28.0);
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
  // Muted, monochrome planets like the UI design: one large cratered moon at the top right, a few quiet ones at the edges.

  /* ── Moon, Earth and Mars (own pass, orthographic): they swing around as the page changes ── */
  const orbit = document.documentElement.dataset.orbit ?? 'hero';
  let previousOrbit = orbit;
  if (!reduced) {
    try {
      const saved = JSON.parse(sessionStorage.getItem('jiro-orbit') ?? '{}');
      if (Date.now() - saved.at < 8000 && typeof saved.page === 'string') previousOrbit = saved.page;
    } catch { /* optional session storage */ }
  }
  const solar = createSolar(THREE, { weak, initial: previousOrbit });
  // the saved journey (which world each page lands on, which way, how it jumps) is known before the layout arrives
  try { const saved = localStorage.getItem('jiro-journey'); if (saved) solar.setJourney(normalizeJourney(JSON.parse(saved)), true); } catch { /* optional */ }
  solar.setScene(orbit);
  let journeySeen = false;
  const onJourney = (e: Event) => { solar.setJourney(normalizeJourney((e as CustomEvent).detail), !journeySeen); journeySeen = true; };
  addEventListener('portfolio:journey', onJourney);
  const applyShading = (raw: unknown) => { const sh = normalizeShading(raw); solar.setShading(sh); post?.setShading(sh); };
  const onShading = (e: Event) => applyShading((e as CustomEvent).detail);
  try { const saved = localStorage.getItem('jiro-shading'); applyShading(saved ? JSON.parse(saved) : DEFAULT_SHADING); } catch { applyShading(DEFAULT_SHADING); }
  addEventListener('portfolio:shading', onShading);
  const changeOrbit = () => solar.setScene(document.documentElement.dataset.orbit ?? 'hero');
  addEventListener('portfolio:chapter', changeOrbit);
  const stopPlanetDrag = fine && new URLSearchParams(location.search).get('edit') !== '1'
    ? bindPlanetDrag(solar) : undefined;

  /* ── 4b. Far-away rocks drifting across the sky at random (slow, dim, tumbling) ── */
  type Rock = { mesh: import('three').Mesh; on: boolean; t: number; dur: number; from: import('three').Vector3; to: import('three').Vector3; axis: import('three').Vector3; spin: number; rush?: number };
  // out here a rock is nearly black: only a thin rim of light catches its edge
  const rimLight = (m: import('three').MeshStandardMaterial) => {
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'float rimF = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 3.2); outgoingLight += vec3(.4, .4, .55) * rimF * .22;\n#include <opaque_fragment>');
    };
  };
  let rockSun: import('three').DirectionalLight | null = null;
  const rocks: Rock[] = [];
  let rockWait = 1.2;
  {
    scene.add(new THREE.AmbientLight('#000000', 0));
    const sun = new THREE.DirectionalLight('#ffffff', .3);
    sun.position.set(4, -2, 3);
    scene.add(sun);
    rockSun = sun;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
    rimLight(mat);
    const dark = new THREE.Color('#353438');
    const light = new THREE.Color('#8f877b');
    const tone = new THREE.Color();
    // Eight different kinds of rock: potato, shard, slab, two lumps stuck together, pitted ball, fractured chunk, long splinter, rubble pile.
    const hash = (x: number, y: number, z: number) => { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); };
    const vnoise = (x: number, y: number, z: number) => {
      const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
      const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
      const l = (a: number, b: number, t: number) => a + (b - a) * t;
      return l(l(l(hash(ix, iy, iz), hash(ix + 1, iy, iz), u), l(hash(ix, iy + 1, iz), hash(ix + 1, iy + 1, iz), u), v),
        l(l(hash(ix, iy, iz + 1), hash(ix + 1, iy, iz + 1), u), l(hash(ix, iy + 1, iz + 1), hash(ix + 1, iy + 1, iz + 1), u), v), w);
    };
    const fbm3 = (x: number, y: number, z: number, o: number) => { let a = .5, t = 0; for (let i = 0; i < o; i += 1) { t += a * vnoise(x, y, z); x *= 2.1; y *= 2.1; z *= 2.1; a *= .5; } return t; };
    type Kind = { detail: number; sx: number; sy: number; sz: number; rough: number; freq: number; flat?: boolean; lumps?: boolean; pits?: number; facets?: number; tone: [string, string] };
    const KINDS: Kind[] = [
      { detail: 5, sx: 1.25, sy: .86, sz: .8, rough: .26, freq: 1.3, pits: 4, tone: ['#2f2e32', '#8d857a'] },                       // potato
      { detail: 1, sx: 1.05, sy: .8, sz: .9, rough: .5, freq: 1.1, flat: true, facets: 1, tone: ['#2a292d', '#6f6a66'] },              // sharp shard
      { detail: 4, sx: 1.5, sy: .38, sz: 1.1, rough: .2, freq: 1.6, pits: 2, tone: ['#38332f', '#a08a70'] },                           // flat slab
      { detail: 5, sx: 1.0, sy: .8, sz: .8, rough: .16, freq: 1.4, lumps: true, pits: 3, tone: ['#303034', '#9a9288'] },               // two lumps
      { detail: 5, sx: .95, sy: .92, sz: .94, rough: .09, freq: 2.2, pits: 9, tone: ['#3a3733', '#b0a496'] },                          // pitted ball
      { detail: 2, sx: 1.1, sy: 1.0, sz: .85, rough: .34, freq: 1.8, flat: true, facets: 2, tone: ['#26252a', '#7a736c'] },             // fractured chunk
      { detail: 4, sx: .5, sy: .5, sz: 1.9, rough: .3, freq: 1.5, pits: 1, tone: ['#33302f', '#8a6f5a'] },                              // long splinter
      { detail: 3, sx: 1.0, sy: .9, sz: .95, rough: .38, freq: 3.2, flat: true, facets: 3, tone: ['#2d2c30', '#85796d'] },             // rubble pile
      { detail: 5, sx: 1.7, sy: .72, sz: .78, rough: .12, freq: 1.2, lumps: true, pits: 7, tone: ['#2b2a2d', '#a39a8e'] },              // Itokawa-like peanut
      { detail: 5, sx: .96, sy: .86, sz: .96, rough: .17, freq: 2.6, pits: 12, tone: ['#1f1f22', '#6c6a69'] },                         // Bennu-like dark spinning top
      { detail: 5, sx: 2.1, sy: .6, sz: .66, rough: .1, freq: 1.1, pits: 8, tone: ['#34312e', '#b3a592'] },                            // Eros-like elongated saddle
    ];
    const geos = KINDS.map((k, seed) => {
      let g: import('three').BufferGeometry = new THREE.IcosahedronGeometry(1, weak ? Math.min(k.detail, 3) : k.detail);
      if (k.flat) g = g.toNonIndexed();
      const pa = g.attributes.position as import('three').BufferAttribute;
      const v = new THREE.Vector3(), dark = new THREE.Color(k.tone[0]), light = new THREE.Color(k.tone[1]), tone = new THREE.Color();
      const colors = new Float32Array(pa.count * 3);
      const pits = Array.from({ length: k.pits ?? 0 }, (_, i) => new THREE.Vector3(hash(i, seed, 1) - .5, hash(i, seed, 2) - .5, hash(i, seed, 3) - .5).normalize());
      const off = seed * 17.3;
      for (let i = 0; i < pa.count; i += 1) {
        v.fromBufferAttribute(pa, i).normalize();
        let radius = 1 + (fbm3(v.x * k.freq + off, v.y * k.freq + off, v.z * k.freq + off, 4) - .5) * 2 * k.rough;
        if (k.lumps) radius *= .72 + .5 * Math.exp(-((Math.abs(v.x) - .55) ** 2) / .22);     // pinched in the middle, fat at both ends
        let pitted = 0;
        for (const d of pits) { const q = v.distanceTo(d); pitted += .09 * Math.exp(-((q - .3) ** 2) / .01) - .17 * Math.exp(-(q * q) / .06); }
        radius += pitted;
        if (k.facets) radius = Math.round(radius * (6 + k.facets * 3)) / (6 + k.facets * 3);    // blunt steps give the broken, fractured look
        const grain = (vnoise(v.x * 18 + off, v.y * 18, v.z * 18) - .5) * .03;
        pa.setXYZ(i, v.x * (radius + grain) * k.sx, v.y * (radius + grain) * k.sy, v.z * (radius + grain) * k.sz);
        tone.copy(dark).lerp(light, THREE.MathUtils.clamp(.45 + (radius - 1) * 1.6 + pitted * 1.4 + (vnoise(v.x * 6 + off, v.y * 6, v.z * 6) - .5) * .5, 0, 1));
        tone.toArray(colors, i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      g.computeVertexNormals();
      return g;
    });
    for (let i = 0; i < geos.length * (weak ? 1 : 2); i += 1) {
      const mesh = new THREE.Mesh(geos[i % geos.length], mat);
      mesh.visible = false;
      scene.add(mesh);
      rocks.push({ mesh, on: false, t: 0, dur: 40, from: new THREE.Vector3(), to: new THREE.Vector3(), axis: new THREE.Vector3(0, 1, 0), spin: 0.1 });
    }
  }
  const spawnRock = (r: Rock) => {
    const z = -rnd(40, 108);
    const d = 10 - z;
    const halfH = Math.tan((55 / 2) * (Math.PI / 180)) * d;
    const halfW = halfH * camera.aspect;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const y0 = rnd(.28, .82) * halfH * (Math.random() < .5 ? -1 : 1);
    const enterHigh = Math.random() < .30;
    if (enterHigh) {
      r.from.set(dir * halfW * rnd(.37, .82), halfH + 5, z);
      r.to.set(-dir * (halfW + 7), -halfH * rnd(.38, .8), z);
    } else {
      r.from.set(-dir * (halfW + 5), y0, z);
      r.to.set(dir * (halfW + 7), y0 + rnd(-.30, .30) * halfH, z);
    }
    r.axis.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
    r.spin = rnd(0.06, 0.3);
    r.dur = rnd(16, 34);
    r.t = 0;
    r.rush = 0;
    r.mesh.scale.setScalar((Math.random() < .2 ? rnd(2.8, 5) : rnd(.45, 2.4)) * (d / 90));
    r.mesh.position.copy(r.from);
    r.mesh.visible = true;
    r.on = true;
  };
  const stepRocks = (dt: number) => {
    if (reduced) return;
    rockWait -= dt;
    if (rockWait <= 0) {
      const idle = rocks.filter((r) => !r.on);
      const free = idle[Math.floor(Math.random() * idle.length)];
      if (free && warpLevel() < .08 && rocks.filter((r) => r.on).length < (weak ? 2 : 8)) spawnRock(free);
      rockWait = rnd(1.2, 3.2);
    }
    for (const r of rocks) {
      if (!r.on) continue;
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) { r.on = false; r.mesh.visible = false; continue; }
      r.mesh.position.lerpVectors(r.from, r.to, k);
      // while warping, the drifting rocks are swept back toward the viewer too
      r.rush = (r.rush ?? 0) + dt * warpLevel() * 45;
      r.mesh.position.z += r.rush;
      if (r.mesh.position.z > 9) { r.on = false; r.mesh.visible = false; continue; }
      r.mesh.rotateOnAxis(r.axis, dt * r.spin);
    }
  };
  /* ── 4c. Warp meteors: they come out of the far distance and rush past the viewer, so it feels like flying forward ── */
  const warpRockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, transparent: true, opacity: 0 });
  rimLight(warpRockMat);
  const warpRocks = Array.from({ length: weak || Q.particles < .5 ? 4 : 10 }, (_, i) => {
    const mesh = new THREE.Mesh(rocks[i % rocks.length].mesh.geometry, warpRockMat);
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, pace: rnd(.7, 1.4), size: rnd(.25, .95), spin: rnd(.6, 2.4), live: false };
  });
  const placeWarpRock = (r: (typeof warpRocks)[number], z: number) => {
    // a ring around the line of flight: nothing comes straight at the face, perspective sweeps each one outward
    const a = rnd(0, Math.PI * 2), d = rnd(3, 14);
    r.mesh.position.set(Math.cos(a) * d * Math.max(1, camera.aspect), Math.sin(a) * d, z);
    r.live = true;
  };
  const stepWarpRocks = (dt: number, warp: number) => {
    warpRockMat.opacity = Math.min(1, warp * 1.6);
    for (const r of warpRocks) {
      if (warp < .02) { r.mesh.visible = r.live = false; continue; }
      if (!r.live) placeWarpRock(r, rnd(-90, -10));
      r.mesh.position.z += dt * (8 + 52 * warp) * r.pace;
      if (r.mesh.position.z > 9) placeWarpRock(r, rnd(-95, -70));
      r.mesh.visible = true;
      r.mesh.scale.setScalar(r.size * Math.min(1, (r.mesh.position.z + 96) / 30));   // grows in, never pops
      r.mesh.rotation.x += dt * r.spin;
      r.mesh.rotation.y += dt * r.spin * .6;
    }
  };

  /* ── 5. Comets: a bright head that flies in from outside the frame, slows toward the middle, dims and vanishes.
        The tail is a real particle trail: dust is shed from the head, keeps a little of its momentum, drifts,
        spreads into a haze and fades — so it keeps moving after the head slows down. All timings come from the
        editor (window.__cosmosCfg) with sensible defaults. ── */
  const COMETS = 10;
  const TAIL = 120;
  const PER = TAIL + 2; // 2 head points (halo + core) + tail particles
  const cp = new Float32Array(COMETS * PER * 3);
  const ca = new Float32Array(COMETS * PER);
  const cs = new Float32Array(COMETS * PER);
  const ct = new Float32Array(COMETS * PER);
  const cometGeo = new THREE.BufferGeometry();
  cometGeo.setAttribute('position', new THREE.BufferAttribute(cp, 3));
  cometGeo.setAttribute('aAlpha', new THREE.BufferAttribute(ca, 1));
  cometGeo.setAttribute('aSize', new THREE.BufferAttribute(cs, 1));
  cometGeo.setAttribute('aT', new THREE.BufferAttribute(ct, 1));
  const cometMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uScale: { value: 1 }, uRes: { value: new THREE.Vector2(1, 1) } },
    vertexShader: `attribute float aAlpha; attribute float aSize; attribute float aT; uniform float uScale; varying float vA; varying float vT;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vA = aAlpha; vT = aT; gl_PointSize = aSize * uScale * (24.0 / max(0.5, -mv.z)); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vA; varying float vT; uniform vec2 uRes;
      void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float soft = pow(smoothstep(1.0, 0.0, d), 1.7);
        vec3 head = vec3(1.0, 0.98, 0.94); vec3 mid = vec3(0.55, 0.95, 0.9); vec3 tail = vec3(0.35, 0.5, 0.95);
        vec3 col = vT < 0.0 ? head : mix(mix(head, mid, smoothstep(0.0, 0.28, vT)), tail, smoothstep(0.25, 1.0, vT));
        gl_FragColor = vec4(col, soft * vA); }`,
  });
  const cometPts = new THREE.Points(cometGeo, cometMat);
  cometPts.frustumCulled = false;
  scene.add(cometPts);
  type Dust = { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; vis: number };
  type Comet = { on: boolean; t: number; dur: number; from: number[]; to: number[]; len: number; head: number[]; prev: number[]; dust: Dust[]; acc: number; vis: number };
  const comets: Comet[] = Array.from({ length: COMETS }, () => ({ on: false, t: 0, dur: 10, from: [0, 0, 0], to: [0, 0, 0], len: 16, head: [0, 0, 0], prev: [0, 0, 0], acc: 0, vis: 0, dust: Array.from({ length: TAIL }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 1, life: 1, vis: 0 })) }));
  type CometCfg = { enabled: boolean; lifeMin: number; lifeMax: number; gapMin: number; gapMax: number; speed: number; tail: number; brightness: number; max: number };
  const cfg = (): CometCfg => ({ enabled: true, lifeMin: 7, lifeMax: 15, gapMin: 1, gapMax: 4, speed: 1, tail: 1.2, brightness: 1, max: 6, ...((window as unknown as { __cosmosCfg?: Partial<CometCfg> }).__cosmosCfg ?? {}) });
  const tailN = weak ? 60 : TAIL; // fewer dust specks on phones (fill-rate bound)
  let nextComet = 1.2;
  const spawnComet = (c: Comet) => {
    const k = cfg();
    const a = rnd(0, Math.PI * 2);
    const lo = Math.max(1, Math.min(k.lifeMin, k.lifeMax)); const hi = Math.max(lo, k.lifeMax);
    c.on = true; c.t = 0; c.vis = 0; c.acc = 0;
    c.dur = rnd(lo, hi);
    const to = [rnd(-9, 9), rnd(-5, 5), rnd(-78, -50)];                                // melts into the far middle
    const from = [Math.cos(a) * rnd(34, 46), Math.sin(a) * rnd(20, 28), rnd(-30, -10)]; // just outside the frame
    const sp = Math.max(0.3, Math.min(3, k.speed));                                    // speed = how far it travels in its lifetime
    c.to = to; c.from = from.map((f, i) => to[i] + (f - to[i]) * sp);
    c.head = [...c.from]; c.prev = [...c.from];
    for (const d of c.dust) d.age = d.life;
  };
  (window as unknown as { __cosmosSpawn?: () => void }).__cosmosSpawn = () => { const free = comets.find((c) => !c.on); if (free) spawnComet(free); };
  const stepComets = (dt: number, time: number) => {
    if (reduced) return;
    const k = cfg();
    if (k.enabled && time > nextComet) {
      const active = comets.filter((c) => c.on).length;
      const free = comets.find((c) => !c.on && c.dust.every((d) => d.age >= d.life));
      if (free && active < Math.min(weak ? 3 : COMETS, k.max)) spawnComet(free);
      const lo = Math.max(0.2, Math.min(k.gapMin, k.gapMax)); const hi = Math.max(lo, k.gapMax);
      nextComet = time + rnd(lo, hi);
    }
    let any = false;
    comets.forEach((c, ci) => {
      const base = ci * PER;
      let live = false;
      if (c.on) {
        c.t += dt / c.dur;
        const u = Math.min(1, c.t);
        const e = 1 - Math.pow(1 - u, 2.6); // fast entry, then it drifts and nearly stops
        c.prev = c.head;
        c.head = [c.from[0] + (c.to[0] - c.from[0]) * e, c.from[1] + (c.to[1] - c.from[1]) * e, c.from[2] + (c.to[2] - c.from[2]) * e];
        c.vis = Math.min(1, u * 9) * Math.pow(1 - Math.pow(u, 1.8), 1.3);
        // shed dust from the head; it keeps a fraction of the head's velocity so it streams behind
        const life = Math.max(0.3, k.tail);
        c.acc += (tailN / life) * 0.92 * dt;
        const hv = [(c.head[0] - c.prev[0]) / Math.max(dt, 1e-3), (c.head[1] - c.prev[1]) / Math.max(dt, 1e-3), (c.head[2] - c.prev[2]) / Math.max(dt, 1e-3)];
        while (c.acc >= 1) {
          c.acc -= 1;
          const d = c.dust.find((q, qi) => qi < tailN && q.age >= q.life);
          if (!d) break;
          const spread = 0.35 + (1 - u) * 0.5;
          d.x = c.head[0] + rnd(-0.12, 0.12); d.y = c.head[1] + rnd(-0.12, 0.12); d.z = c.head[2] + rnd(-0.12, 0.12);
          d.vx = hv[0] * rnd(0.05, 0.3) + rnd(-1, 1) * spread * 2.2; d.vy = hv[1] * rnd(0.05, 0.3) + rnd(-1, 1) * spread * 2.2; d.vz = hv[2] * rnd(0.05, 0.3) + rnd(-1, 1) * spread * 2.2;
          d.age = 0; d.life = life * rnd(0.7, 1.3); d.vis = c.vis;
        }
        if (c.t >= 1) c.on = false;
      }
      const drag = Math.exp(-0.9 * dt);
      for (let i = 0; i < TAIL; i += 1) {
        const d = c.dust[i];
        const idx = base + 2 + i;
        if (d.age >= d.life) { ca[idx] = 0; continue; }
        live = true;
        d.age += dt;
        d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
        d.vx *= drag; d.vy *= drag; d.vz *= drag;
        const s = Math.min(1, d.age / d.life);
        const kk = idx * 3;
        cp[kk] = d.x; cp[kk + 1] = d.y; cp[kk + 2] = d.z;
        ca[idx] = Math.pow(1 - s, 1.35) * 0.55 * d.vis * k.brightness;
        cs[idx] = 12 + s * 62;
        ct[idx] = s;
      }
      for (let j = 0; j < 2; j += 1) {
        const kk = (base + j) * 3;
        cp[kk] = c.head[0]; cp[kk + 1] = c.head[1]; cp[kk + 2] = c.head[2];
        ca[base + j] = c.on ? (j === 0 ? 0.42 : 1) * c.vis * k.brightness : 0;
        cs[base + j] = j === 0 ? 120 : 20;
        ct[base + j] = -1;
      }
      if (c.on || live) any = true;
    });
    cometPts.visible = any;
    (cometGeo.attributes.position as import('three').BufferAttribute).needsUpdate = true;
    (cometGeo.attributes.aAlpha as import('three').BufferAttribute).needsUpdate = true;
    (cometGeo.attributes.aSize as import('three').BufferAttribute).needsUpdate = true;
    (cometGeo.attributes.aT as import('three').BufferAttribute).needsUpdate = true;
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
    lens?.resize(renderer, w, h);
    post?.resize(w, h, renderer.getPixelRatio());
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    skyCamera.aspect = camera.aspect;
    skyCamera.updateProjectionMatrix();
    const scale = (h / 800) * renderer.getPixelRatio();
    for (const m of mats) {
      m.uniforms.uScale.value = scale;
      m.uniforms.uRes.value.set(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
    }
    cometMat.uniforms.uScale.value = scale;
    mwMat.uniforms.uRes.value.set(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
    placePlanets();
    solar.resize(camera.aspect);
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
    if (reduced || event.pointerType === 'touch') return;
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
    scrollTarget = reduced ? 0 : window.scrollY / max;
  };
  if (fine) window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // DOM decorations (butterflies, orbits) speed up with the same energy
  const decorAnimations = () =>
    [...document.querySelectorAll('.fly, .fly__wings, .character-stage__orbit, .exhibit-panel')].flatMap((el) => el.getAnimations());
  let decor = decorAnimations();
  const decorTimer = window.setTimeout(() => { decor = decorAnimations(); }, 1500);

  let flow = 0;
  let activeTime = 0;
  let acc = 0;
  // Paced by the shared clock (the same one that drives the black hole), so sky and hole always share a frame.
  const hdMode = document.documentElement.dataset.quality === 'hd';
  // HD is the calm mode: ~15 fps, and ~10 fps once nobody has touched the page for a few seconds. Full keeps ~30 fps.
  const interval = () => isCosmicMotionReduced() ? 33 : perfLevel() >= 2 ? 56 : warpLevel() > .02 && perfLevel() === 0 ? 16 : weak ? 39 : hdMode ? (idleFor() > 6000 ? 96 : 66) : idleFor() > 8000 ? 40 : 32;   // smoother while rushing; Full eases a little when nobody touches the page
  const frame = (now: number, since: number) => {
    const dt = Math.min(since / 1000, .05);
    const oldReduction = reduced;
    reduced = isCosmicMotionReduced();
    if (reduced !== oldReduction) {
      onScroll();
      target.x = target.y = 0;
    }
    if (!reduced) activeTime += dt;
    const t = activeTime;

    const dy = window.scrollY - lastScrollY;
    lastScrollY = window.scrollY;
    const wanted = Math.max(-6, Math.min(6, dy / Math.max(1, dt * 700)));
    energy += (wanted - energy) * Math.min(1, dt * (Math.abs(wanted) > Math.abs(energy) ? 6 : 1.4)); // fast attack, slow release
    const mag = Math.abs(energy);
    pull += (mag - pull) * Math.min(1, dt * 3);
    // Resting: no travel at all (particles only wander). Scrolling: they are pulled away into the distance.
    const warp = reduced ? 0 : warpLevel();
    flow += reduced ? 0 : dt * (energy * 9 - warp * 42);   // negative flow: the stars come toward the viewer
    const speed = reduced ? 0 : 0.35 + mag * 3.2;

    for (const m of mats) {
      m.uniforms.uTime.value = t;
      m.uniforms.uFlow.value = flow;
    }
    for (const item of turning) item.obj.rotation.z += dt * item.speed * speed * (reduced ? 0 : 1);

    stepComets(dt, t);
    stepRocks(dt);
    stepWarpRocks(dt, warp);

    for (const p of planets) {
      const base = p.holder.userData.base as [number, number] | undefined;
      if (!base) continue;
      p.holder.position.set(base[0] - pos.x * p.par * 1.6, base[1] + scrollP * p.par * 18 - pos.y * p.par * 0.8, p.z);
      p.mesh.rotation.y += reduced ? 0 : dt * p.spin * 0.5;   // slow and constant: fast spin made the surface shimmer dark/light while scrolling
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

    solar.update(dt, t, reduced);
    if (rockSun) { const li = solar.light(); rockSun.color.setRGB(li.r, li.g, li.b); rockSun.position.set(li.x * 6, li.y * 4, 3); rockSun.intensity = .34; }   // the rocks only catch the glow of the world that is near
    renderer.clear();
    renderer.render(sky, skyCamera);
    const warped = (document.documentElement.dataset.scene === 'hero' || warpLevel() > .02) && lens?.start(renderer, now, t);
    if (warped) renderer.clear();
    else renderer.clearDepth();
    if (post) post.run(renderer, t, () => solar.render(renderer)); else solar.render(renderer);
    renderer.clearDepth();
    renderer.render(scene, camera);
    if (warped) lens?.finish(renderer);
  };
  const stopPerf = onPerfChange((level) => {
    renderer.setPixelRatio(Math.min(baseDpr, level >= 2 ? .6 : .75));
    window.dispatchEvent(new Event('resize'));
  });
  const clock = subscribe(frame, interval);
  canvas.classList.add('is-ready');

  return () => {
    clock.dispose();
    window.clearTimeout(decorTimer);
    window.removeEventListener('resize', resize);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('scroll', onScroll);
    mwTexture.dispose();
    removeEventListener('portfolio:chapter', changeOrbit);
    removeEventListener('portfolio:journey', onJourney);
    removeEventListener('portfolio:shading', onShading);
    stopPlanetDrag?.();
    lens?.dispose();
    post?.dispose();
    stopPerf();
    renderer.dispose();
  };
}
