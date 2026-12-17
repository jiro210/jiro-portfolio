/* Cursor-lit glowing card borders after Lucian UX/UI Prompt #228 (MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#228).
   One soft light follows the cursor: it spreads along the borders of the cards under it and of the neighbours across the gaps,
   lightly brightens their insides, and fades slowly once the cursor leaves. Mouse/pen only; touch keeps the plain cards. */
import { motionQuery } from './cosmic-motion';
const CARDS = '.pricing-card, .skill-card, .vm-card, .gallery__item, .wc-card, [data-wc-card]';
const root = document.documentElement;

if (matchMedia('(hover: hover) and (pointer: fine)').matches && document.documentElement.dataset.quality !== 'hd') {
  const rm = motionQuery;
  let px = -999, py = -999, o = 0, oT = 0, raf = 0, last = 0;

  function edgeOf(card: HTMLElement): HTMLElement {
    let e = card.querySelector<HTMLElement>(':scope > .glow-edge');
    if (!e) {
      e = document.createElement('i'); e.className = 'glow-edge'; e.setAttribute('aria-hidden', 'true');
      if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
      card.append(e);
    }
    return e;
  }

  function apply() {
    document.querySelectorAll<HTMLElement>(CARDS).forEach((card) => {
      const r = card.getBoundingClientRect();
      if (r.width === 0 || r.bottom < -200 || r.top > innerHeight + 200) return;
      const e = edgeOf(card);
      e.style.setProperty('--gx', (px - r.left).toFixed(1) + 'px');
      e.style.setProperty('--gy', (py - r.top).toFixed(1) + 'px');
      e.style.setProperty('--go', o.toFixed(3));
    });
  }

  function frame(now: number) {
    raf = 0;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    o += (oT - o) * (rm.matches ? 1 : Math.min(1, dt * (oT ? 8 : 2.5)));
    apply();
    if (Math.abs(oT - o) > 0.005) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || root.classList.contains('is-editing')) return;
    px = e.clientX; py = e.clientY; oT = 1; kick();
  }, { passive: true });
  document.addEventListener('pointerleave', () => { oT = 0; kick(); });
  addEventListener('blur', () => { oT = 0; kick(); });
  addEventListener('scroll', () => { if (oT) kick(); }, { passive: true });
}

export {};
