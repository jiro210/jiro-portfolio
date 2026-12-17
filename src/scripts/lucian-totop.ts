/* Back to top with a progress ring after Lucian UX/UI Prompt #450 (MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#450).
   The ring fills as far as you have read; pressing it sends the arrow up and scrolls back to the top. */
import { isCosmicMotionReduced } from './cosmic-motion';
const button = document.querySelector<HTMLButtonElement>('[data-to-top]');
if (button) {
  const root = document.documentElement;
  const reduced = () => isCosmicMotionReduced();
  let queued = false;

  const update = () => {
    queued = false;
    const max = root.scrollHeight - innerHeight;
    button.style.setProperty('--p', (max > 0 ? Math.max(0, Math.min(1, scrollY / max)) : 0).toFixed(3));
    const hidden = scrollY < 240;
    button.classList.toggle('is-hide', hidden);
    button.tabIndex = hidden ? -1 : 0;
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener('portfolio:chapter', update);
  addEventListener('resize', update, { passive: true });

  button.addEventListener('click', () => {
    button.classList.remove('is-fly');
    void button.offsetWidth;
    button.classList.add('is-fly');
    scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
    window.setTimeout(() => button.classList.remove('is-fly'), 800);
  });
  update();
}

export {};
