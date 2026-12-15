/* Page-number bar after Lucian UX/UI Prompt #449 (MIT, c) 2026 Seokwoooo: a pill springs between the numbers, numbers and ellipses roll into each other,
   the bar keeps the same number of slots (max 7) so it never changes width. */
export type PaginationOptions = {
  pageLabel: (n: number) => string;
  prevLabel: string;
  nextLabel: string;
  onChange: (page: number) => void;   // 1-based
};

const SLOT = 7;
const STEP = 42;   // slot width 40 + gap 2

/** The 1-based pages (or '' for an ellipsis) shown in the slots. */
function windowOf(total: number, c: number): (number | '')[] {
  if (total <= SLOT) return Array.from({ length: total }, (_, i) => i + 1);
  if (c <= 4) return [1, 2, 3, 4, 5, '', total];
  if (c >= total - 3) return [1, '', total - 4, total - 3, total - 2, total - 1, total];
  return [1, '', c - 1, c, c + 1, '', total];
}

export function createPagination(host: HTMLElement, opts: PaginationOptions) {
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  host.classList.add('pg');
  const prev = document.createElement('button'); prev.type = 'button'; prev.className = 'pg-ar'; prev.setAttribute('aria-label', opts.prevLabel);
  prev.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5"/></svg>';
  const next = document.createElement('button'); next.type = 'button'; next.className = 'pg-ar'; next.setAttribute('aria-label', opts.nextLabel);
  next.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5"/></svg>';
  const row = document.createElement('div'); row.className = 'pg-sl';
  const pill = document.createElement('span'); pill.className = 'pg-pill'; pill.setAttribute('aria-hidden', 'true');
  row.append(pill);
  const live = document.createElement('p'); live.className = 'pg-live'; live.setAttribute('role', 'status');
  host.replaceChildren(prev, row, next, live);

  let total = 1, cur = 1;
  const slots: HTMLButtonElement[] = [];

  const go = (n: number) => { n = Math.max(1, Math.min(total, n)); if (n !== cur) opts.onChange(n); };
  prev.addEventListener('click', () => go(cur - 1));
  next.addEventListener('click', () => go(cur + 1));

  function ensureSlots(count: number) {
    while (slots.length < count) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'pg-n'; b.innerHTML = '<span></span>';
      b.addEventListener('click', () => { const v = b.getAttribute('data-v'); if (v) go(+v); });
      row.append(b); slots.push(b);
    }
    while (slots.length > count) { slots.pop()!.remove(); }
    row.style.setProperty('--n', String(count));
  }

  /** Show page `current` of `count` (1-based). Call after every change; the numbers animate only when they actually change. */
  function set(count: number, current: number) {
    const back = current < cur;
    const changed = current !== cur || count !== total;
    total = Math.max(1, count); cur = Math.max(1, Math.min(total, current));
    const win = windowOf(total, cur);
    ensureSlots(win.length);
    win.forEach((v, k) => {
      const b = slots[k], old = b.getAttribute('data-v');
      b.classList.toggle('is-dots', v === '');
      if (v === '') { b.setAttribute('aria-hidden', 'true'); b.tabIndex = -1; b.removeAttribute('aria-label'); }
      else { b.removeAttribute('aria-hidden'); b.tabIndex = 0; b.setAttribute('aria-label', opts.pageLabel(v)); }
      if (v === cur) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      if (old === String(v)) return;
      b.setAttribute('data-v', String(v));
      const txt = v === '' ? '…' : String(v);
      if (old === null || reduced()) { b.firstElementChild!.textContent = txt; b.querySelectorAll('.is-out').forEach((s) => s.remove()); return; }
      b.querySelectorAll('.is-out').forEach((s) => s.remove());
      const o = b.querySelector('span')!, s = document.createElement('span');
      s.textContent = txt; s.className = 'is-in';
      b.classList.toggle('is-back', back);
      o.className = 'is-out'; b.append(s);
      setTimeout(() => { if (o.isConnected) o.remove(); }, 320);
    });
    const place = () => { const t = slots[win.indexOf(cur)]; pill.style.setProperty('--x', (t ? t.offsetLeft : win.indexOf(cur) * STEP) + 'px'); pill.style.width = pill.style.height = ''; };
    place();
    if (!row.dataset.rs) { row.dataset.rs = '1'; addEventListener('resize', () => { const t = row.querySelector('[aria-current]') as HTMLElement | null; if (t) pill.style.setProperty('--x', t.offsetLeft + 'px'); }); }
    if (changed && !reduced()) { pill.classList.remove('is-sq'); void pill.offsetWidth; pill.classList.add('is-sq'); }
    prev.disabled = cur === 1; next.disabled = cur === total;
    if (changed) live.textContent = opts.pageLabel(cur);
  }
  return { set };
}
