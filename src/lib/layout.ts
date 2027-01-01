import { normalizeUrl } from './url';
import { normalizeGalleryFrames, type GalleryGeometry } from './gallery-geometry';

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
  shape?: string;    // outline of the picture: classic | rect | rounded | ellipse | arch | diamond | hexagon | blob | none
  duration: number;  // ms
  distance: number;  // px for slide effects
};
export type ItemFx = Pick<Fx, 'enter' | 'exit' | 'duration' | 'distance'>;
/** One 2D slot: picture or video, with its own transition (how it appears / disappears). */
import type { Lite } from '../scripts/video-lite';
export type MediaItem = { url: string; type: 'image' | 'video'; label?: string; lite?: Lite; fx?: Partial<ItemFx>; key?: { color: string; tol: number; soft: number } };
export type Crop = { t: number; r: number; b: number; l: number };   // percent cut from each edge of the frame
export type Placement = { x?: number; y?: number; scale?: number; rot?: number; crop?: Partial<Crop> };
/** Character fades out while this page scrolls away: percentages of the page scrolled. */
export type Fade = { on: boolean; from: number; to: number; min: number; ease: 'smooth' | 'linear' | 'late' };
export const defaultFade = (): Fade => ({ on: false, from: 20, to: 70, min: 0, ease: 'smooth' });
export const SECTION_IDS: Record<string, string> = { hero: 'hero', works: 'selected-work', services: 'services', character: 'character', contact: 'contact', skills: 'skills', gallery: 'gallery' };
export type WorkItem = { title: string; category: string; description: string; image: string; video: string; links: { label: string; url: string }[]; collections?: string[];
  gallery?: { titleVi?: string; descriptionVi?: string; cropX?: number; cropY?: number; locked?: boolean; uploadedAt?: number; manualOrder?: boolean;
    /** Size in grid cells (desktop 8×4 per page). Bigger pictures push the following ones along, even onto the next page. */
    span?: { w: number; h: number };
    /** 1–4: zoom of the picture inside its frame (older crop). */
    zoom?: number;
    /** Percent trimmed from each edge of the picture (drag its border in the editor). */
    edgeCrop?: { t: number; r: number; b: number; l: number };
    /** Where a locked picture stays, per device. */
    pin?: { desktop?: { page: number; x: number; y: number }; mobile?: { page: number; x: number; y: number } } };
};
/** A tool / app in the Skills section. `level` 0–100 draws the proficiency bar; empty = no bar (nothing is claimed). */
export type SkillItem = { id: string; name: string; category: string; categoryVi?: string; level: number | null; note?: string; noteVi?: string; icon?: string; pipeline?: string[]; proficiency?: 'Advanced' | 'Intermediate' | 'Basic' };
export type ChannelItem = { id: string; name: string; url: string; icon?: string; stat?: string };
export const PROFICIENCY = ['Advanced', 'Intermediate', 'Basic'] as const;
export const PIPELINE_GROUPS = ['Modeling / Sculpting', 'Retopo & UV', 'Texturing', 'Rigging', 'Real-time'] as const;
export const defaultSkills = (): SkillItem[] => [
  { id: 'blender', name: 'Blender', category: '3D modeling · animation · rendering', categoryVi: 'Dựng hình · animation · render', level: null },
  { id: 'mmd', name: 'MMD', category: 'Dance & motion video', categoryVi: 'Video vũ đạo & chuyển động', level: null },
];
/** One block of a project page (Behance / ArtStation style): pictures, videos and text in the order the artist placed them. */
export type ProjectBlock =
  | { type: 'image'; url: string; caption?: string }
  | { type: 'video'; url: string; poster?: string; caption?: string; lite?: Lite }
  | { type: 'text'; text: string; textVi?: string };
export const TITLE_FX = ['none', 'rise', 'fade', 'blur', 'letters', 'glow', 'reveal'] as const;
export type TitleFx = typeof TITLE_FX[number];
export const slugify = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'project';
export type Collection = { id: string; name: string };
export const GALLERY_COLLECTION_ID = 'illustration';

function galleryUploadTime(item: WorkItem): number {
  const legacy = typeof item.image === 'string' && /\/storage\/v1\/object\/public\/media\/gallery\/([a-z0-9]+)-/i.exec(item.image);
  const value = item.gallery?.uploadedAt ?? (legacy ? Number.parseInt(legacy[1], 36) : 0);
  return Number.isFinite(value) && value >= 1_500_000_000_000 && value < 4_000_000_000_000 ? value : 0;
}

/** Keep manually positioned and locked slots fixed when sorting automatic uploads. */
export function sortGalleryUploads(works: WorkItem[]): WorkItem[] {
  const slots = works.flatMap((item, index) => item?.collections?.includes(GALLERY_COLLECTION_ID)
    && !item.gallery?.locked && !item.gallery?.manualOrder ? [index] : []);
  const sorted = slots.map((index) => works[index]).sort((a, b) => galleryUploadTime(b) - galleryUploadTime(a));
  const reordered = [...works];
  slots.forEach((index, order) => { reordered[index] = sorted[order]; });
  return reordered;
}
export const defaultCollections = (): Collection[] => [{ id: 'video', name: 'Video' }, { id: 'addon', name: 'Addon' }, { id: GALLERY_COLLECTION_ID, name: 'Gallery' }];
function normalizeCollections(raw: unknown): Collection[] {
  if (!Array.isArray(raw)) return defaultCollections();
  const collections = raw.filter((item): item is Collection => item && typeof item.id === 'string' && typeof item.name === 'string');
  const gallery = { id: GALLERY_COLLECTION_ID, name: 'Gallery' };
  if (!collections.some((entry) => entry.id === gallery.id)) return [...collections, gallery];
  return collections.map((entry) => entry.id === gallery.id ? gallery : entry);
}
export type PriceItem = { id: string; name: string; nameVi: string; summary: string; summaryVi: string; price: string; priceVi: string; icon: number; href?: string; detail?: string; detailVi?: string };
export type CometCfg = { enabled: boolean; lifeMin: number; lifeMax: number; gapMin: number; gapMax: number; speed: number; tail: number; brightness: number; max: number };
export const defaultComets = (): CometCfg => ({ enabled: true, lifeMin: 7, lifeMax: 15, gapMin: 1, gapMax: 4, speed: 1, tail: 1.2, brightness: 1, max: 6 });
export type PortraitRig = { body: string; head: string; eyes: string; blink: string; neck: number };
export const emptyPortraitRig = (): PortraitRig => ({ body: '', head: '', eyes: '', blink: '', neck: 46 });
function normalizePortraitRig(raw: Partial<PortraitRig> | null): PortraitRig {
  const image = (value: unknown) => {
    const url = typeof value === 'string' ? normalizeUrl(value) : '';
    return url && !url.toLowerCase().startsWith('mailto:') ? url : '';
  };
  return {
    body: image(raw?.body), head: image(raw?.head), eyes: image(raw?.eyes), blink: image(raw?.blink),
    neck: typeof raw?.neck === 'number' && Number.isFinite(raw.neck) ? Math.min(90, Math.max(10, raw.neck)) : 46,
  };
}
/** One stage of the process slider (Concept → Sculpt → Wire → Clay → Texture → Final). A stage without a picture is simply skipped. */
export type BreakdownStep = { id: string; label: string; labelVi?: string; url: string };
export const defaultBreakdown = (): BreakdownStep[] => [
  { id: 'concept', label: 'Concept', labelVi: 'Ý tưởng', url: '' },
  { id: 'sculpt', label: 'Sculpt', labelVi: 'Điêu khắc', url: '' },
  { id: 'wire', label: 'Wire', labelVi: 'Lưới (wire)', url: '' },
  { id: 'clay', label: 'Clay', labelVi: 'Clay', url: '' },
  { id: 'texture', label: 'Texture', labelVi: 'Texture', url: '' },
  { id: 'final', label: 'Final', labelVi: 'Hoàn thiện', url: '' },
];
/** Missing = the six standard stages with no pictures yet (the section stays hidden until at least two pictures exist). */
function normalizeBreakdown(raw: unknown): BreakdownStep[] {
  if (!Array.isArray(raw)) return defaultBreakdown();
  const used = new Set<string>();
  return raw.filter((x: any) => x && typeof x === 'object' && typeof x.label === 'string').slice(0, 10).map((x: any, i: number) => {
    let id = String(x.id ?? `step-${i}`).slice(0, 40);
    while (used.has(id)) id += '-2';
    used.add(id);
    return { id, label: String(x.label).slice(0, 40), labelVi: typeof x.labelVi === 'string' ? x.labelVi.slice(0, 40) : undefined, url: typeof x.url === 'string' ? x.url.trim().slice(0, 2048) : '' };
  });
}
export type CharMotion = { mouse: boolean; scroll: boolean; breathe: boolean; strength: number; pageSpeed?: number };   // pageSpeed: 0.5–2.5×, speed of the page-to-page glide
/** Everything that depends on the screen: position / size / visibility of elements, the character's placement, camera and fade. */
export type Geo = { elements: Record<string, ElOverride>; character: Record<string, Placement>; fade: Record<string, Fade> };
export const emptyGeo = (): Geo => ({ elements: {}, character: {}, fade: {} });
import { defaultJourney, normalizeJourney, type Journey } from './journey';
import { DEFAULT_SHADING, normalizeShading, type Shading } from './shading';
export type { Journey };
export type IntroFrame = { x: number; y: number; z: number };   // where the video sits in the screen (percent) and how far it is zoomed
export type IntroConfig = { /** Story 3D (/world) có hiện cho khách không. */ story: boolean; enabled: boolean; loop: string; reveal: string; pc: IntroFrame; mobile: IntroFrame; logo: boolean; logoText: string; font: 'serif' | 'sans' | 'mono'; logoScale: number; meter: 'both' | 'number' | 'line' | 'none' };
export const defaultIntro = (): IntroConfig => ({ story: false, enabled: true, loop: '', reveal: '', pc: { x: 50, y: 50, z: 1 }, mobile: { x: 50, y: 50, z: 1 }, logo: true, logoText: 'JIRO', font: 'serif', logoScale: 1, meter: 'both' });

export type Layout = {
  mobile: Geo;                     // the phone layout (screens < 900 px wide); the fields below are the desktop layout
  motion: CharMotion;              // does the character react to the mouse / wave while scrolling? (default: stands still)
  skills: { items: SkillItem[] | null; pipelineOptions?: string[] };   // null = built-in starter list
  channels: { items: ChannelItem[] | null; linktree?: string };   // null = the list in src/data/hire.ts
  works: { items: WorkItem[] | null; collections: Collection[] };      // null = not customised yet (legacy `works` setting / samples are used)
  pricing: { items: PriceItem[] | null };   // null = built-in four service cards
  cosmos: { comets: CometCfg };
  audio: { src: string; volume: number };
  intro: IntroConfig;
  shading: Shading;   // look of the planets: bloom, contrast, glow, detail
  journey: Journey;   // opening screen: a looping video while the site loads, then a reveal video that dissolves into the page
  galleryLayout: 'mosaic' | 'grid' | 'wide';
  galleryFrames: GalleryGeometry;
  elements: Record<string, ElOverride>;
  character: Record<string, Placement>;     // 2D picture / video placement per page
  fade: Record<string, Fade>;
  docs: { cv: string; portfolio: string };   // uploaded PDF / image URLs shown by the About buttons
  breakdown: { items: BreakdownStep[] };   // the process slider on Home
  hero2d: { rig: PortraitRig; media: Record<string, MediaItem[]>; fx: Record<string, Fx>; auto: Record<string, number>; script: { ts: string; js: string } };
};

export const isDesktop = () => window.innerWidth >= 900;
/** The part of the layout that applies to this screen: the main fields on desktop, `mobile` on phones. */
export const geoOf = (l: Layout): Geo => (isDesktop() ? l : l.mobile);
export const SECTIONS: { id: string; label: string }[] = [
  { id: 'hero', label: 'Home' }, { id: 'works', label: 'Works' }, { id: 'services', label: 'Services' }, { id: 'character', label: 'About' }, { id: 'contact', label: 'Contact' },
];
export const defaultFx = (): Fx => ({ enter: 'none', exit: 'none', edge: 40, shape: 'classic', duration: 820, distance: 72 });
export const emptyLayout = (): Layout => ({
  mobile: emptyGeo(), motion: { mouse: false, scroll: true, breathe: true, strength: 1, pageSpeed: 1 }, skills: { items: null }, channels: { items: null }, works: { items: null, collections: defaultCollections() }, pricing: { items: null }, cosmos: { comets: defaultComets() },
  elements: {}, character: {}, fade: {}, docs: { cv: '', portfolio: '' }, breakdown: { items: defaultBreakdown() }, audio: { src: '', volume: .28 }, intro: defaultIntro(),
  shading: { ...DEFAULT_SHADING }, journey: defaultJourney(), galleryLayout: 'mosaic',
  galleryFrames: { desktop: {}, mobile: {} },
  hero2d: { rig: emptyPortraitRig(), media: {}, fx: {}, auto: {}, script: { ts: '', js: '' } },
});
/** Fills any gaps so older saved rows keep working. */
export function normalizeLayout(raw: any): Layout {
  const l = raw && typeof raw === 'object' ? raw : {};
  const m = l.mobile && typeof l.mobile === 'object' ? l.mobile : {};
  return {
    mobile: { elements: m.elements ?? {}, character: m.character ?? {}, fade: m.fade && typeof m.fade === 'object' ? m.fade : {} },
    motion: { mouse: l.motion?.mouse === true, scroll: l.motion?.scroll !== false, breathe: l.motion?.breathe !== false, strength: typeof l.motion?.strength === 'number' ? l.motion.strength : 1, pageSpeed: typeof l.motion?.pageSpeed === 'number' ? Math.min(2.5, Math.max(0.5, l.motion.pageSpeed)) : 1 },
    channels: {
      items: Array.isArray(l.channels?.items) ? l.channels.items.filter((x: any) => x && typeof x.name === 'string').slice(0, 16).map((x: any, i: number) => ({ id: String(x.id ?? `ch-${i}`), name: String(x.name).slice(0, 40), url: typeof x.url === 'string' ? x.url.slice(0, 2048) : '', icon: typeof x.icon === 'string' && x.icon ? x.icon.slice(0, 2048) : undefined, stat: typeof x.stat === 'string' && x.stat ? x.stat.slice(0, 40) : undefined })) : null,
      linktree: typeof l.channels?.linktree === 'string' ? l.channels.linktree.slice(0, 2048) : undefined,
    },
    skills: { items: Array.isArray(l.skills?.items) ? l.skills.items.filter((x: any) => x && typeof x.name === 'string').map((x: any, i: number) => ({ id: String(x.id ?? `skill-${i}`), name: String(x.name), category: String(x.category ?? ''), categoryVi: x.categoryVi ? String(x.categoryVi) : undefined, level: typeof x.level === 'number' ? Math.max(0, Math.min(100, x.level)) : null, note: x.note ? String(x.note) : undefined, noteVi: x.noteVi ? String(x.noteVi) : undefined, icon: typeof x.icon === 'string' ? x.icon : undefined, proficiency: (PROFICIENCY as readonly string[]).includes(x.proficiency) ? x.proficiency : undefined, pipeline: Array.isArray(x.pipeline) ? x.pipeline.filter((g: unknown) => typeof g === 'string' && g.trim()).map((g: string) => g.trim().slice(0, 40)).slice(0, 8) : undefined })) : null , pipelineOptions: Array.isArray(l.skills?.pipelineOptions) ? [...new Set<string>(l.skills.pipelineOptions.filter((g: unknown) => typeof g === 'string' && g.trim()).map((g: string) => g.trim().slice(0, 40)))].slice(0, 16) : [] },
    works: { items: Array.isArray(l.works?.items) ? sortGalleryUploads(l.works.items) : null, collections: normalizeCollections(l.works?.collections) }, pricing: { items: Array.isArray(l.pricing?.items) ? l.pricing.items : null },
    cosmos: { comets: { ...defaultComets(), ...(l.cosmos?.comets ?? {}) } },
    intro: normalizeIntro(l.intro),
    shading: normalizeShading(l.shading), journey: normalizeJourney(l.journey),
    audio: { src: typeof l.audio?.src === 'string' ? l.audio.src : '', volume: Number.isFinite(l.audio?.volume) ? Math.min(1, Math.max(0, l.audio.volume)) : .28 },
    galleryLayout: l.galleryLayout === 'grid' || l.galleryLayout === 'wide' ? l.galleryLayout : 'mosaic',
    galleryFrames: { desktop: normalizeGalleryFrames(l.galleryFrames?.desktop), mobile: normalizeGalleryFrames(l.galleryFrames?.mobile) },
    elements: l.elements ?? {}, character: l.character ?? {}, fade: l.fade && typeof l.fade === 'object' ? l.fade : {},
    docs: { cv: typeof l.docs?.cv === 'string' ? l.docs.cv : '', portfolio: typeof l.docs?.portfolio === 'string' ? l.docs.portfolio : '' },
    breakdown: { items: normalizeBreakdown(l.breakdown?.items) },
    hero2d: { rig: normalizePortraitRig(l.hero2d?.rig), media: l.hero2d?.media ?? {}, fx: l.hero2d?.fx ?? {}, auto: l.hero2d?.auto ?? {}, script: { ts: l.hero2d?.script?.ts ?? '', js: l.hero2d?.script?.js ?? '' } },
  };
}


const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const frame = (f: Partial<IntroFrame> | undefined): IntroFrame => ({ x: num(f?.x, 0, 100, 50), y: num(f?.y, 0, 100, 50), z: num(f?.z, 1, 3, 1) });
export function normalizeIntro(i: Partial<IntroConfig> | undefined): IntroConfig {
  const d = defaultIntro();
  return {
    enabled: i?.enabled !== false, story: i?.story === true, loop: typeof i?.loop === 'string' ? i.loop : '', reveal: typeof i?.reveal === 'string' ? i.reveal : '',
    pc: frame(i?.pc), mobile: frame(i?.mobile), logo: i?.logo !== false, logoText: typeof i?.logoText === 'string' && i.logoText.trim() ? i.logoText.slice(0, 24) : d.logoText,
    font: i?.font === 'sans' || i?.font === 'mono' ? i.font : 'serif', logoScale: num(i?.logoScale, .5, 1.8, 1),
    meter: i?.meter === 'number' || i?.meter === 'line' || i?.meter === 'none' ? i.meter : 'both',
  };
}
