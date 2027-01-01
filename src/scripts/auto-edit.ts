/**
 * Makes every visible block of a page selectable in the visual editor (move · scale · rotate · hide) without hand-tagging markup.
 * Each block gets a stable id `auto.<page>.<section>.<tag><n>` and `data-edit-type="panel"` (geometry only: its text is left alone).
 * Three layers: site furniture (logo, nav bar, black hole, footer…), the blocks of the current chapter, and every text frame inside them.
 * Runs before the saved layout is applied, so public visitors see the moved result too. Blocks already tagged by hand are kept.
 */
const SKIP = 'script, style, canvas, template, link, meta, [hidden], [aria-hidden="true"], .ed-ui, [data-gallery-pages], [data-gallery-filters]';

/** text frames and buttons that can be moved on their own */
const LEAF = 'h1, h2, h3, h4, h5, h6, p, blockquote, figcaption, li, dt, dd, small, .eyebrow, a.button, .button, .brand, .scene-rail, .scene-rail a, .footer-links a, .footer-project, .footer-bottom > span, .footer-wm, .footer-discipline, .character-stage__coordinate, [data-edit-leaf]';
/** dynamic or interactive areas that are rebuilt by scripts: they have their own panels, so no per-text tagging */
const NO_LEAF = '[data-gallery], [data-wc-card], .pricing-card, [data-skill-index], [data-vm-grid], .vm-grid, .chat, form, .u448-p, .ed-ui, .wc-lightbox, .vm-modal, .cursor, [data-breakdown], .breakdown, .site-header';

const label = (el: HTMLElement) => (el.getAttribute('aria-label') || el.querySelector('h1,h2,h3')?.textContent || el.className.toString().split(' ')[0] || el.tagName).trim().slice(0, 28);

function tag(el: HTMLElement, id: string, name?: string) {
  if (el.dataset.edit || el.closest('[data-edit]')?.matches('[data-edit]:not([data-edit-auto])')) return;
  el.dataset.edit = id; el.dataset.editType = 'panel'; el.dataset.editAuto = '1'; el.dataset.editLabel ||= name ?? label(el);
}

/** `div0-h1_0` style path from the container to the element: stable as long as the markup is */
function pathOf(el: HTMLElement, root: HTMLElement) {
  const parts: string[] = [];
  for (let node: HTMLElement | null = el; node && node !== root; node = node.parentElement) {
    const same = Array.from(node.parentElement?.children ?? []).filter((c) => c.tagName === node!.tagName);
    parts.unshift(node.tagName.toLowerCase() + same.indexOf(node));
  }
  return parts.join('-');
}

function tagLeaves(root: HTMLElement, prefix: string) {
  root.querySelectorAll<HTMLElement>(LEAF).forEach((leaf) => {
    if (leaf.dataset.edit || leaf.closest(NO_LEAF) || (!leaf.offsetParent && !leaf.matches('.about-doc') && getComputedStyle(leaf).position !== 'fixed')) return;
    if (!leaf.textContent?.trim() && !leaf.querySelector('svg, img')) return;
    tag(leaf, `${prefix}.${pathOf(leaf, root)}`, `${leaf.tagName.toLowerCase()} · ${(leaf.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 20) || '…'}`);
  });
}

export function tagAutoElements() {
  const page = (location.pathname.replace(/^\/vi(?=\/|$)/, '').replace(/\/$/, '').replace(/^\//, '') || 'home').replace(/[^a-z0-9]+/gi, '-');
  // site furniture shared by every page
  for (const [sel, id, name] of [
    ['.brand', 'site.brand', 'Logo'], ['.nav-pill', 'site.nav', 'Nav bar'], ['.nav-tools', 'site.tools', 'Effects · sound · language'], ['.lang', 'site.lang', 'Language'],
    ['.nav-social', 'site.social', 'Social icons'], ['.page-dots', 'site.dots', 'Page dots'], ['.chat__bubbles', 'site.chat', 'Chat button'],
    ['.blackhole:not(.blackhole__particles)', 'site.hole', 'Black hole'], ['.scene-rail', 'site.rail', 'Section rail'],
    ['.character-stage__coordinate', 'site.coord', 'Coordinate text'], ['.site-footer', 'site.footer', 'Footer'],
  ] as const) {
    const el = document.querySelector<HTMLElement>(sel); if (el) tag(el, id, name);
  }
  // text frames of the footer (shared by every page)
  const footer = document.querySelector<HTMLElement>('.site-footer');
  if (footer) tagLeaves(footer, 'site.foot');
  // the blocks of the current chapter
  const main = document.querySelector<HTMLElement>('#main'); if (!main) return;
  main.querySelectorAll<HTMLElement>(':scope > section, :scope > div > section, :scope section[id]').forEach((section, si) => {
    const key = section.id || `s${si}`;
    tag(section, `auto.${page}.${key}`);
    const counts: Record<string, number> = {};
    for (const child of Array.from(section.children) as HTMLElement[]) {
      if (child.matches(SKIP) || !child.offsetParent && getComputedStyle(child).position !== 'fixed') continue;
      const t = child.tagName.toLowerCase(); counts[t] = (counts[t] ?? -1) + 1;
      tag(child, `auto.${page}.${key}.${t}${counts[t]}`);
    }
    tagLeaves(section, `auto.${page}.${key}`);
  });
  // blocks that live outside a <section> (rails, coordinates) still get their text frames
  tagLeaves(main, `auto.${page}.main`);
}
