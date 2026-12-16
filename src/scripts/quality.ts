/** Display quality: two states. HD = everything as light as it gets (for weak devices); Full = the complete look. */
export type QualityId = 'hd' | 'full';
export type QualityProfile = {
  id: QualityId;
  label: string;
  image: number;     // longest side of hero pictures in px (0 = original size)
  keyed: number;     // longest side used when a video's background is removed live
  dpr: number;       // pixel-ratio cap of the WebGL canvases
  particles: number; // multiplier for stars / dust / black-hole particles
  lens: boolean;     // gravity-lens distortion pass
  model: { dpr: number; antialias: boolean; shadows: boolean; texture: number; fx: boolean }; // 3D model viewer
};
export const PROFILES: Record<QualityId, QualityProfile> = {
  hd:   { id: 'hd',   label: 'HD',   image: 1024, keyed: 512,  dpr: 0.6,  particles: 0.25, lens: false, model: { dpr: 1,    antialias: false, shadows: false, texture: 1024, fx: false } },
  full: { id: 'full', label: 'Full', image: 0,    keyed: 1280, dpr: 1.15, particles: 1,    lens: true,  model: { dpr: 1.75, antialias: true,  shadows: true,  texture: 0,    fx: true } },
};
const KEY = 'jiro-quality';

function initial(): QualityId {
  try { const s = localStorage.getItem(KEY); if (s === 'hd' || s === 'full') return s; if (s === 'fhd') return 'full'; } catch { /* optional */ }
  const small = matchMedia('(max-width: 760px)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return small || (mem !== undefined && mem <= 4) ? 'hd' : 'full';
}
let current: QualityId = initial();
export const quality = (): QualityProfile => PROFILES[current];
document.documentElement.dataset.quality = current;

/** Switches HD ⇄ Full. Effects are built once at start, so the page reloads to apply them. */
export function cycleQuality() {
  current = current === 'hd' ? 'full' : 'hd';
  try { localStorage.setItem(KEY, current); } catch { /* optional */ }
  location.reload();
}
// The button always reads "Full": lit like the Effects button = Full quality, dim = HD (lightest).
document.querySelectorAll<HTMLButtonElement>('[data-quality-toggle]').forEach((b) => {
  const full = current === 'full';
  b.textContent = 'Full'; b.dataset.mode = current;
  b.setAttribute('aria-pressed', String(full));
  b.setAttribute('aria-label', full ? 'Full quality is on. Click to switch to HD (lightest).' : 'HD (lightest) is on. Click to switch to Full quality.');
  b.addEventListener('click', cycleQuality);
});
