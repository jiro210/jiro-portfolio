/* Hover-scrub video previews after Lucian UX/UI Prompt #366 (MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#366).
   Move the cursor across a work thumbnail whose video is a direct file (mp4/webm…) and the video steps with your position;
   a thin progress bar fills and the time floats above the cursor. Leaving returns to the cover picture.
   YouTube / Vimeo / Facebook links can't be scrubbed from outside, so those cards stay as they are. */
import { isCosmicMotionReduced } from './cosmic-motion';
const FILE = /\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i;
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;

if (matchMedia('(hover: hover) and (pointer: fine)').matches && !isCosmicMotionReduced()) {
  const ready = new WeakMap<HTMLElement, { v: HTMLVideoElement; bar: HTMLElement; tip: HTMLElement }>();

  function setup(card: HTMLElement) {
    const src = card.dataset.video ?? '';
    const media = card.querySelector<HTMLElement>('.wc__media');
    if (!media || !FILE.test(src)) return null;
    const v = document.createElement('video');
    v.className = 'scrub-v'; v.muted = true; v.playsInline = true; v.preload = 'metadata'; v.src = src; v.setAttribute('aria-hidden', 'true'); v.tabIndex = -1;
    const bar = document.createElement('span'); bar.className = 'scrub-bar'; bar.innerHTML = '<i></i>';
    const tip = document.createElement('span'); tip.className = 'scrub-tip';
    media.append(v, bar, tip);
    const rec = { v, bar, tip };
    ready.set(card, rec);
    return rec;
  }

  document.addEventListener('pointermove', (e) => {
    const card = (e.target as Element | null)?.closest?.<HTMLElement>('.wc__card[data-video]');
    if (!card) return;
    const rec = ready.get(card) ?? setup(card);
    if (!rec || !rec.v.duration) return;
    const r = card.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    card.classList.add('is-scrub');
    rec.v.currentTime = t * rec.v.duration;
    (rec.bar.firstElementChild as HTMLElement).style.width = `${(t * 100).toFixed(1)}%`;
    rec.tip.textContent = fmt(t * rec.v.duration);
    rec.tip.style.left = `${Math.max(20, Math.min(r.width - 20, e.clientX - r.left))}px`;
  }, { passive: true });

  document.addEventListener('pointerout', (e) => {
    const card = (e.target as Element | null)?.closest?.<HTMLElement>('.wc__card.is-scrub');
    if (card && !card.contains(e.relatedTarget as Node | null)) card.classList.remove('is-scrub');
  });
}

export {};
