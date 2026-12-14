/* Curtain-reveal footer after Lucian UX/UI Prompt #236 (MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#236).
   --r runs 0 → 1 as the footer scrolls into view: it grows a little, brightens, and the big wordmark floats up. */
let queued = false;

function update() {
  queued = false;
  const footer = document.querySelector<HTMLElement>('.site-footer');
  if (!footer) return;
  const box = footer.getBoundingClientRect();
  const r = Math.max(0, Math.min(1, (innerHeight - box.top) / Math.max(1, box.height)));
  footer.style.setProperty('--r', r.toFixed(3));
}

const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
addEventListener('scroll', schedule, { passive: true });
addEventListener('resize', schedule, { passive: true });
addEventListener('portfolio:chapter', schedule);
update();

export {};
