/**
 * Lighter copies of a video, made in the browser: the video is played once, drawn smaller and re-recorded (WebM).
 * It takes about as long as the video itself and the tab must stay open. Sound is not kept (these are looping visuals).
 */
import type { Lite } from '../scripts/video-lite';
import type { Ctx } from './ctx';
import { el } from './dom';
import { button, hint } from './fields';

const RENDITIONS = [
  { key: 'hd' as const, label: 'HD', side: 1280, bps: 2_000_000 },
  { key: 'fhd' as const, label: 'Full HD', side: 1920, bps: 5_000_000 },
];
const MAX_SECONDS = 90;

async function encode(url: string, side: number, bps: number, onProgress: (f: number) => void): Promise<Blob | null> {
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous'; video.muted = true; video.playsInline = true; video.preload = 'auto'; video.src = url;
  await new Promise<void>((ok, bad) => { video.onloadedmetadata = () => ok(); video.onerror = () => bad(new Error('The video could not be read (check that storage allows CORS).')); });
  if (video.duration > MAX_SECONDS) throw new Error(`Video is longer than ${MAX_SECONDS} s; lighter copies are meant for short loops.`);
  const long = Math.max(video.videoWidth, video.videoHeight);
  if (long <= side) return null;                                   // already as small as this copy would be
  const scale = side / long;
  const w = Math.round((video.videoWidth * scale) / 2) * 2, h = Math.round((video.videoHeight * scale) / 2) * 2;
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d'); if (!g) throw new Error('Canvas is not available.');
  const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
  if (!mime) throw new Error('This browser cannot record WebM. Use desktop Chrome or Edge.');
  const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: mime, videoBitsPerSecond: bps });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const stopped = new Promise<void>((ok) => { recorder.onstop = () => ok(); });
  const draw = () => {
    g.drawImage(video, 0, 0, w, h);
    onProgress(video.duration ? video.currentTime / video.duration : 0);
    if (video.ended) return;
    if ('requestVideoFrameCallback' in video) (video as any).requestVideoFrameCallback(draw); else requestAnimationFrame(draw);
  };
  video.onended = () => { g.drawImage(video, 0, 0, w, h); setTimeout(() => recorder.stop(), 200); };
  recorder.start(500);
  await video.play();
  draw();
  await stopped;
  return new Blob(chunks, { type: 'video/webm' });
}

/** Panel block: shows the copies a video has and makes them on request. `get` / `set` read and store the `lite` field. */
export function liteVideoBox(ctx: Ctx, o: { url: string; get: () => Lite | undefined; set: (lite: Lite | undefined) => void; folder: string }) {
  const have = o.get();
  const status = el('p', { class: 'ed-hint' });
  const run = button(have ? 'Make the copies again' : 'Make HD + Full HD copies', async () => {
    run.disabled = true;
    const next: Lite = {};
    try {
      for (const r of RENDITIONS) {
        status.textContent = `${r.label}: playing and recording… keep this tab open.`;
        const blob = await encode(o.url, r.side, r.bps, (f) => { status.textContent = `${r.label}: ${Math.round(f * 100)}% — keep this tab open.`; });
        if (!blob) { status.textContent = `${r.label}: the original is already that small, so it is used as is.`; continue; }
        status.textContent = `${r.label}: uploading…`;
        next[r.key] = await ctx.upload(new File([blob], `${r.key}.webm`, { type: 'video/webm' }), o.folder);
      }
      o.set(next.hd || next.fhd ? next : undefined);
      status.textContent = next.hd || next.fhd ? 'Done. Save to publish.' : 'Nothing to make: the video is already small.';
      status.className = 'ed-hint is-ok';
      ctx.rerender();
    } catch (e) { status.textContent = (e as Error).message; status.className = 'ed-hint is-error'; run.disabled = false; }
  });
  return el('div', { class: 'ed-sub-block' },
    el('h5', { class: 'ed-sub', text: 'Lighter copies (HD / Full HD)' }),
    hint('The page uses the copy that matches the quality button (HD, Full HD); Full plays your original. Sound is not kept in the copies, and a transparent background is not kept either — do not use them for videos with transparency.'),
    have ? hint(`Copies: ${[have.hd && 'HD', have.fhd && 'Full HD'].filter(Boolean).join(' · ')}`) : null,
    run,
    have ? button('Remove copies', () => { o.set(undefined); ctx.rerender(); }) : null,
    status);
}
