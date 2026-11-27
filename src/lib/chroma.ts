/** Background removal by colour (chroma key). Shared by the editor (PNG export + preview) and the public page (live keyed video). */
export type Key = { color: string; tol: number; soft: number };   // tol / soft: 0–100

export const hexToRgb = (hex: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1], 16) : 0xffffff;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const rgbToHex = (r: number, g: number, b: number) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

/** Makes pixels close to the key colour transparent. Edge pixels are un-mixed from the key colour so no halo is left. */
export function applyKey(data: Uint8ClampedArray, key: Key) {
  const [kr, kg, kb] = hexToRgb(key.color);
  const t = (Math.max(0, Math.min(100, key.tol)) / 100) * 230, s = 1 + (Math.max(0, Math.min(100, key.soft)) / 100) * 150;
  for (let i = 0; i < data.length; i += 4) {
    const dr = data[i] - kr, dg = data[i + 1] - kg, db = data[i + 2] - kb;
    const d = Math.sqrt(dr * dr + dg * dg + db * db);
    const x = Math.min(1, Math.max(0, (d - t) / s));
    const a = x * x * (3 - 2 * x);
    if (a >= 0.999) continue;
    if (a <= 0.002) { data[i + 3] = 0; continue; }
    data[i] = Math.min(255, Math.max(0, kr + dr / a));
    data[i + 1] = Math.min(255, Math.max(0, kg + dg / a));
    data[i + 2] = Math.min(255, Math.max(0, kb + db / a));
    data[i + 3] = Math.round(data[i + 3] * a);
  }
}

/** Download through fetch so the canvas is never "tainted" (needs CORS on the storage, which Supabase public buckets have). */
export async function loadBitmap(url: string): Promise<ImageBitmap> {
  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok) throw new Error(`Could not read the picture (${res.status})`);
  return createImageBitmap(await res.blob());
}

export type KeyedVideo = HTMLCanvasElement & { video: HTMLVideoElement; setKey(k: Key): void; sample(u: number, v: number): [number, number, number] | null };

/** A <canvas> that plays `url` with its background removed in real time. */
export function createKeyedVideo(url: string, key: Key, eager = true, maxSide = 900): KeyedVideo {
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous'; video.muted = true; video.loop = true; video.playsInline = true; video.preload = eager ? 'auto' : 'metadata'; video.src = url;
  const canvas = document.createElement('canvas') as KeyedVideo;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  let k = key, blocked = false, started = false;
  canvas.video = video;
  canvas.setKey = (n) => { k = n; };
  const tmp = document.createElement('canvas'); tmp.width = tmp.height = 1;
  canvas.sample = (u, v) => {
    if (!video.videoWidth) return null;
    const c = tmp.getContext('2d', { willReadFrequently: true })!;
    c.drawImage(video, Math.min(video.videoWidth - 1, Math.floor(u * video.videoWidth)), Math.min(video.videoHeight - 1, Math.floor(v * video.videoHeight)), 1, 1, 0, 0, 1, 1);
    const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]];
  };
  const frame = () => {
    if (!canvas.isConnected) { video.pause(); started = false; return; }          // removed from the page: stop
    if (canvas.offsetParent === null) { video.pause(); setTimeout(frame, 250); return; }   // its page is hidden: wait
    if (video.paused) void video.play().catch(() => {});
    if (video.videoWidth && video.readyState >= 2) {
      const sc = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
      const w = Math.round(video.videoWidth * sc), h = Math.round(video.videoHeight * sc);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; canvas.dispatchEvent(new Event('sizechange')); }
      ctx.drawImage(video, 0, 0, w, h);
      if (!blocked) { try { const img = ctx.getImageData(0, 0, w, h); applyKey(img.data, k); ctx.putImageData(img, 0, 0); } catch (e) { blocked = true; console.warn('[keyed video] cannot read pixels (CORS?)', e); } }
    }
    const v = video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => void };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(frame); else requestAnimationFrame(frame);
  };
  const start = () => { if (!started) { started = true; frame(); } };
  video.addEventListener('loadeddata', start);
  queueMicrotask(() => { if (canvas.isConnected) start(); else setTimeout(start, 50); });
  return canvas;
}
