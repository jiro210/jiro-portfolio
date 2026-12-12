/**
 * Makes every visible block of a page selectable in the visual editor (move · scale · rotate · hide) without hand-tagging markup.
 * Each block gets a stable id `auto.<page>.<section>.<tag><n>` and `data-edit-type="panel"` (geometry only: its text is left alone).
 * Runs before the saved layout is applied, so public visitors see the moved result too. Blocks already tagged by hand are kept.
 */
const SKIP = 'script, style, canvas, template, link, meta, [hidden], [aria-hidden="true"], .ed-ui, [data-gallery-pages], [data-gallery-filters]';

const label = (el: HTMLElement) => (el.getAttribute('aria-label') || el.querySelector('h1,h2,h3')?.textContent || el.className.toString().split(' ')[0] || el.tagName).trim().slice(0, 28);

function tag(el: HTMLElement, id: string, base?: string) {
  if (el.dataset.edit || el.closest('[data-edit]')?.matches('[data-edit]:not([data-edit-auto])')) return;
  el.dataset.edit = id; el.dataset.editType = 'panel'; el.dataset.editAuto = '1'; el.dataset.editLabel ||= label(el);
  if (base) el.dataset.editBase = base;
}

export function tagAutoElements() {
  const page = (location.pathname.replace(/^\/vi(?=\/|$)/, '').replace(/\/$/, '').replace(/^\//, '') || 'home').replace(/[^a-z0-9]+/gi, '-');
  // site furniture shared by every page
  for (const [sel, id, base] of [['.brand', 'site.brand'], ['.nav-pill', 'site.nav', '-50% 0'], ['.nav-tools', 'site.tools'], ['.nav-social', 'site.social'], ['.page-dots', 'site.dots'], ['.chat-fab, [data-chat-fab]', 'site.chat']] as const) {
    const el = document.querySelector<HTMLElement>(sel); if (el) tag(el, id, base);
  }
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
  });
}
