import { isCosmicMotionReduced } from './cosmic-motion';
import { goChapter } from './chapter-router';

const root = document.documentElement;
const fine = matchMedia('(pointer: fine)');
const editing = new URLSearchParams(location.search).get('edit') === '1';
let chapters = [...document.querySelectorAll<HTMLElement>('#main [data-motion-section]')];
let nextPage = document.querySelector<HTMLAnchorElement>('[data-next-page]');
const maxY = () => Math.max(0, root.scrollHeight - innerHeight);
const topOf = (element: HTMLElement) => Math.max(0, element.getBoundingClientRect().top + scrollY);
let page = root.dataset.orbit ?? 'hero';
const localePrefix = root.lang === 'vi' ? '/vi' : '';
const previousPages: Record<string, string> = { skills: '/#character', gallery: '/skills', models: '/gallery', work: '/models', contact: '/work' };

if (!editing) {
  // Keep the planets’ previous destination across genuine page navigation.
  addEventListener('pagehide', () => {
    try { sessionStorage.setItem('jiro-orbit', JSON.stringify({ page, at: Date.now() })); } catch { /* optional storage */ }
  });
  // Old bookmarks still lead to the same content.
  if ((location.pathname === '/' || /^\/vi\/?$/.test(location.pathname)) && /^#(skills|illustration|gallery|contact)$/.test(location.hash)) {
    const route = location.hash.slice(1).replace('illustration', 'gallery');
    location.replace((root.lang === 'vi' ? '/vi/' : '/') + route + '/');
  }
}

let locked = false;
let quietUntil = 0;
let wheelEnergy = 0;
let lastWheel = 0;
let lastRouteWheel = -Infinity;
let routeWheelAtEdge = false;
let routeWheelDirection = 0;
let stopMotion: (() => void) | null = null;
const routeWheelKey = 'jiro-last-wheel-route';
try {
  const previousWheel = Number(sessionStorage.getItem(routeWheelKey));
  if (Date.now() - previousWheel < 1800) quietUntil = performance.now() + 430;
  sessionStorage.removeItem(routeWheelKey);
} catch { /* optional storage */ }

addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  stopMotion?.();
  locked = false;
  wheelEnergy = 0;
  quietUntil = 0;
  lastRouteWheel = -Infinity;
});
addEventListener('portfolio:chapter-leaving', () => stopMotion?.());
addEventListener('popstate', () => stopMotion?.());
addEventListener('portfolio:chapter', () => {
  chapters = [...document.querySelectorAll<HTMLElement>('#main [data-motion-section]')];
  nextPage = document.querySelector<HTMLAnchorElement>('[data-next-page]');
  page = root.dataset.orbit ?? 'hero';
  locked = false;
  wheelEnergy = 0;
  lastRouteWheel = -Infinity;
  routeWheelAtEdge = false;
  routeWheelDirection = 0;
  quietUntil = performance.now() + 430;
});

function move(from: HTMLElement, to: HTMLElement) {
  locked = true;
  const start = scrollY;
  const end = to === chapters[0] ? 0 : Math.min(maxY(), topOf(to));
  if (isCosmicMotionReduced()) {
    scrollTo({ top: end, behavior: 'instant' });
    locked = false;
    quietUntil = performance.now() + 330;
    return;
  }
  const startTime = performance.now();
  const speed = (window as unknown as { __layoutRuntime?: { layout?: { motion?: { pageSpeed?: number } } } }).__layoutRuntime?.layout?.motion?.pageSpeed ?? 1;
  const duration = 1040 / Math.min(2.5, Math.max(0.5, speed));
  const easing = (t: number) => t * t * (3 - 2 * t);
  const exit = from.animate([{ opacity: 1 }, { opacity: 0 }],
    { duration: duration * 0.43, easing: 'ease-in-out', fill: 'both' });
  const enter = to.animate([{ opacity: 0 }, { opacity: 1 }],
    { delay: duration * 0.29, duration: duration * 0.71, easing: 'cubic-bezier(.2,.68,.23,1)', fill: 'both' });
  let raf = 0;
  stopMotion = () => {
    cancelAnimationFrame(raf);
    exit.cancel();
    enter.cancel();
    stopMotion = null;
    locked = false;
    quietUntil = performance.now() + 330;
  };
  function frame(now: number) {
    const progress = Math.min(1, (now - startTime) / duration);
    scrollTo({ top: start + (end - start) * easing(progress), behavior: 'instant' });
    if (progress < 1) raf = requestAnimationFrame(frame);
    else stopMotion?.();
  }
  raf = requestAnimationFrame(frame);
}

/** `started` (touch only): was the page already at the end / start of its chapter when the finger went down? A long chapter then stops there, and only a new swipe moves on. */
function navigation(direction: number, touch = false, started?: { bottom: boolean; top: boolean }) {
    const index = chapters.findIndex((chapter) => {
      const r = chapter.getBoundingClientRect();
      return r.top <= innerHeight * .44 && r.bottom > innerHeight * .44;
    });
    const current = chapters[index];
    const target = chapters[index + direction];
    const bounds = current?.getBoundingClientRect();
    // A tall chapter, open pricing detail or short mobile viewport can still scroll normally.
    const startingHero = page === 'hero' && index === 0 && scrollY < 25;
    const fits = bounds && bounds.height <= innerHeight * (touch ? 1.12 : 1.36) && (touch || innerWidth >= 820);
    const readingDetail = Boolean(current?.querySelector('.pricing-detail.is-open'));
    const heldAtEdge = touch && !!started && !(direction > 0 ? started.bottom : started.top);   // reached mid-swipe: wait for a fresh swipe
    const canStep = Boolean(current && target && bounds && (direction > 0
      ? startingHero || (bounds.bottom <= innerHeight + 40 && !heldAtEdge) || (fits && !readingDetail)
      : (bounds.top >= -50 && !heldAtEdge) || (fits && bounds.top >= -50)));
    const nextInView = nextPage && nextPage.getBoundingClientRect().bottom <= innerHeight;
    const lastChapter = chapters.at(-1);
    const pastLastChapter = Boolean(lastChapter && lastChapter.getBoundingClientRect().bottom <= innerHeight + 40);
    const route = direction < 0 && previousPages[page] && scrollY < 8 ? localePrefix + previousPages[page]
      : direction > 0 && nextPage && (atPageEnd() || (page === 'hero' && index === chapters.length - 1 &&
          ((fits && !touch) || (touch && pastLastChapter && !heldAtEdge) || (nextInView && pastLastChapter && !heldAtEdge))))
        ? nextPage.href : '';
    if (canStep && current && target) return () => move(current, target);
    if (route) return () => {
      locked = true;
      try { sessionStorage.setItem(routeWheelKey, String(Date.now())); } catch { /* optional storage */ }
      goChapter(route);
    };
}

const atPageEnd = () => scrollY >= maxY() - 2;
const atRouteEdge = (direction: number) => direction > 0 ? atPageEnd() : scrollY < 8;

function ignore(target: EventTarget | null) {
  return !(target instanceof Element)
    || Boolean(target.closest('dialog, [aria-modal="true"], textarea, select, [contenteditable], .pricing-detail, .chat__panel, .ed-ui'))
    || Boolean(document.querySelector('dialog[open], [aria-modal="true"].is-open'));
}

if (!editing && chapters.length) {
  document.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('[data-scene-link], .scroll-cue')) stopMotion?.();
  });
  addEventListener('wheel', (event) => {
    if (!fine.matches || event.ctrlKey || event.shiftKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY) || ignore(event.target)) return;
    const now = performance.now();
    const direction = Math.sign(event.deltaY);
    const newGesture = now - lastRouteWheel > 160 || direction !== routeWheelDirection;
    lastRouteWheel = now;
    routeWheelDirection = direction;
    if (locked) { event.preventDefault(); return; }
    if (now < quietUntil) {
      if (newGesture) routeWheelAtEdge = false;
      event.preventDefault();
      return;
    }
    if (newGesture) routeWheelAtEdge = atRouteEdge(direction);
    if (page !== 'hero' && !routeWheelAtEdge) return;
    const go = navigation(direction);
    if (!go) return;
    event.preventDefault();
    if (now - lastWheel > 150 || Math.sign(wheelEnergy) !== direction) wheelEnergy = 0;
    lastWheel = now;
    wheelEnergy += event.deltaY * (event.deltaMode === 1 ? 17 : event.deltaMode === 2 ? innerHeight : 1);
    if (Math.abs(wheelEnergy) < 25) return;
    wheelEnergy = 0;
    go();
  }, { passive: false });

  let gesture: { x: number; y: number; startedAtEnd: boolean; startedAtTop: boolean; handled: boolean; edge: { bottom: boolean; top: boolean } } | null = null;
  const chapterEdge = () => {
    const c = chapters.find((ch) => { const r = ch.getBoundingClientRect(); return r.top <= innerHeight * .44 && r.bottom > innerHeight * .44; });
    const r = c?.getBoundingClientRect();
    return { bottom: !r || r.bottom <= innerHeight + 40, top: !r || r.top >= -50 };
  };
  addEventListener('touchstart', (event) => {
    gesture = null;
    if (event.touches.length !== 1 || ignore(event.target)) return;
    const finger = event.touches[0];
    gesture = { x: finger.clientX, y: finger.clientY, startedAtEnd: atPageEnd(), startedAtTop: scrollY < 8, handled: false, edge: chapterEdge() };
  }, { passive: true });
  addEventListener('touchmove', (event) => {
    if (!gesture || event.touches.length !== 1 || !event.cancelable) return;
    const finger = event.touches[0];
    const delta = gesture.y - finger.clientY;
    if (gesture.handled) { event.preventDefault(); return; }
    if (Math.abs(delta) < Math.abs(gesture.x - finger.clientX) * 1.22 || !delta) return;
    if (page !== 'hero' && !(delta > 0 ? gesture.startedAtEnd : gesture.startedAtTop)) return;
    const go = navigation(Math.sign(delta), true, gesture.edge);
    if (!go && !locked) return;
    event.preventDefault();
    if (Math.abs(delta) < 30 || locked || performance.now() < quietUntil) return;
    gesture.handled = true;
    go?.();
  }, { passive: false });
  // Phones: a long chapter (Quote, Commission, About…) stops at its end / start. The browser would otherwise carry the same swipe straight
  // into the next chapter, so the scroll position is held at the boundary until a NEW swipe starts (which then moves to the next page).
  let hold: { min: number | null; max: number | null } | null = null;
  let frozen = false;
  /** Momentum scrolling is stopped ONCE at the boundary (overflow hidden), instead of fighting every frame with scrollTo, which made the stop judder. */
  const freeze = (at: number) => {
    if (frozen) return;
    frozen = true;
    scrollTo({ top: at, behavior: 'instant' });
    root.style.overflowY = 'hidden';
    document.body.style.overflowY = 'hidden';
  };
  const thaw = () => {
    if (!frozen) return;
    frozen = false;
    root.style.overflowY = '';
    document.body.style.overflowY = '';
  };
  addEventListener('touchstart', (event) => {
    thaw();
    hold = null;
    if (event.touches.length !== 1 || page !== 'hero' || ignore(event.target)) return;
    const c = chapters.find((ch) => { const r = ch.getBoundingClientRect(); return r.top <= innerHeight * .44 && r.bottom > innerHeight * .44; });
    if (!c) return;
    const r = c.getBoundingClientRect();
    if (r.height <= innerHeight * 1.12) return;                                   // a short chapter is a page of its own
    const top = c === chapters[0] ? 0 : topOf(c), bottom = Math.max(top, scrollY + r.bottom - innerHeight);
    hold = { max: r.bottom <= innerHeight + 40 ? null : bottom, min: r.top >= -50 ? null : top };
  }, { passive: true });
  addEventListener('scroll', () => {
    if (!hold || locked || stopMotion || frozen) return;
    if (hold.max !== null && scrollY > hold.max + 1) freeze(hold.max);
    else if (hold.min !== null && scrollY < hold.min - 1) freeze(hold.min);
  }, { passive: true });
  addEventListener('wheel', () => { hold = null; thaw(); }, { passive: true });
  addEventListener('keydown', () => { hold = null; thaw(); });
  addEventListener('portfolio:chapter', () => { hold = null; thaw(); });
  const resetGesture = () => { gesture = null; };
  addEventListener('touchend', resetGesture, { passive: true });
  addEventListener('touchcancel', resetGesture, { passive: true });
}
