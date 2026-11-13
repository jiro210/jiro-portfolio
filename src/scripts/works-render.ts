/** Builds the Works carousel cards from a list of items (never injects HTML: all text via textContent). */
import type { WorkItem } from '../lib/layout';
import { normalizeUrl } from '../lib/url';

let last = '';
export function renderWorks(items: WorkItem[] | null) {
  if (items === null) return;
  const key = JSON.stringify(items);
  if (key === last) return;
  last = key;
  const root = document.querySelector<HTMLElement>('[data-works-carousel]');
  const stage = root?.querySelector<HTMLElement>('[data-wc-stage]');
  if (!root || !stage) return;
  const real = items.filter(Boolean);
  if (!real.length) return;                      // nothing yet: keep the explanatory sample frames
  stage.replaceChildren(
    ...real.slice(0, 24).map((item, index) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'wc__card';
      card.dataset.wcCard = '';
      card.dataset.index = String(index);
      card.dataset.title = String(item.title || 'Untitled');
      card.dataset.category = String(item.category ?? '');
      card.dataset.description = String(item.description ?? '');
      card.dataset.image = String(item.image ?? '');
      card.dataset.video = String(item.video ?? '');
      card.dataset.links = JSON.stringify((Array.isArray(item.links) ? item.links : []).map((l) => ({ label: String(l?.label ?? ''), url: normalizeUrl(String(l?.url ?? '')) })).filter((l) => l.url).slice(0, 8));
      card.dataset.sample = 'false';
      const media = document.createElement('span');
      media.className = 'wc__media';
      if (item.image) {
        const img = document.createElement('img');
        img.src = String(item.image);
        img.alt = String(item.title || '');
        img.draggable = false;
        media.append(img);
      } else media.append(document.createElement('i'));
      const caption = document.createElement('span');
      caption.className = 'wc__caption';
      const title = document.createElement('b');
      title.textContent = String(item.title || 'Untitled');
      const small = document.createElement('small');
      small.textContent = String(item.category ?? '');
      caption.append(title, small);
      card.append(media, caption);
      return card;
    }),
  );
  root.dispatchEvent(new CustomEvent('wc:rebuild'));
}

/** Reads the cards currently on the page (used to seed the editor from what visitors see). */
export function readWorksFromDom(): WorkItem[] {
  return [...document.querySelectorAll<HTMLElement>('[data-wc-card]')].filter((c) => c.dataset.sample !== 'true').map((c) => {
    let links: WorkItem['links'] = [];
    try { links = JSON.parse(c.dataset.links ?? '[]'); } catch { /* ignore */ }
    return { title: c.dataset.title ?? '', category: c.dataset.category ?? '', description: c.dataset.description ?? '', image: c.dataset.image ?? '', video: c.dataset.video ?? '', links };
  });
}
