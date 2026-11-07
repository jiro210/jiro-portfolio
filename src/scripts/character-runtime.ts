/**
 * Model-independent interaction contract for the future Blender character.
 * The UI owns mode, gaze, idle, scroll and turntable input; a later GLB adapter
 * can map these values to named bones and animation clips without coupling the
 * rig to page components.
 */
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
  const portrait = stage.querySelector<HTMLImageElement>('[data-character-portrait]');
  const basePortrait = stage.dataset.characterBaseSrc ?? '';
  const idlePortrait = stage.dataset.characterIdleSrc ?? '';
  const turnFrames = (stage.dataset.characterTurnFrames ?? '').split('|').filter(Boolean);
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
      const frameIndex = Math.round(normalizedYaw * Math.max(0, turnFrames.length - 1));
      const nextPortrait = idle && idlePortrait ? idlePortrait : (section === 'character' || section === 'contact') && turnFrames.length ? turnFrames[frameIndex] : basePortrait;
      if (nextPortrait && !portrait.src.endsWith(nextPortrait.replace(/^.*\//, ''))) portrait.src = nextPortrait;
      portrait.dataset.pose = idle ? 'idle-cross-arms' : section === 'character' ? `turn-${String(frameIndex + 1).padStart(2, '0')}` : 'profile';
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
    if (!finePointer || reducedMotion) return;
    lookX = clamp((event.clientX / Math.max(1, window.innerWidth) - 0.5) * 2, -1, 1);
    lookY = clamp((event.clientY / Math.max(1, window.innerHeight) - 0.5) * 2, -1, 1);
    stage.style.setProperty('--look-x', String(lookX));
    stage.style.setProperty('--look-y', String(lookY));
    stage.style.setProperty('--look-shift-x', `${lookX * 11}px`);
    stage.style.setProperty('--look-shift-y', `${lookY * 7}px`);
    stage.style.setProperty('--look-roll', `${lookX * 1.15}deg`);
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
    const scrollWave = reducedMotion ? 0 : Math.sin(scrollProgress * Math.PI * 2) * 24;
    const scrollDrift = reducedMotion ? 0 : Math.sin(scrollProgress * Math.PI * 4) * 12;
    stage.style.setProperty('--scroll-shift-y', `${scrollWave}px`);
    stage.style.setProperty('--scroll-shift-x', `${scrollDrift}px`);
    const current = [...document.querySelectorAll<HTMLElement>('[data-motion-section]')]
      .find((element) => {
        const rect = element.getBoundingClientRect();
        return rect.top <= window.innerHeight * 0.62 && rect.bottom >= window.innerHeight * 0.38;
      });
    section = current?.dataset.motionSection ?? (scrollProgress > 0.9 ? 'contact' : 'hero');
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
