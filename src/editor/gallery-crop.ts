import type { Ctx } from './ctx';
import { normalizeCrop, paintEdgeCrop, hasCrop, type EdgeCrop } from '../lib/gallery-crop-math';

/**
 * Crop a gallery picture by its edges: rest the pointer on the border of a picture (the cursor turns into a resize arrow, the edge lights up)
 * and drag inward to cut that side. Corners cut two sides at once. Dragging outward gives the picture back. Double-click the picture to reset.
 */
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ZONE = 11, ZONE_TOUCH = 18;
export type Edge = '' | 'l' | 'r' | 't' | 'b' | 'tl' | 'tr' | 'bl' | 'br';

const imgOf = (slot: HTMLElement) => slot.querySelector<HTMLImageElement>('img');
const readCrop = (slot: HTMLElement): EdgeCrop => { try { return normalizeCrop(JSON.parse(imgOf(slot)?.dataset.crop || '{}')); } catch { return normalizeCrop(undefined); } };

/** Which edge of the picture the pointer is on (empty when it is inside). The bottom-right corner belongs to the resize handle. */
export function edgeAt(slot: HTMLElement, x: number, y: number, touch = false): Edge {
  const r = slot.getBoundingClientRect(); const z = Math.min(touch ? ZONE_TOUCH : ZONE, r.width / 4, r.height / 4);
  const l = x - r.left < z, rr = r.right - x < z, t = y - r.top < z, b = r.bottom - y < z;
  const v = t ? 't' : b ? 'b' : '', h = l ? 'l' : rr ? 'r' : '';
  return (v + h) as Edge;
}
export function markEdge(slot: HTMLElement | null, edge: Edge) {
  document.querySelectorAll<HTMLElement>('[data-crop-edge]').forEach((s) => { if (s !== slot) delete s.dataset.cropEdge; });
  if (!slot) return;
  if (edge) slot.dataset.cropEdge = edge; else delete slot.dataset.cropEdge;
}

function save(ctx: Ctx, slot: HTMLElement, crop: EdgeCrop) {
  const index = Number(slot.dataset.galleryEditIndex);
  ctx.commit((layout) => {
    const works = layout.works.items ??= ctx.seedWorks();
    if (!works[index]) return;
    const g = works[index].gallery ??= {};
    if (hasCrop(crop)) g.edgeCrop = { t: Math.round(crop.t * 10) / 10, r: Math.round(crop.r * 10) / 10, b: Math.round(crop.b * 10) / 10, l: Math.round(crop.l * 10) / 10 };
    else delete g.edgeCrop;
  });
}

/** Pointer down on an edge: drag to cut that side. */
export function startEdgeCrop(ctx: Ctx, slot: HTMLElement, edge: Edge, start: PointerEvent) {
  const img = imgOf(slot); if (!img || !edge) return;
  const rect = slot.getBoundingClientRect(); const from = readCrop(slot);
  const move = (e: PointerEvent) => {
    const dx = (e.clientX - start.clientX) / rect.width * 100, dy = (e.clientY - start.clientY) / rect.height * 100;
    const c = { ...from };
    if (edge.includes('l')) c.l = clamp(from.l + dx, 0, 90 - c.r);
    if (edge.includes('r')) c.r = clamp(from.r - dx, 0, 90 - c.l);
    if (edge.includes('t')) c.t = clamp(from.t + dy, 0, 90 - c.b);
    if (edge.includes('b')) c.b = clamp(from.b - dy, 0, 90 - c.t);
    paintEdgeCrop(img, c);
  };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); save(ctx, slot, readCrop(slot)); };
  start.preventDefault();
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}

export function resetCrop(ctx: Ctx, slot: HTMLElement) { const img = imgOf(slot); if (img) paintEdgeCrop(img, normalizeCrop(undefined)); save(ctx, slot, normalizeCrop(undefined)); }
