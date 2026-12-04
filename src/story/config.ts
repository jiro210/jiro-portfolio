/**
 * Cinematic story: timeline map. Everything on screen is a function of `progress` (0..1), so scrubbing works both ways.
 * Ranges follow TaiLieuDuAnWebsite.md (5 acts, scroll lock at 25 %).
 */
export const LOCK_AT = 0.25;

export const ACT_RANGES = {
  awakening: [0, 0.25],
  interact: [0.25, 0.25],
  cosmos: [0.25, 0.65],
  works: [0.65, 0.85],
  contact: [0.85, 1],
} as const;

/** Where each chapter button jumps to (progress). */
export const CHAPTER_JUMPS = [0, 0.25, 0.28, 0.65, 0.85] as const;
export const CHAPTER_KEYS = ['awakening', 'interact', 'cosmos', 'works', 'contact'] as const;

/** Total scrolling length in screens (taller = slower, heavier scrub). */
export const SCREENS = 11;

/**
 * Real files go here when they exist. While a path is empty, the page draws an honest placeholder
 * (a silhouette labelled as such) — nothing is faked.
 */
export const ASSETS = {
  glb: '',               // e.g. '/story/character.glb' (Draco + KTX2, ≤ 60k tris) — not wired yet
  bustImage: '',         // transparent PNG/WebP of the chest-up character, optional
  fullBodyImage: '',     // transparent PNG/WebP of the standing character, optional
};

export const MILESTONES = [
  { at: 0.12, en: '01 // 3D CHARACTER ARTIST', vi: '01 // 3D CHARACTER ARTIST', side: 'l' },
  { at: 0.17, en: '02 // ANATOMY & TOPOLOGY', vi: '02 // GIẢI PHẪU & TOPOLOGY', side: 'r' },
  { at: 0.22, en: '03 // RIGGING & LOOKDEV', vi: '03 // RIGGING & LOOKDEV', side: 'l' },
] as const;

export const PAT_TARGET = 5;

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const range = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const sm = (p: number, a: number, b: number) => smooth(range(p, a, b));
/** 0 → 1 → 0 bump between a..b (peak at the middle). */
export const bump = (p: number, a: number, b: number) => Math.sin(Math.PI * range(p, a, b));
/** slow in the middle (k<1) — used for the slow-motion meteor flybys. */
export const slowMid = (u: number, k = 0.85) => u + (k * Math.sin(2 * Math.PI * u)) / (2 * Math.PI);

/**
 * Act V (doors) light colour. ONE line to change: set to '#d6ebff' to get the old silver-white back.
 * The core still fades to pure white at the whiteout; gold is used in this scene only.
 */
export const DOOR_LIGHT = '#ffd98a';
