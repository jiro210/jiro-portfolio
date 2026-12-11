/**
 * Skeleton view for the model viewer: draws the bones of a rigged model, lets the visitor pick a joint and rotate it
 * to try a pose. Bones are grouped using Unreal MetaHuman naming (pelvis, spine_01…05, upperarm_l, thigh_r, index_01_l…).
 * A model with no skeleton gets a MetaHuman reference rig instead, scaled to its height. That rig is NOT bound to the mesh,
 * it only shows how a MetaHuman skeleton is laid out and lets the visitor pose it.
 */
import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type { ModelViewer } from './model-viewer';

export type BoneGroup = 'spine' | 'head' | 'arms' | 'hands' | 'legs' | 'other';
export const GROUPS: BoneGroup[] = ['spine', 'head', 'arms', 'hands', 'legs', 'other'];
export type RigKind = 'metahuman' | 'custom' | 'reference';

const clean = (name: string) => name.toLowerCase().replace(/^.*:/, '');
const sideOf = (n: string): 'l' | 'r' | '' => /(^|[_.\-])l$|left/.test(n) ? 'l' : /(^|[_.\-])r$|right/.test(n) ? 'r' : '';

export function groupOf(raw: string): BoneGroup {
  const n = clean(raw);
  if (/thumb|index|middle|ring|pinky|finger|hand/.test(n)) return 'hands';
  if (/clavicle|shoulder|arm|elbow|wrist/.test(n)) return 'arms';
  if (/thigh|calf|foot|ball|leg|knee|toe|ankle/.test(n)) return 'legs';
  if (/head|neck|jaw|eye|face|tongue|teeth/.test(n)) return 'head';
  if (/spine|pelvis|hips|root|chest|waist|torso/.test(n)) return 'spine';
  return 'other';
}
export function rigKindOf(names: string[]): RigKind {
  const set = new Set(names.map(clean));
  return set.has('pelvis') && set.has('spine_01') && (set.has('upperarm_l') || set.has('thigh_l')) ? 'metahuman' : 'custom';
}

const GROUP_COLOR: Record<BoneGroup, string> = { spine: '#ffd166', head: '#c3a6ff', arms: '#7fe7ff', hands: '#7cf2b2', legs: '#ff8fa3', other: '#b9b3c0' };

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

export class RigView {
  kind: RigKind = 'custom';
  onSelect: (name: string | null) => void = () => {};
  private bones: THREE.Bone[] = [];
  private rest = new Map<THREE.Bone, THREE.Quaternion>();
  private refRoot: THREE.Group | null = null;
  private lines: THREE.LineSegments | null = null;
  private fill: THREE.Mesh | null = null;
  private points: THREE.Points | null = null;
  private ring: THREE.Points | null = null;
  private tc: TransformControls | null = null;
  private selected: THREE.Bone | null = null;
  private hidden = new Set<BoneGroup>();
  private on = false;
  private down: { x: number; y: number } | null = null;
  private tick = () => this.refresh();
  private onDown = (e: PointerEvent) => { this.down = { x: e.clientX, y: e.clientY }; };
  private onUp = (e: PointerEvent) => {
    if (!this.down || Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 6) { this.down = null; return; }
    this.down = null; this.pick(e.clientX, e.clientY, e.pointerType === 'touch');
  };

  constructor(private v: ModelViewer) {}

  get enabled() { return this.on; }
  names() { return this.bones.map((b) => b.name); }
  group(name: string) { return groupOf(name); }
  selectedName() { return this.selected?.name ?? null; }

  enable() {
    if (this.on) return;
    this.v.pauseAnimation();
    this.bones = this.v.bones();
    if (this.bones.length) this.kind = rigKindOf(this.bones.map((b) => b.name));
    else { this.buildReference(); this.kind = 'reference'; }
    for (const b of this.bones) this.rest.set(b, b.quaternion.clone());
    const size = this.v.bounds().getSize(new THREE.Vector3()); const extent = Math.max(size.x, size.y, size.z) || 1;

    const lineGeo = new THREE.BufferGeometry(); const pointGeo = new THREE.BufferGeometry();
    const mat = (size: number) => new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, depthTest: false, transparent: true });
    this.lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: .95 }));
    // Blender's standard "Octahedral" bone: wide near the head, pointing at the tail
    this.fill = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: .42, side: THREE.DoubleSide }));
    this.points = new THREE.Points(pointGeo, mat(matchMedia('(pointer: coarse)').matches ? 9 : 6));
    this.ring = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)).setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1], 3)), mat(17));
    for (const o of [this.fill, this.lines, this.points, this.ring]) { o.frustumCulled = false; o.renderOrder = o === this.fill ? 997 : 999; this.v.scene.add(o); }
    this.ring.visible = false;

    this.tc = new TransformControls(this.v.camera, this.v.renderer.domElement);
    this.tc.setMode('rotate'); this.tc.setSpace('local'); this.tc.setSize(.9);
    this.tc.addEventListener('dragging-changed', (e) => { this.v.controls.enabled = !(e as unknown as { value: boolean }).value; });
    this.tc.addEventListener('change', () => this.v.invalidate());
    this.v.scene.add(this.tc.getHelper());
    void extent;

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
    for (const o of [this.fill, this.lines, this.points, this.ring]) { o?.removeFromParent(); o?.geometry.dispose(); }
    this.fill = this.lines = this.points = this.ring = null;
    this.refRoot?.removeFromParent(); this.refRoot = null;
    this.resetPose(); this.bones = []; this.rest.clear();
    this.v.controls.enabled = true; this.v.invalidate();
  }

  setGroupVisible(g: BoneGroup, visible: boolean) { if (visible) this.hidden.delete(g); else this.hidden.add(g); if (this.selected && this.hidden.has(groupOf(this.selected.name))) this.select(null); this.v.invalidate(); }
  groupCounts() { const c = Object.fromEntries(GROUPS.map((g) => [g, 0])) as Record<BoneGroup, number>; for (const b of this.bones) c[groupOf(b.name)]++; return c; }

  resetPose() { for (const [b, q] of this.rest) b.quaternion.copy(q); this.v.invalidate(); }

  select(name: string | null) {
    const bone = name ? this.bones.find((b) => b.name === name) ?? null : null;
    this.selected = bone;
    if (bone) this.tc?.attach(bone); else this.tc?.detach();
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

  private visible(b: THREE.Bone) { return !this.hidden.has(groupOf(b.name)); }

  /** Rebuilds the bone buffers from the current pose (cheap: a couple of hundred bones). */
  private refresh() {
    if (!this.lines || !this.points || !this.fill) return;
    this.v.scene.updateMatrixWorld(true);
    const jp: number[] = [], jc: number[] = [], tp: number[] = [], tc: number[] = [], lp: number[] = [], lc: number[] = [];
    const head = new THREE.Vector3(), tail = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), color = new THREE.Color();
    const ring = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const bone = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Color) => {
      dir.subVectors(b, a); const len = dir.length(); if (len < 1e-7) return; dir.divideScalar(len);
      side.set(0, 1, 0); if (Math.abs(dir.y) > .95) side.set(1, 0, 0);
      side.cross(dir).normalize(); up.crossVectors(dir, side).normalize();
      const w = len * .11, at = len * .1;
      ring[0].copy(a).addScaledVector(dir, at).addScaledVector(side, w);
      ring[1].copy(a).addScaledVector(dir, at).addScaledVector(up, w);
      ring[2].copy(a).addScaledVector(dir, at).addScaledVector(side, -w);
      ring[3].copy(a).addScaledVector(dir, at).addScaledVector(up, -w);
      for (let i = 0; i < 4; i++) {
        const r1 = ring[i], r2 = ring[(i + 1) % 4];
        for (const [x, y, z] of [[a, r1, r2], [b, r2, r1]]) { tp.push(x.x, x.y, x.z, y.x, y.y, y.z, z.x, z.y, z.z); for (let k = 0; k < 3; k++) tc.push(c.r, c.g, c.b); }
        lp.push(a.x, a.y, a.z, r1.x, r1.y, r1.z, r1.x, r1.y, r1.z, b.x, b.y, b.z); for (let k = 0; k < 4; k++) lc.push(c.r, c.g, c.b);
      }
    };
    for (const b of this.bones) {
      if (!this.visible(b)) continue;
      color.set(GROUP_COLOR[groupOf(b.name)]);
      b.getWorldPosition(head); jp.push(head.x, head.y, head.z); jc.push(color.r, color.g, color.b);
      const kids = b.children.filter((k): k is THREE.Bone => (k as THREE.Bone).isBone && this.visible(k as THREE.Bone));
      for (const k of kids) { k.getWorldPosition(tail); bone(head, tail, color); }
      if (!kids.length && b.parent && (b.parent as THREE.Bone).isBone) { // leaf: short stub continuing the parent's direction
        (b.parent as THREE.Bone).getWorldPosition(tail); tail.subVectors(head, tail).multiplyScalar(.5).add(head); bone(head, tail, color);
      }
    }
    const set = (g: THREE.BufferGeometry, pos: number[], cols: number[]) => {
      g.dispose(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    };
    set(this.points.geometry, jp, jc); set(this.lines.geometry, lp, lc); set(this.fill.geometry, tp, tc);
    if (this.selected && this.ring) { this.selected.getWorldPosition(head); this.ring.position.copy(head); }
  }

  private pick(clientX: number, clientY: number, touch: boolean) {
    const rect = this.v.renderer.domElement.getBoundingClientRect();
    const limit = touch ? 26 : 16; let best: THREE.Bone | null = null; let bestD = limit;
    const wp = new THREE.Vector3();
    this.v.scene.updateMatrixWorld(true);
    for (const b of this.bones) {
      if (!this.visible(b)) continue;
      b.getWorldPosition(wp); wp.project(this.v.camera);
      if (wp.z > 1) continue;
      const d = Math.hypot((wp.x * .5 + .5) * rect.width + rect.left - clientX, (-wp.y * .5 + .5) * rect.height + rect.top - clientY);
      if (d < bestD) { bestD = d; best = b; }
    }
    if (best) this.select(best.name);
  }
}
