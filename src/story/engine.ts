import * as THREE from 'three';
import { ASSETS, CHAPTER_JUMPS, LOCK_AT, PAT_TARGET, SCREENS, bump, clamp, range, sm } from './config';
import { Post } from './post';
import { createEye } from './eye';
import { createSpace } from './space';
import { bodyCanvas, headCanvas, loadImageTexture, tex, usingRealImages } from './figure';
import { createHud, loadSite, type SiteData } from './hud';

type Pose = 'stand' | 'arms' | 'bust';
type Phase = 'wait' | 'anchor' | 'kneel' | 'pat' | 'snap' | 'dive' | 'done';
const HF = 3;                // figure height in screen units (screen is 2 tall)

function quadMat(map: THREE.Texture) { return new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }); }

function makeFigure(pose: Pose, black: boolean, real?: THREE.Texture) {
  const root = new THREE.Group();
  const bodyTex = real ?? tex(bodyCanvas(pose, black));
  const body = new THREE.Mesh(new THREE.PlaneGeometry(HF * (real ? (real.image as HTMLImageElement).width / (real.image as HTMLImageElement).height : 640 / 1400), HF), quadMat(bodyTex));
  const pivot = new THREE.Group(); const head = new THREE.Mesh(new THREE.PlaneGeometry(.771, .771), quadMat(tex(headCanvas(black))));
  head.position.y = .17; pivot.add(head);
  if (real) pivot.visible = false;
  root.add(body, pivot);
  const mats = [body.material as THREE.MeshBasicMaterial, head.material as THREE.MeshBasicMaterial];
  let k = 1;
  const api = {
    root, pivot, head, body,
    opacity(o: number) { mats.forEach((m) => { m.opacity = o; }); root.visible = o > .003; },
    /** kneel factor 1 (standing) → .74 (kneeling); feet stay put, head follows the shoulders */
    setK(v: number) { k = v; body.scale.y = v; body.position.y = -HF / 2 + (HF / 2) * v; pivot.position.y = (-HF / 2 + HF * v) - .536 * v; },
    get k() { return k; },
  };
  api.setK(1);
  return api;
}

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
  const fg = new THREE.Scene(); const fgCam = new THREE.OrthographicCamera(-aspect, aspect, 1, -1, -10, 10);

  /* ── FG layers ── */
  const eye = createEye(); fg.add(eye.mesh);
  const site: SiteData = await Promise.race([loadSite(), new Promise<SiteData>((r) => setTimeout(() => r({ projects: [], story: { full: '', bust: '' } }), 3800))]);
  const fullUrl = site.story.full || ASSETS.fullBodyImage, bustUrl = site.story.bust || ASSETS.bustImage;
  const real = fullUrl ? await loadImageTexture(fullUrl).catch(() => undefined) : undefined;
  const figA = makeFigure('stand', false, real); const figB = makeFigure('arms', true); const figC = makeFigure('bust', false, bustUrl ? await loadImageTexture(bustUrl).catch(() => undefined) : undefined);
  [figA, figB, figC].forEach((f, i) => { f.root.renderOrder = 3 + i; f.pivot.renderOrder = 3 + i; f.body.renderOrder = 0; f.head.renderOrder = 1; fg.add(f.root); f.opacity(0); });

  // doors + light for act 5
  const lightMat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, uniforms: { uT: { value: 0 }, uAspect: { value: aspect }, uB: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `precision highp float; varying vec2 vUv; uniform float uT,uAspect,uB;
      void main(){ vec2 q=(vUv-.5)*vec2(uAspect,1.); float r=length(q); float a=atan(q.y,q.x);
        float rays=.55+.45*sin(a*22.+uT*.4)*sin(a*9.-uT*.25); float c=exp(-r*1.6)*1.6+exp(-r*5.)*2.4;
        vec3 col=vec3(.8,.92,1.)*(c*(.55+rays*.45)+.12)*uB; gl_FragColor=vec4(min(col,vec3(2.4)),1.); }`,
  });
  const light = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lightMat); light.frustumCulled = false; light.renderOrder = 2; light.visible = false; fg.add(light);
  const doorMat = () => new THREE.MeshBasicMaterial({ color: 0x050609, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const doorL = new THREE.Mesh(new THREE.PlaneGeometry(4, 2), doorMat()), doorR = new THREE.Mesh(new THREE.PlaneGeometry(4, 2), doorMat());
  [doorL, doorR].forEach((d) => { d.renderOrder = 3; d.visible = false; fg.add(d); });
  const edgeL = new THREE.Mesh(new THREE.PlaneGeometry(.012, 2), new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, depthTest: false, toneMapped: false })), edgeR = edgeL.clone();
  [edgeL, edgeR].forEach((d) => { d.renderOrder = 3; d.visible = false; fg.add(d); });

  // warm sparks for the head-pat
  const SN = 90, spos = new Float32Array(SN * 3), sv = new Float32Array(SN * 2), sl = new Float32Array(SN); let sHead = 0;
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(spos, 3));
  const sparks = new THREE.Points(sg, new THREE.PointsMaterial({ size: 4, sizeAttenuation: false, color: 0xffc98a, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false }));
  sparks.frustumCulled = false; sparks.renderOrder = 9; fg.add(sparks);
  for (let i = 0; i < SN; i++) spos[i * 3 + 2] = 99;

  /* ── HUD + data ── */
  if (real || bustUrl) document.querySelector<HTMLElement>('[data-ph]')?.remove();
  const hud = createHud(site.projects);
  const t0 = performance.now();

  /* ── input ── */
  const mouse = new THREE.Vector2(), mouseS = new THREE.Vector2(); let hasPointer = false;
  addEventListener('pointermove', (e) => { mouse.set((e.clientX / W) * 2 - 1, -((e.clientY / H) * 2 - 1)); hasPointer = true; onPat(e); }, { passive: true });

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
    unlock(); setPhase('done'); dive = 0; if (hudInteract) hudInteract.hidden = true;
    if (skip) { p = Math.max(p, LOCK_AT); }
  }
  anchor?.addEventListener('click', () => { if (phase !== 'anchor') return; setPhase('kneel'); say('', ''); if (anchor) anchor.hidden = true; });
  document.querySelector('[data-act2-skip]')?.addEventListener('click', () => { if (phase === 'pat' || phase === 'anchor' || phase === 'kneel') beginSnap(); });
  let lastX = 0, dir = 0, travelX = 0;
  function onPat(e: PointerEvent) {
    if (phase !== 'pat') return;
    const hp = headScreen(); const dx = e.clientX - hp.x, dy = e.clientY - hp.y;
    if (Math.hypot(dx / (hp.r * 1.1), dy / (hp.r * 1.25)) > 1) { dir = 0; return; }
    travelX += e.clientX - lastX; lastX = e.clientX;
    const s = Math.sign(travelX);
    if (Math.abs(travelX) > 46 && s !== dir) { dir = s; travelX = 0; pats++; emitSparks(); if (counter) counter.textContent = `${Math.min(pats, PAT_TARGET)}/${PAT_TARGET}`; if (pats >= PAT_TARGET) beginSnap(); }
    pivotNudge = clamp(dx / hp.r, -1, 1);
  }
  let pivotNudge = 0;
  function headScreen() { const v = new THREE.Vector3(); figA.head.getWorldPosition(v); return { x: (v.x / aspect * .5 + .5) * W, y: (1 - (v.y * .5 + .5)) * H, r: (.771 * figA.root.scale.x * .42 / 2) * H }; }
  function emitSparks() { for (let n = 0; n < 8; n++) { const i = sHead++ % SN; const v = new THREE.Vector3(); figA.head.getWorldPosition(v); spos[i * 3] = v.x + (Math.random() - .5) * .35; spos[i * 3 + 1] = v.y + .1 + Math.random() * .2; spos[i * 3 + 2] = 0; sv[i * 2] = (Math.random() - .5) * .15; sv[i * 2 + 1] = .25 + Math.random() * .35; sl[i] = 1; } }
  function beginSnap() { if (hudInteract) hudInteract.classList.add('is-snap'); setPhase('snap'); }

  /* ── frame ── */
  let last = performance.now();
  const bgv = new THREE.Vector3();
  const project = (x: number, y: number, z: number): [number, number] | null => { bgv.set(x, y, z).project(bgCam); if (bgv.z > 1) return null; return [(bgv.x * .5 + .5) * W, (1 - (bgv.y * .5 + .5)) * H]; };
  let blinkAt = 3, blink = 0;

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

    /* character A (acts 1–2) */
    const show = sm(p, .035, .11) * (1 - sm(p, .246, .262)) * (phase === 'dive' ? 1 - sm(dive, 0, .3) : 1);
    const fit = Math.min(1, aspect * 1.3);
    const s = THREE.MathUtils.lerp(1.0, .62, sm(p, .09, .25)) * fit;
    const headY = THREE.MathUtils.lerp(.5, .52, sm(p, .09, .25));
    figA.root.scale.setScalar(s);
    const kk = THREE.MathUtils.lerp(1, .74, kneel); figA.setK(kk);
    figA.root.position.set(Math.sin(p * 18) * .03 + mouseS.x * .03 * (1 - kneel), (headY - .38 * HF * s) + (kneel * .05) + Math.sin(t * 1.2) * .004, 0);
    const bow = kneel * .5, patSwing = Math.sin(t * 9) * .06 * Math.abs(pivotNudge);
    const snapUp = phase === 'snap' || phase === 'dive' ? sm(snapT, 0, .25) : 0;
    figA.pivot.rotation.z = THREE.MathUtils.lerp(.35 * bow * 2 + patSwing + pivotNudge * .1, 0, snapUp);
    figA.pivot.position.y += -bow * .12 * (1 - snapUp) * s; figA.pivot.scale.setScalar(1 + snapUp * .06);
    figA.opacity(show);
    // sparks
    const sp = sg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < SN; i++) { if (sl[i] > 0) { sl[i] -= dt * .8; spos[i * 3] += sv[i * 2] * dt; spos[i * 3 + 1] += sv[i * 2 + 1] * dt; if (sl[i] <= 0) spos[i * 3 + 2] = 99; } } sp.needsUpdate = true;

    /* act 5: doors, light, silhouette, final bust */
    const seam = sm(p, .858, .866), open = sm(p, .866, .92), forward = sm(p, .9, .955);
    const doors = p > .85 && p < .975;
    light.visible = doors; doorL.visible = doorR.visible = edgeL.visible = edgeR.visible = doors;
    const g = .004 + open * (aspect + .4) * .5 + (seam > 0 ? .0 : 0);
    doorL.position.x = -g - 2; doorR.position.x = g + 2; edgeL.position.x = -g; edgeR.position.x = g;
    lightMat.uniforms.uT.value = t; lightMat.uniforms.uAspect.value = aspect; lightMat.uniforms.uB.value = .45 + seam * .35 + forward * .7;
    const sil = doors ? sm(p, .87, .9) * (1 - sm(p, .955, .972)) : 0;
    figB.root.scale.setScalar(THREE.MathUtils.lerp(.5, 1.25, forward) * fit); figB.root.position.set(0, THREE.MathUtils.lerp(-.62, -.1, forward) - .02 * Math.sin(t), 0);
    figB.pivot.visible = true; figB.opacity(sil);
    const fin = sm(p, .972, .99);
    const narrow = W < 800; const bustS = narrow ? .6 : .98;
    figC.root.scale.setScalar(bustS); figC.root.position.set(narrow ? 0 : aspect * .48, (narrow ? .74 : .55) - .38 * HF * bustS, 0);
    figC.opacity(fin * (p > .97 ? 1 : 0));

    /* background space */
    const env = { dive: dive, travel: p * 700 + t * 24 + dive * 40, streak: Math.max(streak, dive * .9) };
    const sp2 = space.update(p, t, env);
    const bgOn = (p >= .25 && p < .86) || dive > 0 || p > .965;
    const wLook = sm(p, .26, .3) * (1 - sm(p, .44, .56)) + .25 * sm(p, .56, .86);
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
    const finalFlash = 1.7 * sm(p, .945, .972) * (1 - sm(p, .972, .99));
    post.u.uFlash.value = (sp2.flash + finalFlash + snapFx * .5 + dive * dive * .4) * (calm < 1 ? .5 : 1);
    post.u.uDark.value = sm(p, .835, .852) * (1 - sm(p, .856, .866));
    post.u.uCenter.value.set(.5, .5);
    post.u.uBloom.value = p > .85 && p < .975 ? .08 : .35; post.u.uExpose.value = 1; post.u.uVig.value = p < .25 ? .9 : .5;

    // draw
    renderer.setRenderTarget(post.rt); renderer.clear(true, true, true);
    if (bgOn) renderer.render(space.scene, bgCam);
    renderer.clearDepth(); renderer.render(fg, fgCam);
    post.draw(renderer);

    hud.update(p, { anchors: sp2.anchors, project, locked });
    if (anchor && !anchor.hidden) { const ax = (figA.root.position.x / aspect * .5 + .5) * W; anchor.style.left = `${ax + Math.min(W * .16, 160)}px`; anchor.style.top = `${H * .5}px`; }
  }

  function resize() {
    W = innerWidth; H = innerHeight; aspect = W / H;
    renderer.setPixelRatio(dpr()); renderer.setSize(W, H, false);
    post.resize(Math.round(W * dpr()), Math.round(H * dpr()));
    fgCam.left = -aspect; fgCam.right = aspect; fgCam.updateProjectionMatrix();
    bgCam.aspect = aspect; bgCam.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();
  (window as any).__story = { post, space, setP(v: number) { p = prev = v; target = v; scrollTo({ top: v * maxScroll(), behavior: 'instant' as ScrollBehavior }); }, get p() { return p; }, get phase() { return phase; }, jump, get locked() { return locked; } };
  requestAnimationFrame(frame);
}
