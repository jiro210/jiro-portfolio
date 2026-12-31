/**
 * /models page: gallery of published characters → click opens a large Sketchfab-style viewer.
 * Visitors only view published characters. Models are added, textured and removed in the admin editor:
 * GLB + thumbnail go to the public Supabase bucket `media`, the list lives in `site_settings.models`.
 */
import { isCosmicMotionReduced } from './cosmic-motion';
import { fetchModels, partsOf, type ModelEntry as Entry } from '../lib/models-store';
import { createViewerOutliner } from './viewer-outliner';
import { createAnimList } from './viewer-anim';
import { createShadingMenu, cyclesSamples, SHADERS, type Shader } from './viewer-shading';
import { LOOKS, LOOK_OFF, type Look, type ToneName } from './viewer-post';
import { quality } from './quality';
import type { Channel, ModelStats, ModelViewer, PartInfo, UVMesh, ViewMode } from './model-viewer';

const root = document.querySelector<HTMLElement>('[data-models]');
if (root) init(root);

function init(page: HTMLElement) {
  const vi = page.dataset.locale === 'vi';
  const t = (en: string, v: string) => (vi ? v : en);
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
  const grid = $('[data-vm-grid]'), empty = $('[data-vm-empty]'), modal = $('[data-vm-modal]'), panel = $('[data-vm-panel]');
  const host = $('[data-vm-host]'), loading = $('[data-vm-loading]'), bar = $('[data-vm-bar]'), loadingText = $('[data-vm-loading-text]');
  const errorEl = $('[data-vm-error]'), statsEl = $('[data-vm-stats]'), texEl = $('[data-vm-textures]'), texEmpty = $('[data-vm-textures-empty]');
  const uvBox = $('[data-vm-uv]'), uvCanvas = $<HTMLCanvasElement>('[data-vm-uv-canvas]'), uvSelect = $<HTMLSelectElement>('[data-vm-uv-mesh]'), uvNote = $('[data-vm-uv-note]');
  const titleEl = $('[data-vm-title]'), descEl = $('[data-vm-desc]'), toast = $('[data-vm-toast]');
  const checkerBox = $('[data-vm-checker]'), checkerRange = $<HTMLInputElement>('[data-vm-checker-range]'), uvOpen = $<HTMLButtonElement>('[data-vm-uv-open]');
    const channelBox = $('[data-vm-channel]'), channelSel = $<HTMLSelectElement>('[data-vm-channel-select]');
  const reduce = isCosmicMotionReduced();

  // the dialog must sit above the site header's stacking context
  document.body.append(modal, toast);

  let entries: Entry[] = [];
  let viewer: ModelViewer | null = null;
  let stats: ModelStats | null = null;
  let uvData: UVMesh[] = [];
  let opener: HTMLElement | null = null;
  let uvClose: (() => void) | null = null;
  let token = 0;
  const fxBox = $('[data-vm-fx]');
  const fx = (k: string) => $<HTMLInputElement>(`[data-vm-fx-${k}]`);
  const fxPreset = $<HTMLSelectElement>('[data-vm-fx-preset]'), fxTone = $<HTMLSelectElement>('[data-vm-fx-tone]');
  let parts: PartInfo[] = [];
  let curPart: number | null = null;
  // Outliner (meshes + bones) and Weight Mode: the same module the admin editor uses
  const anims = createAnimList(host.parentElement!, { t, viewer: () => viewer });
  const outliner = createViewerOutliner($('[data-vm-stage]'), {
    t,
    viewer: () => viewer,
    onPart: (index) => selectPart(index),
    selectedPart: () => curPart,
    relatedPart: (p) => p.materials.includes(curSet),
    onParts: () => { parts = viewer?.parts() ?? []; },
  });

  /** Opens while the mouse is over `zone`, closes shortly after it leaves. Touch and keyboard use the button. */
  function hoverMenu(button: HTMLElement, zone: HTMLElement, isOpen: () => boolean, set: (open: boolean) => void) {
    let timer = 0, mouse = false;
    zone.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'mouse') return; clearTimeout(timer); set(true); });
    zone.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'mouse') return; clearTimeout(timer); timer = window.setTimeout(() => set(false), 280); });
    button.addEventListener('pointerdown', (e) => { mouse = e.pointerType === 'mouse'; });
    button.addEventListener('click', (e) => { clearTimeout(timer); set(mouse && e.detail ? true : !isOpen()); });
  }

  // every side section gets a minimise button so it doesn't cover the model
  document.querySelectorAll<HTMLElement>('.vm-side > section > h3').forEach((h) => {
    const box = h.parentElement as HTMLElement; const b = document.createElement('button');
    b.type = 'button'; b.className = 'vm-min'; b.setAttribute('aria-expanded', 'true'); b.textContent = '–'; b.title = t('Minimise / expand', 'Thu nhỏ / mở rộng');
    b.addEventListener('click', () => { const min = !box.classList.contains('is-min'); box.classList.toggle('is-min', min); b.setAttribute('aria-expanded', String(!min)); b.textContent = min ? '+' : '–'; });
    h.append(b);
  });
  function readLook(): Look {
    if (LOOKS[fxPreset.value]?.rt) return { ...LOOKS[fxPreset.value], exposure: +fx('exposure').value, tone: fxTone.value as ToneName, ...(fxPreset.value === 'cycles' ? { samples: cyclesSamples() } : {}) };
    const on = fxPreset.value !== 'off' || fx('ao').checked || fx('lumen').checked || +fx('bloom').value > 0 || +fx('vignette').value > 0 || +fx('aberration').value > 0 || fxTone.value !== 'aces' || +fx('exposure').value !== 1;
    return { ...LOOK_OFF, on, tone: fxTone.value as ToneName, exposure: +fx('exposure').value, bloom: +fx('bloom').value, vignette: +fx('vignette').value, aberration: +fx('aberration').value, grain: fxPreset.value === 'off' ? 0 : .04, ao: fx('ao').checked, lumen: fx('lumen').checked };
  }
  const bgInput = $<HTMLInputElement>('[data-vm-bg]');
  const BG_KEY = 'jiro:vm-bg';
  const setBg = (color: string | null) => { viewer?.setBackground(color); if (color) bgInput.value = color; try { color ? localStorage.setItem(BG_KEY, color) : localStorage.removeItem(BG_KEY); } catch { /* optional */ } };
  bgInput.addEventListener('input', () => setBg(bgInput.value));
  $('[data-vm-bg-reset]').addEventListener('click', () => { bgInput.value = '#0d0c12'; setBg(null); });
  for (const sw of fxBox.querySelectorAll<HTMLElement>('[data-bg]')) { sw.style.background = sw.dataset.bg!; sw.addEventListener('click', () => setBg(sw.dataset.bg!)); }
  const savedBg = () => { try { return localStorage.getItem(BG_KEY); } catch { return null; } };
  const applyLook = () => viewer?.setLook(readLook());
  const pushLook = (l: Look) => { fxTone.value = l.tone; fx('exposure').value = String(l.exposure); fx('bloom').value = String(l.bloom); fx('vignette').value = String(l.vignette); fx('aberration').value = String(l.aberration); fx('ao').checked = l.ao; fx('lumen').checked = l.lumen; };
  fxPreset.addEventListener('change', () => { pushLook(LOOKS[fxPreset.value] ?? LOOK_OFF); applyLook(); });
  for (const k of ['exposure', 'bloom', 'vignette', 'aberration', 'ao', 'lumen']) fx(k).addEventListener('input', () => { if (fxPreset.value === 'off' && (k === 'ao' || k === 'lumen' || +fx(k).value !== 0)) { /* manual tweak keeps preset label */ } applyLook(); });
  fxTone.addEventListener('change', applyLook);

  const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1)}k` : n.toLocaleString('en-US'));
  const mb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const say = (text: string, bad = false) => { toast.textContent = text; toast.hidden = false; toast.classList.toggle('is-error', bad); clearTimeout((say as any).t); (say as any).t = setTimeout(() => { toast.hidden = true; }, bad ? 7000 : 3500); };

  /* ───── data ───── */
  async function loadEntries() {
    let failed = false;
    try { entries = await fetchModels(); } catch { entries = []; failed = true; }
    renderGrid();
    if (failed) empty.textContent = empty.dataset.error ?? '';
    const wanted = new URLSearchParams(location.search).get('m');
    const hit = entries.find((e) => e.id === wanted);
    if (hit) openEntry(hit, grid.querySelector<HTMLElement>(`[data-id="${CSS.escape(hit.id)}"]`));
  }

  function renderGrid() {
    grid.replaceChildren();
    grid.removeAttribute('aria-busy');
    empty.textContent = empty.dataset.text ?? '';
    empty.hidden = entries.length > 0;
    for (const e of entries) {
      const card = document.createElement('button'); card.type = 'button'; card.className = 'vm-card'; card.dataset.id = e.id;
      const img = document.createElement('img'); img.loading = 'lazy'; img.alt = e.title; img.src = e.thumb || ''; img.decoding = 'async';
      const meta = document.createElement('span'); meta.className = 'vm-card-meta';
      const h = document.createElement('b'); h.textContent = e.title;
      const s = document.createElement('small'); s.textContent = `${fmt(e.tris)} tris · ${e.textures} ${t('textures', 'texture')}${e.bones ? ` · ${e.bones} ${t('bones', 'bone')}` : ''}`;
      meta.append(h, s); card.append(img, meta);
      card.addEventListener('click', () => openEntry(e, card));
      grid.append(card);
    }
  }

  /* ───── modal ───── */
  function openModal(from: HTMLElement | null) {
    opener = from; modal.hidden = false; document.documentElement.classList.add('vm-open');
    if (!reduce && from) {
      const a = from.getBoundingClientRect(), b = panel.getBoundingClientRect();
      panel.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})`, opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 360, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
    $<HTMLElement>('[data-vm-close].vm-btn').focus();
  }
  function closeModal() {
    token++; modal.hidden = true; document.documentElement.classList.remove('vm-open');
    outliner.reset(); viewer?.dispose(); viewer = null; host.replaceChildren(); stats = null; shading.close(); uvClose?.(); uvClose = null;
    const u = new URL(location.href); if (u.searchParams.has('m')) { u.searchParams.delete('m'); history.replaceState(null, '', u); }
    opener?.focus();
  }
  modal.addEventListener('click', (ev) => { if ((ev.target as HTMLElement).closest('[data-vm-close]')) closeModal(); });
  addEventListener('keydown', (ev) => {
    if (modal.hidden) return;
    if (ev.key === 'Escape') closeModal();
    // Blender keys in the 3D view: G = move tool, R = rotate tool (switches the skeleton gizmo on first if it is off)
    if ((ev.key === 'g' || ev.key === 'G' || ev.key === 'r' || ev.key === 'R') && !ev.ctrlKey && !ev.metaKey && !ev.altKey && loading.hidden) {
      const tgt = ev.target as HTMLElement; if (tgt.closest('input, textarea, select, [contenteditable]')) return;
      ev.preventDefault();
      outliner.setTool(ev.key.toLowerCase() === 'g' ? 'translate' : 'rotate');
    }
    if (ev.key === 'Tab') { // keep focus inside the dialog
      const f = [...modal.querySelectorAll<HTMLElement>('button:not([hidden]),select,input:not([hidden])')].filter((x) => !x.closest('[hidden]') && !(x as HTMLButtonElement).disabled);
      if (!f.length) return; const first = f[0], last = f[f.length - 1];
      if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); } else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    }
  });

  function resetUI() {
    errorEl.hidden = true; loading.hidden = false; bar.style.width = '0%'; loadingText.textContent = t('Loading model…', 'Đang tải mô hình…');
    statsEl.replaceChildren(); texEl.replaceChildren(); uvBox.hidden = true; texEmpty.hidden = true; channelBox.hidden = true;
    outliner.reset(); anims.reset(); setBox.hidden = true; openSets(false); curSet = ''; curPart = null; parts = [];
    setMode('shaded', true); setPressed('wire-overlay', false); setPressed('grid', true); setPressed('rotate', false);
    checkerBox.hidden = true; $('[data-vm-rt]').hidden = true;
  }

  const paint = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  async function show(source: (string | File)[], label: { title: string; note: string }, fromEl: HTMLElement | null, entry?: Entry) {
    shading.close(); fxPreset.value = 'off'; pushLook(LOOK_OFF);
    resetUI(); titleEl.textContent = label.title; descEl.textContent = label.note;
    openModal(fromEl);
    const my = ++token;
    loading.hidden = false; bar.style.width = '0%'; loadingText.textContent = t('Preparing 3D model…', 'Đang chuẩn bị mô hình 3D…');
    try {
      await paint();   // let the loading screen reach the screen before any heavy work starts
      const mod = await import('./model-viewer');
      if (my !== token) return;
      viewer?.dispose(); host.replaceChildren();
      const qm = quality().model;
      viewer = new mod.ModelViewer(host, qm.fx ? {} : { dpr: qm.dpr, antialias: qm.antialias, shadows: qm.shadows || wide.matches });   // shadows only render once Lumen-style is switched on
      viewer.onRayTrace = (n, total, error) => {
        const line = $('[data-vm-rt]'); line.hidden = n === null || !!error;
        if (error) say(t('Ray tracing is not available on this device.', 'Máy này không chạy được ray tracing.'), true);
        else if (n !== null) line.textContent = n >= total ? t('Ray traced ✓', 'Ray tracing xong ✓') : n < 1 ? t('Preparing ray tracing…', 'Đang chuẩn bị ray tracing…') : `Ray tracing ${n}/${total}`;
      };
      { const bg = savedBg(); if (bg) { viewer.setBackground(bg); bgInput.value = bg; } }
      stats = await viewer.load(source, (f) => { bar.style.width = `${Math.round(f * 100)}%`; loadingText.textContent = f >= 1 ? t('Building the 3D view…', 'Đang dựng khung nhìn 3D…') : `${t('Downloading model', 'Đang tải mô hình')} ${Math.round(f * 100)}%`; });
      if (my !== token) return;
      if (entry?.maps && Object.keys(entry.maps).length) {
        loadingText.textContent = t('Applying textures…', 'Đang áp texture…');
        try {
          stats = await viewer.applyMaps(entry.maps);
          if (viewer.failedMaps.length) say(`${t('Could not load', 'Không tải được')}: ${viewer.failedMaps.slice(0, 3).join(', ')}${viewer.failedMaps.length > 3 ? '…' : ''}`, true);
        } catch { say(t('Some textures could not be loaded.', 'Một số texture không tải được.'), true); }
        if (my !== token) return;
      }
      loadingText.textContent = t('Preparing textures and UV…', 'Đang chuẩn bị texture và UV…'); await paint();
      viewer.limitTextures(quality().model.texture);
      uvData = viewer.uvMeshes(); uvCache.clear();
      parts = viewer.parts(); curPart = null; renderStats(stats); outliner.load(); renderSets(stats);
      loading.hidden = true;
      anims.render();
      // animation files load after the model is already on screen
      if (entry?.anims?.length) {
        anims.loading();
        const failed = await viewer.syncAnimations(entry.anims);
        if (my !== token) return;
        if (failed.length) say(`${t('Could not load animation', 'Không tải được animation')}: ${failed.slice(0, 3).join(', ')}`, true);
        anims.render(); renderStats(viewer.stats!);
      }
    } catch (e) {
      if (my !== token) return;
      loading.hidden = true; errorEl.hidden = false;
      errorEl.textContent = (e as Error).message || t('Could not open this model.', 'Không mở được mô hình này.');
    }
  }

  function openEntry(e: Entry, card: HTMLElement | null) {
    const u = new URL(location.href); u.searchParams.set('m', e.id); history.replaceState(null, '', u);
    void show(partsOf(e), { title: e.title, note: e.note }, card, e);
  }

  /* ───── stats & textures ───── */
  const CH_NAME: Record<Channel, string> = { map: 'Base color', normalMap: 'Normal', roughnessMap: 'Roughness', metalnessMap: 'Metalness', aoMap: 'AO', clearcoatMap: 'Clearcoat', transmissionMap: 'Transmission', specularIntensityMap: 'Specular', emissiveMap: 'Emission', sssMap: 'Subsurface', alphaMap: 'Alpha' };
  function renderStats(s: ModelStats) {
    const rows: [string, string][] = [
      [t('Triangles', 'Tris'), s.tris.toLocaleString('en-US')], [t('Vertices', 'Đỉnh (verts)'), s.verts.toLocaleString('en-US')],
      [t('Meshes', 'Mesh'), String(s.meshes)], [t('Materials', 'Material'), String(s.materials)],
      [t('Textures', 'Texture'), s.textures.length ? `${s.textures.length} · ~${mb(s.vramBytes)} VRAM` : '0'],
      [t('Bones', 'Bone'), s.skinned ? String(s.bones) : t('none (not rigged)', 'không (chưa rig)')], [t('Animations', 'Animation'), String(s.animations)],
      [t('Size (m)', 'Kích thước (mét)'), sizeMeters(s.size)], [t('File size', 'Dung lượng file'), s.fileBytes ? mb(s.fileBytes) : '—'],
    ];
    statsEl.replaceChildren(...rows.flatMap(([k, v]) => { const dt = document.createElement('dt'); dt.textContent = k; const dd = document.createElement('dd'); dd.textContent = v; return [dt, dd]; }));
  }

  /** Small preview of a texture, produced without blocking the page (the big image is shrunk off-thread when the browser can). */
  function thumbOf(src: CanvasImageSource | null, size = 96) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d')!; g.fillStyle = '#15141a'; g.fillRect(0, 0, size, size);
    if (src) void shrink(src, size).then((x) => { if (x) g.drawImage(x, 0, 0, size, size); });
    return c;
  }
  async function shrink(src: CanvasImageSource, size: number): Promise<CanvasImageSource | null> {
    try {
      if ('createImageBitmap' in window && (src instanceof HTMLImageElement || src instanceof HTMLCanvasElement || src instanceof ImageBitmap)) return await createImageBitmap(src, { resizeWidth: size, resizeHeight: size, resizeQuality: 'medium' });
      return src;
    } catch { return null; }
  }
  let uvBg: CanvasImageSource | null = null;
  const shrunk = new WeakMap<object, CanvasImageSource>();   // a texture is shrunk once, then reused every time the UV view switches
  async function setUvBg(src: CanvasImageSource | null) {
    if (!src) uvBg = null;
    else if (shrunk.has(src as object)) uvBg = shrunk.get(src as object)!;
    else { const r = await shrink(src, 1024); uvBg = r; if (r) shrunk.set(src as object, r); }
    void drawUVNow();
  }
  const SLOT_ORDER: string[] = ['map', 'alphaMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'clearcoatMap', 'transmissionMap', 'specularIntensityMap', 'sssMap'];
  const rank = (tx: ModelStats['textures'][number]) => Math.min(...tx.slots.map((x) => SLOT_ORDER.indexOf(x)).map((i) => (i < 0 ? 99 : i)));
  /** glTF is in metres by spec, but FBX/Blender exports are often centimetres: a character "1.8 m" tall shows up as 180. Guess by magnitude, show metres. */
  function sizeMeters(size: number[]) {
    const big = Math.max(...size), k = big > 3000 ? 0.001 : big > 30 ? 0.01 : 1;
    return size.map((v) => (v * k).toFixed(2)).join(' × ') + ' m' + (k !== 1 ? ` (${t('converted from', 'quy đổi từ')} ${k === 0.01 ? 'cm' : 'mm'})` : '');
  }
  /* ───── texture set ⇄ UV ⇄ outliner: one choice drives all three ───── */
  const setBox = $('[data-vm-set]'), setBtn = $<HTMLButtonElement>('[data-vm-set] button'), setList = $('[data-vm-set-list]'), setName = $('[data-vm-set-name]'), setInfo = $('[data-vm-set-info]');
  const LOOSE = '\u0000loose';   // textures no material uses
  let curSet = '';
  const openSets = (on: boolean) => { setBox.classList.toggle('is-open', on); setBtn.setAttribute('aria-expanded', String(on)); };
  hoverMenu(setBtn, setBox, () => setBox.classList.contains('is-open'), openSets);
  const texturesOf = (s: ModelStats, name: string) => s.textures.filter((x) => (name === LOOSE ? !x.materials.length : x.materials.includes(name))).sort((p, q) => rank(p) - rank(q));
  const setNames = (s: ModelStats) => [...new Set([...uvData.map((m) => m.material), ...parts.flatMap((p) => p.materials), ...s.textures.flatMap((x) => x.materials)])].concat(s.textures.some((x) => !x.materials.length) ? [LOOSE] : []);
  const labelOf = (name: string) => (name === LOOSE ? t('Other textures', 'Texture khác') : name);
  const infoOf = (s: ModelStats, name: string) => `${texturesOf(s, name).length} map · ${parts.filter((p) => p.materials.includes(name)).length} mesh`;
  function card(tx: ModelStats['textures'][number]) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'vm-tex';
    const meta = document.createElement('span'); const n = document.createElement('b'); n.textContent = tx.slots.map((x) => CH_NAME[x]).join(' + ');
    const d = document.createElement('small'); d.textContent = `${tx.width}×${tx.height} · ${mb(tx.vramBytes)}`;
    meta.append(n, d); b.append(thumbOf(tx.source), meta);
    b.addEventListener('click', () => {
      requestAnimationFrame(() => { setMode('texture'); channelSel.value = tx.slots[0]; viewer?.setChannel(tx.slots[0]); });
      void setUvBg(tx.source);
    });
    return b;
  }
  /** Redraws the dropdown, the maps of the open set and its UV layout. */
  function paintSet() {
    if (!stats) return;
    const s = stats, names = setNames(s);
    setBox.hidden = !names.length;
    setName.textContent = labelOf(curSet); setInfo.textContent = infoOf(s, curSet);
    setList.replaceChildren(...names.map((name) => {
      const li = document.createElement('li'); const b = document.createElement('button'); b.type = 'button'; b.dataset.set = name; b.setAttribute('aria-current', String(name === curSet));
      const n = document.createElement('span'); n.textContent = labelOf(name); const i = document.createElement('small'); i.textContent = infoOf(s, name);
      b.append(n, i); b.addEventListener('click', () => { openSets(false); selectSet(name); }); li.append(b); return li;
    }));
    const list = texturesOf(s, curSet);
    texEl.replaceChildren(...list.map(card));
    texEmpty.hidden = list.length > 0;
    texEmpty.textContent = s.textures.length ? t('This set has no texture.', 'Set này không có texture.') : t('This model has no embedded textures.', 'Mô hình này không có texture nhúng.');
    paintUVList();
    void setUvBg((curSet === LOOSE ? list[0] : list.find((x) => x.slots.includes('map')) ?? list[0])?.source ?? null);
  }
  function selectSet(name: string) { curSet = name; curPart = null; paintSet(); outliner.render(); }
  let flash = 0;
  /** Choosing a mesh (in the outliner, on the model or in the UV list) opens its texture set and UV. */
  function selectPart(index: number) {
    const p = parts[index]; if (!p) return;
    curPart = index; curSet = p.materials[0]; paintSet(); outliner.render(); outliner.scrollToSelected();
    viewer?.highlightPart(index); clearTimeout(flash); flash = window.setTimeout(() => viewer?.highlightPart(null), 1200);
  }
  function renderSets(s: ModelStats) {
    const names = setNames(s);
    curSet = names.find((n) => texturesOf(s, n).some((x) => x.slots.includes('map'))) ?? names[0] ?? '';
    curPart = null; paintSet(); outliner.render();
  }
  // click (not drag) on the model picks that mesh; while the skeleton is on, a click on a joint picks the joint instead
  let down: { x: number; y: number } | null = null;
  host.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  host.addEventListener('pointerup', (e) => {
    const was = down; down = null;
    if (!was || !viewer || !stats || Math.hypot(e.clientX - was.x, e.clientY - was.y) > 5) return;
    if (outliner.blocksModelPick(e.clientX, e.clientY, e.pointerType === 'touch')) return;
    const hit = viewer.pickPart(e.clientX, e.clientY); if (hit !== null) selectPart(hit);
  });

  /* ───── UV ───── */
  const uvCache = new Map<string, UVMesh[]>();
  /** The chosen mesh, or every mesh of the open set (kept, so the drawn layer is reused). */
  function uvShown(): UVMesh[] {
    const key = curPart === null ? `set:${curSet}` : `part:${curPart}`;
    let list = uvCache.get(key);
    if (!list) { list = uvData.filter((m) => (curPart === null ? m.material === curSet : m.part === curPart)); uvCache.set(key, list); }
    return list;
  }
  let uvTimer = 0;
  function drawUVNow() {
    clearTimeout(uvTimer);
    uvTimer = window.setTimeout(async () => {
      const { drawUV } = await import('./model-viewer');
      const list = uvShown();
      drawUV(uvCanvas, list, uvBg);
      uvCanvas.dataset.meshes = String(list.length);
    }, 40);
  }
  function paintUVList() {
    const inSet = uvData.filter((m) => m.material === curSet);
    uvBox.hidden = !inSet.length && curPart === null; if (uvBox.hidden) return;
    uvSelect.replaceChildren(new Option(t('All meshes of this set', 'Mọi mesh của set'), ''), ...inSet.map((m) => new Option(m.name, String(m.part))));
    uvSelect.value = curPart === null ? '' : String(curPart);
    uvNote.textContent = uvShown().length ? t('Tap the picture to open it full screen: zoom, numbered islands, checker and colours.', 'Bấm vào hình để mở toàn màn hình: zoom, số thứ tự đảo, checker và đổi màu.') : t('This mesh has no UV.', 'Mesh này không có UV.');
  }
  uvOpen.addEventListener('click', async () => {
    const list = uvShown();
    if (!list.length || uvClose) return;
    const { openUVViewer } = await import('./uv-viewer');
    uvClose = openUVViewer({ meshes: list, texture: uvBg, t, onChecker: (k) => viewer?.setCheckerScale(k), onClose: () => { uvClose = null; } });
  });
  checkerRange.addEventListener('input', () => viewer?.setCheckerScale(Number(checkerRange.value) / 16));
  uvSelect.addEventListener('change', () => (uvSelect.value === '' ? selectSet(curSet) : selectPart(Number(uvSelect.value))));

  /* ───── controls ───── */
  function setPressed(tool: string, on: boolean) { document.querySelector<HTMLElement>(`[data-tool="${tool}"]`)?.setAttribute('aria-pressed', String(on)); }
  function setMode(m: ViewMode, silent = false) {
    modal.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => { const on = b.dataset.mode === m; b.setAttribute('aria-pressed', String(on)); if (on) $('[data-vm-modes-label]').textContent = b.dataset.label ?? ''; });
    channelBox.hidden = m !== 'texture'; checkerBox.hidden = m !== 'uv';
    if (!silent) viewer?.setMode(m);
  }
  const wide = matchMedia('(min-width: 901px)');   // PC has room to keep every shading mode on screen
  if (!wide.matches) for (const id of ['pathtrace', 'cycles']) fxPreset.querySelector(`option[value="${id}"]`)?.remove();   // ray tracing is for PCs
  const shading = createShadingMenu($('[data-vm-modes] [data-mode="shaded"]'), $('[data-vm-stage]'), {
    t,
    settings: fxBox,
    resample: () => applyLook(),
    available: () => (wide.matches ? ['off', 'pathtrace', 'cycles', 'lumen'] : quality().model.fx ? ['off', 'lumen'] : ['off']),
    current: () => (SHADERS.some((s) => s.id === fxPreset.value) ? (fxPreset.value as Shader) : 'off'),
    pick: (id) => { setMode('shaded'); fxPreset.value = id; fxPreset.dispatchEvent(new Event('change')); $('[data-vm-modes-label]').textContent = SHADERS.find((s) => s.id === id)!.name; },
  });
  modal.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode as ViewMode)));
  channelSel.addEventListener('change', () => viewer?.setChannel(channelSel.value as Channel));
  modal.querySelectorAll<HTMLElement>('[data-tool]').forEach((b) => b.addEventListener('click', () => {
    if (!viewer) return; const tool = b.dataset.tool, on = b.getAttribute('aria-pressed') !== 'true';
    if (tool === 'zoom-in') viewer.zoom(0.8); else if (tool === 'zoom-out') viewer.zoom(1.25); else if (tool === 'reset') viewer.resetView();
    else if (tool === 'wire-overlay') { viewer.setWireOverlay(on); b.setAttribute('aria-pressed', String(on)); }
    else if (tool === 'grid') { viewer.setGrid(on); b.setAttribute('aria-pressed', String(on)); }
    else if (tool === 'rotate') { viewer.setAutoRotate(on); b.setAttribute('aria-pressed', String(on)); }
  }));

  void loadEntries();
}
