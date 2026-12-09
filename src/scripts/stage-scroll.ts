/**
 * The character belongs to its page: while the next page scrolls in, the character (with its moon, rings, floor and glow) rides up
 * with the page it came from and fades out, and the next page's character arrives from below and fades in — instead of the fixed
 * stage staying put and then jumping. The starfield canvas behind stays fixed.
 *
 * owner = the page that data-scene says is current; its offset is 0 while it covers the screen,
 * its top edge while it is arriving, and (bottom − viewport) while it is leaving.
 */
import { SECTION_IDS } from '../lib/layout';

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function initStageScroll() {
  const wrap = document.querySelector<HTMLElement>('[data-stage-scroll]');
  if (!wrap) return;
  let raf = 0;
  const update = () => {
    raf = 0;
    const scene = document.documentElement.dataset.scene || 'hero';
    const el = document.getElementById(SECTION_IDS[scene] ?? 'hero');
    if (!el) return;
    const vh = innerHeight, r = el.getBoundingClientRect();
    const last = scene === 'contact';
    const remain = Math.max(0, document.documentElement.scrollHeight - vh - scrollY);   // the last page can't scroll further than the footer
    const m = 0.1 * vh;   // pages are laid out with ~10 % breathing room: inside it the character counts as settled
    let dy = 0;
    if (r.top > m) dy = last ? Math.min(r.top - m, remain) : r.top - m;
    else if (r.bottom < vh - m && !last) dy = r.bottom - (vh - m);
    // both pages are ≈0.4·vh away from "settled" when the scene switches at the middle, so each is fully faded exactly then
    const o = 1 - smooth(0.02 * vh, 0.42 * vh, Math.abs(dy));
    // About: the picture/video moves exactly with the text beside it (1:1); the other pages keep a slight parallax
    const follow = scene === 'character' ? 1 : 0.8;
    wrap.style.translate = dy ? `0 ${(dy * follow).toFixed(1)}px` : '';
    wrap.style.opacity = o < 0.999 ? o.toFixed(3) : '';
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(update); };
  addEventListener('scroll', kick, { passive: true });
  addEventListener('resize', kick);
  new MutationObserver(kick).observe(document.documentElement, { attributes: true, attributeFilter: ['data-scene'] });
  kick();
}
