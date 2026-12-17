import { isCosmicMotionReduced } from './cosmic-motion';
export {};
/**
 * Soft, springy mouse parallax for page elements: nothing sits perfectly still, and everything leans a little away from
 * the pointer at its own depth. Uses the CSS `translate` property only (the editor and the hover/reveal effects use
 * `transform`, so they never fight with this). Off for touch and reduced-motion; pauses while the black hole holds the cursor.
 */
const fine = matchMedia('(pointer: fine)').matches;
const reduced = isCosmicMotionReduced();

type Item = { el: HTMLElement; depth: number; x: number; y: number; vx: number; vy: number; ph: number };
const DEPTH: [string, number][] = [
  ['.hero-copy', 14], ['.hero-caption', 24], ['.scroll-cue', 20], ['.section-heading', 10], ['.full-body-section__copy', 12], ['.full-body-section__heading', 18],
  ['.contact-ending__copy', 12], ['.contact-ending__coordinate', 22], ['.wc__tabs', 8], ['.pricing-card .service-icon', 16], ['.pricing-card__title', 9], ['.pricing-card strong', 5],
];
let items: Item[] = [];
let raf = 0;
let px = 0, py = 0;           // pointer, -1..1
let seen = false;

function collect() {
  const found = new Map<HTMLElement, number>();
  for (const [sel, d] of DEPTH) document.querySelectorAll<HTMLElement>(sel).forEach((el) => found.set(el, d));
  document.querySelectorAll<HTMLElement>('[data-float]').forEach((el, i) => found.set(el, 8 + (i % 4) * 3));
  const keep = new Map(items.map((it) => [it.el, it]));
  items = [...found].map(([el, depth]) => keep.get(el) ?? { el, depth, x: 0, y: 0, vx: 0, vy: 0, ph: Math.random() * 6.28 });
}

function frame(now: number) {
  raf = 0;
  const t = now / 1000;
  let moving = false;
  const locked = document.documentElement.classList.contains('bh-lock');
  for (const it of items) {
    const r = it.el.getBoundingClientRect();
    if (r.bottom < -80 || r.top > innerHeight + 80) continue;                // only what is on screen
    const idle = reduced ? 0 : 1;
    const tx = locked ? 0 : -px * it.depth + Math.sin(t * 0.5 + it.ph) * 1.6 * idle;
    const ty = locked ? 0 : -py * it.depth * 0.7 + Math.cos(t * 0.42 + it.ph) * 1.4 * idle;
    it.vx += ((tx - it.x) * 24 - it.vx * 7) * 0.016; it.vy += ((ty - it.y) * 24 - it.vy * 7) * 0.016;
    it.x += it.vx * 0.016; it.y += it.vy * 0.016;
    it.el.style.translate = `${it.x.toFixed(2)}px ${it.y.toFixed(2)}px`;
    if (Math.abs(it.vx) + Math.abs(it.vy) > 0.02 || Math.abs(tx - it.x) > 0.05) moving = true;
  }
  if (moving || !reduced) raf = requestAnimationFrame(frame);
}

if (fine && !reduced) {
  const start = () => { if (!raf) raf = requestAnimationFrame(frame); };
  addEventListener('pointermove', (e) => { px = (e.clientX / innerWidth - 0.5) * 2; py = (e.clientY / innerHeight - 0.5) * 2; seen = true; start(); }, { passive: true });
  const boot = () => { collect(); start(); };
  addEventListener('portfolio:layout', () => setTimeout(collect, 50));
  let deb = 0;
  new MutationObserver(() => { clearTimeout(deb); deb = window.setTimeout(collect, 250); }).observe(document.body, { childList: true, subtree: true });
  if (document.readyState === 'complete') boot(); else addEventListener('load', boot);
  void seen;
}
