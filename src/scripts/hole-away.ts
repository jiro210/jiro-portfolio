/**
 * On the inner pages (Hire, Skills, Work, Models, Contact…) the black hole is only a header decoration.
 * Once the visitor scrolls into the content it fades out, so it never glows over cards, text or buttons.
 * The Home page keeps it, because there it is part of the scene.
 */
const root = document.documentElement;
const AWAY = 140;
const BACK = 70;
let frame = 0;

function update() {
  frame = 0;
  const inner = root.dataset.orbit !== 'hero' && root.dataset.orbit !== 'home' && !!root.dataset.orbit && location.pathname.replace(/^\/vi(?=\/|$)/, '').replace(/\/$/, '') !== '';
  const away = inner && scrollY > (root.hasAttribute('data-hole-away') ? BACK : AWAY);
  root.toggleAttribute('data-hole-away', away);
}
addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(update); }, { passive: true });
addEventListener('portfolio:chapter', update);
update();
