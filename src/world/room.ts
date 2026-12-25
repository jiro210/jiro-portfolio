import * as THREE from 'three';
import { WORLD } from './config';
import { makeLoader } from './character';
import type { DoorData, Item, SceneData } from './placeholder';

/**
 * Your own hall: public/world/corridor.glb (the hall runs along -Z: start at +Z, the door at the far -Z end). Objects are recognised by NAME (set them in Blender, then export):
 *   COL_*      invisible box that blocks walking (any mesh: its bounding box is used)
 *   BOUNDS     one box: the area the character may walk in
 *   SPAWN      empty: where the character starts
 *   LAMP       the lamp object the character picks up (a child named BULB is the glowing part)
 *   PT_<n>     (corridor) empty in front of painting n: it matches WORLD.paintings[n-1]
 *   DOOR       (corridor) the door panel: its pivot (origin at the hinge) turns when it opens; HS_door marks where to use it
 *   HS_<id>    empty: an interactive spot; id is works / models / gallery / gallery / about / contact
 *   STAND_<id> optional empty: where the character stands to use HS_<id>
 */
const clampTo = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export async function loadRoom(src: string = WORLD.corridor.src, lang: 'vi' | 'en' = 'vi', doorTo: 'room' | 'site' = 'room'): Promise<SceneData | null> {
  let gltf;
  try { gltf = await makeLoader().loadAsync(src); } catch { return null; }
  const group = gltf.scene;
  const colliders: THREE.Box3[] = [];
  const hotspots = new Map<string, THREE.Vector3>(), stands = new Map<string, THREE.Vector3>();
  let bounds: THREE.Box3 | null = null, spawn = new THREE.Vector3(0, 0, 1), lamp: THREE.Object3D | null = null, bulb: THREE.Mesh | null = null;
  group.updateWorldMatrix(true, true);
  const hide: THREE.Object3D[] = [];
  const items: Item[] = []; const pts: { i: number; at: THREE.Vector3; p: (typeof WORLD.paintings)[number] }[] = []; let door: DoorData | null = null;
  group.traverse((o) => {
    const n = o.name;
    const wp = () => o.getWorldPosition(new THREE.Vector3());
    if (/^COL_/i.test(n)) { colliders.push(new THREE.Box3().setFromObject(o)); hide.push(o); }
    else if (/^BOUNDS/i.test(n)) { bounds = new THREE.Box3().setFromObject(o); hide.push(o); }
    else if (/^SPAWN/i.test(n)) { spawn = wp(); spawn.y = 0; }
    else if (/^LAMP$/i.test(n)) lamp = o;
    else if (/^BULB/i.test(n) && (o as THREE.Mesh).isMesh) bulb = o as THREE.Mesh;
    else if (/^PT_\d+/i.test(n)) {
      const i = Number(n.slice(3)) - 1, p = WORLD.paintings[i], at = wp();
      if (p) pts.push({ i, at, p });
    }
    else if (/^DOOR$/i.test(n)) door = { pivot: o, open: 0, glow: null, panel: o };
    else if (/^HS_(door|exit)$/i.test(n)) items.push({ id: 'door', kind: 'door', to: doorTo, pos: wp(), stand: new THREE.Vector3(wp().x, 0, wp().z + 1.2), label: doorTo === 'site' ? (lang === 'vi' ? 'Ra web chính' : 'Enter the main site') : (lang === 'vi' ? 'Vào phòng' : 'Enter the room') });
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
  for (const [id, p] of hotspots) if (!stands.has(id)) stands.set(id, new THREE.Vector3(p.x - 1.0, 0, p.z));
  const all = new THREE.Box3().setFromObject(group);
  if (!bounds) bounds = new THREE.Box3(new THREE.Vector3(all.min.x + 0.6, 0, all.min.z + 0.6), new THREE.Vector3(all.max.x - 0.6, 3, all.max.z - 0.6));
  if (!lamp) { const g = new THREE.Group(); g.position.set(spawn.x + 1, 0.8, spawn.z - 2); group.add(g); lamp = g; }
  // each painting: the character stands 1.2 m from the wall, towards the middle of the hall, and faces it
  const cx = (bounds.min.x + bounds.max.x) / 2;
  for (const { i, at, p } of pts) {
    const dir = at.x < cx ? 1 : -1;
    items.push({ id: `paint${i + 1}`, kind: 'paint', pos: at, stand: new THREE.Vector3(clampTo(at.x + dir * 1.2, bounds.min.x, bounds.max.x), 0, at.z), face: -dir * Math.PI / 2, label: lang === 'vi' ? p.title.vi : p.title.en, image: p.src, caption: lang === 'vi' ? p.caption.vi : p.caption.en });
  }
  for (const [id, at] of hotspots) {   // HS_contact (the desk phone), HS_works… : pages of the site
    const def = (WORLD.hotspots as Record<string, { label: { vi: string; en: string }; href: string }>)[id];
    if (def) items.push({ id, kind: 'nav', pos: at, stand: stands.get(id)!, face: stands.get(id)!.x < at.x ? Math.PI / 2 : -Math.PI / 2, label: lang === 'vi' ? def.label.vi : def.label.en, href: def.href });
  }
  items.sort((a, b) => b.pos.z - a.pos.z);
  return { group: group as THREE.Group, colliders, bounds, spawn, lamp, bulb, hotspots, stands, items, door: door ?? undefined };
}
