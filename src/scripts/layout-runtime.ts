/**
 * Loads the saved layout (site_settings.layout) and keeps every consumer in sync:
 * text/geometry overrides, hero 2D media + effects + script, and the live 3D character.
 * The visual editor talks to this object through `window.__layoutRuntime`.
 */
import { prefetchModel, saveModelHint } from '../lib/parts';
import { rest } from '../lib/supabase-public';
import { emptyLayout, geoOf, isDesktop, normalizeLayout, SECTION_IDS, type Layout } from '../lib/layout';
import { applyCharacterVars, applyLayout } from './layout-apply';
import { createHeroFx } from './hero-fx';
import { subscribeCharacterState } from './character-runtime';
import type { Character3D } from './character-3d';

export type LayoutRuntime = {
  layout: Layout;
  hero: ReturnType<typeof createHeroFx>;
  char3d: Character3D | null;
  set(next: Layout, opts?: { script?: boolean }): void;
  ready: Promise<void>;
  forceReload(): void;
};

const stage = () => document.querySelector<HTMLElement>('[data-character-stage]');

export function startLayoutRuntime(): LayoutRuntime {
  if (prefetchModel()) void import('./character-3d');   // warm the 3D code + model while the settings are still loading
  const hero = createHeroFx();
  let scriptJs = '';
  let modelUrl = '';
  let canvas: HTMLCanvasElement | null = null;
  let loading = false;
  let script3d = '';

  const rt: LayoutRuntime = {
    layout: emptyLayout(), hero, char3d: null,
    set(next, opts) {
      rt.layout = next;
      (window as any).__cosmosCfg = next.cosmos.comets;
      (window as any).__charMotion = next.motion;
      applyLayout(next);
      const js = next.hero2d.script.js;
      hero.set(next, opts?.script ?? js !== scriptJs);
      scriptJs = js;
      void sync3d();
    },
    ready: Promise.resolve(),
    forceReload() { modelUrl = ''; void sync3d(); },
  };
  (window as any).__layoutRuntime = rt;

  async function sync3d() {
    const h3 = rt.layout.hero3d;
    const st = stage();
    if (!st) return;
    if (!h3.modelUrl) { st.dataset.model3d = ''; return; }
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.className = 'character-stage__model';
      canvas.setAttribute('aria-hidden', 'true');
      { const ref = st.querySelector('.character-stage__model-pending'); ref!.parentNode!.insertBefore(canvas, ref); }
    }
    if (!rt.char3d && !loading) {
      loading = true;
      try {
        const { Character3D } = await import('./character-3d');
        rt.char3d = new Character3D(canvas, { pixelRatio: window.innerWidth < 800 ? 1.25 : 2 });
        wire3d(rt.char3d);
      } catch (e) { console.warn('[3D] WebGL unavailable', e); st.dataset.model3d = 'error'; loading = false; return; }
      loading = false;
    }
    const c = rt.char3d;
    if (!c) return;
    if (modelUrl !== h3.modelUrl) {
      modelUrl = h3.modelUrl;
      st.dataset.model3d = 'loading';
      try {
        const pending = st.querySelector<HTMLElement>('.character-stage__model-pending');
        const mb = (n: number) => `${Math.round(n / 1048576)} MB`;
        await c.load(h3.modelUrl, { files: h3.files, parts: h3.parts, onProgress: (l, t) => { if (pending) pending.dataset.pct = t ? `${Math.round((l / t) * 100)}%` : mb(l); } });
        if (pending) pending.dataset.pct = '';
        saveModelHint({ modelUrl: h3.modelUrl, files: h3.files, parts: h3.parts });
        await Promise.all(h3.animations.map((a) => c.loadAnimation(a)));
        st.dataset.model3d = 'ready';
        c.setHidden(h3.hidden); frame3d(true);
        c.start();
        (rt as any).runScript3d?.(); script3d = h3.script.js;
        fire('idle');
      } catch (e) { console.warn('[3D] model failed to load', e); st.dataset.model3d = 'error'; modelUrl = ''; }
    }
    if (st.dataset.model3d === 'ready') await Promise.all(h3.animations.filter((a) => a.url && !c.clips.has(a.name)).map((a) => c.loadAnimation(a)));
    c.setLighting(h3.lighting);
    c.look.enabled = h3.lookAt.enabled; c.look.strength = h3.lookAt.strength;
    if (script3d !== h3.script.js && st.dataset.model3d === 'ready') { script3d = h3.script.js; (rt as any).runScript3d?.(); }
    await c.applyMaterials(h3.materials, h3.doubleSided);
    c.setHidden(h3.hidden);
    c.setRender(h3.render as any);
    frame3d();
  }
  /** 3D camera framing for the page being viewed (zoom + focus height), eased by the viewer */
  function frame3d(instant = false) {
    const scene = document.documentElement.dataset.scene ?? 'hero';
    const p = geoOf(rt.layout).character3d[scene] ?? {}, d = isDesktop() ? {} : (rt.layout.character3d[scene] ?? {});   // phones fall back to the desktop camera until set
    rt.char3d?.setFrame(p.zoom ?? d.zoom ?? 1, p.focus ?? d.focus ?? 50, instant);
  }

  /** trigger → animation table + owner's script handlers */
  const handlers: Record<string, ((...a: any[]) => void)[]> = {};
  let loopOverride: Record<string, 'repeat' | 'once' | 'pingpong'> = {};
  function fire(trigger: string) {
    const c = rt.char3d;
    if (!c) return;
    const b = rt.layout.hero3d.bindings.find((x) => x.trigger === trigger && x.animation);
    if (b) c.play(b.animation, loopOverride[trigger] ?? b.loop ?? 'repeat');
    for (const fn of handlers[trigger] ?? []) { try { fn(); } catch (e) { console.warn('[3D script]', e); } }
  }
  (rt as any).fire = fire;
  (rt as any).frame3d = frame3d;

  function wire3d(c: Character3D) {
    let last = { section: '', idle: false, mode: '' };
    subscribeCharacterState((s) => {
      const follow = rt.layout.motion.mouse;
      c.look.x = follow ? s.lookAt.x : 0; c.look.y = follow ? s.lookAt.y : 0;
      if (!s.dragging) c.yaw = c.yaw; // yaw is user-driven only while dragging the turntable
      c.yaw = s.turntableYaw;
      if (s.section !== last.section) { last.section = s.section; fire(`section:${s.section}`); }
      if (s.idle !== last.idle) { last.idle = s.idle; fire(s.idle ? 'idle-after-10s' : 'active'); if (!s.idle) fire('idle'); }
      if (s.mode !== last.mode) { last.mode = s.mode; if (s.mode === '3d') c.start(); else c.pause(); fire(s.mode === '3d' ? 'enter-3d' : 'leave-3d'); }
    });
    window.addEventListener('pointerdown', () => fire('click'), { passive: true });
    // Script API for 3D: char.play(name, loop) / char.on(trigger, fn) / char.setLoop(trigger, loop)
    (rt as any).runScript3d = () => {
      for (const k of Object.keys(handlers)) delete handlers[k];
      loopOverride = {};
      const js = rt.layout.hero3d.script.js?.trim();
      if (!js) return;
      const api = {
        animations: () => [...c.clips.keys()],
        play: (name: string, loop: 'repeat' | 'once' | 'pingpong' = 'repeat') => c.play(name, loop),
        stop: () => c.stop(),
        on: (trigger: string, fn: () => void) => { (handlers[trigger] ??= []).push(fn); },
        setLoop: (trigger: string, loop: 'repeat' | 'once' | 'pingpong') => { loopOverride[trigger] = loop; },
        lookAt: (on: boolean, strength?: number) => { c.look.enabled = on; if (strength !== undefined) c.look.strength = strength; },
        get current() { return c.currentAnim; },
      };
      c.onFinished = () => fire('animation-end');
      try { new Function('char', js)(api); } catch (e) { console.warn('[3D script] failed to start', e); }
    };
  }

  rt.ready = (async () => {
    try {
      const rows = await rest<{ value: any }[]>('site_settings?key=eq.layout&select=value');
      rt.set(normalizeLayout(rows?.[0]?.value), { script: true });
    } catch { rt.set(emptyLayout()); }
  })();

  window.addEventListener('resize', () => applyLayout(rt.layout));
  new MutationObserver(() => { applyCharacterVars(rt.layout, document.documentElement.dataset.scene ?? 'hero'); (rt as any).frame3d?.(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-scene'] });
  // 2D and 3D keep separate placements: re-apply when the visitor switches mode
  const stageEl = document.querySelector<HTMLElement>('[data-character-stage]');
  let lastMode = stageEl?.dataset.characterMode;
  if (stageEl) new MutationObserver(() => { if (stageEl.dataset.characterMode !== lastMode) { lastMode = stageEl.dataset.characterMode; applyCharacterVars(rt.layout, document.documentElement.dataset.scene ?? 'hero'); } }).observe(stageEl, { attributes: true, attributeFilter: ['data-character-mode'] });

  // the character fades out while a page scrolls away (start / end / strength set per page in the editor)
  const CURVES = { smooth: (t: number) => t * t * (3 - 2 * t), linear: (t: number) => t, late: (t: number) => t * t * t };
  let fadeNow = 1, fadeRaf = 0;
  const fadeTarget = () => {
    const scene = document.documentElement.dataset.scene ?? 'hero';
    const f = geoOf(rt.layout).fade?.[scene] ?? (isDesktop() ? undefined : rt.layout.fade?.[scene]);
    const el = f?.on ? document.getElementById(SECTION_IDS[scene] ?? scene) : null;
    if (!f || !el) return 1;
    const r = el.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height)));
    const from = f.from / 100, to = Math.max(from + 0.01, f.to / 100);
    const t = Math.min(1, Math.max(0, (p - from) / (to - from)));
    return 1 - (1 - f.min / 100) * (CURVES[f.ease] ?? CURVES.smooth)(t);
  };
  const fadeTick = () => {
    fadeRaf = 0;
    const target = fadeTarget();
    fadeNow += (target - fadeNow) * 0.25;
    if (Math.abs(target - fadeNow) < 0.003) fadeNow = target;
    stageEl?.style.setProperty('--ed-fade', String(fadeNow));
    if (fadeNow !== target) fadeRaf = requestAnimationFrame(fadeTick);
  };
  const kickFade = () => { if (!fadeRaf) fadeRaf = requestAnimationFrame(fadeTick); };
  addEventListener('scroll', kickFade, { passive: true });
  window.addEventListener('portfolio:layout', () => { kickFade(); frame3d(); });
  new MutationObserver(kickFade).observe(document.documentElement, { attributes: true, attributeFilter: ['data-scene'] });
  let wasDesktop = isDesktop();   // crossing 900 px switches between the desktop and the phone layout
  addEventListener('resize', () => { if (isDesktop() !== wasDesktop) { wasDesktop = isDesktop(); applyLayout(rt.layout); } });
  return rt;
}
