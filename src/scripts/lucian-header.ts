/* Hide-on-scroll header after Lucian UX/UI Prompt #212 (MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#212).
   Scroll down: the header slides away. Scroll up a little: it comes back with a blurred pill and a thin reading-progress line. */
const root = document.documentElement;
let last = scrollY, acc = 0, queued = false;

function update() {
  queued = false;
  if (root.classList.contains('is-editing')) { root.classList.remove('hd-hide', 'hd-solid'); return; }
  const y = scrollY, d = y - last;
  last = y;
  acc = (d > 0) === (acc > 0) ? acc + d : d;
  root.classList.toggle('hd-solid', y > 20);
  const menuOpen = !!document.querySelector('.menu-toggle[aria-expanded="true"]');
  if (y < 60 || menuOpen) root.classList.remove('hd-hide');
  else if (acc > 8) root.classList.add('hd-hide');
  else if (acc < -6) root.classList.remove('hd-hide');
  const max = root.scrollHeight - innerHeight;
  root.style.setProperty('--hd-p', max > 0 ? Math.min(1, y / max).toFixed(3) : '0');
}

addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
addEventListener('portfolio:chapter', () => { last = scrollY; acc = 0; update(); });
document.addEventListener('focusin', (event) => { if ((event.target as Element | null)?.closest?.('.site-header')) root.classList.remove('hd-hide'); });
update();

export {};
