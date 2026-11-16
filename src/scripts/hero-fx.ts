/**
 * Hero 2D controller: per-section pictures or videos, enter/exit effects, soft edge,
 * and the owner's TypeScript script (compiled to JavaScript in the editor and stored with the layout).
 *
 * Script API (variable `hero`):
 *   hero.section            current section: hero | works | services | character | contact
 *   hero.scroll             page progress 0..1        hero.mouse {x,y}  -1..1       hero.idle  true after 10 s without input
 *   hero.media(section?)    list of { url, type, label }  for a section (default: current)
 *   hero.setMedia(i)        show item i of the current section (also accepts a url)
 *   hero.next() / hero.prev()
 *   hero.on(event, fn)      'section' | 'idle' | 'active' | 'scroll' | 'mouse' | 'click' | 'tick'
 *   hero.after(ms, fn) / hero.every(ms, fn)   timers that stop automatically when the script is replaced
 */
import { defaultFx, SECTIONS, type Layout, type MediaItem } from '../lib/layout';
import { fxFor, playTransition, type FxCfg } from '../lib/fx-anim';

type Handler = (...args: any[]) => void;
const imgKey = (section: string) => (section === 'character' ? 'about' : section);

export function createHeroFx() {
  const stage = document.querySelector<HTMLElement>('[data-character-stage]');
  let layout: Layout | null = null;
  let video: HTMLVideoElement | null = null;
  const chosen: Record<string, number | string> = {};
  const handlers: Record<string, Handler[]> = {};
  let timers: number[] = [];
  const state = { section: document.documentElement.dataset.scene ?? 'hero', scroll: 0, mouse: { x: 0, y: 0 }, idle: false };
  let lastInput = performance.now();

  const items = (section = state.section): MediaItem[] => layout?.hero2d.media[section] ?? [];
  const current = (section = state.section): MediaItem | undefined => {
    const list = items(section);
    const pick = chosen[section];
    if (typeof pick === 'string') return list.find((m) => m.url === pick) ?? { url: pick, type: /\.(mp4|webm|mov|m4v)(\?|$)/i.test(pick) ? 'video' : 'image' };
    return list[typeof pick === 'number' ? ((pick % list.length) + list.length) % list.length : 0];
  };

  const ensureVideo = () => {
    if (video || !stage) return video;
    video = document.createElement('video');
    video.className = 'character-stage__portrait character-stage__video is-hidden';
    video.muted = true; video.loop = true; video.playsInline = true; video.autoplay = true; video.preload = 'auto';
    video.setAttribute('aria-hidden', 'true');
    { const ref = stage.querySelector('.character-stage__model-pending'); ref!.parentNode!.insertBefore(video, ref); }
    return video;
  };

  /** Push the picture/video of every section to the 2D runtime; show the video layer when needed. */
  let animateNext = false;
  const push = () => {
    if (!layout || !stage) return;
    const urls: Record<string, string> = {};
    for (const id of Object.keys(layout.hero2d.media)) {
      const m = current(id);
      if (m?.type === 'image' && m.url) urls[imgKey(id)] = m.url;
    }
    window.dispatchEvent(new CustomEvent('portfolio:hero-images', { detail: { urls, animate: animateNext } }));
    animateNext = false;
    const m = current();
    if (m?.type === 'video' && m.url) {
      const v = ensureVideo()!;
      if (!v.src.endsWith(m.url.replace(/^.*\//, ''))) { v.src = m.url; void v.play().catch(() => {}); }
      v.classList.remove('is-hidden');
      stage.dataset.heroVideo = 'on';
    } else {
      video?.classList.add('is-hidden');
      delete stage.dataset.heroVideo;
    }
  };

  const applyFx = () => {
    if (!layout || !stage) return;
    const map: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(layout.hero2d.fx)) map[k] = { ...defaultFx(), ...v };
    // every picture / video slot brings its own transition; it wins over the page-wide default
    for (const s of SECTIONS) {
      const own = current(s.id)?.fx;
      if (own) map[s.id] = { ...defaultFx(), ...(layout.hero2d.fx[s.id] ?? layout.hero2d.fx.all ?? {}), ...own };
    }
    (window as unknown as { __heroFx?: unknown }).__heroFx = map;
    const fx = { ...defaultFx(), ...(layout.hero2d.fx[state.section] ?? layout.hero2d.fx.all ?? {}) };
    // soft edge: the larger the value, the earlier the picture starts to fade out toward its border
    stage.style.setProperty('--mask-in', `${Math.round(72 - Math.max(0, Math.min(100, fx.edge)) * 0.5)}%`);
  };

  const emit = (event: string, ...args: any[]) => { for (const fn of handlers[event] ?? []) { try { fn(...args); } catch (e) { console.warn('[hero script]', e); } } };

  /** The visitor-visible picture changed inside the same page: use that slot's own transition. */
  const change = () => { lastSwitch = performance.now(); animateNext = true; applyFx(); push(); };
  let lastSwitch = performance.now();
  const api = {
    get section() { return state.section; }, get scroll() { return state.scroll; }, get mouse() { return state.mouse; }, get idle() { return state.idle; },
    media: (section?: string) => items(section).map((m) => ({ ...m })),
    setMedia: (i: number | string) => { chosen[state.section] = i; change(); },
    next: () => { chosen[state.section] = (typeof chosen[state.section] === 'number' ? (chosen[state.section] as number) : 0) + 1; change(); },
    prev: () => { chosen[state.section] = (typeof chosen[state.section] === 'number' ? (chosen[state.section] as number) : 0) - 1; change(); },
    on: (event: string, fn: Handler) => { (handlers[event] ??= []).push(fn); },
    after: (ms: number, fn: Handler) => { timers.push(window.setTimeout(fn, ms)); },
    every: (ms: number, fn: Handler) => { timers.push(window.setInterval(fn, ms)); },
  };

  const runScript = () => {
    for (const k of Object.keys(handlers)) delete handlers[k];
    timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
    timers = [];
    const js = layout?.hero2d.script.js?.trim();
    if (!js) return;
    try { new Function('hero', js)(api); } catch (e) { console.warn('[hero script] failed to start:', e); }
  };

  /** The element that currently shows the character. The 2D pictures animate themselves in the character runtime. */
  const visible = (includePortrait: boolean): { el: HTMLElement; yBase: string } | null => {
    if (!stage) return null;
    if (stage.dataset.characterMode === '3d' && stage.dataset.model3d === 'ready') { const c = stage.querySelector<HTMLElement>('.character-stage__model'); if (c) return { el: c, yBase: '-50%' }; }
    if (stage.dataset.heroVideo === 'on' && video) return { el: video, yBase: '0px' };
    if (includePortrait) { const p = stage.querySelector<HTMLElement>('[data-character-portrait]:not(.is-hidden)'); if (p) return { el: p, yBase: '0px' }; }
    return null;
  };
  const preview = (fx?: Partial<FxCfg>) => {
    const t = visible(true); if (!t) return;
    playTransition(t.el, { ...defaultFx(), ...(fxFor(state.section) ?? {}), ...(fx ?? {}) }, { yBase: t.yBase });
  };

  const onScene = () => {
    const next = document.documentElement.dataset.scene ?? 'hero';
    if (next === state.section) return;
    state.section = next;
    lastSwitch = performance.now();
    applyFx();
    push();
    const t = visible(false); const fx = fxFor(next);
    if (t && fx) playTransition(t.el, fx, { yBase: t.yBase });
    emit('section', next);
  };
  new MutationObserver(onScene).observe(document.documentElement, { attributes: true, attributeFilter: ['data-scene'] });

  const touch = () => { lastInput = performance.now(); if (state.idle) { state.idle = false; emit('active'); } };
  window.addEventListener('pointermove', (e) => { state.mouse = { x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1 }; touch(); emit('mouse', state.mouse); }, { passive: true });
  window.addEventListener('pointerdown', (e) => { touch(); emit('click', { x: e.clientX, y: e.clientY }); }, { passive: true });
  window.addEventListener('keydown', touch, { passive: true });
  window.addEventListener('scroll', () => { touch(); state.scroll = scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight); emit('scroll', state.scroll); }, { passive: true });
  window.setInterval(() => { if (!state.idle && performance.now() - lastInput > 10000) { state.idle = true; emit('idle'); } emit('tick', performance.now()); }, 1000);

  // slideshow: a page with several slots can advance by itself (seconds set in the editor)
  window.setInterval(() => {
    const secs = layout?.hero2d.auto?.[state.section] ?? 0;
    if (secs > 0 && items().length > 1 && performance.now() - lastSwitch >= secs * 1000 && !document.hidden) api.next();
  }, 500);

  return {
    set(next: Layout, restartScript = true) {
      layout = next;
      applyFx();
      push();
      if (restartScript) runScript();
    },
    state, api, preview,
  };
}
