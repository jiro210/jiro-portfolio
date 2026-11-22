import { GALLERY_COLLECTION_ID, type Layout, type WorkItem } from '../lib/layout';
import { normalizeUrl } from '../lib/url';
import { defaultGalleryFrames, galleryPageSize, type GalleryGeometry, type TileFrame } from '../lib/gallery-geometry';

// Keep the stored collection ID so existing published artwork stays in the Gallery.
const isIllustration = (work: WorkItem) => (work.collections ?? []).includes(GALLERY_COLLECTION_ID);
const pageSize = galleryPageSize;
const vi = document.documentElement.lang === 'vi';
let last = '';
let previousGrid: HTMLElement | null = null;
let page = 0;
let category = '';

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

export function paintGalleryFrame(slot: HTMLElement, frame: TileFrame) {
  slot.style.left = `${frame.x * 100}%`;
  slot.style.top = `${frame.y * 100}%`;
  slot.style.width = `${frame.w * 100}%`;
  slot.style.height = `${frame.h * 100}%`;
}

export function renderIllustrations(works: WorkItem[] | null, layout: Layout['galleryLayout'], geometry: GalleryGeometry) {
  const grid = document.querySelector<HTMLElement>('[data-gallery]');
  const pagination = document.querySelector<HTMLElement>('[data-gallery-pages]');
  const filters = document.querySelector<HTMLElement>('[data-gallery-filters]');
  const empty = document.querySelector<HTMLElement>('[data-gallery-empty]');
  if (!grid || !pagination || !filters || !empty) return;
  const all = (works ?? []).flatMap((work, originalIndex) => work && isIllustration(work) ? [{
    ...work, originalIndex, category: work.category?.trim() || '',
    title: (vi && work.gallery?.titleVi) || work.title,
    description: (vi && work.gallery?.descriptionVi) || work.description,
    image: normalizeUrl(work.image || ''),
  }] : [])
    .filter((work) => /^https?:\/\//i.test(work.image));
  const mobile = matchMedia('(max-width: 700px)').matches;
  const key = JSON.stringify([layout, all, geometry, mobile]);
  if (key === last && grid === previousGrid) return;
  if (grid !== previousGrid) { page = 0; category = ''; }
  previousGrid = grid;
  last = key;
  grid.dataset.galleryLayout = layout;
  const categories = [...new Set(all.map((item) => item.category).filter(Boolean))];
  if (!categories.includes(category)) category = '';
  grid.hidden = !all.length;
  empty.hidden = !!all.length;
  filters.hidden = !categories.length || categories.length === 1 && all.every((item) => item.category);

  function renderFilters() {
    filters!.replaceChildren(...['', ...categories].map((name) => {
      const label = name || (vi ? 'Tất cả' : 'All');
      const control = button(label, label, () => {
        category = name;
        page = 0;
        render();
        renderFilters();
        filters!.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
      });
      control.setAttribute('aria-pressed', String(name === category));
      return control;
    }));
  }

  function render(focus = false) {
    const items = category ? all.filter((item) => item.category === category) : all;
    const pageCount = Math.ceil(items.length / pageSize);
    page = Math.max(0, Math.min(page, pageCount - 1));
    pagination!.hidden = pageCount <= 1;
    const offset = page * pageSize;
    const visible = items.slice(offset, offset + pageSize);
    const device = mobile ? 'mobile' : 'desktop';
    const frames = (!category && geometry[device][String(page)]) || defaultGalleryFrames(layout, mobile);
    grid!.dataset.galleryPage = String(page);
    grid!.dataset.galleryDevice = device;
    grid!.replaceChildren(...visible.map((item, index) => {
      const tile = button('', item.title || (vi ? 'Xem ảnh' : 'View artwork'), () => lightbox(items, offset + index, tile));
      tile.className = 'gallery__item';
      const img = document.createElement('img');
      img.src = item.image;
      img.alt = '';
      img.loading = index === 0 ? 'eager' : 'lazy';
      img.decoding = 'async';
      const focal = (value: number | undefined) => Number.isFinite(value) ? Math.min(100, Math.max(0, value!)) : 50;
      img.style.objectPosition = `${focal(item.gallery?.cropX)}% ${focal(item.gallery?.cropY)}%`;
      const title = document.createElement('span');
      title.className = 'gallery__cap';
      title.textContent = item.title;
      tile.append(img, title);
      const slot = document.createElement('div');
      slot.className = 'gallery__slot';
      slot.dataset.galleryEditIndex = String(item.originalIndex);
      slot.dataset.galleryFrame = String(index);
      slot.dataset.locked = String(item.gallery?.locked === true);
      const lock = button(item.gallery?.locked ? '🔒' : '🔓',
        item.gallery?.locked ? (vi ? 'Mở khóa vị trí' : 'Unlock position') : (vi ? 'Khóa vị trí' : 'Lock position'), () => {});
      lock.className = 'gallery__lock';
      lock.dataset.galleryLock = '';
      lock.setAttribute('aria-pressed', slot.dataset.locked);
      slot.append(tile, lock);
      if (!item.gallery?.locked) {
        const resize = button('↘', vi ? 'Đổi kích thước khung ảnh' : 'Resize the image frame', () => {});
        resize.className = 'gallery__resize';
        resize.dataset.galleryResize = '';
        slot.append(resize);
      }
      paintGalleryFrame(slot, frames[index]);
      return slot;
    }));
    const jump = (next: number) => { page = next; render(true); };
    const previous = button('‹', vi ? 'Trang trước' : 'Previous page', () => jump(page - 1));
    const next = button('›', vi ? 'Trang sau' : 'Next page', () => jump(page + 1));
    previous.disabled = page === 0;
    next.disabled = page >= pageCount - 1;
    const first = Math.min(Math.max(0, page - 2), Math.max(0, pageCount - 5));
    const numbers = Array.from({ length: Math.min(pageCount, 5) }, (_, i) => {
      const index = first + i;
      const control = button(String(index + 1).padStart(2, '0'), `${vi ? 'Trang' : 'Page'} ${index + 1}`, () => jump(index));
      if (index === page) control.setAttribute('aria-current', 'page');
      return control;
    });
    pagination!.replaceChildren(previous, ...numbers, next);
    if (focus) {
      grid!.querySelector('button')?.focus({ preventScroll: true });
    }
  }
  renderFilters();
  render();
}
