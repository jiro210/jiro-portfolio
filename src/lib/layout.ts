/** Shape of the `layout` row in `site_settings` — everything the visual editor can change. */
export type ElOverride = {
  x?: number; y?: number; scale?: number; rot?: number;
  text?: { en?: string; vi?: string };
  font?: string; size?: number; color?: string; weight?: number; hidden?: boolean;
};
export type Fx = {
  enter: 'none' | 'fade' | 'slide-up' | 'slide-left' | 'slide-right' | 'zoom' | 'blur';
  exit: 'none' | 'fade' | 'slide-up' | 'slide-left' | 'slide-right' | 'zoom' | 'blur';
  edge: number;      // 0–100: how soft the picture's edge is
  duration: number;  // ms
  distance: number;  // px for slide effects
};
export type ItemFx = Pick<Fx, 'enter' | 'exit' | 'duration' | 'distance'>;
/** One 2D slot: picture or video, with its own transition (how it appears / disappears). */
export type MediaItem = { url: string; type: 'image' | 'video'; label?: string; fx?: Partial<ItemFx> };
export type Crop = { t: number; r: number; b: number; l: number };   // percent cut from each edge of the frame
export type Placement = { x?: number; y?: number; scale?: number; rot?: number; crop?: Partial<Crop> };
/** Character fades out while this page scrolls away: percentages of the page scrolled. */
export type Fade = { on: boolean; from: number; to: number; min: number; ease: 'smooth' | 'linear' | 'late' };
export const defaultFade = (): Fade => ({ on: false, from: 20, to: 70, min: 0, ease: 'smooth' });
export const SECTION_IDS: Record<string, string> = { hero: 'hero', works: 'selected-work', services: 'services', character: 'character', contact: 'contact' };
export type WorkItem = { title: string; category: string; description: string; image: string; video: string; links: { label: string; url: string }[]; collections?: string[] };
export type Collection = { id: string; name: string };
export const defaultCollections = (): Collection[] => [{ id: 'video', name: 'Video' }, { id: 'addon', name: 'Addon' }, { id: 'illustration', name: 'Illustration' }];
export type PriceItem = { id: string; name: string; nameVi: string; summary: string; summaryVi: string; price: string; priceVi: string; icon: number; href?: string; detail?: string; detailVi?: string };
export type CometCfg = { enabled: boolean; lifeMin: number; lifeMax: number; gapMin: number; gapMax: number; speed: number; tail: number; brightness: number; max: number };
export const defaultComets = (): CometCfg => ({ enabled: true, lifeMin: 7, lifeMax: 15, gapMin: 1, gapMax: 4, speed: 1, tail: 1.2, brightness: 1, max: 6 });
export type CharMotion = { mouse: boolean; scroll: boolean; breathe: boolean; strength: number };
/** Everything that depends on the screen: position / size / visibility of elements, the character's placement, camera and fade. */
export type Geo = { elements: Record<string, ElOverride>; character: Record<string, Placement>; fade: Record<string, Fade> };
export const emptyGeo = (): Geo => ({ elements: {}, character: {}, fade: {} });
export type Layout = {
  mobile: Geo;                     // the phone layout (screens < 900 px wide); the fields below are the desktop layout
  motion: CharMotion;              // does the character react to the mouse / wave while scrolling? (default: stands still)
  works: { items: WorkItem[] | null; collections: Collection[] };      // null = not customised yet (legacy `works` setting / samples are used)
  pricing: { items: PriceItem[] | null };   // null = built-in four service cards
  cosmos: { comets: CometCfg };
  elements: Record<string, ElOverride>;
  character: Record<string, Placement>;     // 2D picture / video placement per page
  fade: Record<string, Fade>;
  docs: { cv: string; portfolio: string };   // uploaded PDF / image URLs shown by the About buttons
  hero2d: { media: Record<string, MediaItem[]>; fx: Record<string, Fx>; auto: Record<string, number>; script: { ts: string; js: string } };
};

export const isDesktop = () => window.innerWidth >= 900;
/** The part of the layout that applies to this screen: the main fields on desktop, `mobile` on phones. */
export const geoOf = (l: Layout): Geo => (isDesktop() ? l : l.mobile);
export const SECTIONS: { id: string; label: string }[] = [
  { id: 'hero', label: 'Home' }, { id: 'works', label: 'Works' }, { id: 'services', label: 'Pricing' }, { id: 'character', label: 'About' }, { id: 'contact', label: 'Contact' },
];
export const defaultFx = (): Fx => ({ enter: 'none', exit: 'none', edge: 40, duration: 820, distance: 72 });
export const emptyLayout = (): Layout => ({
  mobile: emptyGeo(), motion: { mouse: false, scroll: true, breathe: true, strength: 1 }, works: { items: null, collections: defaultCollections() }, pricing: { items: null }, cosmos: { comets: defaultComets() },
  elements: {}, character: {}, fade: {}, docs: { cv: '', portfolio: '' },
  hero2d: { media: {}, fx: {}, auto: {}, script: { ts: '', js: '' } },
});
/** Fills any gaps so older saved rows keep working. */
export function normalizeLayout(raw: any): Layout {
  const l = raw && typeof raw === 'object' ? raw : {};
  const m = l.mobile && typeof l.mobile === 'object' ? l.mobile : {};
  return {
    mobile: { elements: m.elements ?? {}, character: m.character ?? {}, fade: m.fade && typeof m.fade === 'object' ? m.fade : {} },
    motion: { mouse: l.motion?.mouse === true, scroll: l.motion?.scroll !== false, breathe: l.motion?.breathe !== false, strength: typeof l.motion?.strength === 'number' ? l.motion.strength : 1 },
    works: { items: Array.isArray(l.works?.items) ? l.works.items : null, collections: Array.isArray(l.works?.collections) ? l.works.collections.filter((c: any) => c && typeof c.id === 'string' && typeof c.name === 'string') : defaultCollections() }, pricing: { items: Array.isArray(l.pricing?.items) ? l.pricing.items : null },
    cosmos: { comets: { ...defaultComets(), ...(l.cosmos?.comets ?? {}) } },
    elements: l.elements ?? {}, character: l.character ?? {}, fade: l.fade && typeof l.fade === 'object' ? l.fade : {},
    docs: { cv: typeof l.docs?.cv === 'string' ? l.docs.cv : '', portfolio: typeof l.docs?.portfolio === 'string' ? l.docs.portfolio : '' },
    hero2d: { media: l.hero2d?.media ?? {}, fx: l.hero2d?.fx ?? {}, auto: l.hero2d?.auto ?? {}, script: { ts: l.hero2d?.script?.ts ?? '', js: l.hero2d?.script?.js ?? '' } },
  };
}

