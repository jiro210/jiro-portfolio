/* Big-topic headings: the words rise one by one when the heading scrolls into view, and again whenever it comes back.
   Motion values follow Lucian UX/UI Prompt #419 (MIT, c) 2026 Seokwoooo; the hero title keeps its own script (hero-words.ts). */
import { isCosmicMotionReduced } from './cosmic-motion';
const root = document.documentElement;
const SEL = [
  'main :is(h1, h2).display', '.gallery-label', '#models-heading', '#skills-heading', '#work-heading', '#process-title', '#services-heading',
  '.section-heading h2', '.page-intro h1',
].join(',');

function split(node: Node, state: { i: number }) {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      if ((child as Element).tagName !== 'BR') split(child, state);
    } else if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim()) {
      const frag = document.createDocumentFragment();
      for (const part of child.textContent.split(/(\s+)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part)) { frag.append(part); continue; }
        const outer = document.createElement('span');
        outer.className = 'hw';
        const inner = document.createElement('span');
        inner.textContent = part;
        inner.setAttribute('aria-hidden', 'true');
        inner.style.setProperty('--i', String(state.i++));
        outer.append(inner);
        frag.append(outer);
      }
      child.replaceWith(frag);
    }
  }
}

function run() {
  if (root.classList.contains('is-editing') || isCosmicMotionReduced()) return;   // editor keeps plain, editable text
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) e.target.classList.toggle('hw-in', e.isIntersecting);
  }, { threshold: 0.35 });
  document.querySelectorAll<HTMLElement>(SEL).forEach((h) => {
    if (h.closest('.hero') || h.dataset.hwHeading || h.querySelector('.hw') || !h.textContent?.trim()) return;
    h.setAttribute('aria-label', h.textContent.replace(/\s+/g, ' ').trim());
    h.dataset.hwHeading = '1';
    split(h, { i: 0 });
    io.observe(h);
  });
}

// wait until saved text from the editor has been applied, so the words animate once with the final copy
if (root.classList.contains('layout-pending')) {
  const mo = new MutationObserver(() => { if (!root.classList.contains('layout-pending')) { mo.disconnect(); run(); } });
  mo.observe(root, { attributes: true, attributeFilter: ['class'] });
} else run();

export {};
