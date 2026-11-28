/**
 * Video quality. A video can carry lighter copies made in the editor (HD ≈ 720p, Full HD ≈ 1080p).
 * The page picks the copy that matches the HD / Full HD / Full button; Full (and any video without copies) plays the original.
 */
import { quality } from './quality';

export type Lite = { hd?: string; fhd?: string };

const canWebm = (() => { try { return document.createElement('video').canPlayType('video/webm') !== ''; } catch { return false; } })();
const playable = (u?: string) => !!u && (canWebm || !/\.webm(\?|$)/i.test(u));

export function pickVideo(url: string, lite?: Lite): string {
  if (!lite) return url;
  const q = quality().id;
  const copy = q === 'hd' ? (lite.hd ?? lite.fhd) : q === 'fhd' ? lite.fhd : undefined;
  return copy && playable(copy) ? copy : url;
}
