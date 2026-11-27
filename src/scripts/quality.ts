/** Display quality: HD / Full HD / Full. It limits how sharp the pictures are and how heavy the space effects are. */
export type QualityId = 'hd' | 'fhd' | 'full';
export type QualityProfile = {
  id: QualityId;
  label: string;
  image: number;     // longest side of hero pictures in px (0 = original size)
  keyed: number;     // longest side used when a video's background is removed live
  dpr: number;       // pixel-ratio cap of the WebGL canvases
  particles: number; // multiplier for stars / dust / black-hole particles
  lens: boolean;     // gravity-lens distortion pass
};
export const PROFILES: Record<QualityId, QualityProfile> = {
  hd:   { id: 'hd',   label: 'HD',      image: 1280, keyed: 640,  dpr: 0.75, particles: 0.35, lens: false },
  fhd:  { id: 'fhd',  label: 'Full HD', image: 1920, keyed: 960,  dpr: 1,    particles: 0.7,  lens: true },
  full: { id: 'full', label: 'Full',    image: 0,    keyed: 1280, dpr: 1.15, particles: 1,    lens: true },
};
const KEY = 'jiro-quality';
const ORDER: QualityId[] = ['hd', 'fhd', 'full'];

function initial(): QualityId {
  try { const s = localStorage.getItem(KEY); if (s === 'hd' || s === 'fhd' || s === 'full') return s; } catch { /* optional */ }
  const small = matchMedia('(max-width: 760px)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return small || (mem !== undefined && mem <= 4) ? 'hd' : 'full';
}
let current: QualityId = initial();
export const quality = (): QualityProfile => PROFILES[current];
document.documentElement.dataset.quality = current;

/** Cycles HD → Full HD → Full. Effects are built once at start, so the page reloads to apply them. */
export function cycleQuality() {
  current = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length];
  try { localStorage.setItem(KEY, current); } catch { /* optional */ }
  location.reload();
}
document.querySelectorAll<HTMLButtonElement>('[data-quality-toggle]').forEach((b) => {
  const label = PROFILES[current].label;
  b.textContent = label; b.dataset.mode = current;
  b.setAttribute('aria-label', `Display quality: ${label}. Click to change.`);
  b.addEventListener('click', cycleQuality);
});
