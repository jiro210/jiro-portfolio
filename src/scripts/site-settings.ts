/**
 * Applies content saved from the /admin page (stored in Supabase `site_settings`, public read):
 *  - pricing  → text on each service card (empty = keep "Quote after brief")
 *  - works    → replaces the sample cards in the Works carousel
 *  - character.sectionImages → 2D character image per section
 * If Supabase is unreachable or empty, the page simply keeps its built-in content.
 */
import { rest } from '../lib/supabase-public';
import { startLayoutRuntime } from './layout-runtime';

type Row = { key: string; value: any };

async function apply() {
  let rows: Row[] = [];
  try {
    rows = await rest<Row[]>('site_settings?select=key,value');
  } catch {
    return;
  }
  const settings = Object.fromEntries(rows.map((row) => [row.key, row.value]));

  const services = settings.pricing?.services ?? {};
  document.querySelectorAll<HTMLElement>('.pricing-card[data-service]').forEach((card) => {
    const price = String(services[card.dataset.service ?? '']?.price ?? '').trim();
    const label = card.querySelector<HTMLElement>('[data-price-label]');
    if (price && label) label.textContent = price;
  });

  const items = Array.isArray(settings.works?.items) ? settings.works.items.filter((item: any) => item?.title) : [];
  const root = document.querySelector<HTMLElement>('[data-works-carousel]');
  const stage = root?.querySelector<HTMLElement>('[data-wc-stage]');
  if (root && stage && items.length) {
    stage.replaceChildren(
      ...items.slice(0, 24).map((item: any, index: number) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'wc__card';
        card.dataset.wcCard = '';
        card.dataset.index = String(index);
        card.dataset.title = String(item.title);
        card.dataset.category = String(item.category ?? '');
        card.dataset.description = String(item.description ?? '');
        card.dataset.image = String(item.image ?? '');
        card.dataset.video = String(item.video ?? '');
        card.dataset.links = JSON.stringify(Array.isArray(item.links) ? item.links.filter((l: any) => l?.url).slice(0, 8) : []);
        card.dataset.sample = 'false';
        const media = document.createElement('span');
        media.className = 'wc__media';
        if (item.image) {
          const img = document.createElement('img');
          img.src = String(item.image);
          img.alt = String(item.title);
          img.draggable = false;
          media.append(img);
        } else {
          media.append(document.createElement('i'));
        }
        const caption = document.createElement('span');
        caption.className = 'wc__caption';
        const title = document.createElement('b');
        title.textContent = String(item.title);
        const small = document.createElement('small');
        small.textContent = String(item.category ?? '');
        caption.append(title, small);
        card.append(media, caption);
        return card;
      }),
    );
    root.dispatchEvent(new CustomEvent('wc:rebuild'));
  }

  const images = settings.character?.sectionImages;
  if (images && typeof images === 'object') {
    window.dispatchEvent(new CustomEvent('portfolio:section-images', { detail: images }));
  }
}

void apply();
const runtime = startLayoutRuntime();
// The visual editor is only fetched when the owner opens the page with ?edit=1 and has a saved admin session.
if (new URLSearchParams(location.search).get('edit') === '1') {
  void runtime.ready.then(() => import('../editor/editor')).then((m) => m.startEditor(runtime)).catch((e) => console.warn('[editor]', e));
}
