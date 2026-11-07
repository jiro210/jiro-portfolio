/**
 * Small custom cursor (arrow) that eases toward the real pointer.
 * Only runs for fine pointers and when reduced motion is not requested.
 */
const fine = window.matchMedia('(pointer: fine)').matches;
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = document.querySelector<HTMLElement>('[data-cursor]');

if (el && fine) {
  let x = window.innerWidth / 2;
  let y = window.innerHeight / 2;
  let tx = x;
  let ty = y;
  let raf = 0;
  const interactive = 'a, button, [role="button"], input, textarea, select, [data-character-turntable]';

  const tick = () => {
    const ease = reduced ? 1 : 0.28;
    x += (tx - x) * ease;
    y += (ty - y) * ease;
    el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.1 ? requestAnimationFrame(tick) : 0;
  };

  window.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    tx = event.clientX;
    ty = event.clientY;
    document.documentElement.classList.add('has-cursor');
    el.classList.add('is-on');
    el.classList.toggle('is-hover', (event.target as Element | null)?.closest(interactive) !== null);
    if (!raf) raf = requestAnimationFrame(tick);
  }, { passive: true });
  window.addEventListener('pointerdown', () => el.classList.add('is-down'), { passive: true });
  window.addEventListener('pointerup', () => el.classList.remove('is-down'), { passive: true });
  document.documentElement.addEventListener('pointerleave', () => el.classList.remove('is-on'));
}
