/**
 * Model-independent interaction contract for the future Blender character.
 * The UI owns mode, gaze, idle, scroll and turntable input; a later GLB adapter
 * can map these values to named bones and animation clips without coupling the
 * rig to page components.
 */
import { fxFor, playTransition } from '../lib/fx-anim';

export type CharacterMode = '2d' | '3d';
export type CharacterAnimationSlot = 'idle' | 'idle-cross-arms' | 'resting-full-body' | 'scroll-full-body' | 'look-at-cursor';

export type CharacterState = {
  mode: CharacterMode;
  lookAt: { x: number; y: number };
  idle: boolean;
  animation: CharacterAnimationSlot;
  scrollProgress: number;
  section: string;
  visibility: number;
  turntableYaw: number;
  dragging: boolean;
};

export const characterSceneContract = {
  scene: 'characterScene',
  camera: 'characterCamera',
  anchor: 'characterAnchor',
  event: 'jiro:character-state',
  modeEvent: 'jiro:character-mode-change',
  storageKey: 'jiro-character-mode',
  idleAfterMs: 10_000,
} as const;

const { event: eventName, modeEvent, storageKey, idleAfterMs } = characterSceneContract;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function readMode(): CharacterMode {
  try {
    return window.localStorage.getItem(storageKey) === '3d' ? '3d' : '2d';
  } catch {
    return '2d';
  }
}

export function mountCharacterRuntime(stage: HTMLElement): () => void {
  let mode = readMode();
  let idle = false;
  let idleTimer = 0;
  let lookX = 0;
  let lookY = 0;
  let scrollProgress = 0;
  let section = 'hero';
  let turntableYaw = 0;
  let dragging = false;
  let dragPointer: number | undefined;
  let dragStartX = 0;
  let dragStartYaw = 0;
  let frame = 0;
  const turntable = document.querySelector<HTMLElement>('[data-character-turntable]');
  const portraits = [...stage.querySelectorAll<HTMLImageElement>('[data-character-portrait]')];
  const portrait = portraits[0];
  let activePortrait = 0;
  let pendingDir = 0;
  const sectionOrder = ['hero', 'works', 'services', 'about', 'character', 'contact'];
  let gazeIndex = -1;
  let gazeAt = 0;
  let gazeActive = false;
  const fileName = (url: string) => url.replace(/^.*\//, '');
  const showFrame = (url: string) => {
    if (!url) {
      // nothing imported for this page: show no picture at all
      for (const p of portraits) { for (const a of p.getAnimations()) { a.onfinish = null; a.oncancel = null; a.cancel(); } p.classList.add('is-hidden'); p.removeAttribute('src'); }
      stage.dataset.has2d = 'false'; pendingDir = 0;
      return;
    }
    stage.dataset.has2d = 'true';
    if (portraits.length < 2) {
      if (portrait && url && !portrait.src.endsWith(fileName(url))) portrait.src = url;
      return;
    }
    const current = portraits[activePortrait];
    if (current.src.endsWith(fileName(url))) {
      // Same picture across pages: play the effect chosen for it in the editor (none by default).
      const fxSame = pendingDir !== 0 ? fxFor(section) : undefined;
      current.classList.remove('is-hidden');
      if (fxSame && !reducedMotion) playTransition(current, fxSame, { sign: pendingDir > 0 ? 1 : -1 });
      pendingDir = 0;
      return;
    }
    const next = portraits[1 - activePortrait];
    next.src = url;
    // Section change → the old pose glides away sideways while softening, the new one drifts in.
    // Gaze/turntable swaps (dir 0) stay a quick, quiet cross-fade.
    const dir = pendingDir;
    pendingDir = 0;
    const swap = () => {
      // A quick second change must never leave a stale animation that hides the visible pose.
      for (const el of [next, current]) {
        for (const a of el.getAnimations()) { a.onfinish = null; a.oncancel = null; a.cancel(); }
      }
      next.classList.remove('is-hidden');
      current.classList.add('is-hidden');
      activePortrait = 1 - activePortrait;
      if (reducedMotion) return;
      const ease = 'cubic-bezier(.22,.8,.2,1)';
      // Effects chosen in the visual editor (per section, or "all"); defaults reproduce the built-in glide.
      const fxAll = (window as unknown as { __heroFx?: Record<string, { enter: string; exit: string; duration: number; distance: number }> }).__heroFx;
      const fx = dir !== 0 ? (fxAll?.[section] ?? fxAll?.all ?? { enter: 'none', exit: 'none', duration: 0, distance: 0 }) : undefined;
      const base = 'var(--ed-x, 0px)';
      const baseY = 'var(--ed-y, 0px)';
      const off = (x: number, y: number) => `calc(${base} + ${x}px) calc(${baseY} + ${y}px)`;
      const rest: Keyframe = { opacity: 1, translate: off(0, 0), scale: 'var(--ed-s, 1)', filter: 'blur(0px) saturate(.9)' };
      const away = (kind: string, sign: 1 | -1, d: number): Keyframe => {
        const k: Keyframe = { ...rest };
        if (kind === 'fade') k.opacity = 0;
        else if (kind === 'slide-up') { k.opacity = 0; k.translate = off(0, sign * d); }
        else if (kind === 'slide-left') { k.opacity = 0; k.translate = off(sign * -d, 0); }
        else if (kind === 'slide-right') { k.opacity = 0; k.translate = off(sign * d, 0); }
        else if (kind === 'zoom') { k.opacity = 0; k.scale = `calc(var(--ed-s, 1) * ${sign > 0 ? 0.88 : 1.12})`; }
        else if (kind === 'blur') { k.opacity = 0; k.filter = 'blur(16px) saturate(.7)'; }
        return k;
      };
      let inKeys: Keyframe[];
      let outKeys: Keyframe[];
      let duration: number;
      let delay = 0;
      if (fx) {
        // enter starts "away" on the incoming side; exit ends "away" on the outgoing side
        inKeys = fx.enter === 'none' ? [] : [away(fx.enter, 1, fx.distance), rest];
        outKeys = fx.exit === 'none' ? [] : [rest, away(fx.exit, -1, fx.distance)];
        duration = Math.max(120, fx.duration);
        delay = Math.min(200, duration * 0.17);
      } else {
        const dist = dir === 0 ? 0 : 72 * dir;
        inKeys = [
          { opacity: 0, translate: off(dist, dir === 0 ? 0 : 10), filter: dir === 0 ? 'none' : 'blur(10px) saturate(.7)' },
          { opacity: 1, translate: off(0, 0), filter: 'blur(0px) saturate(.9)' },
        ];
        outKeys = [
          { opacity: 1, translate: off(0, 0), filter: 'blur(0px) saturate(.9)' },
          { opacity: 0, translate: off(-dist * 0.8, dir === 0 ? 0 : -8), filter: dir === 0 ? 'none' : 'blur(8px) saturate(.7)' },
        ];
        duration = dir === 0 ? 320 : 820;
        delay = dir === 0 ? 0 : 140;
      }
      if (inKeys.length) next.animate(inKeys, { duration, easing: ease, delay, fill: 'backwards' });
      // Keep the old image visible (is-hidden is !important) until its exit animation ends.
      current.classList.remove('is-hidden');
      const out = current.animate(outKeys.length ? outKeys : [{ opacity: 1 }, { opacity: 0 }], { duration: outKeys.length ? duration * 0.8 : 1, easing: ease, fill: 'forwards' });
      out.onfinish = () => {
        out.onfinish = null;
        out.oncancel = null;
        if (portraits[activePortrait] !== current) current.classList.add('is-hidden');
        out.cancel();
      };
    };
    if (next.decode) next.decode().then(swap, swap);
    else swap();
  };
  turnFramesPreload();
  function turnFramesPreload() {
    for (const url of (stage.dataset.characterTurnFrames ?? '').split('|').filter(Boolean)) {
      const img = new Image();
      img.src = url;
    }
  }
  const basePortrait = stage.dataset.characterBaseSrc ?? '';
  const idlePortrait = stage.dataset.characterIdleSrc ?? '';
  const turnFrames = (stage.dataset.characterTurnFrames ?? '').split('|').filter(Boolean);
  let sectionImages: Record<string, string> = {};
  let legacyImages: Record<string, string> = {};   // files in src/assets/character-2d + the old admin setting
  let heroImages: Record<string, string> = {};     // slots imported in the visual editor (replaced as a whole on every change)
  try {
    legacyImages = JSON.parse(stage.dataset.sectionImages ?? '{}');
  } catch {
    legacyImages = {};
  }
  sectionImages = { ...legacyImages };
  const preloadSectionImages = () => {
    for (const url of Object.values(sectionImages)) {
      const img = new Image();
      img.src = url;
    }
  };
  preloadSectionImages();
  // Admin-saved images (loaded after page start) override the built-in ones.
  window.addEventListener('portfolio:section-images', (event) => {
    const extra = (event as CustomEvent<Record<string, string>>).detail ?? {};
    legacyImages = { ...legacyImages, ...Object.fromEntries(Object.entries(extra).filter(([, v]) => typeof v === 'string' && v)) };
    sectionImages = { ...legacyImages, ...heroImages };
    preloadSectionImages();
    refreshUI();
  });
  window.addEventListener('portfolio:hero-images', (event) => {
    const d = (event as CustomEvent<{ urls: Record<string, string>; animate?: boolean }>).detail;
    heroImages = d?.urls ?? {};
    sectionImages = { ...legacyImages, ...heroImages };
    preloadSectionImages();
    if (d?.animate) pendingDir = 1;
    refreshUI();
  });
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(pointer: fine)').matches;

  const refreshUI = () => {
    stage.dataset.characterMode = mode;
    stage.dataset.characterSection = section;
    stage.dataset.characterIdle = String(idle);
    stage.style.setProperty('--turntable-yaw', `${turntableYaw}rad`);
    if (portrait && mode === '2d') {
      const limit = 1.25;
      const normalizedYaw = (clamp(turntableYaw, -limit, limit) + limit) / (limit * 2);
      const turntableIndex = Math.round(normalizedYaw * Math.max(0, turnFrames.length - 1));
      const useTurntable = section === 'character' || section === 'contact';
      const custom = sectionImages[section === 'character' ? 'about' : section];
      const followCursor = !custom && gazeActive && !useTurntable && turnFrames.length > 0 && gazeIndex >= 0;
      const frameIndex = followCursor ? gazeIndex : turntableIndex;
      const nextPortrait = idle && idlePortrait
        ? idlePortrait
        : custom
          ? custom
          : useTurntable && turnFrames.length
          ? turnFrames[turntableIndex]
          : followCursor
            ? turnFrames[gazeIndex]
            : basePortrait;
      showFrame(nextPortrait);
      stage.dataset.characterPose = idle ? 'idle-cross-arms' : followCursor || useTurntable ? `turn-${String(frameIndex + 1).padStart(2, '0')}` : 'profile';
    }
    document.querySelectorAll<HTMLButtonElement>('[data-character-mode-option]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.characterModeOption === mode));
    });
    document.querySelectorAll<HTMLElement>('[data-character-status]').forEach((status) => {
      const key = mode === '3d'
        ? 'data-status-3d'
        : stage.dataset.illustrationReady === 'true' ? 'data-status-2d-ready' : 'data-status-2d-missing';
      const message = status.getAttribute(key);
      if (message) status.textContent = message;
    });
    document.querySelectorAll<HTMLElement>('[data-character-angle]').forEach((readout) => {
      readout.textContent = `${Math.round((turntableYaw * 180) / Math.PI)}°`;
    });
  };

  const emit = () => {
    const animation: CharacterAnimationSlot = idle
      ? 'idle-cross-arms'
      : section === 'character'
        ? 'resting-full-body'
        : scrollProgress > 0.72 || section === 'about' || section === 'contact'
          ? 'scroll-full-body'
          : Math.abs(lookX) + Math.abs(lookY) > 0.08
            ? 'look-at-cursor'
            : 'idle';
    const detail: CharacterState = {
      mode,
      lookAt: { x: lookX, y: lookY },
      idle,
      animation,
      scrollProgress,
      section,
      visibility: section === 'contact' ? 0.86 : 1,
      turntableYaw,
      dragging,
    };
    stage.dispatchEvent(new CustomEvent<CharacterState>(eventName, { detail, bubbles: true }));
  };

  const scheduleIdle = () => {
    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => {
      idle = true;
      refreshUI();
      emit();
    }, idleAfterMs);
  };

  const onActivity = () => {
    if (idle) {
      idle = false;
      refreshUI();
      emit();
    }
    scheduleIdle();
  };

  const onModeClick = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>('[data-character-mode-option]');
    if (!button || (button.dataset.characterModeOption !== '2d' && button.dataset.characterModeOption !== '3d')) return;
    mode = button.dataset.characterModeOption;
    try {
      window.localStorage.setItem(storageKey, mode);
    } catch {
      // Continue for this page view when storage is unavailable.
    }
    refreshUI();
    document.dispatchEvent(new CustomEvent<{ mode: CharacterMode }>(modeEvent, { detail: { mode } }));
    emit();
    onActivity();
  };

  const onPointerMove = (event: PointerEvent) => {
    if (dragging && event.pointerId === dragPointer) {
      const width = Math.max(1, turntable?.getBoundingClientRect().width ?? window.innerWidth);
      const fullRotation = ((event.clientX - dragStartX) / width) * Math.PI * 2;
      const limit = mode === '2d' ? 1.25 : Math.PI;
      turntableYaw = clamp(dragStartYaw + fullRotation, -limit, limit);
      refreshUI();
      emit();
      onActivity();
      return;
    }
    if (!finePointer || reducedMotion || !(window as unknown as { __charMotion?: { mouse: boolean } }).__charMotion?.mouse) return;
    lookX = clamp((event.clientX / Math.max(1, window.innerWidth) - 0.5) * 2, -1, 1);
    lookY = clamp((event.clientY / Math.max(1, window.innerHeight) - 0.5) * 2, -1, 1);
    if (portrait && mode === '2d' && turnFrames.length) {
      // Look toward the cursor, measured from the character, not the screen centre.
      const box = portrait.getBoundingClientRect();
      const centerX = box.left + box.width / 2;
      const gx = clamp((event.clientX - centerX) / (window.innerWidth * 0.45), -1, 1);
      const index = Math.round(((gx + 1) / 2) * (turnFrames.length - 1));
      const now = performance.now();
      if (index !== gazeIndex && now - gazeAt > 320) {
        gazeIndex = index;
        gazeAt = now;
        gazeActive = true;
        refreshUI();
      }
    }
    stage.style.setProperty('--look-x', String(lookX));
    stage.style.setProperty('--look-y', String(lookY));
    stage.style.setProperty('--look-shift-x', `${lookX * 22}px`);
    stage.style.setProperty('--look-shift-y', `${lookY * 14}px`);
    stage.style.setProperty('--look-roll', `${lookX * 1.8}deg`);
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      emit();
    });
    onActivity();
  };

  const onTurntablePointerDown = (event: PointerEvent) => {
    if (!turntable || event.button !== 0) return;
    dragging = true;
    dragPointer = event.pointerId;
    dragStartX = event.clientX;
    dragStartYaw = turntableYaw;
    turntable.classList.add('is-dragging');
    turntable.setPointerCapture(event.pointerId);
    onActivity();
    emit();
  };

  const endDrag = (event?: PointerEvent) => {
    if (!dragging || (event && event.pointerId !== dragPointer)) return;
    if (dragPointer !== undefined && turntable?.hasPointerCapture(dragPointer)) turntable.releasePointerCapture(dragPointer);
    dragging = false;
    dragPointer = undefined;
    turntable?.classList.remove('is-dragging');
    emit();
  };

  const onTurntableKey = (event: KeyboardEvent) => {
    if (!turntable || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const limit = mode === '2d' ? 1.25 : Math.PI;
    turntableYaw = clamp(turntableYaw + (event.key === 'ArrowRight' ? 1 : -1) * 0.16, -limit, limit);
    refreshUI();
    emit();
    onActivity();
  };

  const onScroll = () => {
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    scrollProgress = clamp(window.scrollY / maxScroll, 0, 1);
    const scrollOn = (window as unknown as { __charMotion?: { scroll: boolean } }).__charMotion?.scroll !== false && finePointer;
    const scrollWave = reducedMotion || !scrollOn ? 0 : Math.sin(scrollProgress * Math.PI * 2) * 24;
    const scrollDrift = reducedMotion || !scrollOn ? 0 : Math.sin(scrollProgress * Math.PI * 4) * 12;
    stage.style.setProperty('--scroll-shift-y', `${scrollWave}px`);
    stage.style.setProperty('--scroll-shift-x', `${scrollDrift}px`);
    const current = [...document.querySelectorAll<HTMLElement>('[data-motion-section]')]
      .find((element) => {
        const rect = element.getBoundingClientRect();
        return rect.top <= window.innerHeight * 0.62 && rect.bottom >= window.innerHeight * 0.38;
      });
    const nextSection = current?.dataset.motionSection ?? (scrollProgress > 0.9 ? 'contact' : 'hero');
    if (nextSection !== section) {
      pendingDir = sectionOrder.indexOf(nextSection) >= sectionOrder.indexOf(section) ? 1 : -1;
      section = nextSection;
    }
    stage.style.setProperty('--scroll-progress', String(scrollProgress));
    refreshUI();
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      emit();
    });
    onActivity();
  };

  document.addEventListener('click', onModeClick);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  turntable?.addEventListener('pointerdown', onTurntablePointerDown);
  turntable?.addEventListener('keydown', onTurntableKey);
  window.addEventListener('pointerup', endDrag, { passive: true });
  window.addEventListener('pointercancel', endDrag, { passive: true });
  window.addEventListener('pointerdown', onActivity, { passive: true });
  window.addEventListener('keydown', onActivity, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('wheel', onActivity, { passive: true });
  window.addEventListener('touchstart', onActivity, { passive: true });
  refreshUI();
  scheduleIdle();
  onScroll();

  return () => {
    window.clearTimeout(idleTimer);
    if (frame) window.cancelAnimationFrame(frame);
    document.removeEventListener('click', onModeClick);
    window.removeEventListener('pointermove', onPointerMove);
    turntable?.removeEventListener('pointerdown', onTurntablePointerDown);
    turntable?.removeEventListener('keydown', onTurntableKey);
    window.removeEventListener('pointerup', endDrag);
    window.removeEventListener('pointercancel', endDrag);
    window.removeEventListener('pointerdown', onActivity);
    window.removeEventListener('keydown', onActivity);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('wheel', onActivity);
    window.removeEventListener('touchstart', onActivity);
  };
}

export function subscribeCharacterState(handler: (state: CharacterState) => void): () => void {
  const listener = (event: Event) => handler((event as CustomEvent<CharacterState>).detail);
  document.addEventListener(eventName, listener);
  return () => document.removeEventListener(eventName, listener);
}
