/**
 * One shared animation clock.
 *
 * Before, the sky, the black hole and the frame-rate probe each ran their own requestAnimationFrame loop with their own
 * throttle, so they drifted against each other and the browser woke the page three times per frame.
 * Now there is a single loop. Every scene subscribes with the pace it wants (`interval`, in ms; 0 = every frame),
 * and all scenes that are due in a frame are drawn together, in the order they subscribed.
 *
 * The callback gets `now` (the frame time) and `since` (ms since its own previous tick, `Infinity` on the first one),
 * so each scene keeps its own easing maths but they all read the same time.
 */
export type ClockTick = (now: number, since: number) => void;
export type ClockHandle = {
  /** Start (or resume) receiving ticks. */
  wake(): void;
  /** Stop receiving ticks until `wake()` is called; the loop itself stops when nobody is awake. */
  sleep(): void;
  dispose(): void;
};

import { isCosmicMotionReduced, onCosmicMotionChange } from './cosmic-motion';

type Entry = { tick: ClockTick; interval: () => number; last: number; awake: boolean };
const entries = new Set<Entry>();
let raf = 0;
let timer = 0;   // sleeps between frames when every scene is slower than the screen: wakes the page 15-30 times a second instead of 60-144
/** Nobody is looking at the page (the window lost focus, e.g. they are working in another app): scenes draw at a third of their rate. */
let slow = 1;
const syncFocus = () => { slow = document.hasFocus() ? 1 : 3; };
addEventListener('focus', syncFocus); addEventListener('blur', syncFocus); syncFocus();

/**
 * Effects off = a still picture. Nothing is drawn while the visitor is idle; scenes only get frames in a short window after
 * something happened (scroll, pointer, key, resize, page change, a texture arriving), so the GPU rests the rest of the time.
 */
let activeUntil = performance.now() + 2500;   // let the first frames and textures arrive
let lastInput = performance.now();            // used to calm HD further when nobody is touching the page
const wakeListeners = new Set<() => void>();
export const isQuiet = () => isCosmicMotionReduced() && performance.now() > activeUntil;
export const idleFor = () => performance.now() - lastInput;
export const onWake = (fn: () => void) => { wakeListeners.add(fn); return () => wakeListeners.delete(fn); };
export function poke(ms = 900) {
  const now = performance.now();
  const wasQuiet = isQuiet();
  if (now + ms > activeUntil) activeUntil = now + ms;
  if (wasQuiet) { for (const fn of wakeListeners) fn(); }
  start();
}
for (const type of ['scroll', 'wheel', 'resize', 'pointerdown', 'keydown', 'touchstart', 'focus']) addEventListener(type, () => { lastInput = performance.now(); poke(type === 'scroll' || type === 'wheel' ? 900 : 700); }, { passive: true, capture: true });
let lastMove = 0;
addEventListener('pointermove', () => { const now = performance.now(); lastInput = now; if (now - lastMove > 120) { lastMove = now; poke(500); } }, { passive: true });
addEventListener('portfolio:chapter', () => poke(2600));
onCosmicMotionChange(() => poke(1800));

function loop(now: number) {
  raf = 0;
  if (document.hidden) return;
  if (isQuiet()) { for (const entry of entries) entry.last = 0; return; }   // idle and effects off: stop the loop until poke()
  // The model viewer covers the page and needs the whole GPU: the sky and black hole pause until it closes.
  if (document.documentElement.classList.contains('vm-open')) {
    for (const entry of entries) entry.last = 0;
    setTimeout(() => { if (!raf) start(); }, 250);
    return;
  }
  let anyAwake = false;
  let nextDue = Infinity;   // how long until the earliest scene needs a frame
  for (const entry of [...entries]) {
    if (!entry.awake) continue;
    anyAwake = true;
    const gap = entry.interval() * slow;
    const since = entry.last ? now - entry.last : Infinity;
    if (entry.last && since < gap - 1.5) { nextDue = Math.min(nextDue, gap - since); continue; }
    entry.last = now;
    try { entry.tick(now, since); } catch (error) { console.error(error); }
    nextDue = Math.min(nextDue, gap);
  }
  if (!anyAwake || raf || timer) return;
  if (nextDue > 26) timer = window.setTimeout(() => { timer = 0; if (!raf && !document.hidden) raf = requestAnimationFrame(loop); }, nextDue - 14);
  else raf = requestAnimationFrame(loop);
}

const start = () => { if (timer) { clearTimeout(timer); timer = 0; } if (!raf && !document.hidden) raf = requestAnimationFrame(loop); };

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (timer) { clearTimeout(timer); timer = 0; }
  } else {
    for (const entry of entries) entry.last = 0;   // do not count the hidden time as one huge frame
    start();
  }
});

export function subscribe(tick: ClockTick, interval: number | (() => number) = 0, awake = true): ClockHandle {
  const entry: Entry = { tick, interval: typeof interval === 'function' ? interval : () => interval, last: 0, awake };
  entries.add(entry);
  if (awake) start();
  return {
    wake() { if (!entry.awake) { entry.awake = true; entry.last = 0; } start(); },
    sleep() { entry.awake = false; },
    dispose() { entries.delete(entry); },
  };
}
