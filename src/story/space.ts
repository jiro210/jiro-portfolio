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

function planetMat(a: THREE.ColorRepresentation, b: THREE.ColorRepresentation, gain = 1) {
  return new THREE.ShaderMaterial({
    uniforms: { uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uL: { value: new THREE.Vector3(.5, .6, .6).normalize() }, uG: { value: gain } },
    vertexShader: 'varying vec3 vN, vP; varying vec3 vW; void main(){ vN=normalize(normalMatrix*normal); vP=position; vW=(modelViewMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `precision highp float; varying vec3 vN,vP,vW; uniform vec3 uA,uB,uL; uniform float uG; ${NOISE}
      void main(){ float n=fbm(vP.xy*1.6+vP.z*2.1); vec3 base=mix(uA,uB,smoothstep(.3,.75,n));
        float l=clamp(dot(normalize(vN),uL)*.9+.1,0.,1.); float fr=pow(1.-clamp(dot(normalize(vN),normalize(-vW)),0.,1.),3.);
        gl_FragColor=vec4((base*l*1.3+vec3(.3,.7,1.)*fr*.7*l)*uG,1.); }`,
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
        vec3 c=mix(vec3(.01,.02,.06),vec3(.03,.18,.34),smoothstep(.35,.8,n))+vec3(.0,.1,.3)*smoothstep(.5,.85,m)*.8+vec3(0.,.28,.4)*pow(m,4.)*.6;
        gl_FragColor=vec4(c*uOp,1.); }`,
  }));
  group.stars.add(neb);

  /* ── warp tunnel ── */
  const tunnelMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uTravel: { value: 0 }, uOp: { value: 1 }, uWarp: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `precision highp float; varying vec2 vUv; uniform float uT,uTravel,uOp,uWarp; ${NOISE}
      void main(){ float a=vUv.x*6.2832; float z=vUv.y*60.-uTravel*.02;
        float tw=a+z*.28;
        float arm=pow(.5+.5*sin(tw*3.+log(1.+abs(z))*2.4),6.);            // log-spiral arms
        vec2 p=vec2(cos(tw),sin(tw))*1.4+vec2(0.,z*.35);
        float n=fbm(p*1.5+uT*.03), m=fbm(p*3.2+n*2.);
        vec3 c=mix(vec3(.008,.01,.026),vec3(.03,.07,.2),smoothstep(.3,.75,n));
        c+=vec3(.55,.62,.75)*arm*(.45+m)*.95;                                // silver arms
        c+=vec3(.1,.8,1.)*pow(fbm(p*5.+uT*.1),5.)*1.1;                       // cyan veins
        c+=vec3(.7,.9,1.)*pow(vn(vec2(a*16.,z*2.)),12.)*(.6+uWarp*2.);
        float depth=smoothstep(0.,.5,vUv.y); c*=mix(.2,1.,depth);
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
    const t = Math.random(), col = t < .5 ? [.6, .85, 1] : t < .8 ? [.82, .86, .95] : [1, 1, 1];
    lc.set([...col, ...col], i * 6);
  }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3)); lg.setAttribute('aEnd', new THREE.BufferAttribute(le, 1)); lg.setAttribute('color', new THREE.BufferAttribute(lc, 3));
  const streakMat = new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, vertexColors: true,
    uniforms: { uTravel: { value: 0 }, uLen: { value: 1 }, uOp: { value: 1 } },
    vertexShader: `attribute float aEnd; varying vec3 vC; varying float vA; uniform float uTravel,uLen;
      void main(){ vec3 p=position; float L=40.; p.z=mod(p.z+uTravel,L)-L; p.z-=aEnd*uLen; vC=color; vA=(1.-aEnd)*smoothstep(-30.,-23.,p.z)*smoothstep(1.,-6.,p.z);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: 'precision highp float; varying vec3 vC; varying float vA; uniform float uOp; void main(){ gl_FragColor=vec4(vC*vA*uOp*1.4,1.); }',
  });
  const streaks = new THREE.LineSegments(lg, streakMat); streaks.frustumCulled = false; group.tunnel.add(streaks);
  // black hole at the end of the spiral: black disc, thin glowing cyan rim, a few stars + a faint warm nebula inside
  const holeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, uniforms: { uT: { value: 0 }, uOp: { value: 1 } },
    vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `precision highp float; varying vec2 vP; uniform float uT,uOp; ${NOISE}
      void main(){ float r=length(vP); float a=atan(vP.y,vP.x);
        float inside=smoothstep(1.,.965,r);
        vec2 sp=vP*34.; float st=pow(h21(floor(sp)),40.)*smoothstep(.5,.15,length(fract(sp)-.5));
        vec3 inner=vec3(.0,.003,.01)+vec3(.9,.95,1.)*st*1.5+vec3(.9,.4,.15)*pow(fbm(vP*4.+3.),3.)*.18+vec3(.1,.3,.5)*pow(fbm(vP*6.-uT*.02),4.)*.2;
        float flick=.75+.25*sin(a*5.+uT*1.3)*sin(a*3.-uT*.8)+.2*vn(vec2(a*4.,uT*.7));
        float rim=exp(-pow((r-1.)/.03,2.))*2.6*flick, halo=exp(-max(r-1.,0.)*7.)*.55*step(1.,r)*flick, inr=exp(-max(1.-r,0.)*22.)*.9*step(r,1.);
        vec3 glow=mix(vec3(.15,.85,1.),vec3(.8,1.,1.),clamp(rim*.3,0.,1.))*(rim+halo+inr);
        vec3 col=inner*inside+glow; float al=clamp(max(inside,max(rim,halo+inr)),0.,1.)*step(r,1.7);
        gl_FragColor=vec4(col*uOp,al*uOp); }`,
  });
  const hole = new THREE.Mesh(new THREE.CircleGeometry(1.7, 96), holeMat); hole.renderOrder = 1; hole.frustumCulled = false; group.tunnel.add(hole);
  tunnel.renderOrder = 0; streaks.renderOrder = 2;
  // 7 silver wire gates the viewer flies through (the tunnel's hero objects); cyan inner rings from gate 3 on
  const gates = Array.from({ length: 7 }, (_, i) => {
    const g = new THREE.Group();
    const m1 = new THREE.MeshBasicMaterial({ color: 0xdfe6f0, transparent: true, toneMapped: false, depthWrite: false });
    const m2 = new THREE.MeshBasicMaterial({ color: 0x5fe6ff, transparent: true, toneMapped: false, depthWrite: false });
    g.add(new THREE.Mesh(new THREE.TorusGeometry(4.6, .07, 8, 72), m1), new THREE.Mesh(new THREE.TorusGeometry(4.0, .035, 8, 72), m2)); g.children.forEach((c) => { c.renderOrder = 2; });
    g.children[1].visible = i >= 2; group.tunnel.add(g); return { g, m1, m2, off: i * 8.4 * (1 + .12 * Math.sin(i * 7.1)) };
  });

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
  const ring = new THREE.Mesh(new THREE.RingGeometry(.985, 1, 160), new THREE.MeshBasicMaterial({ color: 0x9fe4ff, transparent: true, opacity: .8, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
  group.boom.add(ring);
  const DN = 700, dpos = new Float32Array(DN * 3), ddir = new Float32Array(DN * 3);
  for (let i = 0; i < DN; i++) { const u = Math.random() * 2 - 1, a = Math.random() * 6.2832, r = Math.sqrt(1 - u * u), sp2 = .4 + Math.random(); ddir.set([r * Math.cos(a) * sp2, u * sp2, r * Math.sin(a) * sp2], i * 3); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
  const debris = new THREE.Points(dg, new THREE.PointsMaterial({ size: 2.4, sizeAttenuation: false, color: 0xbfeaff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); debris.frustumCulled = false;
  group.boom.add(debris);

  // far-away nebula cloud behind the blast (cyan / white / deep blue, storyboard shot 06)
  const cloud = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, uniforms: { uT: { value: 0 }, uK: { value: 0 }, uOp: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `precision highp float; varying vec2 vUv; uniform float uT,uK,uOp; ${NOISE}
      void main(){ vec2 q=(vUv-.5)*2.; float d=length(q); float a=atan(q.y,q.x);
        vec2 w=vec2(cos(a+d*2.4+uT*.05),sin(a+d*2.4+uT*.05))*d;
        float n=fbm(w*2.2+uT*.03), m=fbm(w*4.5-n*2.);
        float fall=smoothstep(1.,.05,d);
        vec3 deep=vec3(.02,.12,.42), cy=vec3(.2,.85,1.), wh=vec3(1.);
        vec3 c=mix(deep,cy,smoothstep(.25,.75,n))*(.5+m*1.1)*fall*fall;
        c+=wh*exp(-d*d*26.)*1.4+cy*exp(-d*d*6.)*.35;
        gl_FragColor=vec4(c*uOp*(.35+uK*.65),1.); }`,
  }));
  cloud.renderOrder = -1; group.boom.add(cloud);
  // fibrous shock-wave shell: thick ridged-noise ring with radial filaments (reference: blue supernova shell)
  const shellMat = new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, uniforms: { uT: { value: 0 }, uK: { value: 0 }, uOp: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `precision highp float; varying vec2 vUv; uniform float uT,uK,uOp; ${NOISE}
      float ridge(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*(1.-abs(2.*vn(p)-1.)); p=p*2.1+3.7; a*=.5; } return s; }
      void main(){ vec2 q=(vUv-.5)*2.; float d=length(q); float a=atan(q.y,q.x);
        vec2 w=vec2(cos(a),sin(a));
        float rs=.74;                                                  // shell radius in quad units
        float f1=ridge(vec2(a*3.2,d*5.5-uT*.04)), f2=ridge(vec2(a*9.,d*12.+f1*2.));
        float fil=pow(f1*.6+f2*.55,2.2);                                 // ridged fibres
        float th=.07+.09*f1;                                             // uneven thickness
        float body=exp(-pow((d-rs)/th,2.));
        float lace=exp(-pow((d-rs-.05)/(.2*(.4+f2)),2.))*.35*fil;        // tattered outer lace
        float inner=smoothstep(rs,.15,d)*(.15+.5*fil);
        float edge=smoothstep(1.,.86,d);
        vec3 deep=vec3(.02,.2,.78), mid=vec3(.1,.62,1.), hi=vec3(.75,.97,1.);
        vec3 c=mix(deep,mid,clamp(fil*1.4,0.,1.))*(body*(.7+1.8*fil)+lace+inner);
        c+=hi*pow(body*fil,2.)*1.5;
        gl_FragColor=vec4(c*edge*uOp*(.5+.5*smoothstep(0.,.3,uK)),1.); }`,
  });
  const shell = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shellMat); shell.renderOrder = 0; group.boom.add(shell);
  // dark planets / rocks silhouetted against the blast (they sit in front of it, so they occlude it); lit only by a thin cyan rim
  const silMat = new THREE.ShaderMaterial({
    uniforms: {}, vertexShader: 'varying vec3 vN, vV; void main(){ vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); vV=-mv.xyz; gl_Position=projectionMatrix*mv; }',
    fragmentShader: 'precision highp float; varying vec3 vN,vV; void main(){ float fr=pow(1.-clamp(dot(normalize(vN),normalize(vV)),0.,1.),2.6); gl_FragColor=vec4(vec3(.004,.008,.015)+vec3(.2,.7,1.)*fr*.9,1.); }',
  });
  const sils = [
    { m: new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), silMat), pos: [-40, 20, -84], s: 8.5 },
    { m: new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), silMat), pos: [47, -26, -80], s: 10 },
    { m: new THREE.Mesh(rock(21), silMat), pos: [-26, -30, -78], s: 4.2 },
    { m: new THREE.Mesh(rock(22), silMat), pos: [30, 27, -86], s: 3.4 },
    { m: new THREE.Mesh(rock(23), silMat), pos: [-8, 36, -88], s: 2.2 },
    { m: new THREE.Mesh(rock(24), silMat), pos: [15, -38, -82], s: 2.6 },
  ];
  sils.forEach((o) => { o.m.position.set(o.pos[0], o.pos[1], o.pos[2]); o.m.scale.setScalar(o.s); group.boom.add(o.m); });
  const far = [
    { m: new THREE.Mesh(new THREE.SphereGeometry(9, 40, 28), planetMat(0x1e4f9a, 0x9fd6ff)), pos: [-62, 30, -170] },
    { m: new THREE.Mesh(new THREE.SphereGeometry(16, 40, 28), planetMat(0x0f3b86, 0x78c4f0)), pos: [74, -34, -150] },
    { m: new THREE.Mesh(new THREE.SphereGeometry(4.5, 32, 24), planetMat(0x6b6f86, 0xd9dcec)), pos: [52, 36, -180] },
  ];
  far.forEach((f) => { f.m.position.set(f.pos[0], f.pos[1], f.pos[2]); group.boom.add(f.m); });

  // project labels that ride beside the two flyby meteors
  const label = (txt: string) => { const c = document.createElement('canvas'); c.width = 1024; c.height = 192; const g = c.getContext('2d')!;
    g.font = '600 78px Orbitron, ui-monospace, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(190,240,255,.95)'; g.shadowColor = 'rgba(80,210,255,.9)'; g.shadowBlur = 18;
    g.fillText(txt, 512, 96); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(4.4, .83), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); return m; };
  const labels = [label('PROJECT 01 · 3D CHARACTER'), label('PROJECT 02 · 3D CHARACTER'), label('PROJECT 03 · 3D CHARACTER')];
  labels.forEach((l) => { l.renderOrder = 5; });
  // honest test-card shown in each rock's 16:9 'window' until real footage exists
  const card = (n: number) => { const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d')!;
    g.fillStyle = '#04060a'; g.fillRect(0, 0, 640, 360); g.strokeStyle = 'rgba(95,230,255,.7)'; g.lineWidth = 3; g.strokeRect(6, 6, 628, 348);
    g.strokeStyle = 'rgba(200,215,235,.55)'; g.lineWidth = 1.5; const cx = 320, cy = 170; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * 90, cy + Math.sin(a) * 90 * .7); g.stroke(); }
    g.beginPath(); g.ellipse(cx, cy, 90, 63, 0, 0, 6.283); g.stroke(); g.ellipse(cx, cy, 45, 32, 0, 0, 6.283); g.stroke();
    g.fillStyle = 'rgba(210,235,250,.9)'; g.font = '600 26px ui-monospace, monospace'; g.textAlign = 'center'; g.fillText(`SAMPLE · FOOTAGE PENDING`, 320, 300); g.font = '20px ui-monospace, monospace'; g.fillText(`PROJECT 0${n} · 00:00:00:00`, 320, 332);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const wins = [1, 2, 3].map((n) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, .96), new THREE.MeshBasicMaterial({ map: card(n), transparent: true, depthWrite: false })); m.renderOrder = 5; return m; });

  /* ── meteors ── */
  const mat = new THREE.MeshStandardMaterial({ color: 0x3a342f, roughness: .95, metalness: .05, flatShading: true });
  const meteors = [0, 1, 2].map((i) => { const m = new THREE.Mesh(rock(i + 1), mat); group.meteors.add(m); return m; });
  labels.forEach((l) => group.meteors.add(l)); wins.forEach((w) => group.meteors.add(w));
  const dust: THREE.Mesh[] = [];
  for (let i = 0; i < 14; i++) { const m = new THREE.Mesh(rock(10 + i), mat); m.scale.setScalar(.12 + Math.random() * .3); m.userData = { a: Math.random() * 6.28, r: 3 + Math.random() * 8, z: -10 - Math.random() * 70, s: .3 + Math.random() }; group.meteors.add(m); dust.push(m); }

  // final page: dim planets in a dark star-field (no coloured nebula)
  const fin = [
    { m: new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), planetMat(0x0c1426, 0x35456a, .55)), pos: [-46, 24, -125], s: 11 },
    { m: new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), planetMat(0x0a0f1c, 0x2a3552, .5)), pos: [58, -26, -150], s: 7 },
  ];
  fin.forEach((o) => { o.m.position.set(o.pos[0], o.pos[1], o.pos[2]); o.m.scale.setScalar(o.s); group.stars.add(o.m); });

  const out = { shake: 0, flash: 0, glance: 0, dark: 0, anchors: [{ x: 0, y: 0, z: 0, on: 0 }, { x: 0, y: 0, z: 0, on: 0 }, { x: 0, y: 0, z: 0, on: 0 }], novaT: 0 };

  function update(p: number, t: number, env: { dive: number; travel: number; streak: number }) {
    const inTunnel = Math.max(sm(p, .25, .275) * (1 - sm(p, .42, .52)), env.dive * (p < .26 ? 1 : 0));
    const spaceOn = p >= .25 || env.dive > 0;
    group.tunnel.visible = inTunnel > .01; tunnelMat.uniforms.uOp.value = inTunnel;
    tunnelMat.uniforms.uT.value = t; tunnelMat.uniforms.uTravel.value = env.travel; tunnelMat.uniforms.uWarp.value = env.streak;
    streakMat.uniforms.uTravel.value = env.travel * .35; streakMat.uniforms.uLen.value = .6 + env.streak * 26; streakMat.uniforms.uOp.value = inTunnel;
    hole.position.set(0, 0, -26); hole.scale.setScalar(6 * (1 + 1.3 * range(p, .33, .5))); hole.visible = inTunnel > .01;
    holeMat.uniforms.uT.value = t; holeMat.uniforms.uOp.value = inTunnel;
    gates.forEach((q, i) => {
      const z = -(((q.off + env.travel * .5) % 60) + 5); const far = clamp(1 - (-z - 5) / 60), near = clamp((-z - 6) / 10) * sm(z, -30, -24);
      q.g.position.z = z; q.g.rotation.z = t * .08 * (i % 2 ? 1 : -1); const o = inTunnel * far * near;
      q.m1.opacity = o * .9; q.m2.opacity = o * .7; q.g.visible = o > .01;
    });
    const starsOn = (p > .4 && p < .855) || p > .965;
    group.stars.visible = starsOn; (neb.material as THREE.ShaderMaterial).uniforms.uT.value = t;
    (neb.material as THREE.ShaderMaterial).uniforms.uOp.value = p > .965 ? .1 : sm(p, .4, .5);
    fin.forEach((o) => { o.m.visible = p > .965; });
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
    const R = 3 + Math.pow(T, .6) * 26;
    nova.position.set(0, 0, -95); nova.scale.setScalar(R); (nova.material as THREE.ShaderMaterial).uniforms.uT.value = t; (nova.material as THREE.ShaderMaterial).uniforms.uK.value = T;
    cloud.visible = nova.visible; cloud.position.set(0, 0, -112); cloud.scale.setScalar(R * 7.5);
    (cloud.material as THREE.ShaderMaterial).uniforms.uT.value = t; (cloud.material as THREE.ShaderMaterial).uniforms.uK.value = T;
    (cloud.material as THREE.ShaderMaterial).uniforms.uOp.value = 1 - sm(p, .7, .8);
    shell.visible = nova.visible; shell.position.set(0, 0, -95.5); shell.scale.setScalar(5 + Math.pow(T, .72) * 52);
    shellMat.uniforms.uT.value = t; shellMat.uniforms.uK.value = T; shellMat.uniforms.uOp.value = 1 - sm(p, .7, .8);
    sils.forEach((o, i) => { o.m.visible = nova.visible; o.m.position.x = o.pos[0] + Math.sin(t * .05 + i) * .6; o.m.rotation.set(t * .03 * (i + 1), t * .02 * i, 0); });
    far.forEach((f, i) => { f.m.visible = nova.visible; f.m.rotation.y = t * (.05 + i * .02); });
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
    const worksOn = p >= .59 && p < .86;
    group.meteors.visible = worksOn;
    const flyby = (m: THREE.Mesh, a0: number, a1: number, side: -1 | 1, idx: number) => {
      const u = range(p, a0, a1); const v = slowMid(u);
      m.visible = u > 0 && u < 1;
      m.position.set(side * (3.4 - 1.2 * Math.sin(Math.PI * v)), .6 + .5 * Math.sin(v * 3), THREE.MathUtils.lerp(-60, 8, v));
      m.scale.setScalar(2.6); m.rotation.set(t * .16 + side, t * .22, t * .1);
      const mid = bump(p, a0, a1); out.anchors[idx] = { x: m.position.x, y: m.position.y, z: m.position.z, on: m.visible ? Math.pow(mid, 3) : 0 };
      const wn = wins[idx]; wn.visible = m.visible; wn.position.set(m.position.x + side * .15, m.position.y + .35, m.position.z + 2.3); wn.rotation.set(-.08, side * -.3, side * .05); (wn.material as THREE.MeshBasicMaterial).opacity = Math.pow(mid, 2);
      const lb = labels[idx]; lb.visible = m.visible; lb.position.set(m.position.x + side * -.2, m.position.y - 1.35, m.position.z + .6);
      lb.rotation.set(-.12, side * .38, side * -.16); (lb.material as THREE.MeshBasicMaterial).opacity = Math.pow(mid, 2);
      return side * mid;
    };
    const g1 = flyby(meteors[0], .665, .74, -1, 0), g2 = flyby(meteors[1], .745, .81, 1, 1);
    out.glance = -(g1 + g2) * .22;
    // PROJECT 03: the giant rock drifts in slowly (card opens), then accelerates into the camera
    const bigU = range(p, .805, .857), big = meteors[2];
    const slowZ = bigU < .55 ? THREE.MathUtils.lerp(-60, -17, sm(bigU, 0, .55)) : THREE.MathUtils.lerp(-17, 2, Math.pow((bigU - .55) / .45, 2.2));
    big.visible = bigU > 0; big.position.set(0, 0, slowZ); big.scale.setScalar(3.2 + Math.pow(bigU, 2.4) * 17); big.rotation.set(t * .06, t * .1, 0);
    const o3 = sm(bigU, .2, .32) * (1 - sm(bigU, .5, .6));
    out.anchors[2] = { x: 0, y: .6, z: slowZ, on: big.visible ? o3 : 0 };
    wins[2].visible = big.visible; wins[2].position.set(.1, -1.2, slowZ + 6); wins[2].scale.setScalar(2.2); wins[2].rotation.set(-.06, 0, 0); (wins[2].material as THREE.MeshBasicMaterial).opacity = o3 * o3;
    labels[2].visible = big.visible; labels[2].position.set(0, -3.2, slowZ + 6); labels[2].scale.setScalar(2.2); labels[2].rotation.set(-.1, 0, 0); (labels[2].material as THREE.MeshBasicMaterial).opacity = o3 * o3;
    out.dark = sm(p, .845, .857);
    dust.forEach((d) => { const k = d.userData; const z = ((k.z + t * k.s * 3 + 90) % 80) - 80; d.position.set(Math.cos(k.a) * k.r, Math.sin(k.a) * k.r * .6, z); d.rotation.x = t * k.s; d.rotation.y = t * .6 * k.s; });
    return { spaceOn, ...out };
  }
  return { scene, update, stars: group.stars };
}
