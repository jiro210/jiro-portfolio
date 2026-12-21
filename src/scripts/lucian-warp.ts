/* Hold-to-warp starfield after Lucian UX/UI Prompt #330 (MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#330).
   Hold the "Hold to warp" button (or Space/Enter on it): stars fly out of the centre, speed builds, they stretch into blue streaks.
   Let go and they ease back and fade. The cursor steers while warping. Draws only while active, so it costs nothing at rest. */
import { motionQuery } from './cosmic-motion';
import { setWarpLevel } from './warp-state';

const btn = document.querySelector<HTMLButtonElement>('[data-warp]');
const rm = motionQuery;

if (btn && !document.documentElement.classList.contains('is-editing')) {
  const cv = document.createElement('canvas');
  cv.className = 'warp-cv';
  cv.setAttribute('aria-hidden', 'true');
  const anchor = document.querySelector('[data-cosmos]');
  if (anchor) anchor.after(cv); else document.body.prepend(cv);
  const cx = cv.getContext('2d')!;
  const edge = document.createElement('div');   // darkens the rim of the screen while warping
  edge.className = 'warp-vignette';
  edge.setAttribute('aria-hidden', 'true');
  cv.after(edge);

  const N = document.documentElement.dataset.quality === 'hd' ? 90 : innerWidth < 700 ? 160 : 260;
  const CRUISE = 0.22, WARP = 3.2;
  type Star = { x: number; y: number; z: number; pz: number; c: number };
  const spawn = (s: Partial<Star>, far: boolean) => Object.assign(s, { x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 2, z: far ? 1 : 0.05 + Math.random() * 0.95, pz: 1, c: Math.random() }) as Star;
  const stars: Star[] = Array.from({ length: N }, () => spawn({}, false));
  let W = 0, H = 0, v = CRUISE, target = CRUISE, warp = false, raf = 0, last = 0, fade = 0, level = 0;
  let aim = { x: 0, y: 0 }, steer = { x: 0, y: 0 };

  function size() {
    const d = Math.min(1.5, devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * d); cv.height = Math.round(H * d);
    cx.setTransform(d, 0, 0, d, 0, 0);
  }
  let sized = true;
  size();
  cv.width = cv.height = 1; sized = false;   // the full-screen bitmap only exists while warping
  addEventListener('resize', () => { if (sized) size(); else { W = innerWidth; H = innerHeight; } });

  function draw(dt: number) {
    cx.clearRect(0, 0, W, H);
    const ox = W / 2 + steer.x * W * 0.12, oy = H / 2 + steer.y * H * 0.1, f = Math.max(W, H) * 0.42;
    const blue = Math.min(1, Math.max(0, (v - CRUISE) / 1.6));
    cx.lineCap = 'round';
    for (const s of stars) {
      s.pz = s.z; s.z -= v * dt;
      if (s.z <= 0.02) { spawn(s, true); continue; }
      const x = ox + s.x / s.z * f, y = oy + s.y / s.z * f;
      const px = ox + s.x / (s.pz + v * 0.03) * f, py = oy + s.y / (s.pz + v * 0.03) * f;
      if (x < -30 || x > W + 30 || y < -30 || y > H + 30) { spawn(s, true); continue; }
      const a = Math.min(1, (1 - s.z) * 1.4), w = Math.max(0.6, (1 - s.z) * 2.6);
      cx.strokeStyle = `rgba(${Math.round(255 - blue * 120 * s.c)},${Math.round(255 - blue * 40)},255,${a.toFixed(2)})`;
      cx.lineWidth = w;
      cx.beginPath(); cx.moveTo(px, py); cx.lineTo(x + 0.01, y); cx.stroke();
    }
    if (blue > 0.05) {
      const g = cx.createRadialGradient(ox, oy, 0, ox, oy, Math.max(W, H) * 0.34);
      g.addColorStop(0, `rgba(120,190,255,${(0.28 * blue).toFixed(2)})`); g.addColorStop(1, 'rgba(120,190,255,0)');
      cx.fillStyle = g; cx.fillRect(0, 0, W, H);
    }
  }

  // The sky, planets and black hole follow this level; the rim shade follows it too.
  const apply = (k: number) => { setWarpLevel(k); edge.style.opacity = k.toFixed(3); };

  function frame(now: number) {
    raf = 0;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    v += (target - v) * (1 - Math.pow(warp ? 0.25 : 0.12, dt));
    steer.x += (aim.x - steer.x) * (1 - Math.pow(0.05, dt));
    steer.y += (aim.y - steer.y) * (1 - Math.pow(0.05, dt));
    fade += ((warp ? 1 : 0) - fade) * (1 - Math.pow(warp ? 0.02 : 0.03, dt));
    level += ((warp ? 1 : 0) - level) * (1 - Math.pow(warp ? 0.12 : 0.08, dt));
    cv.style.opacity = fade.toFixed(3);
    apply(level);
    draw(dt);
    if (warp || fade > 0.01 || level > 0.01 || v > CRUISE + 0.02) raf = requestAnimationFrame(frame);
    else { cx.clearRect(0, 0, W, H); cv.style.opacity = '0'; level = 0; apply(0); cv.width = cv.height = 1; sized = false; }   // idle: give the full-screen bitmap back
  }
  const kick = () => { if (!raf) { if (!sized) { size(); sized = true; } last = performance.now(); raf = requestAnimationFrame(frame); } };

  function set(on: boolean) {
    if (on === warp) return;
    warp = on; target = on ? WARP : CRUISE;
    btn!.classList.toggle('is-warp', on);
    btn!.setAttribute('aria-pressed', String(on));
    document.documentElement.classList.toggle('is-warping', on);
    if (rm.matches) { if (!sized) { size(); sized = true; } cv.style.opacity = on ? '0.55' : '0'; edge.style.opacity = on ? '1' : '0'; v = on ? 1 : CRUISE; if (on) { cx.clearRect(0, 0, W, H); draw(0.016); } return; }
    kick();
  }

  btn.addEventListener('pointerdown', (e) => { set(true); try { btn.setPointerCapture(e.pointerId); } catch { /* ignore */ } });
  btn.addEventListener('pointerup', () => set(false));
  btn.addEventListener('pointercancel', () => set(false));
  btn.addEventListener('lostpointercapture', () => set(false));
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  btn.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); set(true); } });
  btn.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') set(false); });
  btn.addEventListener('blur', () => set(false));
  addEventListener('pointermove', (e) => { if (warp) aim = { x: (e.clientX / W - 0.5) * 2, y: (e.clientY / H - 0.5) * 2 }; }, { passive: true });
  addEventListener('portfolio:chapter-leaving', () => set(false));
  // A page change can jump with the same effect: the space bends and streaks for the length of the flight, then lets go.
  let jumpTimer = 0;
  addEventListener('portfolio:warp-jump', (e) => {
    if (rm.matches) return;
    clearTimeout(jumpTimer);
    set(true);
    jumpTimer = window.setTimeout(() => set(false), Math.min(4000, Math.max(600, (e as CustomEvent).detail?.ms ?? 2400)));
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) set(false); });
}

export {};
