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

type Entry = { tick: ClockTick; interval: () => number; last: number; awake: boolean };
const entries = new Set<Entry>();
let raf = 0;
/** Nobody is looking at the page (the window lost focus, e.g. they are working in another app): scenes draw at a third of their rate. */
let slow = 1;
const syncFocus = () => { slow = document.hasFocus() ? 1 : 3; };
addEventListener('focus', syncFocus); addEventListener('blur', syncFocus); syncFocus();

function loop(now: number) {
  raf = 0;
  if (document.hidden) return;
  // The model viewer covers the page and needs the whole GPU: the sky and black hole pause until it closes.
  if (document.documentElement.classList.contains('vm-open')) {
    for (const entry of entries) entry.last = 0;
    setTimeout(() => { if (!raf) start(); }, 250);
    return;
  }
  let anyAwake = false;
  for (const entry of [...entries]) {
    if (!entry.awake) continue;
    anyAwake = true;
    const since = entry.last ? now - entry.last : Infinity;
    if (entry.last && since < entry.interval() * slow - 1.5) continue;
    entry.last = now;
    try { entry.tick(now, since); } catch (error) { console.error(error); }
  }
  if (anyAwake && !raf) raf = requestAnimationFrame(loop);
}

const start = () => { if (!raf && !document.hidden) raf = requestAnimationFrame(loop); };

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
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
