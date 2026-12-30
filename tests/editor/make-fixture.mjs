// @ts-nocheck
// Tạo file .glb nhỏ có 2 phần (mesh), mỗi phần một material và có UV, để test tab Models. node make-fixture.mjs out.glb
import {Document, NodeIO} from '@gltf-transform/core';
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene();
const acc = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buf);
for (const [name, mat, x] of [['Body', 'skin', -.7], ['Hair', 'hair', .7]]) {
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', acc('VEC3', new Float32Array([x - .6, 0, 0, x + .6, 0, 0, x + .6, 1.6, 0, x - .6, 1.6, 0])))
    .setAttribute('NORMAL', acc('VEC3', new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1])))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array([.05, .95, .45, .95, .45, .05, .05, .05])))
    .setIndices(acc('SCALAR', new Uint16Array([0, 1, 2, 0, 2, 3])))
    .setMaterial(doc.createMaterial(mat).setBaseColorFactor([.5, .5, .5, 1]).setRoughnessFactor(1).setMetallicFactor(0));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
}
// "rigged": thêm bộ xương Hips → Spine → Head và Hips → Leg_L, gắn da cho mesh Body (chân mesh theo Hips, đỉnh theo Head)
if (process.argv[3] === 'rigged') {
  const bone = (name, y, x = 0) => doc.createNode(name).setTranslation([x, y, 0]);
  const hips = bone('Hips', .5), spine = bone('Spine', .5), head = bone('Head', .5), leg = bone('Leg_L', -.4, .2);
  hips.addChild(spine).addChild(leg); spine.addChild(head); scene.addChild(hips);
  const at = [[0, .5], [0, 1], [0, 1.5], [.2, .1]];
  const ibm = new Float32Array(at.flatMap(([x, y]) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, 0, 1]));
  const skin = doc.createSkin('rig').setInverseBindMatrices(acc('MAT4', ibm));
  for (const j of [hips, spine, head, leg]) skin.addJoint(j);
  const body = scene.listChildren().find((n) => n.getName() === 'Body');
  body.setSkin(skin).getMesh().listPrimitives()[0]
    .setAttribute('JOINTS_0', acc('VEC4', new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0])))
    .setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0])));
}
await new NodeIO().write(process.argv[2], doc);
