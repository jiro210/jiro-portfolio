import { isCosmicMotionReduced, onCosmicMotionChange } from './cosmic-motion';
export {};
/**
 * Soft, springy mouse parallax for page elements: nothing sits perfectly still, and everything leans a little away from
 * the pointer at its own depth. Uses the CSS `translate` property only (the editor and the hover/reveal effects use
 * `transform`, so they never fight with this). Off for touch and reduced-motion; pauses while the black hole holds the cursor.
 */
const fine = matchMedia('(pointer: fine)').matches;
const hd = document.documentElement.dataset.quality === 'hd';   // HD: the page only leans with the pointer; no idle breathing (it kept the browser busy every frame)

type Item = { el: HTMLElement; depth: number; x: number; y: number; vx: number; vy: number; ph: number; on: boolean };
const DEPTH: [string, number][] = [
  ['.hero-copy', 14], ['.hero-caption', 24], ['.scroll-cue', 20], ['.section-heading', 10], ['.full-body-section__copy', 12], ['.full-body-section__heading', 18],
  ['.contact-ending__copy', 12], ['.contact-ending__coordinate', 22], ['.wc__tabs', 8], ['.pricing-card .service-icon', 16], ['.pricing-card__title', 9], ['.pricing-card strong', 5],
];
let items: Item[] = [];
let raf = 0;
let timer = 0;
let px = 0, py = 0;           // pointer, -1..1
let seen = false;
let lastPointer = 0;          // when the pointer last moved: the spring needs every frame only while it is moving
let lastFrame = 0;
const seeing = new IntersectionObserver((entries) => { for (const e of entries) { const it = byEl.get(e.target as HTMLElement); if (it) it.on = e.isIntersecting; } }, { rootMargin: '80px' });
const byEl = new Map<HTMLElement, Item>();

function collect() {
  const found = new Map<HTMLElement, number>();
  for (const [sel, d] of DEPTH) document.querySelectorAll<HTMLElement>(sel).forEach((el) => found.set(el, d));
  document.querySelectorAll<HTMLElement>('[data-float]').forEach((el, i) => found.set(el, 8 + (i % 4) * 3));
  const keep = new Map(items.map((it) => [it.el, it]));
  items = [...found].map(([el, depth]) => keep.get(el) ?? { el, depth, x: 0, y: 0, vx: 0, vy: 0, ph: Math.random() * 6.28, on: true });
  for (const it of items) if (!byEl.has(it.el)) { byEl.set(it.el, it); seeing.observe(it.el); }
  for (const [el] of byEl) if (!found.has(el)) { byEl.delete(el); seeing.unobserve(el); }
}

function frame(now: number) {
  raf = 0;
  if (document.hidden) return;
  const reduced = isCosmicMotionReduced();
  const breathing = !reduced && !hd && document.hasFocus();
  // Idle breathing moves things by a fraction of a pixel per second, so 20 frames a second look identical to 144 and cost a seventh as much.
  const calm = !(now - lastPointer < 1500);
  const dtScale = lastFrame ? Math.min(3, (now - lastFrame) / 16) : 1;
  lastFrame = now;
  const t = now / 1000;
  let moving = false;
  const locked = document.documentElement.classList.contains('bh-lock');
  for (const it of items) {
    if (!it.on) continue;                                                      // only what is on screen (tracked by the observer, no layout reads here)
    const idle = breathing ? 1 : 0;
    const tx = locked || reduced ? 0 : -px * it.depth + Math.sin(t * 0.5 + it.ph) * 1.6 * idle;
    const ty = locked || reduced ? 0 : -py * it.depth * 0.7 + Math.cos(t * 0.42 + it.ph) * 1.4 * idle;
    const k = 0.016 * dtScale;
    it.vx += ((tx - it.x) * 24 - it.vx * 7) * k; it.vy += ((ty - it.y) * 24 - it.vy * 7) * k;
    it.x += it.vx * k; it.y += it.vy * k;
    const v = `${it.x.toFixed(2)}px ${it.y.toFixed(2)}px`;
    if (it.el.style.translate !== v) it.el.style.translate = v;
    if (Math.abs(it.vx) + Math.abs(it.vy) > 0.02 || Math.abs(tx - it.x) > 0.05) moving = true;
  }
  if (breathing && calm && !moving) timer = window.setTimeout(() => { timer = 0; raf = requestAnimationFrame(frame); }, 44);   // breathing only: wake 20 times a second, not every vsync
  else if (moving || breathing) raf = requestAnimationFrame(frame);
}

if (fine) {
  const start = () => { if (timer) { clearTimeout(timer); timer = 0; } if (!raf && !document.hidden) raf = requestAnimationFrame(frame); };
  addEventListener('pointermove', (e) => {
    if (isCosmicMotionReduced()) return;
    px = (e.clientX / innerWidth - 0.5) * 2; py = (e.clientY / innerHeight - 0.5) * 2; seen = true; lastPointer = performance.now(); start();
  }, { passive: true });
  const boot = () => { collect(); start(); };
  addEventListener('portfolio:layout', () => setTimeout(collect, 50));
  let deb = 0;
  new MutationObserver(() => { clearTimeout(deb); deb = window.setTimeout(collect, 250); }).observe(document.body, { childList: true, subtree: true });
  if (document.readyState === 'complete') boot(); else addEventListener('load', boot);
  // The loop sleeps when the tab is hidden or the window loses focus, and wakes again here.
  document.addEventListener('visibilitychange', start); addEventListener('focus', start);
  onCosmicMotionChange(start);
  void seen;
}
