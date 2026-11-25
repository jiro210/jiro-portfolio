import { el } from './dom';

export type Setter<T> = (value: T) => void;
const row = (label: string, ...kids: (Node | string)[]) => el('label', { class: 'ed-row' }, el('span', { class: 'ed-row__label', text: label }), ...kids);

export const numField = (label: string, value: number, set: Setter<number>, o: { min?: number; max?: number; step?: number; unit?: string } = {}) => {
  const input = el('input', { type: 'number', class: 'ed-input', value: String(Math.round(value * 100) / 100), step: o.step ?? 1, min: o.min, max: o.max });
  input.addEventListener('input', () => { const n = parseFloat(input.value); if (!Number.isNaN(n)) set(n); });
  return row(label, el('span', { class: 'ed-num' }, input, o.unit ? el('i', { text: o.unit }) : null));
};
export const rangeField = (label: string, value: number, set: Setter<number>, o: { min: number; max: number; step: number }, fmt: (n: number) => string = (n) => String(Math.round(n * 100) / 100)) => {
  const out = el('output', { class: 'ed-range__out', text: fmt(value) });
  const input = el('input', { type: 'range', class: 'ed-range', min: o.min, max: o.max, step: o.step, value: String(value) });
  input.addEventListener('input', () => { const n = parseFloat(input.value); out.textContent = fmt(n); set(n); });
  return row(label, el('span', { class: 'ed-rangebox' }, input, out));
};
export const selectField = <T extends string>(label: string, value: T, options: { value: T; label: string }[], set: Setter<T>) => {
  const sel = el('select', { class: 'ed-input' }, ...options.map((op) => el('option', { value: op.value, text: op.label, selected: op.value === value })));
  sel.addEventListener('change', () => set(sel.value as T));
  return row(label, sel);
};
export const colorField = (label: string, value: string, set: Setter<string>, onClear?: () => void) => {
  const input = el('input', { type: 'color', class: 'ed-color', value: /^#[0-9a-f]{6}$/i.test(value) ? value : '#ffffff' });
  input.addEventListener('input', () => set(input.value));
  return row(label, el('span', { class: 'ed-num' }, input, onClear ? el('button', { type: 'button', class: 'ed-mini', text: 'Reset', onClick: (e: Event) => { e.preventDefault(); onClear(); } }) : null));
};
export const checkField = (label: string, value: boolean, set: Setter<boolean>) => {
  const input = el('input', { type: 'checkbox', checked: value });
  input.addEventListener('change', () => set(input.checked));
  return el('label', { class: 'ed-check' }, input, el('span', { text: label }));
};
export const textArea = (value: string, set: Setter<string>, o: { rows?: number; mono?: boolean; placeholder?: string } = {}) => {
  const t = el('textarea', { class: `ed-input ed-textarea${o.mono ? ' is-mono' : ''}`, rows: o.rows ?? 3, spellcheck: o.mono ? 'false' : 'true', placeholder: o.placeholder });
  t.value = value;
  t.addEventListener('input', () => set(t.value));
  if (o.mono) t.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const s = t.selectionStart; t.setRangeText('  ', s, t.selectionEnd, 'end'); t.dispatchEvent(new Event('input'));
  });
  return t;
};
/** Collapsible group. Open/closed state is remembered by title, so re-rendering the panel keeps it. */
const openState = new Map<string, boolean>();
export const group = (title: string, o: { open?: boolean } = {}, ...kids: (Node | null | false)[]) => {
  const d = el('details', { class: 'ed-sec ed-group' }, el('summary', { class: 'ed-group__head', text: title }), el('div', { class: 'ed-group__body' }, ...kids));
  d.open = openState.get(title) ?? !!o.open;
  d.addEventListener('toggle', () => openState.set(title, d.open));
  return d;
};
export const section = (title: string, ...kids: (Node | null | false)[]) => el('section', { class: 'ed-sec' }, el('h4', { text: title }), ...kids);
export const hint = (text: string) => el('p', { class: 'ed-hint', text });
export const button = (text: string, onClick: (e: Event) => void, cls = '') => el('button', { type: 'button', class: `ed-btn ${cls}`.trim(), text, onClick });

/** Drag-and-drop zone with an Import button (images, video, glb…). */
export function dropZone(o: { accept: string; multiple?: boolean; deep?: boolean; title: string; sub: string; onFiles: (files: File[]) => void }) {
  const input = el('input', { type: 'file', accept: o.accept, multiple: !!o.multiple, hidden: true });
  const zone = el('div', { class: 'ed-drop', tabindex: '0', role: 'button', 'aria-label': o.title },
    el('b', { text: o.title }), el('small', { text: o.sub }), el('span', { class: 'ed-btn', text: 'Import file…' }), input);
  const take = (list: FileList | null) => { const files = [...(list ?? [])]; if (files.length) o.onFiles(files); };
  zone.addEventListener('click', () => input.click());
  zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  input.addEventListener('click', (e) => e.stopPropagation());
  input.addEventListener('change', () => { take(input.files); input.value = ''; });
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('is-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault(); zone.classList.remove('is-over');
    // folders are only readable from the drop event itself, so start walking them right away
    take(e.dataTransfer?.files ?? null);
  });
  return zone;
}

export const textField = (label: string, value: string, set: Setter<string>, o: { placeholder?: string; max?: number } = {}) => {
  const input = el('input', { type: 'text', class: 'ed-input', value, placeholder: o.placeholder, maxlength: o.max ?? 200 });
  input.addEventListener('input', () => set(input.value));
  return row(label, input);
};
