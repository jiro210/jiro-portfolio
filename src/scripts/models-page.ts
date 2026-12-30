/**
 * /models page: gallery of published characters → click opens a large Sketchfab-style viewer.
 * Visitors only view published characters. Models are added, textured and removed in the admin editor:
 * GLB + thumbnail go to the public Supabase bucket `media`, the list lives in `site_settings.models`.
 */
import { isCosmicMotionReduced } from './cosmic-motion';
import { fetchModels, partsOf, type ModelEntry as Entry } from '../lib/models-store';
import type { RigView } from './rig-view';
import { LOOKS, LOOK_OFF, type Look, type ToneName } from './viewer-post';
import type { Bone } from 'three';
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
  const animBtn = document.querySelector<HTMLButtonElement>('[data-tool="anim"]')!;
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
  let rig: RigView | null = null;
  const rigBox = $('[data-vm-rig]'), fxBox = $('[data-vm-fx]');
  const rigKind = $('[data-vm-rig-kind]'), rigNote = $('[data-vm-rig-note]');
  const fx = (k: string) => $<HTMLInputElement>(`[data-vm-fx-${k}]`);
  const fxPreset = $<HTMLSelectElement>('[data-vm-fx-preset]'), fxTone = $<HTMLSelectElement>('[data-vm-fx-tone]');
  const closePops = (except?: HTMLElement) => { for (const b of [rigBox, fxBox]) if (b !== except) b.hidden = true; setPressed('rig', !rigBox.hidden); setPressed('fx', !fxBox.hidden); };

  // Blender-style outliner: Armature → meshes, then the bones as a parent / child tree. It drops open while the pointer is on it
  // and rolls back up when the pointer leaves (tap the button on touch screens). Clicking a bone shows its weights on the skin.
  const boneAside = $('[data-vm-bones]'), boneTree = $('[data-vm-tree]'), boneQ = $<HTMLInputElement>('[data-vm-bones-q]'), boneTab = $<HTMLButtonElement>('[data-vm-bones-tab]'), nonDef = $<HTMLButtonElement>('[data-vm-nondef]');
  const weightBox = $('[data-vm-weight]'), weightName = $('[data-vm-weight-name]'), weightCount = $('[data-vm-weight-count]');
  let parts: PartInfo[] = [];
  let curPart: number | null = null;
  const rigOn = () => !!rig?.enabled;
  function syncNonDef() { const n = rigOn() ? rig!.nonDeformCount() : 0; nonDef.hidden = !n; nonDef.setAttribute('aria-pressed', String(rigOn() && rig!.nonDeformShown())); nonDef.dataset.n = String(n); }
  nonDef.addEventListener('click', () => { if (!rigOn()) return; rig!.setNonDeformVisible(!rig!.nonDeformShown()); syncNonDef(); renderTree(); });
  const folded = new Set<string>();
  const setBones = (open: boolean) => { boneAside.classList.toggle('is-open', open); boneTab.setAttribute('aria-expanded', String(open)); boneTab.classList.toggle('is-open', open); };

  /** Opens while the mouse is over any of `zones`, closes shortly after it leaves them all. Touch and keyboard use the button. */
  function hoverMenu(button: HTMLElement, zones: HTMLElement[], isOpen: () => boolean, set: (open: boolean) => void, keep: () => boolean = () => false) {
    let timer = 0, mouse = false;
    for (const zone of zones) {
      zone.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'mouse') return; clearTimeout(timer); set(true); });
      zone.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'mouse') return; clearTimeout(timer); timer = window.setTimeout(() => { if (!keep()) set(false); }, 280); });
    }
    button.addEventListener('pointerdown', (e) => { mouse = e.pointerType === 'mouse'; });
    button.addEventListener('click', (e) => { clearTimeout(timer); set(mouse && e.detail ? true : !isOpen()); });
  }
  hoverMenu(boneTab, [boneTab, boneAside], () => boneAside.classList.contains('is-open'), setBones, () => document.activeElement === boneQ && !!boneQ.value);

  const svg = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const I = {
    bone: svg('<path d="M8 16 16 8"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="6.5" r="2.5"/>'),
    mesh: svg('<path d="M12 4 21 19H3z"/><circle cx="12" cy="4" r="1.6"/><circle cx="21" cy="19" r="1.6"/><circle cx="3" cy="19" r="1.6"/>'),
    arm: svg('<circle cx="12" cy="5" r="2"/><path d="M12 7v6M7 10l5-1 5 1M9 21l3-8 3 8"/>'),
    eye: svg('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    eyeOff: svg('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/>'),
  };
  type Row = { kind: 'arm' | 'mesh' | 'bone'; depth: number; label: string; badge?: number; open?: boolean | null; onOpen?: (all: boolean) => void; onClick: () => void; selected?: boolean; dim?: boolean; related?: boolean; eye?: { on: boolean; toggle: () => void }; tag?: string; bone?: string; part?: number };
  function makeRow(o: Row) {
    const li = document.createElement('li'); li.className = `vm-row vm-row--${o.kind}`; li.setAttribute('role', 'treeitem'); li.style.setProperty('--d', String(o.depth));
    if (o.bone) li.dataset.bone = o.bone; if (o.part !== undefined) li.dataset.part = String(o.part);
    li.setAttribute('aria-selected', String(!!o.selected)); if (o.dim) li.classList.add('is-dim'); if (o.related) li.classList.add('is-set');
    const caret = document.createElement('button'); caret.type = 'button'; caret.className = 'vm-caret'; caret.tabIndex = -1;
    if (o.open !== null && o.open !== undefined) { caret.textContent = o.open ? '▾' : '▸'; caret.setAttribute('aria-expanded', String(o.open)); caret.setAttribute('aria-label', o.open ? t('Collapse', 'Đóng') : t('Expand', 'Mở')); caret.title = t('Shift + click: the whole branch', 'Shift + bấm: cả nhánh'); caret.addEventListener('click', (e) => { e.stopPropagation(); o.onOpen?.(e.shiftKey); }); } else caret.disabled = true;
    const ico = document.createElement('span'); ico.className = 'vm-rico'; ico.innerHTML = I[o.kind];
    const name = document.createElement('button'); name.type = 'button'; name.className = 'vm-bname'; name.textContent = o.label; name.title = o.label;
    name.addEventListener('click', o.onClick);
    li.append(caret, ico, name);
    if (o.tag) { const tg = document.createElement('span'); tg.className = 'vm-tag'; tg.textContent = o.tag; li.append(tg); }
    if (o.badge) { const bd = document.createElement('span'); bd.className = 'vm-badge'; bd.innerHTML = `${I.bone}<b>${o.badge}</b>`; li.append(bd); }
    if (o.eye) { const e = document.createElement('button'); e.type = 'button'; e.className = 'vm-eye'; e.innerHTML = o.eye.on ? I.eye : I.eyeOff; e.setAttribute('aria-pressed', String(o.eye.on)); e.setAttribute('aria-label', `${t('Show / hide', 'Ẩn / hiện')} ${o.label}`); e.addEventListener('click', (ev) => { ev.stopPropagation(); o.eye!.toggle(); }); li.append(e); }
    return li;
  }
  const IK_NAME = /(^|[_.\s-])ik([_.\s-]|$)/i;
  /** Bones of the model, or of the reference skeleton while it is shown. */
  const allBones = (): Bone[] => (rigOn() ? rig!.tree().map((x) => x.bone) : viewer?.bones() ?? []);
  const childBones = (b: Bone, set: Set<object>) => b.children.filter((c) => set.has(c)) as Bone[];
  const boneRoots = (bones: Bone[], set: Set<object>) => bones.filter((b) => !b.parent || !set.has(b.parent));
  async function ensureRig() { if (!rigOn()) { await toggleRig(true); } return rigOn(); }
  async function pick(b: Bone) {
    if (!(await ensureRig())) return;
    if (!rig!.isBoneVisible(b)) rig!.setBoneVisible(b, true);
    rig!.select(b.name);
  }
  async function boneEye(b: Bone) { if (!(await ensureRig())) return; rig!.setBoneVisible(b, !rig!.isBoneVisible(b)); syncNonDef(); renderTree(); }
  function showMeshes(rule: (p: PartInfo) => boolean) {
    if (!viewer) return;
    for (const p of parts) if (p.visible !== rule(p)) viewer.setPartVisible(p.index, rule(p));
    parts = viewer.parts(); renderTree();
  }
  function renderTree() {
    if (!viewer) return;
    const q = boneQ.value.trim().toLowerCase(), rows: HTMLElement[] = [], sel = rigOn() ? rig!.selectedName() : null;
    const bones = allBones(), set = new Set<object>(bones);
    const meshRow = (p: PartInfo, depth: number) => makeRow({ kind: 'mesh', depth, label: p.name, part: p.index, selected: curPart === p.index, related: p.materials.includes(curSet), dim: !p.visible, onClick: () => selectPart(p.index), eye: { on: p.visible, toggle: () => showMeshes((x) => (x.index === p.index ? !p.visible : x.visible)) } });
    const boneRow = (b: Bone, depth: number, kids: number, open: boolean | null, badge?: number) => makeRow({ kind: 'bone', depth, label: b.name, bone: b.name, selected: sel === b.name, dim: rigOn() && !rig!.isBoneVisible(b), tag: IK_NAME.test(b.name) ? 'IK' : undefined, badge, open: kids ? open : null,
      onOpen: (all) => { const next = !folded.has(b.uuid); const apply = (x: Bone) => { if (childBones(x, set).length) next ? folded.add(x.uuid) : folded.delete(x.uuid); if (all) childBones(x, set).forEach(apply); }; apply(b); renderTree(); },
      onClick: () => void pick(b), eye: { on: !rigOn() || rig!.isBoneVisible(b), toggle: () => void boneEye(b) } });
    if (q) {
      for (const p of parts) if (p.name.toLowerCase().includes(q)) rows.push(meshRow(p, 0));
      for (const b of bones) if (b.name.toLowerCase().includes(q)) rows.push(boneRow(b, 0, 0, null));
    } else if (bones.length) {
      const toggle = () => { folded.has('arm') ? folded.delete('arm') : folded.add('arm'); renderTree(); };
      rows.push(makeRow({ kind: 'arm', depth: 0, label: rigOn() && rig!.kind === 'reference' ? t('MetaHuman reference', 'MetaHuman mẫu') : 'Armature', badge: bones.length, open: !folded.has('arm'), onOpen: toggle, onClick: toggle }));
      if (!folded.has('arm')) {
        for (const p of parts) rows.push(meshRow(p, 1));
        const count = (b: Bone): number => childBones(b, set).reduce((n, c) => n + 1 + count(c), 0);
        const walk = (b: Bone, depth: number) => {
          const kids = childBones(b, set), open = !folded.has(b.uuid);
          rows.push(boneRow(b, depth, kids.length, open, kids.length && !open ? count(b) : undefined));
          if (open) kids.forEach((k) => walk(k, depth + 1));
        };
        boneRoots(bones, set).forEach((b) => walk(b, 1));
      }
    } else for (const p of parts) rows.push(meshRow(p, 0));
    const top = boneTree.scrollTop;
    boneTree.replaceChildren(...rows);
    boneTree.scrollTop = top;
  }
  /** Keeps the chosen row in sight (scrolls only the list: scrollIntoView would also scroll the dialog). */
  function scrollToRow() {
    const cur = boneTree.querySelector<HTMLElement>('[aria-selected="true"]'); if (!cur) return;
    const top = cur.offsetTop, bottom = top + cur.offsetHeight;
    if (top < boneTree.scrollTop) boneTree.scrollTop = Math.max(0, top - 6); else if (bottom > boneTree.scrollTop + boneTree.clientHeight) boneTree.scrollTop = bottom - boneTree.clientHeight + 6;
  }
  function revealBone(name: string | null) {
    const b = name && rig ? rig.boneByName(name) : null;
    if (b) { folded.delete('arm'); let o = b.parent; while (o) { folded.delete(o.uuid); o = o.parent; } }
    renderTree(); if (b) scrollToRow();
  }
  function setWeights(bone: Bone | null) {
    if (!viewer) return;
    if (bone && rig?.kind === 'reference') bone = null;   // the reference skeleton moves nothing
    const n = viewer.showWeights(bone);
    weightBox.hidden = !bone;
    if (bone) { weightName.textContent = bone.name; weightCount.textContent = n ? t(`${n.toLocaleString('en-US')} vertices`, `${n.toLocaleString('en-US')} đỉnh`) : t('moves no vertex', 'không kéo đỉnh nào'); }
  }
  $('[data-vm-weight-off]').addEventListener('click', () => setWeights(null));
  /** Start like Blender: only the top level of the skeleton is open. */
  function initOutliner() {
    parts = viewer?.parts() ?? []; curPart = null; folded.clear(); boneQ.value = '';
    const bones = allBones(), set = new Set<object>(bones);
    for (const b of bones) if (b.parent && set.has(b.parent) && childBones(b, set).length) folded.add(b.uuid);
    syncNonDef(); renderTree(); boneTree.scrollTop = 0; boneTab.hidden = false; setBones(false);
  }
  boneQ.addEventListener('input', renderTree);

  const rigModes = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-vm-rig-mode]'));
  rigModes.forEach((b) => b.addEventListener('click', () => {
    rig?.setMode(b.dataset.vmRigMode === 'translate' ? 'translate' : 'rotate');
    rigModes.forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
  }));
  const rigSpace = $<HTMLButtonElement>('[data-vm-rig-space]');
  rigSpace.addEventListener('click', () => { const on = rigSpace.getAttribute('aria-pressed') !== 'true'; rigSpace.setAttribute('aria-pressed', String(on)); rig?.setSpace(on ? 'world' : 'local'); });
  // every pop-up and side section gets a minimise button so it doesn't cover the model
  document.querySelectorAll<HTMLElement>('.vm-pop > h4, .vm-side > section > h3').forEach((h) => {
    const box = h.parentElement as HTMLElement; const b = document.createElement('button');
    b.type = 'button'; b.className = 'vm-min'; b.setAttribute('aria-expanded', 'true'); b.textContent = '–'; b.title = t('Minimise / expand', 'Thu nhỏ / mở rộng');
    b.addEventListener('click', () => { const min = !box.classList.contains('is-min'); box.classList.toggle('is-min', min); b.setAttribute('aria-expanded', String(!min)); b.textContent = min ? '+' : '–'; });
    h.append(b);
  });
  async function toggleRig(on: boolean) {
    if (!viewer) return;
    if (!on) { viewer.rtPaused = false; rig?.disable(); setWeights(null); rigBox.hidden = true; setPressed('rig', false); syncNonDef(); initOutliner(); return; }
    closePops(rigBox);
    viewer.rtPaused = true;
    const { RigView } = await import('./rig-view');
    rig ??= new RigView(viewer); rig.enable();
    rigKind.textContent = rig.kind === 'metahuman' ? 'MetaHuman' : rig.kind === 'mixamo' ? 'Mixamo' : rig.kind === 'rigify' ? 'Rigify' : rig.kind === 'autorig' ? 'Auto-Rig Pro' : rig.kind === 'reference' ? t('MetaHuman reference', 'MetaHuman mẫu') : t('Custom rig', 'Rig riêng');
    rigNote.textContent = rig.kind === 'reference'
      ? t('This model has no skeleton, so a MetaHuman reference skeleton is shown at its height. It is not bound to the mesh.', 'Mô hình này chưa có xương, nên hiện bộ xương MetaHuman mẫu theo chiều cao. Nó không gắn vào mesh.')
      : t(`${rig.names().length} bones from this model.`, `${rig.names().length} bone của mô hình này.`);
    modal.dataset.ik = String(rig.applyPresetIK());   // keep the rig's own IK (MetaHuman / Auto-Rig Pro) when the file has it
    rig.onSelect = (name) => { setWeights(name ? rig!.boneByName(name) : null); revealBone(name); };
    if (rig.kind === 'reference') initOutliner(); else { syncNonDef(); renderTree(); }
    rigBox.hidden = false; setPressed('rig', true);
  }
  $('[data-vm-rig-reset]').addEventListener('click', () => rig?.resetPose());

  function readLook(): Look {
    if (fxPreset.value === 'pathtrace') return { ...LOOKS.pathtrace, exposure: +fx('exposure').value, tone: fxTone.value as ToneName };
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
    // Blender keys in the 3D view: G = move tool, R = rotate tool (switches the skeleton gizmo on first if it is off)
    if ((ev.key === 'g' || ev.key === 'G' || ev.key === 'r' || ev.key === 'R') && !ev.ctrlKey && !ev.metaKey && !ev.altKey && loading.hidden) {
      const tgt = ev.target as HTMLElement; if (tgt.closest('input, textarea, select, [contenteditable]')) return;
      ev.preventDefault();
      const want = ev.key.toLowerCase() === 'g' ? 'translate' : 'rotate';
      const go = () => rigModes.find((b) => b.dataset.vmRigMode === want)?.click();
      if (!rigOn()) { void toggleRig(true).then(go); setPressed('rig', true); } else go();
    }
    if (ev.key === 'Tab') { // keep focus inside the dialog
      const f = [...modal.querySelectorAll<HTMLElement>('button:not([hidden]),select,input:not([hidden])')].filter((x) => !x.closest('[hidden]') && !(x as HTMLButtonElement).disabled);
      if (!f.length) return; const first = f[0], last = f[f.length - 1];
      if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); } else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    }
  });

  function resetUI() {
    errorEl.hidden = true; loading.hidden = false; bar.style.width = '0%'; loadingText.textContent = t('Loading model…', 'Đang tải mô hình…');
    statsEl.replaceChildren(); texEl.replaceChildren(); uvBox.hidden = true; texEmpty.hidden = true; channelBox.hidden = true; animBtn.hidden = true;
    boneTab.hidden = true; setBones(false); boneTree.replaceChildren(); weightBox.hidden = true; setBox.hidden = true; openSets(false); curSet = ''; curPart = null; parts = [];
    setMode('shaded', true); setPressed('wire-overlay', false); setPressed('grid', true); setPressed('rotate', false); setPressed('anim', false);
    checkerBox.hidden = true; $('[data-vm-rt]').hidden = true;
  }

  const paint = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  async function show(source: (string | File)[], label: { title: string; note: string }, fromEl: HTMLElement | null, entry?: Entry) {
    rig?.disable(); rig = null; rigBox.hidden = true; fxBox.hidden = true; fxPreset.value = 'off'; pushLook(LOOK_OFF);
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
      renderStats(stats); initOutliner(); renderSets(stats);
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
  hoverMenu(setBtn, [setBox], () => setBox.classList.contains('is-open'), openSets);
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
  function selectSet(name: string) { curSet = name; curPart = null; paintSet(); renderTree(); }
  let flash = 0;
  /** Choosing a mesh (in the outliner, on the model or in the UV list) opens its texture set and UV. */
  function selectPart(index: number) {
    const p = parts[index]; if (!p) return;
    curPart = index; curSet = p.materials[0]; paintSet(); renderTree(); scrollToRow();
    viewer?.highlightPart(index); clearTimeout(flash); flash = window.setTimeout(() => viewer?.highlightPart(null), 1200);
  }
  function renderSets(s: ModelStats) {
    const names = setNames(s);
    curSet = names.find((n) => texturesOf(s, n).some((x) => x.slots.includes('map'))) ?? names[0] ?? '';
    curPart = null; paintSet(); renderTree();
  }
  // click (not drag) on the model picks that mesh; while the skeleton is on, a click on a joint picks the joint instead
  let down: { x: number; y: number } | null = null;
  host.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  host.addEventListener('pointerup', (e) => {
    const was = down; down = null;
    if (!was || !viewer || !stats || Math.hypot(e.clientX - was.x, e.clientY - was.y) > 5) return;
    if (rigOn() && rig!.jointAt(e.clientX, e.clientY, e.pointerType === 'touch')) return;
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
    if (!silent) { setWeights(null); viewer?.setMode(m); }
  }
  const wide = matchMedia('(min-width: 901px)');   // PC has room to keep every shading mode on screen
  if (!wide.matches) fxPreset.querySelector('option[value="pathtrace"]')?.remove();   // ray tracing is for PCs
  modal.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode as ViewMode)));
  channelSel.addEventListener('change', () => viewer?.setChannel(channelSel.value as Channel));
  if (!quality().model.fx && !wide.matches) $('[data-tool="fx"]').hidden = true;   // HD on phones: no post-processing; a PC keeps the Render panel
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
