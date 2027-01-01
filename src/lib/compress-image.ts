/** Shrinks a picture in the browser before it is stored: at most `maxSize` px, WebP. Returns null when the original should
    stay: not a readable picture, would not get smaller, or see-through without `keepAlpha` (covers pass it; textures
    must not, because a canvas damages the colour under their transparent pixels). */
export async function compressImage(source: Blob, opts: { maxSize?: number; quality?: number; keepAlpha?: boolean } = {}): Promise<Blob | null> {
  const maxSize = opts.maxSize ?? 2048, quality = opts.quality ?? 0.92;
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(source); } catch { return null; }
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  if (source.type === 'image/webp' && scale === 1) { bitmap.close(); return null; }
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
  if (source.type !== 'image/jpeg' && !opts.keepAlpha) {
    const d = g.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return null;
  }
  const out = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', quality));
  return out && out.type === 'image/webp' && out.size < source.size * 0.9 ? out : null;
}
