import { isCosmicMotionReduced } from './cosmic-motion';
export const DEFAULT_TRACK = '/audio/jiro-orbit.mp3';
export const musicSource = (url: string) => /^https:\/\//i.test(url) ? url : DEFAULT_TRACK;

const FADE_MS = 800;

let changeTrack: ((url: string) => void) | undefined;
let setVolume: ((volume: number) => void) | undefined;
export function setSiteAudio(url: string, volume: number) {
  setVolume?.(volume);
  changeTrack?.(musicSource(url));
}

type Saved = { enabled: boolean; source: string; offset: number };

const button = document.querySelector<HTMLButtonElement>('[data-music-toggle]');
const audio = document.querySelector<HTMLAudioElement>('[data-site-soundtrack]');
if (button && audio) {
  const label = button.querySelector<HTMLElement>('[data-music-label]');
  const vi = document.documentElement.lang === 'vi';
  const text = { on: vi ? 'BẬT NHẠC' : 'SOUND ON', off: vi ? 'TẮT NHẠC' : 'SOUND OFF' };
  const reduced = isCosmicMotionReduced();

  audio.loop = true;
  audio.preload = 'none';
  let target = 0.28;          // the owner's chosen loudness; fades go from 0 up to this
  audio.volume = 0;
  setVolume = (volume) => {
    target = Math.min(1, Math.max(0, volume));
    if (!audio.paused && !fading) audio.volume = target;
  };

  const PREF = 'jiro-music-on';   // survives visits: the visitor's own choice
  const POS = 'jiro-music-pos';   // survives page loads of this visit only
  let enabled = false;
  let offset = 0;
  let resumeFrom = '';
  let source = '';
  try { enabled = localStorage.getItem(PREF) === '1'; } catch { /* optional preference */ }
  try {
    const saved = JSON.parse(sessionStorage.getItem(POS) ?? '{}') as Partial<Saved>;
    offset = Number(saved.offset) || 0;
    resumeFrom = typeof saved.source === 'string' ? saved.source : DEFAULT_TRACK;
  } catch { /* optional preference */ }
  const store = () => {
    try { localStorage.setItem(PREF, enabled ? '1' : '0'); } catch { /* optional preference */ }
    try { sessionStorage.setItem(POS, JSON.stringify({ enabled, source, offset: audio.currentTime || offset })); } catch { /* optional preference */ }
  };

  let ducked = false;   // true while a work's video with sound is playing: the music is paused on purpose and returns afterwards
  // Smooth volume ramp. iOS ignores `volume`, so there the change is simply instant (harmless).
  let fading = false;
  let fadeFrame = 0;
  const fadeTo = (to: number, done?: () => void) => {
    cancelAnimationFrame(fadeFrame);
    const from = audio.volume;
    if (reduced || Math.abs(to - from) < 0.01) { audio.volume = to; fading = false; done?.(); return; }
    fading = true;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / FADE_MS);
      audio.volume = from + (to - from) * (t * t * (3 - 2 * t));
      if (t < 1) fadeFrame = requestAnimationFrame(step);
      else { fading = false; done?.(); }
    };
    fadeFrame = requestAnimationFrame(step);
  };

  const sync = () => {
    const playing = !audio.paused || (ducked && enabled);
    button.setAttribute('aria-pressed', String(playing));
    button.dataset.state = playing ? 'on' : 'off';
    if (label) label.textContent = playing ? text.on : text.off;
  };
  sync();

  audio.addEventListener('loadedmetadata', () => {
    if (resumeFrom === source && offset && Number.isFinite(audio.duration) && audio.duration > 0) audio.currentTime = offset % audio.duration;
    offset = 0;
  });
  audio.addEventListener('play', sync);
  audio.addEventListener('pause', sync);

  const play = () => {
    audio.volume = 0;
    void audio.play().then(() => fadeTo(target)).catch(sync);   // a browser may refuse until the next gesture
  };
  const resume = () => { if (enabled && !ducked && audio.paused && source) play(); };

  button.addEventListener('click', () => {
    if (ducked) { enabled = !enabled; store(); sync(); return; }   // a video is speaking: just remember the choice
    enabled = audio.paused;
    if (enabled) { if (!source) changeTrack?.(DEFAULT_TRACK); else play(); }
    else fadeTo(0, () => audio.pause());
    store();
    sync();
  });

  changeTrack = (next) => {
    if (source === next) return;
    source = next;
    audio.src = next;
    resume();
  };

  // Pause while the tab is hidden, and pick up again when it returns (only if the visitor had it on).
  let pausedByHide = false;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (!audio.paused) { pausedByHide = true; cancelAnimationFrame(fadeFrame); fading = false; audio.pause(); }
    } else if (pausedByHide) {
      pausedByHide = false;
      if (enabled && !ducked) play();
    }
  });

  // Browsers need a fresh gesture after a cross-document navigation, or on a returning visit.
  document.addEventListener('pointerdown', (event) => {
    if (!(event.target instanceof Node) || !button.contains(event.target)) resume();
  }, { passive: true });
  addEventListener('pagehide', store);

  // A video with sound (a work opened in the viewer) takes over: the music fades down and pauses, then fades back up when it stops.
  const speaking = new Set<HTMLMediaElement>();
  let watch = 0;
  const isSpeaking = (m: HTMLMediaElement) => m !== audio && m.isConnected && !m.paused && !m.ended && !m.muted && m.volume > 0;
  const evaluate = () => {
    for (const m of [...speaking]) if (!isSpeaking(m)) speaking.delete(m);
    if (speaking.size && !ducked) {
      ducked = true;
      if (!audio.paused) fadeTo(0, () => { if (ducked) audio.pause(); });
    } else if (!speaking.size && ducked) {
      ducked = false;
      if (enabled && audio.paused && source) play();   // play() fades up from silence
    }
    sync();
    if (speaking.size && !watch) watch = window.setInterval(evaluate, 500);   // catches a viewer closing without a pause event
    else if (!speaking.size && watch) { clearInterval(watch); watch = 0; }
  };
  const onMedia = (event: Event) => {
    const m = event.target;
    if (!(m instanceof HTMLMediaElement) || m === audio) return;
    if (isSpeaking(m)) speaking.add(m); else speaking.delete(m);
    evaluate();
  };
  for (const type of ['play', 'playing', 'pause', 'ended', 'emptied', 'volumechange']) document.addEventListener(type, onMedia, true);
}
