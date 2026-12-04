import * as THREE from 'three';
import { CHAPTER_JUMPS, DOOR_LIGHT, LOCK_AT, PAT_TARGET, SCREENS, bump, clamp, range, sm } from './config';
import { Post } from './post';
import { createEye } from './eye';
import { createSpace } from './space';
import { createDummy, createDust, createFloor, defaultPose } from './dummy';
import { createHud, loadSite, type SiteData } from './hud';

type Phase = 'wait' | 'anchor' | 'kneel' | 'pat' | 'snap' | 'dive' | 'done';
const lerp = THREE.MathUtils.lerp;

export async function startStory() {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-story-canvas]')!;
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' }); }
  catch { document.documentElement.classList.add('story-nogl'); return; }
  renderer.autoClear = false; renderer.setClearColor(0x000000, 1);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches ? .3 : 1;
  const root = document.documentElement;
  root.classList.add('story-ready');

  let W = innerWidth, H = innerHeight, aspect = W / H;
  const dpr = () => Math.min(devicePixelRatio || 1, W < 800 ? 1.5 : 2);
  const post = new Post(W, H);
  const space = createSpace();
  const bgCam = new THREE.PerspectiveCamera(62, aspect, .1, 1200);
  const fg = new THREE.Scene(); const fgBack = new THREE.Scene(); const fgDoors = new THREE.Scene(); const fgCam = new THREE.OrthographicCamera(-aspect, aspect, 1, -1, -10, 10);
  const stage = new THREE.Scene(); const stageCam = new THREE.PerspectiveCamera(32, aspect, .05, 80);

  /* ── FG layers ── */
  const eye = createEye(); fg.add(eye.mesh);
  const site: SiteData = await Promise.race([loadSite(), new Promise<SiteData>((r) => setTimeout(() => r({ projects: [], story: { full: '', bust: '' } }), 3800))]);

  // the stand-in character (cylinder + sphere) on a wet black floor with silver dust
  const dummy = createDummy(); const floor = createFloor(); const dust = createDust();
  stage.add(floor.mesh, dust.pts, dummy.root);

  // doors + light for act 5 (colour: DOOR_LIGHT in config.ts). Order: light → silhouette → doors, so she is only seen through the crack.
  const lightMat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, uniforms: { uT: { value: 0 }, uAspect: { value: aspect }, uB: { value: 1 }, uCol: { value: new THREE.Color(DOOR_LIGHT) }, uWhite: { value: 0 }, uSlit: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `precision highp float; varying vec2 vUv; uniform float uT,uAspect,uB,uWhite,uSlit; uniform vec3 uCol;
      void main(){ vec2 q=(vUv-.5)*vec2(uAspect,1.); float r=length(q); float a=atan(q.y,q.x);
        float rays=.3+.7*pow(.5+.5*sin(a*22.+uT*.4)*sin(a*9.-uT*.25),1.4);
        float core=exp(-r*5.)*2.4; float c=exp(-r*1.6)*1.6+core;
        float streak=exp(-q.y*q.y*90.)*exp(-abs(q.x)*.9)*1.1;
        float slit=exp(-q.x*q.x*260.)*smoothstep(.62,.0,abs(q.y))*uSlit*1.6;   // the vertical slit of light between the doors
        vec3 tint=mix(uCol,vec3(1.),clamp(core*.5+uWhite,0.,1.));
        vec3 col=tint*(c*(.5+rays*.5)+.1+streak+slit)*uB; gl_FragColor=vec4(min(col,vec3(2.8)),1.); }`,
  });
  const light = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lightMat); light.frustumCulled = false; light.renderOrder = 2; light.visible = false; fgBack.add(light);
  // dark metal door leaf drawn on a canvas: inset frame, half-octagon panel on the seam side, bevel lines, a vertical handle
  const doorTex = (left: boolean) => {
    const W2 = 1300, H2 = 1000, c = document.createElement('canvas'); c.width = W2; c.height = H2; const g = c.getContext('2d')!;
    const gr = g.createLinearGradient(0, 0, W2, 0); gr.addColorStop(left ? 1 : 0, '#1b222c'); gr.addColorStop(left ? 0 : 1, '#0c1016'); g.fillStyle = gr; g.fillRect(0, 0, W2, H2);
    g.save(); if (left) { g.translate(W2, 0); g.scale(-1, 1); }                // draw as the RIGHT leaf (seam at x=0), mirror for the left
    const line = (w: number, col: string) => { g.lineWidth = w; g.strokeStyle = col; g.lineJoin = 'round'; };
    line(10, 'rgba(150,170,190,.55)'); g.strokeRect(-20, 40, 1230, 920);               // outer frame (meets the seam)
    line(3, 'rgba(120,140,160,.35)'); g.strokeRect(-20, 78, 1190, 844);
    const oct = (cx: number, cy: number, rw: number, rh: number, cut: number) => { g.beginPath(); g.moveTo(cx - rw + cut, cy - rh); g.lineTo(cx + rw - cut, cy - rh); g.lineTo(cx + rw, cy - rh + cut); g.lineTo(cx + rw, cy + rh - cut); g.lineTo(cx + rw - cut, cy + rh); g.lineTo(cx - rw + cut, cy + rh); g.lineTo(cx - rw, cy + rh - cut); g.lineTo(cx - rw, cy - rh + cut); g.closePath(); };
    line(8, 'rgba(160,180,200,.6)'); oct(40, 500, 330, 330, 120); g.stroke();       // half-octagon panel; the other half sits on the other leaf
    line(3, 'rgba(110,130,150,.4)'); oct(40, 500, 288, 288, 100); g.stroke();
    g.fillStyle = 'rgba(8,11,16,.55)'; oct(40, 500, 288, 288, 100); g.fill();
    line(4, 'rgba(120,140,160,.4)'); g.strokeRect(520, 130, 500, 250); g.strokeRect(520, 620, 500, 250);   // upper / lower inset panels
    g.fillStyle = 'rgba(190,205,220,.85)'; g.beginPath(); g.roundRect(396, 470, 22, 230, 11); g.fill();     // handle
    g.fillStyle = 'rgba(190,205,220,.5)'; g.fillRect(386, 482, 42, 8); g.fillRect(386, 680, 42, 8);
    g.restore(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  };
  const DW = 2.6;                                                                 // door-leaf width in ortho units (screen half-width = aspect)
  const doorMat = (left: boolean) => new THREE.MeshBasicMaterial({ map: doorTex(left), color: 0xffffff, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const doorL = new THREE.Mesh(new THREE.PlaneGeometry(DW, 2), doorMat(true)), doorR = new THREE.Mesh(new THREE.PlaneGeometry(DW, 2), doorMat(false));
  [doorL, doorR].forEach((d) => { d.renderOrder = 3; d.visible = false; fgDoors.add(d); });
  const edgeL = new THREE.Mesh(new THREE.PlaneGeometry(.012, 2), new THREE.MeshBasicMaterial({ color: 0xfff1d0, transparent: true, depthTest: false, toneMapped: false })), edgeR = edgeL.clone();
  [edgeL, edgeR].forEach((d) => { d.renderOrder = 4; d.visible = false; fgDoors.add(d); });
  const doorTint = new THREE.Color(), doorCol = new THREE.Color(DOOR_LIGHT), whiteC = new THREE.Color(1, 1, 1);

  // cursor dust (screen space, silver, lingers ~1.4 s behind the pointer: shot 01)
  const CN = 140, cpos = new Float32Array(CN * 3), cvel = new Float32Array(CN * 2), clife = new Float32Array(CN); let cHead = 0;
  for (let i = 0; i < CN; i++) cpos[i * 3 + 2] = 99;
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(cpos, 3));
  const cdust = new THREE.Points(cg, new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, color: 0xcfd8e6, transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false }));
  cdust.frustumCulled = false; cdust.renderOrder = 8; fg.add(cdust);

  // warm sparks for the head-pat
  const SN = 90, spos = new Float32Array(SN * 3), sv = new Float32Array(SN * 2), sl = new Float32Array(SN); let sHead = 0;
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(spos, 3));
  const sparks = new THREE.Points(sg, new THREE.PointsMaterial({ size: 4, sizeAttenuation: false, color: 0xffc98a, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false }));
  sparks.frustumCulled = false; sparks.renderOrder = 9; fg.add(sparks);
  for (let i = 0; i < SN; i++) spos[i * 3 + 2] = 99;

  /* ── HUD + data ── */
  const phEl = document.querySelector<HTMLElement>('[data-ph]');
  const hud = createHud(site.projects);
  const t0 = performance.now();

  /* ── input ── */
  const mouse = new THREE.Vector2(), mouseS = new THREE.Vector2(); let hasPointer = false;
  addEventListener('pointermove', (e) => { mouse.set((e.clientX / W) * 2 - 1, -((e.clientY / H) * 2 - 1)); hasPointer = true; onPat(e); }, { passive: true });
  // phones: the browser can swallow pointermove during a touch drag, so head-pat also listens to touch events directly
  const touchPat = (e: TouchEvent) => { const t = e.touches[0]; if (!t) return; mouse.set((t.clientX / W) * 2 - 1, -((t.clientY / H) * 2 - 1)); hasPointer = true; onPat(t); if (phase === 'pat' && e.cancelable) e.preventDefault(); };
  addEventListener('touchstart', (e) => { const t = e.touches[0]; if (t) { lastX = t.clientX; touchPat(e); } }, { passive: false });
  addEventListener('touchmove', touchPat, { passive: false });

  /* ── scroll (native, damped) ── */
  const spacer = document.querySelector<HTMLElement>('[data-story-scroll]')!; spacer.style.height = `${SCREENS * 100}svh`;
  const maxScroll = () => Math.max(1, document.documentElement.scrollHeight - innerHeight);
  let target = clamp(scrollY / maxScroll()), p = target, prev = p, vel = 0, locked = false;
  addEventListener('scroll', () => { target = clamp(scrollY / maxScroll()); if (locked && target > LOCK_AT) { target = LOCK_AT; scrollTo(0, LOCK_AT * maxScroll()); } }, { passive: true });
  const jump = (to: number) => {
    if (to > LOCK_AT + .001 && phase !== 'done') finishInteraction(true);
    scrollTo({ top: to * maxScroll(), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  hud.chapters.forEach((c, i) => c.addEventListener('click', () => jump(CHAPTER_JUMPS[i])));
  document.querySelectorAll<HTMLElement>('[data-jump]').forEach((b) => b.addEventListener('click', () => jump(Number(b.dataset.jump))));

  /* ── act 2: interaction state machine ── */
  let phase: Phase = 'wait', phaseT = 0, pats = 0, dive = 0, kneel = 0, snapT = 0;
  const anchor = document.querySelector<HTMLElement>('[data-act2-anchor]');
  const hudInteract = hud.interact; const counter = document.querySelector<HTMLElement>('[data-pat-count]'); const instr = document.querySelector<HTMLElement>('[data-act2-text]');
  const setPhase = (ph: Phase) => { phase = ph; phaseT = 0; root.dataset.act2 = ph; };
  const say = (en: string, vi: string) => { if (instr) instr.textContent = root.lang === 'vi' ? vi : en; };
  const lock = () => { locked = true; root.classList.add('story-locked'); target = LOCK_AT; scrollTo(0, LOCK_AT * maxScroll()); };
  const unlock = () => { locked = false; root.classList.remove('story-locked'); };
  function finishInteraction(skip = false) {
    if (phase === 'done') return;
    unlock(); setPhase('done'); dive = 0; if (hudInteract) hudInteract.hidden = true; if (anchor) anchor.hidden = true;
    if (skip) { p = Math.max(p, LOCK_AT); }
  }
  anchor?.addEventListener('click', () => { if (phase !== 'anchor') return; setPhase('kneel'); say('', ''); if (anchor) anchor.hidden = true; });
  document.querySelector('[data-act2-skip]')?.addEventListener('click', () => { if (phase === 'pat' || phase === 'anchor' || phase === 'kneel') beginSnap(); });
  let lastX = 0, dir = 0, travelX = 0;
  function onPat(e: { clientX: number; clientY: number }) {
    if (phase !== 'pat') return;
    const hp = headScreen(); const dx = e.clientX - hp.x, dy = e.clientY - hp.y;
    if (Math.hypot(dx / (hp.r * 1.1), dy / (hp.r * 1.25)) > 1) { dir = 0; travelX = 0; lastX = e.clientX; return; }
    travelX += e.clientX - lastX; lastX = e.clientX;
    const s = Math.sign(travelX);
    if (Math.abs(travelX) > 46 && s !== dir) { dir = s; travelX = 0; pats++; emitSparks(); if (counter) counter.textContent = `${Math.min(pats, PAT_TARGET)}/${PAT_TARGET}`; if (pats >= PAT_TARGET) beginSnap(); }
    pivotNudge = clamp(dx / hp.r, -1, 1);
  }
  let pivotNudge = 0;
  const hv = new THREE.Vector3(), hr = new THREE.Vector3();
  function headScreen() {
    dummy.head.getWorldPosition(hv); const c = hv.clone().project(stageCam);
    hr.setFromMatrixColumn(stageCam.matrixWorld, 0).multiplyScalar(.27).add(hv).project(stageCam);
    return { x: (c.x * .5 + .5) * W, y: (1 - (c.y * .5 + .5)) * H, r: Math.abs(hr.x - c.x) * .5 * W };
  }
  function emitSparks() { dummy.head.getWorldPosition(hv); const c = hv.clone().project(stageCam); for (let n = 0; n < 8; n++) { const i = sHead++ % SN; spos[i * 3] = c.x * aspect + (Math.random() - .5) * .35; spos[i * 3 + 1] = c.y + .12 + Math.random() * .2; spos[i * 3 + 2] = 0; sv[i * 2] = (Math.random() - .5) * .15; sv[i * 2 + 1] = .25 + Math.random() * .35; sl[i] = 1; } }
  function beginSnap() { if (hudInteract) hudInteract.classList.add('is-snap'); if (anchor) anchor.hidden = true; setPhase('snap'); }

  /* ── frame ── */
  let last = performance.now();
  const bgv = new THREE.Vector3();
  const project = (x: number, y: number, z: number): [number, number] | null => { bgv.set(x, y, z).project(bgCam); if (bgv.z > 1) return null; return [(bgv.x * .5 + .5) * W, (1 - (bgv.y * .5 + .5)) * H]; };
  let blinkAt = 3, blink = 0; const mouseP = new THREE.Vector2(), warpS = new THREE.Vector2();
  const snapUpV = () => (phase === 'snap' || phase === 'dive' ? sm(snapT, 0, .25) : 0);

  function frame(now: number) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000); last = now; const t = (now - t0) / 1000; phaseT += dt;
    mouseS.lerp(mouse, 1 - Math.exp(-dt * 6));

    // scroll → progress (damped), with the act-2 lock
    if (!locked && phase === 'wait' && target >= LOCK_AT - .004 && p >= LOCK_AT - .02) { lock(); setPhase('anchor'); if (hudInteract) hudInteract.hidden = false; if (anchor) anchor.hidden = false; say('Touch the glowing point.', 'Chạm vào điểm sáng.'); }
    if (locked) target = Math.min(target, LOCK_AT);
    p += (target - p) * (1 - Math.exp(-dt * (locked ? 6 : 4.2)));
    vel = (p - prev) / Math.max(dt, 1e-3); prev = p;
    const streak = clamp(Math.abs(vel) / .1) ;

    // act-2 phases
    if (phase === 'kneel') { kneel = Math.min(1, phaseT / 1.3); if (kneel >= 1) { setPhase('pat'); pats = 0; if (counter) counter.textContent = `0/${PAT_TARGET}`; say('Move the cursor across her head to comfort her.', 'Di chuột qua lại ngang đầu để xoa đầu cô ấy.'); } }
    if (phase === 'snap') { snapT = Math.min(1, phaseT / 1.5); if (snapT >= 1) setPhase('dive'); }
    if (phase === 'dive') { dive = Math.min(1, phaseT / 2.2); if (dive >= 1) { finishInteraction(); target = .272; scrollTo(0, .272 * maxScroll()); p = LOCK_AT; } }
    if (phase !== 'pat' && phase !== 'snap') pivotNudge *= .9;

    /* eye */
    const eyeIn = 1 - sm(p, .012, .1);
    let eyeA = eyeIn, eyeZoom = THREE.MathUtils.lerp(1, .5, sm(p, 0, .1));
    blinkAt -= dt; if (blinkAt < 0) { blink = 1; blinkAt = 3 + Math.random() * 3; } blink = Math.max(0, blink - dt * 7);
    eye.u.uOpen.value = (1 - Math.sin(Math.min(1, blink) * Math.PI) * .95) * (1 - (phase === 'snap' || phase === 'dive' ? 0 : 0));
    const look = hasPointer ? mouseS : new THREE.Vector2(Math.sin(t * .5) * .4, Math.cos(t * .37) * .2);
    eye.u.uLook.value.copy(look); eye.u.uTime.value = t; eye.u.uAspect.value = aspect;
    if (phase === 'snap' || phase === 'dive') { eye.u.uSnap.value = 1; if (phase === 'snap') { eyeA = Math.max(eyeA, sm(snapT, .6, 1)); eyeZoom = THREE.MathUtils.lerp(.5, .9, sm(snapT, .6, 1)); eye.u.uLook.value.set(0, 0); }
      if (phase === 'dive') { eyeA = 1 - sm(dive, .82, 1); eyeZoom = THREE.MathUtils.lerp(.9, 38, Math.pow(dive, 2.4)); eye.u.uLook.value.set(0, 0); } } else eye.u.uSnap.value = 0;
    eye.u.uAlpha.value = eyeA; eye.u.uZoom.value = eyeZoom; eye.mesh.visible = eyeA > .003;

    /* the stand-in character + its camera (acts 1, 2 and 5) */
    const showA = sm(p, .02, .06) * (1 - sm(p, .246, .262)) * (phase === 'dive' ? 1 - sm(dive, 0, .3) : 1);
    const seam = sm(p, .858, .866), open = sm(p, .866, .92), forward = sm(p, .9, .955);
    const doors = p > .85 && p < .972;
    light.visible = doors; doorL.visible = doorR.visible = edgeL.visible = edgeR.visible = doors;
    const gap = .018 + open * (aspect + .4) * .5, dsx = Math.max(1, aspect / 2.5);
    doorL.scale.x = doorR.scale.x = dsx; doorL.position.x = -gap - DW * dsx / 2; doorR.position.x = gap + DW * dsx / 2; edgeL.position.x = -gap; edgeR.position.x = gap;
    lightMat.uniforms.uT.value = t; lightMat.uniforms.uAspect.value = aspect; lightMat.uniforms.uB.value = .5 + seam * .35 + forward * .7;
    lightMat.uniforms.uWhite.value = sm(p, .93, .968); lightMat.uniforms.uSlit.value = 1 - open;
    // door leaves are lit by the light behind them: near-black at the crack, warm metal once the gap opens
    doorTint.copy(whiteC).lerp(doorCol, .6).multiplyScalar(.9 + open * 3.2 + forward * 1.6);
    (doorL.material as THREE.MeshBasicMaterial).color.copy(doorTint); (doorR.material as THREE.MeshBasicMaterial).color.copy(doorTint);
    (edgeL.material as THREE.MeshBasicMaterial).color.copy(doorCol).lerp(whiteC, .55).multiplyScalar(1 + open); (edgeR.material as THREE.MeshBasicMaterial).color.copy((edgeL.material as THREE.MeshBasicMaterial).color);
    const silA = doors ? sm(p, .86, .885) * (1 - sm(p, .955, .972)) : 0;
    const fin = sm(p, .968, .984) * (p > .965 ? 1 : 0);
    const narrow = W < 800; const fitD = Math.max(1, 1 / (aspect * 1.2));
    const pose = defaultPose(); pose.alpha = 0; let az = 0, camY = 1.3, dist = 2.9, ty = 1.62, fov = 32, dx = 0, dz = 0, ry = 0;
    const kn = phase === 'done' ? 0 : kneel;
    if (p < .27) {
      const orbit = sm(p, .03, .1), scan = sm(p, .1, .25);
      az = lerp(-.55, .55, orbit) + lerp(0, .5, scan) + mouseS.x * .07; ty = lerp(1.62, .8, scan); camY = lerp(1.32, .5, scan) + mouseS.y * .05; dist = lerp(2.9, 3.5, scan);
      pose.k = kn; pose.bow = kn; pose.turn = -.24 * kn; ry = -.24 * kn * (1 - snapUpV());
      pose.nudge = pivotNudge; pose.snap = snapUpV(); pose.alpha = showA;
      ty = lerp(ty, .72, kn); dist = lerp(dist, 3.7, kn);
      if (phase === 'snap' || phase === 'dive') {       // dolly zoom: the camera pushes in while the lens widens, the head keeps its size
        const z = sm(snapT, .1, 1); const d1 = dist, f1 = fov; az = lerp(az, 0, z); dist = lerp(d1, 1.05, z * (phase === 'dive' ? 1 : .96));
        fov = 2 * Math.atan(Math.tan(f1 * Math.PI / 360) * dist / d1) * 180 / Math.PI; ty = lerp(ty, 1.0, z); camY = lerp(camY, 1.05, z);
      }
      pose.refl = sm(p, .12, .2) * .85 * (phase === 'dive' ? 1 - dive : 1);
    } else if (p > .85) {
      pose.sil = silA > 0 ? 1 : 0; pose.warm = pose.sil; pose.alpha = Math.max(silA, fin);
      if (fin > 0) { pose.crossed = 1; pose.hip = 1; pose.sil = 0; pose.warm = 0; dist = narrow ? 6.9 / fitD : 2.9; ty = narrow ? .42 : 1.5; camY = ty; dx = narrow ? 0 : 2.9 * Math.tan(16 * Math.PI / 180) * aspect * .52; pose.refl = 0; }
      else { dist = 6.2; ty = 1.05; camY = 1.05; dz = lerp(-1.6, .5, forward); pose.push = open; pose.reach = sm(p, .93, .955); pose.refl = open * .9; }
    }
    pose.breathe = t;
    dummy.root.position.set(dx, 0, dz); dummy.root.rotation.y = ry; dummy.update(pose);
    dist *= fitD;
    stageCam.fov = fov; stageCam.aspect = aspect; stageCam.updateProjectionMatrix();
    stageCam.position.set(Math.sin(az) * dist, camY, Math.cos(az) * dist); stageCam.lookAt(0, ty, 0); stageCam.updateMatrixWorld();
    const stageA = Math.max(pose.alpha, 0);
    const stageOn = stageA > .004;
    floor.mat.uniforms.uOp.value = pose.refl * stageA; floor.mat.uniforms.uT.value = t; floor.mesh.visible = pose.refl > .01;
    dust.mat.uniforms.uT.value = t; dust.mat.uniforms.uDpr.value = dpr(); dust.mat.uniforms.uCalm.value = calm < 1 ? 0 : 1;
    dust.mat.uniforms.uOp.value = (fin > 0 ? .3 * fin : p > .85 ? stageA * .3 : 0) * (calm < 1 ? .6 : 1);   // act I stays pure black: no dust specks before the cosmos dust.pts.visible = dust.mat.uniforms.uOp.value > .004;
    if (phEl) { phEl.style.opacity = stageA > .08 && !(p > .86 && p < .975) && !(p >= .975 && narrow) ? '1' : '0'; phEl.dataset.mode = p > .9 ? 'fin' : 'std'; }
    // sparks
    const sp = sg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < SN; i++) { if (sl[i] > 0) { sl[i] -= dt * .8; spos[i * 3] += sv[i * 2] * dt; spos[i * 3 + 1] += sv[i * 2 + 1] * dt; if (sl[i] <= 0) spos[i * 3 + 2] = 99; } } sp.needsUpdate = true;

    // cursor warp + lagged dust (shot 01)
    const spd = Math.hypot(mouse.x - mouseP.x, mouse.y - mouseP.y) / Math.max(dt, 1e-3); mouseP.copy(mouse);
    warpS.lerp(mouse, 1 - Math.exp(-dt * 1.6));
    const early = 1 - sm(p, .04, .13);
    post.u.uWarp.value.set(warpS.x * .5 + .5, warpS.y * .5 + .5, hasPointer ? clamp(.18 + spd * .25) * early * calm : 0); post.u.uAspect.value = aspect;
    if (hasPointer && early > .05 && spd > .08) for (let n = 0; n < 2; n++) { const i = cHead++ % CN; cpos[i * 3] = mouse.x * aspect + (Math.random() - .5) * .08; cpos[i * 3 + 1] = mouse.y + (Math.random() - .5) * .08; cpos[i * 3 + 2] = 0; cvel[i * 2] = (Math.random() - .5) * .05; cvel[i * 2 + 1] = (Math.random() - .5) * .05; clife[i] = 1.4; }
    const cp = cg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < CN; i++) if (clife[i] > 0) { clife[i] -= dt; cpos[i * 3] += cvel[i * 2] * dt; cpos[i * 3 + 1] += cvel[i * 2 + 1] * dt; if (clife[i] <= 0) cpos[i * 3 + 2] = 99; } cp.needsUpdate = true;
    (cdust.material as THREE.PointsMaterial).size = 3 * dpr();

    /* background space */
    const env = { dive: dive, travel: p * 700 + t * 24 + dive * 40, streak: Math.max(streak, dive * .9) };
    const sp2 = space.update(p, t, env);
    const bgOn = (p >= .25 && p < .86) || dive > 0 || p > .965;
    const tunnelK = sm(p, .25, .275) * (1 - sm(p, .42, .52));
    const wLook = (sm(p, .26, .3) * (1 - sm(p, .44, .56)) + .25 * sm(p, .56, .86)) * (1 - .8 * tunnelK);   // keep the black hole near the centre
    bgCam.fov = 62 + env.streak * 16 + dive * 30;
    bgCam.rotation.order = 'YXZ';
    bgCam.rotation.y = -mouseS.x * 1.35 * wLook + sp2.glance + (dive > 0 ? 0 : 0);
    bgCam.rotation.x = mouseS.y * .42 * wLook;
    const shake = sp2.shake * calm;
    bgCam.position.set((Math.random() - .5) * shake * .5, (Math.random() - .5) * shake * .5, 0); bgCam.rotation.z = (Math.random() - .5) * shake * .05 + sp2.glance * .1;
    bgCam.aspect = aspect; bgCam.updateProjectionMatrix();

    /* post */
    const snapFx = phase === 'snap' ? bump(snapT, 0, 1) : 0;
    post.u.uTime.value = t;
    post.u.uBlur.value = (env.streak * .12 + dive * .55 + snapFx * .35 + sp2.shake * .05) * calm;
    post.u.uRGB.value = (.0015 + env.streak * .004 + snapFx * .02 + sp2.shake * .006 + dive * .012) * calm;
    post.u.uNoise.value = .018 + (snapFx * .35 + dive * .12) * calm;
    post.u.uGlitch.value = (snapFx + (phase === 'dive' ? .4 : 0)) * calm;
    const finalFlash = 1.7 * sm(p, .945, .968) * (1 - sm(p, .968, .984));
    post.u.uFlash.value = (sp2.flash + finalFlash + snapFx * .5 + dive * dive * .4) * (calm < 1 ? .5 : 1);
    post.u.uDark.value = sm(p, .845, .857) * (1 - sm(p, .861, .869));
    post.u.uCenter.value.set(.5, .5);
    post.u.uBloom.value = p > .85 && p < .975 ? .08 : .35; post.u.uExpose.value = 1; post.u.uVig.value = p < .25 ? .9 : .5;

    // draw
    renderer.setRenderTarget(post.rt); renderer.clear(true, true, true);
    if (bgOn) renderer.render(space.scene, bgCam);
    renderer.clearDepth(); renderer.render(fgBack, fgCam);
    if (stageOn) { renderer.clearDepth(); renderer.render(stage, stageCam); }
    if (doors) { renderer.clearDepth(); renderer.render(fgDoors, fgCam); }
    renderer.clearDepth(); renderer.render(fg, fgCam);
    post.draw(renderer);

    hud.update(p, { anchors: sp2.anchors, project, locked });
    if (anchor && !anchor.hidden) { anchor.style.left = `${W * .5 + Math.min(W * .16, 160)}px`; anchor.style.top = `${H * .5}px`; }
  }

  function resize() {
    W = innerWidth; H = innerHeight; aspect = W / H;
    renderer.setPixelRatio(dpr()); renderer.setSize(W, H, false);
    post.resize(Math.round(W * dpr()), Math.round(H * dpr()));
    fgCam.left = -aspect; fgCam.right = aspect; fgCam.updateProjectionMatrix();
    bgCam.aspect = aspect; bgCam.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();
  (window as any).__story = { post, space, setP(v: number) { p = prev = v; target = v; scrollTo({ top: v * maxScroll(), behavior: 'instant' as ScrollBehavior }); }, get p() { return p; }, get phase() { return phase; }, jump, get locked() { return locked; }, head: () => headScreen() };
  requestAnimationFrame(frame);
  setTimeout(() => root.classList.add('story-booted'), Math.max(0, 1500 - performance.now()));
}
