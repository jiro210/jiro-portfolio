/**
 * Gallery auto-layout. Every picture has a size in grid cells; pictures are placed in order, first free spot,
 * and flow onto the next page when a page is full. Locked pictures keep the exact spot they were locked in,
 * the others flow around them. Making a picture bigger therefore pushes the later ones along (even onto the next page).
 */
export type Span = { w: number; h: number };
export type Pin = { page: number; x: number; y: number };
export type Cell = { page: number; x: number; y: number; w: number; h: number };
export type Device = 'desktop' | 'mobile';
export type PackItem = { span: Span; pin?: Pin | null };

export const GRID: Record<Device, { cols: number; rows: number }> = { desktop: { cols: 8, rows: 4 }, mobile: { cols: 4, rows: 4 } };
/** Sizes a picture steps through when the owner drags the corner (small → full page). */
export const SPAN_STEPS: Span[] = [{ w: 1, h: 1 }, { w: 2, h: 1 }, { w: 2, h: 2 }, { w: 3, h: 2 }, { w: 4, h: 2 }, { w: 4, h: 3 }, { w: 4, h: 4 }, { w: 6, h: 3 }, { w: 6, h: 4 }, { w: 8, h: 4 }];

export function defaultSpan(preset: 'mosaic' | 'grid' | 'wide', index: number): Span {
  if (preset === 'grid') return { w: 2, h: 2 };
  if (preset === 'wide') return { w: 4, h: 2 };
  return index % 5 === 0 ? { w: 4, h: 2 } : { w: 2, h: 2 };
}
export const clampSpan = (s: Span, device: Device): Span => {
  const { cols, rows } = GRID[device];
  return { w: Math.max(1, Math.min(cols, Math.round(s.w))), h: Math.max(1, Math.min(rows, Math.round(s.h))) };
};
export const stepIndex = (s: Span) => {
  let best = 0, score = Infinity;
  SPAN_STEPS.forEach((c, i) => { const d = Math.abs(c.w * c.h - s.w * s.h) + Math.abs(c.w - s.w) * .01; if (d < score) { score = d; best = i; } });
  return best;
};
export const stepSpan = (s: Span, delta: number): Span => SPAN_STEPS[Math.max(0, Math.min(SPAN_STEPS.length - 1, stepIndex(s) + delta))];

export function normalizeSpan(raw: unknown): Span | null {
  const r = raw as Partial<Span> | null;
  return r && Number.isFinite(r.w) && Number.isFinite(r.h) && r.w! >= 1 && r.h! >= 1 && r.w! <= 8 && r.h! <= 8 ? { w: Math.round(r.w!), h: Math.round(r.h!) } : null;
}

export function packGallery(items: PackItem[], device: Device): { cells: Cell[]; pages: number } {
  const { cols, rows } = GRID[device];
  const pages: boolean[][][] = []; // pages[p][y][x] = taken
  const page = (p: number) => (pages[p] ??= Array.from({ length: rows }, () => Array<boolean>(cols).fill(false)));
  const fits = (p: number, x: number, y: number, w: number, h: number) => {
    if (x < 0 || y < 0 || x + w > cols || y + h > rows) return false;
    const g = page(p);
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (g[j][i]) return false;
    return true;
  };
  const take = (p: number, x: number, y: number, w: number, h: number) => { const g = page(p); for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) g[j][i] = true; };
  const cells: (Cell | null)[] = items.map(() => null);
  const spans = items.map((it) => clampSpan(it.span, device));

  // locked pictures first, so everything else flows around them
  items.forEach((it, i) => {
    const pin = it.pin; if (!pin) return;
    const { w, h } = spans[i];
    const x = Math.min(pin.x, cols - w), y = Math.min(pin.y, rows - h);
    if (pin.page >= 0 && fits(pin.page, x, y, w, h)) { take(pin.page, x, y, w, h); cells[i] = { page: pin.page, x, y, w, h }; }
  });

  // the rest in reading order: never earlier than the page of the previous picture
  let current = 0;
  items.forEach((_, i) => {
    if (cells[i]) { current = Math.max(current, cells[i]!.page); return; }
    const { w, h } = spans[i];
    for (let p = current; ; p++) {
      let done = false;
      for (let y = 0; y <= rows - h && !done; y++) for (let x = 0; x <= cols - w && !done; x++) {
        if (fits(p, x, y, w, h)) { take(p, x, y, w, h); cells[i] = { page: p, x, y, w, h }; current = p; done = true; }
      }
      if (done) break;
    }
  });
  const placed = cells as Cell[];
  return { cells: placed, pages: Math.max(1, ...placed.map((c) => c.page + 1)) };
}

/** Normalised frame (0–1) for one cell, with a small inset so neighbours show a hairline gap. */
export function cellFrame(c: Cell, device: Device) {
  const { cols, rows } = GRID[device]; const g = .004;
  return { x: c.x / cols + g, y: c.y / rows + g * 1.8, w: c.w / cols - g * 2, h: c.h / rows - g * 3.6 };
}
