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
  gallery?: { titleVi?: string; descriptionVi?: string; cropX?: number; cropY?: number; locked?: boolean; uploadedAt?: number; manualOrder?: boolean };
};
/** A tool / app in the Skills section. `level` 0–100 draws the proficiency bar; empty = no bar (nothing is claimed). */
export type SkillItem = { id: string; name: string; category: string; categoryVi?: string; level: number | null; note?: string; noteVi?: string; icon?: string };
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
export type ProjectItem = {
  id: string; slug: string;
  title: string; titleVi?: string; titleFx: TitleFx;
  summary: string; summaryVi?: string;
  cover: string; coverVideo?: string; coverVideoLite?: Lite;
  tags: string[]; category?: string; role?: string; software?: string[]; year?: number;
  blocks: ProjectBlock[];
  published: boolean;
};
export const slugify = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'project';
function normalizeProjects(raw: unknown): ProjectItem[] {
  if (!Array.isArray(raw)) return [];
  const used = new Set<string>();
  return raw.filter((x: any) => x && typeof x === 'object' && typeof x.title === 'string').map((x: any, i) => {
    let slug = slugify(String(x.slug || x.title)); if (slug === 'view') slug = 'view-project';
    while (used.has(slug)) slug += '-2';
    used.add(slug);
    const url = (v: unknown) => { const u = typeof v === 'string' ? normalizeUrl(v) : ''; return u && !u.toLowerCase().startsWith('mailto:') ? u : ''; };
    const lite = (v: any): Lite | undefined => { const o = { hd: url(v?.hd) || undefined, fhd: url(v?.fhd) || undefined }; return o.hd || o.fhd ? o : undefined; };
    const blocks: ProjectBlock[] = (Array.isArray(x.blocks) ? x.blocks : []).flatMap((b: any): ProjectBlock[] => {
      if (b?.type === 'text' && typeof b.text === 'string') return [{ type: 'text', text: b.text, textVi: typeof b.textVi === 'string' ? b.textVi : undefined }];
      if ((b?.type === 'image' || b?.type === 'video') && url(b.url)) return [b.type === 'image'
        ? { type: 'image', url: url(b.url), caption: typeof b.caption === 'string' ? b.caption : undefined }
        : { type: 'video', url: url(b.url), poster: url(b.poster) || undefined, caption: typeof b.caption === 'string' ? b.caption : undefined, lite: lite(b.lite) }];
      return [];
    });
    return {
      id: String(x.id ?? `project-${i}`), slug, title: String(x.title), titleVi: typeof x.titleVi === 'string' && x.titleVi ? x.titleVi : undefined,
      titleFx: (TITLE_FX as readonly string[]).includes(x.titleFx) ? x.titleFx : 'rise',
      summary: String(x.summary ?? ''), summaryVi: typeof x.summaryVi === 'string' && x.summaryVi ? x.summaryVi : undefined,
      cover: url(x.cover), coverVideo: url(x.coverVideo) || undefined, coverVideoLite: lite(x.coverVideoLite),
      tags: Array.isArray(x.tags) ? x.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 12) : [],
      category: typeof x.category === 'string' && x.category ? x.category : undefined, role: typeof x.role === 'string' && x.role ? x.role : undefined,
      software: Array.isArray(x.software) ? x.software.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 12) : undefined,
      year: typeof x.year === 'number' && Number.isFinite(x.year) ? x.year : undefined,
      blocks, published: x.published === true,
    };
  });
}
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
export type Layout = {
  mobile: Geo;                     // the phone layout (screens < 900 px wide); the fields below are the desktop layout
  motion: CharMotion;              // does the character react to the mouse / wave while scrolling? (default: stands still)
  skills: { items: SkillItem[] | null };   // null = built-in starter list
  projects: { items: ProjectItem[] };      // the Projects page: one story per character / product; only `published` ones are public
  works: { items: WorkItem[] | null; collections: Collection[] };      // null = not customised yet (legacy `works` setting / samples are used)
  pricing: { items: PriceItem[] | null };   // null = built-in four service cards
  cosmos: { comets: CometCfg };
  audio: { src: string; volume: number };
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
  mobile: emptyGeo(), motion: { mouse: false, scroll: true, breathe: true, strength: 1, pageSpeed: 1 }, skills: { items: null }, projects: { items: [] }, works: { items: null, collections: defaultCollections() }, pricing: { items: null }, cosmos: { comets: defaultComets() },
  elements: {}, character: {}, fade: {}, docs: { cv: '', portfolio: '' }, breakdown: { items: defaultBreakdown() }, audio: { src: '', volume: .28 }, galleryLayout: 'mosaic',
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
    skills: { items: Array.isArray(l.skills?.items) ? l.skills.items.filter((x: any) => x && typeof x.name === 'string').map((x: any, i: number) => ({ id: String(x.id ?? `skill-${i}`), name: String(x.name), category: String(x.category ?? ''), categoryVi: x.categoryVi ? String(x.categoryVi) : undefined, level: typeof x.level === 'number' ? Math.max(0, Math.min(100, x.level)) : null, note: x.note ? String(x.note) : undefined, noteVi: x.noteVi ? String(x.noteVi) : undefined, icon: typeof x.icon === 'string' ? x.icon : undefined })) : null },
    projects: { items: normalizeProjects(l.projects?.items) },
    works: { items: Array.isArray(l.works?.items) ? sortGalleryUploads(l.works.items) : null, collections: normalizeCollections(l.works?.collections) }, pricing: { items: Array.isArray(l.pricing?.items) ? l.pricing.items : null },
    cosmos: { comets: { ...defaultComets(), ...(l.cosmos?.comets ?? {}) } },
    audio: { src: typeof l.audio?.src === 'string' ? l.audio.src : '', volume: Number.isFinite(l.audio?.volume) ? Math.min(1, Math.max(0, l.audio.volume)) : .28 },
    galleryLayout: l.galleryLayout === 'grid' || l.galleryLayout === 'wide' ? l.galleryLayout : 'mosaic',
    galleryFrames: { desktop: normalizeGalleryFrames(l.galleryFrames?.desktop), mobile: normalizeGalleryFrames(l.galleryFrames?.mobile) },
    elements: l.elements ?? {}, character: l.character ?? {}, fade: l.fade && typeof l.fade === 'object' ? l.fade : {},
    docs: { cv: typeof l.docs?.cv === 'string' ? l.docs.cv : '', portfolio: typeof l.docs?.portfolio === 'string' ? l.docs.portfolio : '' },
    breakdown: { items: normalizeBreakdown(l.breakdown?.items) },
    hero2d: { rig: normalizePortraitRig(l.hero2d?.rig), media: l.hero2d?.media ?? {}, fx: l.hero2d?.fx ?? {}, auto: l.hero2d?.auto ?? {}, script: { ts: l.hero2d?.script?.ts ?? '', js: l.hero2d?.script?.js ?? '' } },
  };
}

