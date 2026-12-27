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
  $('card').hidden = false; $('act').hidden = true; $('stage').classList.add('modal');
}
export const cardOpen = () => !$('card').hidden;
export function inventory(visible, items) {
  $('inv').hidden = !visible;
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
