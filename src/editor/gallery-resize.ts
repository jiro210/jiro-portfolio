import { defaultGalleryFrames, resizeGalleryFrames, type TileFrame } from '../lib/gallery-geometry';
import { locale } from '../scripts/layout-apply';
import { paintGalleryFrame } from '../scripts/illustration-render';
import type { Ctx } from './ctx';

function sizeControls(ctx: Ctx, slot: HTMLElement) {
  const grid = slot.closest<HTMLElement>('[data-gallery]');
  if (!grid || slot.dataset.locked === 'true') return null;
  const device = grid.dataset.galleryDevice === 'mobile' ? 'mobile' : 'desktop';
  const page = grid.dataset.galleryPage ?? '0';
  const index = Number(slot.dataset.galleryFrame);
  const frames = ctx.layout.galleryFrames[device][page] ?? defaultGalleryFrames(ctx.layout.galleryLayout, device === 'mobile');
  const frame = frames[index];
  if (!frame) return null;
  const rect = grid.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const tiles = [...grid.querySelectorAll<HTMLElement>('[data-gallery-frame]')];
  const locked: boolean[] = [];
  for (const tile of tiles) locked[Number(tile.dataset.galleryFrame)] = tile.dataset.locked === 'true';
  const minSize = {
    w: Math.min(92 / rect.width, ...frames.map((r) => r.w)),
    h: Math.min(52 / rect.height, ...frames.map((r) => r.h)),
  };
  return {
    grid, width: frame.w * rect.width, height: frame.h * rect.height,
    preview(next: TileFrame[]) {
      for (const tile of tiles) paintGalleryFrame(tile, next[Number(tile.dataset.galleryFrame)]);
    },
    fit: (factor: number) => resizeGalleryFrames(frames, index, factor, locked, minSize),
    initial: frames,
    save(next: TileFrame[]) {
      ctx.commit((layout) => { layout.galleryFrames[device][page] = next; });
    },
  };
}

const noSpace = (ctx: Ctx) => ctx.status(locale() === 'vi'
  ? 'Không đủ chỗ. Ảnh chạm ô đã khóa, cạnh khung hoặc giới hạn kích thước tối thiểu.'
  : 'Not enough space. Check locked tiles, the frame edge and the minimum size.', true);

export function resizeGalleryWithKey(ctx: Ctx, slot: HTMLElement, key: string) {
  const controls = sizeControls(ctx, slot);
  if (!controls) return;
  const next = controls.fit(key === 'ArrowRight' || key === 'ArrowUp' ? 1.035 : .965);
  if (!next) { noSpace(ctx); return; }
  controls.save(next);
  controls.grid.querySelector<HTMLElement>(`[data-gallery-frame="${slot.dataset.galleryFrame}"] [data-gallery-resize]`)?.focus({ preventScroll: true });
}

export function startGalleryResize(ctx: Ctx, slot: HTMLElement, start: PointerEvent) {
  const controls = sizeControls(ctx, slot);
  if (!controls) return;
  const { width, height } = controls;
  let latest = controls.initial;
  let blocked = false;
  const move = (event: PointerEvent) => {
    if (event.pointerId !== start.pointerId) return;
    const distance = ((event.clientX - start.clientX) * width + (event.clientY - start.clientY) * height) / (width * width + height * height);
    const next = Math.abs(distance) < .007 ? controls.initial : controls.fit(1 + distance);
    blocked = next === null;
    if (next) { latest = next; controls.preview(next); }
    controls.grid.classList.toggle('is-resize-blocked', blocked);
  };
  const end = (event: PointerEvent) => {
    if (event.pointerId !== start.pointerId) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    controls.grid.classList.remove('is-resizing', 'is-resize-blocked');
    if (!slot.isConnected) return;
    if (event.type === 'pointercancel') { controls.preview(controls.initial); return; }
    if (latest !== controls.initial) controls.save(latest);
    if (blocked) noSpace(ctx);
  };
  start.preventDefault();
  controls.grid.classList.add('is-resizing');
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}
