/* Hero headline: words rise one by one from below and settle, the last word glows. Motion values follow Lucian UX/UI Prompt #419 (MIT, c) 2026 Seokwoooo. */
import { isCosmicMotionReduced } from './cosmic-motion';
const root = document.documentElement;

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
        inner.style.setProperty('--i', String(state.i++));
        outer.append(inner);
        frag.append(outer);
      }
      child.replaceWith(frag);
    }
  }
}

function run() {
  const h1 = document.querySelector<HTMLElement>('.hero h1 .fragment');
  if (!h1 || h1.dataset.hw === '1') return;
  if (root.classList.contains('is-editing') || isCosmicMotionReduced()) return;   // editor keeps plain, editable text
  const heading = h1.closest('h1');
  heading?.setAttribute('aria-label', h1.textContent?.replace(/\s+/g, ' ').trim() ?? '');
  h1.dataset.hw = '1';
  split(h1, { i: 0 });
  h1.querySelectorAll('.hw > span').forEach((s) => s.setAttribute('aria-hidden', 'true'));
  const words = h1.querySelectorAll('.hw');
  words[words.length - 1]?.classList.add('hw--glow');
}

// wait until saved text from the editor has been applied, so the words animate once with the final copy
if (root.classList.contains('layout-pending')) {
  const mo = new MutationObserver(() => { if (!root.classList.contains('layout-pending')) { mo.disconnect(); run(); } });
  mo.observe(root, { attributes: true, attributeFilter: ['class'] });
} else run();
