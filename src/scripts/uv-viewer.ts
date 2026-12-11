/**
 * Full-screen UV inspector: pan / zoom, numbered UV islands, checker or texture background, custom colours.
 * The wire layer is drawn once per view; while the visitor pans or zooms the last image is just moved,
 * and a sharp redraw happens when the gesture pauses, so big meshes stay smooth.
 */
import type { UVMesh } from './model-viewer';

type Bg = 'none' | 'texture' | 'checker';
type Opts = { bg: string; line: string; mode: Bg; tiles: number; numbers: boolean; fill: boolean };
type Island = { n: number; cx: number; cy: number; w: number; h: number; hue: number; from: number; to: number };
type Layout = { tris: Float32Array; islands: Island[] };

const KEY = 'jiro:uv-options';
const DEFAULTS: Opts = { bg: '#0a0a0e', line: '#7fe7ff', mode: 'checker', tiles: 16, numbers: true, fill: true };
const MAX_TRIS = 150000;

function loadOpts(): Opts {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { ...DEFAULTS }; }
}
function saveOpts(o: Opts) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* private mode */ } }

/** Groups the triangles of every mesh into UV islands (connected through shared UV vertices) and numbers them top-left first. */
function buildLayout(meshes: UVMesh[]): Layout {
  const raw: { tris: number[]; minX: number; minY: number; maxX: number; maxY: number; sx: number; sy: number; count: number }[] = [];
  for (const m of meshes) {
    const nv = m.uv.length / 2, idx = m.index, n = idx ? idx.length : nv;
    const parent = new Int32Array(nv); for (let i = 0; i < nv; i++) parent[i] = i;
    const find = (a: number) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
    const join = (a: number, b: number) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };
    if (!idx) { const seen = new Map<string, number>(); for (let v = 0; v < nv; v++) { const k = `${Math.round(m.uv[v * 2] * 1e4)},${Math.round(m.uv[v * 2 + 1] * 1e4)}`; const f = seen.get(k); if (f === undefined) seen.set(k, v); else join(f, v); } }
    const tri = (t: number, k: number) => (idx ? idx[t + k] : t + k);
    for (let t = 0; t < n; t += 3) { join(tri(t, 0), tri(t, 1)); join(tri(t, 1), tri(t, 2)); }
    const stride = n / 3 > MAX_TRIS ? Math.ceil(n / 3 / MAX_TRIS) : 1;
    const byRoot = new Map<number, number>();
    for (let t = 0; t < n; t += 3) {
      const root = find(tri(t, 0)); let at = byRoot.get(root);
      if (at === undefined) { at = raw.length; byRoot.set(root, at); raw.push({ tris: [], minX: 1e9, minY: 1e9, maxX: -1e9, maxY: -1e9, sx: 0, sy: 0, count: 0 }); }
      const r = raw[at];
      for (let k = 0; k < 3; k++) { const u = m.uv[tri(t, k) * 2], v = m.uv[tri(t, k) * 2 + 1]; r.minX = Math.min(r.minX, u); r.maxX = Math.max(r.maxX, u); r.minY = Math.min(r.minY, v); r.maxY = Math.max(r.maxY, v); r.sx += u; r.sy += v; r.count++; if ((t / 3) % stride === 0) r.tris.push(u, v); }
    }
  }
  raw.sort((a, b) => a.minY - b.minY || a.minX - b.minX);
  const all: number[] = []; const islands: Island[] = [];
  raw.forEach((r, i) => {
    const from = all.length / 2; for (const x of r.tris) all.push(x);
    islands.push({ n: i + 1, cx: r.sx / r.count, cy: r.sy / r.count, w: r.maxX - r.minX, h: r.maxY - r.minY, hue: (i * 47) % 360, from, to: all.length / 2 });
  });
  return { tris: Float32Array.from(all), islands };
}

export function openUVViewer(opts: { meshes: UVMesh[]; texture: CanvasImageSource | null; t: (en: string, vi: string) => string; onChecker?: (k: number) => void; onClose?: () => void }) {
  const { t } = opts; const o = loadOpts(); if (!opts.texture && o.mode === 'texture') o.mode = 'checker';
  const wrap = document.createElement('div'); wrap.className = 'uvv'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', t('UV layout', 'Bố cục UV'));
  wrap.innerHTML = `
    <canvas class="uvv__canvas"></canvas>
    <div class="uvv__bar">
      <button type="button" data-z="in" aria-label="${t('Zoom in', 'Phóng to')}">＋</button><button type="button" data-z="out" aria-label="${t('Zoom out', 'Thu nhỏ')}">－</button>
      <button type="button" data-z="fit" aria-label="${t('Fit', 'Vừa khung')}">⟲</button><button type="button" data-z="x" aria-label="${t('Close', 'Đóng')}">✕</button>
    </div>
    <details class="uvv__opts" open>
      <summary>${t('Options', 'Tuỳ chọn')}</summary>
      <label>${t('Viewport colour', 'Màu nền khung')}<input type="color" data-o="bg" /></label>
      <label>${t('Line colour', 'Màu đường UV')}<input type="color" data-o="line" /></label>
      <label>${t('Background', 'Nền')}<select data-o="mode"><option value="checker">Checker</option><option value="texture">Texture</option><option value="none">${t('Plain', 'Trơn')}</option></select></label>
      <label>${t('Checker scale', 'Cỡ checker')}<input type="range" data-o="tiles" min="4" max="64" step="4" /><output data-out="tiles"></output></label>
      <label class="uvv__chk"><input type="checkbox" data-o="numbers" />${t('Island numbers', 'Số thứ tự đảo UV')}</label>
      <label class="uvv__chk"><input type="checkbox" data-o="fill" />${t('Tint islands', 'Tô màu từng đảo')}</label>
      <p class="uvv__info" data-info></p>
    </details>`;
  document.body.append(wrap); document.documentElement.classList.add('uvv-open');
  const canvas = wrap.querySelector<HTMLCanvasElement>('.uvv__canvas')!; const g = canvas.getContext('2d')!;
  const info = wrap.querySelector<HTMLElement>('[data-info]')!;
  const ctrl = <T extends HTMLElement>(k: string) => wrap.querySelector<T>(`[data-o="${k}"]`) as T;
  (ctrl<HTMLInputElement>('bg')).value = o.bg; (ctrl<HTMLInputElement>('line')).value = o.line; (ctrl<HTMLSelectElement>('mode')).value = o.mode;
  (ctrl<HTMLInputElement>('tiles')).value = String(o.tiles); (ctrl<HTMLInputElement>('numbers')).checked = o.numbers; (ctrl<HTMLInputElement>('fill')).checked = o.fill;
  const tilesOut = wrap.querySelector<HTMLElement>('[data-out="tiles"]')!; tilesOut.textContent = String(o.tiles);
  (ctrl<HTMLSelectElement>('mode').querySelector('option[value="texture"]') as HTMLOptionElement).disabled = !opts.texture;

  let layout: Layout = { tris: new Float32Array(0), islands: [] };
  let W = 1, H = 1, dpr = 1, k = 1, ox = 0, oy = 0;
  let cache: { c: HTMLCanvasElement; k: number; ox: number; oy: number } | null = null;
  let sharp = 0, raf = 0;

  const fit = () => { k = Math.min(W, H) * 0.86; ox = (W - k) / 2; oy = (H - k) / 2; };
  const resize = () => { dpr = Math.min(devicePixelRatio || 1, 2); W = Math.max(1, Math.round(canvas.clientWidth * dpr)); H = Math.max(1, Math.round(canvas.clientHeight * dpr)); canvas.width = W; canvas.height = H; };

  const paint = () => {
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = o.bg; g.fillRect(0, 0, W, H);
    // background inside the 0–1 square
    if (o.mode === 'texture' && opts.texture) { g.globalAlpha = 0.7; try { g.drawImage(opts.texture, ox, oy, k, k); } catch { /* unreadable */ } g.globalAlpha = 1; }
    else if (o.mode === 'checker') {
      const n = o.tiles, s = k / n; g.save(); g.beginPath(); g.rect(ox, oy, k, k); g.clip();
      const x0 = Math.max(0, Math.floor(-ox / s)), x1 = Math.min(n, Math.ceil((W - ox) / s)), y0 = Math.max(0, Math.floor(-oy / s)), y1 = Math.min(n, Math.ceil((H - oy) / s));
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { g.fillStyle = (x + y) % 2 ? 'rgba(255,255,255,.10)' : 'rgba(255,255,255,.03)'; g.fillRect(ox + x * s, oy + y * s, Math.ceil(s), Math.ceil(s)); }
      g.restore();
    }
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = Math.max(1, dpr); g.strokeRect(ox, oy, k, k);
    // islands
    const { tris, islands } = layout; const lw = Math.max(0.8, Math.min(2, k / 900) * dpr);
    g.lineWidth = lw; g.strokeStyle = o.line; g.lineJoin = 'round';
    const tint = o.fill && islands.length <= 3000;
    const draw = (from: number, to: number) => { for (let i = from; i < to; i += 3) { g.moveTo(ox + tris[i * 2] * k, oy + tris[i * 2 + 1] * k); g.lineTo(ox + tris[i * 2 + 2] * k, oy + tris[i * 2 + 3] * k); g.lineTo(ox + tris[i * 2 + 4] * k, oy + tris[i * 2 + 5] * k); g.closePath(); } };
    if (tint) { for (const isl of islands) { g.beginPath(); draw(isl.from, isl.to); g.fillStyle = `hsla(${isl.hue} 70% 55% / .16)`; g.fill(); g.stroke(); } }
    else { g.beginPath(); draw(0, tris.length / 2); g.stroke(); }
    // numbers
    if (o.numbers) {
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      for (const isl of islands) {
        const px = Math.max(isl.w, isl.h) * k; if (px < 18 * dpr) continue;
        const x = ox + isl.cx * k, y = oy + isl.cy * k; if (x < -50 || y < -50 || x > W + 50 || y > H + 50) continue;
        const size = Math.max(12 * dpr, Math.min(px * 0.28, 64 * dpr)); g.font = `700 ${size}px ui-monospace,monospace`;
        g.lineWidth = size / 6; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(String(isl.n), x, y); g.fillStyle = '#fff'; g.fillText(String(isl.n), x, y);
      }
    }
    if (!cache) cache = { c: document.createElement('canvas'), k, ox, oy };
    cache.c.width = W; cache.c.height = H; cache.c.getContext('2d')!.drawImage(canvas, 0, 0); cache.k = k; cache.ox = ox; cache.oy = oy;
  };
  const quick = () => {
    if (!cache) return paint();
    const r = k / cache.k; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = o.bg; g.fillRect(0, 0, W, H);
    g.drawImage(cache.c, ox - cache.ox * r, oy - cache.oy * r, W * r, H * r);
  };
  const moved = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(quick); clearTimeout(sharp); sharp = window.setTimeout(paint, 140); };
  const redraw = () => { cache = null; paint(); };

  const zoomAt = (f: number, cx: number, cy: number) => { const nk = Math.max(W * 0.05, Math.min(k * f, W * 80)); const r = nk / k; ox = cx - (cx - ox) * r; oy = cy - (cy - oy) * r; k = nk; moved(); };
  const pos = (e: { clientX: number; clientY: number }) => { const b = canvas.getBoundingClientRect(); return { x: (e.clientX - b.left) * dpr, y: (e.clientY - b.top) * dpr }; };
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); const p = pos(e); zoomAt(Math.exp(-e.deltaY * 0.0016), p.x, p.y); }, { passive: false });
  const pts = new Map<number, { x: number; y: number }>(); let pinch = 0;
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, pos(e)); pinch = 0; });
  canvas.addEventListener('pointermove', (e) => {
    const prev = pts.get(e.pointerId); if (!prev) return; const p = pos(e); pts.set(e.pointerId, p);
    if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) zoomAt(d / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2); pinch = d; }
    else if (pts.size === 1) { ox += p.x - prev.x; oy += p.y - prev.y; moved(); }
  });
  const up = (e: PointerEvent) => { pts.delete(e.pointerId); pinch = 0; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('dblclick', () => { fit(); redraw(); });

  wrap.addEventListener('click', (e) => {
    const z = (e.target as HTMLElement).closest<HTMLElement>('[data-z]')?.dataset.z; if (!z) return;
    if (z === 'in') zoomAt(1.4, W / 2, H / 2); else if (z === 'out') zoomAt(1 / 1.4, W / 2, H / 2); else if (z === 'fit') { fit(); redraw(); } else close();
  });
  const change = (ev: Event) => {
    const el = ev.target as HTMLInputElement; const key = el.dataset.o as keyof Opts | undefined; if (!key) return;
    if (el.type === 'checkbox') (o as Record<string, unknown>)[key] = el.checked; else if (key === 'tiles') o.tiles = Number(el.value); else (o as Record<string, unknown>)[key] = el.value;
    tilesOut.textContent = String(o.tiles); saveOpts(o); if (key === 'tiles') opts.onChecker?.(o.tiles / 16);
    clearTimeout(sharp); sharp = window.setTimeout(redraw, 30);
  };
  wrap.addEventListener('input', change); wrap.addEventListener('change', change);

  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); } };
  addEventListener('keydown', onKey, true);
  const ro = new ResizeObserver(() => { const keep = (k / Math.max(W, 1)); resize(); if (layout.islands.length || layout.tris.length) { k = keep * W; fit(); redraw(); } });
  ro.observe(canvas);
  function close() { clearTimeout(sharp); cancelAnimationFrame(raf); ro.disconnect(); removeEventListener('keydown', onKey, true); wrap.remove(); document.documentElement.classList.remove('uvv-open'); opts.onClose?.(); }

  resize(); fit(); paint();
  info.textContent = t('Preparing islands…', 'Đang tách các đảo UV…');
  setTimeout(() => {
    layout = buildLayout(opts.meshes);
    info.textContent = t(`${layout.islands.length} UV island(s). Drag to move, wheel / pinch to zoom, double-click to fit.`, `${layout.islands.length} đảo UV. Kéo để di chuyển, lăn / chụm để zoom, bấm đúp để vừa khung.`);
    redraw();
  }, 30);
  return close;
}
