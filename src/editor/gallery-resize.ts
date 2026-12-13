import { GRID, type Span } from '../lib/gallery-pack';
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

function setup(slot: HTMLElement) {
  const grid = slot.closest<HTMLElement>('[data-gallery]');
  if (!grid || slot.dataset.locked === 'true') return null;
  const device = grid.dataset.galleryDevice === 'mobile' ? 'mobile' : 'desktop';
  const span = currentSpan(slot);
  if (!span) return null;
  return { index: Number(slot.dataset.galleryEditIndex), span, grid, device } as const;
}

/**
 * Resize a picture frame from its border (no button): a side changes only the width or only the height, so the ratio is free;
 * a corner scales the whole frame and keeps its ratio. Returns false when the frame cannot be resized (locked), so the caller can fall back.
 */
export function startGalleryResize(ctx: Ctx, slot: HTMLElement, edge: string, start: PointerEvent): boolean {
  const s = setup(slot);
  if (!s || !edge) return false;
  const rect = slot.getBoundingClientRect();
  const cellW = rect.width / s.span.w, cellH = rect.height / s.span.h;
  const { cols, rows } = GRID[s.device];
  let current: Span = s.span;
  const move = (event: PointerEvent) => {
    if (event.pointerId !== start.pointerId) return;
    const dx = (event.clientX - start.clientX) * (edge.includes('l') ? -1 : 1);
    const dy = (event.clientY - start.clientY) * (edge.includes('t') ? -1 : 1);
    let w = s.span.w, h = s.span.h;
    if (edge.length === 2) {
      // corner: one scale factor for both sides keeps the original ratio
      const f = 1 + ((dx / rect.width) + (dy / rect.height)) / 2;
      w = s.span.w * f; h = s.span.h * f;
    } else {
      if (edge === 'l' || edge === 'r') w = s.span.w + dx / cellW;
      else h = s.span.h + dy / cellH;
    }
    const next: Span = { w: Math.max(1, Math.min(cols, Math.round(w))), h: Math.max(1, Math.min(rows, Math.round(h))) };
    if (next.w === current.w && next.h === current.h) return;
    current = next;
    previewGallerySpan({ index: s.index, span: current }, true);
  };
  const end = (event: PointerEvent) => {
    if (event.pointerId !== start.pointerId) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    s.grid.classList.remove('is-resizing');
    previewGallerySpan(null);
    if (event.type === 'pointercancel' || (current.w === s.span.w && current.h === s.span.h)) return;
    saveSpan(ctx, s.index, current);
    ctx.status(locale() === 'vi' ? 'Ảnh sau sẽ được đẩy xuống; nếu hết chỗ sẽ sang trang kế.' : 'Following images move along; they spill onto the next page when this one is full.');
  };
  start.preventDefault();
  s.grid.classList.add('is-resizing');
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  return true;
}
