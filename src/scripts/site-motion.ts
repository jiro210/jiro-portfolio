const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

if (!reducedMotion && 'IntersectionObserver' in window) {
  document.documentElement.classList.add('reveal-ready');
  const revealObserver = new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    }
  }, { threshold: 0.14, rootMargin: '0px 0px -5% 0px' });

  const observe = () => document.querySelectorAll<HTMLElement>('[data-reveal]:not(.is-visible)').forEach((element) => revealObserver.observe(element));
  observe();
  addEventListener('portfolio:chapter', observe);
}

const menuToggle = document.querySelector<HTMLButtonElement>('.menu-toggle');
const menu = document.querySelector<HTMLElement>('#primary-navigation');
const menuLabel = menuToggle?.querySelector<HTMLElement>('span:first-child');
const menuSymbol = menuToggle?.querySelector<HTMLElement>('span:last-child');
const mobileViewport = window.matchMedia('(max-width: 760px)');
document.documentElement.classList.add('menu-ready');

const sceneLinks = [...document.querySelectorAll<HTMLAnchorElement>('[data-scene-link]')];
const sceneSections = sceneLinks
  .map((link) => ({ link, section: document.getElementById(link.hash.slice(1)) }))
  .filter((entry): entry is { link: HTMLAnchorElement; section: HTMLElement } => Boolean(entry.section));
const setActiveScene = (sectionId: string) => {
  document.documentElement.dataset.scene = sectionId;
  for (const { link } of sceneSections) {
    if (link.dataset.sceneLink === sectionId) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
};

if ('IntersectionObserver' in window && sceneSections.length) {
  const sceneObserver = new IntersectionObserver((entries) => {
    if (document.documentElement.dataset.orbit !== 'hero') return;
    const visible = entries.filter((entry) => entry.isIntersecting)
      .sort((left, right) => right.intersectionRatio - left.intersectionRatio)[0];
    const activeId = visible?.target.id;
    const activeLink = sceneSections.find(({ section }) => section.id === activeId);
    if (activeLink) setActiveScene(activeLink.link.dataset.sceneLink ?? 'hero');
  }, { threshold: [0.18, 0.38, 0.62], rootMargin: '-18% 0px -18% 0px' });
  for (const { section } of sceneSections) sceneObserver.observe(section);
}

const updateSceneProgress = () => {
  const range = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  document.documentElement.style.setProperty('--scene-progress', String(window.scrollY / range));
};
window.addEventListener('scroll', updateSceneProgress, { passive: true });
updateSceneProgress();

const exhibit = document.querySelector<HTMLElement>('[data-exhibit-motion]');
if (exhibit && !reducedMotion && window.matchMedia('(pointer: fine)').matches) {
  const onExhibitPointer = (event: PointerEvent) => {
    const bounds = exhibit.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) / Math.max(1, bounds.width) - 0.5) * 2;
    const y = ((event.clientY - bounds.top) / Math.max(1, bounds.height) - 0.5) * 2;
    exhibit.style.setProperty('--exhibit-rotate-y', `${x * 5}deg`);
    exhibit.style.setProperty('--exhibit-rotate-x', `${y * -3.5}deg`);
    exhibit.style.setProperty('--exhibit-shift-x', `${x * 7}px`);
    exhibit.style.setProperty('--exhibit-shift-y', `${y * 5}px`);
  };
  const resetExhibitPointer = () => {
    exhibit.style.setProperty('--exhibit-rotate-y', '0deg');
    exhibit.style.setProperty('--exhibit-rotate-x', '0deg');
    exhibit.style.setProperty('--exhibit-shift-x', '0px');
    exhibit.style.setProperty('--exhibit-shift-y', '0px');
  };
  exhibit.addEventListener('pointermove', onExhibitPointer, { passive: true });
  exhibit.addEventListener('pointerleave', resetExhibitPointer);
}

const setMenuOpen = (open: boolean) => {
  menuToggle?.setAttribute('aria-expanded', String(open));
  menu?.classList.toggle('is-open', open && mobileViewport.matches);
  if (menuLabel) menuLabel.textContent = open
    ? (document.documentElement.lang === 'vi' ? 'Đóng' : 'Close')
    : (document.documentElement.lang === 'vi' ? 'Điều hướng' : 'Menu');
  if (menuSymbol) menuSymbol.textContent = open ? '×' : '+';
};

menuToggle?.addEventListener('click', (event) => setMenuOpen((event.currentTarget as HTMLButtonElement).getAttribute('aria-expanded') !== 'true'));
menu?.querySelectorAll<HTMLAnchorElement>('a').forEach((link) => link.addEventListener('click', () => setMenuOpen(false)));
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') setMenuOpen(false);
});
mobileViewport.addEventListener('change', () => setMenuOpen(false));
