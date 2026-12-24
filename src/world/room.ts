import * as THREE from 'three';
import { WORLD } from './config';
import { makeLoader } from './character';
import type { RoomData } from './placeholder';

/**
 * Your own room: public/world/room.glb. Objects are recognised by NAME (set them in Blender, then export):
 *   COL_*      invisible box that blocks walking (any mesh: its bounding box is used)
 *   BOUNDS     one box: the area the character may walk in
 *   SPAWN      empty: where the character starts
 *   LAMP       the lamp object the character picks up (a child named BULB is the glowing part)
 *   HS_<id>    empty: an interactive spot; id is works / models / gallery / gallery / about / contact
 *   STAND_<id> optional empty: where the character stands to use HS_<id>
 */
export async function loadRoom(): Promise<RoomData | null> {
  let gltf;
  try { gltf = await makeLoader().loadAsync(WORLD.room.src); } catch { return null; }
  const group = gltf.scene;
  const colliders: THREE.Box3[] = [];
  const hotspots = new Map<string, THREE.Vector3>(), stands = new Map<string, THREE.Vector3>();
  let bounds: THREE.Box3 | null = null, spawn = new THREE.Vector3(0, 0, 1), lamp: THREE.Object3D | null = null, bulb: THREE.Mesh | null = null;
  group.updateWorldMatrix(true, true);
  const hide: THREE.Object3D[] = [];
  group.traverse((o) => {
    const n = o.name;
    const wp = () => o.getWorldPosition(new THREE.Vector3());
    if (/^COL_/i.test(n)) { colliders.push(new THREE.Box3().setFromObject(o)); hide.push(o); }
    else if (/^BOUNDS/i.test(n)) { bounds = new THREE.Box3().setFromObject(o); hide.push(o); }
    else if (/^SPAWN/i.test(n)) { spawn = wp(); spawn.y = 0; }
    else if (/^LAMP$/i.test(n)) lamp = o;
    else if (/^BULB/i.test(n) && (o as THREE.Mesh).isMesh) bulb = o as THREE.Mesh;
    else if (/^HS_/i.test(n)) hotspots.set(n.slice(3).toLowerCase(), wp());
    else if (/^STAND_/i.test(n)) { const p = wp(); p.y = 0; stands.set(n.slice(6).toLowerCase(), p); }
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; }
    const light = o as THREE.Light;
    if (light.isLight) {
      light.intensity *= WORLD.light.glbLightGain;
      if ((light as THREE.PointLight).isPointLight || (light as THREE.SpotLight).isSpotLight || (light as THREE.DirectionalLight).isDirectionalLight) light.castShadow = true;
    }
  });
  for (const o of hide) o.visible = false;
  for (const [id, p] of hotspots) if (!stands.has(id)) stands.set(id, new THREE.Vector3(p.x, 0, p.z + 1.2));
  const all = new THREE.Box3().setFromObject(group);
  if (!bounds) bounds = new THREE.Box3(new THREE.Vector3(all.min.x + 0.6, 0, all.min.z + 0.6), new THREE.Vector3(all.max.x - 0.6, 3, all.max.z - 0.6));
  if (!lamp) { const g = new THREE.Group(); g.position.set(spawn.x + 1, 0.8, spawn.z - 1); group.add(g); lamp = g; }
  return { group: group as THREE.Group, colliders, bounds, spawn, lamp, bulb, hotspots, stands };
}
