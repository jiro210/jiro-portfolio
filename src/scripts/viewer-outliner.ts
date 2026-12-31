/**
 * Blender-style outliner + Weight Mode, shared by the public /models viewer and the admin Models tab.
 *  - The outliner button slides the list out to the right; it stays open until the button is pressed again.
 *    Opening it shows the skeleton (there is no separate "view bones" button).
 *  - Every mesh and bone row has its eye on the left.
 *  - Weight Mode: while on, picking a bone paints its weights and clicking the model does not select meshes.
 */
import type { Bone } from 'three';
import type { ModelViewer, PartInfo } from './model-viewer';
import type { RigView } from './rig-view';

export interface OutlinerHooks {
  t: (en: string, vi: string) => string;
  viewer: () => ModelViewer | null;
  /** A mesh row was clicked. */
  onPart: (index: number) => void;
  selectedPart: () => number | null;
  /** Mesh rows that belong to the same texture set as the current choice. */
  relatedPart?: (part: PartInfo) => boolean;
  /** A mesh was shown or hidden from the outliner. */
  onParts?: () => void;
}

export interface ViewerOutliner {
  /** Call once a model has finished loading. */
  load(): void;
  /** Call before loading another model or disposing the viewer. */
  reset(): void;
  render(): void;
  scrollToSelected(): void;
  /** Blender keys G / R: opens the outliner (skeleton) and picks the gizmo. */
  setTool(mode: 'rotate' | 'translate'): void;
  /** True when a click on the model must not select a mesh. */
  blocksModelPick(clientX: number, clientY: number, touch: boolean): boolean;
}

const svg = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICONS = {
  bone: svg('<path d="M8 16 16 8"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="6.5" r="2.5"/>'),
  mesh: svg('<path d="M12 4 21 19H3z"/><circle cx="12" cy="4" r="1.6"/><circle cx="21" cy="19" r="1.6"/><circle cx="3" cy="19" r="1.6"/>'),
  arm: svg('<circle cx="12" cy="5" r="2"/><path d="M12 7v6M7 10l5-1 5 1M9 21l3-8 3 8"/>'),
  eye: svg('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  eyeOff: svg('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/>'),
};
const IK_NAME = /(^|[_.\s-])ik([_.\s-]|$)/i;

interface Row {
  kind: 'arm' | 'mesh' | 'bone';
  depth: number;
  label: string;
  onClick: () => void;
  eye: { on: boolean; toggle: () => void };
  open?: boolean | null;
  onOpen?: (all: boolean) => void;
  badge?: number;
  tag?: string;
  selected?: boolean;
  dim?: boolean;
  related?: boolean;
  bone?: string;
  part?: number;
}

export function createViewerOutliner(stage: HTMLElement, hooks: OutlinerHooks): ViewerOutliner {
  const { t } = hooks;
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, html = ''): HTMLElementTagNameMap[K] => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (html) node.innerHTML = html;
    return node;
  };

  /* ───── the two buttons ───── */
  const outLabel = t('Outliner: meshes and bones', 'Outliner: mesh và bone');
  const tab = make('button', { type: 'button', class: 'vm-bones-tab', 'data-vm-bones-tab': '', 'aria-expanded': 'false', 'aria-label': outLabel, title: outLabel }, svg('<path d="M4 5h6M8 12h6M12 19h8M4 5v7h4M8 12v7h4"/>'));
  const weightBtn = make('button', { type: 'button', class: 'vm-weight-mode', 'data-vm-weight-mode': '', 'aria-pressed': 'false', 'aria-label': 'Weight Mode', title: t('Weight Mode: click a bone to see its weights', 'Weight Mode: bấm vào bone để xem weight') }, `${svg('<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>')}<span>Weight Mode</span>`);
  const bar = make('div', { class: 'vm-olbar' });
  bar.append(tab, weightBtn);
  bar.hidden = true;

  /* ───── panel ───── */
  const panel = make('aside', { class: 'vm-bones', 'data-vm-bones': '', 'aria-label': 'Outliner' });
  const header = make('header');
  const nonDeformLabel = t('Show non-deform bones (controls, IK, helpers)', 'Hiện bone không deform (control, IK, phụ trợ)');
  const nonDeform = make('button', { type: 'button', class: 'vm-ico vm-nondef', 'data-vm-nondef': '', 'aria-pressed': 'false', 'aria-label': nonDeformLabel, title: nonDeformLabel }, svg('<path d="M12 3v4M12 17v4M3 12h4M17 12h4"/><circle cx="12" cy="12" r="3"/>'));
  const search = make('input', { type: 'search', 'data-vm-bones-q': '', placeholder: t('Find…', 'Tìm…'), 'aria-label': t('Find bone or mesh', 'Tìm bone hoặc mesh') });
  header.append(make('b', {}, 'Outliner'), nonDeform, search);
  const tree = make('ul', { class: 'vm-tree', role: 'tree', 'data-vm-tree': '' });

  const rigBox = make('div', { class: 'vm-rig', 'data-vm-rig': '' });
  const rigNote = make('p', { class: 'vm-note' });
  const chips = make('div', { class: 'vm-chips', role: 'group', 'aria-label': t('Transform', 'Biến đổi') });
  const chip = (attr: string, value: string, label: string, icon: string, pressed?: boolean) => {
    const b = make('button', { type: 'button', class: 'vm-ico', [attr]: value, 'aria-label': label, title: label }, svg(icon));
    if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
    return b;
  };
  const rotateBtn = chip('data-vm-rig-mode', 'rotate', t('Rotate', 'Xoay'), '<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/>', true);
  const moveBtn = chip('data-vm-rig-mode', 'translate', t('Move', 'Di chuyển'), '<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>', false);
  const spaceBtn = chip('data-vm-rig-space', '', t('Global axes', 'Trục thế giới'), '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>', false);
  const resetBtn = chip('data-vm-rig-reset', '', t('Reset pose', 'Về tư thế gốc'), '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>');
  chips.append(rotateBtn, moveBtn, spaceBtn, resetBtn);
  rigBox.append(chips, rigNote);
  rigBox.hidden = true;
  panel.append(header, tree, rigBox);

  /* ───── weight card ───── */
  const card = make('div', { class: 'vm-weight', 'data-vm-weight': '', role: 'status' });
  const weightName = make('b', { 'data-vm-weight-name': '' });
  const weightCount = make('small', { 'data-vm-weight-count': '' });
  const weightOff = make('button', { type: 'button', 'data-vm-weight-off': '', 'aria-label': t('Leave Weight Mode', 'Thoát Weight Mode'), title: t('Leave Weight Mode', 'Thoát Weight Mode') }, '✕');
  const opacity = make('input', { type: 'range', min: '0.1', max: '1', step: '0.05', value: '1', 'data-vm-weight-opacity': '' });
  const opacityRow = make('label', { class: 'vm-weight__opacity' });
  const opacityOut = make('i', {}, '100%');
  opacityRow.append(make('span', {}, t('Opacity', 'Độ đậm')), opacity, opacityOut);
  card.append(weightName, weightCount, weightOff, make('span', { class: 'vm-weight__ramp', 'aria-hidden': 'true' }), make('span', { class: 'vm-weight__ends', 'aria-hidden': 'true' }, '<i>0</i><i>0.5</i><i>1</i>'), opacityRow);
  card.hidden = true;
  stage.append(panel, bar, card);

  /* ───── state ───── */
  let rig: RigView | null = null;
  let open = false;
  let weightMode = false;
  let token = 0;
  const folded = new Set<string>();

  const rigOn = () => !!rig?.enabled;
  const allBones = (): Bone[] => (rigOn() ? rig!.tree().map((x) => x.bone) : hooks.viewer()?.bones() ?? []);
  const childBones = (b: Bone, set: Set<object>) => b.children.filter((c) => set.has(c)) as Bone[];
  const chooseTool = (mode: 'rotate' | 'translate') => {
    rig?.setMode(mode);
    rotateBtn.setAttribute('aria-pressed', String(mode === 'rotate'));
    moveBtn.setAttribute('aria-pressed', String(mode === 'translate'));
  };

  /** Turns the skeleton on (loaded on first use). Resolves to false when the model changed meanwhile. */
  async function ensureRig(): Promise<boolean> {
    if (rigOn()) return true;
    const viewer = hooks.viewer();
    if (!viewer) return false;
    const my = token;
    const { RigView } = await import('./rig-view');
    if (my !== token || hooks.viewer() !== viewer) return false;
    if (rigOn()) return true;
    viewer.rtPaused = true;   // ray tracing needs a still model
    rig ??= new RigView(viewer);
    rig.enable();
    rig.setMode(moveBtn.getAttribute('aria-pressed') === 'true' ? 'translate' : 'rotate');
    rig.setSpace(spaceBtn.getAttribute('aria-pressed') === 'true' ? 'world' : 'local');
    rig.applyPresetIK();
    rig.onSelect = (name) => { if (weightMode) paintWeights(name); reveal(name); };
    rigNote.textContent = rig.kind === 'reference'
      ? t('This model has no skeleton: this is a MetaHuman reference skeleton, not bound to the mesh.', 'Mô hình này chưa có xương: đây là bộ xương MetaHuman mẫu, không gắn vào mesh.')
      : t(`${rig.names().length} bones in this model.`, `Mô hình có ${rig.names().length} bone.`);
    rigBox.hidden = false;
    return true;
  }
  /** The skeleton stays only while the outliner or Weight Mode needs it. */
  function releaseRig() {
    if (open || weightMode) return;
    const viewer = hooks.viewer();
    rig?.disable();
    if (viewer) viewer.rtPaused = false;
    rigBox.hidden = true;
  }

  async function setOpen(next: boolean) {
    open = next;
    panel.classList.toggle('is-open', next);
    tab.classList.toggle('is-open', next);
    tab.setAttribute('aria-expanded', String(next));
    if (next) await ensureRig();
    releaseRig();
    render();
  }

  function paintWeights(name: string | null) {
    const viewer = hooks.viewer();
    if (!viewer) return;
    // the reference skeleton moves nothing
    const bone = name && rig && rig.kind !== 'reference' ? rig.boneByName(name) : null;
    const n = viewer.showWeights(bone);
    weightName.textContent = bone ? bone.name : t('Click a bone', 'Bấm vào một bone');
    weightCount.textContent = !bone ? '' : n ? t(`${n.toLocaleString('en-US')} vertices`, `${n.toLocaleString('en-US')} đỉnh`) : t('moves no vertex', 'không kéo đỉnh nào');
  }

  async function setWeightMode(next: boolean) {
    weightMode = next;
    weightBtn.setAttribute('aria-pressed', String(next));
    stage.classList.toggle('is-weight-mode', next);
    card.hidden = !next;
    rig?.setWeightView(next);
    if (next) {
      hooks.viewer()?.setWeightOpacity(Number(opacity.value));
      paintWeights(null);
      if (await ensureRig() && weightMode) { rig!.setWeightView(true); paintWeights(rig!.selectedName()); }
    } else {
      hooks.viewer()?.showWeights(null);
      releaseRig();
    }
    render();
  }

  /* ───── tree ───── */
  function makeRow(o: Row) {
    const li = make('li', { class: `vm-row vm-row--${o.kind}`, role: 'treeitem', 'aria-selected': String(!!o.selected) });
    li.style.setProperty('--d', String(o.depth));
    if (o.bone) li.dataset.bone = o.bone;
    if (o.part !== undefined) li.dataset.part = String(o.part);
    if (o.dim) li.classList.add('is-dim');
    if (o.related) li.classList.add('is-set');

    const eye = make('button', { type: 'button', class: 'vm-eye', 'aria-pressed': String(o.eye.on), 'aria-label': `${t('Show / hide', 'Ẩn / hiện')} ${o.label}` }, o.eye.on ? ICONS.eye : ICONS.eyeOff);
    eye.addEventListener('click', (e) => { e.stopPropagation(); o.eye.toggle(); });

    const caret = make('button', { type: 'button', class: 'vm-caret', tabindex: '-1' });
    if (o.open === null || o.open === undefined) caret.disabled = true;
    else {
      caret.textContent = o.open ? '▾' : '▸';
      caret.setAttribute('aria-expanded', String(o.open));
      caret.setAttribute('aria-label', o.open ? t('Collapse', 'Đóng') : t('Expand', 'Mở'));
      caret.title = t('Shift + click: the whole branch', 'Shift + bấm: cả nhánh');
      caret.addEventListener('click', (e) => { e.stopPropagation(); o.onOpen?.(e.shiftKey); });
    }
    const icon = make('span', { class: 'vm-rico' }, ICONS[o.kind]);
    const name = make('button', { type: 'button', class: 'vm-bname', title: o.label });
    name.textContent = o.label;
    name.addEventListener('click', o.onClick);
    li.append(eye, caret, icon, name);
    if (o.tag) { const tag = make('span', { class: 'vm-tag' }); tag.textContent = o.tag; li.append(tag); }
    if (o.badge) li.append(make('span', { class: 'vm-badge' }, `${ICONS.bone}<b>${o.badge}</b>`));
    return li;
  }

  function showMesh(index: number, on: boolean) {
    hooks.viewer()?.setPartVisible(index, on);
    hooks.onParts?.();
    render();
  }
  async function toggleBone(bone: Bone) {
    if (!(await ensureRig())) return;
    rig!.setBoneVisible(bone, !rig!.isBoneVisible(bone));
    render();
  }
  async function pickBone(bone: Bone) {
    if (!(await ensureRig())) return;
    if (!rig!.isBoneVisible(bone)) rig!.setBoneVisible(bone, true);
    rig!.select(bone.name);
  }

  function render() {
    const viewer = hooks.viewer();
    if (!viewer || bar.hidden) return;
    const q = search.value.trim().toLowerCase();
    const parts = viewer.parts(), bones = allBones(), set = new Set<object>(bones);
    const selected = rigOn() ? rig!.selectedName() : null;
    const shown = (b: Bone) => !rigOn() || rig!.isBoneVisible(b);
    const rows: HTMLElement[] = [];
    const meshRow = (p: PartInfo, depth: number) => makeRow({ kind: 'mesh', depth, label: p.name, part: p.index, selected: hooks.selectedPart() === p.index, related: hooks.relatedPart?.(p), dim: !p.visible, onClick: () => { if (!weightMode) hooks.onPart(p.index); }, eye: { on: p.visible, toggle: () => showMesh(p.index, !p.visible) } });
    const boneRow = (b: Bone, depth: number, kids: number, isOpen: boolean | null, badge?: number) => makeRow({
      kind: 'bone', depth, label: b.name, bone: b.name, selected: selected === b.name, dim: !shown(b), tag: IK_NAME.test(b.name) ? 'IK' : undefined, badge, open: kids ? isOpen : null,
      onOpen: (all) => {
        const fold = !folded.has(b.uuid);
        const apply = (x: Bone) => {
          if (childBones(x, set).length) { if (fold) folded.add(x.uuid); else folded.delete(x.uuid); }
          if (all) childBones(x, set).forEach(apply);
        };
        apply(b); render();
      },
      onClick: () => void pickBone(b),
      eye: { on: shown(b), toggle: () => void toggleBone(b) },
    });

    if (q) {
      for (const p of parts) if (p.name.toLowerCase().includes(q)) rows.push(meshRow(p, 0));
      for (const b of bones) if (b.name.toLowerCase().includes(q)) rows.push(boneRow(b, 0, 0, null));
    } else if (bones.length) {
      const flip = () => { if (!folded.delete('arm')) folded.add('arm'); render(); };
      const anyShown = bones.some(shown);
      rows.push(makeRow({
        kind: 'arm', depth: 0, label: rigOn() && rig!.kind === 'reference' ? t('MetaHuman reference', 'MetaHuman mẫu') : 'Armature', badge: bones.length, open: !folded.has('arm'), onOpen: flip, onClick: flip,
        eye: { on: anyShown, toggle: () => void ensureRig().then((ok) => { if (!ok) return; for (const b of allBones()) rig!.setBoneVisible(b, !anyShown); render(); }) },
      }));
      if (!folded.has('arm')) {
        for (const p of parts) rows.push(meshRow(p, 1));
        const count = (b: Bone): number => childBones(b, set).reduce((n, c) => n + 1 + count(c), 0);
        const walk = (b: Bone, depth: number) => {
          const kids = childBones(b, set), isOpen = !folded.has(b.uuid);
          rows.push(boneRow(b, depth, kids.length, isOpen, kids.length && !isOpen ? count(b) : undefined));
          if (isOpen) kids.forEach((k) => walk(k, depth + 1));
        };
        bones.filter((b) => !b.parent || !set.has(b.parent)).forEach((b) => walk(b, 1));
      }
    } else for (const p of parts) rows.push(meshRow(p, 0));

    const nonDeformCount = rigOn() ? rig!.nonDeformCount() : 0;
    nonDeform.hidden = !nonDeformCount;
    nonDeform.dataset.n = String(nonDeformCount);
    nonDeform.setAttribute('aria-pressed', String(rigOn() && rig!.nonDeformShown()));
    const top = tree.scrollTop;
    tree.replaceChildren(...rows);
    tree.scrollTop = top;
  }

  /** Keeps the chosen row in sight (scrolls only the list: scrollIntoView would also scroll the page). */
  function scrollToSelected() {
    const row = tree.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!row) return;
    const top = row.offsetTop, bottom = top + row.offsetHeight;
    if (top < tree.scrollTop) tree.scrollTop = Math.max(0, top - 6);
    else if (bottom > tree.scrollTop + tree.clientHeight) tree.scrollTop = bottom - tree.clientHeight + 6;
  }
  function reveal(name: string | null) {
    const bone = name && rig ? rig.boneByName(name) : null;
    if (bone) { folded.delete('arm'); for (let o = bone.parent; o; o = o.parent) folded.delete(o.uuid); }
    render();
    if (bone) scrollToSelected();
  }

  /* ───── events ───── */
  opacity.addEventListener('input', () => { opacityOut.textContent = `${Math.round(Number(opacity.value) * 100)}%`; hooks.viewer()?.setWeightOpacity(Number(opacity.value)); });
  tab.addEventListener('click', () => void setOpen(!open));
  weightBtn.addEventListener('click', () => void setWeightMode(!weightMode));
  weightOff.addEventListener('click', () => void setWeightMode(false));
  search.addEventListener('input', render);
  nonDeform.addEventListener('click', () => { if (!rigOn()) return; rig!.setNonDeformVisible(!rig!.nonDeformShown()); render(); });
  rotateBtn.addEventListener('click', () => chooseTool('rotate'));
  moveBtn.addEventListener('click', () => chooseTool('translate'));
  spaceBtn.addEventListener('click', () => {
    const world = spaceBtn.getAttribute('aria-pressed') !== 'true';
    spaceBtn.setAttribute('aria-pressed', String(world));
    rig?.setSpace(world ? 'world' : 'local');
  });
  resetBtn.addEventListener('click', () => rig?.resetPose());

  return {
    load() {
      const viewer = hooks.viewer();
      if (!viewer) return;
      folded.clear(); search.value = '';
      // start like Blender: only the top level of the skeleton is open
      const bones = viewer.bones(), set = new Set<object>(bones);
      for (const b of bones) if (b.parent && set.has(b.parent) && childBones(b, set).length) folded.add(b.uuid);
      weightBtn.hidden = !viewer.skinned().length;
      bar.hidden = false;
      render();
      tree.scrollTop = 0;
    },
    reset() {
      token++;
      open = false; weightMode = false;
      releaseRig();
      rig = null;
      panel.classList.remove('is-open'); tab.classList.remove('is-open'); tab.setAttribute('aria-expanded', 'false');
      weightBtn.setAttribute('aria-pressed', 'false'); stage.classList.remove('is-weight-mode');
      card.hidden = true; rigBox.hidden = true; bar.hidden = true;
      tree.replaceChildren();
    },
    render,
    scrollToSelected,
    setTool(mode) { chooseTool(mode); if (!open) void setOpen(true); },
    blocksModelPick(clientX, clientY, touch) { return weightMode || (rigOn() && !!rig!.jointAt(clientX, clientY, touch)); },
  };
}
