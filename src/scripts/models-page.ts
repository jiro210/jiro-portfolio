/**
 * /models page: gallery of published characters → click opens a large Sketchfab-style viewer.
 * Anyone can preview a local .glb (nothing is uploaded). A signed-in admin can publish it:
 * GLB + thumbnail go to the public Supabase bucket `media`, the list lives in `site_settings.models`.
 */
import { readSession } from '../lib/session';
import { expandUpload, fetchModels, partsOf, publishModel, saveModels, type ModelEntry as Entry } from '../lib/models-store';
import type { Channel, ModelStats, ModelViewer, UVMesh, ViewMode } from './model-viewer';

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
  const publishBtn = $<HTMLButtonElement>('[data-vm-publish]'), removeBtn = $<HTMLButtonElement>('[data-vm-remove]');
  const form = $('[data-vm-publish-form]'), nameIn = $<HTMLInputElement>('[data-vm-name]'), notesIn = $<HTMLInputElement>('[data-vm-notes]');
  const channelBox = $('[data-vm-channel]'), channelSel = $<HTMLSelectElement>('[data-vm-channel-select]');
  const animBtn = document.querySelector<HTMLButtonElement>('[data-tool="anim"]')!;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // the dialog must sit above the site header's stacking context
  document.body.append(modal, toast);

  const admin = !!readSession();
  if (admin) $('[data-vm-admin-tag]').hidden = false;

  let entries: Entry[] = [];
  let viewer: ModelViewer | null = null;
  let current: { entry?: Entry; files?: File[] } | null = null;
  let stats: ModelStats | null = null;
  let uvData: UVMesh[] = [];
  let opener: HTMLElement | null = null;
  let token = 0;

  const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1)}k` : n.toLocaleString('en-US'));
  const mb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const say = (text: string, bad = false) => { toast.textContent = text; toast.hidden = false; toast.classList.toggle('is-error', bad); clearTimeout((say as any).t); (say as any).t = setTimeout(() => { toast.hidden = true; }, bad ? 7000 : 3500); };

  /* ───── data ───── */
  async function loadEntries() {
    try { entries = await fetchModels(); } catch { entries = []; }
    renderGrid();
    const wanted = new URLSearchParams(location.search).get('m');
    const hit = entries.find((e) => e.id === wanted);
    if (hit) openEntry(hit, grid.querySelector<HTMLElement>(`[data-id="${CSS.escape(hit.id)}"]`));
  }

  function renderGrid() {
    grid.replaceChildren();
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
    viewer?.dispose(); viewer = null; host.replaceChildren(); current = null; stats = null;
    const u = new URL(location.href); if (u.searchParams.has('m')) { u.searchParams.delete('m'); history.replaceState(null, '', u); }
    opener?.focus();
  }
  modal.addEventListener('click', (ev) => { if ((ev.target as HTMLElement).closest('[data-vm-close]')) closeModal(); });
  addEventListener('keydown', (ev) => {
    if (modal.hidden) return;
    if (ev.key === 'Escape') closeModal();
    if (ev.key === 'Tab') { // keep focus inside the dialog
      const f = [...modal.querySelectorAll<HTMLElement>('button:not([hidden]),select,input:not([hidden])')].filter((x) => !x.closest('[hidden]') && !(x as HTMLButtonElement).disabled);
      if (!f.length) return; const first = f[0], last = f[f.length - 1];
      if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); } else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    }
  });

  function resetUI() {
    errorEl.hidden = true; loading.hidden = false; bar.style.width = '0%'; loadingText.textContent = t('Loading model…', 'Đang tải mô hình…');
    statsEl.replaceChildren(); texEl.replaceChildren(); uvBox.hidden = true; texEmpty.hidden = true; channelBox.hidden = true; animBtn.hidden = true;
    setMode('shaded', true); setPressed('wire-overlay', false); setPressed('grid', true); setPressed('rotate', false); setPressed('anim', false);
    publishBtn.hidden = true; removeBtn.hidden = true; form.hidden = true; titleEl.hidden = false; descEl.hidden = false;
  }

  async function show(source: (string | File)[], label: { title: string; note: string }, fromEl: HTMLElement | null, entry?: Entry) {
    resetUI(); titleEl.textContent = label.title; descEl.textContent = label.note;
    openModal(fromEl);
    const my = ++token;
    try {
      const mod = await import('./model-viewer');
      if (my !== token) return;
      viewer?.dispose(); host.replaceChildren();
      viewer = new mod.ModelViewer(host);
      stats = await viewer.load(source, (f) => { bar.style.width = `${Math.round(f * 100)}%`; if (f >= 1) loadingText.textContent = t('Preparing…', 'Đang xử lý…'); });
      if (my !== token) return;
      if (entry?.maps && Object.keys(entry.maps).length) {
        loadingText.textContent = t('Applying textures…', 'Đang áp texture…');
        try { stats = await viewer.applyMaps(entry.maps); } catch { say(t('Some textures could not be loaded.', 'Một số texture không tải được.'), true); }
        if (my !== token) return;
      }
      uvData = viewer.uvMeshes();
      renderStats(stats); renderTextures(stats); renderUV();
      animBtn.hidden = !viewer.hasAnimation();
      loading.hidden = true;
    } catch (e) {
      if (my !== token) return;
      loading.hidden = true; errorEl.hidden = false;
      errorEl.textContent = (e as Error).message || t('Could not open this model.', 'Không mở được mô hình này.');
    }
  }

  function openEntry(e: Entry, card: HTMLElement | null) {
    current = { entry: e };
    const u = new URL(location.href); u.searchParams.set('m', e.id); history.replaceState(null, '', u);
    void show(partsOf(e), { title: e.title, note: e.note }, card, e).then(() => { if (admin) removeBtn.hidden = false; });
  }

  /* ───── stats & textures ───── */
  const CH_NAME: Record<Channel, string> = { map: 'Base color', normalMap: 'Normal', roughnessMap: 'Roughness', metalnessMap: 'Metalness', aoMap: 'AO', clearcoatMap: 'Clearcoat', transmissionMap: 'Transmission', emissiveMap: 'Emissive', alphaMap: 'Alpha' };
  function renderStats(s: ModelStats) {
    const rows: [string, string][] = [
      [t('Triangles', 'Tris'), s.tris.toLocaleString('en-US')], [t('Vertices', 'Đỉnh (verts)'), s.verts.toLocaleString('en-US')],
      [t('Meshes', 'Mesh'), String(s.meshes)], [t('Materials', 'Material'), String(s.materials)],
      [t('Textures', 'Texture'), s.textures.length ? `${s.textures.length} · ~${mb(s.vramBytes)} VRAM` : '0'],
      [t('Bones', 'Bone'), s.skinned ? String(s.bones) : t('none (not rigged)', 'không (chưa rig)')], [t('Animations', 'Animation'), String(s.animations)],
      [t('Size (units)', 'Kích thước'), s.size.map((v) => v.toFixed(2)).join(' × ')], [t('File size', 'Dung lượng file'), s.fileBytes ? mb(s.fileBytes) : '—'],
    ];
    statsEl.replaceChildren(...rows.flatMap(([k, v]) => { const dt = document.createElement('dt'); dt.textContent = k; const dd = document.createElement('dd'); dd.textContent = v; return [dt, dd]; }));
  }

  function thumbOf(src: CanvasImageSource | null, size = 96) {
    const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d')!;
    g.fillStyle = '#15141a'; g.fillRect(0, 0, size, size);
    if (src) { try { g.drawImage(src, 0, 0, size, size); } catch { /* unreadable */ } }
    return c;
  }
  let uvBg: CanvasImageSource | null = null;
  function renderTextures(s: ModelStats) {
    texEmpty.hidden = s.textures.length > 0;
    texEl.replaceChildren(...s.textures.map((tx) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'vm-tex';
      const meta = document.createElement('span'); const n = document.createElement('b'); n.textContent = tx.slots.map((x) => CH_NAME[x]).join(' + ');
      const d = document.createElement('small'); d.textContent = `${tx.width}×${tx.height} · ${mb(tx.vramBytes)}`;
      meta.append(n, d); b.append(thumbOf(tx.source), meta);
      b.addEventListener('click', () => {
        uvBg = tx.source; void drawUVNow(); setMode('texture'); channelSel.value = tx.slots[0]; viewer?.setChannel(tx.slots[0]);
      });
      return b;
    }));
    uvBg = s.textures.find((x) => x.slots.includes('map'))?.source ?? s.textures[0]?.source ?? null;
  }

  async function drawUVNow() {
    const { drawUV } = await import('./model-viewer');
    const pick = uvSelect.value === '' ? null : Number(uvSelect.value);
    drawUV(uvCanvas, uvData, uvBg, pick);
  }
  function renderUV() {
    uvBox.hidden = uvData.length === 0; if (!uvData.length) return;
    uvSelect.replaceChildren(new Option(t('All meshes', 'Tất cả mesh'), ''), ...uvData.map((m, i) => new Option(`${m.name} · ${m.material}`, String(i))));
    const overlap = uvData.length; uvNote.textContent = t(`${overlap} UV set(s). Cyan lines = UV islands over the texture; overlap or empty space shows texel waste.`, `${overlap} bộ UV. Đường cyan = các đảo UV trên texture; chồng lấn hoặc khoảng trống cho thấy lãng phí texel.`);
    void drawUVNow();
  }
  uvSelect.addEventListener('change', () => void drawUVNow());

  /* ───── controls ───── */
  function setPressed(tool: string, on: boolean) { document.querySelector<HTMLElement>(`[data-tool="${tool}"]`)?.setAttribute('aria-pressed', String(on)); }
  function setMode(m: ViewMode, silent = false) {
    modal.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
    channelBox.hidden = m !== 'texture';
    if (!silent) viewer?.setMode(m);
  }
  modal.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode as ViewMode)));
  channelSel.addEventListener('change', () => viewer?.setChannel(channelSel.value as Channel));
  modal.querySelectorAll<HTMLElement>('[data-tool]').forEach((b) => b.addEventListener('click', () => {
    if (!viewer) return; const tool = b.dataset.tool, on = b.getAttribute('aria-pressed') !== 'true';
    if (tool === 'zoom-in') viewer.zoom(0.8); else if (tool === 'zoom-out') viewer.zoom(1.25); else if (tool === 'reset') viewer.resetView();
    else if (tool === 'wire-overlay') { viewer.setWireOverlay(on); b.setAttribute('aria-pressed', String(on)); }
    else if (tool === 'grid') { viewer.setGrid(on); b.setAttribute('aria-pressed', String(on)); }
    else if (tool === 'rotate') { viewer.setAutoRotate(on); b.setAttribute('aria-pressed', String(on)); }
    else if (tool === 'anim') { const playing = viewer.toggleAnimation(); b.setAttribute('aria-pressed', String(playing)); b.textContent = playing ? '❚❚' : '▶'; }
  }));

  /* ───── local preview + admin publish ───── */
  $<HTMLInputElement>('[data-vm-local]').addEventListener('change', async (ev) => {
    const input = ev.target as HTMLInputElement; const picked = [...(input.files ?? [])]; input.value = '';
    if (!picked.length) return;
    let files: File[];
    try { files = await expandUpload(picked); } catch (e) { say((e as Error).message, true); return; }
    current = { files };
    const base = files[0].name.replace(/\.(glb|fbx)$/i, '');
    void show(files, { title: base, note: admin ? t('Local preview — not published yet.', 'Xem thử cục bộ — chưa đăng.') : t('Local preview — runs in your browser, nothing is uploaded.', 'Xem thử cục bộ — chạy trong trình duyệt, không tải lên.') }, null).then(() => {
      if (!admin || !stats || !current?.files) return;
      publishBtn.hidden = false; form.hidden = false; titleEl.hidden = true; descEl.hidden = true; nameIn.value = base; notesIn.value = '';
      const big = files.find((f) => f.size > 50 * 1048576);
      if (big) say(t(`"${big.name}" is over 50 MB — the Free Supabase plan will reject it. Split the model into parts and upload a .zip.`, `"${big.name}" lớn hơn 50 MB — gói Supabase Free sẽ từ chối. Hãy chia model thành nhiều phần và tải file .zip.`), true);
    });
  });

  publishBtn.addEventListener('click', async () => {
    if (!viewer || !stats || !current?.files) return;
    const files = current.files; const title = nameIn.value.trim() || files[0].name.replace(/\.(glb|fbx)$/i, ''); const note = notesIn.value.trim();
    publishBtn.disabled = true; const label = publishBtn.textContent;
    try {
      entries = await publishModel(files, { title, note }, { viewer, onProgress: (what, f) => { publishBtn.textContent = `${what} ${Math.round(f * 100)}%`; } });
      say(t('Published. Add textures in the editor (3D Models tab).', 'Đã đăng. Thêm texture trong editor (tab 3D Models).'));
      renderGrid(); closeModal();
    } catch (e) { say(`${t('Could not publish', 'Không đăng được')}: ${(e as Error).message}`, true); }
    finally { publishBtn.disabled = false; publishBtn.textContent = label; }
  });

  removeBtn.addEventListener('click', async () => {
    const e = current?.entry; if (!e) return;
    if (!confirm(t(`Remove "${e.title}" from the gallery? (The file stays in storage.)`, `Gỡ "${e.title}" khỏi gallery? (File vẫn còn trong kho lưu trữ.)`))) return;
    try {
      const items = (await fetchModels(true)).filter((x) => x.id !== e.id);
      await saveModels(items); entries = items; renderGrid(); closeModal(); say(t('Removed.', 'Đã gỡ.'));
    } catch (err) { say(`${t('Could not remove', 'Không gỡ được')}: ${(err as Error).message}`, true); }
  });

  void loadEntries();
}
