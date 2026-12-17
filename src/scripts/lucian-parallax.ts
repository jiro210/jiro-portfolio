/* Layered parallax after Lucian UX/UI Prompt #309 (MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#309).
   Home hero: as you scroll, the headline, the caption and the scroll cue move at different speeds and the headline sinks and fades,
   giving the first screen depth; the cursor also nudges the layers a few pixels. Disabled in the editor and for reduced motion. */
import { motionQuery } from './cosmic-motion';
const root = document.documentElement;
const reduced = motionQuery;
const hero = document.querySelector<HTMLElement>('#hero.hero');

if (hero && !root.classList.contains('is-editing') && !reduced.matches && root.dataset.quality !== 'hd') {
  const copy = hero.querySelector<HTMLElement>('.hero-copy');
  const caption = hero.querySelector<HTMLElement>('.hero-caption');
  const cue = hero.querySelector<HTMLElement>('.scroll-cue');
  let raf = 0, mx = 0, my = 0, cx = 0, cy = 0;

  const draw = () => {
    raf = 0;
    cx += (mx - cx) * 0.12; cy += (my - cy) * 0.12;
    const y = scrollY, p = Math.min(1, y / (innerHeight * 0.8));
    if (copy) { copy.style.transform = `translate3d(${(cx * -6).toFixed(1)}px, ${(y * 0.2 + cy * -4).toFixed(1)}px, 0)`; copy.style.opacity = String(Math.max(0, 1 - p * 1.15).toFixed(2)); }
    if (caption) { caption.style.transform = `translate3d(${(cx * 12).toFixed(1)}px, ${(y * 0.42 + cy * 8).toFixed(1)}px, 0)`; caption.style.opacity = String(Math.max(0, 1 - p * 1.4).toFixed(2)); }
    if (cue) { cue.style.transform = `translate3d(0, ${(y * 0.55).toFixed(1)}px, 0)`; cue.style.opacity = String(Math.max(0, 1 - p * 2.2).toFixed(2)); }
    if (Math.abs(mx - cx) > 0.004 || Math.abs(my - cy) > 0.004) raf = requestAnimationFrame(draw);
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(draw); };
  addEventListener('scroll', () => { if (scrollY < innerHeight * 1.2) kick(); }, { passive: true });
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    addEventListener('pointermove', (e) => { if (scrollY > innerHeight) return; mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; kick(); }, { passive: true });
  }
  draw();
}

export {};
