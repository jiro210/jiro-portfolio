/** Illustration gallery: shows the works the owner ticked into the "illustration" collection. Click for a full-size view. */
import type { WorkItem } from '../lib/layout';

export const ILLUSTRATION = 'illustration';
export const isIllustration = (w: WorkItem) => (w.collections ?? []).includes(ILLUSTRATION);
let last = '';

function lightbox(items: WorkItem[], start: number) {
  let i = start;
  const box = document.createElement('div'); box.className = 'lightbox'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
  const img = document.createElement('img'); img.alt = '';
  const cap = document.createElement('p');
  const close = document.createElement('button'); close.type = 'button'; close.className = 'lightbox__x'; close.textContent = '×'; close.setAttribute('aria-label', 'Close');
  const prev = document.createElement('button'); prev.type = 'button'; prev.className = 'lightbox__nav lightbox__nav--prev'; prev.textContent = '‹'; prev.setAttribute('aria-label', 'Previous');
  const next = document.createElement('button'); next.type = 'button'; next.className = 'lightbox__nav lightbox__nav--next'; next.textContent = '›'; next.setAttribute('aria-label', 'Next');
  const show = () => { const w = items[i]; img.src = w.image; img.alt = w.title; cap.textContent = [w.title, w.description].filter(Boolean).join(' — '); };
  const go = (d: number) => { i = (i + d + items.length) % items.length; show(); };
  const off = () => { box.classList.remove('is-open'); removeEventListener('keydown', key); setTimeout(() => box.remove(), 280); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') off(); else if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); };
  box.addEventListener('click', (e) => { if (e.target === box || e.target === close) off(); });
  prev.addEventListener('click', () => go(-1)); next.addEventListener('click', () => go(1));
  box.append(img, cap, close, ...(items.length > 1 ? [prev, next] : []));
  document.body.append(box); show(); addEventListener('keydown', key);
  requestAnimationFrame(() => box.classList.add('is-open')); close.focus();
}

export function renderIllustrations(works: WorkItem[] | null) {
  const root = document.querySelector<HTMLElement>('[data-gallery]');
  if (!root) return;
  const items = (works ?? []).filter((w) => w && w.image && isIllustration(w)).slice(0, 60);
  const key = JSON.stringify(items.map((w) => [w.title, w.image, w.description]));
  if (key === last) return;
  last = key;
  const empty = document.querySelector<HTMLElement>('[data-gallery-empty]');
  if (empty) empty.hidden = items.length > 0;
  root.hidden = !items.length;
  root.replaceChildren(...items.map((w, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'gallery__item'; b.dataset.float = '';
    b.style.setProperty('--i', String(i % 9));
    const img = document.createElement('img'); img.src = w.image; img.alt = w.title || ''; img.loading = 'lazy'; img.decoding = 'async'; img.draggable = false;
    const c = document.createElement('span'); c.className = 'gallery__cap'; c.textContent = w.title || '';
    b.append(img, c); b.addEventListener('click', () => lightbox(items, i));
    return b;
  }));
}
