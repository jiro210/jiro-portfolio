/**
 * Blender-like bone constraints for the viewer's rig test: IK (CCD chain), Copy Location, Copy Rotation, Stretch To.
 * They are evaluated every frame from top to bottom, like a constraint stack, on top of whatever pose the visitor made.
 */
import * as THREE from 'three';

export type ConstraintKind = 'ik' | 'copyLocation' | 'copyRotation' | 'stretchTo';
export interface Constraint {
  id: number;
  kind: ConstraintKind;
  bone: THREE.Bone;
  /** A bone, or an IK handle (a free Object3D the visitor can drag). */
  target: THREE.Object3D;
  /** IK only: how many parent bones are bent to reach the target. */
  chain: number;
  influence: number;
  enabled: boolean;
}

const wq = new THREE.Quaternion(), pq = new THREE.Quaternion(), tq = new THREE.Quaternion(), q = new THREE.Quaternion();
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();

function setWorldQuaternion(bone: THREE.Object3D, world: THREE.Quaternion, influence: number) {
  if (bone.parent) bone.parent.getWorldQuaternion(pq); else pq.identity();
  const local = pq.clone().invert().multiply(world);
  if (influence >= 1) bone.quaternion.copy(local); else bone.quaternion.slerp(local, influence);
  bone.updateMatrixWorld(true);
}

function copyLocation(k: Constraint) {
  k.target.getWorldPosition(a);
  const p = k.bone.parent; if (p) p.worldToLocal(a);
  if (k.influence >= 1) k.bone.position.copy(a); else k.bone.position.lerp(a, k.influence);
  k.bone.updateMatrixWorld(true);
}

function copyRotation(k: Constraint) {
  k.target.getWorldQuaternion(tq);
  setWorldQuaternion(k.bone, tq, k.influence);
}

/** Aims the bone at the target and scales it along its own length so the tip reaches it. */
function stretchTo(k: Constraint, rest: { p: THREE.Vector3 } | undefined) {
  const child = k.bone.children.find((o): o is THREE.Bone => (o as THREE.Bone).isBone);
  if (!child) return;
  const axisLocal = child.position.clone();
  const restLen = axisLocal.length(); if (restLen < 1e-8) return;
  axisLocal.divideScalar(restLen);
  k.bone.getWorldPosition(a); k.target.getWorldPosition(b);
  d.subVectors(b, a); const dist = d.length(); if (dist < 1e-8) return; d.divideScalar(dist);
  k.bone.getWorldQuaternion(wq);
  c.copy(axisLocal).applyQuaternion(wq).normalize();
  q.setFromUnitVectors(c, d); wq.premultiply(q);
  setWorldQuaternion(k.bone, wq, k.influence);
  // scale along the dominant axis of the bone so that the tip lands on the target
  k.bone.matrixWorld.decompose(a, tq, b); // b = world scale
  const i = Math.abs(axisLocal.x) > .7 ? 'x' : Math.abs(axisLocal.z) > .7 ? 'z' : 'y';
  const parentScale = k.bone.parent ? k.bone.parent.getWorldScale(c).getComponent(i === 'x' ? 0 : i === 'y' ? 1 : 2) : 1;
  const want = dist / (restLen * (parentScale || 1));
  const cur = k.bone.scale[i];
  k.bone.scale[i] = THREE.MathUtils.lerp(cur, want, k.influence);
  k.bone.updateMatrixWorld(true);
  void rest;
}

/** Cyclic coordinate descent: bend `chain` parents of the bone so that the bone's head reaches the target. */
function ik(k: Constraint) {
  const chain: THREE.Object3D[] = []; let o: THREE.Object3D | null = k.bone.parent;
  while (o && (o as THREE.Bone).isBone && chain.length < Math.max(1, k.chain)) { chain.push(o); o = o.parent; }
  if (!chain.length) return;
  const before = chain.map((j) => j.quaternion.clone());
  k.target.getWorldPosition(b); // target
  for (let it = 0; it < 14; it++) {
    for (const j of chain) {
      j.updateMatrixWorld(true);
      k.bone.getWorldPosition(a); // effector
      if (a.distanceToSquared(b) < 1e-10) return finish();
      j.getWorldPosition(c);
      const v1 = d.subVectors(a, c).normalize(); const v2 = a.subVectors(b, c).normalize();
      q.setFromUnitVectors(v1, v2);
      j.getWorldQuaternion(wq); wq.premultiply(q);
      setWorldQuaternion(j, wq, 1);
    }
  }
  finish();
  function finish() {
    if (k.influence >= 1) return;
    chain.forEach((j, i) => { j.quaternion.copy(before[i]).slerp(j.quaternion, k.influence); j.updateMatrixWorld(true); });
  }
}

export function solveConstraints(list: Constraint[]) {
  for (const k of list) {
    if (!k.enabled || k.influence <= 0) continue;
    switch (k.kind) {
      case 'copyLocation': copyLocation(k); break;
      case 'copyRotation': copyRotation(k); break;
      case 'stretchTo': stretchTo(k, undefined); break;
      case 'ik': ik(k); break;
    }
  }
}

/* ───── limb detection for the Auto IK preset (Mixamo, Rigify DEF, Auto-Rig Pro deform, MetaHuman, generic) ───── */
export interface Limb { side: 'l' | 'r'; kind: 'arm' | 'leg'; upper: THREE.Bone; lower: THREE.Bone; end: THREE.Bone }

const strip = (n: string) => n.toLowerCase().replace(/^.*:/, '').replace(/^mixamorig/, '').replace(/^(def|org|mch|tgt)[-_]/, '').replace(/\.\d{3}$/, '');
function sideBase(n: string): { side: 'l' | 'r' | ''; base: string } {
  let x = strip(n); let side: 'l' | 'r' | '' = '';
  if (/^left/.test(x)) { side = 'l'; x = x.slice(4); } else if (/^right/.test(x)) { side = 'r'; x = x.slice(5); }
  else { const m = x.match(/^(.*?)[_.\-]([lr])$/); if (m) { side = m[2] as 'l' | 'r'; x = m[1]; } }
  return { side, base: x };
}
const ROLES: Record<string, RegExp> = {
  upArm: /^(upper_?arm|arm)(_stretch)?$/, foreArm: /^(fore_?arm|lower_?arm)(_stretch)?$/, hand: /^hand$/,
  thigh: /^(thigh|up_?leg)(_stretch)?$/, shin: /^(calf|shin|leg|low_?leg)(_stretch)?$/, foot: /^foot$/,
};

export function findLimbs(bones: THREE.Bone[]): Limb[] {
  const found = new Map<string, THREE.Bone>();
  for (const bone of bones) {
    const { side, base } = sideBase(bone.name); if (!side) continue;
    for (const [role, re] of Object.entries(ROLES)) if (re.test(base) && !found.has(`${role}:${side}`)) found.set(`${role}:${side}`, bone);
  }
  const limbs: Limb[] = [];
  for (const side of ['l', 'r'] as const) {
    const g = (r: string) => found.get(`${r}:${side}`);
    const arm = [g('upArm'), g('foreArm'), g('hand')], leg = [g('thigh'), g('shin'), g('foot')];
    if (arm.every(Boolean)) limbs.push({ side, kind: 'arm', upper: arm[0]!, lower: arm[1]!, end: arm[2]! });
    if (leg.every(Boolean)) limbs.push({ side, kind: 'leg', upper: leg[0]!, lower: leg[1]!, end: leg[2]! });
  }
  return limbs;
}
