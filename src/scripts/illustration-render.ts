import { isCosmicMotionReduced } from './cosmic-motion';
import { createPagination } from '../lib/pagination-bar';
import { createArc } from './gallery-arc';
import { setSizedImage, sizedImage } from '../lib/gallery-image';
import { normalizeCrop, paintEdgeCrop } from '../lib/gallery-crop-math';
import { GALLERY_COLLECTION_ID, type Layout, type WorkItem } from '../lib/layout';
import { normalizeUrl } from '../lib/url';
import type { TileFrame } from '../lib/gallery-geometry';
import { cellFrame, clampSpan, defaultSpan, normalizeSpan, packGallery, type Cell, type Device, type Span } from '../lib/gallery-pack';

// Keep the stored collection ID so existing published artwork stays in the Gallery.
const isIllustration = (work: WorkItem) => (work.collections ?? []).includes(GALLERY_COLLECTION_ID);
const vi = document.documentElement.lang === 'vi';
const light = () => document.documentElement.dataset.quality === 'hd';   // HD: no blur animations
let last = '';
let previousGrid: HTMLElement | null = null;
let page = 0;
let category = '';
let lastArgs: [WorkItem[] | null, Layout['galleryLayout']] | null = null;
/** Live preview while the owner drags a corner: that picture gets this size and the others flow around it. */
let preview: { index: number; span: Span } | null = null;
/** After a resize the view jumps to the page where the picture ended up. */
let follow: number | null = null;
/* Two views: the grid the owner lays out, or the curved wall. The choice is remembered per visitor. */
const VIEW_KEY = 'jiro-gallery-view';
let view: 'grid' | 'arc' = 'grid';
try { if (localStorage.getItem(VIEW_KEY) === 'arc') view = 'arc'; } catch { /* storage blocked */ }
let arc: ReturnType<typeof createArc> | null = null;
let arcAt = 0;
let toggle: HTMLButtonElement | null = null;
const ICONS = {
  arc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5h8v14H8z"/><path d="M5 7 2 6v12l3-1M19 7l3-1v12l-3-1"/></svg>',
  grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/></svg>',
};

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

/* Thumbnail-to-lightbox zoom after Lucian UX/UI Prompt #061 (MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#061):
   the picture grows out of its thumbnail and shrinks back into it, double-click zooms (drag to pan), swipe sideways to change picture, drag down to close. */
/* The viewer shows the stored original (only the thumbnails outside are limited), always fitted into the same large box. */
function lightbox(items: WorkItem[], initial: number, thumbAt: (index: number) => HTMLElement | null, onChange?: (index: number) => void) {
  let index = initial;
  const reduced = isCosmicMotionReduced();
  const dialog = document.createElement('dialog');
  dialog.className = 'gallery-viewer';
  dialog.setAttribute('aria-label', vi ? 'Xem ảnh' : 'Artwork viewer');
  const img = document.createElement('img');
  img.draggable = false;
  img.style.touchAction = 'none';
  const caption = document.createElement('p');
  caption.setAttribute('aria-live', 'polite');
  let zoom = 1, tx = 0, ty = 0, closing = false;
  const paint = () => { img.style.transform = zoom === 1 && !tx && !ty ? '' : `translate(${tx}px, ${ty}px) scale(${zoom})`; };
  const settle = (ms = 300) => { img.style.transition = `transform ${ms}ms cubic-bezier(.2, .8, .2, 1), opacity ${ms}ms`; };
  const stage = document.createElement('div');
  stage.className = 'gallery-viewer__stage';
  stage.append(img);
  /* the picture fills the box whatever its own size, so every artwork is shown equally large */
  const fit = () => {
    if (!img.naturalWidth) return;
    const k = Math.min(stage.clientWidth / img.naturalWidth, stage.clientHeight / img.naturalHeight);
    img.style.width = `${Math.round(img.naturalWidth * k)}px`;
    img.style.height = `${Math.round(img.naturalHeight * k)}px`;
  };
  img.addEventListener('load', fit);
  const show = () => {
    const item = items[index];
    // the thumbnail is already loaded: show it at once, swap in the original when it has arrived
    const small = thumbAt(index)?.querySelector('img');
    img.removeAttribute('style'); img.style.touchAction = 'none';
    img.src = small?.complete && small.naturalWidth ? small.currentSrc || small.src : sizedImage(item.image);
    const full = new Image();
    full.onload = () => { if (items[index] === item && dialog.isConnected) img.src = item.image; };
    full.src = item.image;
    img.alt = item.title;
    caption.textContent = [item.title, item.description].filter(Boolean).join(' · ');
    caption.title = caption.textContent;
    caption.hidden = !caption.textContent;
    zoom = 1; tx = ty = 0; img.style.transition = 'none'; paint(); fit();
    if (!reduced) caption.animate([{ opacity: 0, transform: 'translateY(6px)', filter: light() ? 'none' : 'blur(5px)' }, { opacity: 1, transform: 'none', filter: 'none' }], { duration: 420, delay: 80, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' });
  };
  const go = (step: number) => { index = (index + step + items.length) % items.length; onChange?.(index); show(); };
  /* keyframe that puts the picture exactly over its thumbnail: same scale on both axes, the overflow clipped away */
  const overThumb = () => {
    const r = thumbAt(index)?.getBoundingClientRect(), at = img.getBoundingClientRect();
    if (!r || !r.width || !at.width) return null;
    const k = Math.max(r.width / at.width, r.height / at.height);
    const dx = r.left + r.width / 2 - (at.left + at.width / 2), dy = r.top + r.height / 2 - (at.top + at.height / 2);
    return { transform: `translate(${dx}px, ${dy}px) scale(${k})`, clipPath: `inset(${Math.max(0, (at.height - r.height / k) / 2)}px ${Math.max(0, (at.width - r.width / k) / 2)}px)` };
  };
  function dismiss() {
    if (closing) return;
    closing = true;
    if (reduced) { dialog.close(); return; }
    dialog.classList.add('is-leaving');
    const now = { transform: getComputedStyle(img).transform, opacity: getComputedStyle(img).opacity, clipPath: 'inset(0px 0px)' };
    img.style.transition = 'none'; img.style.transform = ''; img.style.opacity = '';
    const to = overThumb() ?? { transform: 'scale(.86)', opacity: '0' };
    const done = () => dialog.close();
    img.animate([now, to], { duration: 340, easing: 'cubic-bezier(.3, .7, .2, 1)', fill: 'forwards' }).finished.then(done, done);
  }
  const close = button('×', vi ? 'Đóng' : 'Close', dismiss);
  close.className = 'gallery-viewer__close';
  const previous = button('‹', vi ? 'Ảnh trước' : 'Previous image', () => go(-1));
  const next = button('›', vi ? 'Ảnh tiếp' : 'Next image', () => go(1));
  previous.disabled = next.disabled = items.length < 2;
  const controls = document.createElement('div');
  controls.className = 'gallery-viewer__controls';
  controls.append(previous, caption, next);
  dialog.append(close, stage, controls);
  addEventListener('resize', fit);
  dialog.addEventListener('close', () => { removeEventListener('resize', fit); dialog.remove(); thumbAt(index)?.focus({ preventScroll: true }); });
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); dismiss(); });
  dialog.addEventListener('click', (event) => { if (event.target === dialog || event.target === stage) dismiss(); });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      go(event.key === 'ArrowLeft' ? -1 : 1);
    }
  });

  // gestures on the picture
  let drag = false, sx = 0, sy = 0, bx = 0, by = 0, axis: '' | 'x' | 'y' = '';
  img.addEventListener('pointerdown', (e) => {
    if (e.button || closing) return;
    drag = true; axis = ''; sx = e.clientX; sy = e.clientY; bx = tx; by = ty;
    img.style.transition = 'none';
    try { img.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  });
  img.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (zoom > 1) { tx = bx + dx; ty = by + dy; paint(); return; }
    if (!axis && Math.abs(dx) + Math.abs(dy) > 6) axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (axis === 'x') { tx = dx; ty = 0; } else if (axis === 'y') { tx = 0; ty = Math.max(0, dy); img.style.opacity = String(Math.max(.35, 1 - ty / 500)); }
    paint();
  });
  const release = () => {
    if (!drag) return;
    drag = false;
    if (zoom > 1) return;
    if (axis === 'y' && ty > 110) { dismiss(); return; }
    if (axis === 'x' && Math.abs(tx) > 70 && items.length > 1) {
      const dir = tx < 0 ? 1 : -1;
      settle(180); tx = -dir * innerWidth * .6; img.style.opacity = '0'; paint();
      setTimeout(() => { go(dir); img.style.transition = 'none'; tx = dir * 80; img.style.opacity = '0'; paint(); void img.offsetWidth; settle(260); tx = 0; img.style.opacity = '1'; paint(); }, 190);
      return;
    }
    settle(); tx = ty = 0; img.style.opacity = '1'; paint();
  };
  img.addEventListener('pointerup', release);
  img.addEventListener('pointercancel', release);
  img.addEventListener('dblclick', (e) => {
    const r = img.getBoundingClientRect();
    settle();
    if (zoom > 1) { zoom = 1; tx = ty = 0; }
    else { const cx = r.left + r.width / 2, cy = r.top + r.height / 2; zoom = 2.4; tx = (cx - e.clientX) * (zoom - 1); ty = (cy - e.clientY) * (zoom - 1); }
    paint();
  });

  document.body.append(dialog);
  show();
  dialog.showModal();
  close.focus();

  // open: the picture grows out of its thumbnail
  const grow = () => {
    fit();
    const from = reduced ? null : overThumb();
    if (from) img.animate([from, { transform: 'none', clipPath: 'inset(0px 0px)' }], { duration: 420, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  };
  if (img.complete && img.naturalWidth) grow(); else img.addEventListener('load', grow, { once: true });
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
        arcAt = 0; arc?.show(0);
        render();
        renderFilters();
        filters!.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
      });
      control.setAttribute('aria-pressed', String(name === category));
      return control;
    }));
  }

  const bar = createPagination(pagination, {
    pageLabel: (n) => `${vi ? 'Trang' : 'Page'} ${n}`, prevLabel: vi ? 'Trang trước' : 'Previous page', nextLabel: vi ? 'Trang sau' : 'Next page',
    onChange: (n) => { page = n - 1; render(true); },
  });
  /* the button in the corner */
  const stage = grid.parentElement!;
  if (!toggle?.isConnected) {
    toggle = button('', '', () => {
      view = view === 'arc' ? 'grid' : 'arc';
      try { localStorage.setItem(VIEW_KEY, view); } catch { /* storage blocked */ }
      applyView(true);
    });
    toggle.className = 'gallery-view';
    toggle.setAttribute('data-gallery-view', '');
    pagination.parentElement!.append(toggle);
  }
  let shownItems: typeof all = [];
  /** Where a picture currently sits on the page (arc card or grid tile), for the zoom in and out. */
  const thumbOf = (list: typeof all) => (i: number) => arc
    ? arc.el.querySelectorAll<HTMLElement>('.gallery-arc__card')[i] ?? null
    : grid!.querySelector<HTMLElement>(`[data-gallery-edit-index="${list[i]?.originalIndex}"] .gallery__item`);
  function applyView(animate = false) {
    const on = view === 'arc' && shownItems.length > 0;
    stage.classList.toggle('is-arc', on);
    pagination!.parentElement!.classList.toggle('is-arc', on);
    toggle!.hidden = !shownItems.length;
    toggle!.innerHTML = view === 'arc' ? ICONS.grid : ICONS.arc;
    const name = view === 'arc' ? (vi ? 'Xem dạng lưới' : 'Grid view') : (vi ? 'Xem dạng vòng cung' : 'Arc view');
    toggle!.setAttribute('aria-label', name); toggle!.title = name;
    if (arc) { arcAt = arc.index; arc.el.remove(); arc = null; }
    if (on) {
      const list = shownItems;
      arc = createArc(list, { vi, start: arcAt, reduced: isCosmicMotionReduced(), open: (i) => lightbox(list, i, thumbOf(list), (at) => arc?.show(at)) });
      stage.append(arc.el);
      arc.start();
    }
    if (animate && !on && !isCosmicMotionReduced()) grid!.querySelectorAll<HTMLElement>('.gallery__item').forEach((tile, i) => tile.animate(
      [{ opacity: 0, transform: 'translateY(18px) scale(.96)', filter: light() ? 'none' : 'blur(8px)' }, { opacity: 1, transform: 'none', filter: 'none' }],
      { duration: 620, delay: Math.min(i, 12) * 45, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' }));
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
      const tile = button('', item.title || (vi ? 'Xem ảnh' : 'View artwork'), () => lightbox(items, offsetOf(index), thumbOf(items)));
      tile.className = 'gallery__item';
      const img = document.createElement('img');
      img.alt = '';
      img.loading = index === 0 ? 'eager' : 'lazy';
      img.decoding = 'async';
      setSizedImage(img, item.image);
      const focal = (value: number | undefined) => Number.isFinite(value) ? Math.min(100, Math.max(0, value!)) : 50;
      const zoom = Number.isFinite(item.gallery?.zoom) ? Math.min(4, Math.max(1, item.gallery!.zoom!)) : 1;
      img.style.objectPosition = `${focal(item.gallery?.cropX)}% ${focal(item.gallery?.cropY)}%`;
      if (zoom > 1.001) { img.style.transformOrigin = `${focal(item.gallery?.cropX)}% ${focal(item.gallery?.cropY)}%`; img.style.transform = `scale(${zoom})`; img.dataset.zoom = String(zoom); }
      if (item.gallery?.edgeCrop) paintEdgeCrop(img, normalizeCrop(item.gallery.edgeCrop));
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
      paintGalleryFrame(slot, cellFrame(cell, device));
      return slot;
    }));
    bar.set(pageCount, page + 1);
    shownItems = items;
    applyView();
    if (focus) {
      grid!.querySelector('button')?.focus({ preventScroll: true });
    }
  }
  renderFilters();
  render();
}
