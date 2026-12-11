import { clampSpan, SPAN_STEPS, type Span } from '../lib/gallery-pack';
import { followGalleryItem, previewGallerySpan } from '../scripts/illustration-render';
import { locale } from '../scripts/layout-apply';
import type { Ctx } from './ctx';

/** Current size of a picture in grid cells (read from the rendered slot, so it matches what the visitor sees). */
function currentSpan(slot: HTMLElement): Span | null {
  const [, , , w, h] = (slot.dataset.galleryCell ?? '').split(',').map(Number);
  return Number.isFinite(w) && Number.isFinite(h) ? { w, h } : null;
}

function saveSpan(ctx: Ctx, index: number, span: Span) {
  ctx.commit((layout) => {
    const works = layout.works.items ??= ctx.seedWorks();
    if (works[index]) (works[index].gallery ??= {}).span = span;
  });
  followGalleryItem(index);
  ctx.rerender();
}

const levels = (device: 'desktop' | 'mobile') => SPAN_STEPS.map((s) => clampSpan(s, device))
  .filter((s, i, all) => all.findIndex((o) => o.w === s.w && o.h === s.h) === i);

function setup(slot: HTMLElement) {
  const grid = slot.closest<HTMLElement>('[data-gallery]');
  if (!grid || slot.dataset.locked === 'true') return null;
  const device = grid.dataset.galleryDevice === 'mobile' ? 'mobile' : 'desktop';
  const span = currentSpan(slot);
  if (!span) return null;
  const list = levels(device);
  const start = list.reduce((best, s, i) => Math.abs(s.w * s.h - span.w * span.h) < Math.abs(list[best].w * list[best].h - span.w * span.h) ? i : best, 0);
  return { index: Number(slot.dataset.galleryEditIndex), list, start, span, grid };
}

export function resizeGalleryWithKey(ctx: Ctx, slot: HTMLElement, key: string) {
  const s = setup(slot);
  if (!s) return;
  const next = s.list[Math.max(0, Math.min(s.list.length - 1, s.start + (key === 'ArrowRight' || key === 'ArrowUp' ? 1 : -1)))];
  if (next.w === s.span.w && next.h === s.span.h) return;
  saveSpan(ctx, s.index, next);
  queueMicrotask(() => document.querySelector<HTMLElement>(`[data-gallery-edit-index="${s.index}"] [data-gallery-resize]`)?.focus({ preventScroll: true }));
}

export function startGalleryResize(ctx: Ctx, slot: HTMLElement, start: PointerEvent) {
  const s = setup(slot);
  if (!s) return;
  const rect = slot.getBoundingClientRect();
  const diagonal = Math.hypot(rect.width, rect.height) || 1;
  let level = s.start;
  const move = (event: PointerEvent) => {
    if (event.pointerId !== start.pointerId) return;
    // dragging along the diagonal by roughly half of the current tile moves one size level
    const distance = ((event.clientX - start.clientX) * rect.width + (event.clientY - start.clientY) * rect.height) / diagonal;
    const next = Math.max(0, Math.min(s.list.length - 1, s.start + Math.round(distance / (diagonal * .45))));
    if (next === level) return;
    level = next;
    previewGallerySpan({ index: s.index, span: s.list[level] }, true);
  };
  const end = (event: PointerEvent) => {
    if (event.pointerId !== start.pointerId) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    s.grid.classList.remove('is-resizing');
    const cancelled = event.type === 'pointercancel';
    previewGallerySpan(null);
    if (cancelled || level === s.start) return;
    saveSpan(ctx, s.index, s.list[level]);
    ctx.status(locale() === 'vi' ? 'Ảnh sau sẽ được đẩy xuống; nếu hết chỗ sẽ sang trang kế.' : 'Following images move along; they spill onto the next page when this one is full.');
  };
  start.preventDefault();
  s.grid.classList.add('is-resizing');
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}
