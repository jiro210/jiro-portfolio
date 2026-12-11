import { goChapter } from './chapter-router';

// Natural scrolling: the page scrolls like any website. Moving between pages is done with the
// menu, the page dots, the "next" buttons or the Left / Right arrow keys.
const root = document.documentElement;
const editing = new URLSearchParams(location.search).get('edit') === '1';
const prefix = root.lang === 'vi' ? '/vi' : '';
const clean = (path: string) => path.replace(/^\/vi(?=\/|$)/, '').replace(/\/$/, '') || '/';

if (!editing) {
  // Keep the planets’ previous destination across genuine page navigation.
  addEventListener('pagehide', () => {
    try { sessionStorage.setItem('jiro-orbit', JSON.stringify({ page: root.dataset.orbit ?? 'hero', at: Date.now() })); } catch { /* optional storage */ }
  });
  // Old bookmarks still lead to the same content.
  if ((location.pathname === '/' || /^\/vi\/?$/.test(location.pathname)) && /^#(skills|illustration|gallery|contact)$/.test(location.hash)) {
    const route = location.hash.slice(1).replace('illustration', 'gallery');
    location.replace((root.lang === 'vi' ? '/vi/' : '/') + route + '/');
  }

  const chain = ['/', '/models', '/gallery', '/hire', '/contact'];
  addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const target = event.target;
    if (target instanceof Element && target.closest('input, textarea, select, [contenteditable], dialog, [aria-modal="true"], .ed-ui, canvas, [role="slider"]')) return;
    if (document.querySelector('dialog[open], [aria-modal="true"].is-open')) return;
    const here = clean(location.pathname);
    const current = chain.findIndex((p) => p === here || (p !== '/' && here.startsWith(p + '/')));
    const next = chain[current + (event.key === 'ArrowRight' ? 1 : -1)];
    if (current < 0 || !next) return;
    event.preventDefault();
    goChapter(prefix + (next === '/' ? '/' : next));
  });
}
