/* Language picker after Lucian UX/UI Prompt #448 and text swap after #267 (MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#448 · #267).
   The globe opens a list; picking the other language rolls the label, swaps the menu words (slide up and out, new words in) and then opens that language's page. */
import { isCosmicMotionReduced } from './cosmic-motion';
const root = document.querySelector<HTMLElement>('[data-lang]');
if (root) {
  const reduced = () => isCosmicMotionReduced();
  const button = root.querySelector<HTMLButtonElement>('.u448-b')!;
  const list = root.querySelector<HTMLElement>('.u448-p')!;
  const label = root.querySelector<HTMLElement>('.u448-lb')!;
  const globe = root.querySelector<HTMLElement>('.u448-g')!;
  const live = root.querySelector<HTMLElement>('.u448-live')!;
  const options = [...root.querySelectorAll<HTMLElement>('.u448-o')];
  const current = root.dataset.locale === 'vi' ? 'vi' : 'en';
  let active = Math.max(0, options.findIndex((o) => o.dataset.locale === current));
  let busy = false;

  const uid = 'lg' + Math.random().toString(36).slice(2, 7);
  const clip = globe.querySelector('clipPath')!;
  clip.id = uid + 'c';
  globe.querySelector('.clip')!.setAttribute('clip-path', `url(#${clip.id})`);
  list.id = uid + 'p';
  button.setAttribute('aria-controls', list.id);
  options.forEach((o, k) => { o.id = uid + 'o' + k; o.setAttribute('aria-selected', String(o.dataset.locale === current)); });

  const fit = () => { const s = label.querySelector<HTMLElement>('span:not(.is-out)'); if (s) label.style.width = s.offsetWidth + 'px'; };
  fit();
  document.fonts?.ready.then(fit);

  const setActive = (k: number) => {
    active = (k + options.length) % options.length;
    options.forEach((o, n) => o.classList.toggle('is-act', n === active));
    list.setAttribute('aria-activedescendant', options[active].id);
  };
  const open = () => { root.classList.add('is-open'); button.setAttribute('aria-expanded', 'true'); setActive(active); list.focus({ preventScroll: true }); };
  const close = (back = false) => {
    root.classList.remove('is-open');
    button.setAttribute('aria-expanded', 'false');
    options.forEach((o) => o.classList.remove('is-act'));
    if (back) button.focus({ preventScroll: true });
  };

  /* #267: every menu word slides up and out, then the other language slides in */
  const swapWords = () => {
    const links = [...document.querySelectorAll<HTMLAnchorElement>('.nav-pill a[data-alt]')];
    links.forEach((link, n) => {
      const next = link.dataset.alt ?? '';
      const holder = document.createElement('span');
      holder.className = 'u267-sw';
      const inner = document.createElement('span');
      inner.textContent = link.textContent;
      holder.append(inner);
      link.replaceChildren(holder);
      window.setTimeout(() => {
        holder.classList.add('is-go');
        window.setTimeout(() => { inner.textContent = next; holder.classList.remove('is-go'); void holder.offsetWidth; holder.classList.add('is-in'); }, 260);
      }, n * 45);
    });
    return links.length * 45 + 260 + 380;
  };

  const pick = (k: number) => {
    close(true);
    const option = options[k];
    if (busy || option.dataset.locale === current) return;
    busy = true;
    const name = option.querySelector('span')!.textContent ?? '';
    options.forEach((o, n) => o.setAttribute('aria-selected', String(n === k)));
    const old = label.querySelector('span')!;
    const next = document.createElement('span');
    next.textContent = name; next.lang = option.lang; next.className = 'is-in';
    old.classList.add('is-out');
    label.append(next);
    window.setTimeout(() => old.remove(), 420);
    fit();
    globe.classList.remove('is-spin'); void globe.offsetWidth; globe.classList.add('is-spin');
    live.textContent = (current === 'vi' ? 'Ngôn ngữ: ' : 'Language: ') + name;
    const go = () => { const href = document.querySelector<HTMLAnchorElement>('.locale-switch')?.href; if (href) location.assign(href); else busy = false; };
    if (reduced() || document.documentElement.classList.contains('is-editing')) go();
    else window.setTimeout(go, swapWords());
  };

  button.addEventListener('click', () => (root.classList.contains('is-open') ? close() : open()));
  button.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(); } });
  options.forEach((o, k) => {
    o.addEventListener('click', () => pick(k));
    o.addEventListener('pointerenter', () => { if (root.classList.contains('is-open')) setActive(k); });
  });
  list.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(options.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(active); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === 'Tab') close();
  });
  document.addEventListener('pointerdown', (e) => { if (root.classList.contains('is-open') && !root.contains(e.target as Node)) close(); }, true);
}

export {};
