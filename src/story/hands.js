// @ts-nocheck
// Tay phải người chơi nhìn từ góc thứ nhất: cầm đồ và các động tác chạm.
// Admin tải model tay (.glb, gốc đặt tại mắt, đơn vị mét) và clip Player_* thì thay tay dựng bằng code.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {ANIM_SLOTS} from './data/story-data.ts';

const SLOTS = Object.fromEntries(ANIM_SLOTS.filter(a => a.actor === 'hands').map(a => [a.id, a]));
const HOME = new THREE.Vector3(.23, -.27, -.5);
/* vị trí đỉnh của mỗi động tác, tính từ chỗ tay nghỉ */
const MOVES = {
  Player_Pick_Item: {to: [-.08, -.12, -.12], dur: .45}, Player_Touch_Head: {to: [-.2, .27, -.25], dur: 1.2, wiggle: .03},
  Player_Touch_Shoulder: {to: [-.2, .18, -.25], dur: .8, tap: .05}, Player_Hold_Hand: {to: [-.2, .05, -.22], dur: 1.3},
  Player_Poke_Back: {to: [-.2, .1, -.3], dur: .6, tap: .06}, Player_Show_Item: {to: [-.18, .14, -.1], dur: 1.4},
};

export function createHands(camera, world) {
  const root = new THREE.Group(); root.position.copy(HOME); root.visible = false; camera.add(root);
  const skin = new THREE.MeshStandardMaterial({color: 0xa67b66, roughness: .8}), sleeve = new THREE.MeshStandardMaterial({color: 0x20242d, roughness: .9});
  const proc = new THREE.Group(); root.add(proc);
  const part = (geo, m, x, y, z, rx = 0, rz = 0) => { const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); mesh.rotation.set(rx, 0, rz); proc.add(mesh); return mesh; };
  part(new THREE.CapsuleGeometry(.045, .3, 4, 10), sleeve, .07, -.08, .15, Math.PI / 2 - .45, -.25);
  part(new THREE.BoxGeometry(.075, .035, .095), skin, 0, 0, 0, .35, -.1);
  for (let i = 0; i < 4; i++) part(new THREE.CapsuleGeometry(.0095, .05, 3, 6), skin, -.027 + i * .018, .012, -.066, Math.PI / 2 + .1);
  part(new THREE.CapsuleGeometry(.011, .045, 3, 6), skin, -.052, .012, -.02, Math.PI / 2, .7);

  const brass = new THREE.MeshStandardMaterial({color: 0xb08a45, metalness: .8, roughness: .35, emissive: 0x2a1c08});
  const items = {
    shard: world.shardMesh(), knob: new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, .028, 12), brass),
    note: new THREE.Mesh(new THREE.BoxGeometry(.13, .002, .17), new THREE.MeshStandardMaterial({color: 0xe8dcc0, emissive: 0x6a5c38})), key: new THREE.Group(),
  };
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.022, .006, 8, 16), brass), shaft = new THREE.Mesh(new THREE.BoxGeometry(.01, .01, .1), brass), tooth = new THREE.Mesh(new THREE.BoxGeometry(.028, .01, .012), brass);
  ring.rotation.x = Math.PI / 2; ring.position.z = .03; shaft.position.z = -.04; tooth.position.set(.012, 0, -.082); items.key.add(ring, shaft, tooth);
  items.shard.scale.setScalar(.7);
  for (const m of Object.values(items)) { m.position.set(-.005, .05, -.05); m.rotation.x = .5; m.visible = false; root.add(m); }

  let held = null, move = null, mixer = null, config = {};
  const clips = {};

  async function load(story) {
    config = story.anims;
    if (!story.handsUrl) return;
    try {
      const gltf = await new GLTFLoader().loadAsync(story.handsUrl);
      proc.visible = false; root.add(gltf.scene); gltf.scene.position.copy(HOME).negate();
      mixer = new THREE.AnimationMixer(gltf.scene);
      for (const id of Object.keys(SLOTS)) {
        const o = config[id] ?? {}, clip = THREE.AnimationClip.findByName(gltf.animations, o.clip || id);
        if (clip) clips[id] = mixer.clipAction(clip);
      }
    } catch (e) { console.warn('[story] không nạp được model tay:', e.message); }
  }
  function play(id) {
    const clip = clips[id];
    if (clip) { mixer.stopAllAction(); clip.setLoop(THREE.LoopOnce, 1); clip.clampWhenFinished = false; clip.reset().play(); move = {id, t: 0, dur: clip.getClip().duration, clip: true}; }
    else move = {id, t: 0, ...MOVES[id]};
  }
  /** Vị trí trong thế giới của bàn tay (để đèn đi theo). */
  const worldPos = out => root.getWorldPosition(out);

  function update(dt, item, time) {
    held = item;
    const kind = held?.startsWith('note') ? 'note' : held;
    for (const [id, m] of Object.entries(items)) m.visible = id === kind;
    if (move) { move.t += dt; if (move.t >= move.dur) move = null; }
    root.visible = !!held || !!move;
    root.position.copy(HOME);
    root.position.y += Math.sin(time * 1.6) * .004;
    if (move && !move.clip) {
      const k = Math.sin(Math.PI * move.t / move.dur), [x, y, z] = move.to;
      root.position.x += x * k; root.position.y += y * k; root.position.z += z * k;
      if (move.wiggle) root.position.x += Math.sin(move.t * 16) * move.wiggle * k;
      if (move.tap) root.position.z += Math.abs(Math.sin(move.t * 18)) * move.tap * k;
    }
    mixer?.update(dt);
  }
  const reset = () => { move = null; held = null; root.visible = false; };
  return {load, play, update, reset, worldPos, get moving() { return move?.id ?? null; }, get visible() { return root.visible; }};
}
