/** Hovering the "Lit" button fans out four shader balls: Lit, Ray Tracing, Cycles-style and Lumen-style. */
export type Shader = 'off' | 'pathtrace' | 'cycles' | 'lumen';
export const SHADERS: { id: Shader; name: string; note: [string, string] }[] = [
  { id: 'off', name: 'Lit', note: ['Real-time', 'Thời gian thực'] },
  { id: 'pathtrace', name: 'Ray Tracing', note: ['Path traced, 300 samples', 'Path tracing, 300 mẫu'] },
  { id: 'cycles', name: 'Cycles', note: ['Cycles-style: 1024 samples, 12 bounces', 'Kiểu Cycles: 1024 mẫu, 12 lần dội'] },
  { id: 'lumen', name: 'Lumen', note: ['Lumen-style approximation', 'Mô phỏng kiểu Lumen'] },
];

type Hooks = {
  t: (en: string, vi: string) => string;
  /** What this device can run (ray tracing is for PCs). */
  available: () => Shader[];
  current: () => Shader;
  pick: (id: Shader) => void;
};

export function createShadingMenu(trigger: HTMLElement, box: HTMLElement, { t, available, current, pick }: Hooks) {
  const menu = document.createElement('div');
  menu.className = 'vm-shaders'; menu.setAttribute('data-vm-shaders', ''); menu.setAttribute('role', 'group'); menu.setAttribute('aria-label', t('Render engine', 'Kiểu render'));
  menu.hidden = true; box.append(menu);
  trigger.setAttribute('aria-haspopup', 'true'); trigger.setAttribute('aria-expanded', 'false');
  let timer = 0;

  function open() {
    clearTimeout(timer);
    const list = SHADERS.filter((s) => available().includes(s.id));
    if (list.length < 2) return;
    menu.replaceChildren(...list.map((s) => {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.shader = s.id; b.title = t(s.note[0], s.note[1]);
      b.setAttribute('aria-pressed', String(s.id === current()));
      const orb = document.createElement('i'); orb.className = `vm-orb vm-orb--${s.id}`; orb.setAttribute('aria-hidden', 'true');
      const name = document.createElement('span'); name.textContent = s.name;
      b.append(orb, name);
      b.addEventListener('click', () => { pick(s.id); close(); });
      return b;
    }));
    menu.hidden = false; trigger.setAttribute('aria-expanded', 'true');
    const a = trigger.getBoundingClientRect(), o = box.getBoundingClientRect(), w = menu.offsetWidth;
    menu.style.left = `${Math.max(6, Math.min(a.left + a.width / 2 - w / 2 - o.left, o.width - w - 6))}px`;
    menu.style.top = `${a.bottom - o.top + 6}px`;
  }
  function close() { clearTimeout(timer); menu.hidden = true; trigger.setAttribute('aria-expanded', 'false'); }
  const later = () => { clearTimeout(timer); timer = window.setTimeout(close, 350); };

  for (const node of [trigger, menu]) {
    node.addEventListener('pointerenter', (e) => { if ((e as PointerEvent).pointerType === 'mouse') open(); });
    node.addEventListener('pointerleave', (e) => { if ((e as PointerEvent).pointerType === 'mouse') later(); });
  }
  // a mouse click keeps the menu that hovering opened; a finger or the keyboard toggles it
  trigger.addEventListener('click', (e) => ((e as PointerEvent).pointerType === 'mouse' || menu.hidden ? open() : close()));
  document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target as Node) && !trigger.contains(e.target as Node)) close(); });
  menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); trigger.focus(); } });
  return { close };
}
