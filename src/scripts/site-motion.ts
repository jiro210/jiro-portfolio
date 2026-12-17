import { isCosmicMotionReduced } from './cosmic-motion';
const reducedMotion = isCosmicMotionReduced();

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

const getSceneSections = () => [...document.querySelectorAll<HTMLAnchorElement>('[data-scene-link]')]
  .map((link) => ({ link, section: document.getElementById(link.hash.slice(1)) }))
  .filter((entry): entry is { link: HTMLAnchorElement; section: HTMLElement } => Boolean(entry.section));
let sceneSections = getSceneSections();
const setActiveScene = (sectionId: string) => {
  if (document.documentElement.dataset.scene === sectionId &&
    sceneSections.some(({ link }) => link.dataset.sceneLink === sectionId && link.hasAttribute('aria-current'))) return;
  document.documentElement.dataset.scene = sectionId;
  for (const { link } of sceneSections) {
    if (link.dataset.sceneLink === sectionId) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
};

let scrollFrame = 0;
const updateSceneProgress = () => {
  scrollFrame = 0;
  const range = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  document.documentElement.style.setProperty('--scene-progress', String(window.scrollY / range));
  const center = window.innerHeight * .46;
  const active = sceneSections.findLast(({ section }) => section.getBoundingClientRect().top <= center);
  if (active) setActiveScene(active.link.dataset.sceneLink ?? 'hero');
};
const scheduleSceneUpdate = () => { if (!scrollFrame) scrollFrame = requestAnimationFrame(updateSceneProgress); };
window.addEventListener('scroll', scheduleSceneUpdate, { passive: true });
window.addEventListener('resize', scheduleSceneUpdate);
window.addEventListener('portfolio:chapter', () => {
  sceneSections = getSceneSections();
  scheduleSceneUpdate();
});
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
