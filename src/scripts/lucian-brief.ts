/* Rotating-example prompt box after Lucian UX/UI Prompt #233 (MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#233).
   In the empty brief field example requests type themselves out and erase; the chips below type a starter brief into the field. */
import { isCosmicMotionReduced } from './cosmic-motion';
const reduced = () => isCosmicMotionReduced();

function mount() {
  const box = document.querySelector<HTMLElement>('[data-brief-box]');
  if (!box || box.dataset.ready) return;
  box.dataset.ready = '1';
  const area = box.querySelector<HTMLTextAreaElement>('textarea')!;
  const hint = box.querySelector<HTMLElement>('.u233-ph')!;
  const chips = box.querySelector<HTMLElement>('.u233-chs')!;
  const examples: string[] = JSON.parse(box.dataset.examples ?? '[]');
  const starters: { label: string; text: string }[] = JSON.parse(box.dataset.chips ?? '[]');
  let at = 0, pos = 0, dir = 1, hintTimer = 0, typeTimer = 0;

  function tick() {
    clearTimeout(hintTimer);
    if (!box!.isConnected) return;
    if (area.value) { hint.textContent = ''; return; }
    const letters = Array.from(examples[at]);
    if (reduced()) { hint.textContent = examples[at]; at = (at + 1) % examples.length; hintTimer = window.setTimeout(tick, 2600); return; }
    pos += dir;
    hint.textContent = letters.slice(0, pos).join('');
    let wait = 55;
    if (dir > 0 && pos >= letters.length) { dir = -1; wait = 1500; }
    else if (dir < 0 && pos <= 0) { dir = 1; at = (at + 1) % examples.length; wait = 350; }
    else if (dir < 0) wait = 22;
    hintTimer = window.setTimeout(tick, wait);
  }
  function sync() {
    if (!area.value) { pos = 0; dir = 1; tick(); } else { clearTimeout(hintTimer); hint.textContent = ''; }
  }

  starters.forEach((starter) => {
    const chip = document.createElement('button');
    chip.type = 'button'; chip.className = 'u233-ch'; chip.textContent = starter.label;
    chip.addEventListener('click', () => {
      clearTimeout(typeTimer); clearTimeout(hintTimer); hint.textContent = '';
      area.removeAttribute('aria-invalid');
      const letters = Array.from(starter.text);
      if (reduced()) { area.value = starter.text; area.focus({ preventScroll: true }); return; }
      area.value = '';
      let k = 0;
      (function type() {
        area.value = letters.slice(0, ++k).join('');
        if (k < letters.length) typeTimer = window.setTimeout(type, 22); else area.focus({ preventScroll: true });
      })();
    });
    chips.append(chip);
  });

  area.addEventListener('input', sync);
  area.closest('form')?.addEventListener('reset', () => window.setTimeout(sync));
  tick();
}

mount();
addEventListener('portfolio:chapter', mount);

export {};
