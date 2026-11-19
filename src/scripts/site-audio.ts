export {};

const button = document.querySelector<HTMLButtonElement>('[data-music-toggle]');
if (button) {
  const audio = new Audio('/audio/jiro-orbit.mp3');
  audio.loop = true;
  audio.preload = 'none';
  audio.volume = 0.28;
  const key = 'jiro-music';
  let enabled = false;
  let offset = 0;
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? '{}');
    enabled = saved.enabled === true;
    offset = Number(saved.offset) || 0;
  } catch { /* optional preference */ }
  const store = () => {
    try { sessionStorage.setItem(key, JSON.stringify({ enabled, offset: audio.currentTime || offset })); } catch { /* optional preference */ }
  };
  const sync = () => button.setAttribute('aria-pressed', String(!audio.paused));
  audio.addEventListener('loadedmetadata', () => { if (offset && Number.isFinite(audio.duration)) audio.currentTime = offset % audio.duration; }, { once: true });
  audio.addEventListener('play', sync);
  audio.addEventListener('pause', sync);
  const resume = () => { if (enabled && audio.paused) void audio.play().catch(sync); };
  button.addEventListener('click', () => {
    enabled = audio.paused;
    if (enabled) resume();
    else audio.pause();
    store();
  });
  if (enabled) resume();
  // Some browsers require a new gesture after cross-document navigation.
  document.addEventListener('pointerdown', (event) => {
    if (!(event.target instanceof Node) || !button.contains(event.target)) resume();
  }, { passive: true });
  addEventListener('pagehide', store);
}
