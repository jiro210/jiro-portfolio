import { GALLERY_COLLECTION_ID, type Layout, type WorkItem } from '../lib/layout';
import { normalizeUrl } from '../lib/url';
import type { TileFrame } from '../lib/gallery-geometry';
import { cellFrame, clampSpan, defaultSpan, normalizeSpan, packGallery, type Cell, type Device, type Span } from '../lib/gallery-pack';

// Keep the stored collection ID so existing published artwork stays in the Gallery.
const isIllustration = (work: WorkItem) => (work.collections ?? []).includes(GALLERY_COLLECTION_ID);
const vi = document.documentElement.lang === 'vi';
let last = '';
let previousGrid: HTMLElement | null = null;
let page = 0;
let category = '';
let lastArgs: [WorkItem[] | null, Layout['galleryLayout']] | null = null;
/** Live preview while the owner drags a corner: that picture gets this size and the others flow around it. */
let preview: { index: number; span: Span } | null = null;
/** After a resize the view jumps to the page where the picture ended up. */
let follow: number | null = null;
export function previewGallerySpan(next: { index: number; span: Span } | null, followItem = false) {
  preview = next;
  if (followItem && next) follow = next.index;
  if (lastArgs) { last = ''; renderIllustrations(...lastArgs); }
}
export function followGalleryItem(index: number) { follow = index; }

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

export function renderIllustrations(works: WorkItem[] | null, layout: Layout['galleryLayout']) {
  lastArgs = [works, layout];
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
  const key = JSON.stringify([layout, all, mobile, preview, follow]);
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
    const device: Device = mobile ? 'mobile' : 'desktop';
    // every picture has a size in grid cells; locked ones keep their pinned spot, the rest flow in order
    const pack = packGallery(items.map((item) => {
      const mine = preview && preview.index === item.originalIndex ? preview.span : null;
      const base = mine ?? normalizeSpan(item.gallery?.span) ?? defaultSpan(layout, all.indexOf(item));
      return { span: clampSpan(base, device), pin: !category && item.gallery?.locked ? item.gallery?.pin?.[device] ?? null : null };
    }), device);
    if (follow !== null) {
      const at = items.findIndex((item) => item.originalIndex === follow);
      if (at >= 0) page = pack.cells[at].page;
      follow = null;
    }
    const pageCount = pack.pages;
    page = Math.max(0, Math.min(page, pageCount - 1));
    pagination!.hidden = pageCount <= 1;
    const visibleIndexes = items.flatMap((_, i) => pack.cells[i].page === page ? [i] : []);
    const visible = visibleIndexes.map((i) => items[i]);
    const cellOf = (i: number): Cell => pack.cells[visibleIndexes[i]];
    const offsetOf = (i: number) => visibleIndexes[i];
    grid!.dataset.galleryPage = String(page);
    grid!.dataset.galleryDevice = device;
    grid!.dataset.galleryFiltered = String(!!category);
    grid!.replaceChildren(...visible.map((item, index) => {
      const tile = button('', item.title || (vi ? 'Xem ảnh' : 'View artwork'), () => lightbox(items, offsetOf(index), tile));
      tile.className = 'gallery__item';
      const img = document.createElement('img');
      img.src = item.image;
      img.alt = '';
      img.loading = index === 0 ? 'eager' : 'lazy';
      img.decoding = 'async';
      const focal = (value: number | undefined) => Number.isFinite(value) ? Math.min(100, Math.max(0, value!)) : 50;
      const zoom = Number.isFinite(item.gallery?.zoom) ? Math.min(4, Math.max(1, item.gallery!.zoom!)) : 1;
      img.style.objectPosition = `${focal(item.gallery?.cropX)}% ${focal(item.gallery?.cropY)}%`;
      if (zoom > 1.001) { img.style.transformOrigin = `${focal(item.gallery?.cropX)}% ${focal(item.gallery?.cropY)}%`; img.style.transform = `scale(${zoom})`; img.dataset.zoom = String(zoom); }
      const title = document.createElement('span');
      title.className = 'gallery__cap';
      title.textContent = item.title;
      tile.append(img, title);
      const slot = document.createElement('div');
      slot.className = 'gallery__slot';
      slot.dataset.galleryEditIndex = String(item.originalIndex);
      slot.dataset.galleryFrame = String(index);
      const cell = cellOf(index);
      slot.dataset.galleryCell = `${cell.page},${cell.x},${cell.y},${cell.w},${cell.h}`;
      slot.dataset.locked = String(item.gallery?.locked === true);
      const lock = button(item.gallery?.locked ? '🔒' : '🔓',
        item.gallery?.locked ? (vi ? 'Mở khóa vị trí' : 'Unlock position') : (vi ? 'Khóa vị trí' : 'Lock position'), () => {});
      lock.className = 'gallery__lock';
      lock.dataset.galleryLock = '';
      lock.setAttribute('aria-pressed', slot.dataset.locked);
      slot.append(tile, lock);
      const cropHandle = button('✂', vi ? 'Cắt ảnh: bấm rồi kéo ảnh, cuộn chuột để phóng' : 'Crop: press, then drag the picture; scroll to zoom', () => {});
      cropHandle.className = 'gallery__crop';
      cropHandle.dataset.galleryCrop = '';
      slot.append(cropHandle);
      if (!item.gallery?.locked) {
        const resize = button('↘', vi ? 'Đổi kích thước khung ảnh' : 'Resize the image frame', () => {});
        resize.className = 'gallery__resize';
        resize.dataset.galleryResize = '';
        slot.append(resize);
      }
      paintGalleryFrame(slot, cellFrame(cell, device));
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
