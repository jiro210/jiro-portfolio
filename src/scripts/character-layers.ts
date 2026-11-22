/**
 * 2D character, Vtuber style. Every page owns its own character layer, so the character is part of the page:
 * it slides in with the page from below, stays settled while the page covers the screen, and slides out upward with it —
 * no fade-out / fade-in swap any more. Each layer breathes and sways a little (pure CSS transform animation).
 */
import { geoOf, isDesktop, SECTIONS, SECTION_IDS, type Layout, type MediaItem } from '../lib/layout';
import { mountPortraitRig } from './portrait-rig';

type Slot = { layer: HTMLElement; body: HTMLElement; idle: HTMLElement; el?: HTMLElement; url: string };
const slots: Record<string, Slot> = {};
let wrap: HTMLElement | null = null;
let cfg: Layout | null = null;
let rigKey = '';
let unmountRig: (() => void) | undefined;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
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
    const vh = innerHeight, m = 0.1 * vh;
    const remain = Math.max(0, document.documentElement.scrollHeight - vh - scrollY);
    for (const s of SECTIONS) {
      const slot = slots[s.id];
      const sec = document.getElementById(SECTION_IDS[s.id] ?? s.id);
      if (!sec || (!slot.url && !(s.id === 'hero' && cfg?.hero2d.rig.body && cfg.hero2d.rig.head))) {
        slot.layer.hidden = true;
        if (slot.el instanceof HTMLVideoElement && !slot.el.paused) slot.el.pause();
        continue;
      }
      const r = sec.getBoundingClientRect(), last = s.id === 'contact';
      let dy = 0;
      if (r.top > m) dy = last ? Math.min(r.top - m, remain) : r.top - m;   // arriving: rides up with the page
      else if (r.bottom < vh - m && !last) dy = r.bottom - (vh - m);        // leaving: rides away with the page
      // glide: ride at 80 % of the page speed and ease in/out, so the picture never pops in or out at the screen edge
      const ad = Math.abs(dy);
      const edge = 1 - smooth(0.04 * vh, 0.78 * vh, ad);
      const far = edge <= 0.002;
      slot.layer.hidden = far;
      if (far) { slot.el instanceof HTMLVideoElement && !slot.el.paused && slot.el.pause(); continue; }
      slot.layer.style.translate = dy ? `0 ${(dy * 0.8).toFixed(1)}px` : '';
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
      if (slot.el instanceof HTMLVideoElement && slot.el.paused) void slot.el.play().catch(() => {});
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

/** Keyframes of one effect, relative to the picture's resting place. */
function away(kind: string, sign: 1 | -1, d: number): Keyframe {
  const k: Keyframe = { opacity: 0 };
  if (kind === 'slide-up') k.translate = `0 ${sign * d}px`;
  else if (kind === 'slide-left') k.translate = `${sign * -d}px 0`;
  else if (kind === 'slide-right') k.translate = `${sign * d}px 0`;
  else if (kind === 'zoom') k.scale = String(sign > 0 ? 0.88 : 1.12);
  else if (kind === 'blur') k.filter = 'blur(16px)';
  return k;
}
const REST: Keyframe = { opacity: 1, translate: '0 0', scale: '1', filter: 'blur(0px)' };

function makeMedia(item: MediaItem, id: string): HTMLElement {
  if (item.type === 'video') {
    const v = document.createElement('video');
    v.className = 'char-layer__media'; v.muted = true; v.loop = true; v.playsInline = true; v.preload = id === 'hero' ? 'metadata' : 'none'; v.src = item.url;
    v.setAttribute('aria-hidden', 'true');
    return v;
  }
  const i = document.createElement('img');
  i.className = 'char-layer__media'; i.src = item.url; i.alt = ''; i.decoding = 'async'; i.draggable = false;
  if (id !== 'hero') i.loading = 'lazy';
  return i;
}

/** Show `item` in a page's layer. `animate` = use that slot's own appear/disappear effect. */
export function setLayerMedia(id: string, item: MediaItem | undefined, animate: boolean) {
  const slot = slots[id]; if (!slot) return;
  const url = item?.url ?? '';
  if (url === slot.url) return;
  const old = slot.el;
  slot.url = url;
  if (!item || !url) { old?.remove(); slot.el = undefined; slot.layer.hidden = true; (window as any).__layersKick?.(); return; }
  const next = makeMedia(item, id);
  slot.el = next;
  slot.idle.append(next);
  const fx = ((window as any).__heroFx?.[id] ?? (window as any).__heroFx?.all) as { enter: string; exit: string; duration: number; distance: number } | undefined;
  const play = animate && !!old && !!fx && !reduced && (fx.enter !== 'none' || fx.exit !== 'none');
  const finish = () => { old?.remove(); };
  if (!play) { finish(); (window as any).__layersKick?.(); return; }
  const dur = Math.max(160, fx!.duration), ease = 'cubic-bezier(.22,.8,.2,1)';
  next.style.opacity = '0';
  const go = () => {
    next.style.opacity = '';
    if (fx!.enter !== 'none') next.animate([away(fx!.enter, 1, fx!.distance), REST], { duration: dur * 0.7, delay: dur * 0.15, easing: ease, fill: 'backwards' });
    if (old) {
      if (fx!.exit === 'none') { old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur * 0.5, easing: ease, fill: 'forwards' }).onfinish = finish; }
      else old.animate([REST, away(fx!.exit, -1, fx!.distance)], { duration: dur * 0.6, easing: ease, fill: 'forwards' }).onfinish = finish;
    }
  };
  if (next instanceof HTMLImageElement && next.decode) next.decode().then(go, go); else go();
  (window as any).__layersKick?.();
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
