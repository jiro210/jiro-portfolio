/** Gallery "arc" view: the pictures stand on a curved wall. Drag, wheel, ← → or the arrows turn it; the front one zooms.
 *
 * Motion (spring, picture drift inside its frame, dimming and sheen as a card turns, caption rolling in, shimmer while
 * loading) is adapted to plain DOM from affectUI's Cover Flow, Text Reveal and Shimmer Loader.
 * MIT License, Copyright (c) 2026 Florian Höller (adfects) · https://github.com/flohoeller/affectui
 * Full notice: /licenses/affectui.txt */
import { setSizedImage } from '../lib/gallery-image';
import { normalizeCrop, paintEdgeCrop, type EdgeCrop } from '../lib/gallery-crop-math';

export type ArcItem = { image: string; title: string; gallery?: { cropX?: number; cropY?: number; zoom?: number; edgeCrop?: Partial<EdgeCrop> } };
export type ArcOptions = { vi: boolean; start: number; reduced: boolean; open: (index: number, card: HTMLElement) => void };

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

export function createArc(items: ArcItem[], o: ArcOptions) {
  const t = (en: string, vi: string) => (o.vi ? vi : en);
  const last = items.length - 1;
  let target = clamp(o.start, 0, last), pos = target, vel = 0;
  const origin = target;
  let frame = 0, before = 0, born = 0, entered = o.reduced;
  const STIFF = 190, DAMP = 2 * Math.sqrt(STIFF) * 0.92;   // a hair under critical: settles with the faintest give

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
    const media = document.createElement('span');
    media.className = 'gallery-arc__media';
    media.append(img);
    const loaded = () => { if (img.naturalWidth || !img.onerror) card.classList.add('is-loaded'); };
    img.addEventListener('load', loaded);
    img.addEventListener('error', loaded);
    card.append(media);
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
  let captionAt = -1;
  nav.append(prev, caption, next);
  el.append(stage, nav);

  /* on entering, the cards fan out from the middle one after another */
  function fan(i: number, now: number) {
    if (entered) return 1;
    const x = clamp((now - born - Math.min(Math.abs(i - origin), 4) * 70) / 720, 0, 1);
    return 1 - Math.pow(1 - x, 4);
  }
  function paint(now = performance.now()) {
    cards.forEach((card, i) => {
      const spread = born || entered ? fan(i, now) : 0;
      const d = (i - pos) * spread, a = Math.abs(d), side = Math.sign(d);
      const near = Math.abs(i - pos);
      card.style.visibility = near > 4.5 ? 'hidden' : '';
      const img = card.querySelector('img')!;
      if (near <= 5.5 && !img.getAttribute('src')) setSizedImage(img, items[i].image);
      if (near > 4.5) return;
      const t = Math.min(a, 1);
      const x = side * (a <= 1 ? a * 82 : 82 + (a - 1) * 57);
      const rise = (1 - spread) * 6;
      card.style.transform = `translate(-50%, -50%) translate3d(${x}%, ${rise}%, ${-t * 90 - Math.max(0, a - 1) * 35}px) rotateY(${-clamp(d, -1, 1) * 46}deg) scale(${0.9 + spread * 0.1})`;
      card.style.zIndex = String(1000 - Math.round(near * 10));
      card.style.opacity = String(clamp((4.5 - near) / 1.2, 0, 1) * clamp(spread * 1.6, 0, 1));
      card.style.setProperty('--t', Math.min(Math.abs(i - pos), 1).toFixed(3));
      card.style.setProperty('--far', clamp(Math.abs(i - pos) - 1, 0, 2).toFixed(3));
      card.style.setProperty('--d', o.reduced ? '0' : clamp(i - pos, -1.5, 1.5).toFixed(3));   // the picture drifts in its frame
      card.dataset.side = i < pos ? 'left' : 'right';
    });
  }
  function label() {
    const at = clamp(Math.round(target), 0, last);
    prev.disabled = at <= 0; next.disabled = at >= last;
    cards.forEach((card, i) => { card.tabIndex = i === at ? 0 : -1; card.classList.toggle('is-front', i === at); });
    if (at === captionAt) return;
    const forward = at > captionAt;
    captionAt = at;
    const words = (items[at]?.title ?? '').split(/\s+/).filter(Boolean);
    const parts: (string | Node)[] = [];
    words.forEach((word, i) => {
      const w = document.createElement('span');
      w.className = 'gallery-arc__word';
      w.style.setProperty('--i', String(Math.min(i, 8)));
      w.textContent = word;
      parts.push(w, ' ');
    });
    const title = document.createElement('span');
    title.className = 'gallery-arc__title';
    title.append(...parts.splice(0));
    caption.title = items[at]?.title ?? '';
    const count = document.createElement('small');
    count.textContent = `${words.length ? '· ' : ''}${at + 1} / ${items.length}`;
    parts.push(title, count);
    caption.dataset.dir = forward ? 'next' : 'prev';
    caption.replaceChildren(...parts);
  }
  function tick(now: number) {
    frame = 0;
    if (!el.isConnected) return;   // the view was replaced
    const dt = Math.min(0.032, (now - before) / 1000 || 0.016); before = now;
    born ||= now;
    vel += (STIFF * (target - pos) - DAMP * vel) * dt;
    pos += vel * dt;
    entered ||= now - born > 720 + 4 * 70;
    const settled = Math.abs(target - pos) < 0.001 && Math.abs(vel) < 0.004;
    if (settled) { pos = target; vel = 0; }
    paint(now);
    if (!settled || !entered) frame = requestAnimationFrame(tick);
  }
  function run() {
    if (o.reduced) { pos = target; vel = 0; paint(); return; }
    if (!frame) { before = performance.now(); frame = requestAnimationFrame(tick); }
  }
  function halt() { cancelAnimationFrame(frame); frame = 0; vel = 0; }
  function go(to: number) { target = clamp(to, 0, last); label(); run(); }

  /* drag and flick: the wall follows the finger, a flick carries on, then it settles on a picture */
  let down = false, dragged = false, sx = 0, from = 0;
  let samples: { x: number; t: number }[] = [];
  const step = () => (cards[0]?.offsetWidth || 240) * 0.75;
  stage.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    down = true; dragged = false; entered = true; sx = e.clientX; from = pos; samples = [{ x: e.clientX, t: e.timeStamp }];
  });
  stage.addEventListener('pointermove', (e) => {
    if (!down) return;
    if (!dragged && Math.abs(e.clientX - sx) < 7) return;
    if (!dragged) { dragged = true; try { stage.setPointerCapture(e.pointerId); } catch { /* ignore */ } stage.classList.add('is-drag'); }
    halt();
    let p = from - (e.clientX - sx) / step();
    if (p < 0) p *= 0.3;                                   // rubber band past the ends
    if (p > last) p = last + (p - last) * 0.3;
    pos = target = p;
    samples.push({ x: e.clientX, t: e.timeStamp });
    if (samples.length > 6) samples.shift();
    label(); paint();
  });
  const release = (e: PointerEvent) => {
    if (!down) return;
    down = false; stage.classList.remove('is-drag');
    if (!dragged) return;
    const a = samples[0], b = samples[samples.length - 1];
    const idle = e.timeStamp - b.t > 90;                    // held still before letting go: no throw
    const v = idle ? 0 : clamp(-((b.x - a.x) / Math.max(1, b.t - a.t)) * 1000 / step(), -14, 14);
    let to = Math.round(pos + v * 0.18);
    if (Math.abs(v) > 0.8 && to === Math.round(from)) to += Math.sign(v);
    vel = o.reduced ? 0 : v;
    go(to);
    setTimeout(() => { dragged = false; }, 0);
  };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);

  /* wheel / trackpad scrubs the wall and it snaps once the swipe stops */
  let snap = 0;
  stage.addEventListener('wheel', (e) => {
    if (e.ctrlKey || document.documentElement.scrollHeight > innerHeight + 4) return;   // never trap page scrolling
    e.preventDefault();
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (!delta) return;
    entered = true;
    target = clamp(target + delta / 150, -0.35, last + 0.35);
    label(); run();
    clearTimeout(snap);
    snap = window.setTimeout(() => go(Math.round(target + Math.sign(delta) * 0.3)), 120);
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
