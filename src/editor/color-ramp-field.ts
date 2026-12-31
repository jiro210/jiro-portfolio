/** Color Ramp editor for the alpha of a cut-out texture: drag stops, click the bar to add one, Linear / Constant. */
import { el } from './dom';
import { DEFAULT_RAMP, rampCss, sampleRamp, type Ramp, type RampStop } from '../scripts/color-ramp';

type Options = {
  t: (en: string, vi: string) => string;
  value: Ramp | undefined;
  /** Which stop is selected survives the panel being rebuilt. */
  selected: { get(): number; set(i: number): void };
  preview: (ramp: Ramp) => void;
  commit: (ramp: Ramp | undefined) => void;
  dragging: (on: boolean) => void;
};

export function rampField({ t, value, selected, preview, commit, dragging }: Options): HTMLElement {
  const ramp: Ramp = JSON.parse(JSON.stringify(value ?? DEFAULT_RAMP));
  let active: RampStop = ramp.stops[Math.min(selected.get(), ramp.stops.length - 1)];
  const clamp = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
  const bar = el('div', { class: 'ed-ramp__bar', 'data-ramp-bar': true, title: t('Click to add a stop', 'Bấm để thêm mốc') });
  const pos = el('input', { type: 'number', class: 'ed-input', min: 0, max: 1, step: 0.01, 'data-ramp-pos': true });
  const val = el('input', { type: 'range', min: 0, max: 1, step: 0.01, 'data-ramp-value': true });
  const valText = el('b', {});
  const del = el('button', { type: 'button', class: 'ed-mini', text: t('Delete stop', 'Xoá mốc'), 'data-ramp-delete': true });
  const mode = el('select', { class: 'ed-input', 'data-ramp-mode': true, 'aria-label': t('Interpolation', 'Nội suy') },
    el('option', { value: 'linear', text: 'Linear', selected: ramp.mode === 'linear' }), el('option', { value: 'constant', text: 'Constant', selected: ramp.mode === 'constant' }));
  const handles = new Map<RampStop, HTMLElement>();

  function paint() {
    bar.style.backgroundImage = rampCss(ramp);
    for (const [stop, node] of handles) {
      node.style.left = `${stop.pos * 100}%`; node.classList.toggle('is-on', stop === active);
      node.style.setProperty('--grey', `${Math.round(stop.value * 100)}%`);
    }
    pos.value = String(active.pos); val.value = String(active.value); valText.textContent = active.value.toFixed(2);
    del.disabled = ramp.stops.length <= 2;
  }
  const select = (stop: RampStop) => { active = stop; selected.set(ramp.stops.indexOf(stop)); paint(); };
  /** Stops are stored left to right. */
  const save = () => { ramp.stops.sort((a, b) => a.pos - b.pos); selected.set(ramp.stops.indexOf(active)); commit(ramp); };
  const change = () => { paint(); preview(ramp); };
  const at = (x: number) => { const r = bar.getBoundingClientRect(); return clamp((x - r.left) / r.width); };

  function addHandle(stop: RampStop) {
    const node = el('button', { type: 'button', class: 'ed-ramp__stop', 'data-ramp-stop': true, 'aria-label': t('Stop', 'Mốc') });
    handles.set(stop, node); bar.append(node);
    node.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation(); select(stop); dragging(true);
      let moved = false;
      const move = (ev: PointerEvent) => { const next = at(ev.clientX); if (next !== stop.pos) { stop.pos = next; moved = true; change(); } };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (moved) save(); dragging(false); };
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
    node.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowLeft' ? -0.01 : e.key === 'ArrowRight' ? 0.01 : 0;
      if (!step) return;
      e.preventDefault(); stop.pos = clamp(stop.pos + step); select(stop); save();
    });
    node.addEventListener('click', () => select(stop));
  }
  ramp.stops.forEach(addHandle);
  bar.addEventListener('pointerdown', (e) => {
    const x = at(e.clientX), stop = { pos: x, value: clamp(sampleRamp(ramp, x)) };
    ramp.stops.push(stop); addHandle(stop); select(stop); save();
  });
  pos.addEventListener('change', () => { active.pos = clamp(Number(pos.value)); paint(); save(); });
  val.addEventListener('input', () => { active.value = clamp(Number(val.value)); change(); });
  val.addEventListener('change', save);
  mode.addEventListener('change', () => { ramp.mode = mode.value === 'constant' ? 'constant' : 'linear'; paint(); save(); });
  del.addEventListener('click', () => {
    if (ramp.stops.length <= 2) return;
    handles.get(active)?.remove(); handles.delete(active); ramp.stops.splice(ramp.stops.indexOf(active), 1);
    select(ramp.stops[0]); save();
  });
  paint();
  return el('div', { class: 'ed-ramp', 'data-ramp': true },
    el('div', { class: 'ed-ramp__head' }, el('b', { text: 'Color Ramp (alpha)' }), mode,
      el('button', { type: 'button', class: 'ed-mini', text: t('Reset', 'Đặt lại'), 'data-ramp-reset': true, onClick: () => commit(undefined) })),
    bar,
    el('div', { class: 'ed-ramp__row' }, el('label', {}, el('span', { text: t('Position', 'Vị trí') }), pos), el('label', {}, el('span', { text: t('Value', 'Giá trị') }), valText, val), del),
    el('small', { class: 'ed-ramp__note', text: t('White keeps the pixel, black cuts it away (cut at 0.4).', 'Trắng giữ điểm ảnh, đen cắt bỏ (ngưỡng cắt 0.4).') }));
}
