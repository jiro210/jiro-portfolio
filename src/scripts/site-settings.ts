/**
 * Applies content saved from the /admin page (stored in Supabase `site_settings`, public read):
 *  - pricing  → text on each service card (empty = keep "Quote after brief")
 *  - works    → replaces the sample cards in the Works carousel
 *  - character.sectionImages → 2D character image per section
 * If Supabase is unreachable or empty, the page simply keeps its built-in content.
 */
import { rest } from '../lib/supabase-public';
import { startLayoutRuntime, type LayoutRuntime } from './layout-runtime';
import { initStageScroll } from './stage-scroll';
import { normalizeLayout, sortGalleryUploads, type WorkItem } from '../lib/layout';
import { initPricingDetail } from './pricing-detail';

type Row = { key: string; value: any };

const settingsCache = 'jiro-public-settings';
let settings: Record<string, any> = {};
async function apply(runtime: LayoutRuntime) {
  let rows: Row[] = [];
  try {
    rows = await rest<Row[]>('site_settings?select=key,value&key=in.(layout,works,pricing,character)', { signal: AbortSignal.timeout(3200) }) ?? [];
    try {
      const serialized = JSON.stringify(rows);
      if (serialized.length < 250_000) sessionStorage.setItem(settingsCache, serialized);
    } catch { /* Optional cache. */ }
  } catch {
    try { rows = JSON.parse(sessionStorage.getItem(settingsCache) ?? '[]'); } catch { /* Built-in layout is available offline. */ }
  }
  settings = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  const layout = normalizeLayout(settings.layout);

  // Works saved in the visual editor win; the older `works` setting is only used until the editor saves its own list.
  if (layout.works.items === null && settings.works) {
    const items = Array.isArray(settings.works?.items) ? settings.works.items.filter((item: any) => item?.title) : [];
    const works: WorkItem[] = items.map((i: any) => ({
      title: String(i.title), category: String(i.category ?? ''), description: String(i.description ?? ''),
      image: String(i.image ?? ''), video: String(i.video ?? ''), links: Array.isArray(i.links) ? i.links : [],
      collections: Array.isArray(i.collections) ? i.collections :
        i.collection === 'illustration' || i.format === 'illustration' ? ['illustration'] : [],
    }));
    runtime.legacyWorks = sortGalleryUploads(works);
  }
  runtime.set(layout, { script: true });
  applyLegacyPresentation(layout);
}

function applyLegacyPresentation(layout: LayoutRuntime['layout']) {
  const services = settings.pricing?.services ?? {};
  if (layout.pricing.items === null) document.querySelectorAll<HTMLElement>('.pricing-card[data-service]').forEach((card) => {
    const price = String(services[card.dataset.service ?? '']?.price ?? '').trim();
    const label = card.querySelector<HTMLElement>('[data-price-label]');
    if (price && label) label.textContent = price;
  });

  const images = settings.character?.sectionImages;
  if (images && typeof images === 'object') {
    window.dispatchEvent(new CustomEvent('portfolio:section-images', { detail: images }));
  }
}

if (document.querySelector('[data-stage-scroll]')) initStageScroll();
initPricingDetail();
const runtime = startLayoutRuntime();
const hydrated = apply(runtime).finally(() => {
  // data has arrived (or failed): the loading frames give way to real works, or to the "coming soon" note
  document.querySelectorAll('[data-wc-loading]').forEach((root) => {
    const soon = root.querySelector<HTMLElement>('.wc__soon');
    if (soon) soon.textContent = soon.dataset.text ?? '';
    root.removeAttribute('data-wc-loading');
  });
  requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.remove('layout-pending')));
});
addEventListener('portfolio:chapter', () => {
  runtime.set(runtime.layout, { script: false });
  applyLegacyPresentation(runtime.layout);
});
// The visual editor is only fetched when the owner opens the page with ?edit=1 and has a saved admin session.
if (new URLSearchParams(location.search).get('edit') === '1') {
  void hydrated.then(() => import('../editor/editor')).then((m) => m.startEditor(runtime)).catch((e) => console.warn('[editor]', e));
}
