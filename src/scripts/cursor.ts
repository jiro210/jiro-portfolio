/**
 * Small custom cursor (arrow) that eases toward the real pointer, with a tail of tiny stars.
 * The stars are born along the path, inherit a little of the cursor's momentum, fall with gravity
 * and are gone after about half a second.
 * Only runs for fine pointers; the star tail is skipped when reduced motion is requested.
 */
import { createGravityCursor } from './gravity-cursor';
import { isCosmicMotionReduced, onCosmicMotionChange } from './cosmic-motion';

const fine = window.matchMedia('(pointer: fine)').matches;
const el = document.querySelector<HTMLElement>('[data-cursor]');

if (el && fine) {
  let x = window.innerWidth / 2;
  let y = window.innerHeight / 2;
  let tx = x;
  let ty = y;
  let raf = 0;
  const interactive = 'a, button, [role="button"], input, textarea, select, [data-character-turntable]';
  // The menu bar sits right under the black hole: the drawn cursor must never be pulled or flung there, or the click lands somewhere else.
  const protectedSurface = interactive + ', dialog, [aria-modal="true"], .ed-ui, [contenteditable], .site-header, .nav, .nav-pill, .nav-tools, .page-dots, .chat, [role="slider"], [role="tablist"]';
  const editMode = new URLSearchParams(location.search).get('edit') === '1';
  if (editMode) el.hidden = true;
  const gravity = createGravityCursor();
  let canPull = false;
  let cursorFrame = 0;

  /* ── star tail ── */
  type Star = { x: number; y: number; vx: number; vy: number; born: number; size: number; spin: number; rot: number; hue: number };
  const LIFE = 500; // ms
  const stars: Star[] = [];
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let dpr = 1;
  let trailRaf = 0;
  let px = x;
  let py = y;
  let vx = 0; // smoothed cursor velocity in px/ms
  let vy = 0;
  let lastMove = performance.now();
  let carry = 0;

  const startTrail = () => {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.className = 'cursor-trail';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.append(canvas);
    ctx = canvas.getContext('2d');
    const size = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1);
      canvas!.width = Math.round(window.innerWidth * dpr);
      canvas!.height = Math.round(window.innerHeight * dpr);
    };
    size();
    window.addEventListener('resize', size, { passive: true });
  };

  const star = (c: CanvasRenderingContext2D, r: number) => {
    // four-point sparkle with a soft body (outer tips, short inner corners)
    const inner = r * 0.36;
    c.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      const rad = i % 2 === 0 ? r : inner;
      const px2 = Math.cos(a) * rad;
      const py2 = Math.sin(a) * rad;
      if (i === 0) c.moveTo(px2, py2);
      else c.lineTo(px2, py2);
    }
    c.closePath();
    c.fill();
  };

  let lastFrame = 0;
  const drawTrail = (now: number) => {
    if (!ctx || !canvas) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
    const dt = Math.max(8, Math.min(34, now - (lastFrame || now - 16))); // real frame time, so 60Hz and 120Hz look alike
    lastFrame = now;
    const decay = Math.pow(0.975, dt / 16);
    for (let i = stars.length - 1; i >= 0; i -= 1) {
      const s = stars[i];
      const age = now - s.born;
      if (age >= LIFE) { stars.splice(i, 1); continue; }
      const k = age / LIFE;
      // inertia: keeps the cursor's momentum, slowly bleeds it off, then gravity pulls it down
      s.vx *= decay;
      s.vy = s.vy * decay + 0.0042 * (dt / 16);
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.rot += s.spin;
      const fade = (1 - k) * (1 - k);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.globalAlpha = fade;
      ctx.fillStyle = `hsl(${s.hue}, 70%, 92%)`;
      star(ctx, s.size * (1 - k * 0.55));
      ctx.restore();
    }
  };

  const trailTick = (now: number) => {
    if (!lastFrame || now - lastFrame >= 28) drawTrail(now);
    if (stars.length) trailRaf = requestAnimationFrame(trailTick);
    else { trailRaf = 0; lastFrame = 0; }
  };

  const spawn = (cx: number, cy: number, speed: number) => {
    if (isCosmicMotionReduced()) return;
    startTrail();
    const now = performance.now();
    const n = Math.min(3, 1 + Math.floor(speed * 1.2));
    for (let i = 0; i < n; i += 1) {
      stars.push({
        x: cx + (Math.random() - 0.5) * 6,
        y: cy + (Math.random() - 0.5) * 6,
        vx: vx * 0.16 + (Math.random() - 0.5) * 0.04,
        vy: vy * 0.16 + (Math.random() - 0.3) * 0.03,
        born: now - Math.random() * 30,
        size: 3 + Math.random() * 4,
        spin: (Math.random() - 0.5) * 0.12,
        rot: Math.random() * Math.PI,
        hue: 250 + Math.random() * 40,
      });
    }
    if (stars.length > 44) stars.splice(0, stars.length - 44);
    if (!trailRaf) trailRaf = requestAnimationFrame(trailTick);
  };

  const tick = (now: number) => {
    const dt = Math.min(34, now - (cursorFrame || now - 16));
    cursorFrame = now;
    const decay = Math.exp(-Math.max(0, now - lastMove - 34) / 80);
    const pull = gravity.step(now, { x: tx, y: ty }, { x: vx * decay, y: vy * decay }, { x, y },
      !isCosmicMotionReduced() && !editMode, canPull);
    const ease = isCosmicMotionReduced() ? 1 : 1 - (1 - pull.follow) ** (dt / 16);
    x += (pull.x - x) * ease;
    y += (pull.y - y) * ease;
    el.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${pull.rotate}deg) scale(${pull.scale})`;
    el.style.opacity = pull.alpha === 1 ? '' : String(pull.alpha);
    const flying = ['caught', 'ejected', 'bouncing', 'recovering'].includes(pull.state);
    document.documentElement.classList.toggle('has-cursor', !flying);
    if (el.dataset.gravity !== pull.state) el.dataset.gravity = pull.state;
    if (pull.keepTicking || Math.abs(pull.x - x) + Math.abs(pull.y - y) > .1) raf = requestAnimationFrame(tick);
    else { raf = 0; cursorFrame = 0; }
  };

  window.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' || editMode) return;
    const now = performance.now();
    const dt = Math.max(1, now - lastMove);
    lastMove = now;
    const dx = event.clientX - px;
    const dy = event.clientY - py;
    // smoothed velocity (px per ms) – this is the "inertia" the stars inherit
    vx += ((dx / dt) - vx) * 0.5;
    vy += ((dy / dt) - vy) * 0.5;
    const dist = Math.hypot(dx, dy);
    px = event.clientX;
    py = event.clientY;
    carry += dist;
    if (carry > 8) {
      carry = 0;
      spawn(event.clientX, event.clientY, Math.min(2.5, Math.hypot(vx, vy)));
    }
    tx = event.clientX;
    ty = event.clientY;
    const hitTarget = event.target instanceof Element ? event.target : null;
    canPull = !hitTarget?.closest(protectedSurface);
    el.classList.add('is-on');
    el.classList.toggle('is-hover', (event.target as Element | null)?.closest(interactive) !== null);
    if (!raf) raf = requestAnimationFrame(tick);
  }, { passive: true });
  window.addEventListener('pointerdown', (event) => {
    if (editMode || event.pointerType === 'touch') return;
    if (event.target instanceof Element && event.target.closest(protectedSurface)) gravity.cancel();
    el.classList.add('is-down');
  }, { passive: true });
  window.addEventListener('pointerup', () => el.classList.remove('is-down'), { passive: true });
  const stop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = cursorFrame = 0;
    canPull = false;
    gravity.cancel();
    document.documentElement.classList.remove('has-cursor');
    el.style.opacity = '';
    el.dataset.gravity = '';
    el.classList.remove('is-on', 'is-down');
  };
  document.documentElement.addEventListener('pointerleave', stop);
  window.addEventListener('blur', stop);
  onCosmicMotionChange(() => {
    if (!isCosmicMotionReduced()) return;
    gravity.cancel();
    stars.length = 0;
    if (ctx && canvas) ctx.clearRect(0, 0, canvas.width, canvas.height);
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
}
