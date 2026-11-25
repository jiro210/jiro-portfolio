/** Edge shapes for the hero picture / video. Each one is drawn as a blurred white SVG shape that becomes the picture's mask. */
export const SHAPES = [
  { id: 'classic', label: 'Classic fade' },
  { id: 'rect', label: 'Rectangle' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'ellipse', label: 'Oval' },
  { id: 'arch', label: 'Arch' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'hexagon', label: 'Hexagon' },
  { id: 'blob', label: 'Blob' },
  { id: 'none', label: 'No mask' },
] as const;
export type ShapeId = (typeof SHAPES)[number]['id'];
export const isShape = (v: unknown): v is ShapeId => SHAPES.some((s) => s.id === v);

/** SVG markup of a shape inside a W×H box, inset by m so the blur stays inside the box. */
export function shapeMarkup(shape: string, W: number, H: number, m = 0): string {
  const iw = W - 2 * m, ih = H - 2 * m;
  switch (shape) {
    case 'rounded': { const r = Math.min(iw, ih) * 0.2; return `<rect x="${m}" y="${m}" width="${iw}" height="${ih}" rx="${r}"/>`; }
    case 'ellipse': return `<ellipse cx="${W / 2}" cy="${H / 2}" rx="${iw / 2}" ry="${ih / 2}"/>`;
    case 'arch': { const r = Math.min(iw / 2, ih); return `<path d="M${m} ${H - m}V${m + r}A${r} ${r} 0 0 1 ${W - m} ${m + r}V${H - m}Z"/>`; }
    case 'diamond': return `<polygon points="${W / 2},${m} ${W - m},${H / 2} ${W / 2},${H - m} ${m},${H / 2}"/>`;
    case 'hexagon': return `<polygon points="${W / 2},${m} ${W - m},${m + ih * .25} ${W - m},${m + ih * .75} ${W / 2},${H - m} ${m},${m + ih * .75} ${m},${m + ih * .25}"/>`;
    case 'blob': {
      const pts: string[] = [];
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2, k = 1 - 0.09 + 0.06 * Math.sin(3 * a + 1) + 0.04 * Math.sin(5 * a + 2) - 0.03 * Math.cos(2 * a);
        pts.push(`${(W / 2 + Math.cos(a) * (iw / 2) * k).toFixed(2)},${(H / 2 + Math.sin(a) * (ih / 2) * k).toFixed(2)}`);
      }
      return `<polygon points="${pts.join(' ')}"/>`;
    }
    default: return `<rect x="${m}" y="${m}" width="${iw}" height="${ih}"/>`;   // rect
  }
}

/** CSS `url(...)` mask for a picture whose width / height is `ar`. `edge` 0–100 = how soft the border is. */
export function shapeMask(shape: string, ar: number, edge: number): string {
  const H = 100, W = Math.max(10, Math.min(1000, 100 * ar));
  const s = Math.max(0.01, (edge / 100) * H * 0.09), m = edge > 0 ? s * 2.6 : 0;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W.toFixed(2)} ${H}" preserveAspectRatio="none"><defs><filter id="b" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${s.toFixed(3)}"/></filter></defs><g fill="#fff" filter="url(#b)">${shapeMarkup(shape, W, H, m)}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Small icon for the editor's shape picker. */
export function shapeIcon(shape: string): string {
  if (shape === 'classic') return `<svg viewBox="0 0 40 40"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".45" stop-color="#fff"/></linearGradient></defs><rect x="6" y="4" width="28" height="32" fill="url(#g)"/></svg>`;
  if (shape === 'none') return `<svg viewBox="0 0 40 40"><rect x="5" y="5" width="30" height="30" fill="none" stroke="#fff" stroke-dasharray="3 3"/></svg>`;
  return `<svg viewBox="0 0 40 40" fill="#fff">${shapeMarkup(shape, 40, 40, 4)}</svg>`;
}
