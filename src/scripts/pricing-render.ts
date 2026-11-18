/** Builds the service / pricing cards from the editor's list (replaces the built-in four). */
import type { PriceItem } from '../lib/layout';

export const ICONS: string[] = [
  '<path d="M24 5 41 14.500v19L24 43 7 33.500v-19Z"/><path d="M7 14.500 24 24l17-9.500M24 24v19"/>',
  '<circle cx="24" cy="24" r="17"/><path d="M19 15.500v17l14-8.500Z"/>',
  '<rect x="6" y="11" width="36" height="26" rx="2"/><path d="M6 17h36M14 11v6M24 11v6M34 11v6"/><path d="M20 24.500v8l7-4Z"/>',
  '<circle cx="24" cy="10" r="4.500"/><path d="M24 15v11M24 20l-10-5M24 20l10 6M24 26l-8 15M24 26l9 15"/><path d="M38 7v9M42 11v-4"/>',
];
export const ICON_NAMES = ['Cube', 'Play', 'Film', 'Dancer'];

let last = '';
export function renderPricing(items: PriceItem[] | null) {
  if (items === null) return;
  const vi = document.documentElement.lang === 'vi';
  const key = JSON.stringify(items) + vi;
  if (key === last) return;
  last = key;
  const grid = document.querySelector<HTMLElement>('.pricing-grid');
  if (!grid) return;
  const quote = vi ? 'Báo giá theo brief' : 'Quote after brief';
  window.dispatchEvent(new Event('portfolio:pricing'));
  grid.replaceChildren(...items.slice(0, 12).map((it, i) => {
    const a = document.createElement('a');
    a.className = 'pricing-card';
    a.dataset.service = it.id || `service-${i + 1}`;
    if (it.detail) a.dataset.detailEn = it.detail;
    if (it.detailVi) a.dataset.detailVi = it.detailVi;
    a.setAttribute('aria-expanded', 'false');
    a.href = it.href && /^(\/|https?:\/\/|mailto:)/i.test(it.href) ? it.href : (vi ? '/vi/contact' : '/contact');
    const idx = document.createElement('span');
    idx.className = 'pricing-card__index';
    idx.textContent = `${String(i + 1).padStart(2, '0')} / ${vi ? 'DỊCH VỤ' : 'SERVICE'}`;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'service-icon');
    svg.setAttribute('viewBox', '0 0 48 48');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = ICONS[(it.icon ?? i) % ICONS.length];   // constant markup, no user data
    const h = document.createElement('h3');
    h.textContent = (vi ? it.nameVi || it.name : it.name || it.nameVi) || '';
    const p = document.createElement('p');
    p.textContent = (vi ? it.summaryVi || it.summary : it.summary || it.summaryVi) || '';
    const price = document.createElement('strong');
    price.dataset.priceLabel = '';
    price.textContent = ((vi ? it.priceVi || it.price : it.price || it.priceVi) || quote) + ' ';
    const arrow = document.createElement('span');
    arrow.className = 'arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↗';
    price.append(arrow);
    a.append(idx, svg, h, p, price);
    return a;
  }));
}

export function readPricingFromDom(): PriceItem[] {
  return [...document.querySelectorAll<HTMLElement>('.pricing-card')].map((c, i) => {
    const label = c.querySelector<HTMLElement>('[data-price-label]');
    const raw = (label?.firstChild?.textContent ?? '').trim();
    const isQuote = /^(quote after brief|báo giá theo brief)$/i.test(raw);
    return {
      id: c.dataset.service ?? `service-${i + 1}`,
      name: c.dataset.nameEn ?? c.querySelector('h3')?.textContent ?? '', nameVi: c.dataset.nameVi ?? '',
      summary: c.dataset.descEn ?? c.querySelector('p')?.textContent ?? '', summaryVi: c.dataset.descVi ?? '',
      price: isQuote ? '' : raw, priceVi: isQuote ? '' : raw, icon: i % ICONS.length,
    };
  });
}
