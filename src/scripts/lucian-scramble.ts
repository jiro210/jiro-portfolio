/* Scramble-decoding labels after Lucian UX/UI Prompt #245 (MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#245).
   Small caps labels (eyebrows, hero kicker, caption) spin through random symbols and settle left to right when they scroll into view;
   hover a label to decode it once more. The editor is left alone. */
import { motionQuery } from './cosmic-motion';
const GLYPH = '!<>-_/[]{}=+~^?#%&@$01';
const SEL = '.eyebrow, .hero-kicker, .hero-caption b, .not-found__code';
const root = document.documentElement;
const reduced = motionQuery;

type Cell = { node: Text; orig: string };
const state = new WeakMap<HTMLElement, { cells: Cell[]; raf: number }>();

function textNodes(el: Element, out: Text[] = []) {
  el.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE && n.nodeValue?.trim()) out.push(n as Text);
    else if (n.nodeType === Node.ELEMENT_NODE && !(n as Element).matches('[aria-hidden="true"]')) textNodes(n as Element, out);
  });
  return out;
}

function decode(el: HTMLElement) {
  const st = state.get(el);
  if (!st) return;
  cancelAnimationFrame(st.raf);
  const total = st.cells.reduce((n, c) => n + c.orig.length, 0);
  const dur = Math.min(1300, 520 + total * 22), t0 = performance.now();
  const tick = (now: number) => {
    const p = Math.min(1, (now - t0) / dur);
    let seen = 0;
    for (const c of st.cells) {
      let s = '';
      for (let i = 0; i < c.orig.length; i++, seen++) {
        const ch = c.orig[i];
        s += /\s/.test(ch) || seen / total < p - 0.05 ? ch : GLYPH[(Math.random() * GLYPH.length) | 0];
      }
      c.node.nodeValue = s;
    }
    if (p < 1) st.raf = requestAnimationFrame(tick);
    else st.cells.forEach((c) => { c.node.nodeValue = c.orig; });
  };
  st.raf = requestAnimationFrame(tick);
}

function run() {
  if (root.classList.contains('is-editing') || reduced.matches) return;
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { decode(e.target as HTMLElement); io.unobserve(e.target); }
  }, { threshold: 0.6 });
  document.querySelectorAll<HTMLElement>(SEL).forEach((el) => {
    if (state.has(el) || !el.textContent?.trim()) return;
    const cells = textNodes(el).map((node) => ({ node, orig: node.nodeValue ?? '' }));
    if (!cells.length) return;
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    state.set(el, { cells, raf: 0 });
    el.addEventListener('pointerenter', () => decode(el));
    io.observe(el);
  });
}

if (root.classList.contains('layout-pending')) {
  const mo = new MutationObserver(() => { if (!root.classList.contains('layout-pending')) { mo.disconnect(); run(); } });
  mo.observe(root, { attributes: true, attributeFilter: ['class'] });
} else run();

export {};
