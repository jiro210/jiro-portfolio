/**
 * 2D character, Vtuber style. Every page owns its own character layer. The layers are fixed on screen (they do not slide
 * with the scroll); a layer fades in while its page covers the screen and fades out as the page leaves.
 * Each layer breathes and sways a little (pure CSS transform animation).
 */
import { isCosmicMotionReduced } from './cosmic-motion';
import { pickVideo } from './video-lite';
import { geoOf, isDesktop, SECTIONS, SECTION_IDS, type Layout, type MediaItem } from '../lib/layout';
import { mountPortraitRig } from './portrait-rig';
import { createKeyedVideo } from '../lib/chroma';
import { quality } from './quality';
import { shapeMask, isShape } from '../lib/shape-mask';

type Slot = { layer: HTMLElement; body: HTMLElement; idle: HTMLElement; el?: HTMLElement; url: string; sig?: string; item?: MediaItem; edge?: number; shape?: string; fitW?: number };
type FxLike = { enter: string; exit: string; duration: number; distance: number };
const slots: Record<string, Slot> = {};
let wrap: HTMLElement | null = null;
let cfg: Layout | null = null;
let rigKey = '';
let unmountRig: (() => void) | undefined;
const reduced = isCosmicMotionReduced();
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const CURVES = { smooth: (t: number) => t * t * (3 - 2 * t), linear: (t: number) => t, late: (t: number) => t * t * t } as Record<string, (t: number) => number>;

export function mountCharacterLayers(stage: HTMLElement) {
  wrap = stage.querySelector<HTMLElement>('[data-char-layers]');
  if (!wrap) return;
  for (const s of SECTIONS) {
    const layer = document.createElement('div'); layer.className = 'char-layer'; layer.dataset.layer = s.id; layer.hidden = true;
    const body = document.createElement('div'); body.className = 'char-layer__body';
    const idle = document.createElement('div'); idle.className = 'char-layer__idle';
    body.append(idle); layer.append(body); wrap.append(layer);
    slots[s.id] = { layer, body, idle, url: '' };
  }
  const scene = () => document.documentElement.dataset.scene || 'hero';
  const syncScene = () => { stage.dataset.characterSection = scene(); applyStageVars(); };
  new MutationObserver(syncScene).observe(document.documentElement, { attributes: true, attributeFilter: ['data-scene'] });
  syncScene();

  // gentle pointer parallax (only when the owner turned "follow the mouse" on)
  addEventListener('pointermove', (e) => {
    const on = (window as any).__charMotion?.mouse && !reduced && matchMedia('(pointer: fine)').matches;
    const x = on ? (e.clientX / innerWidth - 0.5) * 2 : 0, y = on ? (e.clientY / innerHeight - 0.5) * 2 : 0;
    wrap!.style.setProperty('--look-x', x.toFixed(3)); wrap!.style.setProperty('--look-y', y.toFixed(3));
  }, { passive: true });

  let raf = 0;
  const update = () => {
    raf = 0;
    const vh = innerHeight;
    for (const s of SECTIONS) {
      const slot = slots[s.id];
      const sec = document.getElementById(SECTION_IDS[s.id] ?? s.id);
      if (!sec || (!slot.url && !(s.id === 'hero' && cfg?.hero2d.rig.body && cfg.hero2d.rig.head))) {
        slot.layer.hidden = true;
        { const v = vidOf(slot.el); if (v && !v.paused) v.pause(); }
        continue;
      }
      const r = sec.getBoundingClientRect();
      // The picture stays where it is (it does not slide with the scroll). It only fades in / out
      // according to how much of its page covers the screen, so two pages cross-fade.
      const cover = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0)) / Math.min(vh, Math.max(1, r.height));
      const edge = smooth(0.6, 0.92, cover);   // appears only once its page is clearly the one on screen
      const far = edge <= 0.002;
      slot.layer.hidden = far;
      if (far) { const v = vidOf(slot.el); v && !v.paused && v.pause(); continue; }
      slot.layer.style.translate = '';
      if (slot.el && slot.body.offsetWidth && slot.fitW !== slot.body.offsetWidth) { slot.fitW = slot.body.offsetWidth; restyle(slot); }
      // optional fade while the page scrolls away (set per page in the editor)
      const f = (cfg && (geoOf(cfg).fade?.[s.id] ?? (isDesktop() ? undefined : cfg.fade?.[s.id]))) || null;
      let o = 1;
      if (f?.on) {
        const p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height)));
        const from = f.from / 100, to = Math.max(from + 0.01, f.to / 100);
        o = 1 - (1 - f.min / 100) * (CURVES[f.ease] ?? CURVES.smooth)(Math.min(1, Math.max(0, (p - from) / (to - from))));
      }
      o *= edge;
      slot.layer.style.opacity = o < 0.999 ? o.toFixed(3) : '';
      { const v = vidOf(slot.el); if (v && v.paused) void v.play().catch(() => {}); }
    }
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(update); };
  addEventListener('scroll', kick, { passive: true });
  addEventListener('resize', () => { kick(); });
  window.addEventListener('portfolio:layout', kick);
  new MutationObserver(kick).observe(document.documentElement, { attributes: true, attributeFilter: ['data-scene'] });
  (window as any).__layersKick = kick;
  kick();
}

/** Keyframes of one effect: [away, resting]. Only the properties the effect uses are animated, so the picture keeps its glow filter. */
function pair(kind: string, sign: 1 | -1, d: number): Keyframe[] {
  const from: Keyframe = { opacity: 0 }, to: Keyframe = { opacity: 1 };
  if (kind === 'slide-up') { from.translate = `0 ${sign * d}px`; to.translate = '0 0'; }
  else if (kind === 'slide-left') { from.translate = `${sign * -d}px 0`; to.translate = '0 0'; }
  else if (kind === 'slide-right') { from.translate = `${sign * d}px 0`; to.translate = '0 0'; }
  else if (kind === 'zoom') { from.scale = String(sign > 0 ? 0.88 : 1.12); to.scale = '1'; }
  else if (kind === 'blur') { from.filter = 'blur(16px)'; to.filter = 'blur(0px)'; }
  return [from, to];
}
const arrive = (kind: string, d: number): Keyframe[] => pair(kind, 1, d);
const leave = (kind: string, d: number): Keyframe[] => pair(kind, -1, d).reverse();

/** The <video> behind an element (a keyed canvas carries its own). */
const vidOf = (e?: HTMLElement): HTMLVideoElement | undefined => (e instanceof HTMLVideoElement ? e : (e as any)?.video);

function makeMedia(item: MediaItem, id: string): HTMLElement {
  if (item.type === 'video' && item.key) {
    const c = createKeyedVideo(item.url, item.key, id === 'hero', quality().keyed); c.className = 'char-layer__media'; c.setAttribute('aria-hidden', 'true'); return c;
  }
  if (item.type === 'video') {
    const v = document.createElement('video');
    v.className = 'char-layer__media'; v.muted = true; v.loop = true; v.playsInline = true; v.preload = id === 'hero' ? 'metadata' : 'none'; v.src = pickVideo(item.url, item.lite);
    v.setAttribute('aria-hidden', 'true');
    return v;
  }
  const i = document.createElement('img');
  i.className = 'char-layer__media'; i.alt = ''; i.decoding = 'async'; i.draggable = false;
  if (id !== 'hero') i.loading = 'lazy';
  const limit = quality().image;
  if (!limit) { i.src = item.url; return i; }
  // HD / Full HD: the picture is scaled down once in the browser, so it uses less memory and draws faster
  void lighter(item.url, limit).then((u) => { i.src = u ?? item.url; });   // original only if it is already small or cannot be read
  return i;
}

const lightCache = new Map<string, Promise<string | null>>();
function lighter(url: string, limit: number): Promise<string | null> {
  const k = `${limit}|${url}`;
  let p = lightCache.get(k);
  if (!p) {
    p = (async () => {
      try {
        const blob = await (await fetch(url, { mode: 'cors' })).blob();
        const src = await createImageBitmap(blob);
        if (Math.max(src.width, src.height) <= limit) { src.close(); return null; }   // already small enough
        const sc = limit / Math.max(src.width, src.height);
        const small = await createImageBitmap(blob, { resizeWidth: Math.round(src.width * sc), resizeHeight: Math.round(src.height * sc), resizeQuality: 'high' });
        src.close();
        const c = document.createElement('canvas'); c.width = small.width; c.height = small.height;
        c.getContext('2d')!.drawImage(small, 0, 0); small.close();
        const out = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/webp', 0.92));
        return out ? URL.createObjectURL(out) : null;
      } catch { return null; }   // storage without CORS: keep the original
    })();
    lightCache.set(k, p);
  }
  return p;
}

/** The effect of one slot: its own settings win, then the page-wide default. */
function fxOf(item: MediaItem | undefined, id: string): FxLike {
  const page = ((window as any).__heroFx?.[id] ?? (window as any).__heroFx?.all ?? {}) as Partial<FxLike>;
  return { enter: 'none', exit: 'none', duration: 820, distance: 72, ...page, ...(item?.fx ?? {}) } as FxLike;
}
const EASE = 'cubic-bezier(.22,.8,.2,1)';
const previews = new WeakMap<Element, Animation[]>();

/** Show `item` in a page's layer. `animate` = old picture leaves with ITS "disappear", the new one arrives with ITS "appear". */
export function setLayerMedia(id: string, item: MediaItem | undefined, animate: boolean) {
  const slot = slots[id]; if (!slot) return;
  const url = item?.url ?? '';
  const sig = url + (item?.key ? JSON.stringify(item.key) : '') + (item?.lite ? JSON.stringify(item.lite) : '');
  if (sig === slot.sig) { slot.item = item; return; }
  slot.sig = sig;
  const old = slot.el, oldItem = slot.item;
  for (const a of previews.get(slot.idle) ?? []) a.cancel();
  if (old) for (const a of previews.get(old) ?? []) a.cancel();
  slot.url = url; slot.item = item;
  if (!item || !url) { old?.remove(); slot.el = undefined; slot.layer.hidden = true; (window as any).__layersKick?.(); return; }
  const next = makeMedia(item, id);
  slot.el = next;
  slot.idle.append(next);
  restyle(slot);
  const inFx = fxOf(item, id), outFx = fxOf(oldItem, id);
  const play = animate && !!old && !reduced && (inFx.enter !== 'none' || outFx.exit !== 'none');
  const finish = () => { old?.remove(); };
  if (!play) { finish(); (window as any).__layersKick?.(); return; }
  next.style.opacity = '0';
  const go = () => {
    next.style.opacity = '';
    if (inFx.enter !== 'none') {
      const dur = Math.max(160, inFx.duration);
      next.animate(arrive(inFx.enter, inFx.distance), { duration: dur * 0.75, delay: dur * 0.2, easing: EASE, fill: 'backwards' });
    }
    if (old) {
      const dur = Math.max(160, outFx.duration);
      if (outFx.exit === 'none') old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: Math.max(160, inFx.duration) * 0.5, easing: EASE, fill: 'forwards' }).onfinish = finish;
      else old.animate(leave(outFx.exit, outFx.distance), { duration: dur * 0.65, easing: EASE, fill: 'forwards' }).onfinish = finish;
    }
  };
  if (next instanceof HTMLImageElement && next.decode) next.decode().then(go, go); else go();
  (window as any).__layersKick?.();
}

/** Editor: replay a slot's own effect on the picture that is showing right now. mode 'enter' = appear, 'exit' = disappear then come back. */
export function previewLayer(id: string, fx: FxLike, mode: 'enter' | 'exit') {
  const slot = slots[id]; const el = slot?.el; if (!slot || !el || reduced) return;
  for (const a of previews.get(el) ?? []) a.cancel();
  const list: Animation[] = []; previews.set(el, list);
  const dur = Math.max(160, fx.duration);
  const enter = (kind: string) => { list.push(el.animate(arrive(kind, fx.distance), { duration: dur * 0.75, easing: EASE, fill: 'backwards' })); };
  if (mode === 'enter') { enter(fx.enter === 'none' ? 'fade' : fx.enter); return; }
  const out = el.animate(leave(fx.exit === 'none' ? 'fade' : fx.exit, fx.distance), { duration: dur * 0.65, easing: EASE, fill: 'forwards' });
  list.push(out);
  out.onfinish = () => { out.cancel(); enter(fx.enter === 'none' ? 'fade' : fx.enter); };
}

/** Natural width / height of whatever is showing (picture, video or keyed video), once known. */
function aspectOf(e: HTMLElement): number {
  if (e instanceof HTMLImageElement) return e.naturalWidth && e.naturalHeight ? e.naturalWidth / e.naturalHeight : 0;
  const v = vidOf(e);
  if (v && v.videoWidth) return v.videoWidth / v.videoHeight;
  if (e instanceof HTMLCanvasElement && e.width > 1 && e.height > 1) return e.width / e.height;
  return 0;
}

/** Fit the picture's box to ITS OWN aspect ratio (as large as the frame allows, bottom-centred) and build the edge mask for exactly that box. */
function restyle(slot: Slot) {
  const e = slot.el; if (!e) return;
  const ar = aspectOf(e), bw = slot.body.offsetWidth, bh = slot.body.offsetHeight;
  if (ar && bw && bh) {
    const w = Math.min(bw, bh * ar), h = w / ar;
    Object.assign(e.style, { position: 'absolute', inset: 'auto auto 0 auto', left: `${(bw - w) / 2}px`, width: `${w}px`, height: `${h}px`, objectFit: 'fill' });
  }
  const shape = isShape(slot.shape) ? slot.shape : 'classic';
  e.dataset.shape = shape;
  if (shape !== 'classic' && shape !== 'none') e.style.setProperty('--shape-mask', shapeMask(shape, ar || 0.6, slot.edge ?? 40));
  if (!(e as any).__arWatch) {
    (e as any).__arWatch = true;
    for (const ev of ['load', 'loadedmetadata', 'sizechange']) e.addEventListener(ev, () => restyle(slot));
  }
}
let resizeRaf = 0;
addEventListener('resize', () => { cancelAnimationFrame(resizeRaf); resizeRaf = requestAnimationFrame(() => { for (const s of Object.values(slots)) restyle(s); }); });

/** Soft edge (0–100) and outline shape of one page's picture; the stylesheet / mask builder do the rest. */
export function setLayerEdge(id: string, edge: number, shape = 'classic') {
  const slot = slots[id]; if (!slot) return;
  const e = Math.max(0, Math.min(100, edge));
  slot.body.style.setProperty('--edge', String(e));
  if (slot.edge === e && slot.shape === shape) return;
  slot.edge = e; slot.shape = shape; restyle(slot);
}

/** Position / scale / rotation / crop of every page's character (desktop and phone layouts are separate). */
export function applyLayerVars(layout: Layout) {
  cfg = layout;
  const rig = layout.hero2d.rig;
  const nextRigKey = JSON.stringify(rig);
  if (slots.hero && rigKey !== nextRigKey) {
    unmountRig?.();
    unmountRig = rig.body && rig.head ? mountPortraitRig(slots.hero.idle, rig) : undefined;
    rigKey = nextRigKey;
  }
  const g = geoOf(layout);
  for (const s of SECTIONS) {
    const slot = slots[s.id]; if (!slot) continue;
    const c = g.character[s.id] ?? {};
    const st = slot.layer.style;
    st.setProperty('--ed-x', `${c.x ?? 0}px`); st.setProperty('--ed-y', `${c.y ?? 0}px`);
    st.setProperty('--ed-s', String(c.scale ?? 1)); st.setProperty('--ed-r', `${c.rot ?? 0}deg`);
    for (const k of ['t', 'r', 'b', 'l'] as const) st.setProperty(`--crop-${k}`, `${Math.min(90, Math.max(0, c.crop?.[k] ?? 0))}%`);
  }
  const m = layout.motion;
  document.documentElement.dataset.vtuber = m.breathe === false || reduced ? 'off' : 'on';
  document.documentElement.style.setProperty('--vt', String(m.strength ?? 1));
  applyStageVars();
  (window as any).__layersKick?.();
}

/** The glow rings / floor / dust behind are independent of the character: nothing of the character's placement is applied to them. */
function applyStageVars() { /* intentionally empty */ }

/** The element that currently shows the character (for the editor selection box and effect preview). */
export const currentBody = (): HTMLElement | null => slots[document.documentElement.dataset.scene ?? 'hero']?.body ?? null;
export const hasMedia = (id: string) => !!slots[id]?.url;
