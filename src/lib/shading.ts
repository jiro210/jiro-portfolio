/** Look of the worlds: post-production and lighting. Every value is clamped, so a bad saved layout can never break the picture. */
export type Shading = {
  bloom: number;       // glow around bright light
  threshold: number;   // how bright a pixel must be before it blooms
  exposure: number;    // overall brightness of the worlds
  contrast: number;    // depth of the shadows (gamma)
  saturation: number;  // colour richness
  selfGlow: number;    // light on the night side of a world
  spill: number;       // pool of light a world casts on the dark around it
  vignette: number;    // darkening toward the corners
  grain: number;       // fine film grain
  fringe: number;      // colour fringing toward the corners
  detail: number;      // render scale of the worlds (1 = screen size, 2 = double, then smoothed)
};
export const DEFAULT_SHADING: Shading = { bloom: .8, threshold: .62, exposure: 1.05, contrast: 1.16, saturation: 1.22, selfGlow: .075, spill: .2, vignette: .18, grain: .012, fringe: .006, detail: 1.5 };
export const SHADING_RANGE: Record<keyof Shading, [number, number, number]> = {
  bloom: [0, 2, .05], threshold: [.3, .95, .01], exposure: [.6, 1.6, .01], contrast: [.8, 1.5, .01], saturation: [.6, 1.8, .01],
  selfGlow: [0, .3, .005], spill: [0, .6, .01], vignette: [0, .6, .01], grain: [0, .05, .001], fringe: [0, .02, .001], detail: [1, 2, .05],
};
export function normalizeShading(raw: unknown): Shading {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_SHADING };
  for (const k of Object.keys(SHADING_RANGE) as (keyof Shading)[]) {
    const v = Number(r[k]);
    if (r[k] !== undefined && Number.isFinite(v)) out[k] = Math.min(SHADING_RANGE[k][1], Math.max(SHADING_RANGE[k][0], v));
  }
  return out;
}
