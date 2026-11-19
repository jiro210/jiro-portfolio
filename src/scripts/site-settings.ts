/**
 * Applies content saved from the /admin page (stored in Supabase `site_settings`, public read):
 *  - pricing  → text on each service card (empty = keep "Quote after brief")
 *  - works    → replaces the sample cards in the Works carousel
 *  - character.sectionImages → 2D character image per section
 * If Supabase is unreachable or empty, the page simply keeps its built-in content.
 */
import { rest } from '../lib/supabase-public';
import { startLayoutRuntime } from './layout-runtime';
import { initStageScroll } from './stage-scroll';
import { renderWorks } from './works-render';
import { renderIllustrations } from './illustration-render';
import type { WorkItem } from '../lib/layout';
import { initPricingDetail } from './pricing-detail';

type Row = { key: string; value: any };

async function apply() {
  await (window as any).__layoutRuntime?.ready;
  let rows: Row[] = [];
  try {
    rows = await rest<Row[]>('site_settings?select=key,value');
  } catch {
    return;
  }
  const settings = Object.fromEntries(rows.map((row) => [row.key, row.value]));

  const services = settings.pricing?.services ?? {};
  if ((window as any).__layoutRuntime?.layout.pricing.items === null) document.querySelectorAll<HTMLElement>('.pricing-card[data-service]').forEach((card) => {
    const price = String(services[card.dataset.service ?? '']?.price ?? '').trim();
    const label = card.querySelector<HTMLElement>('[data-price-label]');
    if (price && label) label.textContent = price;
  });

  // Works saved in the visual editor win; the older `works` setting is only used until the editor saves its own list.
  if ((window as any).__layoutRuntime?.layout.works.items === null) {
    const items = Array.isArray(settings.works?.items) ? settings.works.items.filter((item: any) => item?.title) : [];
    const works: WorkItem[] = items.map((i: any) => ({
      title: String(i.title), category: String(i.category ?? ''), description: String(i.description ?? ''),
      image: String(i.image ?? ''), video: String(i.video ?? ''), links: Array.isArray(i.links) ? i.links : [],
      collections: Array.isArray(i.collections) ? i.collections :
        i.collection === 'illustration' || i.format === 'illustration' ? ['illustration'] : [],
    }));
    renderWorks(works);
    renderIllustrations(works);
  }

  const images = settings.character?.sectionImages;
  if (images && typeof images === 'object') {
    window.dispatchEvent(new CustomEvent('portfolio:section-images', { detail: images }));
  }
}

if (document.querySelector('[data-stage-scroll]')) initStageScroll();
initPricingDetail();
const runtime = startLayoutRuntime();
void apply();
// The visual editor is only fetched when the owner opens the page with ?edit=1 and has a saved admin session.
if (new URLSearchParams(location.search).get('edit') === '1') {
  void runtime.ready.then(() => import('../editor/editor')).then((m) => m.startEditor(runtime)).catch((e) => console.warn('[editor]', e));
}
