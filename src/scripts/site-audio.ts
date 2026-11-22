export const DEFAULT_TRACK = '/audio/jiro-orbit.mp3';
export const musicSource = (url: string) => /^https:\/\//i.test(url) ? url : DEFAULT_TRACK;

let changeTrack: ((url: string) => void) | undefined;
let setVolume: ((volume: number) => void) | undefined;
export function setSiteAudio(url: string, volume: number) {
  setVolume?.(volume);
  changeTrack?.(musicSource(url));
}

const button = document.querySelector<HTMLButtonElement>('[data-music-toggle]');
const audio = document.querySelector<HTMLAudioElement>('[data-site-soundtrack]');
if (button && audio) {
  audio.loop = true;
  audio.preload = 'none';
  audio.volume = 0.28;
  setVolume = (volume) => { audio.volume = volume; };
  const key = 'jiro-music';
  let enabled = false;
  let offset = 0;
  let resumeFrom = '';
  let source = '';
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? '{}');
    enabled = saved.enabled === true;
    offset = Number(saved.offset) || 0;
    resumeFrom = typeof saved.source === 'string' ? saved.source : DEFAULT_TRACK;
  } catch { /* optional preference */ }
  const store = () => {
    try { sessionStorage.setItem(key, JSON.stringify({ enabled, source, offset: audio.currentTime || offset })); } catch { /* optional preference */ }
  };
  const sync = () => button.setAttribute('aria-pressed', String(!audio.paused));
  audio.addEventListener('loadedmetadata', () => {
    if (resumeFrom === source && offset && Number.isFinite(audio.duration) && audio.duration > 0) audio.currentTime = offset % audio.duration;
    offset = 0;
  });
  audio.addEventListener('play', sync);
  audio.addEventListener('pause', sync);
  const resume = () => { if (enabled && audio.paused) void audio.play().catch(sync); };
  button.addEventListener('click', () => {
    enabled = audio.paused;
    if (enabled) { if (!source) changeTrack?.(DEFAULT_TRACK); resume(); }
    else audio.pause();
    store();
  });
  changeTrack = (next) => {
    if (source === next) return;
    source = next;
    audio.src = next;
    resume();
  };
  // Some browsers require a new gesture after cross-document navigation.
  document.addEventListener('pointerdown', (event) => {
    if (!(event.target instanceof Node) || !button.contains(event.target)) resume();
  }, { passive: true });
  addEventListener('pagehide', store);
}
