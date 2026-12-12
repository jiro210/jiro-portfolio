/**
 * Geometry packing for uploaded .glb files (runs in the browser, loaded only in the admin editor):
 * removes duplicate/unused data, welds identical vertices and compresses vertex + index buffers with meshopt (EXT_meshopt_compression).
 * The viewer already decodes meshopt, and it decodes far faster than Draco, so models open sooner and use less memory.
 * Skinned or morphing meshes keep full-precision attributes (only lossless meshopt filters are applied); anything unexpected returns the file untouched.
 */
export type PackResult = { file: File; before: number; after: number; packed: boolean };

export async function packGlb(file: File, opts: { onProgress?: (fraction: number) => void } = {}): Promise<PackResult> {
  const same: PackResult = { file, before: file.size, after: file.size, packed: false };
  if (!/\.glb$/i.test(file.name)) return same;
  try {
    const [{ WebIO }, { ALL_EXTENSIONS }, fn, { MeshoptEncoder, MeshoptDecoder }] = await Promise.all([
      import('@gltf-transform/core'), import('@gltf-transform/extensions'), import('@gltf-transform/functions'), import('meshoptimizer'),
    ]);
    await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
    const io = new WebIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
    const doc = await io.readBinary(new Uint8Array(await file.arrayBuffer()));
    const root = doc.getRoot();
    if (root.listExtensionsUsed().some((e) => e.extensionName === 'EXT_meshopt_compression' || e.extensionName === 'KHR_draco_mesh_compression')) return same;
    opts.onProgress?.(0.2);
    const animated = root.listSkins().length > 0 || root.listAnimations().length > 0 || root.listMeshes().some((m) => m.listPrimitives().some((p) => p.listTargets().length > 0));
    await doc.transform(fn.dedup(), fn.prune(), fn.weld());
    opts.onProgress?.(0.5);
    // quantising positions is lossy; only do it on static meshes. Animated ones get the lossless meshopt codec alone.
    if (!animated) await doc.transform(fn.quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }));
    await doc.transform(fn.meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    opts.onProgress?.(0.9);
    const out = await io.writeBinary(doc);
    if (out.byteLength >= file.size * 0.97) return same;
    return { file: new File([out as BlobPart], file.name, { type: 'model/gltf-binary' }), before: file.size, after: out.byteLength, packed: true };
  } catch (error) {
    console.warn('[glb-pack] kept the original file:', error);
    return same;
  }
}
