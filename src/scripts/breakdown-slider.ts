/**
 * Process slider (Concept → Sculpt → Wire → Clay → Texture → Final).
 * The visitor scrubs along a stepped bar; the picture is a continuous cross-fade between the two neighbouring stages,
 * and on release it eases to the nearest stage. It starts on the finished piece, so the first thing seen is the result.
 * Pictures come from the layout (`site_settings`, edited with ?edit=1); a stage with no picture is skipped, and with fewer
 * than two pictures the whole section stays hidden.
 */
import { isCosmicMotionReduced } from './cosmic-motion';
import type { BreakdownStep } from '../lib/layout';

type Stage = { id: string; label: string; url: string };
type Controller = { key: string; root: HTMLElement; position: () => number; dispose: () => void };

/** Same-site paths (public/…) and https pictures only. */
const safeUrl = (value: string) => /^(https:\/\/|\/(?!\/))/i.test(value.trim()) ? value.trim() : '';
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const reduced = () => isCosmicMotionReduced();

let current: Controller | null = null;
let latest: BreakdownStep[] | null = null;

export function renderBreakdown(items: BreakdownStep[]) {
  latest = items;
  const root = document.querySelector<HTMLElement>('[data-breakdown]');
  if (!root) { current?.dispose(); current = null; return; }
  const vi = document.documentElement.lang === 'vi';
  const editing = document.documentElement.classList.contains('is-editing');
  const stages: Stage[] = items
    .map((s) => ({ id: s.id, label: (vi && s.labelVi) || s.label, url: safeUrl(s.url) }))
    .filter((s) => s.url);
  const key = JSON.stringify(stages) + (editing ? 'e' : '');
  if (current && current.key === key && current.root === root) return;
  const keep = current && current.root === root ? current.position() : null;
  current?.dispose();
  current = null;

  const body = root.querySelector<HTMLElement>('[data-breakdown-body]');
  if (!body) return;
  if (stages.length < 2) {
    body.replaceChildren();
    if (editing) {
      root.hidden = false;
      const note = document.createElement('p');
      note.className = 'bd__empty';
      note.textContent = 'Process slider: add pictures to at least two stages in the editor and this section appears.';
      body.append(note);
    } else root.hidden = true;
    return;
  }
  root.hidden = false;
  current = build(root, body, stages, key, keep);
}

function build(root: HTMLElement, body: HTMLElement, stages: Stage[], key: string, keep: number | null): Controller {
  const last = stages.length - 1;
  const abort = new AbortController();
  const { signal } = abort;

  // --- markup
  const stage = document.createElement('div');
  stage.className = 'bd__stage';
  const imgs = stages.map((s) => {
    const img = document.createElement('img');
    img.className = 'bd__img';
    img.alt = s.label;
    img.decoding = 'async';
    img.draggable = false;
    img.dataset.src = s.url;
    img.addEventListener('error', () => { img.style.visibility = 'hidden'; }, { once: true, signal });
    return img;
  });
  const hud = document.createElement('div');
  hud.className = 'bd__hud';
  hud.setAttribute('aria-hidden', 'true');
  const idx = document.createElement('span'); idx.className = 'bd__idx';
  const name = document.createElement('b'); name.className = 'bd__name';
  hud.append(idx, name);
  stage.append(...imgs, hud);

  const bar = document.createElement('div');
  bar.className = 'bd__bar';
  bar.tabIndex = 0;
  bar.setAttribute('role', 'slider');
  bar.setAttribute('aria-label', document.documentElement.lang === 'vi' ? 'Quá trình thực hiện' : 'Making-of stages');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', String(last));
  const track = document.createElement('div');
  track.className = 'bd__track';
  const fill = document.createElement('i'); fill.className = 'bd__fill';
  const thumb = document.createElement('b'); thumb.className = 'bd__thumb';
  const ticks = stages.map((_, i) => { const t = document.createElement('i'); t.className = 'bd__tick'; t.style.left = `${(i / last) * 100}%`; return t; });
  track.append(fill, ...ticks, thumb);
  const labels = document.createElement('ol');
  labels.className = 'bd__labels';
  const labelButtons = stages.map((s, i) => {
    const li = document.createElement('li');
    li.style.left = `${(i / last) * 100}%`;
    const b = document.createElement('button');
    b.type = 'button'; b.tabIndex = -1; b.textContent = s.label;
    b.addEventListener('click', () => { target = i; kick(); }, { signal });
    li.append(b); labels.append(li);
    return b;
  });
  bar.append(track, labels);
  body.replaceChildren(stage, bar);

  // --- state
  let pos = keep !== null ? clamp(keep, 0, last) : last;   // start on the finished piece
  let target = pos;
  let dragging = false;
  let raf = 0;
  let lastTime = 0;

  const paint = () => {
    const lo = Math.min(last, Math.floor(pos + 1e-6));
    const frac = lo >= last ? 0 : pos - lo;
    // The lower picture stays fully opaque and only the one above fades in: a true linear blend with no dip to black.
    imgs.forEach((img, i) => { img.style.opacity = i === lo ? '1' : i === lo + 1 ? frac.toFixed(3) : '0'; });
    const pct = (pos / last) * 100;
    fill.style.width = `${pct}%`;
    thumb.style.left = `${pct}%`;
    const near = clamp(Math.round(pos), 0, last);
    idx.textContent = `${String(near + 1).padStart(2, '0')} / ${String(stages.length).padStart(2, '0')}`;
    name.textContent = stages[near].label.toUpperCase();
    labelButtons.forEach((b, i) => { b.classList.toggle('is-on', i === near); });
    bar.setAttribute('aria-valuenow', String(near));
    bar.setAttribute('aria-valuetext', stages[near].label);
  };

  const tick = (now: number) => {
    raf = 0;
    const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0.016;
    lastTime = now;
    const rate = dragging ? 24 : 9;                       // time-based easing: same feel at any frame rate
    pos += (target - pos) * (1 - Math.exp(-rate * dt));
    if (Math.abs(target - pos) < 0.002) pos = target;
    paint();
    if (pos !== target && !document.hidden) raf = requestAnimationFrame(tick);
    else lastTime = 0;
  };
  function kick() {
    if (reduced() && !dragging) { pos = target; paint(); return; }
    if (!raf) raf = requestAnimationFrame(tick);
  }

  // --- input: drag the bar or the picture (mouse, pen, touch), keys, and the stage labels
  const valueAt = (clientX: number) => {
    const r = track.getBoundingClientRect();
    return clamp((clientX - r.left) / Math.max(1, r.width), 0, 1) * last;
  };
  let dragFrom: { x: number; value: number } | null = null;
  const release = () => { if (!dragging) return; dragging = false; dragFrom = null; target = clamp(Math.round(target), 0, last); kick(); };

  bar.addEventListener('pointerdown', (e) => {
    if ((e.target as Element).closest('.bd__labels') || e.button > 0) return;
    dragging = true; bar.setPointerCapture(e.pointerId); bar.focus({ preventScroll: true });
    target = valueAt(e.clientX); kick();
  }, { signal });
  bar.addEventListener('pointermove', (e) => { if (dragging && !dragFrom) { target = valueAt(e.clientX); kick(); } }, { signal });
  stage.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    dragging = true; dragFrom = { x: e.clientX, value: target }; stage.setPointerCapture(e.pointerId); stage.classList.add('is-dragging');
  }, { signal });
  stage.addEventListener('pointermove', (e) => {
    if (!dragging || !dragFrom) return;
    // dragging left moves forward in the process, like turning a page
    target = clamp(dragFrom.value - ((e.clientX - dragFrom.x) / Math.max(1, stage.clientWidth * 0.75)) * last, 0, last); kick();
  }, { signal });
  for (const el of [bar, stage]) {
    el.addEventListener('pointerup', () => { stage.classList.remove('is-dragging'); release(); }, { signal });
    el.addEventListener('pointercancel', () => { stage.classList.remove('is-dragging'); release(); }, { signal });
    el.addEventListener('lostpointercapture', () => { stage.classList.remove('is-dragging'); release(); }, { signal });
  }
  // role="slider" keeps these keys away from the page-to-page arrow navigation (it ignores events from sliders).
  bar.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const near = clamp(Math.round(target), 0, last);
    const next = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? near + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? near - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? last : null;
    if (next === null) return;
    e.preventDefault();
    target = clamp(next, 0, last); kick();
  }, { signal });

  // --- lazy loading: nothing is fetched until the section is near the screen; the finished piece goes first
  const load = () => { [...imgs].reverse().forEach((img) => { if (img.dataset.src) { img.src = img.dataset.src; delete img.dataset.src; } }); };
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) { load(); io?.disconnect(); }
  }, { rootMargin: '900px 0px' }) : null;
  if (io) io.observe(root); else load();

  document.addEventListener('visibilitychange', () => { if (!document.hidden && pos !== target) kick(); }, { signal });

  // Lights down on the exhibit: while the picture sits in the top of the screen, the black hole's glow would wash over it
  // (the sculpt and wireframe must stay clean), so the black hole fades out and returns when the picture leaves that zone.
  let exhibit: IntersectionObserver | null = null;
  const watchExhibit = () => {
    exhibit?.disconnect();
    if (!('IntersectionObserver' in window)) return;
    const inset = Math.max(0, innerHeight - 520);
    exhibit = new IntersectionObserver(([entry]) => { document.documentElement.toggleAttribute('data-exhibit', entry.isIntersecting); }, { rootMargin: `0px 0px -${inset}px 0px` });
    exhibit.observe(stage);
  };
  watchExhibit();
  addEventListener('resize', watchExhibit, { signal });
  paint();

  return {
    key, root, position: () => pos,
    dispose() { abort.abort(); io?.disconnect(); exhibit?.disconnect(); document.documentElement.removeAttribute('data-exhibit'); if (raf) cancelAnimationFrame(raf); },
  };
}

// The router swaps the page's <main> when the visitor comes back to Home; build the slider again on the fresh markup.
addEventListener('portfolio:chapter', () => { if (latest) renderBreakdown(latest); });
