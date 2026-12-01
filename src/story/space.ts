import * as THREE from 'three';
import { bump, clamp, range, slowMid, sm } from './config';

const NOISE = /* glsl */`
float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+7.1; a*=.5; } return s; }
`;

function radial(size = 256, stops: [number, string][]) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2); stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr; g.fillRect(0, 0, size, size); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function rock(seed: number) {
  const geo = new THREE.IcosahedronGeometry(1, 4); const pos = geo.attributes.position; const v = new THREE.Vector3();
  const r = (x: number) => { const s = Math.sin(x * 12.9898 + seed * 78.233) * 43758.5453; return s - Math.floor(s); };
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const n = r(v.x * 3 + v.y * 5.1 + v.z * 7.3) * .35 + r(v.x * 9 + v.z * 4) * .12;
    v.multiplyScalar(.82 + n); pos.setXYZ(i, v.x * 1.25, v.y * .9, v.z);
  }
  geo.computeVertexNormals(); return geo;
}

function planetMat(a: THREE.ColorRepresentation, b: THREE.ColorRepresentation) {
  return new THREE.ShaderMaterial({
    uniforms: { uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uL: { value: new THREE.Vector3(.5, .6, .6).normalize() } },
    vertexShader: 'varying vec3 vN, vP; varying vec3 vW; void main(){ vN=normalize(normalMatrix*normal); vP=position; vW=(modelViewMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `precision highp float; varying vec3 vN,vP,vW; uniform vec3 uA,uB,uL; ${NOISE}
      void main(){ float n=fbm(vP.xy*1.6+vP.z*2.1); vec3 base=mix(uA,uB,smoothstep(.3,.75,n));
        float l=clamp(dot(normalize(vN),uL)*.9+.1,0.,1.); float fr=pow(1.-clamp(dot(normalize(vN),normalize(-vW)),0.,1.),3.);
        gl_FragColor=vec4(base*l*1.3+vec3(.3,.7,1.)*fr*.7*l,1.); }`,
  });
}

export function createSpace() {
  const scene = new THREE.Scene();
  const group = { tunnel: new THREE.Group(), stars: new THREE.Group(), boom: new THREE.Group(), meteors: new THREE.Group() };
  Object.values(group).forEach((g) => scene.add(g));

  // lights (meteors only)
  scene.add(new THREE.AmbientLight(0x202838, 1.2));
  const key = new THREE.DirectionalLight(0xffe9d2, 4.5); key.position.set(3, 4, 6); scene.add(key);
  const rimL = new THREE.DirectionalLight(0x4cc8ff, 5); rimL.position.set(-5, 1, -4); scene.add(rimL);

  /* ── star dome ── */
  const sn = 2600, sp = new Float32Array(sn * 3), sc = new Float32Array(sn * 3);
  for (let i = 0; i < sn; i++) {
    const u = Math.random() * 2 - 1, a = Math.random() * 6.2832, r = Math.sqrt(1 - u * u), d = 300 + Math.random() * 300;
    sp.set([r * Math.cos(a) * d, u * d, r * Math.sin(a) * d], i * 3);
    const t = Math.random(); sc.set([.7 + t * .3, .8 + t * .2, 1], i * 3);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: .9, depthWrite: false }));
  group.stars.add(stars);
  // nebula backdrop (sphere, inside)
  const neb = new THREE.Mesh(new THREE.SphereGeometry(450, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, uniforms: { uOp: { value: 1 }, uT: { value: 0 } },
    vertexShader: 'varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `precision highp float; varying vec3 vD; uniform float uOp,uT; ${NOISE}
      void main(){ vec2 p=vec2(atan(vD.z,vD.x)*1.6,vD.y*3.); float n=fbm(p*1.2+uT*.01), m=fbm(p*2.6-3.+n);
        vec3 c=mix(vec3(.01,.02,.06),vec3(.03,.18,.34),smoothstep(.35,.8,n))+vec3(.18,.05,.3)*smoothstep(.5,.85,m)*.8+vec3(0.,.28,.4)*pow(m,4.)*.6;
        gl_FragColor=vec4(c*uOp,1.); }`,
  }));
  group.stars.add(neb);

  /* ── warp tunnel ── */
  const tunnelMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uTravel: { value: 0 }, uOp: { value: 1 }, uWarp: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `precision highp float; varying vec2 vUv; uniform float uT,uTravel,uOp,uWarp; ${NOISE}
      void main(){ float a=vUv.x*6.2832; float z=vUv.y*60.-uTravel*.02;
        vec2 p=vec2(cos(a+z*.15),sin(a+z*.15))*1.4+vec2(0.,z*.35);
        float n=fbm(p*1.5+uT*.03), m=fbm(p*3.2+n*2.);
        vec3 c=mix(vec3(.01,.01,.04),vec3(.06,.12,.45),smoothstep(.3,.75,n));
        c+=vec3(.5,.15,.8)*pow(m,3.)*.9+vec3(.1,.8,1.)*pow(fbm(p*5.+uT*.1),5.)*1.6;
        c+=vec3(.7,.9,1.)*pow(vn(vec2(a*16.,z*2.)),12.)*(.6+uWarp*2.);
        float depth=smoothstep(0.,.5,vUv.y); c*=mix(.25,1.,depth);
        gl_FragColor=vec4(c*uOp,1.); }`,
  });
  const tunnel = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 400, 48, 1, true).rotateX(Math.PI / 2).translate(0, 0, -200), tunnelMat);
  group.tunnel.add(tunnel);
  // streaks (lines whose tail length follows scroll speed)
  const LN = 1800, lp = new Float32Array(LN * 6), le = new Float32Array(LN * 2), lc = new Float32Array(LN * 6);
  for (let i = 0; i < LN; i++) {
    const a = Math.random() * 6.2832, r = 1.2 + Math.random() * 5.2, z = -Math.random() * 120;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    lp.set([x, y, z, x, y, z], i * 6); le[i * 2] = 0; le[i * 2 + 1] = 1;
    const t = Math.random(), col = t < .5 ? [.6, .85, 1] : t < .8 ? [.8, .6, 1] : [1, 1, 1];
    lc.set([...col, ...col], i * 6);
  }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3)); lg.setAttribute('aEnd', new THREE.BufferAttribute(le, 1)); lg.setAttribute('color', new THREE.BufferAttribute(lc, 3));
  const streakMat = new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, vertexColors: true,
    uniforms: { uTravel: { value: 0 }, uLen: { value: 1 }, uOp: { value: 1 } },
    vertexShader: `attribute float aEnd; varying vec3 vC; varying float vA; uniform float uTravel,uLen;
      void main(){ vec3 p=position; float L=120.; p.z=mod(p.z+uTravel,L)-L; p.z-=aEnd*uLen; vC=color; vA=(1.-aEnd)*smoothstep(-L,-L+25.,p.z)*smoothstep(1.,-6.,p.z);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: 'precision highp float; varying vec3 vC; varying float vA; uniform float uOp; void main(){ gl_FragColor=vec4(vC*vA*uOp*1.4,1.); }',
  });
  const streaks = new THREE.LineSegments(lg, streakMat); streaks.frustumCulled = false; group.tunnel.add(streaks);

  /* ── two dwarf planets + supernova ── */
  const dA = new THREE.Mesh(new THREE.SphereGeometry(6, 48, 32), planetMat(0x2a6fd8, 0xbfe6ff));
  const dB = new THREE.Mesh(new THREE.SphereGeometry(6, 48, 32), planetMat(0x7a2a1c, 0xe0884a));
  group.boom.add(dA, dB);
  const nova = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, uniforms: { uT: { value: 0 }, uK: { value: 0 } },
    vertexShader: 'varying vec3 vN,vP,vV; void main(){ vN=normalize(normalMatrix*normal); vP=position; vV=(modelViewMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `precision highp float; varying vec3 vN,vP,vV; uniform float uT,uK; ${NOISE}
      void main(){ float fr=pow(1.-abs(dot(normalize(vN),normalize(-vV))),1.6); float n=fbm(vP.xy*4.+vP.z*3.+uT*2.);
        vec3 hot=mix(vec3(1.,1.,1.),vec3(.35,.85,1.),smoothstep(0.,.8,uK)); vec3 c=hot*(.9+n*1.4)+vec3(.1,.3,1.)*fr*2.;
        gl_FragColor=vec4(c*(1.-uK*.55),1.); }`,
  }));
  group.boom.add(nova);
  const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial(256, [[0, 'rgba(255,255,255,1)'], [.25, 'rgba(160,230,255,.6)'], [1, 'rgba(0,40,120,0)']]), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  group.boom.add(flare);
  const cross = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d')!;
    const h = g.createLinearGradient(0, 0, 512, 0); h.addColorStop(0, 'rgba(160,230,255,0)'); h.addColorStop(.5, 'rgba(255,255,255,1)'); h.addColorStop(1, 'rgba(160,230,255,0)');
    g.fillStyle = h; g.fillRect(0, 252, 512, 8); g.save(); g.translate(256, 256); g.rotate(Math.PI / 2); g.translate(-256, -256); g.fillRect(0, 252, 512, 8); g.restore();
    const r = g.createRadialGradient(256, 256, 0, 256, 256, 70); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 512, 512);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const star = new THREE.Sprite(new THREE.SpriteMaterial({ map: cross, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  group.boom.add(star);
  const ring = new THREE.Mesh(new THREE.RingGeometry(.97, 1, 128), new THREE.MeshBasicMaterial({ color: 0x9fe4ff, transparent: true, opacity: .8, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
  group.boom.add(ring);
  const DN = 700, dpos = new Float32Array(DN * 3), ddir = new Float32Array(DN * 3);
  for (let i = 0; i < DN; i++) { const u = Math.random() * 2 - 1, a = Math.random() * 6.2832, r = Math.sqrt(1 - u * u), sp2 = .4 + Math.random(); ddir.set([r * Math.cos(a) * sp2, u * sp2, r * Math.sin(a) * sp2], i * 3); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
  const debris = new THREE.Points(dg, new THREE.PointsMaterial({ size: 2.4, sizeAttenuation: false, color: 0xbfeaff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); debris.frustumCulled = false;
  group.boom.add(debris);

  /* ── meteors ── */
  const mat = new THREE.MeshStandardMaterial({ color: 0x3a342f, roughness: .95, metalness: .05, flatShading: true });
  const meteors = [0, 1, 2].map((i) => { const m = new THREE.Mesh(rock(i + 1), mat); group.meteors.add(m); return m; });
  const dust: THREE.Mesh[] = [];
  for (let i = 0; i < 14; i++) { const m = new THREE.Mesh(rock(10 + i), mat); m.scale.setScalar(.12 + Math.random() * .3); m.userData = { a: Math.random() * 6.28, r: 3 + Math.random() * 8, z: -10 - Math.random() * 70, s: .3 + Math.random() }; group.meteors.add(m); dust.push(m); }

  const out = { shake: 0, flash: 0, glance: 0, dark: 0, anchors: [{ x: 0, y: 0, z: 0, on: 0 }, { x: 0, y: 0, z: 0, on: 0 }], novaT: 0 };

  function update(p: number, t: number, env: { dive: number; travel: number; streak: number }) {
    const inTunnel = Math.max(sm(p, .25, .275) * (1 - sm(p, .42, .52)), env.dive * (p < .26 ? 1 : 0));
    const spaceOn = p >= .25 || env.dive > 0;
    group.tunnel.visible = inTunnel > .01; tunnelMat.uniforms.uOp.value = inTunnel;
    tunnelMat.uniforms.uT.value = t; tunnelMat.uniforms.uTravel.value = env.travel; tunnelMat.uniforms.uWarp.value = env.streak;
    streakMat.uniforms.uTravel.value = env.travel * .35; streakMat.uniforms.uLen.value = .6 + env.streak * 26; streakMat.uniforms.uOp.value = inTunnel;
    const starsOn = (p > .4 && p < .855) || p > .965;
    group.stars.visible = starsOn; (neb.material as THREE.ShaderMaterial).uniforms.uT.value = t;
    (neb.material as THREE.ShaderMaterial).uniforms.uOp.value = p > .965 ? .55 : sm(p, .4, .5);
    stars.material.opacity = p > .965 ? .9 : sm(p, .4, .48);

    // planets → collision → supernova
    const a = range(p, .44, .58), e = a * a * (3 - 2 * a);
    const sep = THREE.MathUtils.lerp(34, 6.1, e), zc = THREE.MathUtils.lerp(-210, -95, a);
    const planets = p > .43 && p < .585;
    dA.visible = dB.visible = planets;
    dA.position.set(-sep, 0, zc); dB.position.set(sep, 0, zc); dA.rotation.y = dB.rotation.y = t * .2;
    const T = range(p, .58, .68); out.novaT = T;
    const boom = p >= .575 && p < .8;
    nova.visible = flare.visible = star.visible = ring.visible = debris.visible = boom && T > 0;
    const R = 4 + Math.pow(T, .6) * 58;
    nova.position.set(0, 0, -95); nova.scale.setScalar(R); (nova.material as THREE.ShaderMaterial).uniforms.uT.value = t; (nova.material as THREE.ShaderMaterial).uniforms.uK.value = T;
    flare.position.copy(nova.position); flare.scale.setScalar(R * (2.4 - T * .9)); (flare.material as THREE.SpriteMaterial).opacity = 1 - sm(p, .64, .72);
    star.position.copy(nova.position); star.scale.setScalar(R * 5.2); (star.material as THREE.SpriteMaterial).opacity = Math.min(1, T * 8) * (1 - sm(p, .63, .7));
    const rt = range(p, .585, .665);
    ring.position.set(0, 0, THREE.MathUtils.lerp(-95, 4, rt)); ring.scale.setScalar(2 + rt * 150); (ring.material as THREE.MeshBasicMaterial).opacity = (1 - rt) * .9;
    const dp = dg.attributes.position as THREE.BufferAttribute; const dt = Math.pow(T, .7) * 90;
    for (let i = 0; i < DN; i++) dp.setXYZ(i, ddir[i * 3] * dt, ddir[i * 3 + 1] * dt, -95 + ddir[i * 3 + 2] * dt); dp.needsUpdate = true;
    (debris.material as THREE.PointsMaterial).opacity = 1 - sm(p, .66, .76);

    out.shake = bump(p, .592, .665) * (1 - range(p, .63, .665) * .4);
    out.flash = .8 * bump(p, .578, .612) + .12 * bump(p, .6, .68);

    // meteors (slow-mo in the middle of each flyby)
    const worksOn = p >= .655 && p < .86;
    group.meteors.visible = worksOn;
    const flyby = (m: THREE.Mesh, a0: number, a1: number, side: -1 | 1, idx: number) => {
      const u = range(p, a0, a1); const v = slowMid(u);
      m.visible = u > 0 && u < 1;
      m.position.set(side * (3.4 - 1.2 * Math.sin(Math.PI * v)), .6 + .5 * Math.sin(v * 3), THREE.MathUtils.lerp(-60, 8, v));
      m.scale.setScalar(2.6); m.rotation.set(t * .16 + side, t * .22, t * .1);
      const mid = bump(p, a0, a1); out.anchors[idx] = { x: m.position.x, y: m.position.y, z: m.position.z, on: m.visible ? Math.pow(mid, 3) : 0 };
      return side * mid;
    };
    const g1 = flyby(meteors[0], .665, .745, -1, 0), g2 = flyby(meteors[1], .75, .83, 1, 1);
    out.glance = -(g1 + g2) * .22;
    const bigU = range(p, .805, .85), big = meteors[2];
    big.visible = bigU > 0; big.position.set(0, 0, THREE.MathUtils.lerp(-70, 2, bigU * bigU)); big.scale.setScalar(2 + bigU * bigU * 18); big.rotation.set(t * .1, t * .2, 0);
    out.dark = sm(p, .835, .852);
    dust.forEach((d) => { const k = d.userData; const z = ((k.z + t * k.s * 3 + 90) % 80) - 80; d.position.set(Math.cos(k.a) * k.r, Math.sin(k.a) * k.r * .6, z); d.rotation.x = t * k.s; d.rotation.y = t * .6 * k.s; });
    return { spaceOn, ...out };
  }
  return { scene, update, stars: group.stars };
}
