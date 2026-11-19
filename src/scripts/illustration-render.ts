import type { WorkItem } from '../lib/layout';
import { normalizeUrl } from '../lib/url';

// Keep the stored collection ID so existing published artwork stays in the Gallery.
export const ILLUSTRATION = 'illustration';
const isIllustration = (work: WorkItem) => (work.collections ?? []).includes(ILLUSTRATION);
const pageSize = 7;
const vi = document.documentElement.lang === 'vi';
let last = '';
let page = 0;

function button(text: string, label: string, action: () => void) {
  const control = document.createElement('button');
  control.type = 'button';
  control.textContent = text;
  control.setAttribute('aria-label', label);
  control.addEventListener('click', action);
  return control;
}

function lightbox(items: WorkItem[], initial: number, trigger: HTMLElement) {
  let index = initial;
  const dialog = document.createElement('dialog');
  dialog.className = 'gallery-viewer';
  dialog.setAttribute('aria-label', vi ? 'Xem ảnh' : 'Artwork viewer');
  const img = document.createElement('img');
  const caption = document.createElement('p');
  caption.setAttribute('aria-live', 'polite');
  const show = () => {
    const item = items[index];
    img.src = item.image;
    img.alt = item.title;
    caption.textContent = [item.title, item.description].filter(Boolean).join(' · ');
  };
  const go = (step: number) => { index = (index + step + items.length) % items.length; show(); };
  const close = button('×', vi ? 'Đóng' : 'Close', () => dialog.close());
  const previous = button('‹', vi ? 'Ảnh trước' : 'Previous image', () => go(-1));
  const next = button('›', vi ? 'Ảnh tiếp' : 'Next image', () => go(1));
  previous.disabled = next.disabled = items.length < 2;
  const controls = document.createElement('div');
  controls.className = 'gallery-viewer__controls';
  controls.append(previous, caption, next, close);
  dialog.append(img, controls);
  dialog.addEventListener('close', () => { dialog.remove(); if (trigger.isConnected) trigger.focus(); });
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      go(event.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  document.body.append(dialog);
  show();
  dialog.showModal();
  close.focus();
}

export function renderIllustrations(works: WorkItem[] | null) {
  const grid = document.querySelector<HTMLElement>('[data-gallery]');
  const pagination = document.querySelector<HTMLElement>('[data-gallery-pages]');
  const empty = document.querySelector<HTMLElement>('[data-gallery-empty]');
  if (!grid || !pagination || !empty) return;
  const items = (works ?? []).filter((work) => work && isIllustration(work))
    .map((work) => ({ ...work, image: normalizeUrl(work.image || '') }))
    .filter((work) => /^https?:\/\//i.test(work.image));
  const key = JSON.stringify(items.map(({ title, image, description }) => [title, image, description]));
  if (key === last) return;
  if (key !== '[]') page = Math.min(page, Math.ceil(items.length / pageSize) - 1);
  else page = 0;
  last = key;
  grid.hidden = !items.length;
  empty.hidden = !!items.length;
  const pageCount = Math.ceil(items.length / pageSize);
  pagination.hidden = pageCount <= 1;

  function render(focus = false) {
    const offset = page * pageSize;
    const visible = items.slice(offset, offset + pageSize);
    grid!.dataset.featured = String(visible.length >= 3);
    grid!.dataset.single = String(visible.length === 1);
    grid!.replaceChildren(...visible.map((item, index) => {
      const tile = button('', item.title || (vi ? 'Xem ảnh' : 'View artwork'), () => lightbox(items, offset + index, tile));
      tile.className = 'gallery__item';
      const img = document.createElement('img');
      img.src = item.image;
      img.alt = '';
      img.loading = index < 3 ? 'eager' : 'lazy';
      img.decoding = 'async';
      const title = document.createElement('span');
      title.className = 'gallery__cap';
      title.textContent = item.title;
      tile.append(img, title);
      return tile;
    }));
    const jump = (next: number) => { page = next; render(true); };
    const previous = button('‹', vi ? 'Trang trước' : 'Previous page', () => jump(page - 1));
    const next = button('›', vi ? 'Trang sau' : 'Next page', () => jump(page + 1));
    previous.disabled = page === 0;
    next.disabled = page >= pageCount - 1;
    const count = document.createElement('span');
    count.setAttribute('aria-live', 'polite');
    count.textContent = `${page + 1} / ${pageCount}`;
    pagination!.replaceChildren(previous, count, next);
    if (focus) {
      grid!.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      grid!.querySelector('button')?.focus({ preventScroll: true });
    }
  }
  render();
}
