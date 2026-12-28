// @ts-nocheck
// Nạp một clip từ .glb hoặc .fbx do admin tải lên và khớp nó vào xương của nhân vật.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const UPPER = /^(Spine|Neck|Head|LeftShoulder|LeftArm|LeftForeArm|LeftHand|RightShoulder|RightArm|RightForeArm|RightHand)/;
export const isUpper = trackName => UPPER.test(trackName);

async function read(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const bytes = await res.arrayBuffer();
  if (/\.fbx(\?|$)/i.test(url)) {
    const {FBXLoader} = await import('three/addons/loaders/FBXLoader.js');
    return new FBXLoader().parse(bytes, '').animations;
  }
  return (await new GLTFLoader().parseAsync(bytes, '')).animations;
}
const files = new Map();

/** Chỉ giữ xoay của xương khớp tên, và vị trí Hips (đổi về đơn vị của nhân vật, bỏ trôi ngang nếu in-place). */
export async function loadClip(info, bones, rest) {
  if (!files.has(info.url)) files.set(info.url, read(info.url));
  const list = await files.get(info.url);
  const source = (info.clip && THREE.AnimationClip.findByName(list, info.clip)) || list[0];
  if (!source) throw new Error('file không có animation');
  const tracks = source.tracks.flatMap(track => {
    const dot = track.name.lastIndexOf('.'), prop = track.name.slice(dot + 1);
    const bone = track.name.slice(0, dot).replace(/^.*mixamorig[:_]?/i, '');
    if (!bones[bone] || (prop !== 'quaternion' && !(prop === 'position' && bone === 'Hips'))) return [];
    const copy = track.clone(); copy.name = `${bone}.${prop}`;
    if (prop === 'position') {
      const v = copy.values, ratio = v[1] ? rest.y / v[1] : 1, k = ratio > 4 || ratio < .25 ? ratio : 1;
      const x0 = v[0] * k, z0 = v[2] * k;
      for (let i = 0; i < v.length; i += 3) {
        v[i] *= k; v[i + 1] *= k; v[i + 2] *= k;
        if (info.inPlace !== false) { v[i] += rest.x - x0; v[i + 2] += rest.z - z0; }
      }
    }
    return [copy];
  });
  if (!tracks.length) throw new Error('tên xương không khớp bộ xương Mixamo của nhân vật');
  return new THREE.AnimationClip(info.id, source.duration, tracks);
}
