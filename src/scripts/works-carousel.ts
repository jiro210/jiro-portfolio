/**
 * Works carousel — an endless loop.
 *  - Only 5 slots are ever visible: the centre card is large and sharp, the neighbours recede
 *    (smaller, darker, blurred, pushed back in depth) and the outer ones fade out completely.
 *  - It loops forever through every work: turn past the last one and the first comes round again.
 *  - Drag / swipe / trackpad / arrow keys / buttons. Motion is a frame-rate independent spring.
 *  - Click the centre card → a fixed 16:9 detail view (image or video) opens with a smooth zoom.
 *    Scroll inside it to read the description and open the links.
 */
import { isCosmicMotionReduced } from './cosmic-motion';
import { normalizeUrl } from '../lib/url';

const reduced = isCosmicMotionReduced();
const ease = 'cubic-bezier(.2,.8,.2,1)';
const hd = document.documentElement.dataset.quality === 'hd';
const narrow = window.matchMedia('(max-width: 899px)').matches || hd; // blur filters repaint every frame: too heavy on phones and in HD (the neighbours are only dimmed there)
const safeUrl = (value: string) => normalizeUrl(value);

type WorkLink = { label: string; url: string };

/** Turns a YouTube / Vimeo / direct video link into something we can play. */
function playable(url: string): { kind: 'iframe' | 'video'; src: string } | null {
  const u = safeUrl(url);
  if (!u) return null;
  const yt = u.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/i);
  if (yt) return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${yt[1]}?autoplay=1&rel=0&modestbranding=1` };
  const vm = u.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
  if (vm) return { kind: 'iframe', src: `https://player.vimeo.com/video/${vm[1]}?autoplay=1` };
  // Facebook Reels / Watch / video posts / fb.watch short links — played through Facebook's own embed player
  if (isFacebookVideo(u)) return { kind: 'iframe', src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(u)}&show_text=false&autoplay=true&allowfullscreen=true&width=734` };
  if (/\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i.test(u)) return { kind: 'video', src: u };
  return null;
}

export function isFacebookVideo(u: string) {
  return /^https?:\/\/(?:(?:www|web|m|mbasic|business)\.)?(?:facebook\.com|fb\.com)\/(?:reel\/|watch\/?\?|watch\/|[^/?#]+\/videos\/|video\.php|share\/(?:v|r|reel)\/|photo\/?\?|permalink\.php|story\.php|[^/?#]+\/posts\/)/i.test(u) || /^https?:\/\/fb\.watch\//i.test(u);
}

/** Plain text → nodes, turning bare http(s) links into real, clickable anchors (never HTML injection). */
function linkify(target: HTMLElement, text: string) {
  const parts: (Node | string)[] = [];
  let last = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
    const raw = m[0].replace(/[.,;:!?)\]]+$/, '');
    const at = m.index ?? 0;
    parts.push(text.slice(last, at));
    const a = document.createElement('a');
    a.href = raw; a.target = '_blank'; a.rel = 'noreferrer noopener'; a.textContent = raw;
    parts.push(a);
    last = at + raw.length;
  }
  parts.push(text.slice(last));
  target.replaceChildren(...parts);
}

function mount(root: HTMLElement) {
  const stage = root.querySelector<HTMLElement>('[data-wc-stage]')!;
  const lightbox = root.querySelector<HTMLElement>('[data-wc-lightbox]')!;
  const scroller = root.querySelector<HTMLElement>('[data-wc-scroll]')!;
  const sheet = root.querySelector<HTMLElement>('[data-wc-sheet]')!;
  const media = root.querySelector<HTMLElement>('[data-wc-lightbox-media]')!;
  const closeButton = root.querySelector<HTMLElement>('.wc-lightbox__close')!;
  let cards = [...root.querySelectorAll<HTMLButtonElement>('[data-wc-card]')];
  if (!stage || !cards.length) return;

  let count = cards.length;
  let pos = 0; // continuous, unbounded; the card index is taken modulo count
  let target = 0;
  let dragging = false;
  let captured = false;
  let moved = 0;
  let startX = 0;
  let startPos = 0;
  let lastX = 0;
  let lastT = 0;
  let velocity = 0;
  let raf = 0;
  let last = 0;

  const spacing = () => Math.min(520, Math.max(130, stage.clientWidth * 0.4));
  /** Shortest signed distance from the current position to card i on the loop. */
  const wrap = (i: number, from: number) => {
    if (count < 2) return 0;
    const half = count / 2;
    let d = (((i - from) % count) + count) % count;
    if (d >= half) d -= count;
    return d;
  };

  const render = () => {
    const gap = spacing();
    count = cards.length;
    cards.forEach((card, i) => {
      const off = wrap(i, pos);
      const a = Math.abs(off);
      const side = Math.sign(off);
      const near = Math.min(a, 1);
      // x: first neighbour sits one gap away, the next sits closer in (perspective does the rest)
      const x = side * (near * gap + Math.max(0, a - 1) * gap * 0.9);
      // centre is a little bigger than 1, neighbours recede hard
      const scale = a <= 1 ? 1.08 - 0.34 * a : Math.max(0.3, 0.74 - 0.2 * (a - 1));
      const depth = -a * 240;
      const dim = Math.min(a, 2) / 2;
      // visible window: 5 slots (|offset| ≤ 2); beyond that fade to nothing before it wraps round
      const opacity = a <= 1 ? 1 : a <= 2 ? 1 - (a - 1) * 0.42 : Math.max(0, 0.58 * (1 - (a - 2) / 0.5));
      card.style.transform = `translate3d(calc(-50% + ${x.toFixed(1)}px), -50%, ${depth.toFixed(0)}px) rotateY(${(-side * near * 26).toFixed(1)}deg) scale(${scale.toFixed(3)})`;
      card.style.filter = a < 0.02 ? 'none' : narrow ? `brightness(${(1 - dim * 0.6).toFixed(2)})` : `blur(${(dim * 4.4).toFixed(2)}px) brightness(${(1 - dim * 0.6).toFixed(2)})`;
      card.style.opacity = opacity.toFixed(3);
      card.style.zIndex = String(100 - Math.round(a * 10));
      card.style.visibility = opacity <= 0.002 ? 'hidden' : '';
      const centre = a < 0.5;
      card.classList.toggle('is-center', centre);
      card.tabIndex = centre ? 0 : -1;
      card.style.pointerEvents = a > 2.2 ? 'none' : 'auto';
      card.setAttribute('aria-hidden', a > 2.2 ? 'true' : 'false');
    });
  };

  const animate = () => {
    cancelAnimationFrame(raf);
    last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      pos += (target - pos) * (reduced ? 1 : 1 - Math.exp(-dt * 7.5));
      if (Math.abs(target - pos) < 0.0008) pos = target;
      render();
      if (pos !== target) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };
  const goTo = (index: number) => {
    target = Math.round(index);
    animate();
  };

  /* ── Drag / swipe ── */
  stage.addEventListener('pointerdown', (event) => {
    if ((event as PointerEvent).button > 0) return;
    dragging = true;
    captured = false;
    moved = 0;
    startX = lastX = (event as PointerEvent).clientX;
    startPos = pos;
    lastT = performance.now();
    velocity = 0;
    cancelAnimationFrame(raf);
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
    pos = startPos - (x - startX) / spacing();
    const now = performance.now();
    velocity = (((lastX - x) / spacing()) / Math.max(1, now - lastT)) * 16;
    lastX = x;
    lastT = now;
    target = pos;
    render();
  });
  const release = () => {
    if (!dragging) return;
    dragging = false;
    stage.classList.remove('is-dragging');
    if (captured) goTo(pos + Math.max(-2, Math.min(2, velocity * 6)));
    window.setTimeout(() => { moved = 0; }, 0);
  };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);

  // Horizontal trackpad swipe moves the carousel; vertical scrolling still scrolls the page.
  let wheelAcc = 0;
  let wheelTimer = 0;
  stage.addEventListener('wheel', (event) => {
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) * 1.2) return;
    event.preventDefault();
    wheelAcc += event.deltaX;
    window.clearTimeout(wheelTimer);
    if (Math.abs(wheelAcc) > 70) {
      goTo(target + Math.sign(wheelAcc));
      wheelAcc = 0;
    }
    wheelTimer = window.setTimeout(() => { wheelAcc = 0; }, 160);
  }, { passive: false });

  stage.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight') { goTo(target + 1); event.preventDefault(); }
    if (event.key === 'ArrowLeft') { goTo(target - 1); event.preventDefault(); }
  });
  root.querySelector('[data-wc-prev]')?.addEventListener('click', () => goTo(target - 1));
  root.querySelector('[data-wc-next]')?.addEventListener('click', () => goTo(target + 1));

  /* ── Detail view ── */
  let opener: HTMLElement | null = null;
  let open = false;

  /* ── Gentle auto-drift: the row glides sideways by itself; any touch, wheel or key pauses it for 5 s. ── */
  const IDLE_MS = 5000, DRIFT = 0.22; // cards per second
  let lastTouch = -Infinity, inView = false, driftLast = 0;
  const touched = () => { lastTouch = performance.now(); };
  for (const ev of ['pointerdown', 'wheel', 'keydown', 'focusin'] as const) root.addEventListener(ev, touched, { passive: true });
  new IntersectionObserver((entries) => { inView = entries.some((e) => e.isIntersecting); if (inView) driftKick(); }, { threshold: 0.2 }).observe(root);
  // The drift loop only exists while the row is on screen, nobody has touched it for a while and nothing is open: otherwise it would wake the browser every frame for nothing.
  let driftRaf = 0, driftTimer = 0;
  const driftWanted = () => !isCosmicMotionReduced() && inView && !open && !dragging && !document.hidden && document.hasFocus() && cards.length > 1 && !root.hasAttribute('data-works-sample');
  const driftKick = () => {
    if (driftRaf || driftTimer || !driftWanted()) return;
    const wait = IDLE_MS - (performance.now() - lastTouch);
    if (wait > 0) { driftTimer = window.setTimeout(() => { driftTimer = 0; driftKick(); }, wait + 30); return; }
    driftLast = 0;
    driftRaf = requestAnimationFrame(drift);
  };
  const drift = (now: number) => {
    driftRaf = 0;
    if (!driftWanted()) return;                                       // the watchdog below restarts it when it is wanted again
    if (now - lastTouch <= IDLE_MS) { driftKick(); return; }
    const gap = hd ? 50 : 33;                                          // the row crawls 0.22 cards a second: 20-30 updates a second look the same as 144
    const dt = Math.min(0.12, (now - (driftLast || now)) / 1000);
    driftLast = now;
    cancelAnimationFrame(raf);
    pos += DRIFT * dt; target = pos;
    render();
    driftTimer = window.setTimeout(() => { driftTimer = 0; if (!driftRaf) driftRaf = requestAnimationFrame(drift); }, gap - 12);   // sleep between updates
  };
  window.setInterval(driftKick, 1000);
  document.addEventListener('visibilitychange', driftKick);
  window.addEventListener('focus', driftKick);
  let ghost: HTMLElement | null = null;

  const fill = (card: HTMLElement) => {
    media.replaceChildren();
    const video = playable(card.dataset.video ?? '');
    const image = safeUrl(card.dataset.image ?? '');
    if (video?.kind === 'iframe') {
      const frame = document.createElement('iframe');
      frame.src = video.src;
      frame.title = card.dataset.title ?? '';
      frame.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
      frame.allowFullscreen = true;
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      media.append(frame);
    } else if (video?.kind === 'video') {
      const el = document.createElement('video');
      el.src = video.src;
      el.controls = true;
      el.playsInline = true;
      el.autoplay = true;
      el.preload = 'metadata';
      if (image) el.poster = image;
      media.append(el);
    } else if (image) {
      const el = document.createElement('img');
      el.src = image;
      el.alt = card.dataset.title ?? '';
      media.append(el);
    } else {
      media.append(document.createElement('i'));
    }
    const set = (selector: string, text: string) => {
      const el = root.querySelector<HTMLElement>(selector);
      if (el) { el.textContent = text; el.hidden = !text; }
    };
    set('[data-wc-lightbox-title]', card.dataset.title ?? '');
    set('[data-wc-lightbox-category]', card.dataset.sample === 'true' ? (root.dataset.sampleLabel ?? '') : (card.dataset.category ?? ''));
    set('[data-wc-lightbox-description]', card.dataset.description ?? '');
    const descEl = root.querySelector<HTMLElement>('[data-wc-lightbox-description]');
    if (descEl && card.dataset.description) linkify(descEl, card.dataset.description);
    const list = root.querySelector<HTMLElement>('[data-wc-lightbox-links]')!;
    list.replaceChildren();
    let links: WorkLink[] = [];
    try { links = JSON.parse(card.dataset.links || '[]'); } catch { links = []; }
    for (const link of links) {
      const href = safeUrl(String(link?.url ?? ''));
      if (!href) continue;
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = href;
      a.target = '_blank';
      a.rel = 'noreferrer noopener';
      a.textContent = String(link.label || href.replace(/^https?:\/\//, ''));
      const arrow = document.createElement('span');
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '↗';
      a.append(arrow);
      li.append(a);
      list.append(li);
    }
    // Facebook embeds only play when the owner allows it, so always offer the original post too
    const vurl = safeUrl(card.dataset.video ?? '');
    if (vurl && isFacebookVideo(vurl) && !links.some((l) => safeUrl(String(l?.url ?? '')) === vurl)) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = vurl; a.target = '_blank'; a.rel = 'noreferrer noopener'; a.textContent = 'Facebook ';
      const arrow = document.createElement('span'); arrow.setAttribute('aria-hidden', 'true'); arrow.textContent = '↗'; a.append(arrow);
      li.append(a); list.prepend(li);
    }
    list.hidden = !list.childElementCount;
  };

  const openCard = (card: HTMLElement) => {
    if (open) return;
    open = true;
    opener = card;
    const from = card.querySelector<HTMLElement>('.wc__media')!.getBoundingClientRect();
    fill(card);
    lightbox.hidden = false;
    scroller.scrollTop = 0;
    document.documentElement.classList.add('wc-open');
    const to = media.getBoundingClientRect();

    // A ghost copy of the card's picture grows from the card to the 16:9 frame.
    ghost?.remove();
    ghost = document.createElement('div');
    ghost.className = 'wc-lightbox__ghost';
    const src = card.querySelector('.wc__media')!.cloneNode(true) as HTMLElement;
    src.className = 'wc__media';
    src.style.cssText = 'width:100%;height:100%;aspect-ratio:auto;border-radius:inherit';
    ghost.append(src);
    Object.assign(ghost.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
    lightbox.append(ghost);
    media.style.opacity = '0';
    const speed = reduced ? 1 : 700;
    const grow = ghost.animate(
      [
        { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`, borderRadius: '14px' },
        { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px`, borderRadius: '18px' },
      ],
      { duration: speed, easing: ease, fill: 'forwards' },
    );
    lightbox.animate([{ opacity: 0 }, { opacity: 1 }], { duration: reduced ? 1 : 420, easing: 'ease', fill: 'both' });
    sheet.animate(
      [{ opacity: 0, transform: 'translateY(28px)' }, { opacity: 1, transform: 'none' }],
      { duration: reduced ? 1 : 600, delay: reduced ? 0 : 260, easing: ease, fill: 'both' },
    );
    grow.onfinish = () => {
      media.style.opacity = '';
      ghost?.remove();
      ghost = null;
      grow.cancel();
    };
    card.style.visibility = 'hidden';
    closeButton.focus({ preventScroll: true });
  };

  const closeCard = () => {
    if (!open || !opener) return;
    const card = opener;
    open = false;
    const finish = () => {
      lightbox.hidden = true;
      media.replaceChildren(); // stops any playing video
      card.style.visibility = '';
      ghost?.remove();
      ghost = null;
      document.documentElement.classList.remove('wc-open');
      card.focus({ preventScroll: true });
    };
    const fade = lightbox.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reduced ? 1 : 480, easing: 'ease', fill: 'both' });
    // Shrink back to the card only when the picture is still on screen (page not scrolled down).
    const box = media.getBoundingClientRect();
    const target = card.querySelector<HTMLElement>('.wc__media')!.getBoundingClientRect();
    if (!reduced && box.top >= 0 && box.bottom <= window.innerHeight && target.width > 0) {
      ghost?.remove();
      ghost = document.createElement('div');
      ghost.className = 'wc-lightbox__ghost';
      const clone = media.cloneNode(true) as HTMLElement;
      clone.className = 'wc-lightbox__media';
      clone.style.cssText = 'position:absolute;inset:0;aspect-ratio:auto';
      clone.querySelectorAll('iframe, video').forEach((el) => el.remove());
      ghost.append(clone);
      Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
      lightbox.append(ghost);
      sheet.style.visibility = 'hidden';
      ghost.animate(
        [
          { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`, borderRadius: '18px' },
          { left: `${target.left}px`, top: `${target.top}px`, width: `${target.width}px`, height: `${target.height}px`, borderRadius: '14px' },
        ],
        { duration: 520, easing: ease, fill: 'forwards' },
      );
    }
    fade.onfinish = () => {
      sheet.style.visibility = '';
      finish();
      fade.cancel();
    };
  };
  root.querySelectorAll('[data-wc-close]').forEach((el) => el.addEventListener('click', closeCard));
  window.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeCard(); });
  // Click on the empty dark area around the sheet closes it too.
  scroller.addEventListener('click', (event) => { if (event.target === scroller) closeCard(); });

  const bindCards = () => {
    cards = [...root.querySelectorAll<HTMLButtonElement>('[data-wc-card]')];
    cards.forEach((card, index) => {
      card.addEventListener('click', () => {
        if (moved > 6) return;
        const off = wrap(index, target);
        if (Math.abs(off) < 0.5) openCard(card);
        else goTo(target + off);
      });
    });
  };
  bindCards();
  window.addEventListener('resize', render, { passive: true });
  render();

  // Lets the settings loader replace the sample cards with the real works.
  root.addEventListener('wc:rebuild', () => {
    pos = target = 0;
    bindCards();
    render();
  });
}

document.querySelectorAll<HTMLElement>('[data-works-carousel]').forEach(mount);
