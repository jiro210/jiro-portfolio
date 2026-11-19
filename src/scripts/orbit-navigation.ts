export {};

const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const fine = matchMedia('(pointer: fine)');
const editing = new URLSearchParams(location.search).get('edit') === '1';
const chapters = [...document.querySelectorAll<HTMLElement>('#main [data-motion-section]')];
const nextPage = document.querySelector<HTMLAnchorElement>('[data-next-page]');
const maxY = () => Math.max(0, root.scrollHeight - innerHeight);
const topOf = (element: HTMLElement) => Math.max(0, element.getBoundingClientRect().top + scrollY);
const page = root.dataset.orbit ?? 'hero';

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

function move(from: HTMLElement, to: HTMLElement) {
  locked = true;
  const start = scrollY;
  const end = Math.min(maxY(), topOf(to));
  const startTime = performance.now();
  const duration = 860;
  const easing = (t: number) => t * t * (3 - 2 * t);
  from.classList.add('chapter-leaving');
  to.classList.add('chapter-arriving');
  function frame(now: number) {
    const progress = Math.min(1, (now - startTime) / duration);
    scrollTo({ top: start + (end - start) * easing(progress), behavior: 'instant' });
    if (progress < 1) requestAnimationFrame(frame);
    else {
      from.classList.remove('chapter-leaving');
      to.classList.remove('chapter-arriving');
      locked = false;
      quietUntil = performance.now() + 330;
    }
  }
  requestAnimationFrame(frame);
}

if (!editing && chapters.length) {
  addEventListener('wheel', (event) => {
    if (!fine.matches || reduced.matches || event.ctrlKey || event.shiftKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    if (!(event.target instanceof Element) || event.target.closest('dialog, [aria-modal="true"], input, textarea, select, [contenteditable], .chat__panel, .ed-ui')) return;
    if (document.querySelector('dialog[open], [aria-modal="true"].is-open')) return;
    const now = performance.now();
    if (locked || now < quietUntil) { event.preventDefault(); quietUntil = now + 330; return; }
    const direction = Math.sign(event.deltaY);
    const index = chapters.findIndex((chapter) => {
      const r = chapter.getBoundingClientRect();
      return r.top <= innerHeight * .48 && r.bottom > innerHeight * .48;
    });
    const current = chapters[index];
    const target = chapters[index + direction];
    const bounds = current?.getBoundingClientRect();
    // A tall chapter, open pricing detail or short mobile viewport can still scroll normally.
    const startingHero = page === 'hero' && index === 0 && scrollY < 25;
    const fitsDesktop = bounds && innerWidth >= 900 && bounds.height <= innerHeight * 1.32;
    const readingDetail = Boolean(current?.querySelector('.pricing-detail.is-open'));
    const canStep = Boolean(current && target && bounds && (direction > 0
      ? startingHero || bounds.bottom <= innerHeight + 40 || (fitsDesktop && !readingDetail)
      : bounds.top >= -50));
    const nextInView = nextPage && nextPage.getBoundingClientRect().bottom <= innerHeight;
    const pastLastChapter = chapters.at(-1)!.getBoundingClientRect().bottom <= innerHeight + 40;
    const canRoute = Boolean(direction > 0 && nextPage &&
      (scrollY >= maxY() - 3 || (nextInView && pastLastChapter && index >= 0)));
    if (!canStep && !canRoute) return;
    event.preventDefault();
    if (now - lastWheel > 150 || Math.sign(wheelEnergy) !== direction) wheelEnergy = 0;
    lastWheel = now;
    wheelEnergy += event.deltaY * (event.deltaMode === 1 ? 17 : event.deltaMode === 2 ? innerHeight : 1);
    if (Math.abs(wheelEnergy) < 36) return;
    wheelEnergy = 0;
    if (canStep && current && target) move(current, target);
    else if (nextPage) { locked = true; location.assign(nextPage.href); }
  }, { passive: false });
}
