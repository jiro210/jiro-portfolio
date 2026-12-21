/** The flight through the solar system: which page lands on which world, which way the camera travels, and how it jumps. */
export type BodyName = 'sun' | 'mercury' | 'venus' | 'earth' | 'mars' | 'jupiter' | 'saturn' | 'uranus' | 'neptune' | 'pluto';
export type SceneKey = 'hero' | 'models' | 'gallery' | 'skills' | 'contact';
export type Journey = { direction: 'inward' | 'outward'; mode: 'fly' | 'warp'; stops: Record<SceneKey, BodyName> };

/** From the Sun outward. */
export const BODIES: BodyName[] = ['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];
export const SCENE_KEYS: SceneKey[] = ['hero', 'models', 'gallery', 'skills', 'contact'];
export const BODY_LABEL: Record<BodyName, { vi: string; en: string }> = {
  sun: { vi: 'Mặt Trời', en: 'Sun' }, mercury: { vi: 'Sao Thuỷ', en: 'Mercury' }, venus: { vi: 'Sao Kim', en: 'Venus' }, earth: { vi: 'Trái Đất + Mặt Trăng', en: 'Earth + Moon' },
  mars: { vi: 'Sao Hoả', en: 'Mars' }, jupiter: { vi: 'Sao Mộc', en: 'Jupiter' }, saturn: { vi: 'Sao Thổ', en: 'Saturn' }, uranus: { vi: 'Sao Thiên Vương', en: 'Uranus' },
  neptune: { vi: 'Sao Hải Vương', en: 'Neptune' }, pluto: { vi: 'Sao Diêm Vương', en: 'Pluto' },
};
export const SCENE_LABEL: Record<SceneKey, { vi: string; en: string }> = {
  hero: { vi: 'Work (trang chủ)', en: 'Work (home)' }, models: { vi: 'Models', en: 'Models' }, gallery: { vi: 'Gallery', en: 'Gallery' }, skills: { vi: 'About me', en: 'About me' }, contact: { vi: 'Contact', en: 'Contact' },
};

/** Inward: the trip starts at Pluto and ends in the Sun. Outward is the same trip backwards. */
export const defaultJourney = (direction: Journey['direction'] = 'inward', mode: Journey['mode'] = 'fly'): Journey => ({
  direction, mode,
  stops: direction === 'inward'
    ? { hero: 'pluto', models: 'saturn', gallery: 'mars', skills: 'earth', contact: 'sun' }
    : { hero: 'sun', models: 'earth', gallery: 'mars', skills: 'saturn', contact: 'pluto' },
});

export function normalizeJourney(raw: unknown): Journey {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Journey>;
  const direction = r.direction === 'outward' ? 'outward' : 'inward';
  const d = defaultJourney(direction, r.mode === 'warp' ? 'warp' : 'fly');
  const stops = { ...d.stops };
  for (const k of SCENE_KEYS) { const v = (r.stops as Record<string, unknown> | undefined)?.[k]; if (typeof v === 'string' && (BODIES as string[]).includes(v)) stops[k] = v as BodyName; }
  return { ...d, stops };
}
