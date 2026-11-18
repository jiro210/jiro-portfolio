/**
 * Commission cards: clicking one enlarges it a little, dims the others and slides its details out to the right of the card.
 * Clicking anywhere outside the detail text (or Esc) puts everything back. Cards are re-created by the layout loader, so this
 * listens on the grid and builds the panel lazily.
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
  const wide = matchMedia('(min-width: 900px)').matches;
  const grow = wide ? 0.07 : 0.02;   // the card scales to 1.14 (phones 1.04), so each edge moves out by half of that
  pn.classList.toggle('is-below', !wide);
  pn.classList.remove('is-left');
  if (wide) {
    const w = Math.min(380, Math.max(260, innerWidth * 0.26));
    const right = card.offsetLeft + card.offsetWidth * (1 + grow) + 12;
    // normally the details slide out to the right; when the card is at the screen edge there is no room, so they open to its left
    const room = g.getBoundingClientRect().left + right + w <= innerWidth - 16;
    pn.classList.toggle('is-left', !room);
    pn.style.left = `${room ? right : card.offsetLeft - card.offsetWidth * grow - 12 - w}px`;
    pn.style.top = `${card.offsetTop - card.offsetHeight * grow}px`;
    pn.style.width = `${w}px`;
    pn.style.height = `${card.offsetHeight * (1 + grow * 2)}px`;
  } else {
    pn.style.left = `${card.offsetLeft}px`;
    pn.style.top = `${card.offsetTop + card.offsetHeight * (1 + grow) + 10}px`;
    pn.style.width = `${card.offsetWidth}px`;
    pn.style.height = '';
  }
  return pn;
}

function fill(card: HTMLElement, pn: HTMLElement) {
  const l = vi() ? 'Vi' : 'En';
  const title = card.querySelector('h3')?.textContent ?? '';
  const detail = card.dataset[`detail${l}`] || card.dataset.detailEn || card.dataset.detailVi || card.dataset[`desc${l}`] || card.querySelector('p')?.textContent || '';
  const price = (card.querySelector('[data-price-label]')?.firstChild?.textContent ?? '').trim();
  pn.querySelector('h3')!.textContent = title;
  pn.querySelector('p')!.textContent = detail;
  pn.querySelector('strong')!.textContent = price;
  const cta = pn.querySelector<HTMLAnchorElement>('.pricing-detail__cta')!;
  cta.href = (card as HTMLAnchorElement).href || (vi() ? '/vi/contact' : '/contact');
  cta.textContent = vi() ? 'Gửi brief →' : 'Send a brief →';
}

export function closePricingDetail() {
  const g = grid();
  if (!g) return;
  open?.classList.remove('is-open'); open?.setAttribute('aria-expanded', 'false');
  open = null;
  g.classList.remove('has-open');
  panel?.classList.remove('is-open');
}

function openCard(card: HTMLElement) {
  const g = grid(); if (!g) return;
  open?.classList.remove('is-open'); open?.setAttribute('aria-expanded', 'false');
  open = card;
  const pn = place(card, g);
  fill(card, pn);
  card.classList.add('is-open'); card.setAttribute('aria-expanded', 'true');
  g.classList.add('has-open');
  requestAnimationFrame(() => pn.classList.add('is-open'));
}

export function initPricingDetail() {
  document.addEventListener('click', (e) => {
    if (document.documentElement.classList.contains('is-editing')) return;
    const t = e.target as HTMLElement;
    const card = t.closest<HTMLElement>('.pricing-grid .pricing-card');
    if (card) { e.preventDefault(); if (open === card) closePricingDetail(); else openCard(card); return; }
    if (!open) return;
    if (t.closest('.pricing-detail__text')) return;   // reading the text: stay open
    closePricingDetail();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closePricingDetail(); });
  addEventListener('resize', () => { if (open) { const g = grid(); if (g) place(open, g); } });
  // the layout loader rebuilds the cards: drop the open state and keep the panel inside the grid
  window.addEventListener('portfolio:pricing', () => { open = null; grid()?.classList.remove('has-open'); panel = null; });
}
