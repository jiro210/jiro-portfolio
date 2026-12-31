/**
 * Khung 3D của tab Models trong trình chỉnh: xem model đang chọn, đổi texture là thấy ngay,
 * xem bố cục UV và bật / tắt từng phần (mesh). Chỉ để xem: ẩn hiện phần không đổi gì trên web.
 */
import '../styles/models.css';   // dùng lại giao diện cửa sổ UV toàn màn hình của trang /models
import { partsOf, type ModelEntry } from '../lib/models-store';
import type { Channel, FittedClip, MatMaps, ModelStats, ModelViewer, PartInfo, UVMesh, ViewMode } from '../scripts/model-viewer';
import { el } from './dom';
import { createViewerOutliner, ICONS } from '../scripts/viewer-outliner';
import { createAnimList } from '../scripts/viewer-anim';
import { createShadingMenu, cyclesSamples, type Shader } from '../scripts/viewer-shading';
import { LOOKS } from '../scripts/viewer-post';

export type Studio = {
  el: HTMLElement;
  /** Hiện model này (null = chưa có model). Cùng model thì chỉ áp lại texture. */
  show(entry: ModelEntry | null, maps: Record<string, MatMaps>): Promise<void>;
  /** Ảnh đã nạp từ file trên máy dùng luôn cho link sau khi tải lên, khỏi tải lại. */
  alias(url: string, from: string): void;
  focusMaterial(name: string): void;
  /** Đọc một file animation và khớp với bộ xương của model đang hiện (để kiểm tra trước khi tải lên). */
  readAnimations(file: File): Promise<FittedClip[]>;
  destroy(): void;
  readonly viewer: ModelViewer | null;
};

const CHANNEL_NAME: [Channel, string][] = [['map', 'Base color'], ['normalMap', 'Normal'], ['roughnessMap', 'Roughness'], ['metalnessMap', 'Metalness'], ['aoMap', 'AO'],
  ['specularIntensityMap', 'Specular'], ['clearcoatMap', 'Clearcoat'], ['transmissionMap', 'Transmission'], ['sssMap', 'Subsurface'], ['emissiveMap', 'Emission'], ['alphaMap', 'Alpha']];

export function createModelStudio(vi: boolean): Studio {
  const t = (en: string, v: string) => (vi ? v : en);
  let viewer: ModelViewer | null = null;
  // three.js chỉ tải khi thật sự mở tab Models
  let lib: typeof import('../scripts/model-viewer') | null = null;
  let uvLib: typeof import('../scripts/uv-viewer') | null = null;
  let stats: ModelStats | null = null;
  let uvAll: UVMesh[] = [];
  let parts: PartInfo[] = [];
  let picked: number | null = null;
  let loadedKey = '';
  let mapsKey = '';
  let plainKey = '';
  let animKey = '';
  let gone = false;
  let closeUV: (() => void) | null = null;
  let queue: Promise<void> = Promise.resolve();
  let wanted: { entry: ModelEntry; maps: Record<string, MatMaps> } | null = null;

  const host = el('div', { class: 'ed-studio__host' });
  const note = el('p', { class: 'ed-studio__note', role: 'status' });
  const info = el('p', { class: 'ed-studio__info' });
  const rtLine = el('p', { class: 'ed-studio__rt', role: 'status' });
  const say = (text: string) => { note.textContent = text; note.hidden = !text; };
  /* a model being downloaded and built covers the view, so it never looks frozen or shows the previous model */
  const loadText = el('p', {});
  const loadBar = el('i', {});
  const loading = el('div', { class: 'ed-studio__loading', role: 'status', hidden: true }, el('b', { class: 'ed-studio__spin', 'aria-hidden': 'true' }), loadText, el('span', { class: 'ed-studio__progress' }, loadBar));
  const busy = (text: string | null, fraction = 0) => {
    loading.hidden = text === null;
    if (text !== null) { loadText.textContent = text; loadBar.style.width = `${Math.round(fraction * 100)}%`; }
  };

  /* ── thanh chế độ xem ── */
  const MODES: [ViewMode, string][] = [['shaded', t('Lit', 'Đủ sáng')], ['texture', 'Texture'], ['uv', t('UV check', 'Kiểm UV')], ['wire', t('Wireframe', 'Lưới')], ['clay', t('Clay', 'Đất sét')], ['normals', 'Normals']];
  const channel = el('select', { class: 'ed-input ed-studio__channel', 'aria-label': t('Map to show', 'Map muốn xem'), hidden: true },
    ...CHANNEL_NAME.map(([id, name]) => el('option', { value: id, text: name })));
  const modeButtons = MODES.map(([id, label]) => el('button', { type: 'button', class: 'ed-mini', 'data-mode': id, 'aria-pressed': String(id === 'shaded'), text: label, onclick: () => setMode(id) }));
  let shader: Shader = 'off';
  function applyShader() {
    if (!viewer) return;
    viewer.onRayTrace = (n, total, error) => { rtLine.textContent = error ? t('Ray tracing is not available on this device.', 'Máy này không chạy được ray tracing.') : n === null ? '' : n >= total ? t('Ray traced ✓', 'Ray tracing xong ✓') : `Ray tracing ${Math.floor(n)}/${total}`; };
    viewer.setLook(shader === 'cycles' ? { ...LOOKS.cycles, samples: cyclesSamples() } : LOOKS[shader]);
    if (!LOOKS[shader].rt) rtLine.textContent = '';
  }
  function setMode(mode: ViewMode) {
    modeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    channel.hidden = mode !== 'texture';
    viewer?.setMode(mode);
    paintUV();
  }
  channel.addEventListener('change', () => { viewer?.setChannel(channel.value as Channel); paintUV(); });
  const toggle = (label: string, on: boolean, set: (v: boolean) => void) => {
    const b = el('button', { type: 'button', class: 'ed-mini', 'aria-pressed': String(on), text: label });
    b.addEventListener('click', () => { const next = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(next)); set(next); });
    return b;
  };
  const wireBtn = toggle(t('Wire on top', 'Lưới phủ'), false, (v) => viewer?.setWireOverlay(v));
  const gridBtn = toggle(t('Floor', 'Sàn'), true, (v) => viewer?.setGrid(v));
  const spinBtn = toggle(t('Spin', 'Xoay'), false, (v) => viewer?.setAutoRotate(v));
  const resetBtn = el('button', { type: 'button', class: 'ed-mini', text: t('Reset view', 'Góc gốc'), onclick: () => viewer?.resetView() });
  const bar = el('div', { class: 'ed-studio__bar', role: 'toolbar', 'aria-label': t('View', 'Chế độ xem') }, ...modeButtons, channel, el('i', { class: 'ed-studio__sep' }), wireBtn, gridBtn, spinBtn, resetBtn);

  /* ── phần (mesh) ── */
  const partList = el('div', { class: 'ed-studio__parts' });
  const showAll = el('button', { type: 'button', class: 'ed-mini', text: t('Show all', 'Hiện tất cả'), onclick: () => setVisible(() => true) });
  function setVisible(rule: (p: PartInfo) => boolean) {
    if (!viewer) return;
    for (const p of parts) if (p.visible !== rule(p)) viewer.setPartVisible(p.index, rule(p));
    parts = viewer.parts();
    paintParts(); paintUVList(); paintUV(); outliner.render();
  }
  function pick(index: number | null) {
    picked = index;
    viewer?.highlightPart(index);
    uvSelect.value = index === null || ![...uvSelect.options].some((o) => o.value === String(index)) ? '' : String(index);
    paintParts(); paintUV(); outliner.render(); outliner.scrollToSelected();
    partList.querySelector<HTMLElement>('.is-on')?.scrollIntoView({ block: 'nearest' });
  }
  function paintParts() {
    const files = wanted ? (wanted.entry.parts ?? []) : [];
    const rows: HTMLElement[] = [];
    let file = -1;
    for (const p of parts) {
      if (files.length > 1 && p.file !== file) { file = p.file; rows.push(el('small', { class: 'ed-studio__file', text: files[file]?.name ?? `File ${file + 1}` })); }
      rows.push(el('div', { class: `ed-studio__part${p.index === picked ? ' is-on' : ''}${p.visible ? '' : ' is-off'}`, 'data-part': p.index },
        Object.assign(el('button', { type: 'button', class: 'ed-mini', 'data-part-eye': true, 'aria-pressed': String(p.visible), 'aria-label': `${p.visible ? t('Hide', 'Ẩn') : t('Show', 'Hiện')} ${p.name}`, onclick: () => setVisible((q) => (q.index === p.index ? !p.visible : q.visible)) }), { innerHTML: p.visible ? ICONS.eye : ICONS.eyeOff }),
        el('button', { type: 'button', class: 'ed-studio__name', 'aria-pressed': String(p.index === picked), onclick: () => pick(p.index === picked ? null : p.index) },
          el('span', { text: p.name }), el('small', { text: `${p.materials.join(', ')} · ${p.tris.toLocaleString('en-US')} tris` })),
        el('button', { type: 'button', class: 'ed-mini', 'data-part-solo': true, text: t('Only', 'Chỉ'), title: t('Show only this part', 'Chỉ hiện phần này'), onclick: () => setVisible((q) => q.index === p.index) })));
    }
    partList.replaceChildren(...(rows.length ? rows : [el('p', { class: 'ed-hint', text: t('No parts yet.', 'Chưa có phần nào.') })]));
  }

  /* ── UV ── */
  const uvCanvas = el('canvas', { class: 'ed-studio__uv', width: 512, height: 512, 'data-studio-uv': true, 'aria-label': t('UV layout', 'Bố cục UV') });
  const uvSelect = el('select', { class: 'ed-input', 'aria-label': t('UV of', 'UV của') });
  const uvBgBox = el('input', { type: 'checkbox', checked: true });
  uvSelect.addEventListener('change', () => pick(uvSelect.value === '' ? null : Number(uvSelect.value)));
  uvBgBox.addEventListener('change', () => paintUV());
  const uvOpen = el('button', { type: 'button', class: 'ed-btn', text: t('Full-screen UV ⤢', 'Phóng to UV ⤢'), onclick: () => {
    const meshes = uvShown();
    if (!meshes.length || closeUV || !uvLib) return;
    closeUV = uvLib.openUVViewer({ meshes, texture: uvTexture(), t, onChecker: (k) => viewer?.setCheckerScale(k), onClose: () => { closeUV = null; } });
  } });
  /** Phần đang chọn, hoặc mọi phần đang hiện. */
  const uvShown = () => (picked !== null ? uvAll.filter((m) => m.part === picked) : uvAll.filter((m) => parts[m.part ?? 0]?.visible !== false));
  /** Ảnh nằm dưới đường UV: map đang xem của material, nếu chỉ có một material. */
  function uvTexture(): CanvasImageSource | null {
    if (!stats) return null;
    const names = [...new Set(uvShown().map((m) => m.material))];
    if (names.length !== 1) return null;
    const slot: Channel = channel.hidden ? 'map' : (channel.value as Channel);
    return stats.textures.find((x) => x.materials.includes(names[0]) && x.slots.includes(slot))?.source ?? null;
  }
  function paintUVList() {
    const current = uvSelect.value;
    uvSelect.replaceChildren(el('option', { value: '', text: t('All visible parts', 'Mọi phần đang hiện') }),
      ...uvAll.map((m) => el('option', { value: String(m.part), text: `${parts[m.part ?? 0]?.name ?? m.name} · ${m.material}` })));
    uvSelect.value = [...uvSelect.options].some((o) => o.value === current) ? current : '';
  }
  function paintUV() {
    const meshes = uvShown();
    lib?.drawUV(uvCanvas, meshes, uvBgBox.checked ? uvTexture() : null, null);
    uvCanvas.dataset.meshes = String(meshes.length);
    uvOpen.disabled = !meshes.length;
  }

  const side = el('aside', { class: 'ed-studio__side' },
    el('section', {}, el('header', {}, el('b', { text: t('Parts (mesh)', 'Phần (mesh)') }), showAll), partList),
    el('section', {}, el('header', {}, el('b', { text: 'UV map' })), uvCanvas, uvSelect,
      el('label', { class: 'ed-check' }, uvBgBox, el('span', { text: t('Texture under the UV lines', 'Lót texture dưới đường UV') })), uvOpen));
  // outliner + Weight Mode sit over the 3D view (beside the canvas host, so their clicks never pick a mesh)
  const viewStage = el('div', { class: 'ed-studio__stage' }, host, loading);
  const outliner = createViewerOutliner(viewStage, {
    t,
    viewer: () => viewer,
    onPart: (index) => pick(index === picked ? null : index),
    selectedPart: () => picked,
    onParts: () => { parts = viewer?.parts() ?? []; paintParts(); paintUVList(); paintUV(); },
  });
  const anims = createAnimList(viewStage, { t, viewer: () => viewer });
  const root = el('div', { class: 'ed-studio' },
    el('div', { class: 'ed-studio__view' }, viewStage, bar, note, rtLine, info), side);
  createShadingMenu(modeButtons[0], root.querySelector<HTMLElement>('.ed-studio__view')!, {
    t,
    available: () => (matchMedia('(min-width: 901px)').matches ? ['off', 'pathtrace', 'cycles', 'lumen'] : ['off', 'lumen']),
    current: () => shader,
    resample: () => applyShader(),
    pick: (id) => { shader = id; setMode('shaded'); applyShader(); },
  });

  // bấm (không kéo) lên mô hình = chọn phần đó
  let down: { x: number; y: number } | null = null;
  host.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  host.addEventListener('pointerup', (e) => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4 && !outliner.blocksModelPick(e.clientX, e.clientY, e.pointerType === 'touch')) pick(viewer?.pickPart(e.clientX, e.clientY) ?? null); down = null; });

  function refresh(next: ModelStats) {
    if (!viewer) return;
    stats = next;
    parts = viewer.parts();
    uvAll = viewer.uvMeshes();
    paintParts(); paintUVList(); paintUV();
    info.textContent = `${next.tris.toLocaleString('en-US')} tris · ${next.materials} material · ${next.textures.length} texture${next.bones ? ` · ${next.bones} bone` : ''}`;
    host.dataset.textures = String(next.textures.length);
  }

  async function run() {
    const job = wanted;
    if (!job || gone) return;
    const key = `${job.entry.id}|${partsOf(job.entry).join('|')}`;
    const next = JSON.stringify(job.maps);
    const nextAnims = JSON.stringify(job.entry.anims ?? []);
    if (key === loadedKey && next === mapsKey && nextAnims === animKey) return;
    try {
      let result: ModelStats | null = null;
      const reloaded = key !== loadedKey;
      if (key !== loadedKey) {
        closeUV?.(); outliner.reset(); anims.reset(); picked = null; loadedKey = ''; mapsKey = '{}'; animKey = '';
        parts = []; uvAll = []; stats = null; info.textContent = ''; paintParts(); paintUVList(); paintUV();
        say('');
        busy(t('Loading the model…', 'Đang tải mô hình…'));
        [lib, uvLib] = await Promise.all([import('../scripts/model-viewer'), import('../scripts/uv-viewer')]);
        if (gone) return;
        // lighter than the public page: the editor redraws while pictures are being swapped
        viewer ??= new lib.ModelViewer(host, { dpr: 1.5, lite: false, maxTexture: 2048 });
        result = await viewer.load(partsOf(job.entry), (f) => busy(f >= 1 ? t('Building the 3D view…', 'Đang dựng khung nhìn 3D…') : `${t('Downloading model', 'Đang tải mô hình')} ${Math.round(f * 100)}%`, f));
        if (gone) return;
        loadedKey = key;
        viewer.setChannel(channel.value as Channel);
        setMode((modeButtons.find((b) => b.getAttribute('aria-pressed') === 'true')?.dataset.mode ?? 'shaded') as ViewMode);
        viewer.setWireOverlay(wireBtn.getAttribute('aria-pressed') === 'true');
        viewer.setGrid(gridBtn.getAttribute('aria-pressed') === 'true');
        viewer.setAutoRotate(spinBtn.getAttribute('aria-pressed') === 'true');
        applyShader();
      }
      if (next !== mapsKey && viewer) {
        // dragging a Color Ramp re-applies many times: no message flashing over the model for that
        const plain = JSON.stringify(job.maps, (k, v) => (k === 'ramp' ? undefined : v));
        if (reloaded) busy(t('Applying textures…', 'Đang áp texture…'), 1);
        else if (plain !== plainKey) say(t('Applying textures…', 'Đang áp texture…'));
        plainKey = plain;
        result = await viewer.applyMaps(job.maps);
        if (gone) return;
        mapsKey = next;
        if (picked !== null) viewer.highlightPart(picked);
      }
      if (result) { refresh(result); if (reloaded) outliner.load(); else outliner.render(); }
      busy(null);
      const failed = [...(viewer?.failedMaps ?? [])];
      if (viewer && nextAnims !== animKey) {
        if (job.entry.anims?.length) anims.loading();
        failed.push(...await viewer.syncAnimations(job.entry.anims ?? []));
        if (gone) return;
        animKey = nextAnims;
      }
      anims.render();
      say(failed.length ? `${t('Could not load', 'Không tải được')}: ${failed.slice(0, 3).join(', ')}` : '');
    } catch (e) {
      busy(null);
      say(`${t('Could not open this model', 'Không mở được mô hình')}: ${(e as Error).message}`);
    }
  }

  say('');
  paintParts(); paintUVList(); paintUV();

  return {
    el: root,
    get viewer() { return viewer; },
    show(entry, maps) {
      if (!entry) { wanted = null; say(t('No models yet. Add one in the panel on the right.', 'Chưa có model. Thêm model ở bảng bên phải.')); return queue; }
      wanted = { entry, maps: JSON.parse(JSON.stringify(maps)) };
      // một việc nạp một lúc; lượt đang chờ luôn lấy yêu cầu mới nhất
      queue = queue.then(run);
      return queue;
    },
    alias(url, from) { viewer?.aliasTexture(url, from); },
    async readAnimations(file) {
      await queue;
      if (!viewer || !loadedKey) throw new Error(t('Wait for the model to finish loading.', 'Đợi model tải xong đã.'));
      return viewer.readAnimations(file);
    },
    focusMaterial(name) {
      const hit = parts.find((p) => p.materials.includes(name) && p.visible);
      if (hit && !(picked !== null && parts[picked]?.materials.includes(name))) pick(hit.index);
    },
    destroy() { gone = true; closeUV?.(); outliner.reset(); viewer?.dispose(); viewer = null; root.remove(); },
  };
}
