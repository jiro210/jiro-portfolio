/** Edge crop of a gallery picture: percent trimmed from each side of the frame. The rest is scaled up to fill the frame. */
export type EdgeCrop = { t: number; r: number; b: number; l: number };
export const NO_CROP: EdgeCrop = { t: 0, r: 0, b: 0, l: 0 };
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(90, Math.max(0, v)) : 0);
export const normalizeCrop = (c: Partial<EdgeCrop> | undefined): EdgeCrop => ({ t: num(c?.t), r: num(c?.r), b: num(c?.b), l: num(c?.l) });
export const hasCrop = (c: EdgeCrop) => c.t + c.r + c.b + c.l > 0.05;

/** transform that makes the kept rectangle fill the frame (cover), centred on it */
export function cropTransform(c: EdgeCrop): { origin: string; transform: string } | null {
  if (!hasCrop(c)) return null;
  const w = Math.max(0.1, 1 - (c.l + c.r) / 100), h = Math.max(0.1, 1 - (c.t + c.b) / 100);
  const cx = c.l / 100 + w / 2, cy = c.t / 100 + h / 2;
  const s = Math.max(1 / w, 1 / h);
  return { origin: `${(cx * 100).toFixed(2)}% ${(cy * 100).toFixed(2)}%`, transform: `translate(${((0.5 - cx) * 100).toFixed(2)}%, ${((0.5 - cy) * 100).toFixed(2)}%) scale(${s.toFixed(4)})` };
}
export function paintEdgeCrop(img: HTMLImageElement, c: EdgeCrop) {
  const t = cropTransform(c);
  img.style.transformOrigin = t?.origin ?? '';
  img.style.transform = t?.transform ?? '';
  img.dataset.crop = hasCrop(c) ? JSON.stringify(c) : '';
}
