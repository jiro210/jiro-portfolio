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
export type MediaItem = { url: string; type: 'image' | 'video'; label?: string };
export type Anim = { name: string; url?: string; loop: 'repeat' | 'once' | 'pingpong' };
export type Binding = { trigger: string; animation: string; loop?: 'repeat' | 'once' | 'pingpong' };
export type Lighting = {
  exposure: number; ambient: number; keyIntensity: number; keyColor: string; keyAngle: number;
  rimIntensity: number; rimColor: string; fillIntensity: number; envIntensity: number; toneMapping: 'aces' | 'neutral' | 'none';
};
export type MatOverride = { color?: string; roughness?: number; metalness?: number; emissive?: string; emissiveIntensity?: number; opacity?: number; textures?: Record<string, string> };
export type Layout = {
  elements: Record<string, ElOverride>;
  character: Record<string, { x?: number; y?: number; scale?: number; rot?: number }>;
  hero2d: { media: Record<string, MediaItem[]>; fx: Record<string, Fx>; script: { ts: string; js: string } };
  hero3d: { modelUrl: string; animations: Anim[]; bindings: Binding[]; lighting: Lighting; materials: Record<string, MatOverride>; render: string; lookAt: { enabled: boolean; strength: number }; script: { ts: string; js: string } };
};

export const SECTIONS: { id: string; label: string }[] = [
  { id: 'hero', label: 'Home' }, { id: 'works', label: 'Works' }, { id: 'services', label: 'Pricing' }, { id: 'character', label: 'About' }, { id: 'contact', label: 'Contact' },
];
export const defaultFx = (): Fx => ({ enter: 'fade', exit: 'fade', edge: 40, duration: 820, distance: 72 });
export const defaultLighting = (): Lighting => ({ exposure: 1, ambient: 0.35, keyIntensity: 2.2, keyColor: '#ffffff', keyAngle: 35, rimIntensity: 1.6, rimColor: '#b9a5ff', fillIntensity: 0.6, envIntensity: 0.7, toneMapping: 'aces' });
export const emptyLayout = (): Layout => ({
  elements: {}, character: {},
  hero2d: { media: {}, fx: {}, script: { ts: '', js: '' } },
  hero3d: { modelUrl: '', animations: [], bindings: [{ trigger: 'idle', animation: '', loop: 'repeat' }], lighting: defaultLighting(), materials: {}, render: 'lit', lookAt: { enabled: true, strength: 0.6 }, script: { ts: '', js: '' } },
});
/** Fills any gaps so older saved rows keep working. */
export function normalizeLayout(raw: any): Layout {
  const base = emptyLayout();
  const l = raw && typeof raw === 'object' ? raw : {};
  return {
    elements: l.elements ?? {}, character: l.character ?? {},
    hero2d: { media: l.hero2d?.media ?? {}, fx: l.hero2d?.fx ?? {}, script: { ts: l.hero2d?.script?.ts ?? '', js: l.hero2d?.script?.js ?? '' } },
    hero3d: {
      ...base.hero3d, ...(l.hero3d ?? {}),
      lighting: { ...base.hero3d.lighting, ...(l.hero3d?.lighting ?? {}) },
      lookAt: { ...base.hero3d.lookAt, ...(l.hero3d?.lookAt ?? {}) },
      script: { ts: l.hero3d?.script?.ts ?? '', js: l.hero3d?.script?.js ?? '' },
      animations: l.hero3d?.animations ?? [], bindings: l.hero3d?.bindings ?? base.hero3d.bindings, materials: l.hero3d?.materials ?? {},
    },
  };
}
