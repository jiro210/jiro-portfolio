/**
 * Runtime safety net for the WebGL scenes.
 *  - Measures the real frame rate and steps quality down (never up) when the device struggles:
 *      level 1 → lower pixel ratio, level 2 → slower frame pacing and no black-hole particles.
 *  - Keeps the page usable when the browser drops a WebGL context (low memory, many tabs).
 */
import { isCosmicMotionReduced } from './cosmic-motion';
import { subscribe } from './clock';

const root = document.documentElement;
const listeners = new Set<(level: number) => void>();
let level = 0;

export const perfLevel = () => level;
export function onPerfChange(fn: (level: number) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

function setLevel(next: number) {
  if (next <= level) return;
  level = next;
  root.dataset.perf = level >= 2 ? 'low' : 'reduced';
  listeners.forEach((fn) => { try { fn(level); } catch { /* a scene failed to adapt; keep the others running */ } });
}

// Frame-rate probe: subscribes to the shared clock at interval 0 (every real frame), so it sees the true frame rate
// even though the scenes themselves are throttled.
let ema = 16.7;
let last = 0;
let warmUntil = 0;
let slowSince = 0;
let probeUntil = performance.now() + 16000;   // measure for the first seconds, then only for a while after the visitor scrolls or clicks
let sensor: ReturnType<typeof subscribe> | null = null;
function probe(now: number) {
  if (now > probeUntil) { sensor?.sleep(); last = 0; return; }   // an idle page does not need a frame-rate probe waking the browser every frame
  if (document.hidden || !last || now - last > 2500) { last = now; warmUntil = Math.max(warmUntil, now + 3000); slowSince = 0; return; }   // tab was hidden / suspended
  ema += (Math.min(now - last, 400) - ema) * 0.06;
  last = now;
  if (now < warmUntil || level >= 2) return;
  if (ema > 30) {                       // under ~33 fps
    slowSince ||= now;
    if (now - slowSince > 3500) { setLevel(level + 1); slowSince = 0; ema = 16.7; warmUntil = now + 3000; }
  } else slowSince = 0;
}
if (!isCosmicMotionReduced()) {
  sensor = subscribe(probe, 0);
  const watch = () => { probeUntil = performance.now() + 9000; sensor?.wake(); };
  for (const type of ['scroll', 'wheel', 'pointerdown', 'keydown', 'touchstart']) addEventListener(type, watch, { passive: true, capture: true });
  addEventListener('portfolio:chapter', watch);
}

/** Hides a canvas when its WebGL context is lost and shows it again when the browser restores it. */
export function watchContext(canvas: HTMLCanvasElement, rebuildOnRestore = false) {
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    canvas.classList.add('is-fallback');
    root.dataset.glLost = 'true';
  });
  canvas.addEventListener('webglcontextrestored', () => {
    delete root.dataset.glLost;
    if (rebuildOnRestore) {
      // Plain WebGL programs are gone after a loss; one guarded reload rebuilds them.
      try {
        if (sessionStorage.getItem('jiro-gl-reload')) return;
        sessionStorage.setItem('jiro-gl-reload', '1');
      } catch { /* optional storage */ }
      location.reload();
    } else canvas.classList.remove('is-fallback');
  });
}
