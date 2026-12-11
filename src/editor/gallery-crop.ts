import type { Ctx } from './ctx';

/**
 * Crop a gallery picture by its corner: hover a picture, press the ✂ corner to enter crop mode.
 * In crop mode drag the picture to move the visible part, scroll or drag the corner to zoom. Esc or the ✂ corner again finishes.
 */
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
let activeIndex: string | null = null;
const slotOf = (index: string | null) => index === null ? null : document.querySelector<HTMLElement>(`[data-gallery-edit-index="${index}"]`);
/** the picture being cropped; looked up again because the gallery re-renders after every saved change */
const activeSlot = () => slotOf(activeIndex);
const setActive = (slot: HTMLElement | null) => { slotOf(activeIndex)?.classList.remove('is-cropping'); activeIndex = slot?.dataset.galleryEditIndex ?? null; slot?.classList.add('is-cropping'); };

const imgOf = (slot: HTMLElement) => slot.querySelector<HTMLImageElement>('img');
const read = (slot: HTMLElement) => {
  const img = imgOf(slot);
  const pos = (img?.style.objectPosition || '50% 50%').split(' ').map((v) => parseFloat(v));
  return { x: Number.isFinite(pos[0]) ? pos[0] : 50, y: Number.isFinite(pos[1]) ? pos[1] : 50, zoom: Number(img?.dataset.zoom) || 1 };
};
export function paintCrop(img: HTMLImageElement, x: number, y: number, zoom: number) {
  img.style.objectPosition = `${x}% ${y}%`;
  img.style.transformOrigin = `${x}% ${y}%`;
  img.style.transform = zoom > 1.001 ? `scale(${zoom})` : '';
  img.dataset.zoom = String(zoom);
}
function save(ctx: Ctx, slot: HTMLElement) {
  const index = Number(slot.dataset.galleryEditIndex);
  const { x, y, zoom } = read(slot);
  ctx.commit((layout) => {
    const works = layout.works.items ??= ctx.seedWorks();
    if (!works[index]) return;
    const g = works[index].gallery ??= {};
    g.cropX = Math.round(x); g.cropY = Math.round(y); g.zoom = Math.round(zoom * 100) / 100;
  });
}
export function endCrop() { setActive(null); }
export const isCropping = (slot: HTMLElement) => slot.dataset.galleryEditIndex === activeIndex;

/** Pointer down on the ✂ corner: a tap toggles crop mode, a drag zooms. */
export function pressCropHandle(ctx: Ctx, slot: HTMLElement, start: PointerEvent) {
  const rect = slot.getBoundingClientRect();
  const from = read(slot);
  let moved = false;
  const move = (e: PointerEvent) => {
    const d = ((e.clientX - start.clientX) + (e.clientY - start.clientY)) / Math.max(120, rect.width);
    if (!moved && Math.abs(d) * rect.width < 5) return;
    moved = true;
    if (!isCropping(slot)) setActive(slot);
    const img = imgOf(slot); if (img) paintCrop(img, from.x, from.y, clamp(from.zoom + d * 2, 1, 4));
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    if (moved) save(ctx, slot);
    else if (isCropping(slot)) endCrop();
    else setActive(slot);
  };
  start.preventDefault();
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}

/** Pointer down on a picture that is in crop mode: drag to move the visible part. */
export function startCropPan(ctx: Ctx, slot: HTMLElement, start: PointerEvent) {
  const rect = slot.getBoundingClientRect(); const from = read(slot); const img = imgOf(slot);
  if (!img) return;
  const move = (e: PointerEvent) => {
    const dx = (e.clientX - start.clientX) / rect.width * 100 / from.zoom;
    const dy = (e.clientY - start.clientY) / rect.height * 100 / from.zoom;
    paintCrop(img, clamp(from.x - dx, 0, 100), clamp(from.y - dy, 0, 100), from.zoom);
  };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); save(ctx, slot); };
  start.preventDefault();
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}

export function installCropKeys(ctx: Ctx) {
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && activeIndex !== null) { e.stopPropagation(); endCrop(); } }, true);
  addEventListener('wheel', (e) => {
    const slot = activeSlot();
    if (!slot || !(e.target instanceof Element) || !slot.contains(e.target)) return;
    e.preventDefault();
    const { x, y, zoom } = read(slot); const img = imgOf(slot); if (!img) return;
    paintCrop(img, x, y, clamp(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), 1, 4));
    clearTimeout(wheelTimer); wheelTimer = window.setTimeout(() => { const now = activeSlot(); if (now) save(ctx, now); }, 250);
  }, { passive: false });
  // the gallery redraws itself after each save: keep the crop frame on the same picture
  const grid = document.querySelector('[data-gallery]');
  if (grid) new MutationObserver(() => { if (activeIndex !== null) slotOf(activeIndex)?.classList.add('is-cropping'); }).observe(grid, { childList: true });
}
let wheelTimer = 0;
