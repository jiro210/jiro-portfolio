/**
 * Khung chơi thử Story 3D nằm cạnh tab Story của trình chỉnh.
 * Game chạy trong iframe ở /world/?draft=1 và đọc bản nháp: sửa lời thoại, câu đố… là game đổi theo.
 * File model / animation / tranh mới thì bấm "Từ đầu" hoặc "Trong phòng" để tải lại.
 */
import { flushStoryDraft, loadStory } from './panel-story';
import { el } from './dom';

export function createStoryStage(vi: boolean) {
  const t = (en: string, v: string) => (vi ? v : en);
  let lang = vi ? 'vi' : 'en';
  let device: 'pc' | 'phone' = 'pc';
  let hash = '';
  let runs = 0;

  const note = el('p', { class: 'ed-stagenote', role: 'status', text: t('Loading the story…', 'Đang tải câu chuyện…') });
  const frame = el('iframe', { class: 'ed-preview__frame', 'data-story-preview': true, title: t('Story preview', 'Chơi thử Story'), allow: 'autoplay; fullscreen' });
  const holder = el('div', { class: 'ed-preview__holder' }, frame);
  const screen = el('div', { class: 'ed-preview__screen' }, holder, note);

  const url = () => `/world/?draft=1&nav=0&lang=${lang}&r=${runs}${hash}`;
  /** Luôn đổi `r` để iframe tải lại cả khi chỉ khác phần #. */
  function restart(to = hash) {
    hash = to; runs += 1;
    marks();
    void loadStory().then(() => { flushStoryDraft(); note.hidden = true; frame.src = url(); },
      (e) => { note.hidden = false; note.textContent = `${t('Could not load the story', 'Không tải được câu chuyện')}: ${(e as Error).message}`; });
  }

  const btn = (text: string, key: string, onclick: () => void) => el('button', { type: 'button', class: 'ed-mini', 'data-stage': key, text, onclick });
  const start = btn(t('From the start', 'Từ đầu'), 'start', () => restart(''));
  const room = btn(t('In the room', 'Trong phòng'), 'room', () => restart('#hoi2'));
  const vn = btn('VI', 'vi', () => { lang = 'vi'; restart(); });
  const en = btn('EN', 'en', () => { lang = 'en'; restart(); });
  const pc = btn('PC', 'pc', () => { device = 'pc'; fit(); });
  const phone = btn(t('Phone', 'Điện thoại'), 'phone', () => { device = 'phone'; fit(); });
  const open = btn(t('Open in a new tab ↗', 'Mở tab mới ↗'), 'open', () => { flushStoryDraft(); window.open(url(), '_blank', 'noopener'); });
  const gap = () => el('i', { class: 'ed-studio__sep' });
  const bar = el('div', { class: 'ed-preview__bar', role: 'toolbar', 'aria-label': t('Preview', 'Chơi thử') }, start, room, gap(), vn, en, gap(), pc, phone, gap(), open);
  const root = el('div', { class: 'ed-preview' }, bar, screen);

  const press = (node: HTMLElement, on: boolean) => node.setAttribute('aria-pressed', String(on));
  function marks() {
    press(start, hash === ''); press(room, hash !== '');
    press(vn, lang === 'vi'); press(en, lang === 'en');
    press(pc, device === 'pc'); press(phone, device === 'phone');
  }
  /** Điện thoại: giữ đúng cỡ 390 × 760 rồi thu nhỏ cho vừa khung. */
  function fit() {
    marks();
    holder.classList.toggle('is-phone', device === 'phone');
    if (device === 'phone') {
      const k = Math.min(1, (screen.clientWidth - 24) / 390, (screen.clientHeight - 24) / 760);
      holder.style.width = `${390 * k}px`; holder.style.height = `${760 * k}px`;
      frame.style.width = '390px'; frame.style.height = '760px'; frame.style.transform = `scale(${k})`;
    } else {
      holder.style.width = holder.style.height = frame.style.width = frame.style.height = frame.style.transform = '';
    }
  }
  const ro = new ResizeObserver(fit); ro.observe(screen);
  fit();
  restart('');

  return { el: root, destroy() { ro.disconnect(); frame.src = 'about:blank'; root.remove(); } };
}
