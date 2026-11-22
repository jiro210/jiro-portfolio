/**
 * Expand one service below its row. Delegated clicks also support cards rebuilt by the layout editor.
 */
const grid = () => document.querySelector<HTMLElement>('.pricing-grid');
let panel: HTMLElement | null = null;
let open: HTMLElement | null = null;
const vi = () => document.documentElement.lang === 'vi';

function ensurePanel(g: HTMLElement) {
  if (panel && panel.parentElement === g) return panel;
  panel?.remove();
  panel = document.createElement('aside');
  panel.className = 'pricing-detail';
  panel.id = 'pricing-expanded-detail';
  panel.hidden = true;
  panel.setAttribute('aria-live', 'polite');
  const text = document.createElement('div');
  text.className = 'pricing-detail__text';
  const h = document.createElement('h3'); const p = document.createElement('p'); const price = document.createElement('strong');
  const cta = document.createElement('a'); cta.className = 'button button--bright pricing-detail__cta';
  text.append(h, p, price, cta);
  panel.append(text);
  g.append(panel);
  return panel;
}

function place(card: HTMLElement, g: HTMLElement) {
  const pn = ensurePanel(g);
  const cards = [...g.querySelectorAll('.pricing-card')];
  const columns = getComputedStyle(g).gridTemplateColumns.trim().split(/\s+/).length;
  const lastInRow = Math.min(cards.length - 1, (Math.floor(cards.indexOf(card) / columns) + 1) * columns - 1);
  cards[lastInRow]?.after(pn);
  return pn;
}

function fill(card: HTMLElement, pn: HTMLElement) {
  const l = vi() ? 'Vi' : 'En';
  const title = card.querySelector('.pricing-card__title')?.textContent ?? '';
  const detail = card.dataset[`detail${l}`] || card.dataset.detailEn || card.dataset.detailVi || card.dataset[`desc${l}`] || card.querySelector('.pricing-card__summary')?.textContent || '';
  const price = (card.querySelector('[data-price-label]')?.firstChild?.textContent ?? '').trim();
  pn.querySelector('h3')!.textContent = title;
  pn.querySelector('p')!.textContent = detail;
  pn.querySelector('strong')!.textContent = price;
  const cta = pn.querySelector<HTMLAnchorElement>('.pricing-detail__cta')!;
  cta.href = card.dataset.briefHref || (vi() ? '/vi/contact' : '/contact');
  cta.textContent = vi() ? 'Gửi brief →' : 'Send a brief →';
}

export function closePricingDetail() {
  const g = open?.closest('.pricing-grid');
  open?.classList.remove('is-open'); open?.setAttribute('aria-expanded', 'false');
  open = null;
  g?.classList.remove('has-open');
  if (panel) { panel.classList.remove('is-open'); panel.hidden = true; }
}

function openCard(card: HTMLElement) {
  const g = grid(); if (!g) return;
  open?.classList.remove('is-open'); open?.setAttribute('aria-expanded', 'false');
  open = card;
  const pn = place(card, g);
  fill(card, pn);
  card.classList.add('is-open'); card.setAttribute('aria-expanded', 'true');
  card.setAttribute('aria-controls', pn.id);
  g.classList.add('has-open');
  pn.hidden = false;
  pn.classList.add('is-open');
}

export function initPricingDetail() {
  document.addEventListener('click', (e) => {
    if (document.documentElement.classList.contains('is-editing')) return;
    const t = e.target as HTMLElement;
    const card = t.closest<HTMLButtonElement>('.pricing-grid button.pricing-card');
    if (card) {
      if (open === card) closePricingDetail(); else openCard(card);
      return;
    }
    if (!open) return;
    if (t.closest('.pricing-detail__text')) return;   // reading the text: stay open
    closePricingDetail();
  });
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !open) return;
    if (panel?.contains(document.activeElement)) open.focus({ preventScroll: true });
    closePricingDetail();
  });
  addEventListener('resize', () => { if (open) { const g = grid(); if (g) place(open, g); } });
  // the layout loader rebuilds the cards: drop the open state and keep the panel inside the grid
  window.addEventListener('portfolio:pricing', () => { closePricingDetail(); panel = null; });
}
