// @ts-nocheck
// Di chuyển, trộn idle/walk, khe animation (clip admin tải lên hoặc pose tạm), quay đầu nhìn và socket đèn của MC.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {POSE} from './poses.js';
import {wrapAngle, steer, clampPlayer} from '../core/logic.js';
import {ANIM_SLOTS} from '../data/story-data.ts';
import {loadClip, isUpper} from './clips.js';

export const SPEED = 1.4;
const WALK_CLIP = 1.59; // m/s của MC_Walk_Guide
const UP = new THREE.Vector3(0, 1, 0), V = (x, y, z) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();

const SLOTS = Object.fromEntries(ANIM_SLOTS.map(a => [a.id, a]));

export class CharacterAnimController {
  constructor(scene) {
    this.group = new THREE.Group(); scene.add(this.group);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(.38, 24), new THREE.MeshBasicMaterial({color: 0, transparent: true, opacity: .45, depthWrite: false}));
    this.shadow.rotation.x = -Math.PI / 2; this.group.add(this.shadow);
    this.weights = Object.fromEntries(Object.keys(POSE).map(k => [k, 0]));
    this.rates = Object.fromEntries(Object.keys(POSE).map(k => [k, 4]));
    this.active = new Set(); this.clips = {}; this.config = {};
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
    this.rest = this.bones.Hips.position.clone();
    this.socket = new THREE.Object3D(); this.socket.name = 'Socket_RightHand'; this.socket.position.set(0, 8, 0); this.bones.RightHand.add(this.socket);
    this.mixer = new THREE.AnimationMixer(model);
    const find = n => THREE.AnimationClip.findByName(gltf.animations, n);
    this.base = {idle: this.#split(find('MC_Idle_Base')), walk: this.#split(find('MC_Walk_Guide'))};
  }
  /** Tách thân trên / thân dưới để một clip UpperBody chạy chồng lên lúc đang đi. */
  #split(clip) {
    const part = (tag, keep) => {
      const action = this.mixer.clipAction(new THREE.AnimationClip(`${clip.name}_${tag}`, clip.duration, clip.tracks.filter(t => keep(t.name))));
      action.play(); action.setEffectiveWeight(0); return action;
    };
    return {up: part('up', isUpper), low: part('low', n => !isUpper(n))};
  }
  /** Nạp các clip admin đã gắn vào khe. Clip hỏng thì bỏ qua, khe đó vẫn dùng pose tạm. */
  async loadSlots(overrides) {
    this.config = overrides;
    await Promise.all(Object.entries(overrides).filter(([id, o]) => o.url && id.startsWith('MC_')).map(async ([id, o]) => {
      try {
        const info = {...SLOTS[id], ...o}, clip = await loadClip(info, this.bones, this.rest);
        if (id === 'MC_Idle_Base' || id === 'MC_Walk_Guide') { const key = id === 'MC_Idle_Base' ? 'idle' : 'walk'; this.base[key].up.stop(); this.base[key].low.stop(); this.base[key] = this.#split(clip); return; }
        const layered = info.layer === 'upper' ? new THREE.AnimationClip(clip.name, clip.duration, clip.tracks.filter(t => isUpper(t.name))) : clip;
        const action = this.mixer.clipAction(layered);
        if (!info.loop) { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
        action.setEffectiveWeight(0); action.play();
        this.clips[id] = {action, weight: 0, layer: info.layer, blend: Math.max(.02, info.blend)};
      } catch (e) { console.warn(`[story] không nạp được clip cho ${id}:`, e.message); }
    }));
  }

  /** Bật một khe: có clip thì phát clip, chưa có thì dùng pose tạm. */
  act(id) {
    if (this.active.has(id)) return;
    this.active.add(id);
    const clip = this.clips[id];
    if (clip) clip.action.reset().play();
  }
  drop(id) { this.active.delete(id); }
  dropAll() { this.active.clear(); }
  /** Bật/tắt theo điều kiện. */
  set(id, on) { if (on) this.act(id); else this.drop(id); }
  /** 0..1: khe đang hiện ra bao nhiêu. */
  amount(id) { return this.clips[id] ? this.clips[id].weight : this.weights[SLOTS[id]?.pose] ?? 0; }
  duration(id, fallback) { return this.clips[id]?.action.getClip().duration ?? fallback; }
  eventTime(id) { return this.config[id]?.eventTime ?? SLOTS[id]?.eventTime ?? 0; }
  snap(id) { this.act(id); if (this.clips[id]) this.clips[id].weight = 1; else if (SLOTS[id]?.pose) this.weights[SLOTS[id].pose] = 1; }
  reset() { this.active.clear(); for (const k in this.weights) this.weights[k] = 0; for (const c of Object.values(this.clips)) c.weight = 0; this.walkWeight = 0; this.lookTarget = null; this.lookWeight = 0; }
  lookAt(target) { this.lookTarget = target; }

  /** Xoay dần về phía (x, z); trả về góc còn lệch. */
  face(x, z, dt) {
    const d = wrapAngle(Math.atan2(x - this.position.x, z - this.position.z) - this.group.rotation.y);
    this.group.rotation.y += d * Math.min(1, dt * 7); return Math.abs(d);
  }
  /** Đi tới (x, z); trả về true khi đã tới. Có `avoid` thì lách qua người đó thay vì đứng chờ. */
  walkTo(x, z, dt, stop = .05, pace = 1, avoid = null) {
    const p = this.position, d = Math.hypot(x - p.x, z - p.z);
    if (d <= stop + .01) return true;
    let [dx, dz] = avoid ? steer([p.x, p.z], [x, z], [avoid.x, avoid.z], .9) : [(x - p.x) / d, (z - p.z) / d];
    if (this.face(p.x + dx, p.z + dz, dt) < 1.2) {
      const s = Math.min(SPEED * pace * dt, d - stop);
      p.x += dx * s; p.z += dz * s; this.moving = 1; this.pace = pace;
      if (avoid && p.z < -34.6) [p.x, p.z] = clampPlayer(p.x, p.z, 'ROOM');
    }
    return false;
  }

  /** Gọi sau khi đã quyết định di chuyển trong khung hình này. */
  update(dt, time, playerPos) {
    this.walkWeight += (this.moving - this.walkWeight) * Math.min(1, dt * 7);
    for (const [bone, q] of this.saved) bone.quaternion.copy(q);
    this.saved.clear();
    if (this.mixer) this.#blend(dt);
    this.position.y = -.38 * this.weights.pick - .43 * this.weights.sit;
    this.group.updateMatrixWorld(true); this.#applyPoses(dt, time, playerPos);
    this.group.updateMatrixWorld(true); this.#applyLook(dt);
    this.group.updateMatrixWorld(true); this.shadow.position.y = .02 - this.position.y;
    this.moving = 0;
  }
  #blend(dt) {
    let full = 0, upper = 0;
    for (const [id, c] of Object.entries(this.clips)) {
      const step = dt / c.blend;
      c.weight += THREE.MathUtils.clamp((this.active.has(id) ? 1 : 0) - c.weight, -step, step);
      if (c.layer === 'upper') upper += c.weight; else full += c.weight;
    }
    const scale = Math.max(1, full + upper);
    for (const c of Object.values(this.clips)) c.action.setEffectiveWeight(c.weight / scale);
    const low = Math.max(0, 1 - full / scale), up = Math.max(0, 1 - (full + upper) / scale), w = this.walkWeight;
    const speed = SPEED * (this.pace || 1) / WALK_CLIP;
    for (const [part, share] of [['low', low], ['up', up]]) {
      this.base.walk[part].timeScale = speed;
      this.base.walk[part].setEffectiveWeight(w * share); this.base.idle[part].setEffectiveWeight((1 - w) * share);
    }
    this.mixer.update(dt);
  }

  #remember(bone) { if (!this.saved.has(bone)) this.saved.set(bone, bone.quaternion.clone()); }

  #applyPoses(dt, time, playerPos) {
    const facing = this.group.quaternion, targets = {};
    for (const id of this.active) if (!this.clips[id] && SLOTS[id]?.pose) targets[SLOTS[id].pose] = 1 / Math.max(.05, SLOTS[id].blend * 1.6);
    for (const k in this.weights) {
      if (targets[k]) this.rates[k] = targets[k];
      const step = this.rates[k] * dt;
      this.weights[k] += THREE.MathUtils.clamp((targets[k] ? 1 : 0) - this.weights[k], -step, step);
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
