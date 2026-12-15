/**
 * /models page: gallery of published characters → click opens a large Sketchfab-style viewer.
 * Visitors only view published characters. Models are added, textured and removed in the admin editor:
 * GLB + thumbnail go to the public Supabase bucket `media`, the list lives in `site_settings.models`.
 */
import { fetchModels, partsOf, type ModelEntry as Entry } from '../lib/models-store';
import { GROUPS, type BoneGroup, type RigView } from './rig-view';
import { LOOKS, LOOK_OFF, type Look, type ToneName } from './viewer-post';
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
  const checkerBox = $('[data-vm-checker]'), checkerRange = $<HTMLInputElement>('[data-vm-checker-range]'), uvOpen = $<HTMLButtonElement>('[data-vm-uv-open]');
    const channelBox = $('[data-vm-channel]'), channelSel = $<HTMLSelectElement>('[data-vm-channel-select]');
  const animBtn = document.querySelector<HTMLButtonElement>('[data-tool="anim"]')!;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // the dialog must sit above the site header's stacking context
  document.body.append(modal, toast);

  let entries: Entry[] = [];
  let viewer: ModelViewer | null = null;
  let stats: ModelStats | null = null;
  let uvData: UVMesh[] = [];
  let opener: HTMLElement | null = null;
  let uvClose: (() => void) | null = null;
  let token = 0;
  let rig: RigView | null = null;
  const rigBox = $('[data-vm-rig]'), fxBox = $('[data-vm-fx]');
  const rigBone = $<HTMLSelectElement>('[data-vm-rig-bone]'), rigGroups = $('[data-vm-rig-groups]'), rigKind = $('[data-vm-rig-kind]'), rigNote = $('[data-vm-rig-note]');
  const fx = (k: string) => $<HTMLInputElement>(`[data-vm-fx-${k}]`);
  const fxPreset = $<HTMLSelectElement>('[data-vm-fx-preset]'), fxTone = $<HTMLSelectElement>('[data-vm-fx-tone]');
  const GROUP_NAME: Record<BoneGroup, [string, string]> = { spine: ['Spine', 'Cột sống'], head: ['Head', 'Đầu'], arms: ['Arms', 'Tay'], hands: ['Fingers', 'Ngón tay'], legs: ['Legs', 'Chân'], other: ['Other', 'Khác'] };
  const closePops = (except?: HTMLElement) => { for (const b of [rigBox, fxBox]) if (b !== except) b.hidden = true; setPressed('rig', !rigBox.hidden); setPressed('fx', !fxBox.hidden); };

  // Blender-style bone outliner that slides out from the left: bones in parent → child order, click to select and show the gizmo
  const boneAside = $('[data-vm-bones]'), boneTree = $('[data-vm-tree]'), boneQ = $<HTMLInputElement>('[data-vm-bones-q]');
  const ikSec = $('[data-vm-bones-ik]'), ikList = $('[data-vm-bones-ik-list]'), boneTab = $<HTMLButtonElement>('[data-vm-bones-tab]');
  const folded = new Set<string>();
  const setBones = (open: boolean) => { boneAside.classList.toggle('is-open', open); boneTab.setAttribute('aria-expanded', String(open)); boneTab.classList.toggle('is-open', open); };
  boneTab.addEventListener('click', () => setBones(!boneAside.classList.contains('is-open')));
  function boneRow(name: string, depth: number, kids: number, dim: boolean, flat: boolean) {
    const li = document.createElement('li'); li.setAttribute('role', 'treeitem'); li.dataset.bone = name; li.style.setProperty('--d', String(flat ? 0 : depth));
    li.setAttribute('aria-selected', String(rig?.selectedName() === name)); if (dim) li.classList.add('is-dim');
    const caret = document.createElement('button'); caret.type = 'button'; caret.className = 'vm-caret'; caret.tabIndex = -1;
    if (kids && !flat) { caret.textContent = folded.has(name) ? '▸' : '▾'; caret.setAttribute('aria-label', folded.has(name) ? t('Expand', 'Mở') : t('Collapse', 'Đóng')); caret.addEventListener('click', (e) => { e.stopPropagation(); folded.has(name) ? folded.delete(name) : folded.add(name); renderTree(); }); } else caret.disabled = true;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'vm-bname'; b.textContent = name; b.title = name;
    b.addEventListener('click', () => rig?.select(name));
    li.append(caret, b); return li;
  }
  function renderTree() {
    if (!rig) return; const r = rig; const q = boneQ.value.trim().toLowerCase(); const rows: HTMLElement[] = []; let skip = -1;
    for (const n of r.tree()) {
      if (q) { if (n.bone.name.toLowerCase().includes(q)) rows.push(boneRow(n.bone.name, 0, 0, !r.isVisibleCollection(r.collectionOf(n.bone)), true)); continue; }
      if (skip >= 0) { if (n.depth > skip) continue; skip = -1; }
      rows.push(boneRow(n.bone.name, n.depth, n.kids, !r.isVisibleCollection(r.collectionOf(n.bone)), false));
      if (n.kids && folded.has(n.bone.name)) skip = n.depth;
    }
    boneTree.replaceChildren(...rows);
    const iks = r.ikBones();
    ikSec.hidden = !iks.length;                    // only when the rig really has IK bones for arms / legs
    ikList.replaceChildren(...iks.map((b) => boneRow(b.name, 0, 0, false, true)));
    boneTree.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }
  function revealBone(name: string | null) {
    if (!rig) return;
    if (name) { let o = rig.boneByName(name)?.parent; while (o) { folded.delete(o.name); o = o.parent; } }
    renderTree();
  }
  boneQ.addEventListener('input', renderTree);

  const collName = (id: string) => {
    if (id.startsWith('custom:')) return id.slice(7);
    const [g, side] = id.split(':'); const n = GROUP_NAME[g as BoneGroup];
    return `${n ? t(...n) : g}${side ? ' ' + side.toUpperCase() : ''}`;
  };
  function renderCollections() {
    if (!rig) return;
    const r = rig; const cols = r.collections();
    $('[data-vm-colls-n]').textContent = String(cols.length);
    rigGroups.replaceChildren(...cols.map(({ id, bones }) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'vm-chip'; b.setAttribute('aria-pressed', String(r.isVisibleCollection(id))); b.dataset.collection = id;
      b.textContent = `${collName(id)} ${bones.length}`;
      let timer = 0;
      b.addEventListener('click', () => {
        if (timer) { clearTimeout(timer); timer = 0; r.solo(id); renderCollections(); return; } // double tap = isolate
        timer = window.setTimeout(() => { timer = 0; r.setCollectionVisible(id, !r.isVisibleCollection(id)); b.setAttribute('aria-pressed', String(r.isVisibleCollection(id))); renderTree(); }, 230);
      });
      return b;
    }));
    const sel = r.selectedName();
    const groups = cols.map(({ id, bones }) => {
      const og = document.createElement('optgroup'); og.label = collName(id);
      for (const bn of bones) og.append(new Option(bn.name, bn.name));
      return og;
    });
    const hn = r.handleNames();
    if (hn.length) { const og = document.createElement('optgroup'); og.label = 'IK handles'; for (const n of hn) og.append(new Option(n, n)); groups.push(og); }
    rigBone.replaceChildren(new Option('—', ''), ...groups);
    conTarget.replaceChildren(...groups.map((g) => g.cloneNode(true)));
    renderCons();
    rigBone.value = sel ?? '';
    renderTree();
  }
  const conKind = $<HTMLSelectElement>('[data-vm-con-kind]'), conTarget = $<HTMLSelectElement>('[data-vm-con-target]'), conChain = $<HTMLInputElement>('[data-vm-con-chain]');
  const conInfl = $<HTMLInputElement>('[data-vm-con-infl]'), conList = $('[data-vm-con-list]');
  const CON_NAME: Record<string, string> = { ik: 'IK', copyLocation: 'Copy Location', copyRotation: 'Copy Rotation', stretchTo: 'Stretch To' };
  function renderCons() {
    if (!rig) return; const r = rig;
    conList.replaceChildren(...r.constraintList().map((k) => {
      const li = document.createElement('li'); const on = document.createElement('input'); on.type = 'checkbox'; on.checked = k.enabled; on.setAttribute('aria-label', 'on');
      on.addEventListener('change', () => r.toggleConstraint(k.id, on.checked));
      const tx = document.createElement('span'); tx.textContent = `${CON_NAME[k.kind]} · ${k.bone.name} → ${k.target.name}${k.kind === 'ik' ? ` (×${k.chain})` : ''}`;
      const x = document.createElement('button'); x.type = 'button'; x.className = 'vm-btn-sm'; x.textContent = '×'; x.setAttribute('aria-label', 'remove');
      x.addEventListener('click', () => { r.removeConstraint(k.id); renderCons(); });
      li.append(on, tx, x); return li;
    }));
  }
  conKind.addEventListener('change', () => { ($('[data-vm-con-chainbox]') as HTMLElement).hidden = conKind.value !== 'ik'; });
  $('[data-vm-con-add]').addEventListener('click', () => {
    const bone = rig?.selectedName(); if (!rig || !bone || !conTarget.value) { rigReport.textContent = t('Select a bone and a target first.', 'Chọn bone và đích trước.'); return; }
    rig.addConstraint(conKind.value as 'ik', bone, conTarget.value, Number(conChain.value) || 2, Number(conInfl.value)); renderCons();
  });
  $('[data-vm-rig-autoik]').addEventListener('click', () => {
    if (!rig) return; const n = rig.autoIK();
    renderCollections();
    rigReport.textContent = n ? t(`Created IK for ${n} limbs. Drag the orange IK handles.`, `Đã tạo IK cho ${n} chi. Kéo các điểm IK màu cam.`) : t('No arms/legs recognised in these bone names.', 'Không nhận ra tay/chân từ tên bone.');
  });
  $('[data-vm-rig-clearcons]').addEventListener('click', () => { rig?.clearConstraints(); renderCons(); });
  const rigModes = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-vm-rig-mode]'));
  rigModes.forEach((b) => b.addEventListener('click', () => {
    rig?.setMode(b.dataset.vmRigMode === 'translate' ? 'translate' : 'rotate');
    rigModes.forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
  }));
  const rigSpace = $<HTMLButtonElement>('[data-vm-rig-space]');
  rigSpace.addEventListener('click', () => { const on = rigSpace.getAttribute('aria-pressed') !== 'true'; rigSpace.setAttribute('aria-pressed', String(on)); rig?.setSpace(on ? 'world' : 'local'); });
  $('[data-vm-rig-collect]').addEventListener('click', () => { if (rig?.collectFromSelected()) renderCollections(); });
  const rigReport = $('[data-vm-rig-report]');
  $('[data-vm-rig-check]').addEventListener('click', () => {
    if (!rig) return; const r = rig.check();
    const parts = [
      r.skinnedMeshes ? t(`${r.skeletons} skeleton · ${r.bones} bones · ${r.skinnedMeshes} skinned mesh`, `${r.skeletons} skeleton · ${r.bones} bone · ${r.skinnedMeshes} mesh skin`) : t('No skinned mesh (reference rig).', 'Không có mesh skin (rig mẫu).'),
      r.skinnedMeshes ? (r.bindMismatch ? t(`⚠ ${r.bindMismatch} bones differ from the bind pose (max error ${r.maxBindError.toFixed(3)}) — re-export with "Apply pose as rest" / bind pose.`, `⚠ ${r.bindMismatch} bone lệch bind pose (sai số tối đa ${r.maxBindError.toFixed(3)}) — export lại ở bind/rest pose.`) : t('✓ Rest pose matches the bind pose.', '✓ Rest pose khớp bind pose.')) : '',
      r.posed ? t(`${r.posed} bones are posed now (Reset pose returns them to the exported rest).`, `${r.posed} bone đang bị chỉnh (Về tư thế gốc để trả về rig lúc export).`) : t('✓ Pose = exported rest.', '✓ Tư thế = rig lúc export.'),
      r.nonUniformScale ? t(`⚠ ${r.nonUniformScale} bones have non-uniform scale (rotation will shear the mesh; apply scale in Blender).`, `⚠ ${r.nonUniformScale} bone có scale không đều (xoay sẽ làm méo mesh; hãy Apply Scale trong Blender).`) : '',
    ].filter(Boolean);
    rigReport.textContent = parts.join(' ');
  });
  // every pop-up and side section gets a minimise button so it doesn't cover the model
  document.querySelectorAll<HTMLElement>('.vm-pop > h4, .vm-side > section > h3').forEach((h) => {
    const box = h.parentElement as HTMLElement; const b = document.createElement('button');
    b.type = 'button'; b.className = 'vm-min'; b.setAttribute('aria-expanded', 'true'); b.textContent = '–'; b.title = t('Minimise / expand', 'Thu nhỏ / mở rộng');
    b.addEventListener('click', () => { const min = !box.classList.contains('is-min'); box.classList.toggle('is-min', min); b.setAttribute('aria-expanded', String(!min)); b.textContent = min ? '+' : '–'; });
    h.append(b);
  });
  async function toggleRig(on: boolean) {
    if (!viewer) return;
    if (!on) { rig?.disable(); rigBox.hidden = true; setPressed('rig', false); setBones(false); boneTab.hidden = true; return; }
    closePops(rigBox);
    const { RigView } = await import('./rig-view');
    rig ??= new RigView(viewer); rig.enable();
    rigKind.textContent = rig.kind === 'metahuman' ? 'MetaHuman' : rig.kind === 'mixamo' ? 'Mixamo' : rig.kind === 'rigify' ? 'Rigify' : rig.kind === 'autorig' ? 'Auto-Rig Pro' : rig.kind === 'reference' ? t('MetaHuman reference', 'MetaHuman mẫu') : t('Custom rig', 'Rig riêng');
    rigNote.textContent = rig.kind === 'reference'
      ? t('This model has no skeleton, so a MetaHuman reference skeleton is shown at its height. It is not bound to the mesh.', 'Mô hình này chưa có xương, nên hiện bộ xương MetaHuman mẫu theo chiều cao. Nó không gắn vào mesh.')
      : t(`${rig.names().length} bones from this model.`, `${rig.names().length} bone của mô hình này.`);
    renderCollections();
    rig.onSelect = (name) => { rigBone.value = name ?? ''; revealBone(name); };
    // outliner: start with the deep branches (fingers, twists) folded, like a tidy Blender outliner
    folded.clear(); for (const n of rig.tree()) if (n.kids && n.depth >= 3) folded.add(n.bone.name);
    boneQ.value = ''; renderTree(); boneTab.hidden = false; setBones(innerWidth >= 900);
    rigBox.hidden = false; setPressed('rig', true);
  }
  rigBone.addEventListener('change', () => rig?.select(rigBone.value || null));
  $('[data-vm-rig-reset]').addEventListener('click', () => rig?.resetPose());

  function readLook(): Look {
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
    rig = null; viewer?.dispose(); viewer = null; host.replaceChildren(); stats = null; rigBox.hidden = true; fxBox.hidden = true; uvClose?.(); uvClose = null;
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
    checkerBox.hidden = true;
  }

  async function show(source: (string | File)[], label: { title: string; note: string }, fromEl: HTMLElement | null, entry?: Entry) {
    rig?.disable(); rig = null; rigBox.hidden = true; fxBox.hidden = true; fxPreset.value = 'off'; pushLook(LOOK_OFF);
    resetUI(); titleEl.textContent = label.title; descEl.textContent = label.note;
    openModal(fromEl);
    const my = ++token;
    try {
      const mod = await import('./model-viewer');
      if (my !== token) return;
      viewer?.dispose(); host.replaceChildren();
      viewer = new mod.ModelViewer(host);
      { const bg = savedBg(); if (bg) { viewer.setBackground(bg); bgInput.value = bg; } }
      stats = await viewer.load(source, (f) => { bar.style.width = `${Math.round(f * 100)}%`; if (f >= 1) loadingText.textContent = t('Preparing…', 'Đang xử lý…'); });
      if (my !== token) return;
      if (entry?.maps && Object.keys(entry.maps).length) {
        loadingText.textContent = t('Applying textures…', 'Đang áp texture…');
        try {
          stats = await viewer.applyMaps(entry.maps);
          if (viewer.failedMaps.length) say(`${t('Could not load', 'Không tải được')}: ${viewer.failedMaps.slice(0, 3).join(', ')}${viewer.failedMaps.length > 3 ? '…' : ''}`, true);
        } catch { say(t('Some textures could not be loaded.', 'Một số texture không tải được.'), true); }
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
    const u = new URL(location.href); u.searchParams.set('m', e.id); history.replaceState(null, '', u);
    void show(partsOf(e), { title: e.title, note: e.note }, card, e);
  }

  /* ───── stats & textures ───── */
  const CH_NAME: Record<Channel, string> = { map: 'Base color', normalMap: 'Normal', roughnessMap: 'Roughness', metalnessMap: 'Metalness', aoMap: 'AO', clearcoatMap: 'Clearcoat', transmissionMap: 'Transmission', specularIntensityMap: 'Specular', emissiveMap: 'Emissive', alphaMap: 'Alpha' };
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
  async function setUvBg(src: CanvasImageSource | null) { uvBg = src ? await shrink(src, 1024) : null; void drawUVNow(); }
  function renderTextures(s: ModelStats) {
    texEmpty.hidden = s.textures.length > 0;
    texEl.replaceChildren(...s.textures.map((tx) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'vm-tex';
      const meta = document.createElement('span'); const n = document.createElement('b'); n.textContent = tx.slots.map((x) => CH_NAME[x]).join(' + ');
      const d = document.createElement('small'); d.textContent = `${tx.width}×${tx.height} · ${mb(tx.vramBytes)}`;
      meta.append(n, d); b.append(thumbOf(tx.source), meta);
      b.addEventListener('click', () => {
        requestAnimationFrame(() => { setMode('texture'); channelSel.value = tx.slots[0]; viewer?.setChannel(tx.slots[0]); });
        void setUvBg(tx.source);
      });
      return b;
    }));
    void setUvBg(s.textures.find((x) => x.slots.includes('map'))?.source ?? s.textures[0]?.source ?? null);
  }

  let uvTimer = 0;
  function drawUVNow() {
    clearTimeout(uvTimer);
    uvTimer = window.setTimeout(async () => {
      const { drawUV } = await import('./model-viewer');
      const pick = uvSelect.value === '' ? null : Number(uvSelect.value);
      drawUV(uvCanvas, uvData, uvBg, pick);
    }, 40);
  }
  function renderUV() {
    uvBox.hidden = uvData.length === 0; if (!uvData.length) return;
    uvSelect.replaceChildren(new Option(t('All meshes', 'Tất cả mesh'), ''), ...uvData.map((m, i) => new Option(`${m.name} · ${m.material}`, String(i))));
    uvNote.textContent = t(`${uvData.length} UV set(s). Tap the picture to open it full screen: zoom, numbered islands, checker and colours.`, `${uvData.length} bộ UV. Bấm vào hình để mở toàn màn hình: zoom, số thứ tự đảo, checker và đổi màu.`);
    void drawUVNow();
  }
  uvOpen.addEventListener('click', async () => {
    if (!uvData.length || uvClose) return;
    const { openUVViewer } = await import('./uv-viewer');
    const pick = uvSelect.value === '' ? null : Number(uvSelect.value);
    uvClose = openUVViewer({ meshes: pick === null ? uvData : [uvData[pick]].filter(Boolean), texture: uvBg, t, onChecker: (k) => viewer?.setCheckerScale(k), onClose: () => { uvClose = null; } });
  });
  checkerRange.addEventListener('input', () => viewer?.setCheckerScale(Number(checkerRange.value) / 16));
  uvSelect.addEventListener('change', () => drawUVNow());

  /* ───── controls ───── */
  function setPressed(tool: string, on: boolean) { document.querySelector<HTMLElement>(`[data-tool="${tool}"]`)?.setAttribute('aria-pressed', String(on)); }
  function setMode(m: ViewMode, silent = false) {
    modal.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
    channelBox.hidden = m !== 'texture'; checkerBox.hidden = m !== 'uv';
    if (!silent) viewer?.setMode(m);
  }
  modal.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode as ViewMode)));
  channelSel.addEventListener('change', () => viewer?.setChannel(channelSel.value as Channel));
  modal.querySelectorAll<HTMLElement>('[data-tool]').forEach((b) => b.addEventListener('click', () => {
    if (!viewer) return; const tool = b.dataset.tool, on = b.getAttribute('aria-pressed') !== 'true';
    if (tool === 'rig') { void toggleRig(on); return; }
    if (tool === 'fx') { closePops(fxBox); fxBox.hidden = !on; setPressed('fx', on); return; }
    if (tool === 'zoom-in') viewer.zoom(0.8); else if (tool === 'zoom-out') viewer.zoom(1.25); else if (tool === 'reset') viewer.resetView();
    else if (tool === 'wire-overlay') { viewer.setWireOverlay(on); b.setAttribute('aria-pressed', String(on)); }
    else if (tool === 'grid') { viewer.setGrid(on); b.setAttribute('aria-pressed', String(on)); }
    else if (tool === 'rotate') { viewer.setAutoRotate(on); b.setAttribute('aria-pressed', String(on)); }
    else if (tool === 'anim') { const playing = viewer.toggleAnimation(); b.setAttribute('aria-pressed', String(playing)); b.textContent = playing ? '❚❚' : '▶'; }
  }));

  void loadEntries();
}
