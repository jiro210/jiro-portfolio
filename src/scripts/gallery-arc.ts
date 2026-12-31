/** Gallery "arc" view: the pictures stand on a curved wall. Drag, wheel, ← → or the arrows turn it; the front one zooms. */
import { normalizeCrop, paintEdgeCrop, type EdgeCrop } from '../lib/gallery-crop-math';

export type ArcItem = { image: string; title: string; gallery?: { cropX?: number; cropY?: number; zoom?: number; edgeCrop?: Partial<EdgeCrop> } };
export type ArcOptions = { vi: boolean; start: number; reduced: boolean; open: (index: number, card: HTMLElement) => void };

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

export function createArc(items: ArcItem[], o: ArcOptions) {
  const t = (en: string, vi: string) => (o.vi ? vi : en);
  const last = items.length - 1;
  let target = clamp(o.start, 0, last), pos = target, spread = o.reduced ? 1 : 0;
  let frame = 0, before = 0;

  const el = document.createElement('div');
  el.className = 'gallery-arc';
  el.setAttribute('data-gallery-arc', '');
  el.setAttribute('data-lenis-prevent', '');
  const stage = document.createElement('div');
  stage.className = 'gallery-arc__stage';
  stage.tabIndex = 0;
  stage.setAttribute('role', 'group');
  stage.setAttribute('aria-roledescription', 'carousel');
  stage.setAttribute('aria-label', t('Artwork, use left and right arrows', 'Tác phẩm, dùng phím trái phải'));
  const cards = items.map((item, i) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'gallery-arc__card';
    card.setAttribute('aria-label', item.title || t('View artwork', 'Xem ảnh'));
    const img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    img.decoding = 'async';
    const g = item.gallery;
    const focal = (v?: number) => (Number.isFinite(v) ? clamp(v!, 0, 100) : 50);
    const zoom = Number.isFinite(g?.zoom) ? clamp(g!.zoom!, 1, 4) : 1;
    img.style.objectPosition = `${focal(g?.cropX)}% ${focal(g?.cropY)}%`;
    if (zoom > 1.001) { img.style.transformOrigin = img.style.objectPosition; img.style.transform = `scale(${zoom})`; }
    if (g?.edgeCrop) paintEdgeCrop(img, normalizeCrop(g.edgeCrop));
    card.append(img);
    card.addEventListener('click', () => {
      if (dragged) return;
      if (i === Math.round(target)) o.open(i, card); else go(i);
    });
    stage.append(card);
    return card;
  });

  const nav = document.createElement('div');
  nav.className = 'gallery-arc__nav';
  const arrow = (text: string, label: string, step: number) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = text; b.setAttribute('aria-label', label);
    b.addEventListener('click', () => go(Math.round(target) + step));
    return b;
  };
  const prev = arrow('‹', t('Previous image', 'Ảnh trước'), -1), next = arrow('›', t('Next image', 'Ảnh tiếp'), 1);
  const caption = document.createElement('p');
  caption.setAttribute('aria-live', 'polite');
  nav.append(prev, caption, next);
  el.append(stage, nav);

  function paint() {
    cards.forEach((card, i) => {
      const d = (i - pos) * spread, a = Math.abs(d), side = Math.sign(d);
      const near = Math.abs(i - pos);
      card.style.visibility = near > 4.5 ? 'hidden' : '';
      const img = card.firstElementChild as HTMLImageElement;
      if (near <= 5.5 && !img.getAttribute('src')) img.src = items[i].image;
      if (near > 4.5) return;
      const x = side * (a <= 1 ? a * 82 : 82 + (a - 1) * 57);
      card.style.transform = `translate(-50%, -50%) translateX(${x}%) translateZ(${-Math.min(a, 1) * 90 - Math.max(0, a - 1) * 35}px) rotateY(${-clamp(d, -1, 1) * 46}deg)`;
      card.style.zIndex = String(100 - Math.round(near * 10));
      card.style.opacity = String(clamp((4.5 - near) / 1.2, 0, 1) * clamp(spread * 2, 0, 1));
      card.style.filter = `brightness(${1 - Math.min(a, 3) * 0.17})`;
    });
  }
  function label() {
    const at = Math.round(target);
    caption.textContent = `${items[at]?.title ? `${items[at].title} · ` : ''}${at + 1} / ${items.length}`;
    prev.disabled = at <= 0; next.disabled = at >= last;
    cards.forEach((card, i) => { card.tabIndex = i === at ? 0 : -1; card.classList.toggle('is-front', i === at); });
  }
  function tick(now: number) {
    frame = 0;
    if (!el.isConnected) return;   // the view was replaced
    const dt = Math.min(0.05, (now - before) / 1000 || 0.016); before = now;
    const k = 1 - Math.exp(-dt * 8);
    pos += (target - pos) * k; spread += (1 - spread) * k;
    if (Math.abs(target - pos) < 0.001 && spread > 0.999) { pos = target; spread = 1; }
    paint();
    if (pos !== target || spread !== 1) frame = requestAnimationFrame(tick);
  }
  function run() {
    if (o.reduced) { pos = target; spread = 1; paint(); return; }
    if (!frame) { before = performance.now(); frame = requestAnimationFrame(tick); }
  }
  function go(to: number) { target = clamp(to, 0, last); label(); run(); }

  /* drag */
  let down = false, dragged = false, sx = 0, from = 0, vx = 0, lx = 0, lt = 0;
  const step = () => (cards[0]?.offsetWidth || 240) * 0.75;
  stage.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    down = true; dragged = false; sx = lx = e.clientX; lt = e.timeStamp; vx = 0; from = pos;
  });
  stage.addEventListener('pointermove', (e) => {
    if (!down) return;
    if (!dragged && Math.abs(e.clientX - sx) < 7) return;
    if (!dragged) { dragged = true; try { stage.setPointerCapture(e.pointerId); } catch { /* ignore */ } stage.classList.add('is-drag'); }
    vx = (e.clientX - lx) / Math.max(1, e.timeStamp - lt); lx = e.clientX; lt = e.timeStamp;
    pos = target = clamp(from - (e.clientX - sx) / step(), -0.3, last + 0.3);
    paint();
  });
  const release = () => {
    if (!down) return;
    down = false; stage.classList.remove('is-drag');
    if (dragged) { go(Math.round(pos - clamp((vx * 160) / step(), -3, 3))); setTimeout(() => { dragged = false; }, 0); }
  };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);

  /* wheel / trackpad: one notch = one picture */
  let wheel = 0, wheelAt = 0;
  stage.addEventListener('wheel', (e) => {
    if (e.ctrlKey || document.documentElement.scrollHeight > innerHeight + 4) return;   // never trap page scrolling
    e.preventDefault();
    wheel += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(wheel) < 40 || e.timeStamp - wheelAt < 160) return;
    wheelAt = e.timeStamp; go(Math.round(target) + Math.sign(wheel)); wheel = 0;
  }, { passive: false });

  el.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault(); e.stopPropagation();   // here the arrows turn the wall, not the site's chapters
    go(Math.round(target) + (e.key === 'ArrowLeft' ? -1 : 1));
    stage.focus({ preventScroll: true });
  });

  label(); paint();
  return { el, start: () => run(), show: go, get index() { return Math.round(target); } };
}
