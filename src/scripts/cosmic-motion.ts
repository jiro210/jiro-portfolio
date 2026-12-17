const system = matchMedia('(prefers-reduced-motion: reduce)');
const storageKey = 'jiro-cosmic-motion';
let preference: 'on' | 'off' | null = null;
try {
  const stored = localStorage.getItem(storageKey);
  if (stored === 'on' || stored === 'off') preference = stored;
} catch { /* preference is optional */ }

export function isCosmicMotionReduced() {
  return preference === null ? system.matches : preference === 'off';
}

/** Drop-in for the `prefers-reduced-motion` media query: the site's own Effects switch (which overrides the system setting) decides. */
export const motionQuery = { get matches() { return isCosmicMotionReduced(); } };

const changes = new EventTarget();
const button = document.querySelector<HTMLButtonElement>('[data-cosmic-motion]');
function sync() {
  const enabled = !isCosmicMotionReduced();
  document.documentElement.dataset.cosmicMotion = enabled ? 'on' : 'off';
  button?.setAttribute('aria-pressed', String(enabled));
  changes.dispatchEvent(new Event('change'));
}

export function onCosmicMotionChange(listener: () => void) {
  changes.addEventListener('change', listener);
  return () => changes.removeEventListener('change', listener);
}

button?.addEventListener('click', () => {
  preference = isCosmicMotionReduced() ? 'on' : 'off';
  try { localStorage.setItem(storageKey, preference); } catch { /* preference is optional */ }
  sync();
});
system.addEventListener('change', sync);
sync();
