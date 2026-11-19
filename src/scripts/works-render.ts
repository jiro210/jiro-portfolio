/** Builds the Works carousel cards from a list of items (never injects HTML: all text via textContent). */
import { defaultCollections, type Collection, type WorkItem } from '../lib/layout';
import { normalizeUrl } from '../lib/url';

let last = '';
let all: WorkItem[] = [];
let cols: Collection[] = defaultCollections();
let active = 'all';

/** Tabs (All + collections) above the carousel; picking one shows only the works ticked into it. */
function buildTabs(root: HTMLElement) {
  const tabs = root.querySelector<HTMLElement>('[data-wc-tabs]');
  if (!tabs) return;
  const real = all.filter(Boolean);
  const list = [{ id: 'all', name: document.documentElement.lang === 'vi' ? 'Tất cả' : 'All' }, ...cols.filter((c) => c.id !== 'illustration')];
  if (!real.length || !cols.some((c) => c.id !== 'illustration')) { tabs.hidden = true; tabs.replaceChildren(); return; }
  tabs.hidden = false;
  tabs.replaceChildren(...list.map((c) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'wc__tab'; b.textContent = c.name; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(c.id === active));
    b.addEventListener('click', () => { active = c.id; last = ''; buildTabs(root); renderWorks(all, cols); });
    return b;
  }));
}

export function renderWorks(items: WorkItem[] | null, collections?: Collection[]) {
  if (items === null) return;
  if (collections) cols = collections;
  all = items;
  if (active !== 'all' && !cols.some((c) => c.id === active)) active = 'all';
  const key = JSON.stringify([items, cols, active]);
  if (key === last) return;
  last = key;
  const root = document.querySelector<HTMLElement>('[data-works-carousel]');
  const stage = root?.querySelector<HTMLElement>('[data-wc-stage]');
  if (!root || !stage) return;
  const real = all.filter(Boolean);
  buildTabs(root);
  if (!real.length) return;                      // nothing yet: keep the explanatory sample frames
  const shown = real.map((item, index) => ({ item, index })).slice(0, 24).filter(({ item }) => !(item.collections ?? []).includes('illustration') && (active === 'all' || (item.collections ?? []).includes(active)));   // illustrations live in their own gallery
  const empty = root.querySelector<HTMLElement>('[data-wc-empty]');
  if (empty) empty.hidden = shown.length > 0;
  stage.hidden = !shown.length;
  stage.replaceChildren(
    ...shown.map(({ item, index }) => {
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
      card.dataset.collections = (item.collections ?? []).join(',');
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
    return { title: c.dataset.title ?? '', category: c.dataset.category ?? '', description: c.dataset.description ?? '', image: c.dataset.image ?? '', video: c.dataset.video ?? '', links, collections: (c.dataset.collections ?? '').split(',').filter(Boolean) };
  });
}
