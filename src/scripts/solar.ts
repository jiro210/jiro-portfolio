/**
 * Moon, Earth and Mars: three real-looking bodies that live in the space background.
 * They are drawn in their own pass with an orthographic camera, so a huge planet is never stretched by perspective.
 * Each page ("scene") gives every body a target place and size; the bodies glide there (never snap), so scrolling
 * from one page to the next feels like the camera swinging toward another world.
 */
import type * as T from 'three';

export type BodyId = 'moon' | 'earth' | 'mars';
/** x, y in screen units (-1..1, y up), r = radius as a fraction of the viewport height. */
type Spot = { x: number; y: number; r: number; spin?: number };
export type SolarScene = Record<BodyId, Spot>;

/** Where every body sits on each page. Left to right and bottom to top by default: Moon, Earth, Mars. */
export const SCENES: Record<string, SolarScene> = {
  hero:         { moon: { x: -0.84, y: -0.66, r: 0.1 },  earth: { x: 0.4, y: -2.14, r: 0.92 },  mars: { x: 0.86, y: 0.7, r: 0.085 } },
  works:        { moon: { x: -1.0, y: -0.3, r: 0.4 },  earth: { x: 0.74, y: 0.62, r: 0.1 },    mars: { x: 0.92, y: -0.72, r: 0.05 } },
  services:     { moon: { x: -0.62, y: -0.82, r: 0.06 }, earth: { x: -0.86, y: 0.62, r: 0.09 },  mars: { x: 1.02, y: 0.0, r: 0.44 } },
  skills:       { moon: { x: 0.8, y: 0.68, r: 0.08 },    earth: { x: 0.9, y: -0.78, r: 0.1 },    mars: { x: -1.0, y: -0.05, r: 0.42 } },
  illustration: { moon: { x: 0.86, y: 0.74, r: 0.07 },   earth: { x: -0.82, y: -0.64, r: 0.9, spin: 3 }, mars: { x: 0.94, y: -0.8, r: 0.05 } },
  character:    { moon: { x: -0.7, y: 0.64, r: 0.16 },   earth: { x: 0.35, y: -2.1, r: 0.88 },   mars: { x: 0.88, y: 0.74, r: 0.06 } },
  contact:      { moon: { x: -0.86, y: -0.7, r: 0.09 },  earth: { x: 0.1, y: -2.14, r: 0.92 },   mars: { x: 0.9, y: 0.66, r: 0.07 } },
};

const NOISE = /* glsl */ `
  float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(h31(i+vec3(0,0,0)),h31(i+vec3(1,0,0)),f.x), mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x), mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
  float fbm(vec3 p){ float a = 0.5, v = 0.0; for (int i = 0; i < 5; i++) { v += a * n3(p); p *= 2.03; a *= 0.5; } return v; }
  float crat(vec3 p){ float c = 0.0;
    for (int o = 0; o < 3; o++) { vec3 q = p * (9.0 + float(o) * 9.0); vec3 id = floor(q); vec3 f = fract(q); float best = 1.5;
      for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 g = vec3(float(x), float(y), float(z)); vec3 off = vec3(h31(id + g), h31(id + g + 7.3), h31(id + g + 13.1)); best = min(best, length(g + off - f)); }
      float rim = smoothstep(0.28, 0.4, best) - smoothstep(0.4, 0.6, best); float bowl = 1.0 - smoothstep(0.0, 0.34, best);
      c += (rim * 0.55 - bowl * 0.6) / (1.0 + float(o) * 0.9); }
    return c; }
`;

const VERT = /* glsl */ `
  varying vec3 vP; varying vec3 vN;
  void main(){ vP = normalize(position); vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
/** Longitude/latitude lookup that turns with the planet without turning the light: the sphere itself never rotates. */
const UV = /* glsl */ `
  const float PI = 3.14159265;
  vec2 lonlat(vec3 p, float rot, float tilt){
    float c = cos(tilt), s = sin(tilt); p = vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z);
    return vec2(fract(atan(p.z, p.x) / (2.0 * PI) + 0.5 + rot), asin(clamp(p.y, -1.0, 1.0)) / PI + 0.5);
  }
`;

export type Solar = {
  render: (renderer: T.WebGLRenderer) => void;
  update: (dt: number, t: number, pointer: { x: number; y: number }, scrollP: number) => void;
  resize: (aspect: number) => void;
  setScene: (name: string) => void;
};

export function createSolar(THREE: typeof T, opts: { weak: boolean; reduced: boolean; basePath?: string }): Solar {
  const { weak, reduced } = opts;
  const base = opts.basePath ?? '/textures/';
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1.6, 1.6, 1, -1, -10, 10);
  const L = new THREE.Vector3(-0.72, 0.42, 0.55).normalize();   // one sun for the whole system
  const loader = new THREE.TextureLoader();
  const seg = weak ? 48 : 96;

  const tex = (file: string, wrapS = true) => {
    const t = loader.load(base + file);
    t.colorSpace = THREE.NoColorSpace;            // the shaders work directly in display space
    t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
    t.anisotropy = 1;
    if (wrapS) t.wrapS = THREE.RepeatWrapping;
    return t;
  };

  const common = { uLight: { value: L }, uRot: { value: 0 } };

  /* ── Earth ── */
  const earthMat = new THREE.ShaderMaterial({
    uniforms: { ...common, uDay: { value: tex('earth.jpg') }, uNight: { value: tex('earth-night.png') }, uSpec: { value: tex('earth-spec.jpg') }, uClouds: { value: tex('earth-clouds.png') } },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D uDay; uniform sampler2D uNight; uniform sampler2D uSpec; uniform sampler2D uClouds; uniform vec3 uLight; uniform float uRot;
      varying vec3 vP; varying vec3 vN; ${UV}
      void main(){
        vec3 n = normalize(vN); vec3 V = vec3(0.0, 0.0, 1.0);
        vec2 uv = lonlat(vP, uRot, 0.41);
        vec2 uc = lonlat(vP, uRot * 1.35 + 0.02, 0.41);
        float ndl = dot(n, uLight);
        float lit = smoothstep(-0.12, 0.42, ndl);
        float diff = max(ndl, 0.0);
        vec3 day = texture2D(uDay, uv).rgb;
        day = pow(day, vec3(1.08)) * 1.06;
        vec4 cl = texture2D(uClouds, uc);
        float cloud = clamp(max(cl.a, max(cl.r, max(cl.g, cl.b)) * 0.0) * 1.0, 0.0, 1.0);
        float cshadow = texture2D(uClouds, uc + vec2(0.0016, -0.0022)).a;
        day *= 1.0 - cshadow * 0.28 * lit;
        vec3 col = day * (0.035 + diff * 1.05);
        // ocean glint
        float sp = texture2D(uSpec, uv).r;
        vec3 H = normalize(uLight + V);
        col += vec3(0.75, 0.88, 1.0) * pow(max(dot(n, H), 0.0), 70.0) * sp * 0.75 * lit;
        // clouds, lit like the ground, with a soft warm edge at the terminator
        vec3 cc = vec3(0.97, 0.98, 1.0) * (0.04 + diff * 1.06);
        cc += vec3(1.0, 0.55, 0.3) * smoothstep(0.0, 0.18, ndl) * (1.0 - smoothstep(0.18, 0.4, ndl)) * 0.25;
        col = mix(col, cc, cloud * 0.92);
        // city lights on the dark side
        vec3 nl = texture2D(uNight, uv).rgb;
        col += nl * vec3(1.0, 0.72, 0.42) * (1.0 - smoothstep(-0.02, 0.16, ndl)) * (1.0 - cloud * 0.8) * 1.15;
        // thin blue atmosphere hugging the limb, stronger on the sunlit side
        float fr = pow(1.0 - max(dot(n, V), 0.0), 3.6);
        col += vec3(0.42, 0.62, 1.0) * pow(fr, 1.3) * (0.06 + 0.42 * lit);
        col += vec3(0.9, 0.35, 0.25) * fr * smoothstep(-0.12, 0.05, ndl) * (1.0 - smoothstep(0.05, 0.24, ndl)) * 0.5;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const glowMat = (color: string, k: number) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uLight: { value: L }, uK: { value: k } },
    vertexShader: 'varying vec3 vN; void main(){ vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uColor; uniform vec3 uLight; uniform float uK; varying vec3 vN;
      void main(){ float i = pow(max(0.0, 0.74 - dot(vN, vec3(0.0, 0.0, 1.0))), 3.0) * uK; float side = 0.35 + 0.65 * smoothstep(-0.5, 0.6, dot(normalize(vec3(vN.xy, 0.2)), uLight)); gl_FragColor = vec4(uColor * i * side, i * side); }`,
  });

  /* ── Moon: the real photo, plus fine crater noise so it stays sharp when it is large ── */
  const moonMat = new THREE.ShaderMaterial({
    uniforms: { ...common, uMap: { value: tex('moon.jpg') } },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform vec3 uLight; uniform float uRot; varying vec3 vP; varying vec3 vN; ${UV} ${NOISE}
      void main(){
        vec3 n = normalize(vN); float ndl = dot(n, uLight);
        vec2 uv = lonlat(vP, uRot, 0.0);
        vec3 tcol = texture2D(uMap, uv).rgb;
        float g = dot(tcol, vec3(0.333));
        float fine = 0.95 + 0.1 * fbm(vP * 22.0);
        vec3 col = tcol * fine * 1.02;
        col = mix(vec3(g), col, 0.85) * vec3(1.0, 0.985, 0.97);
        float diff = pow(max(ndl, 0.0), 0.85);
        col *= 0.02 + diff * 1.08;
        float fr = pow(1.0 - max(n.z, 0.0), 4.0);
        col += vec3(0.5, 0.5, 0.65) * fr * 0.05 * smoothstep(-0.1, 0.4, ndl);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });

  /* ── Mars: rust-coloured dust, dark basalt regions, bright polar caps, a faint butterscotch haze ── */
  const marsMat = new THREE.ShaderMaterial({
    uniforms: { ...common },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform vec3 uLight; uniform float uRot; varying vec3 vP; varying vec3 vN; ${UV} ${NOISE}
      void main(){
        vec3 n = normalize(vN); float ndl = dot(n, uLight);
        float a = uRot * 2.0 * PI; float ca = cos(a), sa = sin(a);
        vec3 p = vec3(vP.x * ca - vP.z * sa, vP.y, vP.x * sa + vP.z * ca);
        float big = fbm(p * 2.2 + 3.0);
        float mid = fbm(p * 6.0 + 9.0);
        float fine = fbm(p * 34.0);
        vec3 dust = mix(vec3(0.62, 0.30, 0.16), vec3(0.80, 0.50, 0.30), mid);
        vec3 basalt = vec3(0.24, 0.15, 0.12);
        float dark = smoothstep(0.52, 0.66, big + 0.18 * mid - 0.1 * abs(p.y));
        vec3 col = mix(dust, basalt, dark * 0.78);
        float c = crat(p * 0.8);
        col *= 0.9 + 0.22 * c; col *= 0.82 + 0.3 * fine;
        float cap = smoothstep(0.84, 0.92, abs(p.y) + 0.04 * mid);
        col = mix(col, vec3(0.92, 0.9, 0.88), cap * 0.9);
        float diff = max(ndl, 0.0);
        col *= 0.025 + diff * 1.1;
        float fr = pow(1.0 - max(n.z, 0.0), 3.4);
        col += vec3(0.95, 0.55, 0.32) * fr * 0.34 * smoothstep(-0.1, 0.5, ndl);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });

  type Body = { id: BodyId; group: T.Group; mesh: T.Mesh; x: number; y: number; r: number; spin: number; rot: number; par: number; ph: number; mat: T.ShaderMaterial; speed: number };
  const bodies: Record<BodyId, Body> = {} as Record<BodyId, Body>;
  const make = (id: BodyId, mat: T.ShaderMaterial, glow: [string, number, number][], par: number, speed: number, start: Spot) => {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.66)), mat);
    group.add(mesh);
    for (const [color, scale, k] of glow) { const g = new THREE.Mesh(new THREE.SphereGeometry(scale, 48, 32), glowMat(color, k)); group.add(g); }
    scene.add(group);
    bodies[id] = { id, group, mesh, x: start.x, y: start.y, r: start.r, spin: 1, rot: Math.random(), par, ph: Math.random() * 6.28, mat, speed };
  };
  const S0 = SCENES.hero;
  make('earth', earthMat, [['#7aa8ff', 1.032, 0.8], ['#3f6fe0', 1.075, 0.3]], 0.5, 0.0035, S0.earth);
  make('moon', moonMat, [['#b8b8d8', 1.03, 0.25]], 1.0, 0.0016, S0.moon);
  make('mars', marsMat, [['#ff9a5c', 1.03, 0.5]], 0.85, 0.0028, S0.mars);
  bodies.earth.group.renderOrder = 0;

  let target: SolarScene = SCENES.hero;
  let aspect = 1.6;
  const setScene = (name: string) => { target = SCENES[name] ?? SCENES.hero; };

  const update: Solar['update'] = (dt, t, pointer, scrollP) => {
    const k = 1 - Math.exp(-dt * (reduced ? 6 : 2.1));      // gliding speed
    const narrow = Math.min(1, aspect / 1.15);               // keep huge planets from exceeding the width on tall screens
    for (const id of ['earth', 'moon', 'mars'] as BodyId[]) {
      const b = bodies[id]; const s = target[id];
      const big = s.r > 0.3;
      const rt = s.r * (big ? narrow : 1);
      const yt = big ? s.y + (s.r - rt) * 2 : s.y;            // on tall screens the planet shrinks but keeps its top edge where it was
      b.x += (s.x - b.x) * k; b.y += (yt - b.y) * k; b.r += (rt - b.r) * k;
      b.spin += ((s.spin ?? 1) - b.spin) * k;
      b.rot += reduced ? 0 : dt * b.speed * b.spin;
      const u = (b.mat.uniforms.uRot as { value: number }); u.value = b.rot;
      // idle drift + a gentle response to the pointer (small bodies react more) + a slow drift with scrolling
      const dx = Math.sin(t * 0.11 + b.ph) * 0.012 - pointer.x * 0.03 * b.par;
      const dy = Math.cos(t * 0.09 + b.ph) * 0.01 + pointer.y * 0.026 * b.par + (scrollP - 0.5) * 0.04 * b.par;
      const R = b.r * 2;
      b.group.position.set((b.x + dx) * aspect, b.y + dy, 0);
      b.group.scale.setScalar(Math.max(0.0001, R));
      b.group.visible = R > 0.004;
    }
  };
  const resize = (a: number) => {
    aspect = a;
    cam.left = -a; cam.right = a; cam.top = 1; cam.bottom = -1; cam.updateProjectionMatrix();
  };
  const render = (renderer: T.WebGLRenderer) => { renderer.render(scene, cam); };
  resize(aspect);
  return { render, update, resize, setScene };
}
