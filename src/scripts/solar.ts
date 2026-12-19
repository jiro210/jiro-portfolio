/**
 * Moon, Earth and Jupiter: three real-looking bodies that live in the space background.
 * They are drawn in their own pass with an orthographic camera, so a huge planet is never stretched by perspective.
 * Each page ("scene") gives every body a target place and size; the bodies glide there (never snap), so scrolling
 * from one page to the next feels like the camera swinging toward another world.
 */
import type * as T from 'three';
import { poke } from './clock';
import { warpLevel } from './warp-state';
import { bodyIds, limitPlanetRadii, planFlyby, planPlanetArcs, type BodyId, type Layout } from './planet-paths';

/** x, y in screen units (-1..1, y up), r = radius as a fraction of the viewport height. */
type Spot = { x: number; y: number; r: number; depth: number };
export type SolarScene = Record<BodyId, Spot>;

/** Where each body sits on each page. */
export const SCENES: Record<string, SolarScene> = {
  hero: { moon: { x: -0.78, y: -0.58, r: 0.098, depth: .70 }, earth: { x: .37, y: -1.96, r: .88, depth: .16 }, jupiter: { x: .82, y: .52, r: .065, depth: .85 } },
  // Tabs rotate the planets in a fixed cycle (Home → Models → Hire → Contact): lead (big, bottom right) → lower left → upper right → lead.
  // Home: Earth leads. Models: Jupiter. Hire: Moon. Contact: Earth again.
  skills: { moon: { x: .84, y: -.76, r: .42, depth: .26 }, earth: { x: .86, y: .55, r: .1, depth: .7 }, jupiter: { x: -1.02, y: -.05, r: .085, depth: .8 } },
  gallery: { moon: { x: .88, y: .73, r: .07, depth: .84 }, earth: { x: -.96, y: -.74, r: .65, depth: .23 }, jupiter: { x: .85, y: -.71, r: .052, depth: .91 } },
  models: { moon: { x: .88, y: .6, r: .07, depth: .8 }, earth: { x: -.9, y: -.55, r: .12, depth: .68 }, jupiter: { x: .96, y: -.8, r: .42, depth: .26 } },
  contact: { moon: { x: -.93, y: -.5, r: .1, depth: .6 }, earth: { x: .51, y: -2.15, r: .91, depth: .22 }, jupiter: { x: .87, y: .62, r: .07, depth: .83 } },
};

/** HD = the light build: fewer texture reads and noise octaves per pixel, and the maps it never samples are not downloaded. */
const HD = typeof document !== 'undefined' && document.documentElement.dataset.quality === 'hd';
const NOISE = /* glsl */ `
  float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(h31(i+vec3(0,0,0)),h31(i+vec3(1,0,0)),f.x), mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x), mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
  float fbm(vec3 p){ float a = 0.5, v = 0.0; for (int i = 0; i < ${HD ? 2 : 5}; i++) { v += a * n3(p); p *= 2.03; a *= 0.5; } return v; }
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
const TAU = Math.PI * 2;
const wrapTurn = (value: number) => ((value % 1) + 1) % 1;
const earthStart = .965;

export type Solar = {
  render: (renderer: T.WebGLRenderer) => void;
  update: (dt: number, t: number, reduced: boolean) => void;
  resize: (aspect: number) => void;
  setScene: (name: string) => void;
  hitPlanet: (x: number, y: number) => BodyId | null;
  turnPlanet: (id: BodyId, angle: number) => void;
  releasePlanet: (id: BodyId, velocity: number) => void;
};

export function createSolar(THREE: typeof T, opts: { weak: boolean; basePath?: string; initial?: string }): Solar {
  const { weak } = opts;
  const base = opts.basePath ?? '/textures/';
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1.6, 1.6, 1, -1, -10, 10);
  const L = new THREE.Vector3(-0.72, 0.42, 0.55).normalize();   // one sun for the whole system
  const loader = new THREE.TextureLoader();
  const seg = weak ? 48 : HD ? 64 : 96;

  // Textures are fetched only when their planet first shows (or, for the others, once the browser is idle): the first paint no longer waits for ~1 MB of images.
  const pending: Record<string, (() => void)[]> = { earth: [], moon: [], jupiter: [] };
  const ensure = (id: string) => { const q = pending[id]; if (!q?.length) return; pending[id] = []; q.forEach((go) => go()); };
  const tex = (owner: 'earth' | 'moon' | 'jupiter', file: string, mipmaps = false, loaded?: () => void) => {
    const t = new THREE.Texture();
    t.colorSpace = THREE.NoColorSpace;            // the shaders work directly in display space
    t.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = mipmaps;
    t.wrapS = THREE.RepeatWrapping;
    pending[owner].push(() => loader.load(base + file, (src) => {
      // HD: shrink big maps to 1024 px wide before they go to the GPU (a 2048×1024 map costs ~11 MB of video memory with mipmaps; 1024 wide costs a quarter of that).
      let image = src.image as HTMLImageElement | HTMLCanvasElement;
      if (HD && image.width > 1024) {
        const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.max(1, Math.round(image.height * 1024 / image.width));
        const g = cv.getContext('2d'); if (g) { g.imageSmoothingQuality = 'medium'; g.drawImage(image, 0, 0, cv.width, cv.height); image = cv; }
      }
      t.image = image; t.format = src.format; t.needsUpdate = true; loaded?.(); poke(900);
    }));
    return t;
  };

  const common = () => ({ uLight: { value: L }, uRot: { value: 0 }, uExposure: { value: 1 } });

  /* ── Earth ── */
  const referenceReady = { value: 0 };
  const reference = tex('earth', 'earth-reference.webp', true, () => { referenceReady.value = 1; });
  reference.wrapS = THREE.ClampToEdgeWrapping;
  const earthMat = new THREE.ShaderMaterial({
    uniforms: {
      ...common(),
      uLight: { value: new THREE.Vector3(-.43, .84, .31).normalize() },
      uDay: { value: tex('earth', 'earth-blue-marble-2k.webp', true) },
      ...(HD ? {} : { uNight: { value: tex('earth', 'earth-night.webp') }, uSpec: { value: tex('earth', 'earth-spec.webp') } }),
      uClouds: { value: tex('earth', 'earth-clouds.webp', true) },
      uCloudRot: { value: 0 },
      uReference: { value: reference },
      uReferenceReady: referenceReady,
    },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D uDay; ${HD ? '' : 'uniform sampler2D uNight; uniform sampler2D uSpec;'} uniform sampler2D uClouds;
      uniform vec3 uLight; uniform float uRot, uCloudRot, uExposure;
      uniform sampler2D uReference; uniform float uReferenceReady;
      varying vec3 vP; varying vec3 vN; ${UV}
      void main(){
        float tilt = radians(23.44);
        float ct = cos(tilt), st = sin(tilt);
        mat2 alignPole = mat2(ct, st, -st, ct);
        vec3 sphere = normalize(vP);
        sphere.xy = alignPole * sphere.xy;
        // The portrait and the world map use the same fixed polar axis.
        float turn = (uRot - ${earthStart}) * 2.0 * PI;
        float s = sin(turn), c = cos(turn);
        vec3 photo = sphere;
        photo.xz = mat2(c, -s, s, c) * photo.xz;
        photo.xy = mat2(ct, -st, st, ct) * photo.xy;
        vec2 plate = (vec2(1394.0, 1276.0) + vec2(photo.x, -photo.y) * 1010.0) / vec2(2100.0, 1575.0);
        float border = min(min(plate.x, 1.0 - plate.x), min(plate.y, 1.0 - plate.y));
        // Feather into the spherical map before sampling the photographic horizon, whose blue rim would stretch with the UVs.
        float disk = 1.0 - smoothstep(.78, .96, length(photo.xy));
        float mask = smoothstep(.005, .095, border) * smoothstep(.14, .36, photo.z) * disk * smoothstep(.30, .82, c) * uReferenceReady;
        vec3 referenceColor = texture2D(uReference, vec2(plate.x, 1.0 - plate.y)).rgb * vec3(.94, .97, 1.0);
        referenceColor *= mix(.73, .97, smoothstep(.12, .99, photo.y));
        if (mask > .998) { gl_FragColor = vec4(referenceColor * uExposure, 1.0); return; }
        vec3 n = normalize(vN); vec3 V = vec3(0.0, 0.0, 1.0);
        // Equirectangular map, latitude and longitude from the tilted globe.
        vec2 globe = vec2(.5 + atan(sphere.x, sphere.z) / (2.0 * PI), asin(clamp(sphere.y, -1.0, 1.0)) / PI + .5);
        vec2 uv = globe + vec2(uRot, 0.0);
        vec2 uc = globe + vec2(uCloudRot, 0.0);
        float ndl = dot(n, uLight);
        float lit = smoothstep(-.19, .32, ndl);
        float diff = pow(max(ndl, 0.0), .65);
        vec3 day = texture2D(uDay, uv).rgb;
        ${HD ? 'float ocean = smoothstep(.04, .2, day.b - day.r);' : 'float ocean = texture2D(uSpec, uv).r;'}
        float groundLuma = dot(day, vec3(.2126, .7152, .0722));
        day = pow(mix(day, vec3(groundLuma), .29), vec3(.98)) * vec3(.76, .89, 1.04);
        day += vec3(.015, .066, .142) * ocean;
        float cloud = smoothstep(.04, .89, texture2D(uClouds, uc).a);
        ${HD ? '' : 'float cshadow = texture2D(uClouds, uc + vec2(.0016, -.0022)).a; day *= 1.0 - cshadow * .16 * lit;'}
        vec3 col = day * (.012 + diff * .87 + lit * .07);
        vec3 H = normalize(uLight + V);
        col += vec3(.63, .82, 1.0) * pow(max(dot(n, H), 0.0), 39.0) * ocean * .36 * lit;
        vec3 cc = mix(vec3(.44, .54, .70), vec3(.86, .94, 1.0), lit) * (.036 + diff * 1.05);
        col = mix(col, cc, cloud * .86);
        ${HD ? '' : 'vec3 nl = texture2D(uNight, uv).rgb; col += nl * vec3(1.0, .74, .5) * (1.0 - smoothstep(-.07, .17, ndl)) * (1.0 - cloud * .7) * .72;'}
        float fr = pow(1.0 - max(dot(n, V), 0.0), 4.7);
        col += vec3(.14, .37, .66) * fr * (.025 + .47 * lit);
        col += vec3(.33, .58, .87) * pow(fr, 2.8) * lit * .14;
        gl_FragColor = vec4(mix(col, referenceColor, mask) * uExposure, 1.0);
      }`,
  });
  const glowMat = (color: string, k: number) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uLight: { value: L }, uK: { value: k }, uExposure: { value: 1 } },
    vertexShader: 'varying vec3 vN; void main(){ vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uColor; uniform vec3 uLight; uniform float uK; uniform float uExposure; varying vec3 vN;
      void main(){ float i = pow(max(0.0, 0.74 - dot(vN, vec3(0.0, 0.0, 1.0))), 3.0) * uK; float side = 0.35 + 0.65 * smoothstep(-0.5, 0.6, dot(normalize(vec3(vN.xy, 0.2)), uLight)); gl_FragColor = vec4(uColor * i * side, i * side * uExposure); }`,
  });

  /* ── Moon: the real photo, plus fine crater noise so it stays sharp when it is large ── */
  const moonMat = new THREE.ShaderMaterial({
    uniforms: { ...common(), uMap: { value: tex('moon', 'moon.jpg') }, uTint: { value: new THREE.Vector3(1, 1, 1) } },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform vec3 uLight; uniform vec3 uTint; uniform float uRot; uniform float uExposure; varying vec3 vP; varying vec3 vN; ${UV} ${NOISE}
      void main(){
        vec3 n = normalize(vN); float ndl = dot(n, uLight);
        vec2 uv = lonlat(vP, uRot, radians(-1.54));
        vec3 tcol = texture2D(uMap, uv).rgb;
        float g = dot(tcol, vec3(0.333));
        float fine = 0.95 + 0.1 * fbm(vec3(uv * 22.0, 0.0));
        vec3 col = tcol * fine * 1.02;
        col = mix(vec3(g), col, 0.85) * vec3(1.0, 0.985, 0.97);
        float diff = pow(max(ndl, 0.0), 0.85);
        col *= 0.02 + diff * 1.08;
        float fr = pow(1.0 - max(n.z, 0.0), 4.0);
        col += vec3(0.5, 0.5, 0.65) * fr * 0.05 * smoothstep(-0.1, 0.4, ndl);
        gl_FragColor = vec4(col * uTint * uExposure, 1.0);
      }`,
  });

  // Cassini's cylindrical Jupiter mosaic, shaded on an oblate globe.
  const jupiterMat = new THREE.ShaderMaterial({
    uniforms: { ...common(), uMap: { value: tex('jupiter', 'jupiter-cassini.webp', true) } },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform vec3 uLight; uniform float uRot, uExposure;
      varying vec3 vP; varying vec3 vN; ${UV}
      void main(){
        vec3 n = normalize(vec3(vN.x, vN.y / .935, vN.z));
        float light = smoothstep(-.18, .96, dot(n, uLight));
        vec3 clouds = texture2D(uMap, lonlat(normalize(vP), uRot, radians(-3.13))).rgb;
        vec3 color = clouds * vec3(1.08, 1.00, .93) * (.07 + light * 1.05);
        gl_FragColor = vec4(color * uExposure, 1.0);
      }`,
  });

  type Body = { group: T.Group; rot: number; ph: number; mat: T.ShaderMaterial; speed: number; momentum: number };
  const bodies: Record<BodyId, Body> = {} as Record<BodyId, Body>;
  const make = (id: BodyId, mat: T.ShaderMaterial, glow: [string, number, number][], speed: number) => {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.66)), mat);
    group.add(mesh);
    for (const [color, scale, k] of glow) { const g = new THREE.Mesh(new THREE.SphereGeometry(scale, 48, 32), glowMat(color, k)); group.add(g); }
    scene.add(group);
    bodies[id] = { group, rot: Math.random(), ph: Math.random() * 6.28, mat, speed, momentum: 0 };
  };
  const S0 = SCENES[opts.initial ?? ''] ?? SCENES.hero;
  make('earth', earthMat, [['#58b9f8', 1.018, .72], ['#396cb5', 1.043, .20]], 0.0062);
  make('moon', moonMat, [['#b8b8d8', 1.03, 0.25]], 0.0046);
  make('jupiter', jupiterMat, [], .0046);
  bodies.jupiter.group.children[0].scale.y = .935;
  bodies.jupiter.rot = .66;
  bodies.earth.group.renderOrder = 0;
  bodies.earth.rot = earthStart;
  let cloudDrift = .015;
  let warpSpin = 0;   // extra turns of the Earth while warping; it finishes the last turn so the same face comes back

  // Distant worlds cross the edge of the frame independently of chapter navigation.
  const passages = weak ? [
    { start: 2.4, duration: 23, period: 48, direction: 1, lane: .73, radius: .043, tint: [.74, 1.12, 1.86] },
  ] : [
    { start: 2.4, duration: 23, period: 55, direction: 1, lane: .70, radius: .047, tint: [.74, 1.12, 1.86] },
    { start: 28, duration: 23, period: 55, direction: -1, lane: -.62, radius: .032, tint: [1.51, .81, 1.55] },
  ];
  const passageGeometry = new THREE.SphereGeometry(1, 32, 20);
  const visitors = passages.map((path) => {
    const material = moonMat.clone();
    material.uniforms.uMap = moonMat.uniforms.uMap;
    material.uniforms.uTint.value.fromArray(path.tint);
    material.uniforms.uExposure.value = .43;
    const mesh = new THREE.Mesh(passageGeometry, material);
    mesh.visible = false;
    scene.add(mesh);
    return { path, material, mesh, arc: null as ReturnType<typeof planFlyby> };
  });

  let target: SolarScene = S0;
  let origin: SolarScene = S0;
  let sourcePositions: Layout | null = null;
  let currentPositions: Layout | null = null;
  let aspect = 1.6;
  let elapsed = 0;
  const duration = 3.55;
  const fit = (map: SolarScene): Layout => {
    const result = {} as Layout;
    for (const id of bodyIds) {
      const spot = map[id];
      const scaled = spot.r > .3 ? spot.r * Math.min(1, aspect / 1.15) : spot.r;
      result[id] = { x: spot.x * aspect, y: spot.y + (spot.r - scaled) * 2, radius: scaled * 2, depth: spot.depth };
    }
    return result;
  };
  let destination = fit(target);
  let transfer: ReturnType<typeof planPlanetArcs> | null = null;
  function plan() {
    destination = fit(target);
    transfer = target === origin && !sourcePositions ? null : planPlanetArcs(sourcePositions ?? fit(origin), destination);
    for (const visitor of visitors) {
      const { path } = visitor;
      visitor.arc = planFlyby(destination, aspect, path.radius * 2, path.direction, path.lane);
    }
  }
  const interactives: Partial<Record<string, BodyId>> = { skills: 'moon', gallery: 'earth', models: 'jupiter', contact: 'earth' };
  let interactive: BodyId | undefined;
  const setScene = (name: string) => {
    interactive = interactives[name];
    const next = SCENES[name] ?? SCENES.hero;
    if (next === target) return;
    origin = target;
    sourcePositions = currentPositions;
    target = next;
    elapsed = 0;
    plan();
  };

  const update: Solar['update'] = (dt, t, reduced) => {
    if (!reduced) cloudDrift = wrapTurn(cloudDrift + dt * .0004);
    elapsed = reduced ? duration : Math.min(duration, elapsed + dt);
    const layout = elapsed < duration && transfer ? transfer(elapsed / duration) : {
      earth: { ...destination.earth }, moon: { ...destination.moon }, jupiter: { ...destination.jupiter },
    };
    for (const id of bodyIds) {
      const s = layout[id], b = bodies[id];
      const drift = reduced ? 0 : THREE.MathUtils.lerp(.026, .007, s.depth);
      s.x += Math.sin(t * .21 + b.ph) * drift * aspect;
      s.y += Math.cos(t * .16 + b.ph) * drift * .72;
    }
    limitPlanetRadii(layout);
    currentPositions = layout;
    const warp = reduced ? 0 : warpLevel();
    if (warp > .03) warpSpin += dt * warp * .14;
    else if (warpSpin) {
      const rest = Math.ceil(warpSpin) - warpSpin;
      warpSpin = reduced || rest < .002 ? 0 : warpSpin + rest * (1 - Math.exp(-dt * 1.6));
    }
    for (const id of bodyIds) {
      const b = bodies[id], s = layout[id];
      if (b.momentum) {
        b.rot += (b.momentum / TAU) * dt;
        b.momentum *= Math.exp(-3.3 * dt);
        if (Math.abs(b.momentum) < .015) b.momentum = 0;
      }
      b.rot = wrapTurn(b.rot + (reduced ? 0 : dt * b.speed));
      b.mat.uniforms.uRot.value = id === 'earth' ? wrapTurn(b.rot + warpSpin) : b.rot;
      const exposure = THREE.MathUtils.lerp(1.06, .22, s.depth);
      for (const mesh of b.group.children as T.Mesh<T.BufferGeometry, T.ShaderMaterial>[]) {
        mesh.material.uniforms.uExposure.value = exposure;
      }
      b.group.position.set(s.x, s.y, 0);
      b.group.scale.setScalar(Math.max(.0001, s.radius));
      b.group.visible = s.radius > .004;
      if (b.group.visible && Math.abs(s.x) < aspect + s.radius && Math.abs(s.y) < 1 + s.radius) ensure(id);   // only a planet that is really on screen is worth its textures
    }
    earthMat.uniforms.uCloudRot.value = wrapTurn(bodies.earth.rot + warpSpin + cloudDrift);
    for (const { path, material, mesh, arc } of visitors) {
      const age = t - path.start - (transfer ? duration : 0);
      const phase = (age % path.period) / path.duration;
      mesh.visible = !reduced && !!arc && age >= 0 && phase <= 1;
      if (!mesh.visible || !arc) continue;
      const position = arc(phase);
      mesh.position.set(position.x, position.y, -2);
      mesh.scale.setScalar(path.radius * 2);
      material.uniforms.uRot.value = (t * .008 + path.lane) % 1;
    }
  };
  const resize = (a: number) => {
    if (a !== aspect) sourcePositions = null;
    aspect = a;
    cam.left = -a; cam.right = a; cam.top = 1; cam.bottom = -1; cam.updateProjectionMatrix();
    plan();
  };
  const render = (renderer: T.WebGLRenderer) => { renderer.render(scene, cam); };
  resize(aspect);
  // The planets that are not on this page load one by one when the browser has nothing else to do.
  const idle = (cb: () => void) => ('requestIdleCallback' in window ? (window as any).requestIdleCallback(cb, { timeout: 4000 }) : setTimeout(cb, 1500));
  setTimeout(() => (['earth', 'moon', 'jupiter'] as const).forEach((id, i) => idle(() => setTimeout(() => ensure(id), i * 1200))), 6000);
  return {
    render, update, resize, setScene,
    hitPlanet(x, y) {
      if (!interactive) return null;
      const { position, scale, visible } = bodies[interactive].group;
      return visible && Math.hypot(x * aspect - position.x, y - position.y) <= scale.x * .98 ? interactive : null;
    },
    turnPlanet(id, angle) {
      const body = bodies[id];
      body.momentum = 0;
      body.rot = wrapTurn(body.rot + angle / TAU);
    },
    releasePlanet(id, velocity) { bodies[id].momentum = velocity; },
  };
}
