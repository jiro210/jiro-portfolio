// @ts-nocheck
// Toàn bộ thao tác DOM của HUD.
import {tr} from './core/i18n.js';
export const $ = id => document.getElementById(id);
const button = (text, onclick) => { const b = document.createElement('button'); b.textContent = text; b.onclick = onclick; return b; };
let subTimer;

export function say(text, sec = 2.6) {
  $('sub').textContent = text; $('sub').style.opacity = 1;
  clearTimeout(subTimer); subTimer = setTimeout(() => $('sub').style.opacity = 0, sec * 1000);
}
export const hush = () => { clearTimeout(subTimer); $('sub').style.opacity = 0; };
export function ask(options) {
  $('dlg').replaceChildren(...options.map(([t, f], i) => button(`${i + 1}. ${t}`, () => { $('dlg').hidden = true; f(); })));
  $('dlg').hidden = false;
}
export function close() { $('card').hidden = true; $('lock').hidden = true; $('stage').classList.remove('modal'); }
export function show(title, text, buttons) {
  $('lock').hidden = true; $('cardT').textContent = title; $('cardP').textContent = text;
  $('cardB').replaceChildren(...buttons.map(([n, f]) => button(n, f)));
  $('card').hidden = false; $('acts').replaceChildren(); $('stage').classList.add('modal');
}
export const cardOpen = () => !$('card').hidden;
export function inventory(visible, items) {
  $('inv').hidden = !visible || !items.length;
  $('inv').replaceChildren(...items.map(it => {
    const b = button(it.t, it.f); b.disabled = it.off;
    if (it.selected !== undefined) b.setAttribute('aria-pressed', it.selected);
    return b;
  }));
}
/** Ba cột ▲ số ▼ của hộp khóa; sửa trực tiếp mảng `code`. */
export function lockDials(code, onTick) {
  const draw = () => $('lock').replaceChildren(...code.map((n, i) => {
    const col = document.createElement('div'), value = document.createElement('b'); value.textContent = n;
    const dial = (t, step) => { const b = button(t, () => { code[i] = (code[i] + step + 10) % 10; draw(); onTick(); }); b.setAttribute('aria-label', `${tr('Số', 'Digit')} ${i + 1} ${step > 0 ? tr('tăng', 'up') : tr('giảm', 'down')}`); return b; };
    col.append(dial('▲', 1), value, dial('▼', -1)); return col;
  }));
  draw(); $('lock').hidden = false;
}

/** Các nút E nổi trên màn hình. `points`: {id, x, y, label, f}; nút `main` là nút phím E sẽ bấm. Giữ nguyên phần tử để bấm không bị trượt. */
export function prompts(points, main, run) {
  const box = $('acts'), old = new Map([...box.children].map(b => [b.dataset.id, b]));
  for (const p of points) {
    let b = old.get(p.id);
    if (!b) {
      b = document.createElement('button'); b.dataset.id = p.id;
      b.append(document.createElement('kbd'), document.createElement('span')); box.append(b);
    }
    old.delete(p.id);
    const on = p.id === main?.id, key = on ? 'E' : '•';
    if (b.firstChild.textContent !== key) b.firstChild.textContent = key;
    if (b.lastChild.textContent !== p.label) b.lastChild.textContent = p.label;
    b.classList.toggle('on', on); b.style.left = p.x + 'px'; b.style.top = p.y + 'px'; b.onclick = () => run(p);
  }
  for (const b of old.values()) b.remove();
}
