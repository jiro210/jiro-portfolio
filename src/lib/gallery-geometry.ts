export type TileFrame = { x: number; y: number; w: number; h: number };
export type GalleryGeometry = { desktop: Record<string, TileFrame[]>; mobile: Record<string, TileFrame[]> };
export type GalleryPreset = 'mosaic' | 'grid' | 'wide';
export const galleryPageSize = 7;

function inset(frame: TileFrame): TileFrame {
  return { x: frame.x + frame.w * .015, y: frame.y + frame.h * .015, w: frame.w * .97, h: frame.h * .97 };
}

export function defaultGalleryFrames(preset: GalleryPreset, mobile: boolean): TileFrame[] {
  return Array.from({ length: galleryPageSize }, (_, i) => {
    if (mobile) {
      const featured = preset !== 'grid';
      if (featured && i === 0) return inset({ x: 0, y: 0, w: 1, h: .4 });
      const slot = i - Number(featured);
      return inset({ x: slot % 2 * .5, y: (featured ? .4 : 0) + Math.floor(slot / 2) * (featured ? .2 : .25), w: .5, h: featured ? .2 : .25 });
    }
    if (preset === 'mosaic') {
      if (i === 0) return inset({ x: 0, y: 0, w: 2 / 3, h: 2 / 3 });
      if (i <= 2) return inset({ x: 2 / 3, y: (i - 1) / 3, w: 1 / 3, h: 1 / 3 });
      return inset({ x: (i - 3) / 4, y: 2 / 3, w: .25, h: 1 / 3 });
    }
    if (preset === 'wide') {
      if (!i) return inset({ x: 0, y: 0, w: 1, h: .5 });
      return inset({ x: ((i - 1) % 3) / 3, y: .5 + Math.floor((i - 1) / 3) * .25, w: 1 / 3, h: .25 });
    }
    return inset({ x: i % 4 / 4, y: Math.floor(i / 4) * .5, w: .25, h: .5 });
  });
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const bounds = { x: 0, y: 0, w: 1, h: 1 };
const gap = .006;
const right = (r: TileFrame) => r.x + r.w;
const bottom = (r: TileFrame) => r.y + r.h;
const overlap = (a: TileFrame, b: TileFrame) => a.x < right(b) && right(a) > b.x && a.y < bottom(b) && bottom(a) > b.y;
const padded = (r: TileFrame) => ({ x: r.x - gap, y: r.y - gap, w: r.w + gap * 2, h: r.h + gap * 2 });

function subtract(free: TileFrame[], occupied: TileFrame): TileFrame[] {
  const boxes = free.flatMap((r) => overlap(r, occupied) ? [
    { ...r, w: occupied.x - r.x }, { ...r, x: right(occupied), w: right(r) - right(occupied) },
    { ...r, h: occupied.y - r.y }, { ...r, y: bottom(occupied), h: bottom(r) - bottom(occupied) },
  ].filter(({ w, h }) => w > .025 && h > .025) : [r]);
  return boxes.filter((a, i) => !boxes.some((b, j) => i !== j && a.x >= b.x && a.y >= b.y && right(a) <= right(b) && bottom(a) <= bottom(b)
    && (b.w * b.h > a.w * a.h + 1e-9 || j < i && Math.abs(b.w * b.h - a.w * a.h) <= 1e-9)));
}

/** Scales around the tile's top-left corner, then packs other tiles without changing their aspect ratio. */
export function resizeGalleryFrames(frames: TileFrame[], index: number, factor: number, locked: boolean[], minSize: { w: number; h: number }): TileFrame[] | null {
  const current = frames[index];
  if (!current || locked[index] || !Number.isFinite(factor) || factor <= 0) return null;
  const scaled = { ...current, w: current.w * factor, h: current.h * factor };
  if (scaled.w < minSize.w || scaled.h < minSize.h || right(scaled) > 1 || bottom(scaled) > 1
    || frames.some((r, i) => locked[i] && overlap(padded(scaled), r))) return null;
  const result = [...frames];
  result[index] = scaled;
  const mustMove = frames.flatMap((r, i) => i !== index && !locked[i] && overlap(padded(scaled), r) ? [i] : []);
  if (!mustMove.length) return result;

  const tryPack = (move: number[]) => {
    const rows = [...result];
    const fixed = rows.filter((_, i) => !move.includes(i));
    let free = fixed.reduce((spaces, tile) => subtract(spaces, padded(tile)), [bounds]);
    for (const i of [...move].sort((a, b) => frames[b].w * frames[b].h - frames[a].w * frames[a].h)) {
      const old = frames[i];
      let best: TileFrame | null = null;
      let bestScore = -Infinity;
      for (const space of free) {
        const scale = Math.min(1, space.w / old.w, space.h / old.h);
        const w = old.w * scale, h = old.h * scale;
        if (w < minSize.w || h < minSize.h) continue;
        const x = clamp(old.x, space.x, right(space) - w);
        const y = clamp(old.y, space.y, bottom(space) - h);
        const score = scale - Math.hypot(x - old.x, y - old.y) * .35;
        if (score > bestScore) { best = { x, y, w, h }; bestScore = score; }
      }
      if (!best) return null;
      rows[i] = best;
      free = subtract(free, padded(best));
    }
    return rows;
  };
  return tryPack(mustMove) ?? tryPack(frames.flatMap((_, i) => i !== index && !locked[i] ? [i] : []));
}

export function normalizeGalleryFrames(value: unknown): Record<string, TileFrame[]> {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(Object.entries(value).filter(([page, frames]) =>
    /^\d+$/.test(page) && Array.isArray(frames) && frames.length === galleryPageSize
    && frames.every((r) => r && [r.x, r.y, r.w, r.h].every(Number.isFinite)
      && r.x >= 0 && r.y >= 0 && r.w > 0 && r.h > 0 && right(r) <= 1.00001 && bottom(r) <= 1.00001)));
}
