/** Fullscreen document window (PDF via pdf.js, or an image) that grows out of the button, with zoom. */
import { isCosmicMotionReduced } from './cosmic-motion';
import * as pdfjs from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
const MIN = 0.5, MAX = 4, MAX_PIXELS = 12_000_000;
const reduced = isCosmicMotionReduced();
let openState: { close: () => void } | null = null;

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const isImage = (u: string) => /\.(png|jpe?g|webp|gif|avif)(\?|#|$)/i.test(u);
const isPdf = (u: string) => /\.pdf(\?|#|$)/i.test(u);

export async function openDoc(url: string, title: string, from?: HTMLElement, downloadName?: string) {
  openState?.close();
  if (!isImage(url) && !isPdf(url)) { window.open(url, '_blank', 'noopener'); return; }
  const prevFocus = document.activeElement as HTMLElement | null;
  const root = h('div', 'dv'); root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', title || 'Document');
  const backdrop = h('div', 'dv__backdrop');
  const win = h('div', 'dv__win');
  const bar = h('div', 'dv__bar');
  const name = h('b', 'dv__title', title);
  const level = h('span', 'dv__level', '100%');
  const mk = (label: string, text: string) => { const b = h('button', 'dv__btn', text); b.type = 'button'; b.setAttribute('aria-label', label); b.title = label; return b; };
  const out = mk('Zoom out (−)', '−'), inn = mk('Zoom in (+)', '+'), fit = mk('Fit width (0)', 'Fit');
  const ext = h('a', 'dv__btn', '↗'); ext.href = url; ext.target = '_blank'; ext.rel = 'noreferrer noopener'; ext.title = 'Open in new tab'; ext.setAttribute('aria-label', 'Open in new tab');
  const close = mk('Close (Esc)', '✕');
  // clean file name + size + last-updated date (read from the file's own headers)
  const meta = h('span', 'dv__meta', downloadName ?? '');
  const dl = h('a', 'dv__btn', '⤓'); dl.href = url; dl.title = 'Download'; dl.setAttribute('aria-label', 'Download'); if (downloadName) dl.download = downloadName;
  if (isPdf(url)) void fetch(url, { method: 'HEAD' }).then((r) => {
    const len = Number(r.headers.get('content-length')), mod = r.headers.get('last-modified');
    const parts = [downloadName, len ? (len / 1048576 >= 1 ? (len / 1048576).toFixed(1) + ' MB' : Math.round(len / 1024) + ' KB') : '', mod ? new Date(mod).toLocaleDateString(document.documentElement.lang === 'vi' ? 'vi-VN' : 'en-GB') : ''].filter(Boolean);
    meta.textContent = parts.join(' · ');
  }).catch(() => {});
  if (downloadName) dl.addEventListener('click', (e) => { e.preventDefault(); void fetch(url).then((r) => r.blob()).then((blob) => { const a = h('a'); a.href = URL.createObjectURL(blob); a.download = downloadName; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }).catch(() => window.open(url, '_blank', 'noopener')); });
  bar.append(name, meta, h('span', 'dv__spacer'), dl, out, level, inn, fit, ext, close);
  const scroller = h('div', 'dv__scroll'); scroller.tabIndex = 0;
  const pages = h('div', 'dv__pages'); scroller.append(pages);
  const msg = h('p', 'dv__msg', 'Loading…'); pages.append(msg);
  win.append(bar, scroller); root.append(backdrop, win); document.body.append(root);
  document.documentElement.classList.add('dv-open');

  // grow from the button (FLIP), fade out the same way
  const r = from?.getBoundingClientRect();
  const origin = r ? `${r.left + r.width / 2}px ${r.top + r.height / 2}px` : '50% 50%';
  win.style.transformOrigin = origin;
  if (!reduced) {
    backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
    win.animate([{ opacity: 0, transform: 'scale(.12)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 480, easing: 'cubic-bezier(.22,1,.36,1)' });
  }

  let zoom = 1;          // relative to fit-width
  let pdf: pdfjs.PDFDocumentProxy | null = null;
  let loading: pdfjs.PDFDocumentLoadingTask | null = null;
  let io: IntersectionObserver | null = null;
  let img: HTMLImageElement | null = null;
  let timer = 0;
  const cells: { el: HTMLElement; canvas: HTMLCanvasElement; n: number; w: number; hgt: number; gen: number; task?: pdfjs.RenderTask }[] = [];

  const baseWidth = () => Math.min(scroller.clientWidth - (innerWidth < 640 ? 16 : 48), 980);
  const setLevel = () => { level.textContent = `${Math.round(zoom * 100)}%`; };

  async function renderCell(c: (typeof cells)[number]) {
    if (!pdf) return;
    const gen = ++c.gen;
    c.task?.cancel();
    const page = await pdf.getPage(c.n);
    if (gen !== c.gen) return;
    const cssW = baseWidth() * zoom;
    const base = page.getViewport({ scale: 1 });
    let scale = (cssW / base.width) * Math.min(devicePixelRatio || 1, 2);
    const px = base.width * scale * base.height * scale;
    if (px > MAX_PIXELS) scale *= Math.sqrt(MAX_PIXELS / px);
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
    canvas.style.width = `${cssW}px`; canvas.style.height = `${cssW * (base.height / base.width)}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    c.task = page.render({ canvasContext: ctx, viewport: vp, canvas });
    try { await c.task.promise; } catch { return; }
    if (gen !== c.gen) return;
    c.canvas.replaceWith(canvas); c.canvas = canvas;
  }
  function layoutCells() {
    const w = baseWidth() * zoom;
    for (const c of cells) { c.el.style.width = `${w}px`; c.el.style.height = `${w * (c.hgt / c.w)}px`; c.canvas.style.width = '100%'; c.canvas.style.height = '100%'; }
  }
  function rerender() {
    if (!pdf) return;
    layoutCells();
    clearTimeout(timer);
    timer = window.setTimeout(() => { cells.forEach((c) => { c.gen++; if (c.el.dataset.vis === '1') void renderCell(c); }); }, 160);
  }
  function applyZoom(next: number, anchor?: { x: number; y: number }) {
    const z = Math.min(MAX, Math.max(MIN, next));
    if (Math.abs(z - zoom) < 0.001) return;
    const ratio = z / zoom;
    const rect = scroller.getBoundingClientRect();
    const ax = (anchor?.x ?? rect.left + rect.width / 2) - rect.left, ay = (anchor?.y ?? rect.top + rect.height / 2) - rect.top;
    const sx = scroller.scrollLeft + ax, sy = scroller.scrollTop + ay;
    zoom = z; setLevel();
    if (img) { img.style.width = `${baseWidth() * zoom}px`; } else rerender();
    scroller.scrollLeft = sx * ratio - ax; scroller.scrollTop = sy * ratio - ay;
  }

  const closeAll = () => {
    if (!openState) return;
    openState = null; clearTimeout(timer);
    document.removeEventListener('keydown', onKey, true);
    io?.disconnect(); cells.forEach((c) => c.task?.cancel()); void loading?.destroy();
    document.documentElement.classList.remove('dv-open');
    const done = () => { root.remove(); prevFocus?.focus?.(); };
    if (reduced) return done();
    backdrop.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: 'forwards' });
    win.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.2)' }], { duration: 320, easing: 'ease-in', fill: 'forwards' }).onfinish = done;
  };
  openState = { close: closeAll };
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeAll(); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); applyZoom(zoom * 1.25); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); applyZoom(zoom / 1.25); }
    else if (e.key === '0') { e.preventDefault(); applyZoom(1); }
    else if (e.key === 'Tab') { const f = [...root.querySelectorAll<HTMLElement>('button, a[href], [tabindex="0"]')]; if (!f.length) return; const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } }
  }
  document.addEventListener('keydown', onKey, true);
  backdrop.addEventListener('click', closeAll); close.addEventListener('click', closeAll);
  inn.addEventListener('click', () => applyZoom(zoom * 1.25)); out.addEventListener('click', () => applyZoom(zoom / 1.25)); fit.addEventListener('click', () => applyZoom(1));
  // ctrl/cmd + wheel (and trackpad pinch) zoom around the pointer
  scroller.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); applyZoom(zoom * Math.exp(-e.deltaY * 0.0025), { x: e.clientX, y: e.clientY }); }, { passive: false });
  // touch: pinch + double-tap
  const pts = new Map<number, { x: number; y: number }>(); let pinch0 = 0, zoom0 = 1, lastTap = 0;
  scroller.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = zoom; }
    else if (pts.size === 1) { const t = Date.now(); if (t - lastTap < 300) applyZoom(zoom > 1.2 ? 1 : 2.2, { x: e.clientX, y: e.clientY }); lastTap = t; }
  });
  scroller.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && pinch0) { const [a, b] = [...pts.values()]; applyZoom(zoom0 * (Math.hypot(a.x - b.x, a.y - b.y) / pinch0), { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }); }
  });
  const endPt = (e: PointerEvent) => { pts.delete(e.pointerId); if (pts.size < 2) pinch0 = 0; };
  scroller.addEventListener('pointerup', endPt); scroller.addEventListener('pointercancel', endPt);
  scroller.style.touchAction = 'pan-x pan-y';
  let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = window.setTimeout(() => { if (openState) { if (img) img.style.width = `${baseWidth() * zoom}px`; else rerender(); } }, 120); });
  close.focus();

  const fail = () => {
    pages.replaceChildren();
    const m = h('p', 'dv__msg', 'Could not display this file here. '); const a = h('a', '', 'Open it in a new tab ↗'); a.href = url; a.target = '_blank'; a.rel = 'noreferrer noopener'; m.append(a); pages.append(m);
  };
  try {
    if (isImage(url)) {
      img = h('img', 'dv__img'); img.alt = title; img.decoding = 'async';
      await new Promise<void>((res, rej) => { img!.onload = () => res(); img!.onerror = () => rej(new Error('img')); img!.src = url; });
      img.style.width = `${baseWidth()}px`; pages.replaceChildren(img);
    } else {
      loading = pdfjs.getDocument({ url }); pdf = await loading.promise;
      pages.replaceChildren();
      const first = await pdf.getPage(1); const v1 = first.getViewport({ scale: 1 });
      io = new IntersectionObserver((entries) => {
        for (const en of entries) {
          const c = cells.find((x) => x.el === en.target); if (!c) continue;
          c.el.dataset.vis = en.isIntersecting ? '1' : '';
          if (en.isIntersecting) void renderCell(c);
        }
      }, { root: scroller, rootMargin: '600px 0px' });
      for (let n = 1; n <= pdf.numPages; n++) {
        const cell = h('div', 'dv__page'); const canvas = document.createElement('canvas'); cell.append(canvas);
        pages.append(cell); cells.push({ el: cell, canvas, n, w: v1.width, hgt: v1.height, gen: 0 });
      }
      layoutCells(); cells.forEach((c) => io!.observe(c.el));
      // page sizes can differ: correct each cell's aspect once its page is known
      void (async () => { for (const c of cells.slice(1)) { if (!pdf) return; try { const vp = (await pdf.getPage(c.n)).getViewport({ scale: 1 }); c.w = vp.width; c.hgt = vp.height; layoutCells(); } catch { return; } } })();
    }
  } catch { if (openState) fail(); }
}
