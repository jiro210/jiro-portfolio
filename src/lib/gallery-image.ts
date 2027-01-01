/** Gallery pictures are served at a fixed width per quality mode (HD 720px, Full 1080px) through Vercel's image
 * optimizer; the stored originals are untouched. Widths and the allowed host are listed in vercel.json ("images").
 * If the optimizer cannot answer (local preview, quota, unsupported file) the original is shown instead. */
import { quality } from '../scripts/quality';

export function sizedImage(url: string, width = quality().gallery) {
  if (!/^https:\/\/oxaahlpurfexwmpzepkz\.supabase\.co\/storage\/v1\/object\/public\/media\//.test(url) || /\.(gif|svg)(\?|$)/i.test(url)) return url;
  return `/_vercel/image?url=${encodeURIComponent(url)}&w=${width}&q=80`;
}

export function setSizedImage(img: HTMLImageElement, url: string) {
  const src = sizedImage(url);
  img.onerror = src === url ? null : () => { img.onerror = null; img.src = url; };
  img.src = src;
}
