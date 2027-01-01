/**
 * The solar system behind the page: the Sun and every planet from Pluto to Mercury, plus the Moon.
 * The camera travels along the line of the solar system, from planet to planet (inward from Pluto to the Sun, or the other way, as set in the admin).
 * A world is only on screen while it is ahead of the camera: once passed, it leaves the frame for good. Sizes keep their real ratios (Earth = 1).
 * Every body is drawn far to near, each with its own depth buffer, so rings and discs never intersect.
 */
import type * as T from 'three';
import { poke } from './clock';
import { warpLevel } from './warp-state';
import { bodyIds, type BodyId } from './planet-paths';
import { defaultJourney, SCENE_KEYS, type BodyName, type Journey } from '../lib/journey';

/** Where each world sits on screen when it is the destination: x in half-widths, y up in half-heights, r = radius as a fraction of the screen height. */
type Spot = { x: number; y: number; r: number };
const SPOTS: Record<BodyName, Spot> = {
  pluto: { x: .42, y: -1.0, r: .6 },
  neptune: { x: .52, y: -1.5, r: .72 },
  uranus: { x: .5, y: -1.25, r: .62 },
  saturn: { x: .52, y: -.8, r: .3 },        // reduced and low, in the lower half, so the sky above stays open
  jupiter: { x: -.9, y: -.8, r: .62 },
  mars: { x: .8, y: -.42, r: .4 },
  earth: { x: .37, y: -1.96, r: .88 },      // rises from below, the Moon swings beside it
  venus: { x: .55, y: -1.35, r: .72 },
  mercury: { x: .62, y: -.55, r: .36 },
  sun: { x: .78, y: -1.5, r: .55 },        // a huge limb rising from below, with its corona around it
};

/** Real radii (Earth = 1) and a compressed distance from the Sun (Earth radii): the order and the gaps are true, the distances are squeezed to fit a screen. */
const WORLD: Record<BodyName, { R: number; a: number }> = {
  sun: { R: 109.1, a: 0 }, mercury: { R: .383, a: 330 }, venus: { R: .949, a: 420 }, earth: { R: 1, a: 520 }, mars: { R: .532, a: 640 },
  jupiter: { R: 10.97, a: 1050 }, saturn: { R: 9.14, a: 1450 }, uranus: { R: 3.98, a: 1850 }, neptune: { R: 3.86, a: 2200 }, pluto: { R: .186, a: 2450 },
};
const WORLDS = Object.keys(WORLD) as BodyName[];
const TAN = .5;                       // tangent of half the field of view
const MOON_R = .11;                   // Moon radius / Earth radius on screen (true is .27; smaller keeps it the quiet companion it already is)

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
  setJourney: (journey: Journey, instant?: boolean) => void;
  hitPlanet: (x: number, y: number) => BodyId | null;
  turnPlanet: (id: BodyId, angle: number) => void;
  releasePlanet: (id: BodyId, velocity: number) => void;
  /** the colour and side of the light the near world throws on the dark around it (used to faintly light the rocks) */
  light: () => { r: number; g: number; b: number; x: number; y: number };
  setShading: (s: import('../lib/shading').Shading) => void;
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
  const pending: Record<string, (() => void)[]> = Object.fromEntries(bodyIds.map((id) => [id, [] as (() => void)[]]));
  const ensure = (id: string) => { const q = pending[id]; if (!q?.length) return; pending[id] = []; q.forEach((go) => go()); };
  const tex = (owner: BodyId, file: string, mipmaps = false, loaded?: () => void) => {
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

  /** A map in up to three sizes: 1k for HD, 2k normally, and 4k only while that world is the destination (it is dropped from video memory again when the camera moves on). */
  type Tier = { owner: BodyId; stem: string; texture: T.Texture; mid: HTMLImageElement | HTMLCanvasElement | null; state: 0 | 1 | 2 };
  const tiers: Tier[] = [];
  const tier = (owner: BodyId, stem: string, max: '1k' | '2k' | '4k' = '4k') => {
    const t = new THREE.Texture();
    t.colorSpace = THREE.NoColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 4;
    const rec: Tier = { owner, stem, texture: t, mid: null, state: 0 };
    const midName = HD || max === '1k' ? '1k' : '2k';
    pending[owner].push(() => loader.load(`${base}${stem}-${midName}.webp`, (src) => { rec.mid = src.image; if (rec.state === 0) { t.image = src.image; t.format = src.format; t.needsUpdate = true; poke(900); } }));
    if (max === '4k' && !HD && !weak) tiers.push(rec);
    return t;
  };
  const wantSharp = (id: BodyId, yes: boolean) => {
    for (const r of tiers) {
      if (r.owner !== id) continue;
      if (yes && r.state === 0 && r.mid) {
        r.state = 1;
        loader.load(`${base}${r.stem}-4k.webp`, (src) => { if (r.state !== 1) return; r.texture.dispose(); r.texture.image = src.image; r.texture.needsUpdate = true; r.state = 2; poke(900); });
      } else if (!yes && r.state !== 0) {
        r.state = 0;
        if (r.mid) { r.texture.dispose(); r.texture.image = r.mid; r.texture.needsUpdate = true; }
      }
    }
  };

  // a film-like grade for every world: deeper shadows, richer colour, a little more bite in the mid-tones
  const GRADE = 'uniform vec3 uGrade;\nvec3 GR(vec3 c){ c = pow(max(c, vec3(0.0)), vec3(uGrade.x)) * 1.14; float l = dot(c, vec3(.3, .59, .11)); return mix(vec3(l * .9), c, uGrade.y); }\n';
  const gradeU = { value: new THREE.Vector3(1.16, 1.22, .075) };   // contrast, saturation, night-side glow (set from the admin)
  const spillU = { value: .2 };
  const common = () => ({ uLight: { value: L }, uRot: { value: 0 }, uExposure: { value: 1 }, uGrade: gradeU });

  /* ── Earth ── */
  const referenceReady = { value: 0 };
  const reference = tex('earth', 'earth-reference.webp', true, () => { referenceReady.value = 1; });
  reference.wrapS = THREE.ClampToEdgeWrapping;
  const earthMat = new THREE.ShaderMaterial({
    uniforms: {
      ...common(),
      uLight: { value: new THREE.Vector3(-.43, .84, .31).normalize() },
      uDay: { value: tier('earth', 'earth') },
      ...(HD ? {} : { uNight: { value: tex('earth', 'earth-night.webp') }, uSpec: { value: tex('earth', 'earth-spec.webp') } }),
      uClouds: { value: tex('earth', 'earth-clouds.webp', true) },
      uCloudRot: { value: 0 },
      uReference: { value: reference },
      uReferenceReady: referenceReady,
    },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `${GRADE}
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
        vec3 col = day * (uGrade.z * .7 + diff * .87 + lit * .07);
        vec3 H = normalize(uLight + V);
        col += vec3(.63, .82, 1.0) * pow(max(dot(n, H), 0.0), 39.0) * ocean * .36 * lit;
        vec3 cc = mix(vec3(.44, .54, .70), vec3(.86, .94, 1.0), lit) * (.036 + diff * 1.05);
        col = mix(col, cc, cloud * .86);
        ${HD ? '' : 'vec3 nl = texture2D(uNight, uv).rgb; col += nl * vec3(1.0, .74, .5) * (1.0 - smoothstep(-.07, .17, ndl)) * (1.0 - cloud * .7) * .72;'}
        float fr = pow(1.0 - max(dot(n, V), 0.0), 4.7);
        col += vec3(.14, .37, .66) * fr * (.025 + .47 * lit);
        col += vec3(.33, .58, .87) * pow(fr, 2.8) * lit * .14;
        gl_FragColor = vec4(GR(mix(col, referenceColor, mask)) * uExposure, 1.0);
      }`,
  });
  const glowMat = (color: string, k: number) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    uniforms: { uGrade: gradeU, uColor: { value: new THREE.Color(color) }, uLight: { value: L }, uK: { value: k }, uExposure: { value: 1 } },
    vertexShader: 'varying vec3 vN; void main(){ vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `${GRADE}uniform vec3 uColor; uniform vec3 uLight; uniform float uK; uniform float uExposure; varying vec3 vN;
      void main(){ float i = pow(max(0.0, 0.74 - dot(vN, vec3(0.0, 0.0, 1.0))), 3.0) * uK; float side = 0.35 + 0.65 * smoothstep(-0.5, 0.6, dot(normalize(vec3(vN.xy, 0.2)), uLight)); gl_FragColor = vec4(uColor * i * side, i * side * uExposure); }`,
  });

  /* ── Moon and Mercury: the real maps, plus fine crater grain so they stay sharp when they are large ── */
  const rockyMat = (owner: BodyId, stem: string, tilt: number, tint: [number, number, number], keep: number, grain: number) => new THREE.ShaderMaterial({
    uniforms: { ...common(), uMap: { value: tier(owner, stem) }, uTint: { value: new THREE.Vector3(...tint) }, uKeep: { value: keep }, uGrain: { value: grain }, uTilt: { value: tilt } },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `${GRADE}
      uniform sampler2D uMap; uniform vec3 uLight; uniform vec3 uTint; uniform float uRot, uExposure, uKeep, uGrain, uTilt; varying vec3 vP; varying vec3 vN; ${UV} ${NOISE}
      void main(){
        vec3 n = normalize(vN); float ndl = dot(n, uLight);
        vec2 uv = lonlat(vP, uRot, uTilt);
        vec3 tcol = texture2D(uMap, uv).rgb;
        float g = dot(tcol, vec3(0.333));
        float fine = 0.93 + 0.14 * fbm(vec3(uv * uGrain, 0.0)) + 0.06 * fbm(vec3(uv * uGrain * 4.0, 3.0));
        vec3 col = tcol * fine * 1.04;
        col = mix(vec3(g), col, uKeep);
        float diff = pow(max(ndl, 0.0), 0.85);
        col *= 0.02 + diff * 1.1;
        float fr = pow(1.0 - max(n.z, 0.0), 4.0);
        col += vec3(0.5, 0.5, 0.65) * fr * 0.05 * smoothstep(-0.1, 0.4, ndl);
        gl_FragColor = vec4(GR(col * uTint) * uExposure, 1.0);
      }`,
  });
  const moonMat = rockyMat('moon', 'moon', -.0269, [1, .985, .97], .85, 22);
  const mercuryMat = rockyMat('mercury', 'mercury', .0005, [1.04, .98, .92], .6, 30);

  /* ── helpers shared by the gas and ice giants ── */
  const AXIS = /* glsl */ `
    // lon/lat on a sphere whose pole P may lean toward the viewer: the bands curve like a real planet seen from above
    vec2 lonlatAxis(vec3 p, vec3 P, float rot){
      vec3 E1 = normalize(vec3(P.y, -P.x, 0.0001)); vec3 E2 = cross(P, E1);
      return vec2(fract(atan(dot(p, E2), dot(p, E1)) / (2.0 * PI) + rot), asin(clamp(dot(p, P), -1.0, 1.0)) / PI + 0.5);
    }
    vec3 spinY(vec3 p, float rot){ float a = rot * 2.0 * PI; float c = cos(a), s = sin(a); return vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c); }
  `;
  const poleOf = (tilt: number, lean: number) => new THREE.Vector3(Math.sin(tilt) * Math.cos(lean), Math.cos(tilt) * Math.cos(lean), Math.sin(lean)).normalize();
  const uTime = { value: 0 };

  /* ── Mars: the real map, dust haze on the limb, thin air, fine grain so it stays sharp at full size ── */
  const marsMat = new THREE.ShaderMaterial({
    uniforms: { ...common(), uMap: { value: tier('mars', 'mars') }, uPole: { value: poleOf(.44, .42) }, uTime },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `${GRADE}
      uniform sampler2D uMap; uniform vec3 uLight; uniform vec3 uPole; uniform float uRot, uExposure, uTime;
      varying vec3 vP; varying vec3 vN; ${UV} ${AXIS} ${NOISE}
      void main(){
        vec3 p = normalize(vP); vec3 n = normalize(vN); float ndl = dot(n, uLight);
        vec3 c = texture2D(uMap, lonlatAxis(p, uPole, uRot)).rgb;
        vec3 q = spinY(p, uRot);
        float g1 = fbm(q * 9.0), g2 = fbm(q * 38.0 + 4.0);
        c *= .78 + .5 * g1; c *= .9 + .22 * g2;
        c = mix(c, c * vec3(1.12, .96, .84), .45);
        float dust = smoothstep(.55, .85, fbm(spinY(p, uRot * .8 + uTime * .0006) * 3.2 + 9.0));
        c = mix(c, vec3(.82, .52, .34), dust * .22);
        float diff = pow(max(ndl, 0.0), .72);
        vec3 col = c * (uGrade.z + diff * 1.08);
        float limb = pow(1.0 - max(n.z, 0.0), 3.2);
        col += vec3(.95, .62, .42) * limb * (.02 + .34 * smoothstep(-.25, .6, ndl));
        col = mix(col, col * vec3(.8, .86, 1.12), smoothstep(.2, .0, ndl) * .3);   // the blue sunset haze on the terminator
        gl_FragColor = vec4(GR(col) * uExposure, 1.0);
      }`,
  });

  /* ── Jupiter: Cassini mosaic; the belts shear past each other slowly, so the clouds visibly flow ── */
  const jupiterMat = new THREE.ShaderMaterial({
    uniforms: { ...common(), uMap: { value: tier('jupiter', 'jupiter') }, uTime },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `${GRADE}
      uniform sampler2D uMap; uniform vec3 uLight; uniform float uRot, uExposure, uTime;
      varying vec3 vP; varying vec3 vN; ${UV} ${AXIS} ${NOISE}
      void main(){
        vec3 n = normalize(vec3(vN.x, vN.y / .935, vN.z));
        float light = smoothstep(-.18, .96, dot(n, uLight));
        vec3 p = normalize(vP);
        vec2 uv = lonlat(p, uRot, radians(-3.13));
        float lat = uv.y * 2.0 - 1.0;
        uv.x += sin(lat * 11.0) * uTime * .00055 + sin(lat * 27.0) * uTime * .00022;   // belts and zones move at different speeds
        vec3 clouds = texture2D(uMap, uv).rgb;
        vec3 q = spinY(p, uRot);
        float swirl = fbm(vec3(q.x * 6.0, q.y * 34.0, q.z * 6.0 + uTime * .004));
        clouds *= .9 + .24 * swirl;
        vec3 color = clouds * vec3(1.08, 1.0, .93) * (.07 + light * 1.05);
        float limb = max(n.z, 0.0);
        color *= .55 + .45 * pow(limb, .45);                                          // limb darkening
        color += vec3(.9, .72, .5) * pow(1.0 - limb, 3.0) * .1 * light;               // thin hazy air on the rim
        gl_FragColor = vec4(color * uExposure, 1.0);
      }`,
  });

  /* ── Saturn: pale bands, ring shadow on the globe, globe shadow on the rings ── */
  const SAT_POLE = poleOf(-.42, .45);
  const ringShadow = /* glsl */ `
    uniform sampler2D uRing; uniform vec3 uRingN; uniform vec2 uRingSpan;
    float ringDensity(vec3 pos){
      float r = length(pos); float u = (r - uRingSpan.x) / (uRingSpan.y - uRingSpan.x);
      return (u < 0.0 || u > 1.0) ? 0.0 : texture2D(uRing, vec2(u, .5)).a;
    }
  `;
  const saturnMat = new THREE.ShaderMaterial({
    uniforms: { ...common(), uMap: { value: tier('saturn', 'saturn', '2k') }, uPole: { value: SAT_POLE }, uTime,
      uRing: { value: tex('saturn', 'saturn-ring.webp') }, uRingN: { value: SAT_POLE }, uRingSpan: { value: new THREE.Vector2(1.24, 2.27) } },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `${GRADE}
      uniform sampler2D uMap; uniform vec3 uLight; uniform vec3 uPole; uniform float uRot, uExposure, uTime;
      varying vec3 vP; varying vec3 vN; ${UV} ${AXIS} ${NOISE} ${ringShadow}
      void main(){
        vec3 p = normalize(vP); vec3 n = normalize(vec3(vN.x, vN.y / .902, vN.z)); float ndl = dot(n, uLight);
        vec2 uv = lonlatAxis(p, uPole, uRot);
        float lat = uv.y * 2.0 - 1.0;
        uv.x += sin(lat * 9.0) * uTime * .0004;
        vec3 c = texture2D(uMap, uv).rgb;
        vec3 q = spinY(p, uRot);
        c *= .88 + .26 * fbm(vec3(q.x * 5.0, q.y * 40.0, q.z * 5.0 + uTime * .003));
        c = mix(c, c * vec3(1.08, .98, .82), .4);
        float light = smoothstep(-.12, .9, ndl);
        // the rings throw a soft stripe of shade across the globe
        float t = -dot(p, uRingN) / (dot(uLight, uRingN) + sign(dot(uLight, uRingN)) * .0001);
        float shade = t > 0.0 ? ringDensity(p + uLight * t) : 0.0;
        float lit = light * (1.0 - shade * .8);
        vec3 col = c * (uGrade.z + lit * 1.06);
        float limb = max(n.z, 0.0);
        col *= .6 + .4 * pow(limb, .4);
        col += vec3(1.0, .88, .62) * pow(1.0 - limb, 3.0) * .1 * light;
        gl_FragColor = vec4(GR(col) * uExposure, 1.0);
      }`,
  });

  /** A flat ring, built already in the planet's own frame (pole = axis), lit and shadowed by the globe. */
  const ringMaterial = (map: T.Texture, pole: T.Vector3, span: [number, number], gain: number, hue: [number, number, number]) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { ...common(), uRing: { value: map }, uRingN: { value: pole }, uRingSpan: { value: new THREE.Vector2(span[0], span[1]) }, uGain: { value: gain }, uHue: { value: new THREE.Vector3(...hue) } },
    vertexShader: 'varying vec3 vQ; void main(){ vQ = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `${GRADE}
      uniform sampler2D uRing; uniform vec3 uLight; uniform vec3 uRingN; uniform vec2 uRingSpan; uniform float uExposure, uGain; uniform vec3 uHue;
      varying vec3 vQ;
      void main(){
        float r = length(vQ); float u = (r - uRingSpan.x) / (uRingSpan.y - uRingSpan.x);
        vec4 s = texture2D(uRing, vec2(clamp(u, 0.0, 1.0), .5));
        float side = abs(dot(uRingN, uLight));
        vec3 col = s.rgb * uHue * (.16 + .84 * pow(side, .55)) * uGain;
        // the globe's own shadow falls across the rings on the far side from the sun
        float b = dot(vQ, uLight); float c = dot(vQ, vQ) - 1.0; float disc = b * b - c;
        float inShadow = (disc > 0.0 && (-b - sqrt(disc)) > 0.0) ? 1.0 : 0.0;
        col *= 1.0 - inShadow * .88;
        gl_FragColor = vec4(col * uExposure, s.a * (1.0 - inShadow * .15));
      }`,
  });
  const ringGeometry = (pole: T.Vector3, inner: number, outer: number) => {
    const g = new THREE.RingGeometry(inner, outer, 160, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), pole));
    return g;
  };

  /* ── Uranus: pale methane-cyan haze, tipped on its side, with its faint narrow rings ── */
  const URA_POLE = poleOf(1.18, .28);
  const uranusMat = new THREE.ShaderMaterial({
    uniforms: { ...common(), uMap: { value: tier('uranus', 'uranus', '2k') }, uPole: { value: URA_POLE }, uTime },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `${GRADE}
      uniform sampler2D uMap; uniform vec3 uLight; uniform vec3 uPole; uniform float uRot, uExposure, uTime;
      varying vec3 vP; varying vec3 vN; ${UV} ${AXIS} ${NOISE}
      void main(){
        vec3 p = normalize(vP); vec3 n = normalize(vN); float ndl = dot(n, uLight);
        vec3 c = texture2D(uMap, lonlatAxis(p, uPole, uRot)).rgb;
        vec3 q = spinY(p, uRot);
        c = vec3(.46, .78, .8) + (c - vec3(.6, .69, .72)) * 3.0;
        float lat = dot(p, uPole);
        c *= .93 + .12 * sin(lat * 14.0 + fbm(q * 2.4) * 3.0) + .08 * fbm(vec3(q.x * 4.0, q.y * 26.0, q.z * 4.0 + uTime * .002));
        c = mix(c, vec3(.68, .92, .9), smoothstep(.55, 1.0, lat) * .35);                  // brighter haze over the pole facing the sun
        float light = smoothstep(-.14, .92, ndl);
        vec3 col = c * (uGrade.z + light * 1.08);
        float limb = max(n.z, 0.0);
        col *= .72 + .28 * pow(limb, .5);
        col += vec3(.45, .85, .9) * pow(1.0 - limb, 2.6) * .22 * light;
        gl_FragColor = vec4(GR(col) * uExposure, 1.0);
      }`,
  });

  /* ── Neptune: deep azure, bright methane cirrus streaks, the dark storm ── */
  const NEP_POLE = poleOf(.3, .4);
  const neptuneMat = new THREE.ShaderMaterial({
    uniforms: { ...common(), uMap: { value: tier('neptune', 'neptune', '2k') }, uPole: { value: NEP_POLE }, uTime },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `${GRADE}
      uniform sampler2D uMap; uniform vec3 uLight; uniform vec3 uPole; uniform float uRot, uExposure, uTime;
      varying vec3 vP; varying vec3 vN; ${UV} ${AXIS} ${NOISE}
      void main(){
        vec3 p = normalize(vP); vec3 n = normalize(vN); float ndl = dot(n, uLight);
        vec2 uv = lonlatAxis(p, uPole, uRot);
        float lat = uv.y * 2.0 - 1.0;
        uv.x += sin(lat * 8.0) * uTime * .0005;
        vec3 c = texture2D(uMap, uv).rgb;
        vec3 q = spinY(p, uRot);
        float streak = smoothstep(.58, .82, fbm(vec3(q.x * 3.0, q.y * 46.0, q.z * 3.0 + uTime * .002)));
        float zone = smoothstep(.55, .05, abs(lat + .28));
        c = vec3(.17, .33, .8) + (c - vec3(.37, .49, .84)) * 3.2;                        // the map is smooth: stretch it, then add real banding
        float band = .5 + .5 * sin(lat * 19.0 + fbm(q * 2.6) * 5.0);
        c *= .74 + .5 * band; c = mix(c, c * vec3(.7, .85, 1.25), smoothstep(.25, .9, abs(lat)));
        c += vec3(.75, .86, 1.0) * streak * zone * .55;                                  // high white cirrus
        vec2 d = vec2(fract(uv.x - .3 + .5) - .5, (uv.y - .38) * 1.6);                 // the Great Dark Spot
        c *= 1.0 - .38 * smoothstep(.11, .0, length(d * vec2(1.0, 1.6)));
        c = mix(c, vec3(dot(c, vec3(.3, .5, .2))) * vec3(.62, .85, 1.5), .35);
        float light = smoothstep(-.14, .92, ndl);
        vec3 col = c * (uGrade.z + light * 1.08);
        float limb = max(n.z, 0.0);
        col *= .62 + .38 * pow(limb, .5);
        col += vec3(.2, .4, 1.0) * pow(1.0 - limb, 2.6) * .3 * light;
        gl_FragColor = vec4(GR(col) * uExposure, 1.0);
      }`,
  });

  /* ── Sun: the real surface with churning granulation, darkened and reddened at the limb, inside a wide corona ── */
  const sunMat = new THREE.ShaderMaterial({
    uniforms: { ...common(), uMap: { value: tier('sun', 'sun') }, uTime },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `${GRADE}
      uniform sampler2D uMap; uniform float uRot, uExposure, uTime; varying vec3 vP; varying vec3 vN; ${UV} ${AXIS} ${NOISE}
      void main(){
        vec3 p = normalize(vP); vec3 n = normalize(vN);
        vec3 c = texture2D(uMap, lonlat(p, uRot * .6, .12)).rgb;
        vec3 q = spinY(p, uRot * .6);
        float g1 = fbm(q * 9.0 + vec3(0.0, 0.0, uTime * .035)), g2 = fbm(q * 34.0 - vec3(uTime * .06, 0.0, 0.0));
        c *= .72 + .62 * g1;
        c += vec3(1.0, .52, .16) * pow(g2, 2.2) * .32;
        float limb = max(n.z, 0.0);
        c = mix(c * vec3(1.0, .5, .16) * .62, c, pow(limb, .38));          // the rim is cooler: darker and redder
        c *= 1.5;
        gl_FragColor = vec4(c * uExposure, 1.0);
      }`,
  });
  // a wide, faint pool of the world's own light: it tints the dark around it, stronger the closer the world is
  const spill = (color: string, k: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uGrade: gradeU, uColor: { value: new THREE.Color(color) }, uExposure: { value: 1 }, uK: { value: k }, uSpill: spillU },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uColor; uniform float uExposure, uK, uSpill; varying vec2 vUv; void main(){ float r = length(vUv - .5) * 2.0; float a = pow(max(0.0, 1.0 - r), 2.4) * uSpill * uK * uExposure; gl_FragColor = vec4(uColor * a, a); }',
    }));
    m.position.z = -1.5;
    return m;
  };
  const coronaMat = (S: number) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    uniforms: { uGrade: gradeU, uExposure: { value: 1 }, uTime },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `${GRADE}
      uniform float uExposure, uTime; varying vec3 vP; ${NOISE}
      void main(){
        float rho = length(vP.xy) * ${S.toFixed(3)};
        float t = clamp((rho - 1.0) / (${S.toFixed(3)} - 1.0), 0.0, 1.0);
        float ang = atan(vP.y, vP.x);
        float rays = .8 + .4 * fbm(vec3(cos(ang) * 2.6, sin(ang) * 2.6, uTime * .03));
        float a = (pow(1.0 - t, 3.2) * .5 + pow(1.0 - t, 10.0) * .9) * rays;
        vec3 col = mix(vec3(1.0, .78, .42), vec3(1.0, .34, .08), t);
        gl_FragColor = vec4(col * a * uExposure, a * uExposure);
      }`,
  });

  /* ── Venus: an unbroken pale-yellow cloud deck, streaked by the fast winds that wrap it every four days ── */
  const venusMat = new THREE.ShaderMaterial({
    uniforms: { ...common(), uTime },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `${GRADE}
      uniform vec3 uLight; uniform float uRot, uExposure, uTime; varying vec3 vP; varying vec3 vN; ${UV} ${AXIS} ${NOISE}
      void main(){
        vec3 p = normalize(vP); vec3 n = normalize(vN); float ndl = dot(n, uLight);
        vec3 q = spinY(p, uRot + uTime * .0012);
        vec3 w = vec3(q.x * 2.0, q.y * 5.5, q.z * 2.0);
        float warp = fbm(w * 1.6 + 3.0);
        float f1 = fbm(w + vec3(warp * 1.7));
        float f2 = fbm(q * 9.0 + vec3(f1 * 2.5));
        float chevron = .5 + .5 * sin(abs(q.y) * 19.0 - warp * 5.0 + q.x * 2.0);
        float v = clamp(f1 * .75 + f2 * .45 + chevron * .12, 0.0, 1.0);
        vec3 col = mix(vec3(.72, .5, .26), vec3(.99, .92, .7), smoothstep(.22, .78, v));
        col = mix(col, vec3(.95, .86, .62), .18);
        float light = smoothstep(-.4, .95, ndl);                              // deep air scatters the light: a soft terminator
        col *= .03 + light * 1.08;
        float limb = max(n.z, 0.0);
        col *= .7 + .3 * pow(limb, .45);
        col += vec3(1.0, .8, .45) * pow(1.0 - limb, 2.4) * .5 * (.2 + light);
        gl_FragColor = vec4(GR(col) * uExposure, 1.0);
      }`,
  });

  /* ── Pluto: the New Horizons map (the bright heart is real), tan ices with a thin blue haze ── */
  const plutoMat = new THREE.ShaderMaterial({
    uniforms: { ...common(), uMap: { value: tier('pluto', 'pluto', '1k') } },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `${GRADE}
      uniform sampler2D uMap; uniform vec3 uLight; uniform float uRot, uExposure; varying vec3 vP; varying vec3 vN; ${UV} ${NOISE}
      void main(){
        vec3 n = normalize(vN); float ndl = dot(n, uLight);
        vec2 uv = lonlat(normalize(vP), uRot, -.1);
        vec3 c = texture2D(uMap, uv).rgb;
        float g = dot(c, vec3(.333));
        c = mix(vec3(g), c, .55) * vec3(1.08, .9, .74);
        c *= .86 + .3 * fbm(vec3(uv * 26.0, 1.0)) + .1 * fbm(vec3(uv * 90.0, 6.0));
        float diff = pow(max(ndl, 0.0), .8);
        vec3 col = c * (uGrade.z + diff * 1.1);
        float limb = pow(1.0 - max(n.z, 0.0), 3.2);
        col += vec3(.45, .6, 1.0) * limb * .26 * smoothstep(-.2, .5, ndl);
        gl_FragColor = vec4(GR(col) * uExposure, 1.0);
      }`,
  });

  type Body = { id: BodyId; group: T.Group; rot: number; ph: number; mat: T.ShaderMaterial; speed: number; momentum: number; on: boolean; depth: number };
  const bodies: Record<BodyId, Body> = {} as Record<BodyId, Body>;
  const make = (id: BodyId, mat: T.ShaderMaterial, glow: [string, number, number][], speed: number, extra: T.Object3D[] = []) => {
    const group = new THREE.Group();
    group.add(new THREE.Mesh(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.66)), mat));
    for (const [color, scale, k] of glow) group.add(new THREE.Mesh(new THREE.SphereGeometry(scale, 48, 32), glowMat(color, k)));
    group.add(spill(glow[0]?.[0] ?? (id === 'sun' ? '#ffb060' : '#c9b8ff'), id === 'sun' ? 1.6 : 1));
    for (const o of extra) group.add(o);
    group.visible = false;
    scene.add(group);
    bodies[id] = { id, group, rot: Math.random(), ph: Math.random() * 6.28, mat, speed, momentum: 0, on: false, depth: 0 };
  };
  const satRing = new THREE.Mesh(ringGeometry(SAT_POLE, 1.24, 2.27), ringMaterial(saturnMat.uniforms.uRing.value, SAT_POLE, [1.24, 2.27], 1.05, [1.0, .95, .86]));
  const uraRing = new THREE.Mesh(ringGeometry(URA_POLE, 1.62, 2.05), ringMaterial(tex('uranus', 'uranus-ring.webp'), URA_POLE, [1.62, 2.05], .55, [.8, .92, .95]));
  const CORONA = 1.75;
  make('sun', sunMat, [], .0016, [new THREE.Mesh(new THREE.SphereGeometry(CORONA, 48, 32), coronaMat(CORONA))]);
  make('mercury', mercuryMat, [], .0009);
  make('venus', venusMat, [['#ffd9a0', 1.04, .42], ['#e8a85a', 1.09, .1]], -.0004);
  make('earth', earthMat, [['#58b9f8', 1.018, .72], ['#396cb5', 1.043, .20]], 0.0062);
  make('moon', moonMat, [['#b8b8d8', 1.03, 0.25]], 0);
  make('mars', marsMat, [['#e9966a', 1.02, .3], ['#b9603a', 1.05, .08]], 0.0058);
  make('jupiter', jupiterMat, [['#e0c09a', 1.018, .16]], .0078);
  make('saturn', saturnMat, [['#eadbb0', 1.02, .16]], .0068, [satRing]);
  make('uranus', uranusMat, [['#8fe6ee', 1.03, .55], ['#4fa9c4', 1.07, .14]], -.0042, [uraRing]);
  make('neptune', neptuneMat, [['#4d7bff', 1.03, .6], ['#2542c8', 1.07, .2]], .0046);
  make('pluto', plutoMat, [['#8fb2ff', 1.03, .2]], .0012);
  bodies.jupiter.group.children[0].scale.y = .935;
  bodies.saturn.group.children[0].scale.y = .902;
  bodies.jupiter.rot = .66;
  bodies.moon.rot = .02;
  bodies.earth.rot = earthStart;
  let cloudDrift = .015;
  let warpSpin = 0;   // extra turns of the Earth while warping; it finishes the last turn so the same face comes back

  /* ── the journey: which world each page lands on, and how the camera gets there ── */
  let journey: Journey = defaultJourney();
  let aspect = 1.6;
  let elapsed = 0;
  let duration = 4.4;
  const sceneBody = (name: string): BodyName => journey.stops[(SCENE_KEYS as string[]).includes(name) ? (name as keyof Journey['stops']) : 'hero'];
  const anchor = (p: BodyName) => {
    const sp = SPOTS[p];
    const r = sp.r > .3 ? sp.r * Math.min(1, aspect / 1.15) : sp.r;
    return { x: sp.x * aspect, y: sp.y + (sp.r - r) * 2, rad: r * 2 };
  };
  const dist = (p: BodyName) => WORLD[p].R / (TAN * anchor(p).rad);      // how far the camera hangs from a world when it is the destination
  let sceneName = opts.initial && SCENE_KEYS.includes(opts.initial as never) ? opts.initial : 'hero';
  let focus = sceneBody(sceneName);
  const one = (body: BodyName) => Object.fromEntries(WORLDS.map((p) => [p, p === body ? 1 : 0])) as Record<BodyName, number>;
  let w0 = one(focus), w1 = w0, wNow = w0;
  let exposureGain = 1;
  const LIGHT: Record<BodyName, [number, number, number]> = {
    sun: [1, .72, .42], mercury: [.8, .77, .72], venus: [1, .85, .6], earth: [.55, .75, 1], mars: [1, .55, .38], jupiter: [.92, .78, .6],
    saturn: [.94, .86, .68], uranus: [.62, .9, .93], neptune: [.4, .55, 1], pluto: [.9, .78, .68],
  };
  const lightNow = { r: .5, g: .5, b: .6, x: 0, y: 0 };
  let hops = 1;
  const flyTo = (body: BodyName, announce = true) => {
    if (body === focus) return;
    focus = body; w0 = wNow; w1 = one(body); elapsed = 0;
    const warp = journey.mode === 'warp';
    // about 1.5 s per page crossed: skipping two pages takes twice as long as one
    duration = (warp ? 1.3 : 1.6) * hops;
    // every jump: the hold-to-warp effect (stars streaking, space bent around the middle of the screen) runs for the flight
    if (announce) setTimeout(() => window.dispatchEvent(new CustomEvent('portfolio:warp-jump', { detail: { ms: duration * 900 } })), 120);
  };
  const setScene = (name: string) => {
    if (!(SCENE_KEYS as string[]).includes(name)) name = 'hero';
    hops = Math.max(1, Math.abs((SCENE_KEYS as string[]).indexOf(name) - (SCENE_KEYS as string[]).indexOf(sceneName)));
    sceneName = name;
    flyTo(sceneBody(name));
  };
  const setJourney = (next: Journey, instant = false) => {
    if (JSON.stringify(next) === JSON.stringify(journey)) return;   // the same plan arriving again (saved copy, then the layout) must not cut a flight short
    journey = next;
    hops = 1;
    const b = sceneBody(sceneName);
    if (instant) { focus = b; w0 = w1 = wNow = one(b); elapsed = duration; return; }
    flyTo(b, false);
  };
  const ease = (k: number) => { const c = Math.min(1, Math.max(0, k)); return c * c * c * (c * (c * 6 - 15) + 10); };   // smootherstep: a slow start and a soft landing
  const expo = (k: number) => { const c = Math.min(1, Math.max(0, k)); return c === 0 ? 0 : c === 1 ? 1 : c < .5 ? Math.pow(2, 20 * c - 10) / 2 : (2 - Math.pow(2, -20 * c + 10)) / 2; };   // a launch: nothing, then everything, then a hard brake
  let vpx = -.5;
  const place = new Map<BodyId, { x: number; y: number; radius: number }>();
  const spread = new Map<BodyName, number>(WORLDS.map((p, i) => [p, i * 2.39996]));

  const update: Solar['update'] = (dt, t, reduced) => {
    uTime.value = t;
    if (!reduced) cloudDrift = wrapTurn(cloudDrift + dt * .0004);
    elapsed = reduced ? duration : Math.min(duration, elapsed + dt);
    const raw = elapsed / duration;
    const k = journey.mode === 'warp' && !reduced ? expo(raw) : ease(raw);
    const sgn = journey.direction === 'outward' ? 1 : -1;
    vpx += (-(anchor(focus).x >= 0 ? 1 : -1) * aspect * .42 - vpx) * Math.min(1, dt * 3);
    const w = {} as Record<BodyName, number>;
    let aF = 0, dF = 0;
    for (const p of WORLDS) {
      w[p] = w0[p] + (w1[p] - w0[p]) * k;
      if (w[p]) { aF += w[p] * WORLD[p].a; dF += w[p] * dist(p); }
    }
    wNow = w;
    lightNow.r = lightNow.g = lightNow.b = lightNow.x = lightNow.y = 0;
    for (const p of WORLDS) if (w[p] > .001) { const c = LIGHT[p], an = anchor(p); lightNow.r += c[0] * w[p]; lightNow.g += c[1] * w[p]; lightNow.b += c[2] * w[p]; lightNow.x += an.x * w[p]; lightNow.y += an.y * w[p]; }
    const warp = reduced ? 0 : warpLevel();
    for (const p of WORLDS) {
      const D = dF + sgn * (WORLD[p].a - aF);          // how far ahead of the camera this world is; negative = already passed
      const an = anchor(p), d = dist(p);
      const b = bodies[p];
      b.depth = D;
      if (D < .3 * d) { place.set(p, { x: 0, y: 0, radius: 0 }); continue; }   // behind the camera: gone for good
      // far from its stop, a world hangs a little off the line (so they do not stack in the middle) and drifts slowly around it
      // ...but always on the empty side of the screen: the near world sits at one side, the far ones gather at the other
      const g = 1 - w[p];
      const ph = spread.get(p)! + (reduced ? 0 : t * .016);
      const f = 1 / (D * TAN);
      let radius = WORLD[p].R * f;
      if (w[p] > .999) radius = an.rad;
      place.set(p, {
        x: w[p] > .999 ? an.x : an.x * d * TAN * f + (vpx + Math.cos(ph) * .2) * g,
        y: w[p] > .999 ? an.y : an.y * d * TAN * f + (.14 + Math.sin(ph) * .16) * g,
        radius,
      });
    }
    // the Moon swings slowly around the Earth, on its own small loop
    const e = place.get('earth')!;
    const phi = 2.62 + (reduced ? 0 : Math.sin(t * .15) * .3);
    place.set('moon', { x: e.x + Math.cos(phi) * e.radius * 1.4, y: e.y + Math.sin(phi) * e.radius * 1.4, radius: e.radius * MOON_R });
    bodies.moon.depth = bodies.earth.depth * .995;

    if (warp > .03) warpSpin += dt * warp * .14;
    else if (warpSpin) {
      const rest = Math.ceil(warpSpin) - warpSpin;
      warpSpin = reduced || rest < .002 ? 0 : warpSpin + rest * (1 - Math.exp(-dt * 1.6));
    }
    for (const id of bodyIds) {
      const b = bodies[id], s = place.get(id)!;
      if (b.momentum) {
        b.rot += (b.momentum / TAU) * dt;
        b.momentum *= Math.exp(-3.3 * dt);
        if (Math.abs(b.momentum) < .015) b.momentum = 0;
      }
      b.rot = wrapTurn(b.rot + (reduced ? 0 : dt * b.speed));
      b.mat.uniforms.uRot.value = id === 'earth' ? wrapTurn(b.rot + warpSpin) : b.rot;
      const fw = id === 'moon' ? w.earth : w[id];
      // during a jump the worlds in between smear into the streaks; the destination comes back as it lands
      const dim = 1 - .8 * warp * (1 - fw);
      const exposure = (id === 'sun' ? THREE.MathUtils.lerp(.7, .92, fw) : THREE.MathUtils.lerp(.62, 1.06, fw)) * dim * exposureGain;
      for (const mesh of b.group.children as T.Mesh<T.BufferGeometry, T.ShaderMaterial>[]) mesh.material.uniforms.uExposure.value = exposure;
      b.group.position.set(s.x, s.y, 0);
      b.group.scale.setScalar(Math.max(.0001, s.radius));
      const gone = id === 'moon' ? bodies.earth.depth < .3 * dist('earth') : b.depth < .3 * dist(id as BodyName);
      b.on = !gone && s.radius > .003 && Math.abs(s.x) < aspect + s.radius * 2.6 && Math.abs(s.y) < 1 + s.radius * 2.6;
      if (b.on) ensure(id);   // only a world that is really on screen is worth its textures
      if (id !== 'moon') wantSharp(id, b.on && w[id as BodyName] > .55);
    }
    wantSharp('earth', bodies.earth.on && w.earth > .55);
    earthMat.uniforms.uCloudRot.value = wrapTurn(bodies.earth.rot + warpSpin + cloudDrift);
  };
  const resize = (a: number) => { aspect = a; cam.left = -a; cam.right = a; cam.top = 1; cam.bottom = -1; cam.updateProjectionMatrix(); };
  const all = Object.values(bodies);
  /** Far to near, each body with a fresh depth buffer: a nearer world always covers a farther one, and rings stay behind or in front of their own globe. */
  const render = (renderer: T.WebGLRenderer) => {
    for (const b of [...all].filter((o) => o.on).sort((p, q) => q.depth - p.depth)) {
      for (const o of all) o.group.visible = o === b;
      renderer.render(scene, cam);
      renderer.clearDepth();
    }
    for (const o of all) o.group.visible = false;
  };
  resize(aspect);
  // The worlds that are not on this page load one by one when the browser has nothing else to do.
  const idle = (cb: () => void) => ('requestIdleCallback' in window ? (window as any).requestIdleCallback(cb, { timeout: 4000 }) : setTimeout(cb, 1500));
  setTimeout(() => bodyIds.forEach((id, i) => idle(() => setTimeout(() => ensure(id), i * 900))), 6000);
  return {
    render, update, resize, setScene, setJourney,
    light: () => lightNow,
    setShading(sh) { gradeU.value.set(sh.contrast, sh.saturation, sh.selfGlow); spillU.value = sh.spill; exposureGain = sh.exposure / 1.05; },
    hitPlanet(x, y) {
      const id = focus as BodyId;
      const b = bodies[id], s = place.get(id);
      if (!s || !b.on || elapsed < duration) return null;
      return Math.hypot(x * aspect - s.x, y - s.y) <= s.radius * .98 ? id : null;
    },
    turnPlanet(id, angle) {
      const body = bodies[id];
      body.momentum = 0;
      body.rot = wrapTurn(body.rot + angle / TAU);
    },
    releasePlanet(id, velocity) { bodies[id].momentum = velocity; },
  };
}
