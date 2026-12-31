/** Hovering the "Lit" button opens the render menu: four shader balls (Lit, Ray Tracing, Cycles-style, Lumen-style),
 *  the number of samples for Cycles and, where the page has them, the other render settings. */
export type Shader = 'off' | 'pathtrace' | 'cycles' | 'lumen';
export const SHADERS: { id: Shader; name: string; note: [string, string] }[] = [
  { id: 'off', name: 'Lit', note: ['Real-time', 'Thời gian thực'] },
  { id: 'pathtrace', name: 'Ray Tracing', note: ['Path traced, 300 samples', 'Path tracing, 300 mẫu'] },
  { id: 'cycles', name: 'Cycles', note: ['Cycles-style: you choose the samples, 12 bounces', 'Kiểu Cycles: tự chọn số mẫu, 12 lần dội'] },
  { id: 'lumen', name: 'Lumen', note: ['Lumen-style approximation', 'Mô phỏng kiểu Lumen'] },
];

const SAMPLES_KEY = 'jiro:vm-samples';
let samples = 1024;
try { samples = clampSamples(Number(localStorage.getItem(SAMPLES_KEY)) || 1024); } catch { /* optional */ }
function clampSamples(n: number) { return Math.min(8192, Math.max(16, Math.round(n) || 1024)); }
/** How many samples the Cycles-style render accumulates (this viewer's own choice). */
export const cyclesSamples = () => samples;

type Hooks = {
  t: (en: string, vi: string) => string;
  /** What this device can run (ray tracing is for PCs). */
  available: () => Shader[];
  current: () => Shader;
  pick: (id: Shader) => void;
  /** The sample count changed while Cycles is on. */
  resample: () => void;
  /** Further render settings, shown folded under the balls. */
  settings?: HTMLElement;
};

export function createShadingMenu(trigger: HTMLElement, box: HTMLElement, { t, available, current, pick, resample, settings }: Hooks) {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
    const node = document.createElement(tag); node.className = className; node.textContent = text; return node;
  };
  const menu = make('div', 'vm-shaders');
  menu.setAttribute('data-vm-shaders', ''); menu.setAttribute('role', 'group'); menu.setAttribute('aria-label', t('Render engine', 'Kiểu render'));
  const balls = make('div', 'vm-shaders__balls');
  const row = make('label', 'vm-shaders__samples', '');
  const input = make('input');
  Object.assign(input, { type: 'number', min: '16', max: '8192', step: '16' }); input.setAttribute('data-vm-samples', '');
  row.append(make('span', '', t('Cycles samples', 'Số sample Cycles')), input);
  menu.append(balls, row);
  let more: HTMLDetailsElement | null = null;
  if (settings) {
    more = make('details', 'vm-shaders__more');
    more.append(make('summary', '', t('Render settings', 'Tuỳ chỉnh render')), settings);
    menu.append(more);
  }
  menu.hidden = true; box.append(menu);
  trigger.setAttribute('aria-haspopup', 'true'); trigger.setAttribute('aria-expanded', 'false');
  let timer = 0;

  function paint() {
    balls.replaceChildren(...SHADERS.filter((s) => available().includes(s.id)).map((s) => {
      const b = make('button');
      b.type = 'button'; b.dataset.shader = s.id; b.title = t(s.note[0], s.note[1]);
      b.setAttribute('aria-pressed', String(s.id === current()));
      const orb = make('i', `vm-orb vm-orb--${s.id}`); orb.setAttribute('aria-hidden', 'true');
      b.append(orb, make('span', '', s.name));
      // Cycles keeps the menu open so the sample count can be typed
      b.addEventListener('click', () => { pick(s.id); if (s.id === 'cycles') paint(); else close(); });
      return b;
    }));
    row.hidden = current() !== 'cycles';
    input.value = String(samples);
  }
  function open() {
    clearTimeout(timer);
    if (available().length < 2) return;
    if (!menu.hidden) return;
    menu.hidden = false; trigger.setAttribute('aria-expanded', 'true');
    paint();
    const a = trigger.getBoundingClientRect(), o = box.getBoundingClientRect(), w = menu.offsetWidth;
    const top = a.bottom - o.top + 6;
    menu.style.left = `${Math.max(6, Math.min(a.left + a.width / 2 - w / 2 - o.left, o.width - w - 6))}px`;
    menu.style.top = `${top}px`;
    menu.style.maxHeight = `${Math.max(120, o.height - top - 8)}px`;
  }
  function close() { clearTimeout(timer); menu.hidden = true; if (more) more.open = false; trigger.setAttribute('aria-expanded', 'false'); }
  /** While settings are unfolded or a field is in use, moving the mouse away must not close the menu. */
  const pinned = () => !!more?.open || (menu.contains(document.activeElement) && !!document.activeElement?.matches('input, select, summary'));
  const later = () => { clearTimeout(timer); timer = window.setTimeout(() => { if (!pinned()) close(); }, 350); };

  input.addEventListener('change', () => { samples = clampSamples(Number(input.value)); input.value = String(samples); try { localStorage.setItem(SAMPLES_KEY, String(samples)); } catch { /* optional */ } resample(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } e.stopPropagation(); });   // digits must not reach the viewer's shortcuts
  for (const node of [trigger, menu]) {
    node.addEventListener('pointerenter', (e) => { if ((e as PointerEvent).pointerType !== 'mouse') return; clearTimeout(timer); if (node === trigger) open(); });
    node.addEventListener('pointerleave', (e) => { if ((e as PointerEvent).pointerType === 'mouse') later(); });
  }
  // a mouse click keeps the menu that hovering opened; a finger or the keyboard toggles it
  trigger.addEventListener('click', (e) => ((e as PointerEvent).pointerType === 'mouse' || menu.hidden ? open() : close()));
  document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target as Node) && !trigger.contains(e.target as Node)) close(); });
  menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); trigger.focus(); } });
  return { close };
}
