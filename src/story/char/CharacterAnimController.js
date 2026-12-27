// @ts-nocheck
// Di chuyển, trộn idle/walk, chồng pose, quay đầu nhìn và socket đèn của MC.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {POSE} from './poses.js';
import {wrapAngle} from '../core/logic.js';

export const SPEED = 1.4;
const WALK_CLIP = 1.59; // m/s của MC_Walk_Guide
const UP = new THREE.Vector3(0, 1, 0), V = (x, y, z) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();

export class CharacterAnimController {
  constructor(scene) {
    this.group = new THREE.Group(); scene.add(this.group);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(.38, 24), new THREE.MeshBasicMaterial({color: 0, transparent: true, opacity: .45, depthWrite: false}));
    this.shadow.rotation.x = -Math.PI / 2; this.group.add(this.shadow);
    this.weights = Object.fromEntries(Object.keys(POSE).map(k => [k, 0]));
    this.targets = {...this.weights}; this.rates = {...this.weights};
    this.bones = {}; this.saved = new Map(); this.moving = 0; this.walkWeight = 0;
    this.lookTarget = null; this.lookWeight = 0; this.lookAim = V(0, 1.6, 0);
  }
  get position() { return this.group.position; }

  async load(buffer) {
    const gltf = await new GLTFLoader().parseAsync(buffer, ''), model = gltf.scene;
    model.scale.setScalar(.01); this.group.add(model);
    model.traverse(o => {
      if (o.isBone) this.bones[o.name] = o;
      if (o.isSkinnedMesh) { o.frustumCulled = false; o.material.roughness = .7; o.material.metalness = 0; o.material.color.set(o.material.name === 'joint' ? 0x2a2d36 : 0x8d93a3); }
    });
    this.socket = new THREE.Object3D(); this.socket.name = 'Socket_RightHand'; this.socket.position.set(0, 8, 0); this.bones.RightHand.add(this.socket);
    this.mixer = new THREE.AnimationMixer(model);
    const action = n => this.mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, n));
    this.idle = action('MC_Idle_Base'); this.walk = action('MC_Walk_Guide');
    this.idle.play(); this.walk.play(); this.walk.timeScale = SPEED / WALK_CLIP; this.walk.setEffectiveWeight(0);
  }

  pose(name, weight, sec = .3) { this.targets[name] = weight; this.rates[name] = 1 / sec; }
  weight(name) { return this.weights[name]; }
  snapPose(name, w) { this.weights[name] = this.targets[name] = w; }
  reset() { for (const k in this.weights) this.weights[k] = this.targets[k] = 0; this.walkWeight = 0; this.lookTarget = null; this.lookWeight = 0; }
  lookAt(target) { this.lookTarget = target; }

  /** Xoay dần về phía (x, z); trả về góc còn lệch. */
  face(x, z, dt) {
    const d = wrapAngle(Math.atan2(x - this.position.x, z - this.position.z) - this.group.rotation.y);
    this.group.rotation.y += d * Math.min(1, dt * 7); return Math.abs(d);
  }
  /** Đi tới (x, z); trả về true khi đã tới cách đích `stop` mét. */
  walkTo(x, z, dt, stop = .05, pace = 1) {
    const p = this.position, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
    if (d <= stop + .01) return true;
    if (this.face(x, z, dt) < 1.2) { const s = Math.min(SPEED * pace * dt, d - stop); p.x += dx / d * s; p.z += dz / d * s; this.moving = 1; this.pace = pace; }
    return false;
  }

  /** Gọi sau khi đã quyết định di chuyển trong khung hình này. */
  update(dt, time, playerPos) {
    this.walkWeight += (this.moving - this.walkWeight) * Math.min(1, dt * 7);
    for (const [bone, q] of this.saved) bone.quaternion.copy(q);
    this.saved.clear();
    if (this.mixer) { this.walk.timeScale = SPEED * (this.pace || 1) / WALK_CLIP; this.walk.setEffectiveWeight(this.walkWeight); this.idle.setEffectiveWeight(1 - this.walkWeight); this.mixer.update(dt); }
    this.position.y = -.38 * this.weights.pick - .43 * this.weights.sit;
    this.group.updateMatrixWorld(true); this.#applyPoses(dt, time, playerPos);
    this.group.updateMatrixWorld(true); this.#applyLook(dt);
    this.group.updateMatrixWorld(true); this.shadow.position.y = .02 - this.position.y;
    this.moving = 0;
  }

  #remember(bone) { if (!this.saved.has(bone)) this.saved.set(bone, bone.quaternion.clone()); }

  #applyPoses(dt, time, playerPos) {
    const facing = this.group.quaternion;
    for (const k in this.weights) {
      const step = this.rates[k] * dt;
      this.weights[k] += THREE.MathUtils.clamp(this.targets[k] - this.weights[k], -step, step);
      if (this.weights[k] <= 0) continue;
      for (const [name, childName, d] of POSE[k]) {
        const bone = this.bones[name], child = this.bones[childName];
        if (!bone || !child) continue;
        this.#remember(bone); bone.updateWorldMatrix(true, false); child.updateWorldMatrix(true, false);
        const origin = V().setFromMatrixPosition(bone.matrixWorld), current = V().setFromMatrixPosition(child.matrixWorld).sub(origin).normalize();
        const dir = d === 'P' ? V(playerPos.x, 1.05, playerPos.z).sub(origin).applyQuaternion(facing.clone().invert()) : V(...d);
        if (k === 'beckon' && name === 'LeftForeArm') dir.z += Math.sin(time * 9) * .7;
        dir.normalize().applyQuaternion(facing);
        const world = Q().setFromUnitVectors(current, dir).multiply(bone.getWorldQuaternion(Q()));
        bone.quaternion.slerp(bone.parent.getWorldQuaternion(Q()).invert().multiply(world), this.weights[k]);
      }
    }
  }

  // Neck 30%, Head 70%, giới hạn ngang ±55°, dọc ±25°.
  #applyLook(dt) {
    this.lookWeight += ((this.lookTarget ? 1 : 0) - this.lookWeight) * Math.min(1, dt * 4);
    if (this.lookTarget) this.lookAim.lerp(this.lookTarget, Math.min(1, dt * 5));
    if (this.lookWeight < .01 || !this.bones.Head) return;
    const d = this.lookAim.clone().sub(this.bones.Head.getWorldPosition(V())), {clamp, degToRad} = THREE.MathUtils;
    const yaw = clamp(wrapAngle(Math.atan2(d.x, d.z) - this.group.rotation.y), -degToRad(55), degToRad(55)) * this.lookWeight;
    const pitch = clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)), -degToRad(25), degToRad(25)) * this.lookWeight;
    const right = V(1, 0, 0).applyQuaternion(this.group.quaternion);
    for (const [name, share] of [['Neck', .3], ['Head', .7]]) {
      const bone = this.bones[name]; this.#remember(bone); bone.updateWorldMatrix(true, false);
      const turn = Q().setFromAxisAngle(UP, yaw * share).multiply(Q().setFromAxisAngle(right, pitch * share));
      const world = turn.multiply(bone.getWorldQuaternion(Q()));
      bone.quaternion.copy(bone.parent.getWorldQuaternion(Q()).invert().multiply(world));
    }
  }
}
