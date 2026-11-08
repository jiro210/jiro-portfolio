/**
 * Works coverflow: centre card sharp and large, neighbours step back (smaller, darker, blurred).
 * Drag with mouse/touch, arrow keys or buttons to browse; click the centre card to open a
 * smooth zoom view (FLIP animation from the card to the centre of the screen).
 */
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = 'cubic-bezier(.2,.8,.2,1)';

function mount(root: HTMLElement) {
  const stage = root.querySelector<HTMLElement>('[data-wc-stage]')!;
  const lightbox = root.querySelector<HTMLElement>('[data-wc-lightbox]')!;
  const figure = root.querySelector<HTMLElement>('[data-wc-figure]')!;
  const media = root.querySelector<HTMLElement>('[data-wc-lightbox-media]')!;
  let cards = [...root.querySelectorAll<HTMLButtonElement>('[data-wc-card]')];
  if (!stage || !cards.length) return;

  let pos = Math.floor((cards.length - 1) / 2);
  let target = pos;
  let dragging = false;
  let moved = 0;
  let startX = 0;
  let startPos = 0;
  let lastX = 0;
  let lastT = 0;
  let velocity = 0;
  let raf = 0;
  let captured = false;

  const spacing = () => Math.min(360, Math.max(190, stage.clientWidth * 0.27));

  const render = () => {
    const gap = spacing();
    cards.forEach((card, i) => {
      const off = i - pos;
      const a = Math.abs(off);
      const clamp = Math.max(-1, Math.min(1, off));
      const x = Math.sign(off) * (Math.min(a, 1) * gap + Math.max(0, a - 1) * gap * 0.82);
      const scale = 1 - Math.min(a, 2.2) * 0.17;
      const dim = Math.min(a, 2) / 2;
      card.style.transform = `translate3d(calc(-50% + ${x}px), -50%, ${-a * 90}px) rotateY(${-clamp * 16}deg) scale(${scale})`;
      card.style.filter = `blur(${(dim * 3.2).toFixed(2)}px) brightness(${(1 - dim * 0.5).toFixed(2)})`;
      card.style.opacity = String(Math.max(0, 1 - Math.max(0, a - 2.1) * 1.4));
      card.style.zIndex = String(100 - Math.round(a * 10));
      card.classList.toggle('is-center', a < 0.5);
      card.tabIndex = a < 0.5 ? 0 : -1;
      card.style.pointerEvents = a > 2.6 ? 'none' : 'auto';
    });
  };

  const animate = () => {
    cancelAnimationFrame(raf);
    const step = () => {
      pos += (target - pos) * (reduced ? 1 : 0.14);
      if (Math.abs(target - pos) < 0.001) pos = target;
      render();
      if (pos !== target) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };
  const goTo = (index: number) => {
    target = Math.max(0, Math.min(cards.length - 1, Math.round(index)));
    animate();
  };

  stage.addEventListener('pointerdown', (event) => {
    if ((event as PointerEvent).button > 0) return;
    dragging = true;
    moved = 0;
    startX = lastX = (event as PointerEvent).clientX;
    startPos = pos;
    lastT = performance.now();
    velocity = 0;
    cancelAnimationFrame(raf);
    captured = false;
  });
  stage.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const x = (event as PointerEvent).clientX;
    moved = Math.max(moved, Math.abs(x - startX));
    if (!captured && moved > 6) {
      captured = true;
      stage.classList.add('is-dragging');
      stage.setPointerCapture((event as PointerEvent).pointerId);
    }
    if (!captured) return;
    pos = Math.max(-0.3, Math.min(cards.length - 0.7, startPos - (x - startX) / spacing()));
    const now = performance.now();
    velocity = ((lastX - x) / spacing()) / Math.max(1, now - lastT) * 16;
    lastX = x;
    lastT = now;
    target = pos;
    render();
  });
  const release = () => {
    if (!dragging) return;
    dragging = false;
    stage.classList.remove('is-dragging');
    goTo(pos + velocity * 6);
  };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);
  stage.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight') { goTo(target + 1); event.preventDefault(); }
    if (event.key === 'ArrowLeft') { goTo(target - 1); event.preventDefault(); }
  });
  root.querySelector('[data-wc-prev]')?.addEventListener('click', () => goTo(target - 1));
  root.querySelector('[data-wc-next]')?.addEventListener('click', () => goTo(target + 1));

  /* ── Zoom view ── */
  let opener: HTMLElement | null = null;
  let open = false;
  const fitRect = (ratio: number) => {
    const maxW = Math.min(window.innerWidth * 0.9, 1100);
    const maxH = window.innerHeight * 0.86;
    let w = maxW;
    let h = w / ratio;
    if (h > maxH) { h = maxH; w = h * ratio; }
    return { w, h, x: (window.innerWidth - w) / 2, y: (window.innerHeight - h) / 2 };
  };
  const openCard = (card: HTMLElement) => {
    if (open) return;
    open = true;
    opener = card;
    const from = card.querySelector<HTMLElement>('.wc__media')!.getBoundingClientRect();
    const img = card.dataset.image;
    media.innerHTML = '';
    if (img) {
      const el = document.createElement('img');
      el.src = img;
      el.alt = card.dataset.title ?? '';
      media.append(el);
    } else {
      media.append(document.createElement('i'));
    }
    (root.querySelector('[data-wc-lightbox-title]') as HTMLElement).textContent = card.dataset.title ?? '';
    (root.querySelector('[data-wc-lightbox-category]') as HTMLElement).textContent = card.dataset.category ?? '';
    (root.querySelector('[data-wc-lightbox-description]') as HTMLElement).textContent = card.dataset.description ?? '';
    lightbox.hidden = false;
    document.documentElement.classList.add('wc-open');
    const ratio = from.width / Math.max(1, from.height);
    const to = fitRect(ratio);
    Object.assign(figure.style, { left: `${to.x}px`, top: `${to.y}px`, width: `${to.w}px`, height: `${to.h}px` });
    const dx = from.left + from.width / 2 - (to.x + to.w / 2);
    const dy = from.top + from.height / 2 - (to.y + to.h / 2);
    const s = from.width / to.w;
    figure.animate(
      [{ transform: `translate(${dx}px, ${dy}px) scale(${s})`, borderRadius: '14px' }, { transform: 'translate(0,0) scale(1)', borderRadius: '18px' }],
      { duration: reduced ? 1 : 650, easing: ease, fill: 'both' },
    );
    lightbox.animate([{ opacity: 0 }, { opacity: 1 }], { duration: reduced ? 1 : 450, easing: 'ease', fill: 'both' });
    card.style.visibility = 'hidden';
    (root.querySelector('.wc-lightbox__close') as HTMLElement).focus({ preventScroll: true });
  };
  const closeCard = () => {
    if (!open || !opener) return;
    const card = opener;
    const from = card.querySelector<HTMLElement>('.wc__media')!.getBoundingClientRect();
    const to = figure.getBoundingClientRect();
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const s = from.width / to.width;
    const back = figure.animate(
      [{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${dx}px, ${dy}px) scale(${s})` }],
      { duration: reduced ? 1 : 520, easing: ease, fill: 'both' },
    );
    const fade = lightbox.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reduced ? 1 : 520, easing: 'ease', fill: 'both' });
    open = false;
    fade.onfinish = () => {
      lightbox.hidden = true;
      card.style.visibility = '';
      back.cancel();
      fade.cancel();
      document.documentElement.classList.remove('wc-open');
      card.focus({ preventScroll: true });
    };
  };
  root.querySelectorAll('[data-wc-close]').forEach((el) => el.addEventListener('click', closeCard));
  window.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeCard(); });

  const bindCards = () => {
    cards = [...root.querySelectorAll<HTMLButtonElement>('[data-wc-card]')];
    cards.forEach((card, index) => {
      card.addEventListener('click', () => {
        if (moved > 6) return;
        if (Math.abs(index - target) < 0.5) openCard(card);
        else goTo(index);
      });
    });
  };
  bindCards();
  window.addEventListener('resize', render, { passive: true });
  render();

  // Lets the admin settings loader replace the sample cards with real works.
  root.addEventListener('wc:rebuild', () => {
    pos = target = Math.floor((root.querySelectorAll('[data-wc-card]').length - 1) / 2);
    bindCards();
    render();
  });
}

document.querySelectorAll<HTMLElement>('[data-works-carousel]').forEach(mount);
