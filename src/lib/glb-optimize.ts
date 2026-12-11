/**
 * Shrinks a .glb in the browser before it is uploaded: every embedded texture is scaled down (default 2048 px) and
 * re-encoded as WebP, which is usually 60–85 % smaller than PNG/JPEG. Geometry is left untouched.
 * The result uses the EXT_texture_webp extension, which three.js (and the viewer on this site) reads natively.
 * Anything unexpected (not a .glb, no textures, an image that would grow) returns the original file unchanged.
 */
type Json = Record<string, any>;
export type OptimizeResult = { file: File; before: number; after: number; textures: number };

const align4 = (n: number) => (n + 3) & ~3;

export async function optimizeGlb(file: File, opts: { maxSize?: number; quality?: number; onProgress?: (fraction: number) => void } = {}): Promise<OptimizeResult> {
  const same: OptimizeResult = { file, before: file.size, after: file.size, textures: 0 };
  if (!/\.glb$/i.test(file.name) || typeof OffscreenCanvas === 'undefined') return same;
  const maxSize = opts.maxSize ?? 2048, quality = opts.quality ?? 0.85;
  const buf = await file.arrayBuffer();
  const view = new DataView(buf);
  if (buf.byteLength < 28 || view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2) return same;
  const jsonLen = view.getUint32(12, true);
  if (view.getUint32(16, true) !== 0x4e4f534a) return same;
  const json: Json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  const binStart = 20 + align4(jsonLen);
  if (binStart + 8 > buf.byteLength || view.getUint32(binStart + 4, true) !== 0x004e4942) return same;
  const binLen = view.getUint32(binStart, true);
  const bin = new Uint8Array(buf, binStart + 8, binLen);

  const images: Json[] = json.images ?? [], textures: Json[] = json.textures ?? [], views: Json[] = json.bufferViews ?? [];
  if (!images.length) return same;
  if ((json.extensionsUsed ?? []).includes('KHR_texture_basisu') || (json.extensionsUsed ?? []).includes('EXT_meshopt_compression')) return same;

  // what each image is used for: normal maps keep more detail
  const role = new Map<number, 'normal' | 'other'>();
  for (const m of json.materials ?? []) {
    const slots: [string, 'normal' | 'other'][] = [['normalTexture', 'normal'], ['pbrMetallicRoughness.baseColorTexture', 'other'], ['occlusionTexture', 'other'], ['emissiveTexture', 'other'], ['pbrMetallicRoughness.metallicRoughnessTexture', 'other']];
    for (const [path, kind] of slots) {
      const t = path.split('.').reduce<any>((o, k) => o?.[k], m);
      const src = t && textures[t.index]?.source;
      if (typeof src === 'number') role.set(src, role.get(src) === 'normal' ? 'normal' : kind);
    }
  }

  const replaced = new Map<number, Uint8Array>(); // bufferView index → new bytes
  let done = 0;
  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    if (typeof img.bufferView !== 'number' || img.mimeType === 'image/webp') { opts.onProgress?.(++done / images.length); continue; }
    const bv = views[img.bufferView];
    const raw = bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
    try {
      const bitmap = await createImageBitmap(new Blob([raw as BlobPart], { type: img.mimeType }));
      const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * scale)), h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = new OffscreenCanvas(w, h); const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0, w, h); bitmap.close();
      const blob = await canvas.convertToBlob({ type: 'image/webp', quality: role.get(i) === 'normal' ? Math.max(quality, 0.92) : quality });
      if (blob.type === 'image/webp' && blob.size < raw.byteLength * 0.95) replaced.set(img.bufferView, new Uint8Array(await blob.arrayBuffer()));
    } catch { /* leave this image as it is */ }
    opts.onProgress?.(++done / images.length);
  }
  if (!replaced.size) return same;

  // rebuild the binary chunk with the new image bytes
  const chunks: Uint8Array[] = []; let offset = 0;
  views.forEach((bv, index) => {
    const data = replaced.get(index) ?? bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
    const start = align4(offset);
    if (start > offset) chunks.push(new Uint8Array(start - offset));
    chunks.push(data); bv.byteOffset = start; bv.byteLength = data.byteLength; offset = start + data.byteLength;
  });
  const total = align4(offset); if (total > offset) chunks.push(new Uint8Array(total - offset));
  const newBin = new Uint8Array(total); let at = 0; for (const c of chunks) { newBin.set(c, at); at += c.byteLength; }
  json.buffers = [{ byteLength: total }];

  const webpImages = new Set<number>();
  images.forEach((img, i) => { if (typeof img.bufferView === 'number' && replaced.has(img.bufferView)) { img.mimeType = 'image/webp'; webpImages.add(i); } });
  for (const t of textures) {
    if (typeof t.source === 'number' && webpImages.has(t.source)) { t.extensions = { ...t.extensions, EXT_texture_webp: { source: t.source } }; delete t.source; }
  }
  json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), 'EXT_texture_webp'])];
  json.extensionsRequired = [...new Set([...(json.extensionsRequired ?? []), 'EXT_texture_webp'])];

  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonPadded = new Uint8Array(align4(jsonBytes.length)).fill(0x20); jsonPadded.set(jsonBytes);
  const out = new Uint8Array(12 + 8 + jsonPadded.length + 8 + newBin.length);
  const o = new DataView(out.buffer);
  o.setUint32(0, 0x46546c67, true); o.setUint32(4, 2, true); o.setUint32(8, out.length, true);
  o.setUint32(12, jsonPadded.length, true); o.setUint32(16, 0x4e4f534a, true); out.set(jsonPadded, 20);
  const b = 20 + jsonPadded.length;
  o.setUint32(b, newBin.length, true); o.setUint32(b + 4, 0x004e4942, true); out.set(newBin, b + 8);
  const optimized = new File([out], file.name, { type: 'model/gltf-binary' });
  return optimized.size < file.size ? { file: optimized, before: file.size, after: optimized.size, textures: replaced.size } : same;
}
