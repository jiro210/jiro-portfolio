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
export type Placement = { x?: number; y?: number; scale?: number; rot?: number; crop?: Partial<Crop>; zoom?: number; focus?: number };   // zoom/focus: 3D camera framing (zoom 1 = fit, focus = % of model height to look at)
/** Character fades out while this page scrolls away: percentages of the page scrolled. */
export type Fade = { on: boolean; from: number; to: number; min: number; ease: 'smooth' | 'linear' | 'late' };
export const defaultFade = (): Fade => ({ on: false, from: 20, to: 70, min: 0, ease: 'smooth' });
export const SECTION_IDS: Record<string, string> = { hero: 'hero', works: 'selected-work', services: 'services', character: 'character', contact: 'contact' };
export type Anim = { name: string; url?: string; loop: 'repeat' | 'once' | 'pingpong' };
export type Binding = { trigger: string; animation: string; loop?: 'repeat' | 'once' | 'pingpong' };
export type Lighting = {
  exposure: number; ambient: number; keyIntensity: number; keyColor: string; keyAngle: number;
  rimIntensity: number; rimColor: string; fillIntensity: number; envIntensity: number; toneMapping: 'aces' | 'neutral' | 'none'; shadow: number; envStyle: 'studio' | 'room'; bloom: number; floor: number;
};
export type MatOverride = { side?: 'front' | 'double'; alpha?: 'auto' | 'blend' | 'cutout' | 'opaque'; color?: string; roughness?: number; metalness?: number; emissive?: string; emissiveIntensity?: number; opacity?: number; textures?: Record<string, string> };
export type WorkItem = { title: string; category: string; description: string; image: string; video: string; links: { label: string; url: string }[] };
export type PriceItem = { id: string; name: string; nameVi: string; summary: string; summaryVi: string; price: string; priceVi: string; icon: number; href?: string };
export type CometCfg = { enabled: boolean; lifeMin: number; lifeMax: number; gapMin: number; gapMax: number; speed: number; tail: number; brightness: number; max: number };
export const defaultComets = (): CometCfg => ({ enabled: true, lifeMin: 7, lifeMax: 15, gapMin: 1, gapMax: 4, speed: 1, tail: 1.2, brightness: 1, max: 6 });
export type CharMotion = { mouse: boolean; scroll: boolean };
/** Everything that depends on the screen: position / size / visibility of elements, the character's placement, camera and fade. */
export type Geo = { elements: Record<string, ElOverride>; character: Record<string, Placement>; character3d: Record<string, Placement>; fade: Record<string, Fade> };
export const emptyGeo = (): Geo => ({ elements: {}, character: {}, character3d: {}, fade: {} });
export type Layout = {
  mobile: Geo;                     // the phone layout (screens < 900 px wide); the fields below are the desktop layout
  motion: CharMotion;              // does the character react to the mouse / wave while scrolling? (default: stands still)
  works: { items: WorkItem[] | null };      // null = not customised yet (legacy `works` setting / samples are used)
  pricing: { items: PriceItem[] | null };   // null = built-in four service cards
  cosmos: { comets: CometCfg };
  elements: Record<string, ElOverride>;
  character: Record<string, Placement>;     // 2D picture / video placement per page
  fade: Record<string, Fade>;
  character3d: Record<string, Placement>;   // 3D model frame placement per page (independent of 2D)
  docs: { cv: string; portfolio: string };   // uploaded PDF / image URLs shown by the About buttons
  hero2d: { media: Record<string, MediaItem[]>; fx: Record<string, Fx>; auto: Record<string, number>; script: { ts: string; js: string } };
  hero3d: { modelUrl: string; hidden: string[]; doubleSided: boolean; files: Record<string, string>; parts: Record<string, string[]>; animations: Anim[]; bindings: Binding[]; lighting: Lighting; materials: Record<string, MatOverride>; render: string; lookAt: { enabled: boolean; strength: number }; script: { ts: string; js: string } };
};

export const isDesktop = () => window.innerWidth >= 900;
/** The part of the layout that applies to this screen: the main fields on desktop, `mobile` on phones. */
export const geoOf = (l: Layout): Geo => (isDesktop() ? l : l.mobile);
export const SECTIONS: { id: string; label: string }[] = [
  { id: 'hero', label: 'Home' }, { id: 'works', label: 'Works' }, { id: 'services', label: 'Pricing' }, { id: 'character', label: 'About' }, { id: 'contact', label: 'Contact' },
];
export const defaultFx = (): Fx => ({ enter: 'none', exit: 'none', edge: 40, duration: 820, distance: 72 });
export const defaultLighting = (): Lighting => ({ exposure: 1, ambient: 0.35, keyIntensity: 2.2, keyColor: '#ffffff', keyAngle: 35, rimIntensity: 1.6, rimColor: '#b9a5ff', fillIntensity: 0.6, envIntensity: 0.7, toneMapping: 'aces', shadow: 0.6, envStyle: 'studio', bloom: 0.35, floor: 0.7 });
export const emptyLayout = (): Layout => ({
  mobile: emptyGeo(), motion: { mouse: false, scroll: true }, works: { items: null }, pricing: { items: null }, cosmos: { comets: defaultComets() },
  elements: {}, character: {}, character3d: {}, fade: {}, docs: { cv: '', portfolio: '' },
  hero2d: { media: {}, fx: {}, auto: {}, script: { ts: '', js: '' } },
  hero3d: { modelUrl: '', hidden: [], doubleSided: false, files: {}, parts: {}, animations: [], bindings: [{ trigger: 'idle', animation: '', loop: 'repeat' }], lighting: defaultLighting(), materials: {}, render: 'lit', lookAt: { enabled: true, strength: 0.6 }, script: { ts: '', js: '' } },
});
/** Fills any gaps so older saved rows keep working. */
export function normalizeLayout(raw: any): Layout {
  const base = emptyLayout();
  const l = raw && typeof raw === 'object' ? raw : {};
  const m = l.mobile && typeof l.mobile === 'object' ? l.mobile : {};
  return {
    mobile: { elements: m.elements ?? {}, character: m.character ?? {}, character3d: m.character3d ?? {}, fade: m.fade && typeof m.fade === 'object' ? m.fade : {} },
    motion: { mouse: l.motion?.mouse === true, scroll: l.motion?.scroll !== false },
    works: { items: Array.isArray(l.works?.items) ? l.works.items : null }, pricing: { items: Array.isArray(l.pricing?.items) ? l.pricing.items : null },
    cosmos: { comets: { ...defaultComets(), ...(l.cosmos?.comets ?? {}) } },
    elements: l.elements ?? {}, character: l.character ?? {}, character3d: l.character3d ?? {}, fade: l.fade && typeof l.fade === 'object' ? l.fade : {},
    docs: { cv: typeof l.docs?.cv === 'string' ? l.docs.cv : '', portfolio: typeof l.docs?.portfolio === 'string' ? l.docs.portfolio : '' },
    hero2d: { media: l.hero2d?.media ?? {}, fx: l.hero2d?.fx ?? {}, auto: l.hero2d?.auto ?? {}, script: { ts: l.hero2d?.script?.ts ?? '', js: l.hero2d?.script?.js ?? '' } },
    hero3d: {
      ...base.hero3d, ...(l.hero3d ?? {}),
      lighting: { ...base.hero3d.lighting, ...(l.hero3d?.lighting ?? {}) },
      lookAt: { ...base.hero3d.lookAt, ...(l.hero3d?.lookAt ?? {}) },
      script: { ts: l.hero3d?.script?.ts ?? '', js: l.hero3d?.script?.js ?? '' },
      hidden: Array.isArray(l.hero3d?.hidden) ? l.hero3d.hidden.filter((x: unknown) => typeof x === 'string') : [], doubleSided: l.hero3d?.doubleSided === true,
      files: l.hero3d?.files && typeof l.hero3d.files === 'object' ? l.hero3d.files : {},
      parts: l.hero3d?.parts && typeof l.hero3d.parts === 'object' ? l.hero3d.parts : {},
      animations: l.hero3d?.animations ?? [], bindings: l.hero3d?.bindings ?? base.hero3d.bindings, materials: l.hero3d?.materials ?? {},
    },
  };
}

/** Which placement map the editor / page is using right now: the 3D frame or the 2D picture. */
export const placementKey = (): 'character' | 'character3d' => (document.querySelector<HTMLElement>('[data-character-stage]')?.dataset.characterMode === '3d' ? 'character3d' : 'character');
