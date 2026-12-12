/** Published 3D characters live in `site_settings.models` ({ items: ModelEntry[] }); files live in the public `media` bucket. */
import { rest } from './supabase-public';
import { accessToken } from './session';
import { uploadMedia } from './media';
import type { MatMaps } from '../scripts/model-viewer';

export type ModelPart = { name: string; url: string };
export type ModelEntry = {
  id: string; title: string; note: string; url: string; thumb: string; tris: number; verts: number; bones: number; textures: number; fileBytes: number; createdAt: string;
  /** Model split into several files (all loaded together). `url` is always parts[0] for old readers. */
  parts?: ModelPart[];
  /** Material names, so textures can be attached later in edit mode. */
  materials?: string[];
  /** Textures per material name. */
  maps?: Record<string, MatMaps>;
};

export const MODEL_EXT = /\.(glb|fbx)$/i;
export const MAX_BYTES = 50 * 1048576;
export const validEntry = (e: any): e is ModelEntry => !!e && typeof e.id === 'string' && typeof e.url === 'string' && /^https:\/\//.test(e.url);
export const partsOf = (e: ModelEntry): string[] => (e.parts?.length ? e.parts.map((p) => p.url) : [e.url]);

export async function fetchModels(authed = false): Promise<ModelEntry[]> {
  const rows = await rest<{ value: any }[]>('site_settings?select=value&key=eq.models', { token: authed ? await accessToken() : undefined, signal: AbortSignal.timeout(8000) });
  const items = rows?.[0]?.value?.items;
  return Array.isArray(items) ? items.filter(validEntry) : [];
}

export async function saveModels(items: ModelEntry[]): Promise<void> {
  await rest('site_settings?on_conflict=key', { method: 'POST', token: await accessToken(), prefer: 'resolution=merge-duplicates,return=minimal', body: { key: 'models', value: { items }, updated_at: new Date().toISOString() } });
}

import { optimizeGlb } from './glb-optimize';
import { packGlb } from './glb-pack';

/** Turns what the user picked (.glb, .fbx, or a .zip of parts) into a list of model files. */
export async function expandUpload(files: File[]): Promise<File[]> {
  const out: File[] = [];
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      const { unzipSync } = await import('three/examples/jsm/libs/fflate.module.js');
      const entries = unzipSync(new Uint8Array(await f.arrayBuffer()));
      const names = Object.keys(entries).filter((n) => MODEL_EXT.test(n) && !/(^|\/)__MACOSX\//.test(n)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      if (!names.length) throw new Error('The .zip has no .glb or .fbx inside.');
      for (const n of names) out.push(new File([entries[n] as BlobPart], n.split('/').pop()!, { type: 'application/octet-stream' }));
    } else if (MODEL_EXT.test(f.name)) out.push(f);
    else throw new Error(`"${f.name}": use .glb, .fbx or a .zip of parts.`);
  }
  if (!out.length) throw new Error('No model file selected.');
  return out;
}

type Viewer = import('../scripts/model-viewer').ModelViewer;
async function withViewer<T>(files: (File | string)[], fn: (v: Viewer) => Promise<T>, existing?: Viewer | null): Promise<T> {
  if (existing) return fn(existing);
  const { ModelViewer } = await import('../scripts/model-viewer');
  const temp = document.createElement('div'); temp.style.cssText = 'position:fixed;left:-9999px;top:0;width:640px;height:800px;pointer-events:none';
  document.body.append(temp); const v = new ModelViewer(temp);
  try { await v.load(files); return await fn(v); } finally { v.dispose(); temp.remove(); }
}

/** Measures the model, renders a cover image, uploads the part files + cover, and prepends the entry. */
export async function publishModel(files: File[], meta: { title: string; note: string }, opts: { viewer?: Viewer | null; onProgress?: (what: string, fraction: number) => void } = {}): Promise<ModelEntry[]> {
  // shrink textures (WebP, max 2048 px) before the size check and upload
  const shrunk: File[] = [];
  for (let i = 0; i < files.length; i++) {
    opts.onProgress?.(`Optimising ${files[i].name}`, 0);
    const result = await optimizeGlb(files[i], { onProgress: (f) => opts.onProgress?.(`Optimising ${files[i].name}`, f) });
    opts.onProgress?.(`Packing ${files[i].name}`, 0);
    shrunk.push((await packGlb(result.file, { onProgress: (f) => opts.onProgress?.(`Packing ${files[i].name}`, f) })).file);
  }
  files = shrunk;
  const big = files.find((f) => f.size > MAX_BYTES);
  if (big) throw new Error(`"${big.name}" is over 50 MB (Supabase Free limit). Split the model into parts and upload them as a .zip.`);
  const { stats, thumb, materials } = await withViewer(files, async (v) => ({ stats: v.stats!, thumb: await v.thumbnail(), materials: v.materialNames() }), opts.viewer);
  const parts: ModelPart[] = [];
  for (let i = 0; i < files.length; i++) parts.push({ name: files[i].name, url: await uploadMedia(files[i], 'models', (f) => opts.onProgress?.(`${files.length > 1 ? `${i + 1}/${files.length} ` : ''}${files[i].name.replace(/^.*\./, '').toUpperCase()}`, f)) });
  const thumbUrl = await uploadMedia(new File([thumb], 'thumb.jpg', { type: 'image/jpeg' }), 'models');
  const items = await fetchModels(true);
  const entry: ModelEntry = { id: Date.now().toString(36), title: meta.title, note: meta.note, url: parts[0].url, parts, thumb: thumbUrl, tris: stats.tris, verts: stats.verts, bones: stats.bones, textures: stats.textures.length, fileBytes: files.reduce((a, f) => a + f.size, 0), createdAt: new Date().toISOString(), materials, maps: {} };
  const next = [entry, ...items];
  await saveModels(next);
  return next;
}

/** Re-renders the cover image with the uploaded textures applied, and refreshes the stats. */
export async function renderCover(entry: ModelEntry): Promise<ModelEntry> {
  return withViewer(partsOf(entry), async (v) => {
    const stats = await v.applyMaps(entry.maps ?? {});
    const thumb = await uploadMedia(new File([await v.thumbnail()], 'thumb.jpg', { type: 'image/jpeg' }), 'models');
    return { ...entry, thumb, textures: stats.textures.length };
  });
}
