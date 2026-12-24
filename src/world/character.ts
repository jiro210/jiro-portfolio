import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { WORLD } from './config';

export type Action = 'idle' | 'walk' | 'run' | 'interact';
/** What the world needs from a character: a root to move, a hand to hold things, and a way to play actions. */
export interface Rig {
  root: THREE.Object3D;
  hand: THREE.Object3D;
  play(a: Action): void;
  /** speed in m/s, used to pace the steps of the stand-in character */
  update(dt: number, speed: number): void;
  /** true while a one-shot action (interact) is still playing */
  busy(): boolean;
}

export function makeLoader() {
  const draco = new DRACOLoader().setDecoderPath('/draco/');
  const loader = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

const find = (clips: THREE.AnimationClip[], names: string[]) => {
  for (const n of names) { const c = clips.find((k) => k.name.toLowerCase().includes(n)); if (c) return c; }
  return undefined;
};

/** Your own character: public/world/character.glb with animation clips named like idle / walk / run / interact. */
export async function loadCharacter(): Promise<Rig | null> {
  let gltf;
  try { gltf = await makeLoader().loadAsync(WORLD.character.src); } catch { return null; }
  const model = gltf.scene;
  const box = new THREE.Box3().setFromObject(model);
  const k = WORLD.character.height / Math.max(0.01, box.max.y - box.min.y);
  model.scale.multiplyScalar(k);
  const root = new THREE.Group();
  const holder = new THREE.Group();
  holder.rotation.y = WORLD.character.faceOffset;
  holder.add(model);
  root.add(holder);
  model.position.y -= box.min.y * k;
  model.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  let hand: THREE.Object3D = holder;
  model.traverse((o) => { if (hand === holder && /(right.*hand|hand.*r$|hand_r|hand\.r|righthand)/i.test(o.name)) hand = o; });
  const mixer = new THREE.AnimationMixer(model);
  const clip = {
    idle: find(gltf.animations, WORLD.anim.idle), walk: find(gltf.animations, WORLD.anim.walk),
    run: find(gltf.animations, WORLD.anim.run), interact: find(gltf.animations, WORLD.anim.interact),
  };
  const act = (c?: THREE.AnimationClip) => (c ? mixer.clipAction(c) : undefined);
  const A = { idle: act(clip.idle), walk: act(clip.walk) ?? act(clip.run), run: act(clip.run) ?? act(clip.walk), interact: act(clip.interact) };
  if (A.interact) { A.interact.setLoop(THREE.LoopOnce, 1); A.interact.clampWhenFinished = true; }
  let current: Action = 'idle', oneShot = false;
  A.idle?.play();
  mixer.addEventListener('finished', () => { oneShot = false; swap(current === 'interact' ? 'idle' : current, true); });
  const swap = (a: Action, force = false) => {
    const next = A[a], prev = A[current];
    if (!next || (a === current && !force)) { current = a; return; }
    next.reset().fadeIn(0.22).play();
    if (prev && prev !== next) prev.fadeOut(0.22);
    current = a;
  };
  return {
    root, hand,
    play(a) {
      if (oneShot) return;
      if (a === 'interact') { if (!A.interact) return; oneShot = true; }
      swap(a);
    },
    update(dt) { mixer.update(dt); },
    busy: () => oneShot,
  };
}

/** A stand-in character (capsule person with swinging limbs) so the world works before your model exists. */
export function placeholderCharacter(): Rig {
  const root = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xe9c9b0, roughness: 0.7 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x5b3fa0, roughness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1b24, roughness: 0.8 });
  const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
  };
  const torso = part(new THREE.CapsuleGeometry(0.2, 0.5, 6, 14), cloth, 0, 1.15);
  const head = part(new THREE.SphereGeometry(0.17, 20, 16), skin, 0, 1.68);
  const hair = part(new THREE.SphereGeometry(0.18, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), dark, 0, 1.7);
  const nose = part(new THREE.ConeGeometry(0.03, 0.08, 8), skin, 0, 1.66, 0.17); nose.rotation.x = Math.PI / 2;   // shows which way it faces
  const limb = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number) => {
    const pivot = new THREE.Group(); pivot.position.set(x, y, 0);
    const m = part(geo, mat, 0, -geo.boundingBox!.max.y, 0); pivot.add(m); return pivot;
  };
  const armGeo = new THREE.CapsuleGeometry(0.06, 0.5, 4, 8); armGeo.computeBoundingBox();
  const legGeo = new THREE.CapsuleGeometry(0.08, 0.6, 4, 8); legGeo.computeBoundingBox();
  const armL = limb(armGeo, cloth, -0.29, 1.48), armR = limb(armGeo, cloth, 0.29, 1.48);
  const legL = limb(legGeo, dark, -0.11, 0.82), legR = limb(legGeo, dark, 0.11, 0.82);
  const hand = new THREE.Object3D(); hand.position.set(0, -0.62, 0.05); armR.add(hand);
  root.add(torso, head, hair, nose, armL, armR, legL, legR);
  let action: Action = 'idle', phase = 0, shot = 0;
  return {
    root, hand,
    play(a) { if (shot > 0) return; if (a === 'interact') shot = 1.1; action = a; },
    busy: () => shot > 0,
    update(dt, speed) {
      shot = Math.max(0, shot - dt);
      const moving = action === 'walk' || action === 'run';
      phase += dt * (3 + speed * 2.6);
      const sw = moving ? Math.sin(phase) * Math.min(0.9, 0.25 + speed * 0.22) : 0;
      legL.rotation.x = sw; legR.rotation.x = -sw; armL.rotation.x = -sw * 0.8;
      armR.rotation.x = shot > 0 ? -1.9 + Math.sin((1.1 - shot) * 6) * 0.15 : sw * 0.8;
      const bob = moving ? Math.abs(Math.sin(phase)) * 0.035 : Math.sin(phase * 0.25) * 0.006;
      torso.position.y = 1.15 + bob; head.position.y = 1.68 + bob; hair.position.y = 1.7 + bob; nose.position.y = 1.66 + bob;
    },
  };
}
