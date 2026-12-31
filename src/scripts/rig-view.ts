/**
 * Skeleton view for the model viewer: draws the bones of a rigged model, lets the visitor pick a joint and rotate it
 * to try a pose. Bones are grouped using Unreal MetaHuman naming (pelvis, spine_01…05, upperarm_l, thigh_r, index_01_l…).
 * A model with no skeleton gets a MetaHuman reference rig instead, scaled to its height. That rig is NOT bound to the mesh,
 * it only shows how a MetaHuman skeleton is laid out and lets the visitor pose it.
 */
import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type { ModelViewer } from './model-viewer';
import { solveConstraints, findLimbs, type Constraint, type ConstraintKind } from './rig-constraints';
export type { Constraint, ConstraintKind } from './rig-constraints';

/** Only used to colour the bones in the 3D view. */
export type BoneGroup = 'spine' | 'head' | 'arms' | 'hands' | 'legs' | 'other';
export type RigKind = 'metahuman' | 'mixamo' | 'rigify' | 'autorig' | 'custom' | 'reference';

const clean = (name: string) => name.toLowerCase().replace(/^.*:/, '').replace(/^mixamorig/, '').replace(/^(def|org|mch|tgt)[-_]/, '').replace(/\.\d{3}$/, '');
const sideOf = (n: string): 'l' | 'r' | '' => /(^|[_.\-])l$|left/.test(n) ? 'l' : /(^|[_.\-])r$|right/.test(n) ? 'r' : '';

export function groupOf(raw: string): BoneGroup {
  const n = clean(raw);
  if (/thumb|index|middle|ring|pinky|finger|hand|palm/.test(n)) return 'hands';
  if (/clavicle|shoulder|arm|elbow|wrist/.test(n)) return 'arms';
  if (/thigh|calf|shin|foot|ball|leg|knee|toe|ankle/.test(n)) return 'legs';
  if (/head|neck|jaw|eye|face|tongue|teeth/.test(n)) return 'head';
  if (/spine|pelvis|hips|root|chest|waist|torso/.test(n)) return 'spine';
  return 'other';
}
export function rigKindOf(names: string[]): RigKind {
  const raw = names.map((n) => n.toLowerCase());
  if (raw.some((n) => n.includes('mixamorig'))) return 'mixamo';
  if (raw.some((n) => /^(def|org|mch)-/.test(n))) return 'rigify';
  if (raw.some((n) => /^c_(traj|pos|root)|arm_stretch|thigh_stretch|^root\.x$/.test(n))) return 'autorig';
  const set = new Set(names.map(clean));
  return set.has('pelvis') && set.has('spine_01') && (set.has('upperarm_l') || set.has('thigh_l')) ? 'metahuman' : 'custom';
}

/* Blender's solid octahedral bones: grey faces shaded by their angle to the view, dark edges, light blue when picked. */
const BONE = { face: '#aeb0b8', edge: '#17161d', joint: '#d9dae0', pickedFace: '#58c8ff', pickedEdge: '#eafaff' };

/* ───── MetaHuman reference skeleton: [name, parent, x, y, z] as fractions of body height, character faces +Z, its left is +X ───── */
type Row = [string, string | null, number, number, number];
function referenceRows(): Row[] {
  const rows: Row[] = [
    ['root', null, 0, 0, 0], ['pelvis', 'root', 0, .52, 0],
    ['spine_01', 'pelvis', 0, .04, 0], ['spine_02', 'spine_01', 0, .05, 0], ['spine_03', 'spine_02', 0, .05, 0], ['spine_04', 'spine_03', 0, .05, 0], ['spine_05', 'spine_04', 0, .05, 0],
    ['neck_01', 'spine_05', 0, .07, 0], ['neck_02', 'neck_01', 0, .035, 0], ['head', 'neck_02', 0, .035, 0],
  ];
  const fingers: [string, number, number, number][] = [['thumb', .015, -.01, .02], ['index', .012, -.045, .012], ['middle', .008, -.05, .003], ['ring', .003, -.048, -.006], ['pinky', -.003, -.04, -.013]];
  for (const [side, k] of [['l', 1], ['r', -1]] as const) {
    rows.push([`clavicle_${side}`, 'spine_05', .025 * k, .045, 0], [`upperarm_${side}`, `clavicle_${side}`, .07 * k, -.02, 0],
      [`lowerarm_${side}`, `upperarm_${side}`, .07 * k, -.135, 0], [`hand_${side}`, `lowerarm_${side}`, .06 * k, -.11, 0]);
    for (const [f, x, y, z] of fingers) {
      rows.push([`${f}_01_${side}`, `hand_${side}`, x * k, y, z]);
      rows.push([`${f}_02_${side}`, `${f}_01_${side}`, 0, f === 'thumb' ? -.015 : -.024, f === 'thumb' ? .008 : 0]);
      rows.push([`${f}_03_${side}`, `${f}_02_${side}`, 0, f === 'thumb' ? -.014 : -.018, f === 'thumb' ? .006 : 0]);
    }
    rows.push([`thigh_${side}`, 'pelvis', .05 * k, -.01, 0], [`calf_${side}`, `thigh_${side}`, 0, -.245, 0],
      [`foot_${side}`, `calf_${side}`, 0, -.22, 0], [`ball_${side}`, `foot_${side}`, 0, -.035, .075]);
  }
  return rows;
}

export interface RigReport { bones: number; skinnedMeshes: number; skeletons: number; posed: number; bindMismatch: number; nonUniformScale: number; maxBindError: number; animationClips: boolean }

export class RigView {
  kind: RigKind = 'custom';
  onSelect: (name: string | null) => void = () => {};
  private bones: THREE.Bone[] = [];
  private rest = new Map<THREE.Bone, { p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 }>();
  private refRoot: THREE.Group | null = null;
  private lines: THREE.LineSegments | null = null;
  private fill: THREE.Mesh | null = null;
  private points: THREE.Points | null = null;
  /** Dashed parent → child lines across bones that are hidden (Blender's relationship lines). */
  private links: THREE.LineSegments | null = null;
  private ring: THREE.Points | null = null;
  private tc: TransformControls | null = null;
  private selected: THREE.Object3D | null = null;
  private handles = new Map<string, { o: THREE.Object3D; home: THREE.Vector3 }>();
  private constraints: Constraint[] = [];
  private nextId = 1;
  private hiddenBones = new Set<THREE.Bone>();
  private deform: Set<THREE.Bone> | null = null;
  private mode: 'rotate' | 'translate' = 'rotate';
  private weightView = false;
  /** While weights are shown the bones turn see-through and the gizmo goes away, so the colours under them stay readable. */
  setWeightView(on: boolean) {
    this.weightView = on;
    if (this.fill) (this.fill.material as THREE.MeshBasicMaterial).opacity = on ? .16 : .92;
    if (on) this.tc?.detach(); else if (this.selected) this.tc?.attach(this.selected);
    this.v.invalidate();
  }
  private on = false;
  private down: { x: number; y: number } | null = null;
  private tick = () => { solveConstraints(this.constraints); this.refresh(); };
  private onDown = (e: PointerEvent) => { this.down = { x: e.clientX, y: e.clientY }; };
  private onUp = (e: PointerEvent) => {
    if (!this.down || Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 6) { this.down = null; return; }
    this.down = null; this.pick(e.clientX, e.clientY, e.pointerType === 'touch');
  };

  constructor(private v: ModelViewer) {}

  get enabled() { return this.on; }
  names() { return this.bones.map((b) => b.name); }
  private presetDone = false;
  /** Keeps the rig's own IK set-up: when the file has IK bones for hands / feet (MetaHuman ik_hand_l, ik_foot_r; Auto-Rig Pro c_hand_ik.l …)
   *  the matching arm / leg follows them. Nothing is created when the rig has no IK bones, and IK bones far from their limb are left alone. */
  applyPresetIK(): number {
    if (this.presetDone) return 0; this.presetDone = true;
    this.v.scene.updateMatrixWorld(true);
    const size = this.v.bounds(), h = Math.max(1e-6, size.max.y - size.min.y), a = new THREE.Vector3(), b = new THREE.Vector3();
    const skip = /(^|[_.\s-])(ik|fk|pin|twist|roll|ctrl|ref|pole)([_.\s-]|$)|^c_/i;
    let n = 0;
    for (const ik of this.ikBones()) {
      const limb = /hand|wrist/i.test(ik.name) ? 'hand' : /foot|ankle/i.test(ik.name) ? 'foot' : '';
      const side = sideOf(clean(ik.name)); if (!limb || !side) continue;
      const rx = new RegExp(`(^|[_.\\s-])${limb}([_.\\s-]|$)`, 'i');
      const end = this.bones.filter((x) => x !== ik && rx.test(x.name) && !skip.test(x.name) && sideOf(clean(x.name)) === side).sort((p, q) => p.name.length - q.name.length)[0];
      if (!end || this.constraints.some((k) => k.kind === 'ik' && k.bone === end)) continue;
      ik.getWorldPosition(a); end.getWorldPosition(b);
      if (a.distanceTo(b) > h * 0.08) continue;
      if (this.addConstraint('ik', end.name, ik.name, 2, 1)) n++;
    }
    return n;
  }
  boneByName(name: string) { return this.bones.find((b) => b.name === name) ?? null; }
  /** Bones in parent → child order (like Blender's outliner); roots are bones whose parent is not a bone. */
  tree(): { bone: THREE.Bone; depth: number; kids: number }[] {
    const set = new Set<THREE.Object3D>(this.bones), out: { bone: THREE.Bone; depth: number; kids: number }[] = [];
    const walk = (b: THREE.Bone, depth: number) => {
      const kids = b.children.filter((c) => set.has(c)) as THREE.Bone[];
      out.push({ bone: b, depth, kids: kids.length }); kids.forEach((k) => walk(k, depth + 1));
    };
    this.bones.filter((b) => !b.parent || !set.has(b.parent)).forEach((r) => walk(r, 0));
    return out;
  }
  /** IK bones for arms and legs that the rig itself contains (MetaHuman ik_hand_l / ik_foot_r, Rigify hand_ik.L …). Nothing is invented. */
  ikBones(): THREE.Bone[] {
    const ik = /(^|[_.\s-])ik([_.\s-]|$)/i, limb = /(hand|foot|arm|leg|elbow|knee|wrist|ankle|thigh|calf|shin|clavicle)/i;
    return this.bones.filter((b) => ik.test(b.name) && limb.test(b.name));
  }
  group(name: string) { return groupOf(name); }
  selectedName() { return this.selected?.name ?? null; }
  handleNames() { return [...this.handles.keys()]; }

  enable() {
    if (this.on) return;
    this.v.pauseAnimation();
    this.bones = this.v.bones();
    if (this.bones.length) this.kind = rigKindOf(this.bones.map((b) => b.name));
    else { this.buildReference(); this.kind = 'reference'; }
    // The reference rig has no file behind it, so its rest is whatever it was built with; a real model uses the pose stored in the file
    // (not the current animation frame), so what you see here is exactly the rig that was exported.
    if (this.kind === 'reference') for (const b of this.bones) this.rest.set(b, { p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone() });
    else { this.v.applyRestPose(); for (const [b, r] of this.v.restPose()) this.rest.set(b, r); }
    this.deform = this.kind === 'reference' ? null : this.findDeform(); this.hiddenBones.clear();
    if (this.deform) for (const b of this.bones) if (!this.deform.has(b)) this.hiddenBones.add(b);   // helpers/controls/IK are hidden by default
    const size = this.v.bounds().getSize(new THREE.Vector3()); const extent = Math.max(size.x, size.y, size.z) || 1;

    const lineGeo = new THREE.BufferGeometry(); const pointGeo = new THREE.BufferGeometry();
    const mat = (size: number) => new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, depthTest: false, transparent: true });
    this.lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: .95 }));
    // Blender's standard "Octahedral" bone: wide near the head, pointing at the tail
    this.fill = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: this.weightView ? .16 : .92, side: THREE.DoubleSide }));
    this.points = new THREE.Points(pointGeo, mat(matchMedia('(pointer: coarse)').matches ? 9 : 6));
    this.ring = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)).setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1], 3)), mat(17));
    for (const o of [this.fill, this.lines, this.points, this.ring]) { o.frustumCulled = false; o.renderOrder = o === this.fill ? 997 : 999; this.v.scene.add(o); }
    this.ring.visible = false;
    this.links = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: '#d8d4e0', dashSize: extent * .012, gapSize: extent * .008, depthTest: false, transparent: true, opacity: .7 }));
    this.links.frustumCulled = false; this.links.renderOrder = 998; this.v.scene.add(this.links);

    this.tc = new TransformControls(this.v.camera, this.v.renderer.domElement);
    this.tc.setMode(this.mode); this.tc.setSpace('local'); this.tc.setSize(.9);
    this.tc.addEventListener('dragging-changed', (e) => { this.v.controls.enabled = !(e as unknown as { value: boolean }).value; });
    this.tc.addEventListener('change', () => this.v.invalidate());
    this.v.scene.add(this.tc.getHelper());

    const dom = this.v.renderer.domElement;
    dom.addEventListener('pointerdown', this.onDown); dom.addEventListener('pointerup', this.onUp);
    this.v.beforeRender.push(this.tick);
    this.on = true; this.v.invalidate();
  }

  disable() {
    if (!this.on) return;
    this.on = false; this.select(null);
    const dom = this.v.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onDown); dom.removeEventListener('pointerup', this.onUp);
    const i = this.v.beforeRender.indexOf(this.tick); if (i >= 0) this.v.beforeRender.splice(i, 1);
    this.tc?.getHelper().removeFromParent(); this.tc?.dispose(); this.tc = null;
    for (const o of [this.fill, this.lines, this.points, this.ring, this.links]) { o?.removeFromParent(); o?.geometry.dispose(); (o?.material as THREE.Material | undefined)?.dispose(); }
    this.fill = this.lines = this.points = this.ring = this.links = null;
    this.refRoot?.removeFromParent(); this.refRoot = null;
    this.resetPose(); this.clearConstraints(); for (const { o } of this.handles.values()) o.removeFromParent(); this.handles.clear();
    this.bones = []; this.rest.clear(); this.presetDone = false;
    this.v.controls.enabled = true; this.v.invalidate();
  }

  private selectedHidden() { const s = this.selected as THREE.Bone | null; return !!s && !!s.isBone && !this.visible(s); }
  /** Bones that actually carry skin weights (Blender "Deform"); null when the rig has no skinned mesh (reference rig). */
  private findDeform(): Set<THREE.Bone> | null {
    const out = new Set<THREE.Bone>();
    for (const m of this.v.skinned()) {
      const g = m.geometry, si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), bs = m.skeleton?.bones; if (!si || !sw || !bs) continue;
      for (let i = 0; i < si.count; i++) for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > 0.001) { const b = bs[si.getComponent(i, k)]; if (b) out.add(b); }
    }
    return out.size >= 3 && out.size < this.bones.length ? out : null;
  }
  isDeform(b: THREE.Bone) { return !this.deform || this.deform.has(b); }
  nonDeformCount() { return this.deform ? this.bones.length - this.deform.size : 0; }
  isBoneVisible(b: THREE.Bone) { return !this.hiddenBones.has(b); }
  setBoneVisible(b: THREE.Bone, on: boolean) { if (on) this.hiddenBones.delete(b); else this.hiddenBones.add(b); if (this.selectedHidden()) this.select(null); this.v.invalidate(); }
  /** Show / hide every bone that is not a deform bone (helpers, controls, IK, pole targets…). */
  setNonDeformVisible(on: boolean) { for (const b of this.bones) if (!this.isDeform(b)) { if (on) this.hiddenBones.delete(b); else this.hiddenBones.add(b); } if (this.selectedHidden()) this.select(null); this.v.invalidate(); }
  nonDeformShown() { return this.bones.some((b) => !this.isDeform(b) && !this.hiddenBones.has(b)); }
  /* ───── constraints & IK handles ───── */
  constraintList() { return this.constraints; }
  addConstraint(kind: ConstraintKind, boneName: string, targetName: string, chain = 2, influence = 1): Constraint | null {
    const bone = this.bones.find((b) => b.name === boneName); const target = this.bones.find((b) => b.name === targetName) ?? this.handles.get(targetName)?.o;
    if (!bone || !target || target === bone) return null;
    const k: Constraint = { id: this.nextId++, kind, bone, target, chain, influence, enabled: true };
    this.constraints.push(k); this.v.invalidate(); return k;
  }
  removeConstraint(id: number) { this.constraints = this.constraints.filter((k) => k.id !== id); this.v.invalidate(); }
  toggleConstraint(id: number, on: boolean) { const k = this.constraints.find((c) => c.id === id); if (k) { k.enabled = on; if (!on) this.resetPoseKeepHandles(); this.v.invalidate(); } }
  clearConstraints() { this.constraints = []; this.v.invalidate(); }
  private resetPoseKeepHandles() { for (const [b, r] of this.rest) { b.position.copy(r.p); b.quaternion.copy(r.q); b.scale.copy(r.s); } }
  /** Free helper the visitor can drag (like an IK control bone), placed at a bone's current position. */
  addHandle(name: string, at: THREE.Bone): THREE.Object3D {
    const old = this.handles.get(name); if (old) return old.o;
    const o = new THREE.Object3D(); o.name = name; this.v.scene.updateMatrixWorld(true);
    const p = at.getWorldPosition(new THREE.Vector3()); o.position.copy(p); this.v.scene.add(o);
    this.handles.set(name, { o, home: p.clone() }); return o;
  }
  /** Builds IK for the arms and legs it can recognise (Mixamo, Rigify, Auto-Rig Pro, MetaHuman, generic names). Returns how many limbs. */
  autoIK(): number {
    const limbs = findLimbs(this.bones); let n = 0;
    for (const l of limbs) {
      const existing = this.constraints.some((k) => k.kind === 'ik' && k.bone === l.end); if (existing) continue;
      const h = this.addHandle(`IK ${l.end.name}`, l.end);
      this.addConstraint('ik', l.end.name, h.name, 2, 1); n++;
    }
    return n;
  }

  setMode(m: 'rotate' | 'translate') { this.mode = m; this.tc?.setMode(m); this.v.invalidate(); }
  getMode() { return this.mode; }
  setSpace(s: 'local' | 'world') { this.tc?.setSpace(s); this.v.invalidate(); }

  resetPose() {
    for (const [b, r] of this.rest) { b.position.copy(r.p); b.quaternion.copy(r.q); b.scale.copy(r.s); }
    for (const { o, home } of this.handles.values()) o.position.copy(home);
    this.v.scene.updateMatrixWorld(true); this.v.invalidate();
  }

  /** Compares the current bones with the exported file: how many are posed, and whether the stored rest matches the skin's bind pose. */
  check(): RigReport {
    const tol = 1e-4; let posed = 0, nonUniform = 0;
    for (const [b, r] of this.rest) {
      if (b.position.distanceToSquared(r.p) > tol * tol || b.quaternion.angleTo(r.q) > tol || b.scale.distanceToSquared(r.s) > tol * tol) posed++;
      const sc = r.s; if (Math.abs(sc.x - sc.y) > 1e-3 || Math.abs(sc.y - sc.z) > 1e-3) nonUniform++;
    }
    // bind check: at the stored rest pose, bindInverse · bone · boneInverse · bind must be the identity for the skin to look like the export
    const snapshot = new Map<THREE.Bone, { p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 }>();
    for (const b of this.bones) snapshot.set(b, { p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone() });
    if (this.kind !== 'reference') this.v.applyRestPose();
    let mismatch = 0, maxErr = 0; const m = new THREE.Matrix4(); const skins = this.kind === 'reference' ? [] : this.v.skinned();
    const seen = new Set<THREE.Bone>();
    for (const sm of skins) {
      sm.updateMatrixWorld(true);
      sm.skeleton.bones.forEach((bone, i) => {
        const inv = sm.skeleton.boneInverses[i]; if (!inv) return;
        m.copy(sm.bindMatrixInverse).multiply(bone.matrixWorld).multiply(inv).multiply(sm.bindMatrix);
        let e = 0; for (let k = 0; k < 16; k++) e = Math.max(e, Math.abs(m.elements[k] - (k % 5 === 0 ? 1 : 0)));
        maxErr = Math.max(maxErr, e);
        if (e > 1e-3 && !seen.has(bone)) { seen.add(bone); mismatch++; }
      });
    }
    for (const [b, r] of snapshot) { b.position.copy(r.p); b.quaternion.copy(r.q); b.scale.copy(r.s); }
    this.v.scene.updateMatrixWorld(true); this.v.invalidate();
    return { bones: this.bones.length, skinnedMeshes: skins.length, skeletons: new Set(skins.map((s) => s.skeleton)).size, posed, bindMismatch: mismatch, nonUniformScale: nonUniform, maxBindError: maxErr, animationClips: false };
  }

  select(name: string | null) {
    const bone: THREE.Object3D | null = name ? this.bones.find((b) => b.name === name) ?? this.handles.get(name)?.o ?? null : null;
    this.selected = bone;
    if (bone && !this.weightView) this.tc?.attach(bone); else this.tc?.detach();
    if (this.ring) this.ring.visible = !!bone;
    this.onSelect(bone?.name ?? null); this.v.invalidate();
  }

  private buildReference() {
    const box = this.v.bounds(); const size = box.getSize(new THREE.Vector3()); const c = box.getCenter(new THREE.Vector3());
    const height = size.y || 1;
    const group = new THREE.Group(); const byName = new Map<string, THREE.Bone>();
    for (const [name, parent, x, y, z] of referenceRows()) {
      const bone = new THREE.Bone(); bone.name = name; bone.position.set(x * height, y * height, z * height);
      byName.set(name, bone);
      if (parent) byName.get(parent)!.add(bone);
    }
    const root = byName.get('root')!; group.add(root);
    group.position.set(c.x, box.min.y, c.z); this.v.scene.add(group); this.refRoot = group;
    this.bones = [...byName.values()];
  }

  private visible(b: THREE.Bone) { return !this.hiddenBones.has(b); }
  /** Nearest parent bone that is shown (null for a root, or when the whole chain above is hidden). */
  private visibleAncestor(b: THREE.Bone): THREE.Bone | null {
    for (let p = b.parent as THREE.Bone | null; p?.isBone; p = p.parent as THREE.Bone | null) if (this.visible(p)) return p;
    return null;
  }
  /** Parent → child pairs currently drawn as dashed lines. */
  hiddenGapLinks(): [string, string][] {
    return this.bones.filter((b) => this.visible(b)).flatMap((b) => { const a = this.visibleAncestor(b); return a && a !== b.parent ? [[a.name, b.name] as [string, string]] : []; });
  }

  /** Rebuilds the bone buffers from the current pose (cheap: a couple of hundred bones). */
  private refresh() {
    if (!this.lines || !this.points || !this.fill || !this.links) return;
    this.v.scene.updateMatrixWorld(true);
    const jp: number[] = [], jc: number[] = [], tp: number[] = [], tc: number[] = [], lp: number[] = [], lc: number[] = [], dp: number[] = [];
    const head = new THREE.Vector3(), tail = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), color = new THREE.Color();
    const ring = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const face = new THREE.Color(), edge = new THREE.Color(), shade = new THREE.Color(), view = new THREE.Vector3();
    const n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    this.v.camera.getWorldDirection(view);
    const bone = (a: THREE.Vector3, b: THREE.Vector3, picked: boolean) => {
      dir.subVectors(b, a); const len = dir.length(); if (len < 1e-7) return; dir.divideScalar(len);
      side.set(0, 1, 0); if (Math.abs(dir.y) > .95) side.set(1, 0, 0);
      side.cross(dir).normalize(); up.crossVectors(dir, side).normalize();
      const w = len * .11, at = len * .1;
      ring[0].copy(a).addScaledVector(dir, at).addScaledVector(side, w);
      ring[1].copy(a).addScaledVector(dir, at).addScaledVector(up, w);
      ring[2].copy(a).addScaledVector(dir, at).addScaledVector(side, -w);
      ring[3].copy(a).addScaledVector(dir, at).addScaledVector(up, -w);
      face.set(picked ? BONE.pickedFace : BONE.face); edge.set(picked ? BONE.pickedEdge : BONE.edge);
      const faces: [number, THREE.Vector3[]][] = [];
      for (let i = 0; i < 4; i++) {
        const r1 = ring[i], r2 = ring[(i + 1) % 4];
        for (const tri of [[a, r1, r2], [b, r2, r1]]) faces.push([e1.subVectors(tri[0], view).dot(view), tri]);
        lp.push(a.x, a.y, a.z, r1.x, r1.y, r1.z, r1.x, r1.y, r1.z, r2.x, r2.y, r2.z, r1.x, r1.y, r1.z, b.x, b.y, b.z);
        for (let k = 0; k < 6; k++) lc.push(edge.r, edge.g, edge.b);
      }
      // no depth test (bones show through the model), so each bone paints its far faces first
      faces.sort((p, q) => q[0] - p[0]);
      for (const [, [x, y, z]] of faces) {
        n.crossVectors(e1.subVectors(y, x), e2.subVectors(z, x)).normalize();
        shade.copy(face).multiplyScalar(.38 + .62 * Math.abs(n.dot(view)));
        tp.push(x.x, x.y, x.z, y.x, y.y, y.z, z.x, z.y, z.z); for (let k = 0; k < 3; k++) tc.push(shade.r, shade.g, shade.b);
      }
    };
    for (const b of this.bones) {
      if (!this.visible(b)) continue;
      const picked = b === this.selected;
      color.set(picked ? BONE.pickedFace : BONE.joint);
      b.getWorldPosition(head); jp.push(head.x, head.y, head.z); jc.push(color.r, color.g, color.b);
      const up1 = this.visibleAncestor(b);
      if (up1 && up1 !== b.parent) { up1.getWorldPosition(tail); dp.push(tail.x, tail.y, tail.z, head.x, head.y, head.z); }
      const kids = b.children.filter((k): k is THREE.Bone => (k as THREE.Bone).isBone && this.visible(k as THREE.Bone));
      for (const k of kids) { k.getWorldPosition(tail); bone(head, tail, picked); }
      if (!kids.length && b.parent && (b.parent as THREE.Bone).isBone) { // leaf: short stub continuing the parent's direction
        (b.parent as THREE.Bone).getWorldPosition(tail); tail.subVectors(head, tail).multiplyScalar(.5).add(head); bone(head, tail, picked);
      }
    }
    const set = (g: THREE.BufferGeometry, pos: number[], cols: number[]) => {
      g.dispose(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    };
    this.links.geometry.dispose(); this.links.geometry.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); this.links.computeLineDistances();
    set(this.points.geometry, jp, jc); set(this.lines.geometry, lp, lc); set(this.fill.geometry, tp, tc);
    for (const { o } of this.handles.values()) { o.getWorldPosition(head); jp.push(head.x, head.y, head.z); jc.push(1, .55, .2); }
    set(this.points.geometry, jp, jc);
    if (this.selected && this.ring) { this.selected.getWorldPosition(head); this.ring.position.copy(head); }
  }

  private pick(clientX: number, clientY: number, touch: boolean) {
    const best = this.jointAt(clientX, clientY, touch);
    if (best) this.select(best.name);
  }

  /** The joint or IK handle close to this screen point. */
  jointAt(clientX: number, clientY: number, touch = false): THREE.Object3D | null {
    const rect = this.v.renderer.domElement.getBoundingClientRect();
    const limit = touch ? 26 : 16; let best: THREE.Object3D | null = null; let bestD = limit;
    const wp = new THREE.Vector3();
    this.v.scene.updateMatrixWorld(true);
    for (const b of this.bones) {
      if (!this.visible(b)) continue;
      b.getWorldPosition(wp); wp.project(this.v.camera);
      if (wp.z > 1) continue;
      const d = Math.hypot((wp.x * .5 + .5) * rect.width + rect.left - clientX, (-wp.y * .5 + .5) * rect.height + rect.top - clientY);
      if (d < bestD) { bestD = d; best = b; }
    }
    for (const { o } of this.handles.values()) {
      o.getWorldPosition(wp); wp.project(this.v.camera); if (wp.z > 1) continue;
      const d = Math.hypot((wp.x * .5 + .5) * rect.width + rect.left - clientX, (-wp.y * .5 + .5) * rect.height + rect.top - clientY);
      if (d < bestD) { bestD = d; best = o; }
    }
    return best ?? this.boneBodyAt(clientX, clientY, rect, limit * .7);
  }

  /** The bone whose drawn shape (head → child, or the stub of a leaf) passes under this screen point. */
  private boneBodyAt(clientX: number, clientY: number, rect: DOMRect, limit: number): THREE.Bone | null {
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    const toScreen = (v: THREE.Vector3) => { v.project(this.v.camera); return { x: (v.x * .5 + .5) * rect.width + rect.left, y: (-v.y * .5 + .5) * rect.height + rect.top, z: v.z }; };
    let best: THREE.Bone | null = null, bestD = limit;
    for (const bone of this.bones) {
      if (!this.visible(bone)) continue;
      const tails = bone.children.filter((c): c is THREE.Bone => (c as THREE.Bone).isBone && this.visible(c as THREE.Bone)).map((c) => c.getWorldPosition(new THREE.Vector3()));
      const parent = bone.parent as THREE.Bone | null;
      if (!tails.length && parent?.isBone) { const head = bone.getWorldPosition(new THREE.Vector3()); tails.push(head.clone().sub(parent.getWorldPosition(b)).multiplyScalar(.5).add(head)); }
      for (const tail of tails) {
        const p = toScreen(bone.getWorldPosition(a)), q = toScreen(tail);
        if (p.z > 1 || q.z > 1) continue;
        const dx = q.x - p.x, dy = q.y - p.y, k = THREE.MathUtils.clamp(((clientX - p.x) * dx + (clientY - p.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
        const d = Math.hypot(p.x + dx * k - clientX, p.y + dy * k - clientY);
        if (d < bestD) { bestD = d; best = bone; }
      }
    }
    return best;
  }
}
